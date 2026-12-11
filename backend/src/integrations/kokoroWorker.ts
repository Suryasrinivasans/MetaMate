import { parentPort, workerData } from 'node:worker_threads';

/**
 * Worker thread that owns the Kokoro model. ONNX inference is CPU-heavy and, on the main thread,
 * stalled the event loop for seconds: database queries, LiveKit audio frames and screen-share
 * frames all waited behind it. Here it runs off the main thread; only PCM crosses back.
 */
interface KokoroModel {
  generate(text: string, options: { voice: string }): Promise<{ audio: Float32Array; sampling_rate: number }>;
}

interface Settings {
  model: string;
  dtype: string;
  device: string;
  voice: string;
}

type Request = { type: 'synth'; id: number; text: string };

const settings = workerData as Settings;
const port = parentPort;
if (!port) throw new Error('kokoroWorker must run as a worker thread');

let model: KokoroModel;
try {
  const { KokoroTTS } = await import('kokoro-js');
  model = (await KokoroTTS.from_pretrained(settings.model, {
    dtype: settings.dtype as 'q8',
    device: settings.device as 'cpu',
  })) as unknown as KokoroModel;
  // First inference initialises ONNX kernels; do it now so the first real reply is not slow.
  await model.generate('Ready.', { voice: settings.voice });
  port.postMessage({ type: 'ready' });
} catch (error) {
  port.postMessage({ type: 'init-error', message: error instanceof Error ? error.message.slice(0, 300) : 'unknown error' });
  process.exit(1);
}

// Requests are handled one at a time (the client also serializes them).
let tail: Promise<void> = Promise.resolve();
port.on('message', (request: Request) => {
  if (request.type !== 'synth') return;
  tail = tail.then(async () => {
    try {
      const result = await model.generate(request.text, { voice: settings.voice });
      const audio = result.audio;
      port.postMessage({ type: 'audio', id: request.id, audio, sampleRate: result.sampling_rate }, [audio.buffer as ArrayBuffer]);
    } catch (error) {
      port.postMessage({ type: 'error', id: request.id, message: error instanceof Error ? error.message.slice(0, 300) : 'unknown error' });
    }
  });
});
