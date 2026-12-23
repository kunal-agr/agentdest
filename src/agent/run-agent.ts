import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type LanguageModel,
  type UIMessage,
} from "ai";
import { buildSystemPrompt } from "@/agent/prompts";
import { getEnv } from "@/lib/env";
import { ModelUnavailableError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { ChatMessageInput } from "@/validation/chat.schema";

export const DEFAULT_CHAT_TIMEOUT_MS = 30_000;

export const FRIENDLY_PROVIDER_ERROR =
  "Sorry, I couldn't reach the AI service right now. Please try again in a moment.";
export const FRIENDLY_TIMEOUT_ERROR = "The AI request timed out. Please try again.";

function extractSafeStatusCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  if ("statusCode" in error && typeof error.statusCode === "number") {
    return error.statusCode;
  }
  if ("status" in error && typeof error.status === "number") {
    return error.status;
  }
  return undefined;
}

function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "TimeoutError" || error.name === "AbortError";
}

/**
 * Logs only safe error metadata (never provider error bodies, prompts, or API keys)
 * and returns a generic user-facing message (FR-AGENT-011, FR-SAFE-005).
 */
export function handleModelError(error: unknown, requestId: string): string {
  const statusCode = extractSafeStatusCode(error);
  const errorName = error instanceof Error ? error.name : "UnknownError";

  logger.error("AI provider stream error", {
    requestId,
    errorName,
    ...(statusCode !== undefined ? { statusCode } : {}),
  });

  if (error instanceof ModelUnavailableError) {
    return error.message;
  }
  if (isTimeoutError(error)) {
    return FRIENDLY_TIMEOUT_ERROR;
  }
  return FRIENDLY_PROVIDER_ERROR;
}

export interface RunAgentStreamOptions {
  messages: ChatMessageInput[];
  model: LanguageModel;
  requestId: string;
  now?: Date;
  timeZone?: string;
  maxOutputTokens?: number;
  maxHistoryMessages?: number;
  abortSignal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * Runs a single streaming LLM turn (Phase 2: no tools, no DB persistence).
 */
export async function runAgentStream(options: RunAgentStreamOptions): Promise<Response> {
  const needsEnv =
    options.timeZone === undefined ||
    options.maxOutputTokens === undefined ||
    options.maxHistoryMessages === undefined;
  const env = needsEnv ? getEnv() : null;
  const timeZone = options.timeZone ?? env!.APP_TIMEZONE;
  const maxOutputTokens = options.maxOutputTokens ?? env!.MAX_OUTPUT_TOKENS;
  const maxHistoryMessages = options.maxHistoryMessages ?? env!.MAX_HISTORY_MESSAGES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CHAT_TIMEOUT_MS;

  const trimmedMessages = options.messages.slice(-maxHistoryMessages);
  const uiMessages: Array<Omit<UIMessage, "id">> = trimmedMessages.map((msg) => ({
    role: msg.role,
    parts: msg.parts.map((part) => ({
      type: "text" as const,
      text: part.text,
    })),
  }));

  const modelMessages = await convertToModelMessages(uiMessages);
  const instructions = buildSystemPrompt({
    now: options.now ?? new Date(),
    timeZone,
  });

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = options.abortSignal
    ? AbortSignal.any([options.abortSignal, timeoutSignal])
    : timeoutSignal;

  const result = streamText({
    model: options.model,
    instructions,
    messages: modelMessages,
    maxOutputTokens,
    maxRetries: 1,
    abortSignal: combinedSignal,
    // Suppress AI SDK's default console.error dump so raw provider bodies/keys never reach logs.
    // Sanitized logging happens once in toUIMessageStream's onError below.
    onError: () => {},
  });

  const uiStream = toUIMessageStream({
    stream: result.stream,
    onError: (error) => handleModelError(error, options.requestId),
  });

  return createUIMessageStreamResponse({
    stream: uiStream,
    headers: {
      "x-request-id": options.requestId,
    },
  });
}
