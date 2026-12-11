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
const COOLDOWN_LOCAL_MS = 5_000;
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
      // Kokoro is local: a slow or failed sentence is not a rate limit, so only pause it briefly.
      const cooldown = name === 'kokoro' ? COOLDOWN_LOCAL_MS : /429|quota|rate/i.test(reason) ? COOLDOWN_QUOTA_MS : COOLDOWN_HARD_MS;
      cooldownUntil.set(name, Date.now() + cooldown);
      logger.warn('TTS provider failed', { provider: name, reason: reason.slice(0, 120) });
    }
  }
  throw new SpeechUnavailableError(attempted);
}

/** Bounded per-session cache so identical sentences (greeting, recap) are synthesized once. */
const CACHE_MAX = 20;
/** Stores in-flight promises too, so a request for a sentence that is already being synthesized
 *  (e.g. the prewarmed greeting) waits for that job instead of queueing a second synthesis. */
type CachedSpeech = SpeechResult & { provider: TtsProvider };
const caches = new Map<string, Map<string, Promise<CachedSpeech>>>();

export async function synthesizeSpeechCached(sessionId: string, text: string): Promise<CachedSpeech> {
  const key = text.trim().toLowerCase();
  let cache = caches.get(sessionId);
  if (!cache) caches.set(sessionId, (cache = new Map()));
  const hit = cache.get(key);
  if (hit) {
    usage.cacheHits++;
    return hit;
  }
  const job = synthesizeSpeech(text);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, job);
  const owner = cache;
  // Failures are not cached: the next request retries.
  job.catch(() => {
    if (owner.get(key) === job) owner.delete(key);
  });
  return job;
}

export function clearSpeechCache(sessionId: string): void {
  caches.delete(sessionId);
}


/** Synthesizes text ahead of time into the session cache (e.g. the greeting while the browser starts). Never throws. */
export async function prewarmSpeech(sessionId: string, text: string): Promise<void> {
  for (const part of splitForSpeech(text)) {
    try {
      await synthesizeSpeechCached(sessionId, part);
    } catch {
      return; // the live path will retry and surface any failure
    }
  }
}

/** Splits a reply into sentence-sized chunks so playback can start before the whole reply is synthesized. */
export function splitSentences(text: string, maxChunks = 4): string[] {
  const parts = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (parts.length <= maxChunks) return parts.length ? parts : [text.trim()];
  // Merge the tail so the number of inference calls stays bounded.
  return [...parts.slice(0, maxChunks - 1), parts.slice(maxChunks - 1).join(' ')];
}

/** Spoken chunks: local CPU synthesis takes ~1.1-1.5x the audio length, so long chunks delay speech
 *  and can hit the provider timeout. Keep each chunk short (the first one shorter still) so speech
 *  starts quickly and chunk N+1 is synthesized while chunk N plays. */
const SPEECH_CHUNK_MAX = 70;
const SPEECH_FIRST_CHUNK_MAX = 40;
const SPEECH_MAX_CHUNKS = 16;

/** Turns list formatting into speakable text: bullets and line breaks become pauses. */
export function speakableText(text: string): string {
  return text
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s*\n+\s*(?:[\u2022*\-]|\d+[.)])?\s*/g, ', ')
    .replace(/\u2022/g, ',')
    .replace(/:\s*,/g, ':')
    .replace(/,\s*,/g, ',')
    .replace(/^[,\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function packWords(sentence: string, limit: (index: number) => number, out: string[]): void {
  // Prefer comma boundaries, then word boundaries.
  const clauses = sentence.split(/(?<=,)\s+/);
  let current = '';
  const flush = (): void => {
    if (current) out.push(current);
    current = '';
  };
  for (const clause of clauses) {
    for (const word of clause.length > limit(out.length) ? clause.split(' ') : [clause]) {
      if (current && current.length + 1 + word.length > limit(out.length)) flush();
      current = current ? `${current} ${word}` : word;
    }
    if (current.endsWith(',') && current.length > limit(out.length) / 2) flush();
  }
  flush();
}

/** Splits a reply into short speakable chunks for pipelined synthesis. */
export function splitForSpeech(text: string): string[] {
  const out: string[] = [];
  const limit = (index: number): number => (index === 0 ? SPEECH_FIRST_CHUNK_MAX : SPEECH_CHUNK_MAX);
  for (const sentence of splitSentences(speakableText(text), Number.MAX_SAFE_INTEGER)) {
    if (sentence.length <= limit(out.length)) out.push(sentence);
    else packWords(sentence, limit, out);
  }
  if (out.length <= SPEECH_MAX_CHUNKS) return out.length ? out : [text.trim()];
  return [...out.slice(0, SPEECH_MAX_CHUNKS - 1), out.slice(SPEECH_MAX_CHUNKS - 1).join(' ')];
}
