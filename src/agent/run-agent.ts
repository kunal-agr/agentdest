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
  type UIMessageChunk,
} from "ai";
import type { AgentContext } from "@/agent/context";
import {
  buildMutatingToolsErrorNote,
  classifyProviderError,
  FRIENDLY_OVERLOADED_ERROR,
  FRIENDLY_PROVIDER_ERROR,
  FRIENDLY_RATE_LIMIT_ERROR,
  FRIENDLY_TIMEOUT_ERROR,
  isConfirmationToolOutput,
  isMutatingToolName,
  serializeStreamError,
  type ClassifiedProviderError,
  type ExecutedMutatingTool,
  type ProviderErrorCode,
} from "@/agent/errors";
import { buildSystemPrompt } from "@/agent/prompts";
import { ToolCallRecorder } from "@/agent/recorder";
import { buildTaskTools } from "@/agent/tools";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import {
  sanitizeMessagePartsForModel,
  trimMessagesSafely,
} from "@/services/conversation.service";
import type { ConfirmationService } from "@/services/confirmation.service";
import type { TaskService } from "@/services/task.service";
import type {
  MessageRunMetadata,
  ToolCallLogEntryInput,
} from "@/services/tool-call-log.service";

export {
  FRIENDLY_OVERLOADED_ERROR,
  FRIENDLY_PROVIDER_ERROR,
  FRIENDLY_RATE_LIMIT_ERROR,
  FRIENDLY_TIMEOUT_ERROR,
};
export type { ProviderErrorCode };

export const DEFAULT_CHAT_TIMEOUT_MS = 30_000;
export const OVERLOAD_RETRY_DELAY_MS = 1_000;
export const OVERLOAD_RETRY_MAX_ELAPSED_MS = 10_000;

export const ABORTED_ASSISTANT_NOTE = "Response stopped before finishing.";
export const ERROR_ASSISTANT_NOTE = FRIENDLY_PROVIDER_ERROR;

function abortableSleep(ms: number, signal: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!signal.aborted);
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Logs only safe error metadata (never provider error bodies, prompts, or API keys)
 * and returns a generic user-facing message (FR-AGENT-011, FR-SAFE-005).
 */
