import { createHash } from 'node:crypto';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import type { BrowserActionType, BrowserState } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { connectOverCdp, createCloudSession, stopCloudSession } from '../integrations/hyperbrowserClient.js';
import { getProductById } from '../storage/productKnowledgeStore.js';
import { logger } from '../utils/logger.js';
import { decryptProductPassword } from './credentialAccess.js';

/**
 * Cloud browser control for the demo agent.
 *
 * Safety model (allow-list, not a keyword blacklist):
 *  - Only the actions in BROWSER_ACTION_TYPES exist; AI output can never run arbitrary JS.
 *  - Navigation (including redirects) is limited to the product's allowed hosts at the network level.
 *  - `click` works only on elements classified "safe" (links, tabs, menu items, plain buttons that
 *    do not submit a form). Submitting controls need ALLOW_SUBMIT in the product's demo instructions.
 *  - `fill` is refused unless ALLOW_FILL is in the demo instructions (login is a separate, internal path).
 *  - All page text is untrusted data; callers must wrap it as such before sending it to a model.
 *  - Every action is verified (URL / title / DOM signature change) so callers never claim success blindly.
 */
export type ElementKind = 'link' | 'nav' | 'input' | 'submit' | 'other';

export interface InteractiveElement {
  index: number;
  tag: string;
  kind: ElementKind;
  text: string;
  type?: string;
  placeholder?: string;
  href?: string;
}

export interface PageObservation {
  url: string;
  title: string;
  /** Untrusted page text, truncated. */
  text: string;
  elements: InteractiveElement[];
}

export type BrowserAction =
  | { type: 'navigate'; url: string }
  | { type: 'click'; index: number }
  | { type: 'fill'; index: number; text: string }
  | { type: 'scroll'; direction: 'down' | 'up' }
  | { type: 'go_back' };

export interface ActionResult {
  action: BrowserActionType;
  /** The action ran without error. */
  executed: boolean;
  /** The page demonstrably changed (or, for scroll, the viewport moved). Only then may the agent claim success. */
  verified: boolean;
  description: string;
  state: BrowserState;
}

interface ActiveBrowser {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  cloudSessionId: string;
  liveUrl: string | undefined;
  allowedHosts: string[];
  allowSubmit: boolean;
  allowFill: boolean;
  lastUsed: number;
}

const active = new Map<string, ActiveBrowser>();
type StartResult = { liveUrl: string | undefined; state: BrowserState; loggedIn: boolean | null };
const starting = new Map<string, Promise<StartResult>>();
const IDLE_MS = Number(process.env.AGENT_IDLE_TIMEOUT_MINUTES ?? 15) * 60_000;

/** In-page script (string, because the backend tsconfig has no DOM lib). Runs in the product page. */
const OBSERVE_SCRIPT = `(() => {
  const nodes = Array.from(document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="link"]'));
  document.querySelectorAll("[data-mm-idx]").forEach((n) => n.removeAttribute("data-mm-idx")); // stale tags from earlier observations can match first
  const result = [];
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0 || result.length >= 60) continue;
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute('role') || '';
    const type = (el.type || '').toLowerCase();
    let kind = 'other';
    if (tag === 'a' || role === 'link') kind = 'link';
    else if (role === 'tab' || role === 'menuitem') kind = 'nav';
    else if (tag === 'input' || tag === 'textarea' || tag === 'select') kind = (type === 'submit' || type === 'image') ? 'submit' : 'input';
    else if (tag === 'button' || role === 'button') {
      const inForm = !!el.closest('form');
      kind = (type === 'submit' || (inForm && type !== 'button')) ? 'submit' : 'nav';
    }
    const index = result.length;
    el.setAttribute('data-mm-idx', String(index));
    result.push({
      index, tag, kind,
      text: String(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 80),
      type: type || undefined,
      placeholder: el.placeholder || undefined,
      href: el.getAttribute('href') || undefined,
    });
  }
  return result;
})()`;

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase();
}

