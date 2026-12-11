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

/** Cuts current playback and drops queued speech (prospect barge-in). */
export function interrupt(sessionId: string): void {
  const voice = sessions.get(sessionId);
  if (!voice) return;
  voice.epoch++;
  voice.connection.audioSource?.clearQueue();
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
      const parts = splitForSpeech(text);
      let next = synthesizeSpeechCached(sessionId, parts[0] ?? text);
      let spokeAny = false;
      for (let i = 0; i < parts.length; i++) {
        const speech = await next;
        next = i + 1 < parts.length ? synthesizeSpeechCached(sessionId, parts[i + 1]!) : Promise.resolve(speech);
        next.catch(() => undefined); // surfaced when awaited; avoid an unhandled rejection if we stop early
        if (!alive()) return;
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
