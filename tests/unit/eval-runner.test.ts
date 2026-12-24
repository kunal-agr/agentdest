import { describe, expect, it, vi } from "vitest";
import { resolveTestDatabaseUrl } from "@/db/url";
import {
  DEFAULT_THROTTLE_MS,
  configureEvalDatabaseEnv,
  parseCliArgs,
  runWithBackoff,
} from "../evals/runner";

describe("eval runner database guard", () => {
  it("refuses to start when only DATABASE_URL (todoagent_dev) is set", () => {
    const env: NodeJS.ProcessEnv = {
      DATABASE_URL: "postgres://user:pass@localhost:5432/todoagent_dev",
      NODE_ENV: "development",
    };

    expect(() => configureEvalDatabaseEnv(env)).toThrow(/DATABASE_URL_TEST is required/);
    expect(() => resolveTestDatabaseUrl(env, "evals")).toThrow(/never falls back to DATABASE_URL/);
  });

  it("refuses to start when DATABASE_URL_TEST points to todoagent_dev", () => {
    const env: NodeJS.ProcessEnv = {
      DATABASE_URL: "postgres://user:pass@localhost:5432/todoagent_dev",
      DATABASE_URL_TEST: "postgres://user:pass@localhost:5432/todoagent_dev",
      NODE_ENV: "development",
    };

    expect(() => configureEvalDatabaseEnv(env)).toThrow(/Refusing to run evals against todoagent_dev/);
  });

  it("uses DATABASE_URL_TEST even outside Vitest / test mode", () => {
    const testUrl = "postgres://user:pass@localhost:5432/todoagent_test";
    const env: NodeJS.ProcessEnv = {
      DATABASE_URL: "postgres://user:pass@localhost:5432/todoagent_dev",
      DATABASE_URL_TEST: testUrl,
      NODE_ENV: "development",
    };

    const resolved = configureEvalDatabaseEnv(env);

    expect(resolved).toBe(testUrl);
    expect(env.DATABASE_URL).toBe(testUrl);
  });
});

describe("eval runner retry reset and delay config", () => {
  it("resets state before every retry attempt after a 429 and reports retry count", async () => {
    const tasks: string[] = [];
    const seenCountsBeforeRun: number[] = [];
    const sleepFn = vi.fn(async () => {});
    const onRetry = vi.fn();

    const resetAndSeed = () => {
      tasks.length = 0;
      tasks.push("seeded-task");
    };

    const { value, retries } = await runWithBackoff(
      async (attempt) => {
        resetAndSeed();
        seenCountsBeforeRun.push(tasks.length);
        // Simulate a task created during step 1 before step 2 hits HTTP 429.
        tasks.push(`created-in-attempt-${attempt}`);
        if (attempt === 0) {
          throw Object.assign(new Error("429 Too Many Requests"), { statusCode: 429 });
        }
        return [...tasks];
      },
      { maxRetries: 2, baseDelayMs: 100, sleepFn, onRetry },
    );

    expect(retries).toBe(1);
    expect(seenCountsBeforeRun).toEqual([1, 1]);
    expect(value).toEqual(["seeded-task", "created-in-attempt-1"]);
    expect(sleepFn).toHaveBeenCalledTimes(1);
    expect(sleepFn).toHaveBeenCalledWith(100);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("parses --delay flag and EVAL_DELAY_MS env var with default fallback", () => {
    expect(parseCliArgs([], {}).delayMs).toBe(DEFAULT_THROTTLE_MS);
    expect(parseCliArgs([], { EVAL_DELAY_MS: "4500" }).delayMs).toBe(4500);
    expect(parseCliArgs(["--delay", "0"], { EVAL_DELAY_MS: "4500" }).delayMs).toBe(0);
    expect(parseCliArgs(["--delay", "6000", "--limit", "5"], {}).delayMs).toBe(6000);
    expect(parseCliArgs(["--delay", "invalid"], {}).delayMs).toBe(DEFAULT_THROTTLE_MS);
  });
});
