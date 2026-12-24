import { ModelUnavailableError } from "@/lib/errors";

export type ProviderErrorCode =
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_OVERLOADED"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_UNKNOWN";

export const FRIENDLY_RATE_LIMIT_ERROR =
  "The AI service is temporarily rate-limited. Please wait a moment and try again, or manage tasks in Classic mode.";
export const FRIENDLY_OVERLOADED_ERROR =
  "The AI service is experiencing high demand right now. Please try again in a moment.";
export const FRIENDLY_TIMEOUT_ERROR =
  "The AI request timed out. Please try again, or send a shorter message.";
export const FRIENDLY_PROVIDER_ERROR =
  "Sorry, I couldn't get a response from the AI service right now. Please try again.";

export const MUTATING_AGENT_TOOLS = new Set<string>([
  "createTask",
  "updateTask",
  "completeTask",
  "deleteTask",
  "bulkCreateTasks",
  "bulkUpdateTasks",
  "bulkDeleteTasks",
  "cancelPendingAction",
]);

const CONFIRMATION_TOOLS = new Set<string>(["deleteTask", "bulkDeleteTasks"]);

export interface ClassifiedProviderError {
  code: ProviderErrorCode;
  message: string;
  retryable: boolean;
  statusCode?: number;
  errorName: string;
}

export interface StreamErrorPayload {
  code: ProviderErrorCode;
  message: string;
  retryable: boolean;
  toolsExecuted: boolean;
}

export interface ExecutedMutatingTool {
  toolName: string;
  confirmationRequired: boolean;
}

function getObjectCandidates(error: unknown, maxDepth = 4): Array<Record<string, unknown>> {
  const candidates: Array<Record<string, unknown>> = [];
  const visited = new Set<unknown>();
  const queue: Array<{ value: unknown; depth: number }> = [{ value: error, depth: 0 }];

  while (queue.length > 0) {
    const { value, depth } = queue.shift()!;
    if (typeof value !== "object" || value === null || visited.has(value)) continue;
    visited.add(value);

    const record = value as Record<string, unknown>;
    candidates.push(record);

    if (depth >= maxDepth) continue;

    if ("lastError" in record) {
      queue.push({ value: record.lastError, depth: depth + 1 });
    }
    if ("cause" in record) {
      queue.push({ value: record.cause, depth: depth + 1 });
    }
    if (Array.isArray(record.errors) && record.errors.length > 0) {
      const last = record.errors[record.errors.length - 1];
      queue.push({ value: last, depth: depth + 1 });
    }
  }

  return candidates;
}

/**
 * Safely extracts an HTTP status code from provider errors, unwrapping AI SDK RetryError
 * and nested `cause` chains without reading or returning error bodies.
 */
export function extractSafeStatusCode(error: unknown): number | undefined {
  for (const candidate of getObjectCandidates(error)) {
    if (typeof candidate.statusCode === "number" && Number.isFinite(candidate.statusCode)) {
      return candidate.statusCode;
    }
    if (typeof candidate.status === "number" && Number.isFinite(candidate.status)) {
      return candidate.status;
    }
  }
  return undefined;
}

function hasResourceExhaustedMarker(error: unknown): boolean {
  for (const candidate of getObjectCandidates(error)) {
    if (candidate.status === "RESOURCE_EXHAUSTED" || candidate.code === "RESOURCE_EXHAUSTED") {
      return true;
    }
    const data = candidate.data;
    if (typeof data === "object" && data !== null && "error" in data) {
      const nested = (data as { error?: unknown }).error;
      if (
        typeof nested === "object" &&
        nested !== null &&
        (nested as { status?: unknown }).status === "RESOURCE_EXHAUSTED"
      ) {
        return true;
      }
    }
  }
  return false;
}

function hasTimeoutName(error: unknown): boolean {
  for (const candidate of getObjectCandidates(error)) {
    if (candidate.name === "TimeoutError") {
      return true;
    }
  }
  return false;
}

export function classifyProviderError(
  error: unknown,
  options?: { timedOut?: boolean },
): ClassifiedProviderError {
  const errorName = error instanceof Error ? error.name : "UnknownError";
  const statusCode = extractSafeStatusCode(error);

  if (options?.timedOut) {
    return {
      code: "PROVIDER_TIMEOUT",
      message: FRIENDLY_TIMEOUT_ERROR,
      retryable: true,
      ...(statusCode !== undefined ? { statusCode } : {}),
      errorName,
    };
  }

  if (error instanceof ModelUnavailableError) {
    return {
      code: "PROVIDER_UNKNOWN",
      message: error.message,
      retryable: false,
      ...(statusCode !== undefined ? { statusCode } : {}),
      errorName,
    };
  }

  if (statusCode === 429 || hasResourceExhaustedMarker(error)) {
    return {
      code: "PROVIDER_RATE_LIMITED",
      message: FRIENDLY_RATE_LIMIT_ERROR,
      retryable: true,
      statusCode: 429,
      errorName,
    };
  }

  if (statusCode !== undefined && statusCode >= 500 && statusCode <= 599) {
    return {
      code: "PROVIDER_OVERLOADED",
      message: FRIENDLY_OVERLOADED_ERROR,
      retryable: true,
      statusCode,
      errorName,
    };
  }

  if (hasTimeoutName(error)) {
    return {
      code: "PROVIDER_TIMEOUT",
      message: FRIENDLY_TIMEOUT_ERROR,
      retryable: true,
      ...(statusCode !== undefined ? { statusCode } : {}),
      errorName,
    };
  }

  return {
    code: "PROVIDER_UNKNOWN",
    message: FRIENDLY_PROVIDER_ERROR,
    retryable: true,
    ...(statusCode !== undefined ? { statusCode } : {}),
    errorName,
  };
}

export function serializeStreamError(payload: StreamErrorPayload): string {
  return JSON.stringify(payload);
}

export function isMutatingToolName(toolName: string): boolean {
  return MUTATING_AGENT_TOOLS.has(toolName);
}

export function isConfirmationToolOutput(toolName: string, output: unknown): boolean {
  if (!CONFIRMATION_TOOLS.has(toolName)) return false;
  if (typeof output !== "object" || output === null) return false;
  const record = output as { ok?: unknown; data?: { status?: unknown } };
  return record.ok === true && record.data?.status === "confirmation_required";
}

/**
 * Builds an honest assistant note when an error happens *after* one or more mutating tools ran.
 * Read-only tools are never passed here so we never imply an action ran when it did not.
 */
export function buildMutatingToolsErrorNote(
  baseMessage: string,
  executedTools: ReadonlyArray<ExecutedMutatingTool>,
): string {
  if (executedTools.length === 0) {
    return baseMessage;
  }

  const appliedNames = Array.from(
    new Set(executedTools.filter((t) => !t.confirmationRequired).map((t) => t.toolName)),
  );
  const confirmationCount = executedTools.filter((t) => t.confirmationRequired).length;

  const details: string[] = [];
  if (appliedNames.length > 0) {
    details.push(
      `These action(s) already completed before the error: ${appliedNames.join(", ")}. Please check Classic mode before sending again to avoid duplicates.`,
    );
  }
  if (confirmationCount > 0) {
    details.push(
      "A deletion confirmation card was created, and no task has been deleted yet.",
    );
  }

  return [baseMessage, ...details].join(" ");
}
