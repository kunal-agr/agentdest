import { describe, expect, it } from "vitest";
import { z } from "zod";
import { assertNotDevDatabase } from "@/db/url";
import { parseEnv } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { mapErrorToResponse } from "@/lib/http";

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
