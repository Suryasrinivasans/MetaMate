import { AccessToken } from 'livekit-server-sdk';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';

/**
 * TEMPORARY adapter (Dev B). Mints a short-lived token for the AI agent participant only.
 * Replace with Dev A's `livekitClient.createParticipantToken({ role: 'AGENT' })` when it lands;
 * the call sites are `connectAgent` in livekitAgentClient.ts only.
 */
export async function createAgentToken(roomName: string, identity: string, name = 'MetaMate'): Promise<string> {
  const { url, apiKey, apiSecret } = environment.livekit;
  if (!url || !apiKey || !apiSecret) {
    throw new AppError(503, 'LIVEKIT_NOT_CONFIGURED', 'LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are required');
  }
  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    name,
    ttl: '2h',
    attributes: { role: 'AGENT' },
  });
  token.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true, canPublishData: true });
  return token.toJwt();
}

export function getLivekitUrl(): string {
  if (!environment.livekit.url) throw new AppError(503, 'LIVEKIT_NOT_CONFIGURED', 'LIVEKIT_URL is not configured');
  return environment.livekit.url;
}
