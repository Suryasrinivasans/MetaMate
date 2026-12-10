import jpeg from 'jpeg-js';
import { VideoBufferType, VideoFrame } from '@livekit/rtc-node';
import { connectAgent, publishVideo, type AgentConnection } from '../integrations/livekitAgentClient.js';
import { logger } from '../utils/logger.js';
import { getPage } from './browserAutomationService.js';

/**
 * Publishes the cloud browser into the LiveKit room as a native video track:
 * CDP Page.startScreencast (JPEG frames) -> decode to RGBA (jpeg-js) -> VideoSource.captureFrame.
 */
const WIDTH = 1280;
const HEIGHT = 720;
const MIN_FRAME_GAP_MS = 150; // ~6 fps cap

interface Publisher {
  stop: () => Promise<void>;
  stats: { framesPublished: number; framesDropped: number };
  connection: AgentConnection;
}
const publishers = new Map<string, Publisher>();

export function getPublisher(sessionId: string): Publisher | undefined {
  return publishers.get(sessionId);
}

export async function startNativeScreenShare(sessionId: string, roomName: string): Promise<Publisher> {
  const existing = publishers.get(sessionId);
  if (existing) return existing;

  const page = await getPage(sessionId);
  const connection = await connectAgent(roomName);
  const source = await publishVideo(connection, WIDTH, HEIGHT);
  const cdp = await page.context().newCDPSession(page);

  const stats = { framesPublished: 0, framesDropped: 0 };
  let last = 0;
  let busy = false;
  let stopped = false;
  let lastRgba: Uint8Array | null = null;
  let lastSent = 0;
  // Chrome only emits frames when the page changes; re-send the last frame so late joiners always see the screen.
  const heartbeat = setInterval(() => {
    if (stopped || !lastRgba || Date.now() - lastSent < 1000) return;
    source.captureFrame(new VideoFrame(lastRgba, WIDTH, HEIGHT, VideoBufferType.RGBA));
    lastSent = Date.now();
  }, 1000);
  heartbeat.unref();

  cdp.on('Page.screencastFrame', (frame: { data: string; sessionId: number }) => {
    // Always ack so Chrome keeps sending, then decide whether to use the frame.
    void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
    const now = Date.now();
    if (stopped || busy || now - last < MIN_FRAME_GAP_MS) {
      stats.framesDropped++;
      return;
    }
    busy = true;
    last = now;
    try {
      const decoded = jpeg.decode(Buffer.from(frame.data, 'base64'), { useTArray: true, formatAsRGBA: true });
      // Letterbox is unnecessary: the page viewport is 1280x720; resize only if it differs.
      const rgba = decoded.width === WIDTH && decoded.height === HEIGHT ? decoded.data : resizeNearest(decoded.data, decoded.width, decoded.height);
      source.captureFrame(new VideoFrame(rgba, WIDTH, HEIGHT, VideoBufferType.RGBA));
      lastRgba = rgba;
      lastSent = Date.now();
      stats.framesPublished++;
    } catch (error) {
      logger.warn('Screencast frame failed', { error: error instanceof Error ? error.message : String(error) });
    } finally {
      busy = false;
    }
  });

  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: WIDTH, maxHeight: HEIGHT, everyNthFrame: 1 });

  const publisher: Publisher = {
    stats,
    connection,
    stop: async () => {
      stopped = true;
      clearInterval(heartbeat);
      await cdp.send('Page.stopScreencast').catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    },
  };
  publishers.set(sessionId, publisher);
  logger.info('Native screen share started', { sessionId });
  return publisher;
}

export async function stopNativeScreenShare(sessionId: string): Promise<void> {
  const publisher = publishers.get(sessionId);
  if (!publisher) return;
  publishers.delete(sessionId);
  await publisher.stop();
}

function resizeNearest(src: Uint8Array, sw: number, sh: number): Uint8Array {
  const out = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / HEIGHT));
    for (let x = 0; x < WIDTH; x++) {
      const sx = Math.min(sw - 1, Math.floor((x * sw) / WIDTH));
      const si = (sy * sw + sx) * 4;
      const di = (y * WIDTH + x) * 4;
      out[di] = src[si]!;
      out[di + 1] = src[si + 1]!;
      out[di + 2] = src[si + 2]!;
      out[di + 3] = 255;
    }
  }
  return out;
}
