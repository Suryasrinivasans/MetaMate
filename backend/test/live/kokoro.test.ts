import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { getKokoroStatus, kokoroSpeech, resetKokoroForTests, warmupKokoro } from '../../src/integrations/kokoroClient.js';
import { rms } from '../../src/services/voiceService.js';

/** REAL local Kokoro inference (no network after the model is cached, no cloud quota). */
describe('local Kokoro TTS (real model)', () => {
  after(() => resetKokoroForTests());

  it('initialises once and reports readiness', async () => {
    assert.equal(getKokoroStatus().state, 'idle');
    const [a, b] = await Promise.all([warmupKokoro(), warmupKokoro()]);
    assert.equal(a, b, 'concurrent warmups share one model');
    const status = getKokoroStatus();
    assert.equal(status.state, 'ready');
    assert.ok(status.initMs !== null && status.initMs > 0);
  });

  it('synthesizes non-silent 24 kHz mono PCM for dynamic text, and reuses the model', async () => {
    const before = getKokoroStatus();
    const sentences = ['Hello, I am MetaMate.', 'The checkboxes page lets you toggle two checkboxes.', 'One moment, bringing in a teammate.'];
    let previous: Int16Array | null = null;
    for (const text of sentences) {
      const t = Date.now();
      const audio = await kokoroSpeech(text);
      const seconds = audio.pcm.length / audio.sampleRate;
      assert.equal(audio.sampleRate, 24000);
      assert.ok(seconds > 0.6, `"${text}" -> ${seconds}s`);
      assert.ok(rms(audio.pcm) > 300, 'audio is not silence');
      assert.ok(Math.max(...audio.pcm) <= 32767 && Math.min(...audio.pcm) >= -32768);
      if (previous) assert.ok(previous.length !== audio.pcm.length || previous.some((v, i) => v !== audio.pcm[i]), 'different text gives different audio');
      previous = audio.pcm;
      console.log(`    kokoro "${text.slice(0, 30)}": ${seconds.toFixed(1)}s audio in ${Date.now() - t} ms`);
    }
    assert.equal(getKokoroStatus().initMs, before.initMs, 'model was not reloaded');
    assert.equal(getKokoroStatus().synthesized, before.synthesized + sentences.length);
  });

  it('serializes overlapping requests without failing', async () => {
    const results = await Promise.all(['First one.', 'Second one.', 'Third one.'].map((t) => kokoroSpeech(t)));
    assert.ok(results.every((r) => r.pcm.length > 0));
  });
});
