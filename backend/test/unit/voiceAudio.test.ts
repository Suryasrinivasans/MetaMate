import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resampleLinear, rms, wavFromPcm } from '../../src/services/voiceService.js';

describe('voice audio helpers', () => {
  it('builds a valid 16-bit mono WAV header', () => {
    const wav = wavFromPcm(new Int16Array([1, 2, 3, 4]), 16000);
    assert.equal(wav.subarray(0, 4).toString(), 'RIFF');
    assert.equal(wav.subarray(8, 12).toString(), 'WAVE');
    assert.equal(wav.readUInt32LE(24), 16000);
    assert.equal(wav.readUInt32LE(40), 8);
    assert.equal(wav.length, 44 + 8);
  });
  it('rms separates silence from speech', () => {
    assert.equal(rms(new Int16Array(100)), 0);
    assert.ok(rms(new Int16Array(100).fill(3000)) > 700);
  });
  it('resamples to the expected length', () => {
    assert.equal(resampleLinear(new Int16Array(480), 48000, 24000).length, 240);
    assert.equal(resampleLinear(new Int16Array(10), 24000, 24000).length, 10);
  });
});
