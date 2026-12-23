import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, ForbiddenError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function extractPathname(requestUrl: string): string | null {
  try {
    return new URL(requestUrl).pathname;
  } catch {
    return null;
  }
}

function getHeaderHost(value: string | null): string | null {
  if (!value) return null;
  const first = value.split(",")[0]?.trim().toLowerCase();
  return first && first.length > 0 ? first : null;
}

/**
 * Defense-in-depth same-origin check for mutating /api/* routes (excluding /api/auth/*).
 * Allows requests with no Origin header (e.g. non-browser clients and server-side tests).
 */
export function assertSameOrigin(
  request: Request,
  authUrl: string | undefined = process.env.AUTH_URL,
): void {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return;
  }

  const pathname = extractPathname(request.url);
  if (pathname?.startsWith("/api/auth/")) {
    return;
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader || originHeader.trim().length === 0) {
    return;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    throw new ForbiddenError("Cross-origin request rejected.");
  }

  const originHost = originUrl.host.toLowerCase();
  const originValue = originUrl.origin.toLowerCase();

  const allowedHosts = new Set<string>();
  const forwardedHost = getHeaderHost(request.headers.get("x-forwarded-host"));
  const host = getHeaderHost(request.headers.get("host"));
  if (forwardedHost) allowedHosts.add(forwardedHost);
  if (host) allowedHosts.add(host);

  let authOrigin: string | null = null;
  if (authUrl && authUrl.trim().length > 0) {
    try {
      const parsedAuthUrl = new URL(authUrl.trim());
      authOrigin = parsedAuthUrl.origin.toLowerCase();
      allowedHosts.add(parsedAuthUrl.host.toLowerCase());
    } catch {
      // Ignore malformed AUTH_URL here; Host/x-forwarded-host still apply.
    }
  }

  if (allowedHosts.has(originHost) || (authOrigin !== null && originValue === authOrigin)) {
    return;
  }

  // When running behind a test Request with no Host headers, fall back to the request URL host.
  if (allowedHosts.size === 0 && pathname !== null) {
    try {
      if (new URL(request.url).host.toLowerCase() === originHost) {
        return;
      }
    } catch {
      // Ignore invalid request URL.
    }
  }

  throw new ForbiddenError("Cross-origin request rejected.");
}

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
      assertSameOrigin(request);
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
