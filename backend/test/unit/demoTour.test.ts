import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isTourRunning, runTour, sanitizeModules, stopTour, tourActivity, type TourDeps, type TourModule } from '../../src/services/demoTourService.js';

/** Fake providers and a simulated clock: no browser, AI, voice or real waiting. */
function harness(modules: TourModule[], overrides: Partial<TourDeps> = {}) {
  let clock = 0;
  const said: string[] = [];
  const opened: string[] = [];
  const hooks: { onSay?: (text: string) => void; blocked: boolean } = { blocked: false };
  const deps: TourDeps = {
    productName: 'Swag Labs',
    planModules: async () => modules,
    navigateTo: async (goal) => {
      opened.push(goal);
      return true;
    },
    narrate: async (m) => `About ${m.title}.`,
    say: async (text) => {
      said.push(text);
      hooks.onSay?.(text);
    },
    waitSpeechIdle: async () => undefined,
    isBlocked: () => hooks.blocked,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    ...overrides,
  };
  return { deps, said, opened, hooks, advance: (ms: number) => (clock += ms), now: () => clock };
}

const OPTS = { resumeAfterMs: 1000, pollMs: 100, gapMs: 0 };
const MODULES: TourModule[] = [
  { title: 'Products', goal: null },
  { title: 'Cart', goal: 'Open the cart' },
  { title: 'Product details', goal: 'Open a product' },
];

describe('guided tour: module list', () => {
  it('drops log out, delete and reset modules, duplicates and blanks, and caps the length', () => {
    const cleaned = sanitizeModules([
      { title: 'Home', goal: null },
      { title: 'Log out', goal: 'Click Logout' },
      { title: 'Reset App State', goal: 'Reset' },
      { title: 'home', goal: null },
      { title: '  ', goal: null },
      { title: 'Reports', goal: 'Open Reports' },
      { title: 'Account', goal: 'Delete the account' },
      ...Array.from({ length: 10 }, (_, i) => ({ title: `M${i}`, goal: `Open M${i}` })),
    ]);
    assert.deepEqual(cleaned.slice(0, 2).map((m) => m.title), ['Home', 'Reports']);
    assert.equal(cleaned.length, 6);
    assert.ok(cleaned.every((m) => !/log ?out|reset|delete/i.test(`${m.title} ${m.goal}`)));
  });
});

