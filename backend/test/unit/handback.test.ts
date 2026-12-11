import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildResumeLine, createHandback, type HandbackDeps, type RecapDeps, type TranscriptLine } from '../../src/services/handback.js';
import type { ActiveHandoff, RescheduleOffer } from '../../src/services/handoffCoordinator.js';
import { composeResumeLine, isContinueCue, isGroundedRecap, stripContinueCue } from '../../src/services/handoffMessages.js';

const SESSION = 'session-1';
const handoff = (escalationId: string, teamMemberId = 'member-priya'): ActiveHandoff => ({
  sessionId: SESSION, escalationId, question: 'Can I get 30% off?', role: 'SALES', teamMemberId, teamMemberName: 'Priya',
  phase: 'HUMAN_ACTIVE', generation: 1, invitationExpiresAt: '2999-01-01T00:00:00.000Z',
});

/** Fake coordinator + compare-and-set resolve; records every resume. */
function setup(active: ActiveHandoff | null) {
  const state = { active: active as ActiveHandoff | null, offer: null as RescheduleOffer | null };
  const resolved = new Set<string>();
  const resumes: Array<{ escalationId: string; expertName: string | null; leadIn?: string }> = [];
  const resolveCalls: string[] = [];
  const deps: HandbackDeps = {
    coordinator: {
      get: () => state.active ?? undefined,
      release: (_s, id) => {
        if (!state.active || (id && state.active.escalationId !== id)) return false;
        state.active = null;
        return true;
      },
      getRescheduleOffer: () => state.offer ?? undefined,
      setRescheduleOffer: (_s, offer) => {
        state.offer = offer;
      },
    },
    async resolve(escalationId) {
      resolveCalls.push(escalationId);
      await new Promise((r) => setImmediate(r));
      if (resolved.has(escalationId)) return { changed: false };
      resolved.add(escalationId);
      return { changed: true };
    },
    async resume(_sessionId, input) {
      resumes.push(input);
    },
  };
  return { handBack: createHandback(deps), state, resumes, resolveCalls };
}

