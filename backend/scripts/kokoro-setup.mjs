// One-time local TTS setup. Run after `npm install`, before the demo:
//   npm run kokoro:setup -w @metamate/backend
// Repairs the two install gaps seen with kokoro-js on npm workspaces, then downloads and warms the model.
import { existsSync, cpSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const backend = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidates = [
  join(backend, 'node_modules/kokoro-js/node_modules/@huggingface/transformers'),
  join(backend, 'node_modules/@huggingface/transformers'),
  join(backend, '../node_modules/@huggingface/transformers'),
];
const transformers = candidates.find((p) => existsSync(p));
if (!transformers) {
  console.error('kokoro-js is not installed. Run: npm install kokoro-js@1.2.1 -w @metamate/backend --install-strategy=nested');
  process.exit(1);
}
const ort = join(transformers, 'node_modules/onnxruntime-node');

// 1. onnxruntime-common must sit next to onnxruntime-node's consumer.
const common = join(transformers, 'node_modules/onnxruntime-common');
const nestedCommon = join(ort, 'node_modules/onnxruntime-common');
if (!existsSync(common) && existsSync(nestedCommon)) {
  cpSync(nestedCommon, common, { recursive: true });
  console.log('repaired: onnxruntime-common');
}

// 2. npm blocks install scripts; fetch the native binary for this platform if missing.
const binRoot = join(ort, 'bin');
const hasBinary = existsSync(binRoot) && readdirSync(binRoot).some((v) => existsSync(join(binRoot, v, process.platform, process.arch)));
if (!hasBinary) {
  console.log('downloading onnxruntime-node native binary...');
  const r = spawnSync(process.execPath, ['script/install.js'], { cwd: ort, stdio: 'inherit' });
  if (r.status !== 0) { console.error('native binary download failed'); process.exit(1); }
}

// 3. Download (first run, ~92 MB) and warm the model.
const w = spawnSync('npx', ['tsx', 'src/scripts/kokoroWarmup.ts'], { cwd: backend, stdio: 'inherit', shell: true });
process.exit(w.status ?? 1);
