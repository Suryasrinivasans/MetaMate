import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { AudioFrame, AudioSource, AudioStream, LocalAudioTrack, Room, RoomEvent, TrackKind, TrackPublishOptions, TrackSource, VideoStream } from '@livekit/rtc-node';
import { geminiSpeech, groqTranscribe } from '../../src/integrations/aiProviderClient.js';
import { createAgentToken, getLivekitUrl } from '../../src/integrations/livekitAgentToken.js';
import { activeBrowserCount, getBrowserState } from '../../src/services/browserAutomationService.js';
import { endDemo, startDemo } from '../../src/services/demoOrchestratorService.js';
import { wavFromPcm } from '../../src/services/voiceService.js';
import { listMessages } from '../../src/storage/conversationStore.js';
import { LIVEKIT_READY, LIVE_READY, closeDatabase, createFixture } from './helpers.js';

describe('live voice + LiveKit publication', { skip: !(LIVE_READY && LIVEKIT_READY) && 'provider or LiveKit keys not configured' }, () => {
  it('TTS then STT round trip returns the spoken sentence', async () => {
    const speech = await geminiSpeech('Show me the checkboxes page please.');
    const text = await groqTranscribe(wavFromPcm(speech.pcm, speech.sampleRate), 'clip.wav');
    assert.match(text.toLowerCase(), /checkbox/);
  });

  describe('in a LiveKit room', () => {
    let fx: Awaited<ReturnType<typeof createFixture>>;
    const viewer = new Room();
    const seen = { video: 0, agentAudioFrames: 0 };

    before(async () => {
      fx = await createFixture();
      await startDemo(fx.sessionId);
      viewer.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === TrackKind.KIND_VIDEO) void (async () => { for await (const _f of new VideoStream(track)) seen.video++; })();
        if (track.kind === TrackKind.KIND_AUDIO) void (async () => { for await (const _f of new AudioStream(track, 24000, 1)) seen.agentAudioFrames++; })();
      });
      await viewer.connect(getLivekitUrl(), await createAgentToken(fx.roomName, 'live-prospect', 'Prospect'), { autoSubscribe: true });
    });
    after(async () => {
      await viewer.disconnect();
      await endDemo(fx.sessionId);
      await new Promise((r) => setTimeout(r, 6000));
      await fx.cleanup();
      await closeDatabase();
    });

    it('a second participant receives the product screen as a video track', async () => {
      // Static pages only produce periodic frames; wait up to 20 s for a few to arrive.
      const deadline = Date.now() + 20_000;
      while (seen.video < 3 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 500));
      assert.ok(seen.video >= 3, `video frames received: ${seen.video}`);
    });

    it('spoken question is transcribed, answered, navigated, and the reply is audible in the room', async () => {
      const q = await geminiSpeech('Hi, can you show me the checkboxes page please?');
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
      assert.ok(seen.agentAudioFrames > 0, 'agent audio track received');
    });

    it('ends cleanly', async () => {
      await endDemo(fx.sessionId);
      assert.equal(activeBrowserCount(), 0);
    });
  });
});
