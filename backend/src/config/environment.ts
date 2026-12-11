import 'dotenv/config';
import { z } from 'zod';

/**
 * Validates core environment variables once at startup so misconfiguration fails fast
 * with a readable message instead of a crash deep inside a request.
 *
 * Only variables the core server needs are validated here. Provider credentials
 * (LiveKit, Hyperbrowser, AI, calendar, notifications) are validated by their own
 * integration module when it initialises, so a missing provider key never blocks startup.
 */

/** Parses a comma-separated list of origins, e.g. "http://localhost:5173,https://metamate.vercel.app". */
const allowedOriginsSchema = z
  .string()
  .min(1, 'must list at least one origin')
  .transform((value, ctx) => {
    const origins: string[] = [];
    for (const raw of value.split(',').map((entry) => entry.trim()).filter(Boolean)) {
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        ctx.addIssue({ code: 'custom', message: `"${raw}" is not a valid URL` });
        continue;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        ctx.addIssue({ code: 'custom', message: `"${raw}" must use http or https` });
        continue;
      }
      // CORS matches the exact origin, so drop any path or trailing slash.
      origins.push(url.origin);
    }
    return origins;
  });

/** Treats an empty value (e.g. `LIVEKIT_URL=` in .env) as unset. */
const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() !== '' ? value.trim() : undefined));

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  FRONTEND_URL: allowedOriginsSchema.default(['http://localhost:5173']),
  DATABASE_URL: z
    .string({ error: 'is required (see backend/.env.example)' })
    .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// connection string'),
  /**
   * Optional: base64-encoded 32-byte key for encrypting product test passwords.
   * When unset, requests that include credentials are rejected (never stored in plaintext).
   */
  CREDENTIALS_ENCRYPTION_KEY: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value) return null;
      const key = Buffer.from(value, 'base64');
      if (key.length !== 32) {
        ctx.addIssue({ code: 'custom', message: 'must be a base64-encoded 32-byte key (see backend/.env.example)' });
        return z.NEVER;
      }
      return key;
    }),

  // LiveKit (Dev A). Optional at startup; meeting endpoints return 503 until all three are set.
  LIVEKIT_URL: optionalString.pipe(
    z
      .string()
      .regex(/^(wss?|https?):\/\/[^\s]+$/, 'must be a wss:// (or https://) LiveKit server URL')
      .optional(),
  ),
  LIVEKIT_API_KEY: optionalString,
  LIVEKIT_API_SECRET: optionalString,
  /**
   * Signs demo-session join keys (HMAC-SHA256). Must be its own random value, never another key.
   * Optional in development (an ephemeral per-process secret is used); required in production.
   */
  SESSION_JOIN_SECRET: optionalString.pipe(z.string().min(32, 'must be at least 32 characters').optional()),
  /**
   * Protects operator-only endpoints (team members, expert invitation links). Optional in development
   * (those endpoints are then open locally); without it they are disabled in production.
   */
  OPERATOR_API_KEY: optionalString.pipe(z.string().min(24, 'must be at least 24 characters').optional()),

  // Dev B provider variables. Optional at startup so the app boots without them; each
  // integration client throws a clear error when its credential is missing at use time.
  HYPERBROWSER_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash'),
  GEMINI_FALLBACK_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GROQ_API_KEY: z.string().optional(),
  GROQ_CHAT_MODEL: z.string().default('openai/gpt-oss-20b'),
  // Groq daily token limits are per model: when the main model hits its daily cap, use this one.
  GROQ_FALLBACK_CHAT_MODEL: z.string().default('openai/gpt-oss-120b'),
  GROQ_STT_MODEL: z.string().default('whisper-large-v3-turbo'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),
  GOOGLE_CALENDAR_ID: z.string().default('primary'),
  // LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET are declared once above and shared by
  // Dev A's livekitClient (rooms, participant tokens) and Dev B's agent (screen + voice publishing).
  /** Guided tour after the greeting: on = MetaMate walks through every module by itself. */
  DEMO_TOUR: z.enum(['on', 'off']).default('on'),
  TTS_PROVIDER: z.enum(['kokoro', 'gemini']).default('kokoro'),
  TTS_FALLBACK_PROVIDER: z.enum(['kokoro', 'gemini', 'none']).default('gemini'),
  KOKORO_MODEL: z.string().default('onnx-community/Kokoro-82M-v1.0-ONNX'),
  KOKORO_DEVICE: z.string().default('cpu'),
  KOKORO_DTYPE: z.string().default('q8'),
  KOKORO_VOICE: z.string().default('af_heart'),
  GEMINI_TTS_MODEL: z.string().default('gemini-2.5-flash-preview-tts'),
});

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  // Issue messages describe the problem only; they never echo secret values.
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${problems}`);
  process.exit(1);
}

export const environment = {
  nodeEnv: parsed.data.NODE_ENV,
  isProduction: parsed.data.NODE_ENV === 'production',
  port: parsed.data.PORT,
  databaseUrl: parsed.data.DATABASE_URL,
  hyperbrowserApiKey: parsed.data.HYPERBROWSER_API_KEY,
  geminiApiKey: parsed.data.GEMINI_API_KEY,
  geminiModel: parsed.data.GEMINI_MODEL,
  geminiFallbackModel: parsed.data.GEMINI_FALLBACK_MODEL,
  groqApiKey: parsed.data.GROQ_API_KEY,
  groqChatModel: parsed.data.GROQ_CHAT_MODEL,
  groqFallbackChatModel: parsed.data.GROQ_FALLBACK_CHAT_MODEL,
  groqSttModel: parsed.data.GROQ_STT_MODEL,
  google: {
    clientId: parsed.data.GOOGLE_CLIENT_ID,
    clientSecret: parsed.data.GOOGLE_CLIENT_SECRET,
    refreshToken: parsed.data.GOOGLE_REFRESH_TOKEN,
    redirectUri: parsed.data.GOOGLE_REDIRECT_URI,
    calendarId: parsed.data.GOOGLE_CALENDAR_ID,
  },
  /**
   * Each field is undefined when unset; LiveKit is usable only when all three are set
   * (see isLiveKitConfigured in integrations/livekitClient.ts). Never log the key or secret.
   */
  livekit: {
    url: parsed.data.LIVEKIT_URL,
    apiKey: parsed.data.LIVEKIT_API_KEY,
    apiSecret: parsed.data.LIVEKIT_API_SECRET,
  },
  geminiTtsModel: parsed.data.GEMINI_TTS_MODEL,
  tts: {
    provider: parsed.data.TTS_PROVIDER,
    fallbackProvider: parsed.data.TTS_FALLBACK_PROVIDER,
    kokoro: {
      model: parsed.data.KOKORO_MODEL,
      device: parsed.data.KOKORO_DEVICE,
      dtype: parsed.data.KOKORO_DTYPE,
      voice: parsed.data.KOKORO_VOICE,
    },
  },
  allowedOrigins: parsed.data.FRONTEND_URL,
  /** null when not configured. Never log or serialise this value. */
  credentialEncryptionKey: parsed.data.CREDENTIALS_ENCRYPTION_KEY,
  /** undefined when not configured. Never log or serialise this value. */
  sessionJoinSecret: parsed.data.SESSION_JOIN_SECRET,
  /** undefined when not configured. Never log or serialise this value. */
  operatorApiKey: parsed.data.OPERATOR_API_KEY,
  demoTour: parsed.data.DEMO_TOUR === 'on',
} as const;
