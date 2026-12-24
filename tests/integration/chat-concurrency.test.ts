import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { ABORTED_ASSISTANT_NOTE } from "@/agent/run-agent";
import { closeDbPool, getDb } from "@/db/client";
import { conversations, messages, users } from "@/db/schema";
import { ConflictError } from "@/lib/errors";
import { conversationRepository } from "@/repositories/conversation.repository";
import { conversationService } from "@/services/conversation.service";
import { eq } from "drizzle-orm";

const mockGetCurrentUserId = vi.fn<() => Promise<string>>();
const mockCheckAndConsume = vi.fn(async () => ({
  minuteRemaining: 10,
  dailyRemaining: 10,
}));
const mockGetLanguageModel = vi.fn();

vi.mock("@/lib/current-user", () => ({
  getCurrentUserId: () => mockGetCurrentUserId(),
}));

vi.mock("@/lib/rate-limit", () => ({
  getDefaultRateLimiter: () => ({
    checkAndConsume: () => mockCheckAndConsume(),
  }),
}));

vi.mock("@/agent/model", () => ({
  getLanguageModel: () => mockGetLanguageModel(),
}));

import { POST } from "@/app/api/chat/route";

const USER_ID = "qa01-concurrency-user";

const emptyUsage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

describe("POST /api/chat concurrency & abort recovery (QA-01)", () => {
  beforeEach(async () => {
    const db = getDb();
    await db.delete(conversations).where(eq(conversations.userId, USER_ID));
    await db.delete(users).where(eq(users.id, USER_ID));
    await db.insert(users).values({
      id: USER_ID,
      email: "qa01-concurrency@example.com",
      name: "QA01 User",
    });
    mockGetCurrentUserId.mockResolvedValue(USER_ID);
    mockCheckAndConsume.mockResolvedValue({ minuteRemaining: 10, dailyRemaining: 10 });
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(conversations).where(eq(conversations.userId, USER_ID));
    await db.delete(users).where(eq(users.id, USER_ID));
    await closeDbPool();
  });

  it("serializes concurrent requests for the same conversation and rejects the second with 409 CONFLICT without consecutive user messages", async () => {
    const conv = await conversationService.create(USER_ID, { title: "Concurrent test" });

    // Hold the winning request's stream open until both POST calls have settled so
    // the winner cannot persist its assistant message before the loser checks the lock.
    let releaseStream!: () => void;
    const streamGate = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
    let modelCalls = 0;

    mockGetLanguageModel.mockReturnValue(
      new MockLanguageModelV4({
        doStream: async () => {
          modelCalls += 1;
          return {
            stream: new ReadableStream({
              async start(controller) {
                controller.enqueue({ type: "text-start", id: "t1" });
                controller.enqueue({ type: "text-delta", id: "t1", delta: "First reply." });
                await streamGate;
                controller.enqueue({ type: "text-end", id: "t1" });
                controller.enqueue({
                  type: "finish",
                  finishReason: { unified: "stop", raw: "stop" },
                  usage: emptyUsage,
                });
                controller.close();
              },
            }),
          };
        },
      }),
    );

    const makeRequest = (text: string) =>
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId: conv.id,
          message: { role: "user", parts: [{ type: "text", text }] },
        }),
      });

    let okRes!: Response;
    try {
      const [res1, res2] = await Promise.all([
        POST(makeRequest("hello 1")),
        POST(makeRequest("hello 2")),
      ]);
      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);

      okRes = res1.status === 200 ? res1 : res2;
      const conflictRes = res1.status === 409 ? res1 : res2;
      const conflictBody = (await conflictRes.json()) as { error?: { code?: string } };
      expect(conflictBody.error?.code).toBe("CONFLICT");

      // Loser must never invoke the model or insert a second user message while winner is in flight.
      expect(modelCalls).toBe(1);
      const inFlightRows = await conversationRepository.findMessages(USER_ID, conv.id);
      expect(inFlightRows.map((m) => m.role)).toEqual(["user"]);
    } finally {
      releaseStream();
    }

    // Drain the winning SSE stream so onFinish persists the assistant message.
    await okRes.text();

    const dbRows = await conversationRepository.findMessages(USER_ID, conv.id);
    expect(dbRows.map((m) => m.role)).toEqual(["user", "assistant"]);

    // Subsequent retry after completion succeeds cleanly.
    const retryRes = await POST(makeRequest("follow up"));
    expect(retryRes.status).toBe(200);
    await retryRes.text();

    const afterRetry = await conversationRepository.findMessages(USER_ID, conv.id);
    expect(afterRetry.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
  });

  it("allows retry immediately after a client abort mid-stream leaves an assistant note at the tail", async () => {
    const conv = await conversationService.create(USER_ID, { title: "Abort recovery test" });
    const abortController = new AbortController();

    mockGetLanguageModel.mockReturnValue(
      new MockLanguageModelV4({
        doStream: async () => ({
          stream: simulateReadableStream({
            chunks: [
              { type: "text-start", id: "t1" },
              { type: "text-delta", id: "t1", delta: "Partial " },
              { type: "text-delta", id: "t1", delta: "output" },
              { type: "text-end", id: "t1" },
              {
                type: "finish",
                finishReason: { unified: "stop", raw: "stop" },
                usage: emptyUsage,
              },
            ],
            chunkDelayInMs: 40,
          }),
        }),
      }),
    );

    const abortedReq = new Request("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: abortController.signal,
      body: JSON.stringify({
        conversationId: conv.id,
        message: { role: "user", parts: [{ type: "text", text: "start long reply" }] },
      }),
    });

    const firstRes = await POST(abortedReq);
    expect(firstRes.status).toBe(200);

    // Abort mid-stream after starting to read.
    const reader = firstRes.body!.getReader();
    await reader.read();
    abortController.abort();
    try {
      await reader.cancel();
    } catch {
      // Aborted stream may reject on cancel.
    }

    // Give onFinish a brief moment to flush the aborted assistant note.
    await new Promise((resolve) => setTimeout(resolve, 100));

    const dbRows = await conversationRepository.findMessages(USER_ID, conv.id);
    expect(dbRows[dbRows.length - 1]?.role).toBe("assistant");
    const lastText = JSON.stringify(dbRows[dbRows.length - 1]?.parts ?? []);
    expect(lastText).toContain(ABORTED_ASSISTANT_NOTE);

    // Retry works immediately without hitting 409 CONFLICT.
    const retryRes = await POST(
      new Request("http://localhost:3000/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversationId: conv.id,
          message: { role: "user", parts: [{ type: "text", text: "try again" }] },
        }),
      }),
    );
    expect(retryRes.status).toBe(200);
    await retryRes.text();
  });

  it("allows appendUserMessageIfIdle once a stale user tail exceeds staleAfterMs (crashed request self-heal)", async () => {
    const conv = await conversationService.create(USER_ID, { title: "Stale lock test" });
    const oldTime = new Date(Date.now() - 120_000);
    await getDb().insert(messages).values({
      conversationId: conv.id,
      role: "user",
      parts: [{ type: "text", text: "crashed turn" }],
      createdAt: oldTime,
    });

    // Fresh tail within window should reject with ConflictError.
    await expect(
      conversationService.appendUserMessageIfIdle(
        USER_ID,
        conv.id,
        [{ type: "text", text: "too soon" }],
        { staleAfterMs: 65_000, now: new Date(oldTime.getTime() + 10_000) },
      ),
    ).rejects.toThrow(ConflictError);

    // Once past staleAfterMs, retry succeeds automatically.
    const recovered = await conversationService.appendUserMessageIfIdle(
      USER_ID,
      conv.id,
      [{ type: "text", text: "self-healed retry" }],
      { staleAfterMs: 65_000, now: new Date() },
    );
    expect(recovered.role).toBe("user");
  });
});