describe('handback: authorisation and idempotency', () => {
  it('"MetaMate, continue" from the assigned expert resumes once and releases the handoff', async () => {
    const { handBack, state, resumes } = setup(handoff('esc-1'));
    const result = await handBack(SESSION, { actor: { kind: 'CUE', teamMemberId: 'member-priya' } });
    assert.deepEqual(result, { resumed: true, reason: 'RESUMED', escalationId: 'esc-1' });
    assert.deepEqual(resumes, [{ escalationId: 'esc-1', expertName: 'Priya' }]);
    assert.equal(state.active, null);
  });

  it('the cue from another teammate or an unknown speaker changes nothing', async () => {
    const { handBack, state, resumes, resolveCalls } = setup(handoff('esc-1'));
    assert.equal((await handBack(SESSION, { actor: { kind: 'CUE', teamMemberId: 'member-arjun' } })).reason, 'NOT_ASSIGNED');
    assert.equal((await handBack(SESSION, { actor: { kind: 'CUE', teamMemberId: null } })).reason, 'NOT_ASSIGNED');
    assert.equal(resumes.length, 0);
    assert.equal(resolveCalls.length, 0);
    assert.ok(state.active);
  });

  it('concurrent cue + API handback resume exactly once', async () => {
    const { handBack, resumes } = setup(handoff('esc-1'));
    const results = await Promise.all([
      handBack(SESSION, { actor: { kind: 'CUE', teamMemberId: 'member-priya' } }),
      handBack(SESSION, { escalationId: 'esc-1', actor: { kind: 'API' } }),
      handBack(SESSION, { escalationId: 'esc-1', actor: { kind: 'API' } }),
    ]);
    assert.equal(results.filter((r) => r.resumed).length, 1);
    assert.equal(resumes.length, 1);
    assert.deepEqual(results.slice(1).map((r) => r.reason), ['ALREADY_RESOLVED', 'ALREADY_RESOLVED']);
  });

  it('repeated API handbacks after the first do nothing', async () => {
    const { handBack, resumes } = setup(handoff('esc-1'));
    await handBack(SESSION, { escalationId: 'esc-1', actor: { kind: 'API' } });
    const again = await handBack(SESSION, { escalationId: 'esc-1', actor: { kind: 'API' } });
    assert.deepEqual(again, { resumed: false, reason: 'ALREADY_RESOLVED', escalationId: 'esc-1' });
    assert.equal(resumes.length, 1);
  });

  it('closing an older escalation never interrupts the current handoff', async () => {
    const { handBack, state, resumes } = setup(handoff('esc-2'));
    const result = await handBack(SESSION, { escalationId: 'esc-1', actor: { kind: 'API' } });
    assert.deepEqual(result, { resumed: false, reason: 'NOT_ACTIVE', escalationId: 'esc-1' });
    assert.equal(state.active?.escalationId, 'esc-2');
    assert.equal(resumes.length, 0);
  });

  it('resolving a timed-out escalation withdraws its reschedule offer, without speaking', async () => {
    const { handBack, state, resumes } = setup(null);
    state.offer = { escalationId: 'esc-1', question: 'q', role: 'SALES', teamMemberId: 'member-priya', teamMemberName: 'Priya', attempts: 0 };
    await handBack(SESSION, { escalationId: 'esc-1', actor: { kind: 'API' } });
    assert.equal(state.offer, null);
    assert.equal(resumes.length, 0);
  });

  it('nothing to hand back without an active handoff', async () => {
    const { handBack } = setup(null);
    assert.deepEqual(await handBack(SESSION, { actor: { kind: 'SYSTEM' } }), { resumed: false, reason: 'NOT_ACTIVE', escalationId: null });
  });

  it('recovery passes its lead-in line (e.g. the expert stepped out)', async () => {
    const { handBack, resumes } = setup(handoff('esc-1'));
    await handBack(SESSION, { escalationId: 'esc-1', actor: { kind: 'SYSTEM' }, leadIn: 'It looks like Priya has stepped out of the call.' });
    assert.equal(resumes[0]?.leadIn, 'It looks like Priya has stepped out of the call.');
  });

  it('multiple sequential escalations each hand back independently', async () => {
    const { handBack, state, resumes } = setup(handoff('esc-1'));
    await handBack(SESSION, { actor: { kind: 'CUE', teamMemberId: 'member-priya' } });
    state.active = handoff('esc-2', 'member-meera');
    assert.equal((await handBack(SESSION, { actor: { kind: 'CUE', teamMemberId: 'member-priya' } })).reason, 'NOT_ASSIGNED');
    assert.equal((await handBack(SESSION, { actor: { kind: 'CUE', teamMemberId: 'member-meera' } })).resumed, true);
    assert.deepEqual(resumes.map((r) => r.escalationId), ['esc-1', 'esc-2']);
  });
});

