import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { playbackStartDelayMs, resampleLinear, rms, shapeSpeechChunk, wavFromPcm } from '../../src/services/voiceService.js';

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

describe('speech chunk shaping (pauses at punctuation)', () => {
  const SR = 24000;
  /** 0.3 s silence, 1 s tone, 0.45 s silence: the edge silence Kokoro adds to every chunk. */
  const chunk = (): Int16Array => {
    const pcm = new Int16Array(Math.round(SR * 1.75));
    for (let i = Math.round(SR * 0.3); i < Math.round(SR * 1.3); i++) pcm[i] = 8000;
    return pcm;
  };
  const ms = (pcm: Int16Array): number => Math.round((pcm.length / SR) * 1000);

  it('trims edge silence and adds a short pause after a sentence', () => {
    assert.equal(ms(shapeSpeechChunk(chunk(), SR, 'This is the inventory page.', false)), 1000 + 80 + 350);
  });
  it('uses a shorter pause after a comma', () => {
    assert.equal(ms(shapeSpeechChunk(chunk(), SR, 'You can sort items,', false)), 1000 + 80 + 180);
  });
  it('adds no pause after the last chunk', () => {
    assert.equal(ms(shapeSpeechChunk(chunk(), SR, 'Done.', true)), 1000 + 80);
  });
  it('never pauses for a second or more between chunks', () => {
    for (const text of ['Hi.', 'Wait!', 'Really?', 'so,', 'note:', 'and then']) {
      const shaped = shapeSpeechChunk(chunk(), SR, text, false);
      assert.ok(ms(shaped) - 1000 < 1000, text);
    }
  });
  it('keeps the voiced audio intact and leaves all-silent audio untouched', () => {
    const shaped = shapeSpeechChunk(chunk(), SR, 'Hi.', false);
    assert.equal(shaped.filter((v) => v === 8000).length, SR);
    const silent = new Int16Array(SR);
    assert.equal(shapeSpeechChunk(silent, SR, 'Hi.', false), silent);
  });
});

describe('adaptive playback start', () => {
  it('adds no delay when synthesis keeps up and chunks are even', () => {
    assert.equal(playbackStartDelayMs({ firstSynthMs: 1800, firstAudioMs: 2000, firstChars: 30, restChars: [30, 30, 30] }), 0);
  });
  it('covers a long second chunk even on a fast machine (the measured 1.4 s gap)', () => {
    assert.ok(playbackStartDelayMs({ firstSynthMs: 1800, firstAudioMs: 2000, firstChars: 26, restChars: [58, 41, 29] }) > 0);
  });
  it('waits just enough when synthesis is slower than playback (measured 1.5x case)', () => {
    const delay = playbackStartDelayMs({ firstSynthMs: 2640, firstAudioMs: 1760, firstChars: 26, restChars: [58, 41, 29] });
    assert.ok(delay > 0 && delay <= 4000, String(delay));
  });
  it('never waits more than 4 s and ignores single-chunk replies', () => {
    assert.equal(playbackStartDelayMs({ firstSynthMs: 9000, firstAudioMs: 1000, firstChars: 10, restChars: [70, 70, 70] }), 4000);
    assert.equal(playbackStartDelayMs({ firstSynthMs: 9000, firstAudioMs: 1000, firstChars: 10, restChars: [] }), 0);
  });
});
