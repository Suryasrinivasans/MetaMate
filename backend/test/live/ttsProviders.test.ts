import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { geminiSpeech, groqTranscribe } from '../../src/integrations/aiProviderClient.js';
import { rms, wavFromPcm } from '../../src/services/voiceService.js';

/** Real Gemini TTS -> Groq STT. Opt-in (free-tier quota): RUN_GEMINI_LIVE_TESTS=true. */
const enabled = process.env.RUN_GEMINI_LIVE_TESTS === 'true' && Boolean(process.env.GROQ_API_KEY && process.env.GEMINI_API_KEY);

describe('real Gemini TTS (fallback provider)', { skip: !enabled && 'set RUN_GEMINI_LIVE_TESTS=true' }, () => {
  it('Gemini TTS -> Groq STT returns the spoken sentence', async () => {
    const speech = await geminiSpeech('Show me the checkboxes page please.');
    assert.ok(rms(speech.pcm) > 300);
    const text = await groqTranscribe(wavFromPcm(speech.pcm, speech.sampleRate), 'clip.wav');
    assert.match(text.toLowerCase(), /checkbox/);
  });
});
