import type { Browser, Page } from 'playwright-core';
import { AppError } from '../middleware/errorHandler.js';
import { connectOverCdp, createCloudSession, stopCloudSession } from '../integrations/hyperbrowserClient.js';
import { logger } from '../utils/logger.js';

/**
 * Whitelisted browser actions only: navigate, click, type, scroll, screenshot, observe.
 * No arbitrary JS or URL execution reaches the page from AI output. Navigation is restricted
 * to allowed domains, and all page content is treated as untrusted data.
 */
export interface InteractiveElement {
  index: number;
  tag: string;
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
  | { type: 'type'; index: number; text: string }
  | { type: 'scroll'; direction: 'down' | 'up' };

interface ActiveBrowser {
  browser: Browser;
  page: Page;
  cloudSessionId: string;
  liveUrl: string | undefined;
  allowedHosts: string[];
}

/** In-page script (string, because the backend tsconfig has no DOM lib). Runs in the product page. */
const OBSERVE_SCRIPT = `(() => {
  const nodes = Array.from(document.querySelectorAll('a[href], button, input, select, textarea, [role="button"], [role="tab"], [role="menuitem"]'));
  const result = [];
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0 || result.length >= 60) continue;
    const index = result.length;
    el.setAttribute('data-mm-idx', String(index));
    result.push({
      index,
      tag: el.tagName.toLowerCase(),
      text: String(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 80),
      type: el.type || undefined,
      placeholder: el.placeholder || undefined,
      href: el.getAttribute('href') || undefined,
    });
  }
  return result;
})()`;

const active = new Map<string, ActiveBrowser>();

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase();
}

function isAllowedUrl(url: string, allowedHosts: string[]): boolean {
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
  return [...new Set([hostOf(productUrl), ...allowedDomains.map((d) => d.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))])];
}

export async function openBrowser(key: string, allowedHosts: string[]): Promise<{ liveUrl: string | undefined }> {
  if (active.has(key)) await closeBrowser(key);
  const cloud = await createCloudSession();
  const browser = await connectOverCdp(cloud.wsEndpoint);
  const context = browser.contexts()[0] ?? (await browser.newContext());
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(15_000);
  // Block navigations (including redirects) to non-allowed hosts.
  await page.route('**/*', (route) => {
    const request = route.request();
    if (request.isNavigationRequest() && !isAllowedUrl(request.url(), allowedHosts)) {
      logger.warn('Blocked navigation outside allowed domains', { host: safeHost(request.url()) });
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  active.set(key, { browser, page, cloudSessionId: cloud.sessionId, liveUrl: cloud.liveUrl, allowedHosts });
  return { liveUrl: cloud.liveUrl };
}

function safeHost(url: string): string {
  try {
    return hostOf(url);
  } catch {
    return 'invalid';
  }
}

function getActive(key: string): ActiveBrowser {
  const entry = active.get(key);
  if (!entry) throw new AppError(409, 'BROWSER_NOT_OPEN', 'No browser is open for this session');
  return entry;
}

export function hasBrowser(key: string): boolean {
  return active.has(key);
}

export function getLiveUrl(key: string): string | undefined {
  return active.get(key)?.liveUrl;
}

export async function closeBrowser(key: string): Promise<void> {
  const entry = active.get(key);
  if (!entry) return;
  active.delete(key);
  await entry.browser.close().catch(() => undefined);
  await stopCloudSession(entry.cloudSessionId);
}

export async function navigate(key: string, url: string): Promise<void> {
  const entry = getActive(key);
  if (!isAllowedUrl(url, entry.allowedHosts)) {
    throw new AppError(403, 'DOMAIN_NOT_ALLOWED', 'That address is outside the allowed product domains');
  }
  await entry.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await settle(entry.page);
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
}

/** Tags visible interactive elements with data-mm-idx and returns them with page text. */
export async function observe(key: string): Promise<PageObservation> {
  // A click or redirect can navigate while we read the page; retry once the new document is ready.
  for (let attempt = 1; ; attempt++) {
    try {
      return await observeOnce(key);
    } catch (error) {
      if (attempt >= 3 || !/context was destroyed|navigation/i.test(error instanceof Error ? error.message : '')) throw error;
      await getActive(key).page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => undefined);
    }
  }
}

async function observeOnce(key: string): Promise<PageObservation> {
  const { page } = getActive(key);
  const elements = (await page.evaluate(OBSERVE_SCRIPT)) as InteractiveElement[];
  const text = (await page.evaluate('document.body ? document.body.innerText : ""')) as string;
  return { url: page.url(), title: await page.title(), text: text.replace(/\s+/g, ' ').slice(0, 3000), elements };
}

export async function performAction(key: string, action: BrowserAction): Promise<void> {
  const entry = getActive(key);
  const { page } = entry;
  switch (action.type) {
    case 'navigate':
      await navigate(key, action.url);
      return;
    case 'click':
      await page.locator(`[data-mm-idx="${Math.trunc(action.index)}"]`).first().click({ timeout: 10_000 });
      await settle(page);
      return;
    case 'type':
      await page.locator(`[data-mm-idx="${Math.trunc(action.index)}"]`).first().fill(action.text.slice(0, 500));
      return;
    case 'scroll':
      await page.mouse.wheel(0, action.direction === 'down' ? 600 : -600);
      return;
  }
}

export async function screenshot(key: string): Promise<Buffer> {
  return getActive(key).page.screenshot({ type: 'jpeg', quality: 70 });
}

/**
 * Logs in with the product's test account. Heuristic form fill: finds the password field and the
 * nearest preceding text/email input. Credentials are passed in memory only and never logged.
 */
export async function login(key: string, username: string, password: string): Promise<boolean> {
  const { page } = getActive(key);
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
