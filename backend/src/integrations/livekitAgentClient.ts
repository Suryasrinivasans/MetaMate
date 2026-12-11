import {
  AudioSource,
  LocalAudioTrack,
  LocalVideoTrack,
  Room,
  RoomEvent,
  TrackPublishOptions,
  TrackSource,
  VideoSource,
  type RemoteAudioTrack,
  type RemoteParticipant,
  type RemoteTrack,
} from '@livekit/rtc-node';
import { logger } from '../utils/logger.js';
import { createAgentToken, getLivekitUrl } from './livekitAgentToken.js';

/** One AI-agent connection per room. Publishes the product screen and the agent's voice. */
export interface AgentConnection {
  room: Room;
  roomName: string;
  videoSource: VideoSource | null;
  videoTrackSid: string | null;
  audioSource: AudioSource | null;
  audioTrackSid: string | null;
}

export const AGENT_SAMPLE_RATE = 24_000;
const connections = new Map<string, AgentConnection>();

export function getConnection(roomName: string): AgentConnection | undefined {
  return connections.get(roomName);
}

export async function connectAgent(roomName: string): Promise<AgentConnection> {
  const existing = connections.get(roomName);
  if (existing) return existing;
  const room = new Room();
  const token = await createAgentToken(roomName, `metamate-agent-${roomName}`);
  await room.connect(getLivekitUrl(), token, { autoSubscribe: true, dynacast: false });
  const connection: AgentConnection = {
    room,
    roomName,
    videoSource: null,
    videoTrackSid: null,
    audioSource: null,
    audioTrackSid: null,
  };
  connections.set(roomName, connection);
  room.on(RoomEvent.Disconnected, () => {
    connections.delete(roomName);
  });
  logger.info('Agent connected to LiveKit room', { roomName });
  return connection;
}

/** Screen-share encoding limits (bits per second, frames per second). */
const SCREEN_MAX_BITRATE = 3_000_000n;
const SCREEN_MAX_FPS = 10;

/** Publishes a video track backed by a VideoSource the caller feeds with frames. */
export async function publishVideo(connection: AgentConnection, width: number, height: number): Promise<VideoSource> {
  if (connection.videoSource) return connection.videoSource;
  const source = new VideoSource(width, height);
  const track = LocalVideoTrack.createVideoTrack('product-screen', source);
  const publication = await connection.room.localParticipant!.publishTrack(
    track,
    new TrackPublishOptions({
      source: TrackSource.SOURCE_SCREENSHARE,
      // A web page is text-heavy screen content: one sharp layer instead of the low-bitrate camera
      // defaults. No simulcast (viewers would get a blurry low layer), a bitrate cap that keeps text
      // crisp at 720p, and drop frames rather than resolution when bandwidth is short.
      simulcast: false,
      videoEncoding: { maxBitrate: SCREEN_MAX_BITRATE, maxFramerate: SCREEN_MAX_FPS },
      degradationPreference: 2, // DegradationPreference.MAINTAIN_RESOLUTION
    }),
  );
  connection.videoSource = source;
  connection.videoTrackSid = publication.sid ?? null;
  return source;
}

/** Publishes the agent's voice track (16-bit mono PCM at AGENT_SAMPLE_RATE). */
export async function publishAudio(connection: AgentConnection): Promise<AudioSource> {
  if (connection.audioSource) return connection.audioSource;
  const source = new AudioSource(AGENT_SAMPLE_RATE, 1);
  const track = LocalAudioTrack.createAudioTrack('metamate-voice', source);
  const publication = await connection.room.localParticipant!.publishTrack(
    track,
    new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }),
  );
  connection.audioSource = source;
  connection.audioTrackSid = publication.sid ?? null;
  return source;
}

export type AudioTrackHandler = (track: RemoteAudioTrack, participant: RemoteParticipant) => void;

/** Calls `handler` for every remote participant microphone track (already-present and future). */
export function onRemoteAudio(connection: AgentConnection, handler: AudioTrackHandler): void {
  const isAudio = (t: RemoteTrack): t is RemoteAudioTrack => t.kind === 1; // TrackKind.KIND_AUDIO
  connection.room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
    if (isAudio(track)) handler(track, participant);
  });
  for (const participant of connection.room.remoteParticipants.values()) {
    for (const pub of participant.trackPublications.values()) {
      if (pub.track && isAudio(pub.track)) handler(pub.track, participant);
    }
  }
}

export interface ParticipantChangeHandlers {
  joined: (participant: RemoteParticipant) => void;
  left: (participant: RemoteParticipant) => void;
}

/**
 * Reports remote participants joining and leaving (and those already present, as joined).
 * Registers once per room connection, so calling it again for the same room is a no-op.
 */
const watchedRooms = new WeakSet<Room>();
export function onParticipantChange(connection: AgentConnection, handlers: ParticipantChangeHandlers): void {
  if (watchedRooms.has(connection.room)) return;
  watchedRooms.add(connection.room);
  connection.room.on(RoomEvent.ParticipantConnected, (participant) => handlers.joined(participant));
  connection.room.on(RoomEvent.ParticipantDisconnected, (participant) => handlers.left(participant));
  for (const participant of connection.room.remoteParticipants.values()) handlers.joined(participant);
}

export async function disconnectAgent(roomName: string): Promise<void> {
  const connection = connections.get(roomName);
  if (!connection) return;
  connections.delete(roomName);
  try {
    await connection.videoSource?.close();
    await connection.audioSource?.close();
    await connection.room.disconnect();
  } catch (error) {
    logger.warn('Agent disconnect error', { roomName, error: error instanceof Error ? error.message : String(error) });
  }
}
