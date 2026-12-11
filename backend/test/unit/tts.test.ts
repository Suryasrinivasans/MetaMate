import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  getTtsUsage, resetTtsState, setTtsConfigOverride, splitSentences, SpeechUnavailableError,
  synthesizeSpeech, synthesizeSpeechCached, type TtsConfig,
} from '../../src/integrations/ttsClient.js';
import { floatToPcm16 } from '../../src/integrations/kokoroClient.js';

type Pcm = { pcm: Int16Array; sampleRate: number };
const tone = async (): Promise<Pcm> => ({ pcm: Int16Array.from({ length: 2400 }, (_, i) => Math.round(Math.sin(i / 10) * 8000)), sampleRate: 24000 });

function config(kokoro: () => Promise<Pcm>, gemini: () => Promise<Pcm>, fallback: TtsConfig['fallback'] = 'gemini'): { cfg: TtsConfig; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    cfg: {
      provider: 'kokoro',
      fallback,
      synthesizers: {
        kokoro: async () => { calls.push('kokoro'); return kokoro(); },
        gemini: async () => { calls.push('gemini'); return gemini(); },
      },
    },
  };
}

describe('tts provider selection (all providers mocked)', () => {
  beforeEach(() => resetTtsState());

  it('uses Kokoro when it works and never calls the fallback', async () => {
    const { cfg, calls } = config(tone, tone);
    assert.equal((await synthesizeSpeech('hello', cfg)).provider, 'kokoro');
    assert.deepEqual(calls, ['kokoro']);
  });
  it('falls back to Gemini when Kokoro fails', async () => {
    const { cfg, calls } = config(async () => { throw new Error('model failed to load'); }, tone);
    assert.equal((await synthesizeSpeech('hello', cfg)).provider, 'gemini');
    assert.deepEqual(calls, ['kokoro', 'gemini']);
  });
  it('throws SpeechUnavailableError listing providers when both fail', async () => {
    const { cfg } = config(async () => { throw new Error('boom'); }, async () => { throw new Error('quota 429'); });
    await assert.rejects(() => synthesizeSpeech('hello', cfg), (e: unknown) => e instanceof SpeechUnavailableError && e.attempted.join() === 'kokoro,gemini');
  });
  it('respects fallback=none', async () => {
    const { cfg, calls } = config(async () => { throw new Error('boom'); }, tone, 'none');
    await assert.rejects(() => synthesizeSpeech('hello', cfg), SpeechUnavailableError);
    assert.deepEqual(calls, ['kokoro']);
  });
  it('treats near-empty audio as a failure', async () => {
    const { cfg } = config(async () => ({ pcm: new Int16Array(10), sampleRate: 24000 }), async () => ({ pcm: new Int16Array(10), sampleRate: 24000 }));
    await assert.rejects(() => synthesizeSpeech('hello', cfg), SpeechUnavailableError);
  });
  it('does not repeatedly call a rate-limited provider (cooldown)', async () => {
    const { cfg, calls } = config(tone, async () => { throw new Error('429 quota'); }, 'none');
    cfg.provider = 'gemini';
    cfg.fallback = 'kokoro';
    for (const t of ['one', 'two', 'three']) await synthesizeSpeech(t, cfg);
    assert.deepEqual(calls, ['gemini', 'kokoro', 'kokoro', 'kokoro']); // Gemini only tried once
  });
  it('caches identical replies per session and counts hits', async () => {
    const { cfg, calls } = config(tone, tone);
    setTtsConfigOverride(cfg);
    await synthesizeSpeechCached('s1', 'Hello there');
    await synthesizeSpeechCached('s1', '  hello THERE ');
    await synthesizeSpeechCached('s2', 'Hello there');
    assert.deepEqual(calls, ['kokoro', 'kokoro']);
    assert.equal(getTtsUsage().cacheHits, 1);
  });
  it('bounds the session cache', async () => {
    const { cfg, calls } = config(tone, tone);
    setTtsConfigOverride(cfg);
    for (let i = 0; i < 25; i++) await synthesizeSpeechCached('s', 'sentence ' + i);
    await synthesizeSpeechCached('s', 'sentence 0');
    assert.equal(calls.length, 26);
  });
});

describe('pcm conversion', () => {
  it('converts float32 to signed 16-bit and preserves quiet audio', () => {
    const pcm = floatToPcm16(Float32Array.from([0, 0.5, -0.5, 0.25]));
    assert.deepEqual(Array.from(pcm), [0, 16384, -16384, 8192]);
  });
  it('scales hot peaks down instead of clipping', () => {
    const pcm = floatToPcm16(Float32Array.from([2, -2, 1]));
    assert.ok(Math.max(...pcm) <= 32767 && Math.min(...pcm) >= -32768);
    assert.equal(pcm[0]! > 30000, true);
    assert.equal(pcm[2]! > 15000 && pcm[2]! < 17000, true); // relative levels preserved
  });
  it('splits replies into bounded sentence chunks', () => {
    assert.deepEqual(splitSentences('Hello there. How are you? Fine!'), ['Hello there.', 'How are you?', 'Fine!']);
    assert.equal(splitSentences('A. B. C. D. E. F.').length, 4);
    assert.deepEqual(splitSentences('no punctuation'), ['no punctuation']);
  });
});