function safeHost(url: string): string {
  try {
    return hostOf(url);
  } catch {
    return 'invalid';
  }
}

export function isAllowedUrl(url: string, allowedHosts: string[]): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

/** Allowed hosts = the product URL's host plus any explicitly configured domains. */
export function buildAllowedHosts(productUrl: string, allowedDomains: string[]): string[] {
  return [
    ...new Set([
      hostOf(productUrl),
      ...allowedDomains.map((d) => d.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')),
    ]),
  ];
}

/** Pure policy check used by performAction (exported for tests). */
export function checkActionAllowed(
  action: BrowserAction,
  element: InteractiveElement | undefined,
  policy: { allowSubmit: boolean; allowFill: boolean; allowedHosts: string[] },
): { allowed: true } | { allowed: false; reason: string } {
  switch (action.type) {
    case 'navigate':
      return isAllowedUrl(action.url, policy.allowedHosts)
        ? { allowed: true }
        : { allowed: false, reason: 'That address is outside the allowed product domains' };
    case 'scroll':
    case 'go_back':
      return { allowed: true };
    case 'click':
      if (!element) return { allowed: false, reason: 'No such element on the page' };
      if (element.kind === 'link' || element.kind === 'nav') return { allowed: true };
      if (element.kind === 'submit' && policy.allowSubmit) return { allowed: true };
      return { allowed: false, reason: 'Clicking this control is not permitted during a demo' };
    case 'fill':
      if (!policy.allowFill) return { allowed: false, reason: 'Typing into fields is not enabled for this product' };
      if (!element || element.kind !== 'input') return { allowed: false, reason: 'That is not a text field' };
      return { allowed: true };
  }
}

export async function openBrowser(
  key: string,
  allowedHosts: string[],
  options: { allowSubmit?: boolean; allowFill?: boolean } = {},
): Promise<{ liveUrl: string | undefined }> {
  if (active.has(key)) await closeBrowser(key);
  const cloud = await createCloudSession();
  let browser: Browser;
  try {
    browser = await connectOverCdp(cloud.wsEndpoint);
  } catch (error) {
    await stopCloudSession(cloud.sessionId);
    throw error;
  }
  try {
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = context.pages()[0] ?? (await context.newPage());
    context.setDefaultTimeout(15_000);
    // Context-level route: also covers popups/new tabs and survives a page being replaced.
    await context.route('**/*', (route) => {
      const request = route.request();
      if (request.isNavigationRequest() && !isAllowedUrl(request.url(), allowedHosts)) {
        logger.warn('Blocked navigation outside allowed domains', { host: safeHost(request.url()) });
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });
    active.set(key, {
      browser,
      context,
      page,
      cloudSessionId: cloud.sessionId,
      liveUrl: cloud.liveUrl,
      allowedHosts,
      allowSubmit: options.allowSubmit ?? false,
      allowFill: options.allowFill ?? false,
      lastUsed: Date.now(),
    });
    ensureSweeper();
    return { liveUrl: cloud.liveUrl };
  } catch (error) {
    await browser.close().catch(() => undefined);
    await stopCloudSession(cloud.sessionId);
    throw error;
  }
}

async function getActive(key: string): Promise<ActiveBrowser> {
  const entry = active.get(key);
  if (!entry) throw new AppError(409, 'BROWSER_NOT_OPEN', 'No browser is open for this session');
  if (entry.page.isClosed()) {
    // Dead-page recovery: reuse another open page or open a fresh one in the same context.
    const alive = entry.context.pages().find((p) => !p.isClosed());
    entry.page = alive ?? (await entry.context.newPage().catch(() => {
      throw new AppError(502, 'BROWSER_UNAVAILABLE', 'The cloud browser is no longer available');
    }));
  }
  entry.lastUsed = Date.now();
  return entry;
}

export function hasBrowser(key: string): boolean {
  return active.has(key);
}

export function getLiveUrl(key: string): string | undefined {
  return active.get(key)?.liveUrl;
}

/** Page handle for the screen-share publisher (CDP screencast). */
export async function getPage(key: string): Promise<Page> {
  return (await getActive(key)).page;
}

export function activeBrowserCount(): number {
  return active.size;
}

export async function closeBrowser(key: string): Promise<void> {
  const entry = active.get(key);
  if (!entry) return;
  active.delete(key);
  await entry.browser.close().catch(() => undefined);
  await stopCloudSession(entry.cloudSessionId);
}

let sweeper: NodeJS.Timeout | null = null;
function ensureSweeper(): void {
  if (sweeper) return;
  sweeper = setInterval(() => {
    const cutoff = Date.now() - IDLE_MS;
    for (const [key, entry] of active) {
      if (entry.lastUsed < cutoff) {
        logger.info('Closing idle browser', { key: key.slice(0, 8) });
        void closeBrowser(key);
      }
    }
    if (active.size === 0 && sweeper) {
      clearInterval(sweeper);
      sweeper = null;
    }
  }, 60_000);
  sweeper.unref();
}

/** Test hook: stops the idle timer without touching browsers. */
export function stopSweeperForTests(): void {
  if (sweeper) clearInterval(sweeper);
  sweeper = null;
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
}

export async function getBrowserState(key: string): Promise<BrowserState> {
  const entry = active.get(key);
  if (!entry) return { status: 'CLOSED', currentUrl: null, pageTitle: null };
  return {
    status: 'READY',
    currentUrl: entry.page.url(),
    pageTitle: await entry.page.title().catch(() => null),
  };
}

export async function navigate(key: string, url: string): Promise<void> {
  const entry = await getActive(key);
  if (!isAllowedUrl(url, entry.allowedHosts)) {
    throw new AppError(403, 'DOMAIN_NOT_ALLOWED', 'That address is outside the allowed product domains');
  }
  await entry.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await settle(entry.page);
}

/** Tags visible interactive elements with data-mm-idx and returns them with page text. */
export async function observe(key: string): Promise<PageObservation> {
  // A click or redirect can navigate while we read the page; retry once the new document is ready.
  for (let attempt = 1; ; attempt++) {
    try {
      return await observeOnce(key);
    } catch (error) {
      if (attempt >= 3 || !/context was destroyed|navigation/i.test(error instanceof Error ? error.message : '')) throw error;
      await (await getActive(key)).page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => undefined);
    }
  }
}

async function observeOnce(key: string): Promise<PageObservation> {
  const { page } = await getActive(key);
  const elements = (await page.evaluate(OBSERVE_SCRIPT)) as InteractiveElement[];
  const text = (await page.evaluate('document.body ? document.body.innerText : ""')) as string;
  return { url: page.url(), title: await page.title(), text: text.replace(/\s+/g, ' ').slice(0, 3000), elements };
}

function signature(obs: Pick<PageObservation, 'url' | 'title' | 'text'>): string {
  return createHash('sha1').update(`${obs.url}|${obs.title}|${obs.text.slice(0, 1500)}`).digest('hex');
}

/**
 * Runs one whitelisted action, then re-observes the page to verify it had an effect.
 * Throws AppError for policy violations; returns executed=true/verified=false when the action ran
 * but nothing observable changed.
 */
export async function performAction(key: string, action: BrowserAction): Promise<ActionResult> {
  const entry = await getActive(key);
  const before = await observe(key);
  const element = 'index' in action ? before.elements.find((e) => e.index === Math.trunc(action.index)) : undefined;
  const verdict = checkActionAllowed(action, element, entry);
  if (!verdict.allowed) throw new AppError(403, 'ACTION_NOT_ALLOWED', verdict.reason);

  const label = element?.text ? `"${element.text}"` : action.type;
  let scrollBefore = 0;
  const { page } = entry;
  switch (action.type) {
    case 'navigate':
      await navigate(key, action.url);
      break;
    case 'click':
      await page.locator(`[data-mm-idx="${Math.trunc(action.index)}"]`).first().click({ timeout: 10_000 });
      await settle(page);
      break;
    case 'fill':
      await page.locator(`[data-mm-idx="${Math.trunc(action.index)}"]`).first().fill(action.text.slice(0, 500));
      break;
    case 'scroll':
      scrollBefore = (await page.evaluate('window.scrollY')) as number;
      await page.mouse.wheel(0, action.direction === 'down' ? 600 : -600);
      await page.waitForTimeout(300);
      break;
    case 'go_back':
      await page.goBack({ waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
      await settle(page);
      break;
  }

  const after = await observe(key);
  let verified = signature(before) !== signature(after);
  if (action.type === 'scroll') verified = ((await page.evaluate('window.scrollY')) as number) !== scrollBefore;
  if (action.type === 'fill') verified = true; // value is set directly; page text does not change
  if (action.type === 'navigate') verified = after.url !== before.url || before.url === action.url;

  return {
    action: action.type === 'fill' ? 'fill' : action.type,
    executed: true,
    verified,
    description: `${action.type} ${label}`,
    state: { status: 'READY', currentUrl: after.url, pageTitle: after.title },
  };
}

export async function screenshot(key: string): Promise<Buffer> {
  return (await getActive(key)).page.screenshot({ type: 'jpeg', quality: 70 });
}

/**
 * Logs in with the product's test account. Heuristic form fill: finds the password field and the
 * first visible text/email input. Credentials are passed in memory only and never logged.
 */
export async function login(key: string, username: string, password: string): Promise<boolean> {
  const { page } = await getActive(key);
  try {
    const passwordField = page.locator('input[type="password"]:visible').first();
    if ((await passwordField.count()) === 0) return false;
    const userField = page
      .locator('input[type="email"]:visible, input[name*="user" i]:visible, input[name*="email" i]:visible, input[type="text"]:visible')
      .first();
    await userField.fill(username);
    await passwordField.fill(password);
    await Promise.all([
      page.waitForLoadState('domcontentloaded', { timeout: 15_000 }).catch(() => undefined),
      passwordField.press('Enter'),
    ]);
    await settle(page);
    return (await page.locator('input[type="password"]:visible').count()) === 0;
  } catch (error) {
    logger.warn('Test-account login failed', { error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    return false;
  }
}

/**
 * Phase-1 contract for Dev A: open the product in a cloud browser for a demo session, logged in.
 * Idempotent and safe under concurrent calls (second caller awaits the first).
 */
export function startBrowserSession(
  sessionId: string,
  productId: string,
): Promise<StartResult> {
  const existing = starting.get(sessionId);
  if (existing) return existing;
  const run = (async (): Promise<StartResult> => {
    if (active.has(sessionId)) return { liveUrl: getLiveUrl(sessionId), state: await getBrowserState(sessionId), loggedIn: null };
    const product = await getProductById(productId);
    if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
    const instructions = product.demoInstructions ?? '';
    try {
      const { liveUrl } = await openBrowser(sessionId, buildAllowedHosts(product.url, product.allowedDomains), {
        allowSubmit: /ALLOW_SUBMIT/.test(instructions),
        allowFill: /ALLOW_FILL/.test(instructions),
      });
      await navigate(sessionId, product.url);
      let loggedIn: boolean | null = null;
      if (product.testUsername && product.testPasswordEncrypted) {
        loggedIn = await login(sessionId, product.testUsername, decryptProductPassword(product.id, product.testPasswordEncrypted));
      }
      return { liveUrl, state: await getBrowserState(sessionId), loggedIn };
    } catch (error) {
      await closeBrowser(sessionId);
      throw error;
    }
  })();
  starting.set(sessionId, run);
  const cleanup = (): void => {
    starting.delete(sessionId);
  };
  run.then(cleanup, cleanup);
  return run;
}

/** Safe to call twice. */
export async function stopBrowserSession(sessionId: string): Promise<void> {
  await closeBrowser(sessionId);
}
