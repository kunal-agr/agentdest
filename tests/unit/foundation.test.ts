import { describe, expect, it } from "vitest";
import { z } from "zod";
import { assertNotDevDatabase } from "@/db/url";
import { parseEnv } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { assertSameOrigin, handleRoute, mapErrorToResponse } from "@/lib/http";

describe("Foundation unit tests (NFR-MAINT-001)", () => {
  it("parses valid minimal environment variables", () => {
    const env = parseEnv({
      DATABASE_URL: "postgres://user:pass@localhost:5432/todoagent_dev",
    });

    expect(env.AI_PROVIDER).toBe("google");
    expect(env.APP_TIMEZONE).toBe("Asia/Kolkata");
    expect(env.MAX_AGENT_STEPS).toBe(8);
    expect(env.LOG_LEVEL).toBe("info");
  });

  it("rejects pointing tests at todoagent_dev", () => {
    expect(() =>
      assertNotDevDatabase("postgres://user:pass@localhost:5432/todoagent_dev", "integration tests"),
    ).toThrow(/todoagent_dev/);
  });

  it("maps AppError and ZodError into the standard error envelope", async () => {
    const notFound = mapErrorToResponse(new NotFoundError("Task missing"), "req-1");
    expect(notFound.status).toBe(404);
    await expect(notFound.json()).resolves.toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Task missing",
      },
    });

    const schema = z.object({ title: z.string().min(1) });
    const parsed = schema.safeParse({ title: "" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const badRequest = mapErrorToResponse(parsed.error, "req-2");
      expect(badRequest.status).toBe(400);
      const body = await badRequest.json();
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details.title).toBeDefined();
    }
  });
});

describe("Same-origin check (Phase 8 CSRF defense-in-depth)", () => {
  it("allows GET requests and mutating requests with no Origin header", () => {
    expect(() =>
      assertSameOrigin(
        new Request("https://app.example.com/api/tasks", {
          method: "GET",
          headers: { origin: "https://evil.example.com", host: "app.example.com" },
        }),
      ),
    ).not.toThrow();

    expect(() =>
      assertSameOrigin(
        new Request("https://app.example.com/api/chat", {
          method: "POST",
          headers: { host: "app.example.com" },
        }),
      ),
    ).not.toThrow();
  });

  it("exempts /api/auth/* routes", () => {
    expect(() =>
      assertSameOrigin(
        new Request("https://app.example.com/api/auth/callback/google", {
          method: "POST",
          headers: { origin: "https://accounts.google.com", host: "app.example.com" },
        }),
      ),
    ).not.toThrow();
  });

  it("allows matching Host (dev localhost), x-forwarded-host, and AUTH_URL", () => {
    expect(() =>
      assertSameOrigin(
        new Request("http://localhost:3000/api/confirmations/123/confirm", {
          method: "POST",
          headers: { origin: "http://localhost:3000", host: "localhost:3000" },
        }),
      ),
    ).not.toThrow();

    expect(() =>
      assertSameOrigin(
        new Request("https://internal.local/api/chat", {
          method: "POST",
          headers: {
            origin: "https://todo-agent.vercel.app",
            "x-forwarded-host": "todo-agent.vercel.app, proxy.internal",
            host: "internal.local",
          },
        }),
      ),
    ).not.toThrow();

    expect(() =>
      assertSameOrigin(
        new Request("https://internal.local/api/tasks/123", {
          method: "PATCH",
          headers: { origin: "https://todo.custom.dev", host: "internal.local" },
        }),
        "https://todo.custom.dev",
      ),
    ).not.toThrow();
  });

  it("rejects mismatched or malformed Origin with 403 FORBIDDEN in handleRoute", async () => {
    const route = handleRoute(async () => new Response("ok", { status: 200 }));

    const crossOrigin = await route(
      new Request("https://app.example.com/api/confirmations/123/confirm", {
        method: "POST",
        headers: { origin: "https://evil.example.com", host: "app.example.com" },
      }),
    );
    expect(crossOrigin.status).toBe(403);
    await expect(crossOrigin.json()).resolves.toEqual({
      error: {
        code: "FORBIDDEN",
        message: "Cross-origin request rejected.",
      },
    });

    const malformedOrigin = await route(
      new Request("https://app.example.com/api/chat", {
        method: "POST",
        headers: { origin: "not-a-valid-url", host: "app.example.com" },
      }),
    );
    expect(malformedOrigin.status).toBe(403);
  });
});
