import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  isStepCount,
  streamText,
  toUIMessageStream,
  type LanguageModel,
  type LanguageModelUsage,
  type StepResult,
  type ToolSet,
  type UIMessage,
} from "ai";
import type { AgentContext } from "@/agent/context";
import { buildSystemPrompt } from "@/agent/prompts";
import { buildTaskTools } from "@/agent/tools";
import { getEnv } from "@/lib/env";
import { ModelUnavailableError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { TaskService } from "@/services/task.service";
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

type ToolOutcome = "ok" | "error" | "unknown";

function classifyToolResult(output: unknown): ToolOutcome {
  if (typeof output === "object" && output !== null && "ok" in output) {
    const okValue = (output as { ok: unknown }).ok;
    if (okValue === true) return "ok";
    if (okValue === false) return "error";
  }
  return "unknown";
}

function isStoppedByStepLimit<TOOLS extends ToolSet>(
  steps: ReadonlyArray<StepResult<TOOLS>>,
  maxSteps: number,
): boolean {
  if (steps.length < maxSteps) return false;
  const lastStep = steps[steps.length - 1];
  return lastStep?.finishReason === "tool-calls";
}

/**
 * Builds the user-facing message returned when the agent loop reaches MAX_AGENT_STEPS (FR-AGENT-005).
 */
export function buildStepLimitMessage<TOOLS extends ToolSet>(
  maxSteps: number,
  steps: ReadonlyArray<StepResult<TOOLS>>,
): string {
  const summaryLines: string[] = [];

  for (const step of steps) {
    const resultsByCallId = new Map<string, unknown>();
    for (const toolResult of step.toolResults) {
      resultsByCallId.set(toolResult.toolCallId, toolResult.output);
    }

    for (const toolCall of step.toolCalls) {
      const outcome = classifyToolResult(resultsByCallId.get(toolCall.toolCallId));
      const statusLabel =
        outcome === "ok" ? "ok" : outcome === "error" ? "error" : "no result";
      summaryLines.push(`- ${toolCall.toolName} (${statusLabel})`);
    }
  }

  if (summaryLines.length === 0) {
    return `I stopped after ${maxSteps} steps before finishing. Please try a smaller or more specific request.`;
  }

  return [
    `I stopped after ${maxSteps} steps; here is what was done so far:`,
    ...summaryLines,
  ].join("\n");
}

export interface AgentRunOptions {
  messages: ChatMessageInput[];
  model: LanguageModel;
  userId: string;
  conversationId?: string;
  requestId: string;
  now?: Date;
  timeZone?: string;
  maxOutputTokens?: number;
  maxHistoryMessages?: number;
  maxSteps?: number;
  abortSignal?: AbortSignal;
  timeoutMs?: number;
  /** Optional TaskService override for deterministic unit/agent tests. */
  service?: TaskService;
}

async function prepareAgentRun(options: AgentRunOptions) {
  const needsEnv =
    options.timeZone === undefined ||
    options.maxOutputTokens === undefined ||
    options.maxHistoryMessages === undefined ||
    options.maxSteps === undefined;
  const env = needsEnv ? getEnv() : null;

  const timeZone = options.timeZone ?? env!.APP_TIMEZONE;
  const maxOutputTokens = options.maxOutputTokens ?? env!.MAX_OUTPUT_TOKENS;
  const maxHistoryMessages = options.maxHistoryMessages ?? env!.MAX_HISTORY_MESSAGES;
  const maxSteps = options.maxSteps ?? env!.MAX_AGENT_STEPS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CHAT_TIMEOUT_MS;
  const now = options.now ?? new Date();

  const trimmedMessages = options.messages.slice(-maxHistoryMessages);
  const uiMessages: Array<Omit<UIMessage, "id">> = trimmedMessages.map((msg) => ({
    role: msg.role,
    parts: msg.parts.map((part) => ({
      type: "text" as const,
      text: part.text,
    })),
  }));

  const modelMessages = await convertToModelMessages(uiMessages);
  const instructions = buildSystemPrompt({ now, timeZone });

  const ctx: AgentContext = {
    userId: options.userId,
    ...(options.conversationId ? { conversationId: options.conversationId } : {}),
    now,
    timezone: timeZone,
  };
  const tools = buildTaskTools(ctx, options.service);

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = options.abortSignal
    ? AbortSignal.any([options.abortSignal, timeoutSignal])
    : timeoutSignal;

  return {
    modelMessages,
    instructions,
    tools,
    maxOutputTokens,
    maxSteps,
    abortSignal: combinedSignal,
  };
}

/**
 * Runs a bounded streaming agent loop with server-bound task tools (FR-AGENT-003 to 007).
 */
export async function runAgentStream(options: AgentRunOptions): Promise<Response> {
  const prepared = await prepareAgentRun(options);

  const result = streamText({
    model: options.model,
    instructions: prepared.instructions,
    messages: prepared.modelMessages,
    tools: prepared.tools,
    stopWhen: isStepCount(prepared.maxSteps),
    maxOutputTokens: prepared.maxOutputTokens,
    maxRetries: 1,
    abortSignal: prepared.abortSignal,
    // Suppress AI SDK's default console.error dump so raw provider bodies/keys never reach logs.
    // Sanitized logging happens once in toUIMessageStream's onError below.
    onError: () => {},
  });

  const baseUiStream = toUIMessageStream({
    stream: result.stream,
    onError: (error) => handleModelError(error, options.requestId),
  });

  const wrappedStream = createUIMessageStream({
    execute: async ({ writer }) => {
      for await (const chunk of baseUiStream) {
        if (chunk.type === "finish") {
          try {
            const steps = await result.steps;
            if (isStoppedByStepLimit(steps, prepared.maxSteps)) {
              const limitMessage = buildStepLimitMessage(prepared.maxSteps, steps);
              const limitTextId = "step-limit-notice";
              writer.write({ type: "text-start", id: limitTextId });
              writer.write({
                type: "text-delta",
                id: limitTextId,
                delta: `\n\n${limitMessage}`,
              });
              writer.write({ type: "text-end", id: limitTextId });
            }
          } catch {
            // Stream already errored and emitted a sanitized error chunk.
          }
        }
        writer.write(chunk);
      }
    },
    onError: (error) => handleModelError(error, options.requestId),
  });

  return createUIMessageStreamResponse({
    stream: wrappedStream,
    headers: {
      "x-request-id": options.requestId,
    },
  });
}

export interface AgentStepToolCall {
  toolCallId: string;
  toolName: string;
  args: unknown;
  result: unknown;
  isError: boolean;
}

export interface AgentStepTrace {
  stepIndex: number;
  text: string;
  finishReason: string;
  toolCalls: AgentStepToolCall[];
}

export interface AgentTextRunResult {
  text: string;
  steps: AgentStepTrace[];
  stepCount: number;
  stoppedByLimit: boolean;
  usage: LanguageModelUsage;
}

function extractStepTrace<TOOLS extends ToolSet>(
  steps: ReadonlyArray<StepResult<TOOLS>>,
): AgentStepTrace[] {
  return steps.map((step, index) => {
    const resultsByCallId = new Map<string, { output: unknown; isError: boolean }>();

    for (const part of step.content) {
      if (part.type === "tool-result") {
        resultsByCallId.set(part.toolCallId, {
          output: part.output,
          isError: classifyToolResult(part.output) === "error",
        });
      } else if (part.type === "tool-error") {
        resultsByCallId.set(part.toolCallId, {
          output: {
            ok: false,
            error: {
              code: "TOOL_ERROR",
              message: part.error instanceof Error ? part.error.message : String(part.error),
            },
          },
          isError: true,
        });
      }
    }

    const toolCalls: AgentStepToolCall[] = step.toolCalls.map((call) => {
      const outcome = resultsByCallId.get(call.toolCallId);
      return {
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        args: call.input,
        result: outcome?.output ?? null,
        isError: outcome?.isError ?? false,
      };
    });

    return {
      stepIndex: index + 1,
      text: step.text,
      finishReason: step.finishReason,
      toolCalls,
    };
  });
}

/**
 * Runs a bounded non-streaming agent loop and returns the full step trace and token usage.
 * Used by scripts/agent-cli.ts and deterministic mocked-model tests.
 */
export async function runAgentText(options: AgentRunOptions): Promise<AgentTextRunResult> {
  const prepared = await prepareAgentRun(options);

  const result = await generateText({
    model: options.model,
    instructions: prepared.instructions,
    messages: prepared.modelMessages,
    tools: prepared.tools,
    stopWhen: isStepCount(prepared.maxSteps),
    maxOutputTokens: prepared.maxOutputTokens,
    maxRetries: 1,
    abortSignal: prepared.abortSignal,
  });

  const stoppedByLimit = isStoppedByStepLimit(result.steps, prepared.maxSteps);
  const limitMessage = stoppedByLimit
    ? buildStepLimitMessage(prepared.maxSteps, result.steps)
    : undefined;

  const text = limitMessage
    ? result.text.trim().length > 0
      ? `${result.text}\n\n${limitMessage}`
      : limitMessage
    : result.text;

  return {
    text,
    steps: extractStepTrace(result.steps),
    stepCount: result.steps.length,
    stoppedByLimit,
    usage: result.totalUsage,
  };
}