describe('handback: grounded recap', () => {
  const started = new Date('2026-12-11T10:00:00Z');
  const at = (minute: number) => new Date(started.getTime() + minute * 60_000);
  const baseLines: TranscriptLine[] = [
    { speaker: 'HUMAN', text: 'Old call: we offered 50 seats earlier.', createdAt: at(-5) },
    { speaker: 'PROSPECT', text: 'Can I get 30% off for 200 seats?', createdAt: at(0) },
    { speaker: 'AGENT', text: "I'm inviting Priya.", createdAt: at(0) },
  ];

  function recapDeps(lines: TranscriptLine[], summary: string | Error, title: string | null = 'Deals') {
    const seen: string[] = [];
    const deps: RecapDeps = {
      escalationStartedAt: async () => started,
      lines: async () => lines,
      async summarise({ transcript }) {
        seen.push(transcript);
        if (summary instanceof Error) throw summary;
        return summary;
      },
      pageTitle: async () => title,
    };
    return { deps, seen };
  }

  it('no expert speech captured: just thanks, never an invented answer, and no LLM call', async () => {
    const { deps, seen } = recapDeps([...baseLines, { speaker: 'HUMAN', text: 'MetaMate, continue.', createdAt: at(3) }], 'Priya said yes to the discount.');
    const line = await buildResumeLine(SESSION, { escalationId: 'esc-1', expertName: 'Priya' }, deps);
    assert.equal(line, "Thanks, Priya. We're still on the Deals page, so let's pick up from there.");
    assert.equal(seen.length, 0);
  });

  it('uses a grounded summary of what the expert said since the escalation', async () => {
    const lines = [...baseLines, { speaker: 'HUMAN' as const, text: 'For 200 seats we do a custom quote; I will email it today. MetaMate, continue.', createdAt: at(2) }];
    const { deps, seen } = recapDeps(lines, 'Priya explained that 200 seats get a custom quote by email.');
    const line = await buildResumeLine(SESSION, { escalationId: 'esc-1', expertName: 'Priya' }, deps);
    assert.equal(line, "Thanks, Priya. Priya explained that 200 seats get a custom quote by email. We're still on the Deals page, so let's pick up from there.");
    assert.doesNotMatch(seen[0]!, /Old call/, 'lines from before the escalation are excluded');
    assert.doesNotMatch(seen[0]!, /MetaMate, continue/i, 'the cue is not content');
    assert.match(seen[0]!, /TEAMMATE: For 200 seats/);
  });

  for (const [label, summary] of [
    ['an invented number', 'Priya confirmed 50 seats are included.'],
    ['a price', 'Priya said it is $20 per seat.'],
    ['an identity claim', "I'm from the sales team and I approve it."],
    ['a presence claim', 'Priya has joined the call.'],
  ] as const) {
    it(`rejects a recap with ${label}`, async () => {
      const lines = [...baseLines, { speaker: 'HUMAN' as const, text: 'For 200 seats we do a custom quote.', createdAt: at(2) }];
      const line = await buildResumeLine(SESSION, { escalationId: 'esc-1', expertName: 'Priya' }, recapDeps(lines, summary).deps);
      assert.equal(line, "Thanks, Priya. We're still on the Deals page, so let's pick up from there.");
    });
  }

  it('AI failure or no browser still resumes safely', async () => {
    const lines = [...baseLines, { speaker: 'HUMAN' as const, text: 'We support SSO via SAML.', createdAt: at(2) }];
    const line = await buildResumeLine(SESSION, { escalationId: 'esc-1', expertName: null }, recapDeps(lines, new Error('groq down'), null).deps);
    assert.equal(line, "Thanks. Let's carry on with the demo.");
  });
});

describe('handback helpers', () => {
  it('recognises the continue cue and strips it', () => {
    for (const t of ['MetaMate, continue.', 'Okay metamate please carry on', 'Meta mate: resume']) assert.equal(isContinueCue(t), true, t);
    for (const t of ['Let us continue with pricing', 'MetaMate is great']) assert.equal(isContinueCue(t), false, t);
    assert.equal(stripContinueCue('That covers it. MetaMate, continue.'), 'That covers it. .');
  });

  it('grounding checks numbers against the source', () => {
    assert.equal(isGroundedRecap('Priya said 200 seats get a quote.', 'For 200 seats we quote'), true);
    assert.equal(isGroundedRecap('Priya said 300 seats get a quote.', 'For 200 seats we quote'), false);
    assert.equal(isGroundedRecap('', 'x'), false);
  });

  it('page titles are cleaned before being spoken', () => {
    assert.equal(composeResumeLine('Thanks.', '  Deals\n<script>  '), "Thanks. We're still on the Deals script page, so let's pick up from there.");
    assert.equal(composeResumeLine('Thanks.', '   '), "Thanks. Let's carry on with the demo.");
    assert.ok(composeResumeLine('Thanks.', 'x'.repeat(500)).length < 200);
  });
});
