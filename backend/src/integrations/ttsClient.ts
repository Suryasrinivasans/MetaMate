import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger } from '../utils/logger.js';
import { geminiSpeech, type SpeechResult } from './aiProviderClient.js';

/**
 * Text-to-speech with a primary provider and a fallback. Every provider returns raw 16-bit mono PCM
 * (OpenAI: 24 kHz s16le), so the LiveKit publishing pipeline is unchanged.
 * Bounded: each provider gets a hard timeout and at most one retry on 429/5xx/timeout.
 */
export type TtsProvider = 'openai' | 'gemini';
export type SpeechSynthesizer = (text: string) => Promise<SpeechResult>;

export class SpeechUnavailableError extends Error {
  constructor(public readonly attempted: TtsProvider[]) {
    super(`Speech unavailable (tried: ${attempted.join(', ') || 'none'})`);
    this.name = 'SpeechUnavailableError';
  }
}

const OPENAI_TIMEOUT_MS = 15_000;
const COOLDOWN_QUOTA_MS = 60_000;
const COOLDOWN_AUTH_MS = 5 * 60_000;
const GEMINI_TIMEOUT_MS = 20_000;
const MAX_TEXT_CHARS = 400; // replies are 1-3 spoken sentences; cap cost and latency

/**
 * Real OpenAI calls are refused inside automated test runs (node --test sets NODE_TEST_CONTEXT)
 * unless RUN_OPENAI_LIVE_TESTS=true, so a configured key can never be spent by accident.
 */
function openaiBlockedByTestGuard(): boolean {
  return Boolean(process.env.NODE_TEST_CONTEXT) && process.env.RUN_OPENAI_LIVE_TESTS !== 'true';
}

const usage = { openaiRequests: 0, openaiFailures: 0, geminiRequests: 0, cacheHits: 0 };
/** Counters only; never includes keys, prompts or responses. */
export function getTtsUsage(): Readonly<typeof usage> {
  return { ...usage };
}
export function noteCacheHit(): void {
  usage.cacheHits++;
}

const cooldownUntil = new Map<TtsProvider, number>();
/** Test hook: clears counters, cooldowns and any config override. */
export function resetTtsState(): void {
  usage.openaiRequests = usage.openaiFailures = usage.geminiRequests = usage.cacheHits = 0;
  cooldownUntil.clear();
  configOverride = null;
}
let configOverride: TtsConfig | null = null;
/** Test/rehearsal hook: replace the synthesizers (e.g. with prerecorded fixtures). */
export function setTtsConfigOverride(config: TtsConfig | null): void {
  configOverride = config;
}

