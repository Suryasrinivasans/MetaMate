import { AccessToken, RoomServiceClient, ServerError, TrackSource, type VideoGrant } from 'livekit-server-sdk';
import type { LiveKitConnection, ParticipantRole } from '@metamate/shared';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';

/**
 * LiveKit Cloud integration (Dev A). The only file that talks to LiveKit's server API.
 * Never log or return LIVEKIT_API_KEY / LIVEKIT_API_SECRET or participant tokens.
 */

/** Participant tokens are short-lived; the client asks /join again to reconnect later. */
export const PARTICIPANT_TOKEN_TTL_SECONDS = 60 * 60;
/** A room nobody joins closes after this; join re-creates it (createRoom is idempotent). */
const ROOM_EMPTY_TIMEOUT_SECONDS = 15 * 60;
/** Grace period after the last participant leaves (covers page reloads). */
const ROOM_DEPARTURE_TIMEOUT_SECONDS = 2 * 60;
/** Prospect + agent + a few humans. */
const ROOM_MAX_PARTICIPANTS = 8;

/**
 * Role-scoped media permissions. No token ever gets roomAdmin/roomCreate/roomList/recorder rights.
 * Screen-share track source is reserved for the AGENT (the product browser view).
 */
const ROLE_GRANTS: Readonly<Record<ParticipantRole, Omit<VideoGrant, 'room' | 'roomJoin'>>> = {
  PROSPECT: {
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA],
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: false,
  },
  HUMAN: {
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA],
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: false,
  },
  AGENT: {
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO],
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: false,
  },
};

interface LiveKitConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
}

function config(): LiveKitConfig | null {
  const { url, apiKey, apiSecret } = environment.livekit;
  return url && apiKey && apiSecret ? { url, apiKey, apiSecret } : null;
}

export function isLiveKitConfigured(): boolean {
  return config() !== null;
}

function requireConfig(): LiveKitConfig {
  const current = config();
  if (!current) {
    throw new AppError(503, 'LIVEKIT_UNAVAILABLE', 'Live meetings are not configured on this server yet.');
  }
  return current;
}

let roomService: RoomServiceClient | null = null;
function rooms(): RoomServiceClient {
  const { url, apiKey, apiSecret } = requireConfig();
  // The server API uses http(s); the same host serves the client's ws(s) connection.
  roomService ??= new RoomServiceClient(url.replace(/^ws/, 'http'), apiKey, apiSecret, { requestTimeout: 10 });
  return roomService;
}

/** Creates the room, or returns quietly if it already exists (LiveKit createRoom is idempotent). */
export async function createRoom(roomName: string, metadata: Record<string, string>): Promise<void> {
  await rooms().createRoom({
    name: roomName,
    emptyTimeout: ROOM_EMPTY_TIMEOUT_SECONDS,
    departureTimeout: ROOM_DEPARTURE_TIMEOUT_SECONDS,
    maxParticipants: ROOM_MAX_PARTICIPANTS,
    metadata: JSON.stringify(metadata),
  });
}

export async function roomExists(roomName: string): Promise<boolean> {
  return (await rooms().listRooms([roomName])).some((room) => room.name === roomName);
}

/** Closes the room and disconnects everyone. Missing rooms (already closed) are not an error. */
export async function deleteRoom(roomName: string): Promise<'deleted' | 'not_found'> {
  try {
    await rooms().deleteRoom(roomName);
    return 'deleted';
  } catch (error) {
    if (error instanceof ServerError && (error.status === 404 || error.code === 'not_found')) return 'not_found';
    throw error;
  }
}

export async function listParticipantIdentities(roomName: string): Promise<string[]> {
  return (await rooms().listParticipants(roomName)).map((participant) => participant.identity);
}

export interface RoomParticipant {
  identity: string;
  name: string;
  /** Token attributes set by createParticipantToken (participants cannot change them). */
  attributes: Record<string, string>;
}

/**
 * Who is connected to the room right now, according to the LiveKit server (authoritative).
 * A room that does not exist (closed, or not created yet) has no participants.
 */
export async function listRoomParticipants(roomName: string): Promise<RoomParticipant[]> {
  try {
    return (await rooms().listParticipants(roomName)).map((participant) => ({
      identity: participant.identity,
      name: participant.name,
      attributes: { ...participant.attributes },
    }));
  } catch (error) {
    if (error instanceof ServerError && (error.status === 404 || error.code === 'not_found')) return [];
    throw error;
  }
}

export interface ParticipantTokenOptions {
  roomName: string;
  identity: string;
  name: string;
  role: ParticipantRole;
  sessionId: string;
}

/** Short-lived JWT for exactly one room and one identity, with role-scoped permissions. */
export async function createParticipantToken(options: ParticipantTokenOptions): Promise<LiveKitConnection> {
  const { url, apiKey, apiSecret } = requireConfig();
  const token = new AccessToken(apiKey, apiSecret, {
    identity: options.identity,
    name: options.name,
    ttl: PARTICIPANT_TOKEN_TTL_SECONDS,
    // Readable by every participant: lets the room UI tell prospect, human and agent apart.
    attributes: { role: options.role, sessionId: options.sessionId },
  });
  token.addGrant({ room: options.roomName, roomJoin: true, ...ROLE_GRANTS[options.role] });
  if (options.role === 'AGENT') token.kind = 'agent';
  return {
    serverUrl: url,
    roomName: options.roomName,
    participantIdentity: options.identity,
    participantToken: await token.toJwt(),
    expiresAt: new Date(Date.now() + PARTICIPANT_TOKEN_TTL_SECONDS * 1000).toISOString(),
  };
}
