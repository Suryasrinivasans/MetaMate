import 'dotenv/config';
import { z } from 'zod';

/**
 * Validates environment variables once at startup so misconfiguration fails fast
 * with a readable message instead of a crash deep inside a request.
 * Add provider variables here as each integration is implemented.
 */
const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_URL: z.string().min(1).default('http://localhost:5173'),
  DATABASE_URL: z
    .string({ error: 'is required (see backend/.env.example)' })
    .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// connection string'),

  // Dev B provider variables. Optional at startup so the app boots without them; each
  // integration client throws a clear error when its credential is missing at use time.
  HYPERBROWSER_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash'),
  GEMINI_FALLBACK_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GROQ_API_KEY: z.string().optional(),
  GROQ_CHAT_MODEL: z.string().default('openai/gpt-oss-20b'),
  GROQ_STT_MODEL: z.string().default('whisper-large-v3-turbo'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),
  GOOGLE_CALENDAR_ID: z.string().default('primary'),
  /** 32-byte key (64 hex chars or base64) used to encrypt product test passwords. */
  CREDENTIALS_ENCRYPTION_KEY: z.string().optional(),
});

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid environment configuration:\n${problems}`);
  process.exit(1);
}

export const environment = {
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.PORT,
  databaseUrl: parsed.data.DATABASE_URL,
  hyperbrowserApiKey: parsed.data.HYPERBROWSER_API_KEY,
  geminiApiKey: parsed.data.GEMINI_API_KEY,
  geminiModel: parsed.data.GEMINI_MODEL,
  geminiFallbackModel: parsed.data.GEMINI_FALLBACK_MODEL,
  groqApiKey: parsed.data.GROQ_API_KEY,
  groqChatModel: parsed.data.GROQ_CHAT_MODEL,
  groqSttModel: parsed.data.GROQ_STT_MODEL,
  google: {
    clientId: parsed.data.GOOGLE_CLIENT_ID,
    clientSecret: parsed.data.GOOGLE_CLIENT_SECRET,
    refreshToken: parsed.data.GOOGLE_REFRESH_TOKEN,
    redirectUri: parsed.data.GOOGLE_REDIRECT_URI,
    calendarId: parsed.data.GOOGLE_CALENDAR_ID,
  },
  credentialsEncryptionKey: parsed.data.CREDENTIALS_ENCRYPTION_KEY,
  allowedOrigins: parsed.data.FRONTEND_URL.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
} as const;
