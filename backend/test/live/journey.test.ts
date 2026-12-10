import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { dispose } from '@livekit/rtc-node';
import { resetTtsState, setTtsConfigOverride } from '../../src/integrations/ttsClient.js';
import { activeBrowserCount } from '../../src/services/browserAutomationService.js';
import { addManualKnowledge } from '../../src/storage/productKnowledgeStore.js';
import { listMessages } from '../../src/storage/conversationStore.js';
import { getAnalytics } from '../../src/storage/analyticsStore.js';
import { listEvents } from '../../src/storage/sessionEventStore.js';
import { isSessionQuiet } from '../../src/services/agentState.js';
import { endDemo, handleHumanUtterance, onEscalationResolved, handleProspectText, startDemo } from '../../src/services/demoOrchestratorService.js';
import { getHandoffContext } from '../../src/services/escalationService.js';
import { listEscalationsForSession } from '../../src/storage/escalationStore.js';
import { getBrowserState } from '../../src/services/browserAutomationService.js';
import {
  LIVE_READY, closeDatabase, createFixture, restoreAvailability, setAllAvailability, snapshotAvailability,
} from './helpers.js';

/** Real Hyperbrowser + Groq + Gemini + Postgres. Opt-in: `npm run test:live -w @metamate/backend`. */
describe('live journey (text turns)', { skip: !LIVE_READY && 'provider keys not configured' }, () => {
  let fx: Awaited<ReturnType<typeof createFixture>>;
  let availability: Awaited<ReturnType<typeof snapshotAvailability>>;

  before(async () => {
    // MOCKED TTS (fixture tone): the journey validates logic, not a TTS provider, and must not spend TTS quota.
    resetTtsState();
    const tone = async (): Promise<{ pcm: Int16Array; sampleRate: number }> => ({ pcm: new Int16Array(24000), sampleRate: 24000 });
    setTtsConfigOverride({ provider: 'kokoro', fallback: 'none', synthesizers: { kokoro: tone, gemini: tone } });
    availability = await snapshotAvailability();
    fx = await createFixture();
    await addManualKnowledge(fx.productId, { kind: 'FEATURE', title: 'Checkboxes page', content: 'The Checkboxes page lets users toggle two checkboxes.', pageUrl: null });
    await startDemo(fx.sessionId);
  });
  after(async () => {
    await endDemo(fx.sessionId);
    // endDemo starts analytics asynchronously: wait for the row before deleting the session it references.
    for (let i = 0; i < 60 && !(await getAnalytics(fx.sessionId)); i++) await new Promise((r) => setTimeout(r, 1000));
    setTtsConfigOverride(null);
    await restoreAvailability(availability);
    await fx.cleanup();
    await closeDatabase();
    await dispose(); // release the LiveKit native runtime so the process exits by itself
  });

  it('answers from manual knowledge', async () => {
    const r = await handleProspectText(fx.sessionId, 'What does the Checkboxes page do?');
    assert.notEqual(r.intent, 'ERROR');
    assert.match(r.reply.toLowerCase(), /checkbox/);
  });

  it('navigates only with a verified page change', async () => {
    const before = (await getBrowserState(fx.sessionId)).currentUrl;
    await handleProspectText(fx.sessionId, 'Please open the Checkboxes page');
    const after = (await getBrowserState(fx.sessionId)).currentUrl;
    assert.notEqual(after, before);
    assert.match(after ?? '', /checkboxes/);
    const events = await listEvents(fx.sessionId);
    assert.ok(events.some((e) => e.eventType === 'browser:action-completed'));
  });

  it('does not invent an unknown capability or a price', async () => {
    const r = await handleProspectText(fx.sessionId, 'Does it have an AI voice cloning feature?');
    assert.doesNotMatch(r.reply, /\$\s?\d/);
    assert.doesNotMatch(r.reply.toLowerCase(), /^yes\b/);
    // An unknown capability may legitimately escalate (UNKNOWN_ANSWER); resume so the next tests start clean.
    await onEscalationResolved(fx.sessionId);
  });

  it('live handoff: assigns an owner, goes quiet, resumes on "MetaMate, continue"', async () => {
    const r = await handleProspectText(fx.sessionId, 'Can I get a 30% discount for 200 seats?');
    assert.equal(r.intent, 'ESCALATE');
    const [esc] = await listEscalationsForSession(fx.sessionId);
    assert.equal(esc?.status, 'ASSIGNED');
    assert.equal(isSessionQuiet(fx.sessionId), true);

    const ctx = await getHandoffContext(esc!.id);
    assert.ok(ctx.transcript.length >= 2);
    assert.match(ctx.trigger, /discount/i);
    assert.ok(ctx.coveredPath.length >= 1);

    const silent = await handleProspectText(fx.sessionId, 'Hello? Is anyone there?');
    assert.equal(silent.intent, 'HANDOFF_QUIET');
    assert.equal(silent.reply, '');

    const resumed = await handleHumanUtterance(fx.sessionId, 'We can discuss volume pricing. MetaMate, continue.', esc!.assignedTeamMemberId, 'Teammate');
    assert.equal(resumed, true);
    assert.equal(isSessionQuiet(fx.sessionId), false);
    const lastAgent = (await listMessages(fx.sessionId)).filter((m) => m.speaker === 'AGENT').at(-1);
    assert.match(lastAgent?.text ?? '', /continue|carry on|let's/i);
  });

  it('nobody available: follow-up path is NOT a live handoff', async () => {
    await setAllAvailability('OFFLINE');
    const r = await handleProspectText(fx.sessionId, 'I want to talk to a human about the contract');
    assert.equal(r.intent, 'ESCALATE');
    assert.equal(isSessionQuiet(fx.sessionId), false);
    assert.doesNotMatch(r.reply.toLowerCase(), /joining|asked .* to join|bringing in/);
    const escalations = await listEscalationsForSession(fx.sessionId);
    assert.equal(escalations[0]?.status, 'UNAVAILABLE');
  });

  it('ends cleanly: no browser left', async () => {
    await endDemo(fx.sessionId);
    assert.equal(activeBrowserCount(), 0);
  });
});
