import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { AudioFrame, AudioSource, AudioStream, LocalAudioTrack, Room, RoomEvent, TrackKind, TrackPublishOptions, TrackSource, VideoStream } from '@livekit/rtc-node';
import { dispose } from '@livekit/rtc-node';
import fs from 'node:fs';
import { setTtsConfigOverride, resetTtsState } from '../../src/integrations/ttsClient.js';
import { getAnalytics } from '../../src/storage/analyticsStore.js';
import { listEvents } from '../../src/storage/sessionEventStore.js';
import { createAgentToken, getLivekitUrl } from '../../src/integrations/livekitAgentToken.js';
import { activeBrowserCount, getBrowserState } from '../../src/services/browserAutomationService.js';
import { endDemo, startDemo } from '../../src/services/demoOrchestratorService.js';
import { getSpeechStats, wavFromPcm } from '../../src/services/voiceService.js';
import { listMessages } from '../../src/storage/conversationStore.js';
import { LIVEKIT_READY, LIVE_READY, closeDatabase, createFixture } from './helpers.js';

/**
 * MOCKED TTS: the agent's voice is a local tone fixture, so this suite validates LiveKit audio publication,
 * VAD, real Groq STT, navigation and cleanup WITHOUT spending OpenAI/Gemini TTS quota. It does NOT validate
 * a real TTS provider; see ttsProviders.test.ts (explicit opt-in) for that.
 */
const QUESTION_PCM = new Int16Array(
  (() => { const b = fs.readFileSync(new URL('../fixtures/checkboxes-question.s16le-24k.pcm', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); })(),
);
const fixtureTone = async (): Promise<{ pcm: Int16Array; sampleRate: number }> => ({
  pcm: Int16Array.from({ length: 24000 * 2 }, (_, i) => Math.round(Math.sin((2 * Math.PI * 440 * i) / 24000) * 6000)),
  sampleRate: 24000,
});

async function waitForAnalytics(sessionId: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (await getAnalytics(sessionId)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

describe('live LiveKit voice pipeline (mocked TTS fixture, real LiveKit + Groq STT + Hyperbrowser)', { skip: !(LIVE_READY && LIVEKIT_READY) && 'provider or LiveKit keys not configured' }, () => {
  describe('in a LiveKit room', () => {
    let fx: Awaited<ReturnType<typeof createFixture>>;
    const viewer = new Room();
    const seen = { video: 0, agentAudioFrames: 0 };

    before(async () => {
      resetTtsState();
      setTtsConfigOverride({ provider: 'gemini', fallback: 'none', synthesizers: { openai: fixtureTone, gemini: fixtureTone } });
      fx = await createFixture();
      await startDemo(fx.sessionId);
      viewer.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === TrackKind.KIND_VIDEO) void (async () => { for await (const _f of new VideoStream(track)) seen.video++; })();
        if (track.kind === TrackKind.KIND_AUDIO) void (async () => { for await (const _f of new AudioStream(track, 24000, 1)) seen.agentAudioFrames++; })();
      });
      await viewer.connect(getLivekitUrl(), await createAgentToken(fx.roomName, 'live-prospect', 'Prospect'), { autoSubscribe: true });
    });
    after(async () => {
      setTtsConfigOverride(null);
      await viewer.disconnect();
      await endDemo(fx.sessionId);
      await waitForAnalytics(fx.sessionId);
      await fx.cleanup();
      await closeDatabase();
      await dispose(); // release the LiveKit native runtime so the process can exit on its own
    });

    it('a second participant receives the product screen as a video track', async () => {
      // Static pages only produce periodic frames; wait up to 20 s for a few to arrive.
      const deadline = Date.now() + 20_000;
      while (seen.video < 3 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 500));
      assert.ok(seen.video >= 3, `video frames received: ${seen.video}`);
    });

    it('spoken question is transcribed, answered, navigated, and the reply is audible in the room', async () => {
      const q = { pcm: QUESTION_PCM, sampleRate: 24000 };
      const framesBefore = seen.agentAudioFrames;
      const src = new AudioSource(24000, 1);
      await viewer.localParticipant!.publishTrack(LocalAudioTrack.createAudioTrack('mic', src), new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }));
      for (let i = 0; i < q.pcm.length; i += 240) {
        const s = q.pcm.slice(i, i + 240);
        await src.captureFrame(new AudioFrame(s.length === 240 ? s : Int16Array.from({ length: 240 }, (_, k) => s[k] ?? 0), 24000, 1, 240));
      }
      await src.waitForPlayout();
      await src.captureFrame(new AudioFrame(new Int16Array(24000), 24000, 1, 24000)); // 1 s silence ends the utterance
      const deadline = Date.now() + 60_000;
      let url: string | null = null;
      while (Date.now() < deadline) {
        url = (await getBrowserState(fx.sessionId)).currentUrl;
        if (/checkboxes/.test(url ?? '')) break;
        await new Promise((r) => setTimeout(r, 2000));
      }
      assert.match(url ?? '', /checkboxes/, 'agent navigated after hearing the question');
      const transcript = (await listMessages(fx.sessionId)).map((m) => `${m.speaker}: ${m.text}`);
      assert.ok(transcript.some((l) => l.startsWith('PROSPECT:') && /checkbox/i.test(l)), transcript.join(' | '));
      // The reply must be audible: wait for NEW agent audio after the question, never accept the greeting.
      const audioDeadline = Date.now() + 40_000;
      while (seen.agentAudioFrames <= framesBefore + 50 && Date.now() < audioDeadline) await new Promise((r) => setTimeout(r, 500));
      const stats = getSpeechStats(fx.sessionId);
      const events = await listEvents(fx.sessionId);
      assert.equal(events.filter((e) => e.eventType === 'agent:audio-failed').length, 0, 'no audio-failed events');
      assert.equal(stats.failed, 0, `speech failures: ${stats.failed}`);
      assert.ok(stats.spoken >= 2, `agent voiced greeting and reply (spoken=${stats.spoken})`);
      assert.ok(seen.agentAudioFrames > framesBefore + 50, `new agent audio after the question (frames before=${framesBefore}, after=${seen.agentAudioFrames})`);
    });

    it('ends cleanly', async () => {
      await endDemo(fx.sessionId);
      assert.equal(activeBrowserCount(), 0);
    });
  });
});
