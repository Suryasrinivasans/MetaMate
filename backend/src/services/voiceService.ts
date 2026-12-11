import { AudioFrame, AudioStream, type RemoteAudioTrack, type RemoteParticipant } from '@livekit/rtc-node';
import { groqTranscribe } from '../integrations/aiProviderClient.js';
import { SpeechUnavailableError, clearSpeechCache, splitForSpeech, synthesizeSpeechCached } from '../integrations/ttsClient.js';
import {
  AGENT_SAMPLE_RATE,
  connectAgent,
  getConnection,
  onRemoteAudio,
  publishAudio,
  type AgentConnection,
} from '../integrations/livekitAgentClient.js';
import { logger } from '../utils/logger.js';
import { clearSpeaker, isSessionQuiet, setSpeaker } from './agentState.js';
import { emitAgentStatus, publish } from './sessionHooks.js';

/**
 * Turn-based voice: prospect mic -> energy VAD -> Groq Whisper -> handler -> Gemini TTS -> agent audio track.
 * No streaming. If the prospect starts speaking while the agent talks, playback is cut and the queue dropped.
 */
export interface VoiceHandlers {
  /** Prospect said something (already transcribed). */
  onProspect: (text: string) => Promise<void>;
  /** A human teammate said something. */
  onHuman: (text: string, participant: RemoteParticipant) => Promise<void>;
}

interface VoiceSession {
  roomName: string;
  connection: AgentConnection;
  queue: Promise<void>;
  epoch: number; // bumped on interrupt; stale queued speech checks it
  speaking: boolean;
  stopped: boolean;
}

const sessions = new Map<string, VoiceSession>();
const speechStats = new Map<string, { spoken: number; failed: number }>();

function stats(sessionId: string): { spoken: number; failed: number } {
  let s = speechStats.get(sessionId);
  if (!s) speechStats.set(sessionId, (s = { spoken: 0, failed: 0 }));
  return s;
}

/** How many agent replies were voiced vs. failed (for tests and diagnostics). */
export function getSpeechStats(sessionId: string): { spoken: number; failed: number } {
  return { ...stats(sessionId) };
}

const VAD_RATE = 16_000;
const SPEECH_RMS = 700; // int16 RMS threshold; tuned for typical mic levels
const END_SILENCE_MS = 900;
const MIN_SPEECH_MS = 350;
const MAX_UTTERANCE_MS = 20_000;

