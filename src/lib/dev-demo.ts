import { ForbiddenError, NotFoundError } from "@/lib/errors";

export const DEMO_USER_EMAIL = "demo@todoagent.local";
export const DEMO_SESSION_COOKIE_NAME = "authjs.session-token";
export const DEMO_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function normalizeHostName(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    return end !== -1 ? trimmed.slice(0, end + 1) : trimmed;
  }
  const lastColon = trimmed.lastIndexOf(":");
  if (lastColon !== -1 && trimmed.indexOf(":") === lastColon) {
    return trimmed.slice(0, lastColon);
  }
  return trimmed;
}

function isLoopbackHost(raw: string): boolean {
  return LOOPBACK_HOSTS.has(normalizeHostName(raw));
}

function assertLoopbackHeaderList(headerValue: string | null, headerName: string): void {
  if (!headerValue) {
    return;
  }
  const values = headerValue
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  for (const value of values) {
    if (!isLoopbackHost(value)) {
      throw new ForbiddenError(`Demo login rejected non-loopback ${headerName}.`);
    }
  }
}

/**
 * Defense-in-depth guard for the local/dev-only demo login endpoint.
 * Rejects outside NODE_ENV=development, rejects non-loopback request URLs,
 * rejects proxied non-loopback forwarding headers, and requires a matching
 * loopback Origin header.
 */
export function assertLocalDevRequest(request: Request): void {
  if (process.env.NODE_ENV !== "development") {
    throw new NotFoundError("Not found.");
  }

  let requestUrl: URL;
  try {
    requestUrl = new URL(request.url);
  } catch {
    throw new ForbiddenError("Demo login requires a valid loopback request URL.");
  }

  if (!isLoopbackHost(requestUrl.hostname)) {
    throw new ForbiddenError("Demo login is restricted to loopback hosts.");
  }

  assertLoopbackHeaderList(request.headers.get("x-forwarded-host"), "x-forwarded-host");
  assertLoopbackHeaderList(request.headers.get("x-forwarded-for"), "x-forwarded-for");

  const originHeader = request.headers.get("origin");
  if (!originHeader || originHeader.trim().length === 0) {
    throw new ForbiddenError("Demo login requires a matching loopback Origin header.");
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    throw new ForbiddenError("Demo login rejected malformed Origin header.");
  }

  if (!isLoopbackHost(originUrl.hostname) || originUrl.origin !== requestUrl.origin) {
    throw new ForbiddenError("Demo login requires a matching loopback Origin header.");
  }
}
