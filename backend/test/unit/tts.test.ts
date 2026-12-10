import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { AppError } from '../../src/middleware/errorHandler.js';
import {
  getTtsUsage, openaiSpeech, pcmFromBytes, resetTtsState, SpeechUnavailableError, synthesizeSpeech,
  synthesizeSpeechCached, setTtsConfigOverride, type TtsConfig,
} from '../../src/integrations/ttsClient.js';

const tone = (n = 2400): { pcm: Int16Array; sampleRate: number } => ({
  pcm: Int16Array.from({ length: n }, (_, i) => Math.round(Math.sin(i / 10) * 8000)),
  sampleRate: 24000,
});

function config(openai: () => Promise<ReturnType<typeof tone>>, gemini: () => Promise<ReturnType<typeof tone>>, fallback: TtsConfig['fallback'] = 'gemini'): { cfg: TtsConfig; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    cfg: {
      provider: 'openai',
      fallback,
      synthesizers: {
        openai: async () => { calls.push('openai'); return openai(); },
        gemini: async () => { calls.push('gemini'); return gemini(); },
      },
    },
  };
}

describe('tts provider selection', () => {
  beforeEach(() => resetTtsState());
  it('uses OpenAI when it works and never calls the fallback', async () => {
    const { cfg, calls } = config(async () => tone(), async () => tone());
    const r = await synthesizeSpeech('hello', cfg);
    assert.equal(r.provider, 'openai');
    assert.deepEqual(calls, ['openai']);
  });
  it('falls back to Gemini when OpenAI is rate limited (after one bounded retry)', async () => {
    const { cfg, calls } = config(async () => { throw new AppError(502, 'OPENAI_TTS_429', 'rate limited'); }, async () => tone());
    const r = await synthesizeSpeech('hello', cfg);
    assert.equal(r.provider, 'gemini');
    assert.deepEqual(calls, ['openai', 'openai', 'gemini']);
  });
  it('does not retry non-retryable errors (e.g. bad key) but still falls back', async () => {
    const { cfg, calls } = config(async () => { throw new AppError(502, 'OPENAI_TTS_401', 'unauthorized'); }, async () => tone());
    await synthesizeSpeech('hello', cfg);
    assert.deepEqual(calls, ['openai', 'gemini']);
  });
  it('throws SpeechUnavailableError listing providers when both fail', async () => {
    const { cfg } = config(async () => { throw new AppError(502, 'OPENAI_TTS_500', 'x'); }, async () => { throw new Error('quota 429'); });
    await assert.rejects(() => synthesizeSpeech('hello', cfg), (e: unknown) => e instanceof SpeechUnavailableError && e.attempted.join() === 'openai,gemini');
  });
  it('respects fallback=none', async () => {
    const { cfg, calls } = config(async () => { throw new AppError(502, 'OPENAI_TTS_401', 'x'); }, async () => tone(), 'none');
    await assert.rejects(() => synthesizeSpeech('hello', cfg), SpeechUnavailableError);
    assert.deepEqual(calls, ['openai']);
  });
});

describe('pcm validation', () => {
  it('decodes little-endian signed 16-bit samples', () => {
    const bytes = Buffer.alloc(1000);
    bytes.writeInt16LE(-1234, 0);
    bytes.writeInt16LE(32767, 2);
    const r = pcmFromBytes(bytes, 24000);
    assert.equal(r.sampleRate, 24000);
    assert.equal(r.pcm[0], -1234);
    assert.equal(r.pcm[1], 32767);
    assert.equal(r.pcm.length, 500);
  });
  it('drops a trailing odd byte and rejects empty/tiny audio', () => {
    assert.equal(pcmFromBytes(Buffer.alloc(1001), 24000).pcm.length, 500);
    assert.throws(() => pcmFromBytes(Buffer.alloc(10), 24000), /no usable audio/);
  });
});

describe('cost controls (all OpenAI traffic mocked)', () => {
  beforeEach(() => resetTtsState());

  it('the test guard blocks real OpenAI requests (no fetch is made)', async () => {
    let fetched = 0;
    await assert.rejects(() => openaiSpeech('hi', (async () => { fetched++; return new Response(); }) as typeof fetch), /disabled in automated tests/);
    assert.equal(fetched, 0);
    assert.equal(getTtsUsage().openaiRequests, 0);
  });

  it('puts a failing provider in cooldown so it is not called on every sentence', async () => {
    const { cfg, calls } = config(async () => { throw new AppError(502, 'OPENAI_TTS_401', 'unauthorized'); }, async () => tone());
    await synthesizeSpeech('one', cfg);
    await synthesizeSpeech('two', cfg);
    await synthesizeSpeech('three', cfg);
    assert.deepEqual(calls, ['openai', 'gemini', 'gemini', 'gemini']);
  });

  it('caches identical replies per session and counts hits', async () => {
    const { cfg, calls } = config(async () => tone(), async () => tone());
    setTtsConfigOverride(cfg);
    await synthesizeSpeechCached('s1', 'Hello there');
    await synthesizeSpeechCached('s1', '  hello THERE ');
    await synthesizeSpeechCached('s2', 'Hello there');
    assert.deepEqual(calls, ['openai', 'openai']);
    assert.equal(getTtsUsage().cacheHits, 1);
  });

  it('bounds the session cache', async () => {
    const { cfg, calls } = config(async () => tone(), async () => tone());
    setTtsConfigOverride(cfg);
    for (let i = 0; i < 25; i++) await synthesizeSpeechCached('s', 'sentence ' + i);
    await synthesizeSpeechCached('s', 'sentence 0'); // evicted -> synthesized again
    assert.equal(calls.length, 26);
  });
});