export function wavFromPcm(pcm: Int16Array, sampleRate: number): Buffer {
  const data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export function rms(samples: Int16Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}

export function isVoiceActive(sessionId: string): boolean {
  return sessions.has(sessionId);
}

/** Connects the agent to the room, publishes its voice track and starts listening to participants. */
export async function startVoice(sessionId: string, roomName: string, handlers: VoiceHandlers): Promise<void> {
  if (sessions.has(sessionId)) return;
  const connection = await connectAgent(roomName);
  await publishAudio(connection);
  const voice: VoiceSession = { roomName, connection, queue: Promise.resolve(), epoch: 0, speaking: false, stopped: false };
  sessions.set(sessionId, voice);
  setSpeaker(sessionId, (text) => enqueueSpeech(sessionId, text));
  const agentIdentity = connection.room.localParticipant?.identity;
  onRemoteAudio(connection, (track, participant) => {
    if (participant.identity === agentIdentity) return;
    void listen(sessionId, voice, track, participant, handlers).catch((error: unknown) =>
      logger.warn('Voice listener ended', { sessionId, error: error instanceof Error ? error.message : String(error) }),
    );
  });
  logger.info('Voice pipeline started', { sessionId });
}

export async function stopVoice(sessionId: string): Promise<void> {
  const voice = sessions.get(sessionId);
  if (!voice) return;
  voice.stopped = true;
  voice.epoch++;
  voice.connection.audioSource?.clearQueue();
  sessions.delete(sessionId);
  clearSpeaker(sessionId);
  clearSpeechCache(sessionId);
  speechStats.delete(sessionId);
}

/** Resolves when everything queued for this session has been spoken (or cut off). */
export async function whenSpeechIdle(sessionId: string): Promise<void> {
  const voice = sessions.get(sessionId);
  if (!voice) return;
  let queue: Promise<void>;
  do {
    queue = voice.queue;
    await queue.catch(() => undefined);
  } while (queue !== voice.queue && sessions.get(sessionId) === voice);
}

/** Cuts current playback and drops queued speech (prospect barge-in). */
export function interrupt(sessionId: string): void {
  const voice = sessions.get(sessionId);
  if (!voice) return;
  voice.epoch++;
  voice.connection.audioSource?.clearQueue();
}

/** Chunks synthesized ahead of playback (Kokoro's queue holds 8, shared by all sessions). */
const SPEECH_LOOKAHEAD = 3;
/** Pauses between chunks replace the model's own edge silence (about 0.3 s + 0.45 s per boundary). */
const PAUSE_AFTER_SENTENCE_MS = 350;
const PAUSE_AFTER_CLAUSE_MS = 180;
const PAUSE_OTHER_MS = 60;
const EDGE_KEEP_MS = 40;
const SILENCE_THRESHOLD = 300; // about -40 dBFS on 16-bit PCM

/**
 * Trims a synthesized chunk's leading and trailing silence (keeping EDGE_KEEP_MS so soft onsets and
 * endings are not clipped) and appends one short pause chosen by the chunk's punctuation. The last
 * chunk gets no pause. Every pause is far below 1 s. Exported for tests.
 */
export function shapeSpeechChunk(pcm: Int16Array, sampleRate: number, text: string, isLast: boolean): Int16Array {
  let start = 0;
  while (start < pcm.length && Math.abs(pcm[start]!) < SILENCE_THRESHOLD) start++;
  if (start >= pcm.length) return pcm; // all silence: leave untouched
  let end = pcm.length - 1;
  while (end > start && Math.abs(pcm[end]!) < SILENCE_THRESHOLD) end--;
  const keep = Math.round((EDGE_KEEP_MS / 1000) * sampleRate);
  const from = Math.max(0, start - keep);
  const to = Math.min(pcm.length, end + 1 + keep);
  const trimmed = text.trim();
  const pauseMs = isLast
    ? 0
    : /[.!?]["')\]]*$/.test(trimmed)
      ? PAUSE_AFTER_SENTENCE_MS
      : /[,;:]$/.test(trimmed)
        ? PAUSE_AFTER_CLAUSE_MS
        : PAUSE_OTHER_MS;
  const pause = Math.round((pauseMs / 1000) * sampleRate);
  const out = new Int16Array(to - from + pause); // the pause is zero-filled
  out.set(pcm.subarray(from, to), 0);
  return out;
}

/** Largest silence we accept at a chunk boundary beyond the punctuation pause (pause + this < 1 s). */
const BOUNDARY_WAIT_BUDGET_MS = 500;
const MAX_START_DELAY_MS = 4000;
/** A cached or prewarmed first chunk tells us nothing about speed: assume a loaded CPU. */
const DEFAULT_SYNTH_RATIO = 1.3;

/**
 * Extra wait before the first chunk plays so that, at the measured synthesis speed, every later chunk
 * is ready within BOUNDARY_WAIT_BUDGET_MS of its turn. Chunks are synthesized back to back (serialized
 * queue) while earlier chunks play. Capped at MAX_START_DELAY_MS. Exported for tests.
 */
export function playbackStartDelayMs(input: { firstSynthMs: number; firstAudioMs: number; firstChars: number; restChars: number[] }): number {
  const { firstSynthMs, firstAudioMs, firstChars, restChars } = input;
  if (restChars.length === 0 || firstAudioMs <= 0 || firstChars <= 0) return 0;
  const ratio = firstSynthMs < 200 ? DEFAULT_SYNTH_RATIO : firstSynthMs / firstAudioMs;
  const audioPerChar = firstAudioMs / firstChars;
  let synthDone = 0; // after the first chunk is ready
  let playOffset = firstAudioMs; // the first chunk's playback length
  let needed = 0;
  for (const chars of restChars) {
    const audio = chars * audioPerChar;
    synthDone += audio * ratio;
    needed = Math.max(needed, synthDone - playOffset - BOUNDARY_WAIT_BUDGET_MS);
    playOffset += audio;
  }
  return Math.round(Math.min(MAX_START_DELAY_MS, Math.max(0, needed)));
}

function enqueueSpeech(sessionId: string, text: string): Promise<void> {
  const voice = sessions.get(sessionId);
  if (!voice || voice.stopped) return Promise.resolve();
  const epoch = voice.epoch;
  voice.queue = voice.queue.then(async () => {
    const alive = (): boolean => !voice.stopped && voice.epoch === epoch;
    if (!alive()) return; // interrupted while waiting
    try {
      // Sentence pipelining: sentence N+1 is synthesized while sentence N plays, so speech starts after
      // the FIRST sentence is ready. Synthesis itself is serialized by the provider queue.
      // Up to SPEECH_LOOKAHEAD chunks are requested ahead, so the (serialized) model keeps working while a
      // chunk plays instead of idling until it ends; that idle time was heard as multi-second pauses.
      const parts = splitForSpeech(text);
      if (parts.length === 0) parts.push(text);
      const pending = new Map<number, Promise<{ pcm: Int16Array; sampleRate: number }>>();
      const request = (index: number): void => {
        if (index >= parts.length || pending.has(index)) return;
        const promise = synthesizeSpeechCached(sessionId, parts[index]!);
        promise.catch(() => undefined); // surfaced when awaited; avoid an unhandled rejection if we stop early
        pending.set(index, promise);
      };
      const requestedAt = Date.now();
      for (let k = 0; k <= SPEECH_LOOKAHEAD; k++) request(k);
      let spokeAny = false;
      for (let i = 0; i < parts.length; i++) {
        const raw = await pending.get(i)!;
        request(i + SPEECH_LOOKAHEAD + 1);
        if (!alive()) return;
        if (i === 0 && parts.length > 1) {
          // When synthesis is slower than playback (CPU load), start a little later so the later
          // chunk boundaries do not turn into long silences. Zero when the machine keeps up.
          const delay = playbackStartDelayMs({
            firstSynthMs: Date.now() - requestedAt,
            firstAudioMs: (raw.pcm.length / raw.sampleRate) * 1000,
            firstChars: parts[0]!.length,
            restChars: parts.slice(1).map((p) => p.length),
          });
          if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
          if (!alive()) return;
        }
        const speech = { pcm: shapeSpeechChunk(raw.pcm, raw.sampleRate, parts[i]!, i === parts.length - 1), sampleRate: raw.sampleRate };
        if (!voice.speaking) {
          voice.speaking = true;
          await emitAgentStatus(sessionId, 'SPEAKING');
        }
        await playPcm(voice, speech.pcm, speech.sampleRate, epoch);
        spokeAny = true;
        stats(sessionId).spoken++;
      }
      if (!spokeAny) throw new SpeechUnavailableError([]);
    } catch (error) {
      stats(sessionId).failed++;
      const providers = error instanceof SpeechUnavailableError ? error.attempted : [];
      // The text reply was already delivered; make the missing voice visible instead of silent.
      await publish(sessionId, 'agent:audio-failed', { message: 'The voice reply could not be generated. Showing text only.', providers });
      logger.warn('Speech synthesis/playback failed', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    } finally {
      voice.speaking = false;
      await emitAgentStatus(sessionId, 'IDLE');
    }
  });
  return Promise.resolve(); // fire-and-forget: callers (HTTP replies) must not wait for audio to finish
}

async function playPcm(voice: VoiceSession, pcm: Int16Array, sampleRate: number, epoch: number): Promise<void> {
  const source = voice.connection.audioSource;
  if (!source) return;
  const samples = sampleRate === AGENT_SAMPLE_RATE ? pcm : resampleLinear(pcm, sampleRate, AGENT_SAMPLE_RATE);
  const chunk = AGENT_SAMPLE_RATE / 100; // 10 ms
  for (let i = 0; i < samples.length; i += chunk) {
    if (voice.stopped || voice.epoch !== epoch) return;
    const slice = samples.slice(i, i + chunk);
    const padded = slice.length === chunk ? slice : Int16Array.from({ length: chunk }, (_, k) => slice[k] ?? 0);
    await source.captureFrame(new AudioFrame(padded, AGENT_SAMPLE_RATE, 1, chunk));
  }
  if (voice.epoch === epoch) await source.waitForPlayout();
}

export function resampleLinear(input: Int16Array, from: number, to: number): Int16Array {
  if (from === to) return input;
  const length = Math.floor((input.length * to) / from);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const pos = (i * from) / to;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    out[i] = Math.round((input[i0] ?? 0) * (1 - frac) + (input[Math.min(i0 + 1, input.length - 1)] ?? 0) * frac);
  }
  return out;
}

async function listen(
  sessionId: string,
  voice: VoiceSession,
  track: RemoteAudioTrack,
  participant: RemoteParticipant,
  handlers: VoiceHandlers,
): Promise<void> {
  const role = participant.attributes?.['role'];
  const stream = new AudioStream(track, VAD_RATE, 1);
  let buffer: Int16Array[] = [];
  let speechMs = 0;
  let silenceMs = 0;
  let totalMs = 0;

  const flush = async (): Promise<void> => {
    const chunks = buffer;
    const spoke = speechMs;
    buffer = [];
    speechMs = 0;
    silenceMs = 0;
    totalMs = 0;
    if (spoke < MIN_SPEECH_MS || chunks.length === 0) return;
    const pcm = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
    let offset = 0;
    for (const c of chunks) {
      pcm.set(c, offset);
      offset += c.length;
    }
    try {
      const text = await groqTranscribe(wavFromPcm(pcm, VAD_RATE), 'utterance.wav');
      if (text.length < 2) return;
      if (role === 'HUMAN') await handlers.onHuman(text, participant);
      else await handlers.onProspect(text);
    } catch (error) {
      logger.warn('Utterance handling failed', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    }
  };

  for await (const frame of stream as unknown as AsyncIterable<AudioFrame>) {
    if (voice.stopped) break;
    const ms = (frame.samplesPerChannel / frame.sampleRate) * 1000;
    const loud = rms(frame.data) > SPEECH_RMS;
    if (loud) {
      // Barge-in: the prospect always; a teammate only during a handoff, so the AI never talks over the expert.
      if (speechMs === 0 && voice.speaking && (role !== 'HUMAN' || isSessionQuiet(sessionId))) interrupt(sessionId);
      speechMs += ms;
      silenceMs = 0;
    } else if (speechMs > 0) {
      silenceMs += ms;
    }
    if (speechMs > 0) {
      buffer.push(frame.data);
      totalMs += ms;
      if (silenceMs >= END_SILENCE_MS || totalMs >= MAX_UTTERANCE_MS) void flush();
    }
  }
}

export function getVoiceConnection(roomName: string): AgentConnection | undefined {
  return getConnection(roomName);
}
