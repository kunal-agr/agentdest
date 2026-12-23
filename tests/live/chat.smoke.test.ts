import dotenv from "dotenv";
import { describe, expect, it } from "vitest";
import { getLanguageModel } from "@/agent/model";
import { runAgentStream } from "@/agent/run-agent";
import { getEnv, resetEnvCache } from "@/lib/env";

// Manual live smoke test only: run via `npm run test:live`. Never runs in CI or `npm run test`.
dotenv.config({ path: ".env.local" });
resetEnvCache();

describe("live model smoke test (manual only)", () => {
  it("streams a non-empty reply from the configured real model", async () => {
    const env = getEnv();
    const model = getLanguageModel(env);

    const response = await runAgentStream({
      messages: [
        { role: "user", parts: [{ type: "text", text: "Reply with the single word: pong" }] },
      ],
      model,
      userId: "live-smoke-user",
      requestId: "live-smoke-1",
      timeZone: env.APP_TIMEZONE,
      maxOutputTokens: 64,
      maxHistoryMessages: 5,
    });

    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body.length).toBeGreaterThan(0);
    expect(body.toLowerCase()).toContain("pong");
  }, 30_000);
});
