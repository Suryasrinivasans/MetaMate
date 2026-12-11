import { z } from 'zod';
import type { KnowledgeKind, ProductLearningStatus } from '@metamate/shared';
import { geminiJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { PAGE_LEARNING_SYSTEM, PRODUCT_OVERVIEW_SYSTEM } from '../prompts/prompts.js';
import { getProductById, listKnowledge, replaceLearnedKnowledge, setLearningStatus } from '../storage/productKnowledgeStore.js';
import { decryptProductPassword } from './credentialAccess.js';
import { logger } from '../utils/logger.js';
import {
  buildAllowedHosts,
  closeBrowser,
  login,
  navigate,
  observe,
  openBrowser,
  screenshot,
  type PageObservation,
} from './browserAutomationService.js';

const MAX_PAGES = 5;

const pageAnalysisSchema = z.object({
  title: z.string().default(''),
  summary: z.string().default(''),
  features: z.array(z.object({ name: z.string(), description: z.string().default('') })).default([]),
  workflow: z.object({ name: z.string(), steps: z.array(z.string()) }).nullable().default(null),
  navLinks: z.array(z.object({ label: z.string(), href: z.string() })).default([]),
});

const overviewSchema = z.object({
  description: z.string().default(''),
  demoFlow: z.array(z.string()).default([]),
});

export interface KnowledgeDraft {
  kind: KnowledgeKind;
  title: string;
  content: string;
  pageUrl: string | null;
  metadata: Record<string, unknown>;
}

/** How much of the product one learning run covered. Stored on every learned row's metadata. */
export interface LearningCoverage {
  pagesAnalysed: number;
  /** Pages the AI could not analyse (skipped, so the rest of the run was kept). */
  pagesSkipped: number;
}

export interface LearnableProduct {
  id: string;
  url: string;
  allowedDomains: string[];
  learningStatus: ProductLearningStatus;
  lastLearnedAt: Date | null;
  testUsername: string | null;
  testPasswordEncrypted: string | null;
}

export interface LearnerDeps {
  getProduct(productId: string): Promise<LearnableProduct | undefined>;
  countKnowledge(productId: string): Promise<number>;
  setStatus(productId: string, status: ProductLearningStatus, learnedAt?: Date): Promise<void>;
  replaceKnowledge(productId: string, drafts: KnowledgeDraft[]): Promise<void>;
  decryptPassword(productId: string, stored: string): string;
  allowedHosts(productUrl: string, allowedDomains: string[]): string[];
  openBrowser(key: string, allowedHosts: string[]): Promise<unknown>;
  navigate(key: string, url: string): Promise<void>;
  login(key: string, username: string, password: string): Promise<boolean>;
  observe(key: string): Promise<PageObservation>;
  screenshot(key: string): Promise<Buffer>;
  closeBrowser(key: string): Promise<void>;
  /** AI analysis of one page; the result is validated here. */
  analysePage(observation: PageObservation, image: Buffer): Promise<unknown>;
  /** AI overview of everything learned; optional, the result is validated here. */
  summarise(knowledgeText: string): Promise<unknown>;
}

export type LearnResult = { reused: boolean; items: number; coverage?: LearningCoverage };

const REDACTED = '[redacted]';

/** Removes the test account's username and password from anything about to be stored. */
export function redactSecrets<T>(value: T, secrets: (string | null | undefined)[]): T {
  const words = secrets.filter((s): s is string => typeof s === 'string' && s.trim().length >= 3);
  if (words.length === 0) return value;
  const pattern = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
  const scrub = (v: unknown): unknown => {
    if (typeof v === 'string') return v.replace(pattern, REDACTED);
    if (Array.isArray(v)) return v.map(scrub);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x)]));
    return v;
  };
  return scrub(value) as T;
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message.slice(0, 200) : 'unknown');

