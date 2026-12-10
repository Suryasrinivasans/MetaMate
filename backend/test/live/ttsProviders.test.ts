import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dispose } from '@livekit/rtc-node';
import { groqTranscribe, geminiSpeech } from '../../src/integrations/aiProviderClient.js';
import { getTtsUsage, openaiSpeech } from '../../src/integrations/ttsClient.js';
import { rms, wavFromPcm } from '../../src/services/voiceService.js';

/**
 * REAL provider validation. Each block is opt-in so routine runs never spend quota:
 *   RUN_GEMINI_LIVE_TESTS=true  -> real Gemini TTS -> Groq STT
 *   RUN_OPENAI_LIVE_TESTS=true  -> real OpenAI TTS -> Groq STT (billed; one short sentence)
 */
const groqOk = Boolean(process.env.GROQ_API_KEY);

async function roundTrip(speech: { pcm: Int16Array; sampleRate: number }): Promise<void> {
  assert.equal(speech.sampleRate, 24000);
  assert.ok(speech.pcm.length > 24000 * 0.5, 'at least half a second of audio');
  assert.ok(rms(speech.pcm) > 300, 'audio is not silence');
  const text = await groqTranscribe(wavFromPcm(speech.pcm, speech.sampleRate), 'clip.wav');
  assert.match(text.toLowerCase(), /checkbox/);
}

describe('real Gemini TTS', { skip: !(process.env.RUN_GEMINI_LIVE_TESTS === 'true' && groqOk && process.env.GEMINI_API_KEY) && 'set RUN_GEMINI_LIVE_TESTS=true' }, () => {
  it('Gemini TTS -> Groq STT returns the spoken sentence', async () => {
    await roundTrip(await geminiSpeech('Show me the checkboxes page please.'));
  });
});

describe('real OpenAI TTS', { skip: !(process.env.RUN_OPENAI_LIVE_TESTS === 'true' && groqOk && process.env.OPENAI_API_KEY) && 'set RUN_OPENAI_LIVE_TESTS=true (billed)' }, () => {
  it('OpenAI TTS -> Groq STT returns the spoken sentence, using exactly one OpenAI request', async () => {
    const before = getTtsUsage().openaiRequests;
    await roundTrip(await openaiSpeech('Show me the checkboxes page please.'));
    assert.equal(getTtsUsage().openaiRequests - before, 1);
  });
});

describe('test guard', () => {
  it('refuses real OpenAI calls inside automated tests unless explicitly enabled', { skip: process.env.RUN_OPENAI_LIVE_TESTS === 'true' }, async () => {
    const before = getTtsUsage().openaiRequests;
    await assert.rejects(() => openaiSpeech('hello'), /disabled in automated tests/);
    assert.equal(getTtsUsage().openaiRequests, before, 'no request was made');
  });
  it('releases LiveKit native runtime', async () => { await dispose(); });
});
