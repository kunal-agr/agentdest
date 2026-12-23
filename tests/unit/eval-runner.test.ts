import { describe, expect, it } from "vitest";
import { resolveTestDatabaseUrl } from "@/db/url";
import { configureEvalDatabaseEnv } from "../evals/runner";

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