export function createLearner(deps: LearnerDeps) {
  const inFlight = new Set<string>();

  const reusable = (product: LearnableProduct, force?: boolean): boolean =>
    !force && product.learningStatus === 'COMPLETED' && product.lastLearnedAt !== null;

  /**
   * Learns a product by browsing it in a cloud browser (optionally logged in with the test account),
   * analysing each page with the AI, and storing the result. Reuses existing knowledge unless forced.
   */
  async function learn(productId: string, options: { force?: boolean } = {}): Promise<LearnResult> {
    const product = await deps.getProduct(productId);
    if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
    if (reusable(product, options.force)) return { reused: true, items: await deps.countKnowledge(productId) };
    if (inFlight.has(productId)) throw new AppError(409, 'LEARNING_IN_PROGRESS', 'Learning is already running for this product');
    inFlight.add(productId);

    const browserKey = `learn:${productId}`;
    let password: string | null = null;
    try {
      await deps.setStatus(productId, 'LEARNING');
      await deps.openBrowser(browserKey, deps.allowedHosts(product.url, product.allowedDomains));
      await deps.navigate(browserKey, product.url);

      if (product.testUsername && product.testPasswordEncrypted) {
        password = deps.decryptPassword(product.id, product.testPasswordEncrypted);
        const ok = await deps.login(browserKey, product.testUsername, password);
        logger.info('Learning login attempt', { productId, loggedIn: ok });
      }

      const drafts: KnowledgeDraft[] = [];
      const visited = new Set<string>();
      const queue: string[] = [];
      const coverage: LearningCoverage = { pagesAnalysed: 0, pagesSkipped: 0 };
      let currentUrl: string | null = null; // null = analyse the page we are already on

      for (let i = 0; i < MAX_PAGES; i++) {
        if (currentUrl) await deps.navigate(browserKey, currentUrl).catch(() => undefined);
        const obs = await deps.observe(browserKey);
        if (!visited.has(obs.url)) {
          visited.add(obs.url);
          let analysis: z.infer<typeof pageAnalysisSchema> | null = null;
          try {
            analysis = pageAnalysisSchema.parse(await deps.analysePage(obs, await deps.screenshot(browserKey)));
          } catch (error) {
            // One bad page (AI error, invalid JSON) must not discard what the other pages taught us.
            coverage.pagesSkipped++;
            logger.warn('Skipping page that could not be analysed', { productId, error: errorText(error) });
          }
          if (analysis) {
            coverage.pagesAnalysed++;
            drafts.push({ kind: 'PAGE', title: analysis.title || obs.title || obs.url, content: analysis.summary, pageUrl: obs.url, metadata: {} });
            for (const f of analysis.features) {
              drafts.push({ kind: 'FEATURE', title: f.name, content: f.description, pageUrl: obs.url, metadata: {} });
            }
            if (analysis.workflow) {
              drafts.push({
                kind: 'WORKFLOW',
                title: analysis.workflow.name,
                content: analysis.workflow.steps.map((s, n) => `${n + 1}. ${s}`).join('\n'),
                pageUrl: obs.url,
                metadata: { steps: analysis.workflow.steps },
              });
            }
            for (const link of analysis.navLinks) {
              try {
                const abs = new URL(link.href, obs.url).toString();
                if (!visited.has(abs) && !queue.includes(abs)) queue.push(abs);
              } catch {
                /* ignore malformed link */
              }
            }
          }
        }
        currentUrl = queue.shift() ?? null;
        if (!currentUrl) break;
      }

      if (drafts.length === 0) throw new AppError(502, 'LEARNING_EMPTY', 'No product knowledge could be extracted');

      // The overview is optional: without it the page knowledge is still stored.
      const overview = await deps
        .summarise(drafts.map((d) => `${d.kind}: ${d.title} - ${d.content}`).join('\n').slice(0, 12_000))
        .then((raw) => overviewSchema.parse(raw))
        .catch((error: unknown) => {
          logger.warn('Product overview failed; storing page knowledge only', { productId, error: errorText(error) });
          return { description: '', demoFlow: [] as string[] };
        });
      if (overview.demoFlow.length > 0) {
        drafts.unshift({
          kind: 'NOTE',
          title: 'Suggested demo flow',
          content: `${overview.description}\n${overview.demoFlow.map((s, n) => `${n + 1}. ${s}`).join('\n')}`,
          pageUrl: null,
          metadata: { demoFlow: overview.demoFlow },
        });
      }

      const stored = redactSecrets(drafts, [product.testUsername, password]).map((d) => ({ ...d, metadata: { ...d.metadata, coverage } }));
      await deps.replaceKnowledge(productId, stored);
      await deps.setStatus(productId, 'COMPLETED', new Date());
      logger.info('Product learning completed', { productId, items: stored.length, ...coverage });
      return { reused: false, items: stored.length, coverage };
    } catch (error) {
      await deps.setStatus(productId, 'FAILED').catch(() => undefined);
      logger.error('Product learning failed', { productId, error: errorText(error) });
      throw error;
    } finally {
      inFlight.delete(productId);
      await deps.closeBrowser(browserKey).catch(() => undefined);
    }
  }

  /**
   * Starts learning in the background and returns at once, so an HTTP caller is not held for minutes.
   * Reusable knowledge is reported immediately; the caller polls the knowledge status for the outcome.
   */
  async function start(productId: string, options: { force?: boolean } = {}): Promise<{ started: true } | LearnResult> {
    const product = await deps.getProduct(productId);
    if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');
    if (reusable(product, options.force)) return { reused: true, items: await deps.countKnowledge(productId) };
    if (inFlight.has(productId)) throw new AppError(409, 'LEARNING_IN_PROGRESS', 'Learning is already running for this product');
    learn(productId, options).catch(() => undefined); // outcome is logged and stored as the learning status
    return { started: true };
  }

  return { learn, start, isLearning: (productId: string) => inFlight.has(productId) };
}

