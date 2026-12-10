import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { dispose } from '@livekit/rtc-node';
import { resetTtsState, setTtsConfigOverride } from '../../src/integrations/ttsClient.js';
import { getSpeaker } from '../../src/services/agentState.js';
import { setEventEmitter } from '../../src/services/sessionHooks.js';
import { getSpeechStats, startVoice, stopVoice } from '../../src/services/voiceService.js';
import { LIVEKIT_READY } from './helpers.js';

/** Real LiveKit room, both TTS providers forced to fail: the text path must surface `agent:audio-failed`, never silent success. */
describe('agent:audio-failed when every TTS provider fails', { skip: !LIVEKIT_READY && 'LiveKit keys not configured' }, () => {
  const sessionId = `audio-failed-${Date.now()}`;
  after(async () => {
    setEventEmitter(null);
    resetTtsState();
    await stopVoice(sessionId);
    await dispose();
  });

  it('publishes the event with the attempted providers and counts a failure', async () => {
    const failing = async (): Promise<never> => { throw new Error('forced failure'); };
    resetTtsState();
    setTtsConfigOverride({ provider: 'kokoro', fallback: 'gemini', synthesizers: { kokoro: failing, gemini: failing } });
    const events: Array<{ type: string; payload: { providers?: string[] } }> = [];
    setEventEmitter((e) => { events.push(e as never); });
    await startVoice(sessionId, `audio-failed-${Date.now()}`, { onProspect: async () => undefined, onHuman: async () => undefined });
    await getSpeaker(sessionId)!('This reply cannot be voiced.');
    for (let i = 0; i < 50 && !events.some((e) => e.type === 'agent:audio-failed'); i++) await new Promise((r) => setTimeout(r, 100));
    const failed = events.find((e) => e.type === 'agent:audio-failed');
    assert.ok(failed, 'agent:audio-failed must be emitted');
    assert.deepEqual(failed.payload.providers, ['kokoro', 'gemini']);
    assert.equal(getSpeechStats(sessionId).failed, 1);
    assert.equal(getSpeechStats(sessionId).spoken, 0);
  });
});