describe('guided tour: walkthrough', () => {
  it('presents every module in order, opening each one, then wraps up', async () => {
    const h = harness(MODULES);
    const presented = await runTour('s1', h.deps, OPTS);
    assert.equal(presented, 3);
    assert.deepEqual(h.opened, ['Open the cart', 'Open a product']);
    assert.deepEqual(h.said, [
      'About Products.',
      "Next, let's look at Cart.",
      'About Cart.',
      "Next, let's look at Product details.",
      'About Product details.',
      'That completes the tour of Swag Labs. What would you like to explore in more detail?',
    ]);
    assert.equal(isTourRunning('s1'), false);
  });

  it('skips a module it cannot open and continues with the next', async () => {
    const h = harness(MODULES, { navigateTo: async (goal) => goal !== 'Open the cart' });
    assert.equal(await runTour('s2', h.deps, OPTS), 2);
    assert.ok(h.said.includes("I couldn't open Cart right now, so let's move on."));
    assert.ok(h.said.includes('About Product details.'));
  });

  it('pauses while the prospect is talking and resumes with the next module after a quiet moment', async () => {
    const h = harness(MODULES);
    // The prospect interrupts during the first narration; MetaMate answers (turn ends 500 ms later).
    h.hooks.onSay = (text) => {
      if (text === 'About Products.') {
        tourActivity('s3', 'start', h.now());
        h.advance(500);
        tourActivity('s3', 'end', h.now());
      }
    };
    const startedAt = h.now();
    await runTour('s3', h.deps, OPTS);
    assert.ok(h.said.includes('Let me continue the tour with Cart.'), h.said.join(' | '));
    assert.ok(!h.said.includes("Next, let's look at Cart."));
    assert.ok(h.now() - startedAt >= 1000, 'waited for the quiet period before continuing');
    assert.equal(h.said.filter((t) => t === 'About Products.').length, 1, 'an interrupted module is not repeated');
  });

  it('waits while a hand-off is active and continues after it ends', async () => {
    const h = harness(MODULES);
    let polls = 0;
    h.hooks.onSay = (text) => {
      if (text === 'About Products.') h.hooks.blocked = true;
    };
    const deps: TourDeps = {
      ...h.deps,
      sleep: async (ms) => {
        h.advance(ms);
        if (h.hooks.blocked && ++polls >= 20) h.hooks.blocked = false; // expert hands back
      },
    };
    assert.equal(await runTour('s4', deps, OPTS), 3);
    assert.ok(polls >= 20, 'the tour did not move on during the hand-off');
  });

  it('stops when the demo ends', async () => {
    const h = harness(MODULES);
    h.hooks.onSay = (text) => {
      if (text === 'About Products.') stopTour('s5');
    };
    assert.equal(await runTour('s5', h.deps, OPTS), 1);
    assert.ok(!h.said.some((t) => t.includes('Cart')));
    assert.equal(isTourRunning('s5'), false);
  });

  it('never runs twice for one session, and survives a failing planner', async () => {
    const slow = harness(MODULES, { planModules: () => new Promise<TourModule[]>((r) => setTimeout(() => r(MODULES), 20)) });
    const first = runTour('s6', slow.deps, OPTS);
    assert.equal(await runTour('s6', slow.deps, OPTS), 0);
    await first;
    const broken = harness(MODULES, { planModules: async () => Promise.reject(new Error('AI down')) });
    assert.equal(await runTour('s7', broken.deps, OPTS), 0);
    assert.equal(isTourRunning('s7'), false);
  });
});

describe('filler utterances (speech-to-text noise)', () => {
  it('ignores pure filler and known Whisper hallucinations', async () => {
    const { isFillerUtterance } = await import('../../src/services/handoffMessages.js');
    for (const t of ['Thank you.', 'thank you very much!', 'Thanks', 'You', 'so', 'Bye.', 'Um...', 'hmm', '  ', '...', '. . .', '…']) assert.equal(isFillerUtterance(t), true, t);
  });
  it('keeps real questions and short answers that may reply to MetaMate', async () => {
    const { isFillerUtterance } = await import('../../src/services/handoffMessages.js');
    for (const t of ['Yes', 'No', 'Okay', 'Thank you, can you show the cart?', 'So how does checkout work?', 'What about pricing?']) {
      assert.equal(isFillerUtterance(t), false, t);
    }
  });
});

describe('guided tour: follow-up offer right after a hand-off', () => {
  it('restarts the quiet period whenever something blocks the tour', async () => {
    const h = harness(MODULES);
    let blockedPolls = 0;
    h.hooks.onSay = (text) => {
      if (text === 'About Products.') h.hooks.blocked = true;
    };
    let unblockedAt = -1;
    const deps: TourDeps = {
      ...h.deps,
      sleep: async (ms) => {
        h.advance(ms);
        if (h.hooks.blocked && ++blockedPolls >= 5) {
          h.hooks.blocked = false;
          unblockedAt = h.now();
        }
      },
      say: async (text) => {
        if (text.startsWith("Next, let's look at Cart") || text.startsWith('Let me continue the tour with Cart')) {
          // Quiet time counts from the last poll that still saw the block (at most one poll earlier).
          assert.ok(h.now() - unblockedAt >= OPTS.resumeAfterMs - OPTS.pollMs, 'resumed only after a quiet period once unblocked');
        }
        await h.deps.say(text);
      },
    };
    assert.equal(await runTour('s8', deps, OPTS), 3);
  });
});
