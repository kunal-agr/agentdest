import { z } from "zod";

const aiProviderSchema = z.enum(["google", "anthropic", "openai"]);
const logLevelSchema = z.enum(["debug", "info", "warn", "error"]);

const optionalNonEmptyString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Databases
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_URL_TEST: optionalNonEmptyString,

  // Auth.js (Phase 1.5)
  AUTH_SECRET: optionalNonEmptyString,
  AUTH_GOOGLE_ID: optionalNonEmptyString,
  AUTH_GOOGLE_SECRET: optionalNonEmptyString,

  // Model provider (Phase 2)
  AI_PROVIDER: aiProviderSchema.default("google"),
  AI_MODEL: optionalNonEmptyString,
  GOOGLE_GENERATIVE_AI_API_KEY: optionalNonEmptyString,
  ANTHROPIC_API_KEY: optionalNonEmptyString,
  OPENAI_API_KEY: optionalNonEmptyString,

  // Rate limiting on /api/chat (Phase 1.5)
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
  DAILY_MESSAGE_CAP: z.coerce.number().int().positive().default(50),

  // App behavior
  APP_TIMEZONE: z.string().min(1).default("Asia/Kolkata"),
  MAX_AGENT_STEPS: z.coerce.number().int().positive().default(8),
  MAX_HISTORY_MESSAGES: z.coerce.number().int().positive().default(30),
  MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(1024),
  LOG_LEVEL: logLevelSchema.default("info"),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return result.data;
}

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