const learner = createLearner({
  getProduct: getProductById,
  countKnowledge: async (productId) => (await listKnowledge(productId)).length,
  setStatus: setLearningStatus,
  replaceKnowledge: replaceLearnedKnowledge,
  decryptPassword: decryptProductPassword,
  allowedHosts: buildAllowedHosts,
  openBrowser: (key, hosts) => openBrowser(key, hosts),
  navigate,
  login,
  observe,
  screenshot,
  closeBrowser,
  analysePage: (obs, image) =>
    geminiJson<unknown>({
      system: PAGE_LEARNING_SYSTEM,
      prompt: `<page_content>\nURL: ${obs.url}\nTitle: ${obs.title}\nText: ${obs.text}\nElements: ${JSON.stringify(obs.elements.slice(0, 40))}\n</page_content>`,
      image: { data: image, mimeType: 'image/jpeg' },
    }),
  summarise: (knowledgeText) => geminiJson<unknown>({ system: PRODUCT_OVERVIEW_SYSTEM, prompt: knowledgeText }),
});

/** Learns now and resolves when done (demo start, dev CLI, `?wait=true`). */
export const learnProduct = learner.learn;
/** Starts learning in the background (HTTP). */
export const startLearning = learner.start;

/** Compact text of stored knowledge for prompts. */
export async function getKnowledgeText(productId: string, maxChars = 10_000): Promise<string> {
  const rows = await listKnowledge(productId);
  if (rows.length === 0) return '(no product knowledge available)';
  return rows.map((r) => `[${r.kind}] ${r.title}: ${r.content}`).join('\n').slice(0, maxChars);
}

/** True if the latest learning run skipped pages (read from the coverage stored on learned rows). */
export function isPartialCoverage(rows: { source: string; metadata: unknown }[]): boolean {
  return rows.some((r) => r.source === 'LEARNED' && ((r.metadata as { coverage?: LearningCoverage } | null)?.coverage?.pagesSkipped ?? 0) > 0);
}
