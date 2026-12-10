import { environment } from '../config/environment.js';
import { logger } from '../utils/logger.js';
import { geminiSpeech, type SpeechResult } from './aiProviderClient.js';
import { kokoroSpeech } from './kokoroClient.js';

/**
 * Text-to-speech with a primary provider (local Kokoro) and an optional fallback (Gemini).
 * Every provider returns raw 16-bit mono PCM, so the LiveKit publishing pipeline is provider-agnostic.
 * Bounded: per-provider timeout; a failing provider enters a cooldown so it is not hammered
 * (a rate-limited Gemini is never retried on every sentence).
 */
export type TtsProvider = 'kokoro' | 'gemini';
export type SpeechSynthesizer = (text: string) => Promise<SpeechResult>;

export class SpeechUnavailableError extends Error {
  constructor(public readonly attempted: TtsProvider[]) {
    super(`Speech unavailable (tried: ${attempted.join(', ') || 'none'})`);
    this.name = 'SpeechUnavailableError';
  }
}

const KOKORO_TIMEOUT_MS = 30_000;
const GEMINI_TIMEOUT_MS = 20_000;
const COOLDOWN_QUOTA_MS = 60_000;
const COOLDOWN_HARD_MS = 5 * 60_000;
/** Replies are 1-3 spoken sentences; the cap bounds latency and cost. */
const MAX_TEXT_CHARS = 400;

const usage = { kokoroRequests: 0, geminiRequests: 0, failures: 0, cacheHits: 0 };
/** Counters only; never includes prompts, audio or credentials. */
export function getTtsUsage(): Readonly<typeof usage> {
  return { ...usage };
}

const cooldownUntil = new Map<TtsProvider, number>();
let configOverride: TtsConfig | null = null;

/** Test hook: clears counters, cooldowns and any config override. */
export function resetTtsState(): void {
  usage.kokoroRequests = usage.geminiRequests = usage.failures = usage.cacheHits = 0;
  cooldownUntil.clear();
  configOverride = null;
  caches.clear();
}

/** Test/rehearsal hook: replace the synthesizers (e.g. with prerecorded fixtures). */
export function setTtsConfigOverride(config: TtsConfig | null): void {
  configOverride = config;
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
    synthesizers: {
      kokoro: (t) => {
        usage.kokoroRequests++;
        return kokoroSpeech(t);
      },
      gemini: (t) => {
        usage.geminiRequests++;
        return geminiSpeech(t);
      },
    },
  };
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

/** Returns PCM from the first working provider, or throws SpeechUnavailableError listing what was tried. */
export async function synthesizeSpeech(
  text: string,
  config: TtsConfig = defaultTtsConfig(),
): Promise<SpeechResult & { provider: TtsProvider }> {
  const input = text.trim().slice(0, MAX_TEXT_CHARS);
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
      const result = await withTimeout(() => config.synthesizers[name](input), name === 'kokoro' ? KOKORO_TIMEOUT_MS : GEMINI_TIMEOUT_MS);
      if (result.pcm.length < 240) throw new Error('empty audio');
      return { ...result, provider: name };
    } catch (error) {
      usage.failures++;
      const reason = error instanceof Error ? error.message : String(error);
      // Rate limits back off briefly; anything else (model failed to load, bad key) backs off longer.
      cooldownUntil.set(name, Date.now() + (/429|quota|rate/i.test(reason) ? COOLDOWN_QUOTA_MS : COOLDOWN_HARD_MS));
      logger.warn('TTS provider failed', { provider: name, reason: reason.slice(0, 120) });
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
    usage.cacheHits++;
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

/** Splits a reply into sentence-sized chunks so playback can start before the whole reply is synthesized. */
export function splitSentences(text: string, maxChunks = 4): string[] {
  const parts = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (parts.length <= maxChunks) return parts.length ? parts : [text.trim()];
  // Merge the tail so the number of inference calls stays bounded.
  return [...parts.slice(0, maxChunks - 1), parts.slice(maxChunks - 1).join(' ')];
}
