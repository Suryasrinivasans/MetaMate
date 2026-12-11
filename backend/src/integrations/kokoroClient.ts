import { Worker } from 'node:worker_threads';
import { environment } from '../config/environment.js';
import { logger } from '../utils/logger.js';

/**
 * Local Kokoro-82M text-to-speech (open weights, ONNX on CPU). The model is loaded ONCE in a
 * dedicated worker thread (kokoroWorker.ts) and reused: on the main thread, inference stalled the
 * event loop for seconds, delaying database queries, LiveKit audio and screen-share frames.
 * Calls are serialized through a bounded queue so two agent sentences never synthesize in parallel.
 * No network is needed after the first download.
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

type WorkerMessage =
  | { type: 'ready' }
  | { type: 'init-error'; message: string }
  | { type: 'audio'; id: number; audio: Float32Array; sampleRate: number }
  | { type: 'error'; id: number; message: string };

interface Pending {
  resolve: (audio: { audio: Float32Array; sampleRate: number }) => void;
  reject: (error: Error) => void;
}

const MAX_QUEUE = 8;

let worker: Worker | null = null;
let loading: Promise<Worker> | null = null;
let state: KokoroState = 'idle';
let initMs: number | null = null;
let lastError: string | null = null;
let synthesized = 0;
let tail: Promise<unknown> = Promise.resolve();
let queued = 0;
let nextId = 1;
const pending = new Map<number, Pending>();

export function getKokoroStatus(): KokoroStatus {
  const k = environment.tts.kokoro;
  return { state, model: k.model, voice: k.voice, dtype: k.dtype, device: k.device, initMs, error: lastError, synthesized };
}

/** Under tsx (dev) this module is .ts, after `tsc` it is .js: start the sibling worker file either way. */
function workerUrl(): URL {
  return new URL(import.meta.url.endsWith('.ts') ? './kokoroWorker.ts' : './kokoroWorker.js', import.meta.url);
}

/** The worker must not keep a script alive while idle, but must while a request is in flight. */
function updateRef(): void {
  if (!worker) return;
  if (pending.size > 0 || loading) worker.ref();
  else worker.unref();
}

function failAll(error: Error): void {
  for (const [id, p] of pending) {
    pending.delete(id);
    p.reject(error);
  }
}

/** Loads the model once. Concurrent callers share the same promise; a failed load can be retried. */
export function warmupKokoro(): Promise<Worker> {
  if (worker && state === 'ready') return Promise.resolve(worker);
  if (loading) return loading;
  state = 'loading';
  lastError = null;
  const started = Date.now();
  const k = environment.tts.kokoro;
  loading = new Promise<Worker>((resolve, reject) => {
    const w = new Worker(workerUrl(), { workerData: { model: k.model, dtype: k.dtype, device: k.device, voice: k.voice } });
    let ready = false;
    w.on('message', (message: WorkerMessage) => {
      if (message.type === 'ready') {
        ready = true;
        worker = w;
        initMs = Date.now() - started;
        state = 'ready';
        logger.info('Kokoro TTS ready', { initMs, model: k.model, dtype: k.dtype, device: k.device, thread: 'worker' });
        resolve(w);
      } else if (message.type === 'init-error') {
        lastError = message.message;
      } else {
        const p = pending.get(message.id);
        if (!p) return;
        pending.delete(message.id);
        if (message.type === 'audio') p.resolve({ audio: message.audio, sampleRate: message.sampleRate });
        else p.reject(new Error(message.message));
      }
      updateRef();
    });
    w.on('error', (error: Error) => {
      lastError = error.message.slice(0, 300);
    });
    w.on('exit', (code) => {
      if (worker === w) worker = null;
      if (state === 'idle') return reject(new Error('Kokoro reset')); // terminated by resetKokoroForTests
      const error = new Error(lastError ?? `Kokoro worker exited (code ${code})`);
      failAll(error);
      if (!ready || state === 'ready') {
        state = 'failed';
        lastError = error.message;
        logger.error('Kokoro TTS failed to initialise or stopped', { error: error.message });
      }
      reject(error);
    });
  }).finally(() => {
    loading = null;
    updateRef();
  });
  // A rejected warmup must not become an unhandled rejection when nobody awaits it.
  loading.catch(() => undefined);
  return loading;
}

/** Waits up to `timeoutMs` for the model; resolves false (never throws) if it is not ready in time. */
export async function waitForKokoro(timeoutMs: number): Promise<boolean> {
  if (worker && state === 'ready') return true;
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
    const w = await warmupKokoro();
    const id = nextId++;
    const result = await new Promise<{ audio: Float32Array; sampleRate: number }>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      updateRef();
      w.postMessage({ type: 'synth', id, text });
    });
    synthesized++;
    return { pcm: floatToPcm16(result.audio), sampleRate: result.sampleRate };
  });
  tail = run.catch(() => undefined).finally(() => {
    queued--;
  });
  return run;
}

/** Test hook: stop the worker and drop the loaded model. */
export function resetKokoroForTests(): void {
  const w = worker;
  worker = null;
  loading = null;
  state = 'idle';
  initMs = null;
  lastError = null;
  synthesized = 0;
  failAll(new Error('Kokoro reset'));
  void w?.terminate();
}
