import type { ScreenShareInfo } from '@metamate/shared';
import { environment } from '../config/environment.js';
import { logger } from '../utils/logger.js';
import { getLiveUrl, hasBrowser, screenshot } from './browserAutomationService.js';
import { startNativeScreenShare, stopNativeScreenShare } from './livekitScreenPublisher.js';

/**
 * Makes the cloud browser visible in the call.
 *  - LIVEKIT_TRACK: native video track published into the room (see livekitScreenPublisher).
 *  - LIVE_VIEW_FALLBACK: Hyperbrowser live-view URL. This is a fallback, NOT the screen-share requirement.
 * The live-view URL is returned to the caller only; it is never stored or logged.
 */
const shares = new Map<string, ScreenShareInfo>();

export async function startScreenShare(sessionId: string, roomName: string): Promise<ScreenShareInfo> {
  const existing = shares.get(sessionId);
  if (existing) return existing;
  if (environment.livekit.url && environment.livekit.apiKey && environment.livekit.apiSecret) {
    try {
      await startNativeScreenShare(sessionId, roomName);
      const info: ScreenShareInfo = { mode: 'LIVEKIT_TRACK', trackName: 'product-screen' };
      shares.set(sessionId, info);
      return info;
    } catch (error) {
      logger.warn('Native screen share failed; using live-view fallback', { sessionId, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    }
  }
  const liveViewUrl = getLiveUrl(sessionId);
  if (!liveViewUrl) throw new Error('No browser is open for this session');
  const info: ScreenShareInfo = { mode: 'LIVE_VIEW_FALLBACK', liveViewUrl };
  shares.set(sessionId, info);
  return info;
}

/** Safe to call twice. */
export async function stopScreenShare(sessionId: string): Promise<void> {
  shares.delete(sessionId);
  await stopNativeScreenShare(sessionId);
}

export function getScreenShare(sessionId: string): ScreenShareInfo | undefined {
  return shares.get(sessionId);
}

export async function getSnapshot(sessionId: string): Promise<Buffer | null> {
  return hasBrowser(sessionId) ? screenshot(sessionId) : null;
}
