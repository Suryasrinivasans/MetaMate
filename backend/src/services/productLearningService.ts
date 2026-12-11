import { z } from 'zod';
import type { KnowledgeKind } from '@metamate/shared';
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

interface KnowledgeDraft {
  kind: KnowledgeKind;
  title: string;
  content: string;
  pageUrl: string | null;
  metadata: Record<string, unknown>;
}

const inFlight = new Set<string>();

/**
 * Learns a product by browsing it in a cloud browser (optionally logged in with the test account),
 * analysing each page with Gemini, and storing the result. Reuses existing knowledge unless forced.
 * Returns once learning finishes; callers may fire-and-forget and poll products.learning_status.
 */
export async function learnProduct(productId: string, options: { force?: boolean } = {}): Promise<{ reused: boolean; items: number }> {
  const product = await getProductById(productId);
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found');

  if (!options.force && product.learningStatus === 'COMPLETED' && product.lastLearnedAt) {
    return { reused: true, items: (await listKnowledge(productId)).length };
  }
  if (inFlight.has(productId)) throw new AppError(409, 'LEARNING_IN_PROGRESS', 'Learning is already running for this product');
  inFlight.add(productId);

  const browserKey = `learn:${productId}`;
  await setLearningStatus(productId, 'LEARNING');
  try {
    const allowedHosts = buildAllowedHosts(product.url, product.allowedDomains);
    await openBrowser(browserKey, allowedHosts);
    await navigate(browserKey, product.url);

    if (product.testUsername && product.testPasswordEncrypted) {
      const ok = await login(browserKey, product.testUsername, decryptProductPassword(product.id, product.testPasswordEncrypted));
      logger.info('Learning login attempt', { productId, loggedIn: ok });
    }

    const drafts: KnowledgeDraft[] = [];
    const visited = new Set<string>();
    const queue: string[] = [];
    let currentUrl: string | null = null; // null = analyse the page we are already on

    for (let i = 0; i < MAX_PAGES; i++) {
      if (currentUrl) await navigate(browserKey, currentUrl).catch(() => undefined);
      const obs = await observe(browserKey);
      if (visited.has(obs.url)) {
        currentUrl = queue.shift() ?? null;
        if (!currentUrl) break;
        continue;
      }
      visited.add(obs.url);

      let analysis: z.infer<typeof pageAnalysisSchema>;
      try {
        analysis = pageAnalysisSchema.parse(
          await geminiJson<unknown>({
            system: PAGE_LEARNING_SYSTEM,
            prompt: `<page_content>\nURL: ${obs.url}\nTitle: ${obs.title}\nText: ${obs.text}\nElements: ${JSON.stringify(obs.elements.slice(0, 40))}\n</page_content>`,
            image: { data: await screenshot(browserKey), mimeType: 'image/jpeg' },
          }),
        );
      } catch (error) {
        // One bad page (AI error, invalid JSON) must not discard what the other pages taught us.
        logger.warn('Skipping page that could not be analysed', { productId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
        currentUrl = queue.shift() ?? null;
        if (!currentUrl) break;
        continue;
      }

      drafts.push({
        kind: 'PAGE',
        title: analysis.title || obs.title || obs.url,
        content: analysis.summary,
        pageUrl: obs.url,
        metadata: {},
      });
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
      currentUrl = queue.shift() ?? null;
      if (!currentUrl) break;
    }

    if (drafts.length === 0) throw new AppError(502, 'LEARNING_EMPTY', 'No product knowledge could be extracted');

    // The overview is optional: without it the page knowledge is still stored.
    const overview = await geminiJson<unknown>({
      system: PRODUCT_OVERVIEW_SYSTEM,
      prompt: drafts.map((d) => `${d.kind}: ${d.title} - ${d.content}`).join('\n').slice(0, 12_000),
    })
      .then((raw) => overviewSchema.parse(raw))
      .catch((error: unknown) => {
        logger.warn('Product overview failed; storing page knowledge only', { productId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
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

    await replaceLearnedKnowledge(productId, drafts);
    await setLearningStatus(productId, 'COMPLETED', new Date());
    logger.info('Product learning completed', { productId, items: drafts.length, pages: visited.size });
    return { reused: false, items: drafts.length };
  } catch (error) {
    await setLearningStatus(productId, 'FAILED').catch(() => undefined);
    logger.error('Product learning failed', { productId, error: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    inFlight.delete(productId);
    await closeBrowser(browserKey);
  }
}

/** Compact text of stored knowledge for prompts. */
export async function getKnowledgeText(productId: string, maxChars = 10_000): Promise<string> {
  const rows = await listKnowledge(productId);
  if (rows.length === 0) return '(no product knowledge available)';
  return rows.map((r) => `[${r.kind}] ${r.title}: ${r.content}`).join('\n').slice(0, maxChars);
}