export async function openaiSpeech(text: string, fetchImpl: typeof fetch = fetch): Promise<SpeechResult> {
  const { openaiApiKey, openaiModel, openaiVoice } = environment.tts;
  if (openaiBlockedByTestGuard()) throw new AppError(503, 'OPENAI_BLOCKED_IN_TESTS', 'Real OpenAI calls are disabled in automated tests (set RUN_OPENAI_LIVE_TESTS=true)');
  if (!openaiApiKey) throw new AppError(503, 'OPENAI_NOT_CONFIGURED', 'OPENAI_API_KEY is not configured');
  usage.openaiRequests++;
  const response = await fetchImpl('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${openaiApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: openaiModel, voice: openaiVoice, input: text.slice(0, MAX_TEXT_CHARS), response_format: 'pcm' }),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
  });
  if (!response.ok) {
    usage.openaiFailures++;
    // Status only: the body can echo request details and must not be logged wholesale.
    throw new AppError(502, `OPENAI_TTS_${response.status}`, `OpenAI speech failed (${response.status})`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return pcmFromBytes(bytes, 24_000);
}

/** Validates and converts little-endian signed 16-bit PCM bytes. */
export function pcmFromBytes(bytes: Buffer, sampleRate: number): SpeechResult {
  const even = bytes.length - (bytes.length % 2);
  if (even < 480) throw new AppError(502, 'TTS_EMPTY_AUDIO', 'Speech provider returned no usable audio');
  const pcm = new Int16Array(even / 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.readInt16LE(i * 2);
  return { pcm, sampleRate };
}

function isRetryable(error: unknown): boolean {
  const text = `${error instanceof AppError ? error.code : ''} ${error instanceof Error ? error.message : ''}`;
  return /429|5\d\d|timeout|aborted|timed out|ECONNRESET|fetch failed|quota|rate/i.test(text);
}

async function withTimeout<T>(run: () => Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function attempt(name: TtsProvider, run: SpeechSynthesizer, text: string, timeoutMs: number): Promise<SpeechResult> {
  for (let n = 1; ; n++) {
    try {
      return await withTimeout(() => run(text), timeoutMs);
    } catch (error) {
      if (n >= 2 || !isRetryable(error)) throw error;
      logger.warn('TTS retrying', { provider: name });
      await new Promise((r) => setTimeout(r, 800));
    }
  }
}

export interface TtsConfig {
  provider: TtsProvider;
  fallback: TtsProvider | 'none';
  synthesizers: Record<TtsProvider, SpeechSynthesizer>;
}

export function defaultTtsConfig(): TtsConfig {
  if (configOverride) return configOverride;
  return {
    provider: environment.tts.provider,
    fallback: environment.tts.fallbackProvider,
    synthesizers: { openai: (t) => openaiSpeech(t), gemini: (t) => { usage.geminiRequests++; return geminiSpeech(t); } },
  };
}

/** Returns PCM from the first working provider, or throws SpeechUnavailableError listing what was tried. */
export async function synthesizeSpeech(text: string, config: TtsConfig = defaultTtsConfig()): Promise<SpeechResult & { provider: TtsProvider }> {
  const order: TtsProvider[] = [config.provider];
  if (config.fallback !== 'none' && config.fallback !== config.provider) order.push(config.fallback);
  const attempted: TtsProvider[] = [];
  for (const name of order) {
    if ((cooldownUntil.get(name) ?? 0) > Date.now()) {
      logger.warn('TTS provider in cooldown; skipping', { provider: name });
      continue;
    }
    attempted.push(name);
    try {
      const result = await attempt(name, config.synthesizers[name], text, name === 'openai' ? OPENAI_TIMEOUT_MS : GEMINI_TIMEOUT_MS);
      return { ...result, provider: name };
    } catch (error) {
      const code = `${error instanceof AppError ? error.code : ''} ${error instanceof Error ? error.message : ''}`;
      const auth = /401|403|insufficient|billing|not.?configured|BLOCKED/i.test(code);
      // Back off so a failing provider is not hammered (and billed) on every sentence.
      cooldownUntil.set(name, Date.now() + (auth ? COOLDOWN_AUTH_MS : COOLDOWN_QUOTA_MS));
      logger.warn('TTS provider failed', { provider: name, reason: error instanceof AppError ? error.code : error instanceof Error ? error.message.slice(0, 80) : 'unknown' });
    }
  }
  throw new SpeechUnavailableError(attempted);
}

/** Bounded per-session cache so identical sentences (greeting, recap) are synthesized once. */
const CACHE_MAX = 20;
const caches = new Map<string, Map<string, SpeechResult & { provider: TtsProvider }>>();

export async function synthesizeSpeechCached(sessionId: string, text: string): Promise<SpeechResult & { provider: TtsProvider }> {
  const key = text.trim().toLowerCase();
  let cache = caches.get(sessionId);
  if (!cache) caches.set(sessionId, (cache = new Map()));
  const hit = cache.get(key);
  if (hit) {
    noteCacheHit();
    return hit;
  }
  const result = await synthesizeSpeech(text);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, result);
  return result;
}

export function clearSpeechCache(sessionId: string): void {
  caches.delete(sessionId);
}

/** Cheap check that never prints the key. */
export function ttsConfigured(): { openai: boolean; gemini: boolean } {
  return { openai: Boolean(environment.tts.openaiApiKey), gemini: Boolean(environment.geminiApiKey) };
}
