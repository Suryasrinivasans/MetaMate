/**
 * Downloads (first run) and loads the local Kokoro model, then times a few utterances.
 * Run before the demo:  npm run kokoro:warmup -w @metamate/backend
 */
import { getKokoroStatus, kokoroSpeech, warmupKokoro } from '../integrations/kokoroClient.js';

async function main(): Promise<void> {
  const started = Date.now();
  console.log('Loading Kokoro (first run downloads the model; later runs use the local cache)...');
  await warmupKokoro();
  const status = getKokoroStatus();
  console.log(`Ready in ${((Date.now() - started) / 1000).toFixed(1)}s  model=${status.model} dtype=${status.dtype} voice=${status.voice}`);
  for (const text of ['Hi, I am MetaMate. What would you like to see first?', 'Let me open that page for you.']) {
    const t = Date.now();
    const audio = await kokoroSpeech(text);
    const seconds = audio.pcm.length / audio.sampleRate;
    console.log(`  "${text}" -> ${seconds.toFixed(1)}s audio in ${((Date.now() - t) / 1000).toFixed(1)}s`);
  }
  console.log(`Memory: ${Math.round(process.memoryUsage().rss / 1048576)} MB RSS`);
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error('Kokoro warmup failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
