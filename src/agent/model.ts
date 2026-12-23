import { createGoogleGenerativeAI } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { getEnv, type Env } from "@/lib/env";
import { ModelUnavailableError } from "@/lib/errors";

export type SupportedProvider = "google";

export interface ResolvedModelConfig {
  provider: SupportedProvider;
  modelId: string;
  apiKey: string;
}

type ModelEnvSlice = Pick<
  Env,
  "AI_PROVIDER" | "AI_MODEL" | "GOOGLE_GENERATIVE_AI_API_KEY"
>;

/**
 * Resolves provider configuration from environment variables (FR-AGENT-008).
 * Only @ai-sdk/google is installed in Phase 2. Adding another provider means
 * installing its SDK package and adding one case here.
 */
export function resolveModelConfig(env: ModelEnvSlice = getEnv()): ResolvedModelConfig {
  switch (env.AI_PROVIDER) {
    case "google": {
      if (!env.AI_MODEL) {
        throw new ModelUnavailableError(
          "AI model is not configured yet. Please set AI_MODEL in your environment.",
        );
      }
      if (!env.GOOGLE_GENERATIVE_AI_API_KEY) {
        throw new ModelUnavailableError(
          "AI service is not configured yet. Please set the provider API key.",
        );
      }
      return {
        provider: "google",
        modelId: env.AI_MODEL,
        apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
      };
    }
    case "anthropic":
    case "openai":
      throw new ModelUnavailableError(
        `AI provider "${env.AI_PROVIDER}" is not installed in this build.`,
      );
  }
}

export function getLanguageModel(env?: ModelEnvSlice): LanguageModel {
  const config = resolveModelConfig(env);
  switch (config.provider) {
    case "google": {
      const google = createGoogleGenerativeAI({ apiKey: config.apiKey });
      return google(config.modelId);
    }
  }
}
