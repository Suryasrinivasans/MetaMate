import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createLearner,
  isPartialCoverage,
  redactSecrets,
  type KnowledgeDraft,
  type LearnableProduct,
  type LearnerDeps,
} from '../../src/services/productLearningService.js';

const BASE = 'https://app.example.test/';

function page(path: string, links: string[] = []) {
  return {
    title: `Page ${path}`,
    summary: `Summary of ${path}`,
    features: [{ name: `Feature ${path}`, description: 'does things' }],
    workflow: null,
    navLinks: links.map((href) => ({ label: href, href })),
  };
}

interface Harness {
  deps: LearnerDeps;
  product: LearnableProduct;
  stored: KnowledgeDraft[] | null;
  statuses: string[];
  opened: number;
  closed: number;
  analyseCalls: number;
}

function harness(opts: { failPages?: string[]; failOverview?: boolean; product?: Partial<LearnableProduct>; existing?: number } = {}): Harness {
  let current = BASE;
  const h: Harness = {
    product: {
      id: 'p1',
      url: BASE,
      allowedDomains: [],
      learningStatus: 'NOT_STARTED',
      lastLearnedAt: null,
      testUsername: null,
      testPasswordEncrypted: null,
      ...opts.product,
    },
    stored: null,
    statuses: [],
    opened: 0,
    closed: 0,
    analyseCalls: 0,
    deps: undefined as unknown as LearnerDeps,
  };
  const pages: Record<string, ReturnType<typeof page>> = {
    [BASE]: page('/', [`${BASE}a`, `${BASE}b`]),
    [`${BASE}a`]: page('/a'),
    [`${BASE}b`]: page('/b'),
  };
  h.deps = {
    getProduct: async () => h.product,
    countKnowledge: async () => opts.existing ?? 0,
    setStatus: async (_id, status) => {
      h.statuses.push(status);
    },
    replaceKnowledge: async (_id, drafts) => {
      h.stored = drafts;
    },
    decryptPassword: () => 'S3cretPass',
    allowedHosts: () => ['app.example.test'],
    openBrowser: async () => {
      h.opened++;
    },
    navigate: async (_key, url) => {
      current = url;
    },
    login: async () => true,
    observe: async () => ({ url: current, title: `Title ${current}`, text: 'page text', elements: [] }),
    screenshot: async () => Buffer.from('jpg'),
    closeBrowser: async () => {
      h.closed++;
    },
    analysePage: async (obs) => {
      h.analyseCalls++;
      if (opts.failPages?.includes(obs.url)) throw new Error('Gemini 429');
      return pages[obs.url] ?? page('?');
    },
    summarise: async () => {
      if (opts.failOverview) throw new Error('Gemini timeout');
      return { description: 'A test app', demoFlow: ['Open home', 'Open A'] };
    },
  };
  return h;
}

test('learning: every page analysed, overview stored, browser closed, COMPLETED', async () => {
  const h = harness();
  const result = await createLearner(h.deps).learn('p1');
  assert.equal(result.reused, false);
  assert.deepEqual(result.coverage, { pagesAnalysed: 3, pagesSkipped: 0 });
  assert.ok(h.stored);
  assert.equal(h.stored[0]?.title, 'Suggested demo flow');
  assert.equal(h.stored.filter((d) => d.kind === 'PAGE').length, 3);
  assert.deepEqual(h.stored[0]?.metadata['coverage'], { pagesAnalysed: 3, pagesSkipped: 0 });
  assert.deepEqual(h.statuses, ['LEARNING', 'COMPLETED']);
  assert.equal(h.opened, 1);
  assert.equal(h.closed, 1);
});

test('learning: a page that fails is skipped and the rest is kept (partial)', async () => {
  const h = harness({ failPages: [`${BASE}a`] });
  const result = await createLearner(h.deps).learn('p1');
  assert.deepEqual(result.coverage, { pagesAnalysed: 2, pagesSkipped: 1 });
  assert.equal(h.stored?.filter((d) => d.kind === 'PAGE').length, 2);
  assert.equal(h.statuses.at(-1), 'COMPLETED');
  assert.equal(isPartialCoverage((h.stored ?? []).map((d) => ({ source: 'LEARNED', metadata: d.metadata }))), true);
});

