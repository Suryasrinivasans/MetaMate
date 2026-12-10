import { Hyperbrowser } from '@hyperbrowser/sdk';
import { chromium, type Browser } from 'playwright-core';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger } from '../utils/logger.js';

/**
 * Hyperbrowser cloud browser. The CDP websocket URL contains a token, so it is returned only
 * to browserAutomationService and must never be logged or sent to the frontend.
 */
export interface CloudBrowserSession {
  sessionId: string;
  /** Backend-only. Contains credentials. */
  wsEndpoint: string;
  /** Hyperbrowser live-view URL (may be shown to authorised humans only if Dev A decides so). */
  liveUrl: string | undefined;
}

let client: Hyperbrowser | null = null;

function getClient(): Hyperbrowser {
  if (!environment.hyperbrowserApiKey) {
    throw new AppError(503, 'HYPERBROWSER_NOT_CONFIGURED', 'HYPERBROWSER_API_KEY is not configured');
  }
  client ??= new Hyperbrowser({ apiKey: environment.hyperbrowserApiKey });
  return client;
}

export async function createCloudSession(): Promise<CloudBrowserSession> {
  try {
    const session = await getClient().sessions.create({ screen: { width: 1280, height: 720 } });
    logger.info('Hyperbrowser session created', { browserSessionId: session.id });
    return { sessionId: session.id, wsEndpoint: session.wsEndpoint, liveUrl: session.liveUrl };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error('Hyperbrowser session creation failed', { error: describe(error) });
    throw new AppError(502, 'BROWSER_UNAVAILABLE', 'Could not start the cloud browser');
  }
}

export async function connectOverCdp(wsEndpoint: string): Promise<Browser> {
  try {
    return await chromium.connectOverCDP(wsEndpoint, { timeout: 30_000 });
  } catch (error) {
    logger.error('CDP connection failed', { error: describe(error) });
    throw new AppError(502, 'BROWSER_UNAVAILABLE', 'Could not connect to the cloud browser');
  }
}

export async function stopCloudSession(sessionId: string): Promise<void> {
  try {
    await getClient().sessions.stop(sessionId);
  } catch (error) {
    logger.warn('Hyperbrowser session stop failed', { browserSessionId: sessionId, error: describe(error) });
  }
}

function describe(error: unknown): string {
  // Strip anything that looks like a URL/token from provider error text.
  return (error instanceof Error ? error.message : String(error)).replace(/wss?:\/\/\S+/g, '[url]');
}
