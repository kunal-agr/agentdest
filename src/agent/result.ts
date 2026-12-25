import { ZodError, type z } from "zod";
import { AppError, type ErrorCode } from "@/lib/errors";
import { logger } from "@/lib/logger";

export type ToolErrorCode =
  | ErrorCode
  | "ALREADY_CONFIRMED"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_STALE";

export interface ToolErrorPayload {
  code: ToolErrorCode;
  message: string;
}

export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolErrorPayload };

export function ok<T>(data: T): ToolResult<T> {
  return { ok: true, data };
}

export function fail(code: ToolErrorCode, message: string): ToolResult<never> {
  return { ok: false, error: { code, message } };
}

export function formatZodError(error: ZodError): string {
  const parts = error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "input";
    return `${path}: ${issue.message}`;
  });
  return `Invalid arguments — ${parts.join("; ")}`;
}

/**
 * Converts service or unexpected errors into a safe tool error envelope (FR-TOOL-002, FR-SAFE-005).
 * Never exposes stack traces, SQL errors, or internal messages.
 */
export function mapToolError(error: unknown, toolName: string): ToolResult<never> {
  if (error instanceof ZodError) {
    return fail("VALIDATION_ERROR", formatZodError(error));
  }

  if (error instanceof AppError) {
    return fail(error.code, error.message);
  }

  const errorName = error instanceof Error ? error.name : "UnknownError";
  logger.error("Unexpected tool execution error", {
    toolName,
    errorName,
  });

  return fail("INTERNAL", "An unexpected error occurred while processing the task request.");
}

/**
 * Validates raw tool arguments with Zod before executing the handler (FR-SAFE-006),
 * and wraps the outcome in the standard ToolResult envelope (FR-TOOL-001).
 */
export async function runTool<TSchema extends z.ZodTypeAny, TResult>(
  toolName: string,
  schema: TSchema,
  rawArgs: unknown,
  handler: (input: z.infer<TSchema>) => Promise<ToolResult<TResult>>,
): Promise<ToolResult<TResult>> {
  const parsed = schema.safeParse(rawArgs);
  if (!parsed.success) {
    return fail("VALIDATION_ERROR", formatZodError(parsed.error));
  }

  try {
    return await handler(parsed.data);
  } catch (error) {
    return mapToolError(error, toolName);
  }
}
