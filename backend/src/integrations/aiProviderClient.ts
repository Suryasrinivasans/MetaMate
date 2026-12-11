import { GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger } from '../utils/logger.js';

/**
 * AI providers (OpenAI was replaced):
 *  - Gemini: product understanding, screenshot analysis, analytics (JSON-heavy, multimodal).
 *  - Groq: low-latency conversation, intent detection, speech-to-text.
 * Both calls are retried up to 3 times on rate limit / transient errors.
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

let gemini: GoogleGenAI | null = null;
let groq: Groq | null = null;

function getGemini(): GoogleGenAI {
  if (!environment.geminiApiKey) {
    throw new AppError(503, 'GEMINI_NOT_CONFIGURED', 'GEMINI_API_KEY is not configured');
  }
  gemini ??= new GoogleGenAI({ apiKey: environment.geminiApiKey, httpOptions: { apiVersion: 'v1beta' } });
  return gemini;
}

function getGroq(): Groq {
  if (!environment.groqApiKey) {
    throw new AppError(503, 'GROQ_NOT_CONFIGURED', 'GROQ_API_KEY is not configured');
  }
  groq ??= new Groq({ apiKey: environment.groqApiKey, timeout: 30_000 });
  return groq;
}

async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const retryable = /429|rate|503|overloaded|timeout|ECONNRESET|json_validate_failed/i.test(message) && !/tokens per day|requests per day|\(TPD\)|\(RPD\)/i.test(message);
      if (attempt >= 4 || !retryable) {
        logger.error(`${label} failed`, { error: message.slice(0, 300) });
        throw new AppError(502, 'AI_PROVIDER_ERROR', `${label} failed`);
      }
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

function parseJson<T>(text: string, label: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    logger.error(`${label} returned invalid JSON`);
    throw new AppError(502, 'AI_INVALID_RESPONSE', `${label} returned an unreadable response`);
  }
}

export interface GeminiInput {
  system?: string;
  prompt: string;
  /** Optional PNG/JPEG screenshot for multimodal analysis. */
  image?: { data: Buffer; mimeType: 'image/png' | 'image/jpeg' };
}

export async function geminiJson<T>(input: GeminiInput): Promise<T> {
  const text = await geminiRaw(input, true);
  return parseJson<T>(text, 'Gemini');
}

export async function geminiText(input: GeminiInput): Promise<string> {
  return geminiRaw(input, false);
}

async function geminiRaw(input: GeminiInput, json: boolean): Promise<string> {
  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
    { text: input.prompt },
  ];
  if (input.image) {
    parts.push({ inlineData: { data: input.image.data.toString('base64'), mimeType: input.image.mimeType } });
  }
  const request = (model: string) =>
    getGemini().models.generateContent({
      model: model,
      contents: [{ role: 'user', parts }],
      config: {
        ...(input.system ? { systemInstruction: input.system } : {}),
        ...(json ? { responseMimeType: 'application/json' } : {}),
        temperature: 0.3,
      },
    });
  // If the primary model is rate limited (free-tier quota), fall back to the lite model once.
  const response = await withRetry('Gemini request', async () => {
    try {
      return await request(environment.geminiModel);
    } catch (error) {
      if (!/429|quota|404/i.test(error instanceof Error ? error.message : '')) throw error;
      return request(environment.geminiFallbackModel);
    }
  });
  return response.text ?? '';
}

/** Models whose daily token cap (TPD) is used up, with the time they may be tried again. */
const groqExhaustedUntil = new Map<string, number>();
const isDailyLimit = (message: string): boolean => /tokens per day|\(TPD\)|requests per day|\(RPD\)/i.test(message);

export async function groqChat(messages: ChatMessage[], options: { json?: boolean; maxTokens?: number } = {}): Promise<string> {
  const models = [...new Set([environment.groqChatModel, environment.groqFallbackChatModel])];
  const usable = models.filter((m) => (groqExhaustedUntil.get(m) ?? 0) <= Date.now());
  const candidates = usable.length > 0 ? usable : models;
  for (const [i, model] of candidates.entries()) {
    const isLast = i === candidates.length - 1;
    const create = () =>
      getGroq().chat.completions.create({
        model,
        messages,
        temperature: 0.4,
        reasoning_effort: 'low' as const,
        max_tokens: options.maxTokens ?? 1200,
        ...(options.json ? { response_format: { type: 'json_object' as const } } : {}),
      });
    try {
      // A daily cap will not clear in seconds: skip the retries and go straight to the next model.
      const completion = await (isLast ? withRetry('Groq chat', create) : create());
      return completion.choices[0]?.message?.content ?? '';
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isLast) throw error instanceof AppError ? error : new AppError(502, 'AI_PROVIDER_ERROR', 'Groq chat failed');
      if (isDailyLimit(message)) {
        groqExhaustedUntil.set(model, Date.now() + 10 * 60_000);
        logger.warn('Groq model hit its daily limit; using the fallback model', { model });
        continue;
      }
      // Any other error: retry normally on this model before giving up on it.
      try {
        const completion = await withRetry('Groq chat', create);
        return completion.choices[0]?.message?.content ?? '';
      } catch {
        continue;
      }
    }
  }
  throw new AppError(502, 'AI_PROVIDER_ERROR', 'Groq chat failed');
}

export async function groqJson<T>(messages: ChatMessage[]): Promise<T> {
  return parseJson<T>(await groqChat(messages, { json: true, maxTokens: 1500 }), 'Groq');
}

/** Speech-to-text for a short audio clip (Groq Whisper). */
export async function groqTranscribe(audio: Buffer, filename = 'audio.webm'): Promise<string> {
  const file = new File([new Uint8Array(audio)], filename);
  const result = await withRetry('Groq transcription', () =>
    getGroq().audio.transcriptions.create({ file, model: environment.groqSttModel, response_format: 'json' }),
  );
  return result.text.trim();
}

export interface SpeechResult {
  /** 16-bit mono PCM */
  pcm: Int16Array;
  sampleRate: number;
}

/** Text-to-speech with Gemini (free tier). Returns raw PCM so it can be published straight into LiveKit. */
export async function geminiSpeech(text: string, voiceName = 'Kore'): Promise<SpeechResult> {
  const models = [environment.geminiTtsModel, 'gemini-3.1-flash-tts-preview'];
  let lastError: unknown;
  for (const model of [...new Set(models)]) {
    try {
      const response = await withRetry('Gemini speech', () =>
        getGemini().models.generateContent({
          model,
          contents: [{ role: 'user', parts: [{ text }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
          },
        }),
      );
      const inline = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
      if (!inline?.data) throw new AppError(502, 'AI_INVALID_RESPONSE', 'Gemini returned no audio');
      let bytes = Buffer.from(inline.data, 'base64');
      const mime = inline.mimeType ?? '';
      const rate = Number(/rate=(\d+)/i.exec(mime)?.[1] ?? 24_000);
      if (/wav/i.test(mime) && bytes.subarray(0, 4).toString() === 'RIFF') bytes = bytes.subarray(44);
      const even = bytes.length - (bytes.length % 2);
      return { pcm: new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + even)), sampleRate: rate };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof AppError ? lastError : new AppError(502, 'AI_PROVIDER_ERROR', 'Gemini speech failed');
}
