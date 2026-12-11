import { environment } from '../config/environment.js';
import { logger } from '../utils/logger.js';

/**
 * Local Kokoro-82M text-to-speech (open weights, runs in this Node process via ONNX on CPU).
 * The model is loaded ONCE and reused; inference calls are serialized through a bounded queue so
 * two agent sentences never synthesize in parallel. No network is needed after the first download.
 */
export interface KokoroAudio {
  /** 16-bit mono PCM */
  pcm: Int16Array;
  sampleRate: number;
}

export type KokoroState = 'idle' | 'loading' | 'ready' | 'failed';
export interface KokoroStatus {
  state: KokoroState;
  model: string;
  voice: string;
  dtype: string;
  device: string;
  /** Milliseconds the one-time model load took (null until ready). */
  initMs: number | null;
  error: string | null;
  synthesized: number;
}

interface KokoroModel {
  generate(text: string, options: { voice: string }): Promise<{ audio: Float32Array; sampling_rate: number }>;
}

const MAX_QUEUE = 8;

let model: KokoroModel | null = null;
let loading: Promise<KokoroModel> | null = null;
let state: KokoroState = 'idle';
let initMs: number | null = null;
let lastError: string | null = null;
let synthesized = 0;
let tail: Promise<unknown> = Promise.resolve();
let queued = 0;

export function getKokoroStatus(): KokoroStatus {
  const k = environment.tts.kokoro;
  return { state, model: k.model, voice: k.voice, dtype: k.dtype, device: k.device, initMs, error: lastError, synthesized };
}

/** Loads the model once. Concurrent callers share the same promise; a failed load can be retried. */
export function warmupKokoro(): Promise<KokoroModel> {
  if (model) return Promise.resolve(model);
  if (loading) return loading;
  state = 'loading';
  lastError = null;
  const started = Date.now();
  const k = environment.tts.kokoro;
  loading = (async () => {
    try {
      const { KokoroTTS } = await import('kokoro-js');
      const loaded = (await KokoroTTS.from_pretrained(k.model, {
        dtype: k.dtype as 'q8',
        device: k.device as 'cpu',
      })) as unknown as KokoroModel;
      // First inference initialises ONNX kernels; do it now so the first real reply is not slow.
      await loaded.generate('Ready.', { voice: k.voice });
      model = loaded;
      initMs = Date.now() - started;
      state = 'ready';
      logger.info('Kokoro TTS ready', { initMs, model: k.model, dtype: k.dtype, device: k.device });
      return loaded;
    } catch (error) {
      state = 'failed';
      lastError = error instanceof Error ? error.message.slice(0, 300) : 'unknown error';
      logger.error('Kokoro TTS failed to initialise', { error: lastError });
      throw error;
    } finally {
      loading = null;
    }
  })();
  // A rejected warmup must not become an unhandled rejection when nobody awaits it.
  loading.catch(() => undefined);
  return loading;
}

/** Waits up to `timeoutMs` for the model; resolves false (never throws) if it is not ready in time. */
export async function waitForKokoro(timeoutMs: number): Promise<boolean> {
  if (model) return true;
  try {
    await Promise.race([
      warmupKokoro(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs).unref()),
    ]);
    return true;
  } catch {
    return false;
  }
}

/** Float32 [-1,1] -> Int16 with peak protection: quiet audio is left alone, hot peaks are scaled down, never clipped. */
export function floatToPcm16(samples: Float32Array): Int16Array {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = peak > 0.98 ? 0.98 / peak : 1;
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, (samples[i] ?? 0) * gain));
    out[i] = Math.round(v < 0 ? v * 0x8000 : v * 0x7fff);
  }
  return out;
}

export async function kokoroSpeech(text: string): Promise<KokoroAudio> {
  if (queued >= MAX_QUEUE) throw new Error('Kokoro synthesis queue is full');
  queued++;
  const run = tail.then(async () => {
    const loaded = await warmupKokoro();
    const result = await loaded.generate(text, { voice: environment.tts.kokoro.voice });
    synthesized++;
    return { pcm: floatToPcm16(result.audio), sampleRate: result.sampling_rate };
  });
  tail = run.catch(() => undefined).finally(() => {
    queued--;
  });
  return run;
}

/** Test hook: drop the loaded model. */
export function resetKokoroForTests(): void {
  model = null;
  loading = null;
  state = 'idle';
  initMs = null;
  lastError = null;
  synthesized = 0;
}