test('learning: overview failure keeps the page knowledge', async () => {
  const h = harness({ failOverview: true });
  await createLearner(h.deps).learn('p1');
  assert.ok(h.stored && h.stored.length > 0);
  assert.equal(h.stored.some((d) => d.title === 'Suggested demo flow'), false);
  assert.equal(h.statuses.at(-1), 'COMPLETED');
});

test('learning: nothing learned is FAILED, never COMPLETED, and stored knowledge is untouched', async () => {
  const h = harness({ failPages: [BASE] });
  await assert.rejects(createLearner(h.deps).learn('p1'), /No product knowledge/);
  assert.equal(h.stored, null);
  assert.deepEqual(h.statuses, ['LEARNING', 'FAILED']);
  assert.equal(h.closed, 1, 'browser released on failure');
});

test('learning: browser released when opening the product fails', async () => {
  const h = harness();
  h.deps.navigate = async () => {
    throw new Error('blocked host');
  };
  await assert.rejects(createLearner(h.deps).learn('p1'), /blocked host/);
  assert.equal(h.statuses.at(-1), 'FAILED');
  assert.equal(h.closed, 1);
});

test('learning: an already learned product is reused without browsing or AI calls', async () => {
  const h = harness({ product: { learningStatus: 'COMPLETED', lastLearnedAt: new Date() }, existing: 14 });
  const learner = createLearner(h.deps);
  assert.deepEqual(await learner.learn('p1'), { reused: true, items: 14 });
  assert.deepEqual(await learner.start('p1'), { reused: true, items: 14 });
  assert.equal(h.opened, 0);
  assert.equal(h.analyseCalls, 0);
});

test('learning: force relearns a learned product', async () => {
  const h = harness({ product: { learningStatus: 'COMPLETED', lastLearnedAt: new Date() } });
  const result = await createLearner(h.deps).learn('p1', { force: true });
  assert.equal(result.reused, false);
  assert.equal(h.opened, 1);
});

test('learning: a second request while one runs is refused (409), knowledge written once', async () => {
  const h = harness();
  let writes = 0;
  const replace = h.deps.replaceKnowledge;
  h.deps.replaceKnowledge = async (id, drafts) => {
    writes++;
    await replace(id, drafts);
  };
  // Hold the first run inside the browser so the second request arrives while it is in flight.
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  h.deps.openBrowser = async () => {
    h.opened++;
    await gate;
  };
  const learner = createLearner(h.deps);
  const first = learner.learn('p1');
  await new Promise((r) => setImmediate(r));
  assert.equal(learner.isLearning('p1'), true);
  await assert.rejects(learner.learn('p1'), (e: unknown) => (e as { code?: string }).code === 'LEARNING_IN_PROGRESS');
  await assert.rejects(learner.start('p1'), (e: unknown) => (e as { code?: string }).code === 'LEARNING_IN_PROGRESS');
  release();
  await first;
  assert.equal(writes, 1);
  assert.equal(learner.isLearning('p1'), false);
});

test('learning: start returns at once and learns in the background', async () => {
  const h = harness();
  const learner = createLearner(h.deps);
  assert.deepEqual(await learner.start('p1'), { started: true });
  for (let i = 0; i < 50 && learner.isLearning('p1'); i++) await new Promise((r) => setImmediate(r));
  assert.equal(h.statuses.at(-1), 'COMPLETED');
});

test('learning: test-account username and password never reach stored knowledge', async () => {
  const h = harness({ product: { testUsername: 'demo.user@acme.test', testPasswordEncrypted: 'enc' } });
  h.deps.analysePage = async (obs) =>
    obs.url === BASE
      ? { ...page('/'), summary: 'Dashboard for DEMO.USER@acme.test, password S3cretPass shown', navLinks: [] }
      : page('?');
  await createLearner(h.deps).learn('p1');
  const text = JSON.stringify(h.stored);
  assert.doesNotMatch(text, /demo\.user@acme\.test/i);
  assert.doesNotMatch(text, /S3cretPass/);
  assert.match(text, /\[redacted\]/);
});

test('redaction ignores empty and very short secrets', () => {
  assert.equal(redactSecrets('a b', ['', null, 'a']), 'a b');
});

test('unknown product is a 404', async () => {
  const h = harness();
  h.deps.getProduct = async () => undefined;
  await assert.rejects(createLearner(h.deps).learn('nope'), (e: unknown) => (e as { code?: string }).code === 'PRODUCT_NOT_FOUND');
});
