import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ValidationError("Request body must be valid JSON.");
  }
}

export interface RouteContext {
  requestId: string;
}

export type RouteHandler<TArgs extends unknown[] = []> = (
  request: Request,
  context: RouteContext,
  ...args: TArgs
) => Promise<Response> | Response;

export function mapErrorToResponse(error: unknown, requestId: string): NextResponse {
  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "_root";
      if (!fieldErrors[key]) {
        fieldErrors[key] = [];
      }
      fieldErrors[key].push(issue.message);
    }

    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed.",
          details: fieldErrors,
        },
      },
      { status: 400, headers: { "x-request-id": requestId } },
    );
  }

  if (error instanceof AppError) {
    const payload: { code: string; message: string; details?: unknown } = {
      code: error.code,
      message: error.message,
    };
    if (error.details !== undefined) {
      payload.details = error.details;
    }

    return NextResponse.json(
      { error: payload },
      { status: error.statusCode, headers: { "x-request-id": requestId } },
    );
  }

  logger.error("Unhandled route error", {
    requestId,
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorMessage: error instanceof Error ? error.message : String(error),
  });

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL",
        message: "An unexpected error occurred.",
      },
    },
    { status: 500, headers: { "x-request-id": requestId } },
  );
}

export function handleRoute<TArgs extends unknown[] = []>(
  handler: RouteHandler<TArgs>,
): (request: Request, ...args: TArgs) => Promise<Response> {
  return async (request: Request, ...args: TArgs): Promise<Response> => {
    const requestId = request.headers.get("x-request-id") ?? randomUUID();

    try {
      const response = await handler(request, { requestId }, ...args);
      if (!response.headers.has("x-request-id")) {
        response.headers.set("x-request-id", requestId);
      }
      return response;
    } catch (error) {
      return mapErrorToResponse(error, requestId);
    }
  };
}
