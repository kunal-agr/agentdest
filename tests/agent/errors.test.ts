import { describe, expect, it } from "vitest";
import {
  buildMutatingToolsErrorNote,
  classifyProviderError,
  extractSafeStatusCode,
  FRIENDLY_OVERLOADED_ERROR,
  FRIENDLY_PROVIDER_ERROR,
  FRIENDLY_RATE_LIMIT_ERROR,
  FRIENDLY_TIMEOUT_ERROR,
  isMutatingToolName,
} from "@/agent/errors";
import { ModelUnavailableError } from "@/lib/errors";

describe("Batch D (QA-16) provider error classification", () => {
  it("classifies HTTP 429 and nested RetryError 429 as PROVIDER_RATE_LIMITED", () => {
    const direct = Object.assign(new Error("Too many requests sk-secret-123"), {
      statusCode: 429,
    });
    const classified = classifyProviderError(direct);
    expect(classified.code).toBe("PROVIDER_RATE_LIMITED");
    expect(classified.statusCode).toBe(429);
    expect(classified.retryable).toBe(true);
    expect(classified.message).toBe(FRIENDLY_RATE_LIMIT_ERROR);
    expect(classified.message).not.toContain("sk-secret-123");

    const retryWrapped = {
      name: "AI_RetryError",
      message: "Failed after 2 attempts",
      lastError: { name: "AI_APICallError", statusCode: 429 },
    };
    expect(classifyProviderError(retryWrapped).code).toBe("PROVIDER_RATE_LIMITED");
    expect(extractSafeStatusCode(retryWrapped)).toBe(429);
  });

  it("classifies Google RESOURCE_EXHAUSTED marker without exposing raw body", () => {
    const err = {
      name: "AI_APICallError",
      message: "quota exceeded for project-secret",
      data: { error: { status: "RESOURCE_EXHAUSTED", message: "raw internal text" } },
    };
    const classified = classifyProviderError(err);
    expect(classified.code).toBe("PROVIDER_RATE_LIMITED");
    expect(classified.message).not.toContain("project-secret");
    expect(classified.message).not.toContain("raw internal text");
  });

  it("classifies 5xx and nested RetryError errors[] as PROVIDER_OVERLOADED", () => {
    for (const status of [500, 502, 503, 504]) {
      const err = Object.assign(new Error("High demand"), { status });
      const classified = classifyProviderError(err);
      expect(classified.code).toBe("PROVIDER_OVERLOADED");
      expect(classified.statusCode).toBe(status);
      expect(classified.message).toBe(FRIENDLY_OVERLOADED_ERROR);
    }

    const nestedErrors = {
      name: "AI_RetryError",
      errors: [
        { name: "AI_APICallError", statusCode: 500 },
        { name: "AI_APICallError", statusCode: 503 },
      ],
    };
    expect(classifyProviderError(nestedErrors).code).toBe("PROVIDER_OVERLOADED");
    expect(extractSafeStatusCode(nestedErrors)).toBe(503);
  });

  it("classifies explicit timedOut flag and TimeoutError as PROVIDER_TIMEOUT", () => {
    const fromFlag = classifyProviderError(new Error("aborted"), { timedOut: true });
    expect(fromFlag.code).toBe("PROVIDER_TIMEOUT");
    expect(fromFlag.message).toBe(FRIENDLY_TIMEOUT_ERROR);

    const timeoutErr = new DOMException("The operation timed out.", "TimeoutError");
    const fromName = classifyProviderError(timeoutErr);
    expect(fromName.code).toBe("PROVIDER_TIMEOUT");
    expect(fromName.message).toBe(FRIENDLY_TIMEOUT_ERROR);
  });

  it("classifies unknown errors as PROVIDER_UNKNOWN without leaking stack traces or bodies", () => {
    const err = new Error("Internal database password=hunter2 stack...");
    const classified = classifyProviderError(err);
    expect(classified.code).toBe("PROVIDER_UNKNOWN");
    expect(classified.message).toBe(FRIENDLY_PROVIDER_ERROR);
    expect(classified.message).not.toContain("hunter2");
    expect(classified.message).not.toContain("stack");
  });

  it("preserves ModelUnavailableError config messages as non-retryable", () => {
    const err = new ModelUnavailableError("AI model is not configured yet.");
    const classified = classifyProviderError(err);
    expect(classified.code).toBe("PROVIDER_UNKNOWN");
    expect(classified.retryable).toBe(false);
    expect(classified.message).toBe("AI model is not configured yet.");
  });

  it("distinguishes mutating vs read-only tool names accurately", () => {
    const mutating = [
      "createTask",
      "updateTask",
      "completeTask",
      "deleteTask",
      "bulkCreateTasks",
      "bulkUpdateTasks",
      "bulkDeleteTasks",
      "cancelPendingAction",
    ];
    for (const name of mutating) {
      expect(isMutatingToolName(name)).toBe(true);
    }

    const readOnly = ["getAllTasks", "getTaskById", "getPendingTasks"];
    for (const name of readOnly) {
      expect(isMutatingToolName(name)).toBe(false);
    }
  });

  it("builds honest case (c) notes for applied mutations and confirmation cards only", () => {
    expect(buildMutatingToolsErrorNote(FRIENDLY_OVERLOADED_ERROR, [])).toBe(
      FRIENDLY_OVERLOADED_ERROR,
    );

    const applied = buildMutatingToolsErrorNote(FRIENDLY_OVERLOADED_ERROR, [
      { toolName: "createTask", confirmationRequired: false },
    ]);
    expect(applied).toContain("createTask");
    expect(applied).toContain("already completed");
    expect(applied).toContain("Classic mode");

    const confirmOnly = buildMutatingToolsErrorNote(FRIENDLY_OVERLOADED_ERROR, [
      { toolName: "deleteTask", confirmationRequired: true },
    ]);
    expect(confirmOnly).toContain("confirmation card");
    expect(confirmOnly).toContain("no task has been deleted");
    expect(confirmOnly).not.toContain("already completed");
  });
});
