import { getLiveUrl, hasBrowser, screenshot } from './browserAutomationService.js';

/**
 * Exposes the cloud browser to the call. Simplest working approach for the hackathon:
 * the frontend embeds the Hyperbrowser live view (or polls snapshots) next to the LiveKit call.
 * Publishing the browser as a LiveKit video track needs Dev A's livekitClient (not implemented here).
 */
export function getBrowserViewUrl(sessionId: string): string | undefined {
  return getLiveUrl(sessionId);
}

export async function getSnapshot(sessionId: string): Promise<Buffer | null> {
  return hasBrowser(sessionId) ? screenshot(sessionId) : null;
}