export function handleModelError(
  error: unknown,
  requestId: string,
  options?: { timedOut?: boolean; retryAttempted?: boolean; toolsExecuted?: boolean },
): string {
  const classified = classifyProviderError(error, { timedOut: options?.timedOut });

  logger.error("AI provider stream error", {
    requestId,
    errorCode: classified.code,
    errorName: classified.errorName,
    ...(classified.statusCode !== undefined ? { statusCode: classified.statusCode } : {}),
    ...(options?.retryAttempted !== undefined ? { retryAttempted: options.retryAttempted } : {}),
    ...(options?.toolsExecuted !== undefined ? { toolsExecuted: options.toolsExecuted } : {}),
  });

  return classified.message;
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

export interface AgentMessageInput {
  id?: string;
  role: "user" | "assistant";
  parts: unknown[];
}

export type AgentStreamOutcome = "completed" | "aborted" | "error";

export interface AgentStreamFinishEvent {
  outcome: AgentStreamOutcome;
  parts: unknown[];
  metadata: MessageRunMetadata;
  toolCallLogs: ToolCallLogEntryInput[];
}

export interface AgentRunOptions {
  messages: AgentMessageInput[];
  model: LanguageModel;
  userId: string;
  conversationId?: string;
  assistantMessageId?: string;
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
  /** Optional ConfirmationService override for deterministic unit/agent tests. */
  confirmations?: ConfirmationService;
  /** Optional monotonic clock for deterministic recorder duration tests. */
  clockMs?: () => number;
  /** Optional override for the 5xx overload retry delay (used by unit tests). */
  retryDelayMs?: number;
  /** Called exactly once when runAgentStream ends (normal finish, abort, or error). */
  onFinish?: (event: AgentStreamFinishEvent) => Promise<void> | void;
}

class AssistantPartsCollector {
  private readonly parts: Array<Record<string, unknown>> = [];
  private readonly textIndexById = new Map<string, number>();
  private readonly toolIndexByCallId = new Map<string, number>();
  private readonly toolNameByCallId = new Map<string, string>();
  private readonly executedMutatingTools: ExecutedMutatingTool[] = [];
  sawError = false;
  sawFinish = false;
  emittedContent = false;

  record(chunk: UIMessageChunk): void {
    switch (chunk.type) {
      case "text-start": {
        const idx = this.parts.length;
        this.parts.push({ type: "text", text: "" });
        this.textIndexById.set(chunk.id, idx);
        break;
      }
      case "text-delta": {
        if (chunk.delta.length > 0) {
          this.emittedContent = true;
        }
        const idx = this.textIndexById.get(chunk.id);
        if (idx === undefined) {
          const newIdx = this.parts.length;
          this.parts.push({ type: "text", text: chunk.delta });
          this.textIndexById.set(chunk.id, newIdx);
        } else {
          const existing = this.parts[idx]!;
          existing.text = `${String(existing.text ?? "")}${chunk.delta}`;
        }
        break;
      }
      case "tool-input-start": {
        this.toolNameByCallId.set(chunk.toolCallId, chunk.toolName);
        break;
      }
      case "tool-input-available": {
        this.emittedContent = true;
        this.toolNameByCallId.set(chunk.toolCallId, chunk.toolName);
        const existingIdx = this.toolIndexByCallId.get(chunk.toolCallId);
        const part: Record<string, unknown> = {
          type: chunk.dynamic ? "dynamic-tool" : `tool-${chunk.toolName}`,
          toolCallId: chunk.toolCallId,
          ...(chunk.dynamic ? { toolName: chunk.toolName } : {}),
          state: "input-available",
          input: chunk.input,
        };
        if (existingIdx !== undefined) {
          this.parts[existingIdx] = part;
        } else {
          this.toolIndexByCallId.set(chunk.toolCallId, this.parts.length);
          this.parts.push(part);
        }
        break;
      }
      case "tool-output-available": {
        this.emittedContent = true;
        const existingIdx = this.toolIndexByCallId.get(chunk.toolCallId);
        const toolName = this.toolNameByCallId.get(chunk.toolCallId) ?? "unknown";
        if (
          isMutatingToolName(toolName) &&
          typeof chunk.output === "object" &&
          chunk.output !== null &&
          (chunk.output as { ok?: unknown }).ok === true
        ) {
          this.executedMutatingTools.push({
            toolName,
            confirmationRequired: isConfirmationToolOutput(toolName, chunk.output),
          });
        }
        if (existingIdx !== undefined) {
          const existing = this.parts[existingIdx]!;
          this.parts[existingIdx] = {
            ...existing,
            state: "output-available",
            output: chunk.output,
          };
        } else {
          this.toolIndexByCallId.set(chunk.toolCallId, this.parts.length);
          this.parts.push({
            type: chunk.dynamic ? "dynamic-tool" : `tool-${toolName}`,
            toolCallId: chunk.toolCallId,
            ...(chunk.dynamic ? { toolName } : {}),
            state: "output-available",
            input: {},
            output: chunk.output,
          });
        }
        break;
      }
      case "tool-output-error": {
        this.emittedContent = true;
        const existingIdx = this.toolIndexByCallId.get(chunk.toolCallId);
        const toolName = this.toolNameByCallId.get(chunk.toolCallId) ?? "unknown";
        if (existingIdx !== undefined) {
          const existing = this.parts[existingIdx]!;
          this.parts[existingIdx] = {
            ...existing,
            state: "output-error",
            errorText: chunk.errorText,
          };
        } else {
          this.toolIndexByCallId.set(chunk.toolCallId, this.parts.length);
          this.parts.push({
            type: chunk.dynamic ? "dynamic-tool" : `tool-${toolName}`,
            toolCallId: chunk.toolCallId,
            ...(chunk.dynamic ? { toolName } : {}),
            state: "output-error",
            input: {},
            errorText: chunk.errorText,
          });
        }
        break;
      }
      case "error": {
        this.sawError = true;
        break;
      }
      case "finish": {
        this.sawFinish = true;
        break;
      }
      default:
        break;
    }
  }

  getExecutedMutatingTools(): ReadonlyArray<ExecutedMutatingTool> {
    return this.executedMutatingTools;
  }

  hasExecutedMutatingTool(): boolean {
    return this.executedMutatingTools.length > 0;
  }

  appendTextNote(text: string): void {
    this.parts.push({ type: "text", text });
  }

  buildFinalParts(outcome: AgentStreamOutcome, errorMessage?: string): unknown[] {
    const clean = sanitizeMessagePartsForModel("assistant", this.parts);
    if (outcome === "aborted") {
      return [...clean, { type: "text", text: ABORTED_ASSISTANT_NOTE }];
    }
    if (outcome === "error") {
      const baseMessage = errorMessage ?? ERROR_ASSISTANT_NOTE;
      const note =
        this.executedMutatingTools.length > 0
          ? buildMutatingToolsErrorNote(baseMessage, this.executedMutatingTools)
          : baseMessage;
      return [...clean, { type: "text", text: note }];
    }
    return clean;
  }
}

function normalizeUsage(usage: LanguageModelUsage | undefined): {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
} {
  const inputTokens = usage?.inputTokens ?? 0;
  const outputTokens = usage?.outputTokens ?? 0;
  const totalTokens = usage?.totalTokens ?? inputTokens + outputTokens;
  return { inputTokens, outputTokens, totalTokens };
}

function logRunSummary(params: {
  requestId: string;
  conversationId?: string;
  messageId?: string;
  outcome: AgentStreamOutcome;
  metadata: MessageRunMetadata;
  maxHistoryMessages: number;
  maxSteps: number;
  maxOutputTokens: number;
  toolCallCount: number;
}): void {
  // Structured observability log without full prompts or task descriptions (SECURITY.md §6, NFR-COST-001, NFR-OBS-001).
  logger.info("Agent run completed", {
    requestId: params.requestId,
    ...(params.conversationId ? { conversationId: params.conversationId } : {}),
    ...(params.messageId ? { messageId: params.messageId } : {}),
    outcome: params.outcome,
    inputTokens: params.metadata.inputTokens,
    outputTokens: params.metadata.outputTokens,
    totalTokens: params.metadata.totalTokens,
    stepCount: params.metadata.stepCount,
    stoppedByStepLimit: params.metadata.stoppedByStepLimit,
    historyMessagesSent: params.metadata.historyMessagesSent,
    maxHistoryMessages: params.maxHistoryMessages,
    maxSteps: params.maxSteps,
    maxOutputTokens: params.maxOutputTokens,
    toolCallCount: params.toolCallCount,
    durationMs: params.metadata.durationMs,
  });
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

  const trimmedMessages = trimMessagesSafely(options.messages, maxHistoryMessages);
  const uiMessages: Array<Omit<UIMessage, "id">> = trimmedMessages.map((msg) => ({
    role: msg.role,
    parts: msg.parts as UIMessage["parts"],
  }));

  const modelMessages = await convertToModelMessages(uiMessages);
  const instructions = buildSystemPrompt({ now, timeZone });

  const ctx: AgentContext = {
    userId: options.userId,
    ...(options.conversationId ? { conversationId: options.conversationId } : {}),
    now,
    timezone: timeZone,
  };
  const recorder = new ToolCallRecorder(options.clockMs);
  const rawTools = buildTaskTools(ctx, options.service, options.confirmations);
  const tools = recorder.wrapTools(rawTools);

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal = options.abortSignal
    ? AbortSignal.any([options.abortSignal, timeoutSignal])
    : timeoutSignal;

  return {
    modelMessages,
    instructions,
    tools,
    recorder,
    historyMessagesSent: trimmedMessages.length,
    maxHistoryMessages,
    maxOutputTokens,
    maxSteps,
    abortSignal: combinedSignal,
    timeoutSignal,
  };
}

/**
 * Runs a bounded streaming agent loop with server-bound task tools (FR-AGENT-003 to 007).
 * Uses `maxRetries: 0` on the SDK so we strictly control retries:
 * at most one delayed retry on 5xx overload ONLY before any chunk or tool call.
 */
export async function runAgentStream(options: AgentRunOptions): Promise<Response> {
  const prepared = await prepareAgentRun(options);
  const nowFn = options.clockMs ?? (() => performance.now());
  const runStartedAt = nowFn();
  const retryDelayMs = options.retryDelayMs ?? OVERLOAD_RETRY_DELAY_MS;

  const collector = new AssistantPartsCollector();
  let finishCalled = false;
  let retryAttempted = false;
  let lastError: ClassifiedProviderError | null = null;
  let activeResult: {
    readonly steps: PromiseLike<ReadonlyArray<StepResult<ToolSet>>>;
    readonly totalUsage: PromiseLike<LanguageModelUsage>;
  } | null = null;

  const startAttempt = () =>
    streamText({
      model: options.model,
      instructions: prepared.instructions,
      messages: prepared.modelMessages,
      tools: prepared.tools,
      stopWhen: isStepCount(prepared.maxSteps),
      maxOutputTokens: prepared.maxOutputTokens,
      maxRetries: 0,
      abortSignal: prepared.abortSignal,
      // Suppress AI SDK's default console.error dump so raw provider bodies/keys never reach logs.
      onError: () => {},
    });

  const invokeFinishOnce = async (outcome: AgentStreamOutcome) => {
    if (finishCalled) return;
    finishCalled = true;

    const mutatingCount = collector.getExecutedMutatingTools().length;
    const errorMessage =
      outcome === "error"
        ? (lastError?.message ??
          (prepared.timeoutSignal.aborted ? FRIENDLY_TIMEOUT_ERROR : ERROR_ASSISTANT_NOTE))
        : undefined;
    const errorCode =
      outcome === "error"
        ? (lastError?.code ??
          (prepared.timeoutSignal.aborted ? "PROVIDER_TIMEOUT" : "PROVIDER_UNKNOWN"))
        : undefined;

    const parts = collector.buildFinalParts(outcome, errorMessage);
    const durationMs = Math.max(0, Math.round(nowFn() - runStartedAt));

    let toolCallLogs: ToolCallLogEntryInput[] = [];
    let stepCount = 0;
    let stoppedByStepLimit = false;
    let usage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

    if (activeResult) {
      try {
        const steps = await activeResult.steps;
        stepCount = steps.length;
        stoppedByStepLimit = isStoppedByStepLimit(steps, prepared.maxSteps);
        toolCallLogs = prepared.recorder.buildLogEntries(steps);
      } catch {
        // Stream aborted or errored before steps settled; fall back to recorder entries.
        toolCallLogs = prepared.recorder.getFallbackLogEntries();
      }

      try {
        const rawUsage = await activeResult.totalUsage;
        usage = normalizeUsage(rawUsage);
      } catch {
        // Usage unavailable on aborted/errored streams.
      }
    }

    if (toolCallLogs.length === 0 && prepared.recorder.hasAnyExecution()) {
      toolCallLogs = prepared.recorder.getFallbackLogEntries();
    }

    const metadata: MessageRunMetadata = {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      stepCount,
      stoppedByStepLimit,
      historyMessagesSent: prepared.historyMessagesSent,
      durationMs,
      ...(errorCode ? { errorCode } : {}),
      ...(mutatingCount > 0 ? { mutatingToolsExecuted: mutatingCount } : {}),
    };

    logRunSummary({
      requestId: options.requestId,
      conversationId: options.conversationId,
      messageId: options.assistantMessageId,
      outcome,
      metadata,
      maxHistoryMessages: prepared.maxHistoryMessages,
      maxSteps: prepared.maxSteps,
      maxOutputTokens: prepared.maxOutputTokens,
      toolCallCount: toolCallLogs.length,
    });

    if (!options.onFinish) return;
    try {
      await options.onFinish({ outcome, parts, metadata, toolCallLogs });
    } catch (error) {
      logger.error("Failed to persist assistant message", {
        requestId: options.requestId,
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    }
  };

  const wrappedStream = createUIMessageStream({
    generateId: options.assistantMessageId ? () => options.assistantMessageId! : undefined,
    execute: async ({ writer }) => {
      let caughtError = false;
      try {
        for (let attempt = 0; attempt <= 1; attempt += 1) {
          const result = startAttempt();
          activeResult = result;
          let attemptError: ClassifiedProviderError | null = null;

          const baseUiStream = toUIMessageStream({
            stream: result.stream,
            onError: (error) => {
              attemptError = classifyProviderError(error, {
                timedOut: prepared.timeoutSignal.aborted,
              });
              return attemptError.message;
            },
          });

          for await (const chunk of baseUiStream) {
            if (chunk.type === "error") {
              const classified =
                attemptError ??
                classifyProviderError(undefined, { timedOut: prepared.timeoutSignal.aborted });

              const elapsedMs = nowFn() - runStartedAt;
              const canRetryOverload =
                attempt === 0 &&
                classified.code === "PROVIDER_OVERLOADED" &&
                !collector.emittedContent &&
                !prepared.recorder.hasAnyExecution() &&
                !prepared.timeoutSignal.aborted &&
                !options.abortSignal?.aborted &&
                elapsedMs < OVERLOAD_RETRY_MAX_ELAPSED_MS;

              if (canRetryOverload) {
                retryAttempted = true;
                logger.info("Retrying overloaded AI provider request", {
                  requestId: options.requestId,
                  errorCode: classified.code,
                  statusCode: classified.statusCode,
                  attempt: attempt + 1,
                });
                const slept = await abortableSleep(retryDelayMs, prepared.abortSignal);
                if (slept) {
                  // Break inner stream loop and retry on attempt = 1.
                  attemptError = null;
                  break;
                }
              }

              // Distinguish user-initiated Stop (abortSignal) from server timeout (timeoutSignal).
              if (options.abortSignal?.aborted && !prepared.timeoutSignal.aborted) {
                return;
              }

              const toolsExecuted = collector.hasExecutedMutatingTool();
              const finalClassified = prepared.timeoutSignal.aborted
                ? classifyProviderError(undefined, { timedOut: true })
                : classified;
              lastError = finalClassified;

              logger.error("AI provider stream error", {
                requestId: options.requestId,
                errorCode: finalClassified.code,
                errorName: finalClassified.errorName,
                ...(finalClassified.statusCode !== undefined
                  ? { statusCode: finalClassified.statusCode }
                  : {}),
                retryAttempted,
                toolsExecuted,
              });

              const errorChunk: UIMessageChunk = {
                type: "error",
                errorText: serializeStreamError({
                  code: finalClassified.code,
                  message: finalClassified.message,
                  retryable: !toolsExecuted && finalClassified.retryable,
                  toolsExecuted,
                }),
              };
              collector.record(errorChunk);
              writer.write(errorChunk);
              return;
            }

            if (chunk.type === "finish") {
              try {
                const steps = await result.steps;
                if (isStoppedByStepLimit(steps, prepared.maxSteps)) {
                  const limitMessage = buildStepLimitMessage(prepared.maxSteps, steps);
                  const limitTextId = "step-limit-notice";
                  const startChunk: UIMessageChunk = { type: "text-start", id: limitTextId };
                  const deltaChunk: UIMessageChunk = {
                    type: "text-delta",
                    id: limitTextId,
                    delta: `\n\n${limitMessage}`,
                  };
                  const endChunk: UIMessageChunk = { type: "text-end", id: limitTextId };
                  collector.record(startChunk);
                  collector.record(deltaChunk);
                  collector.record(endChunk);
                  writer.write(startChunk);
                  writer.write(deltaChunk);
                  writer.write(endChunk);
                }
              } catch {
                // Stream already errored and emitted a sanitized error chunk.
              }
            }

            collector.record(chunk);
            writer.write(chunk);
          }

          // If we completed attempt 0 or 1 without needing another retry, stop looping.
          if (collector.sawFinish || !retryAttempted || attempt === 1) {
            break;
          }
          if (options.abortSignal?.aborted || prepared.timeoutSignal.aborted) {
            break;
          }
        }
      } catch (error) {
        caughtError = true;
        if (!prepared.timeoutSignal.aborted && options.abortSignal?.aborted) {
          return;
        }
        lastError = classifyProviderError(error, { timedOut: prepared.timeoutSignal.aborted });
        const toolsExecuted = collector.hasExecutedMutatingTool();
        logger.error("AI provider stream error", {
          requestId: options.requestId,
          errorCode: lastError.code,
          errorName: lastError.errorName,
          ...(lastError.statusCode !== undefined ? { statusCode: lastError.statusCode } : {}),
          retryAttempted,
          toolsExecuted,
        });
        const errorChunk: UIMessageChunk = {
          type: "error",
          errorText: serializeStreamError({
            code: lastError.code,
            message: lastError.message,
            retryable: !toolsExecuted && lastError.retryable,
            toolsExecuted,
          }),
        };
        collector.record(errorChunk);
        writer.write(errorChunk);
      } finally {
        const timedOut = prepared.timeoutSignal.aborted;
        const userAborted = Boolean(options.abortSignal?.aborted) && !timedOut;
        const outcome: AgentStreamOutcome =
          timedOut || collector.sawError || caughtError
            ? "error"
            : userAborted || !collector.sawFinish
              ? "aborted"
              : "completed";
        if (outcome === "error" && timedOut && !lastError) {
          lastError = classifyProviderError(undefined, { timedOut: true });
        }
        await invokeFinishOnce(outcome);
      }
    },
    onError: (error) => {
      const classified = classifyProviderError(error, { timedOut: prepared.timeoutSignal.aborted });
      return serializeStreamError({
        code: classified.code,
        message: classified.message,
        retryable: !collector.hasExecutedMutatingTool() && classified.retryable,
        toolsExecuted: collector.hasExecutedMutatingTool(),
      });
    },
  });

  const headers: Record<string, string> = {
    "x-request-id": options.requestId,
  };
  if (options.conversationId) {
    headers["x-conversation-id"] = options.conversationId;
  }
  if (options.assistantMessageId) {
    headers["x-assistant-message-id"] = options.assistantMessageId;
  }

  return createUIMessageStreamResponse({
    stream: wrappedStream,
    headers,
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
  metadata: MessageRunMetadata;
  toolCallLogs: ToolCallLogEntryInput[];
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
  const nowFn = options.clockMs ?? (() => performance.now());
  const runStartedAt = nowFn();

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

  const durationMs = Math.max(0, Math.round(nowFn() - runStartedAt));
  const stoppedByLimit = isStoppedByStepLimit(result.steps, prepared.maxSteps);
  const limitMessage = stoppedByLimit
    ? buildStepLimitMessage(prepared.maxSteps, result.steps)
    : undefined;

  const text = limitMessage
    ? result.text.trim().length > 0
      ? `${result.text}\n\n${limitMessage}`
      : limitMessage
    : result.text;

  const usage = normalizeUsage(result.totalUsage);
  const toolCallLogs = prepared.recorder.buildLogEntries(result.steps);
  const metadata: MessageRunMetadata = {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
    stepCount: result.steps.length,
    stoppedByStepLimit: stoppedByLimit,
    historyMessagesSent: prepared.historyMessagesSent,
    durationMs,
  };

  logRunSummary({
    requestId: options.requestId,
    conversationId: options.conversationId,
    messageId: options.assistantMessageId,
    outcome: "completed",
    metadata,
    maxHistoryMessages: prepared.maxHistoryMessages,
    maxSteps: prepared.maxSteps,
    maxOutputTokens: prepared.maxOutputTokens,
    toolCallCount: toolCallLogs.length,
  });

  return {
    text,
    steps: extractStepTrace(result.steps),
    stepCount: result.steps.length,
    stoppedByLimit,
    usage: result.totalUsage,
    metadata,
    toolCallLogs,
  };
}
