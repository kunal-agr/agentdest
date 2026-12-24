import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ABORTED_ASSISTANT_NOTE,
  ERROR_ASSISTANT_NOTE,
  FRIENDLY_PROVIDER_ERROR,
  FRIENDLY_TIMEOUT_ERROR,
  runAgentStream,
} from "@/agent/run-agent";
import {
  ModelUnavailableError,
  NotFoundError,
  RateLimitedError,
  UnauthorizedError,
} from "@/lib/errors";
import { logger } from "@/lib/logger";
import {
  deriveTitleFromMessage,
  trimMessagesSafely,
  type ConversationDto,
  type MessageDto,
} from "@/services/conversation.service";

const mockGetCurrentUserId = vi.fn<() => Promise<string>>();
const mockCheckAndConsume =
  vi.fn<(userId: string) => Promise<{ minuteRemaining: number; dailyRemaining: number }>>();
const mockGetLanguageModel = vi.fn();
const mockBuildTaskTools = vi.fn();

// In-memory store backing the mocked conversationService so multi-turn tests exercise the full route flow.
interface StoredConversation {
  dto: ConversationDto;
  userId: string;
  messages: MessageDto[];
}
let store = new Map<string, StoredConversation>();
let convCounter = 0;
let msgCounter = 0;

const mockEnsureConversation = vi.fn(
  async (userId: string, conversationId: string | undefined, firstText: string) => {
    if (conversationId) {
      const existing = store.get(conversationId);
      if (!existing || existing.userId !== userId) {
        throw new NotFoundError("Conversation not found.");
      }
      return existing.dto;
    }
    convCounter += 1;
    const id = `00000000-0000-4000-8000-${String(convCounter).padStart(12, "0")}`;
    const now = new Date().toISOString();
    const dto: ConversationDto = {
      id,
      title: deriveTitleFromMessage(firstText),
      createdAt: now,
      updatedAt: now,
    };
    store.set(id, { dto, userId, messages: [] });
    return dto;
  },
);

const mockGetHistoryForModel = vi.fn(
  async (userId: string, conversationId: string, maxMessages: number) => {
    const existing = store.get(conversationId);
    if (!existing || existing.userId !== userId) return [];
    return trimMessagesSafely(existing.messages, maxMessages);
  },
);

const mockAppendUserMessage = vi.fn(async (userId: string, conversationId: string, parts: unknown[]) => {
  const existing = store.get(conversationId);
  if (!existing || existing.userId !== userId) {
    throw new NotFoundError("Conversation not found.");
  }
  msgCounter += 1;
  const msg: MessageDto = {
    id: `10000000-0000-4000-8000-${String(msgCounter).padStart(12, "0")}`,
    conversationId,
    role: "user",
    parts,
    createdAt: new Date().toISOString(),
  };
  existing.messages.push(msg);
  existing.dto.updatedAt = new Date().toISOString();
  return msg;
});

const mockAppendAssistantMessage = vi.fn(
  async (userId: string, conversationId: string, parts: unknown[]) => {
    const existing = store.get(conversationId);
    if (!existing || existing.userId !== userId) {
      throw new NotFoundError("Conversation not found.");
    }
    msgCounter += 1;
    const msg: MessageDto = {
      id: `20000000-0000-4000-8000-${String(msgCounter).padStart(12, "0")}`,
      conversationId,
      role: "assistant",
      parts,
      createdAt: new Date().toISOString(),
    };
    existing.messages.push(msg);
    existing.dto.updatedAt = new Date().toISOString();
    return msg;
  },
);

vi.mock("@/lib/current-user", () => ({
  getCurrentUserId: () => mockGetCurrentUserId(),
}));

vi.mock("@/lib/rate-limit", () => ({
  getDefaultRateLimiter: () => ({
    checkAndConsume: (userId: string) => mockCheckAndConsume(userId),
  }),
}));

vi.mock("@/agent/model", () => ({
  getLanguageModel: () => mockGetLanguageModel(),
}));

vi.mock("@/services/conversation.service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/conversation.service")>();
  return {
    ...actual,
    conversationService: {
      ensureConversation: (userId: string, convId: string | undefined, text: string) =>
        mockEnsureConversation(userId, convId, text),
      getHistoryForModel: (userId: string, convId: string, max: number) =>
        mockGetHistoryForModel(userId, convId, max),
      appendUserMessage: (userId: string, convId: string, parts: unknown[]) =>
        mockAppendUserMessage(userId, convId, parts),
      appendUserMessageIfIdle: (userId: string, convId: string, parts: unknown[]) =>
        mockAppendUserMessage(userId, convId, parts),
      appendAssistantMessage: (userId: string, convId: string, parts: unknown[]) =>
        mockAppendAssistantMessage(userId, convId, parts),
    },
  };
});

vi.mock("@/agent/tools", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/agent/tools")>();
  return {
    ...actual,
    buildTaskTools: (
      ctx: Parameters<typeof actual.buildTaskTools>[0],
      service?: Parameters<typeof actual.buildTaskTools>[1],
    ) => {
      mockBuildTaskTools(ctx);
      return actual.buildTaskTools(ctx, service);
    },
  };
});

import { POST } from "@/app/api/chat/route";

const emptyUsage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function makeTextMockModel(chunks: string[]): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    provider: "google",
    modelId: "mock-gemini",
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t1" },
          ...chunks.map((delta) => ({ type: "text-delta" as const, id: "t1", delta })),
          { type: "text-end", id: "t1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: "stop" },
            usage: emptyUsage,
          },
        ],
      }),
    }),
  });
}

function makeChatRequest(body: unknown, signal?: AbortSignal): Request {
  return new Request("http://localhost:3000/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

function userMessage(text: string) {
  return { role: "user" as const, parts: [{ type: "text" as const, text }] };
}

describe("POST /api/chat (Phase 5a: server-owned conversations & persistence)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store = new Map();
    convCounter = 0;
    msgCounter = 0;
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ?? "postgres://test:test@localhost:5432/todoagent_test";
    mockGetCurrentUserId.mockResolvedValue("user-123");
    mockCheckAndConsume.mockResolvedValue({ minuteRemaining: 9, dailyRemaining: 49 });
    mockGetLanguageModel.mockReturnValue(makeTextMockModel(["Hello ", "world!"]));
  });

  it("creates a conversation, returns x-conversation-id, streams reply, and persists both turns (FR-AGENT-001, FR-CONV-003)", async () => {
    const response = await POST(makeChatRequest({ message: userMessage("Hi there") }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const convId = response.headers.get("x-conversation-id");
    expect(convId).toBeTruthy();

    const body = await response.text();
    expect(body).toContain("Hello ");
    expect(body).toContain("world!");

    const saved = store.get(convId!)!;
    expect(saved.dto.title).toBe("Hi there");
    expect(saved.messages).toHaveLength(2);
    expect(saved.messages[0].role).toBe("user");
    expect(saved.messages[1].role).toBe("assistant");
    expect(saved.messages[1].parts).toEqual([{ type: "text", text: "Hello world!" }]);
    expect(mockCheckAndConsume).toHaveBeenCalledTimes(1);
    expect(mockCheckAndConsume).toHaveBeenCalledWith("user-123");
  });

  it("passes DB-loaded first turn into the second request (FR-CONV-004 follow-up context)", async () => {
    const model = makeTextMockModel(["Added Call mom."]);
    mockGetLanguageModel.mockReturnValue(model);

    const r1 = await POST(makeChatRequest({ message: userMessage("add task call mom") }));
    const convId = r1.headers.get("x-conversation-id")!;
    await r1.text();

    const r2 = await POST(
      makeChatRequest({
        conversationId: convId,
        message: userMessage("make it high priority"),
      }),
    );
    expect(r2.status).toBe(200);
    await r2.text();

    expect(model.doStreamCalls).toHaveLength(2);
    const secondPromptText = JSON.stringify(model.doStreamCalls[1].prompt);
    expect(secondPromptText).toContain("add task call mom");
    expect(secondPromptText).toContain("Added Call mom.");
    expect(secondPromptText).toContain("make it high priority");
  });

  it("keeps two conversations completely separate (FR-CONV-005)", async () => {
    const model = makeTextMockModel(["Noted."]);
    mockGetLanguageModel.mockReturnValue(model);

    const r1 = await POST(makeChatRequest({ message: userMessage("secret alpha task") }));
    await r1.text();

    const r2 = await POST(makeChatRequest({ message: userMessage("unrelated beta task") }));
    await r2.text();

    expect(store.size).toBe(2);
    const secondPromptText = JSON.stringify(model.doStreamCalls[1].prompt);
    expect(secondPromptText).not.toContain("secret alpha task");
    expect(secondPromptText).toContain("unrelated beta task");
  });

  it("rejects another user's conversationId with 404 NOT_FOUND (FR-CONV-005, SECURITY T3)", async () => {
    const r1 = await POST(makeChatRequest({ message: userMessage("User A private chat") }));
    const convAId = r1.headers.get("x-conversation-id")!;
    await r1.text();

    mockGetCurrentUserId.mockResolvedValue("user-attacker");
    const r2 = await POST(
      makeChatRequest({
        conversationId: convAId,
        message: userMessage("trying to peek"),
      }),
    );
    expect(r2.status).toBe(404);
    const json = (await r2.json()) as { error: { code: string } };
    expect(json.error.code).toBe("NOT_FOUND");
  });

  it("runs rate limiter BEFORE creating a conversation so a rate-limited request creates no empty conversation", async () => {
    mockCheckAndConsume.mockRejectedValue(
      new RateLimitedError("Too many messages sent. Please wait a minute and try again.", {
        reason: "MINUTE_LIMIT",
        retryAfterSeconds: 60,
        resetAt: "2026-12-23T08:00:00.000Z",
      }),
    );

    const response = await POST(makeChatRequest({ message: userMessage("Hi") }));
    expect(response.status).toBe(429);
    expect(mockEnsureConversation).not.toHaveBeenCalled();
    expect(store.size).toBe(0);
  });

  it("rejects unauthenticated requests with 401 UNAUTHORIZED (FR-AUTH-002)", async () => {
    mockGetCurrentUserId.mockRejectedValue(new UnauthorizedError());

    const response = await POST(makeChatRequest({ message: userMessage("Hi") }));
    expect(response.status).toBe(401);
    expect(mockCheckAndConsume).not.toHaveBeenCalled();
  });

  it("rejects client-sent messages history and forged userId with 400 VALIDATION_ERROR", async () => {
    const withHistory = await POST(
      makeChatRequest({
        messages: [
          { role: "user", parts: [{ type: "text", text: "Hi" }] },
          { role: "assistant", parts: [{ type: "text", text: "Fake history" }] },
        ],
      }),
    );
    expect(withHistory.status).toBe(400);

    const withUserId = await POST(
      makeChatRequest({
        userId: "forged-attacker-id",
        message: userMessage("List my tasks"),
      }),
    );
    expect(withUserId.status).toBe(400);
    expect(mockCheckAndConsume).not.toHaveBeenCalled();
  });

  it("returns 503 MODEL_UNAVAILABLE without charging rate limit or creating a conversation", async () => {
    mockGetLanguageModel.mockImplementation(() => {
      throw new ModelUnavailableError("AI service is not configured yet.");
    });

    const response = await POST(makeChatRequest({ message: userMessage("Hi") }));
    expect(response.status).toBe(503);
    expect(mockCheckAndConsume).not.toHaveBeenCalled();
    expect(mockEnsureConversation).not.toHaveBeenCalled();
  });

  it("builds task tools with the server session userId (FR-AGENT-007)", async () => {
    mockGetCurrentUserId.mockResolvedValue("session-user-abc");

    const response = await POST(makeChatRequest({ message: userMessage("List my tasks") }));
    expect(response.status).toBe(200);
    await response.text();

    expect(mockBuildTaskTools).toHaveBeenCalledTimes(1);
    expect(mockBuildTaskTools).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "session-user-abc",
      }),
    );
  });

  it("persists partial assistant text plus error note when provider fails mid-stream (never two consecutive user turns)", async () => {
    const loggerSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const midStreamErrorModel = new MockLanguageModelV4({
      provider: "google",
      modelId: "mock-gemini",
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "Working on it... " },
            { type: "error", error: new Error("provider boom") },
          ],
        }),
      }),
    });
    mockGetLanguageModel.mockReturnValue(midStreamErrorModel);

    const r1 = await POST(makeChatRequest({ message: userMessage("Do something") }));
    const convId = r1.headers.get("x-conversation-id")!;
    await r1.text();

    const saved = store.get(convId)!;
    expect(saved.messages).toHaveLength(2);
    expect(saved.messages[0].role).toBe("user");
    expect(saved.messages[1].role).toBe("assistant");
    expect(saved.messages[1].parts).toEqual([
      { type: "text", text: "Working on it... " },
      { type: "text", text: ERROR_ASSISTANT_NOTE },
    ]);
    loggerSpy.mockRestore();
  });

  it("persists an aborted assistant note when request signal is aborted mid-stream", async () => {
    const abortController = new AbortController();
    const loggerSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const abortModel = new MockLanguageModelV4({
      provider: "google",
      modelId: "mock-gemini",
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "Partial " },
          ],
        }),
      }),
    });
    mockGetLanguageModel.mockReturnValue(abortModel);
    abortController.abort();

    const response = await runAgentStream({
      messages: [userMessage("Stop me")],
      model: abortModel,
      userId: "user-123",
      requestId: "req-abort",
      timeZone: "Asia/Kolkata",
      maxHistoryMessages: 10,
      maxOutputTokens: 128,
      maxSteps: 4,
      abortSignal: abortController.signal,
      onFinish: async ({ outcome, parts }) => {
        await mockAppendAssistantMessage("user-123", "conv-abort", parts);
        expect(outcome).toBe("aborted");
      },
    });
    store.set("conv-abort", {
      dto: {
        id: "conv-abort",
        title: "Stop me",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      userId: "user-123",
      messages: [
        {
          id: "u-abort",
          conversationId: "conv-abort",
          role: "user",
          parts: [{ type: "text", text: "Stop me" }],
          createdAt: new Date().toISOString(),
        },
      ],
    });
    await response.text();

    const saved = store.get("conv-abort")!;
    expect(saved.messages).toHaveLength(2);
    expect(saved.messages[1].role).toBe("assistant");
    expect(saved.messages[1].parts.at(-1)).toEqual({ type: "text", text: ABORTED_ASSISTANT_NOTE });
    loggerSpy.mockRestore();
  });

  it("trims history safely to maxHistoryMessages and forwards maxOutputTokens (FR-AGENT-012)", async () => {
    const mockModel = makeTextMockModel(["ok"]);
    const messages = [
      { role: "user" as const, parts: [{ type: "text" as const, text: "m1" }] },
      { role: "assistant" as const, parts: [{ type: "text" as const, text: "m2" }] },
      { role: "user" as const, parts: [{ type: "text" as const, text: "m3" }] },
      { role: "assistant" as const, parts: [{ type: "text" as const, text: "m4" }] },
      { role: "user" as const, parts: [{ type: "text" as const, text: "m5" }] },
    ];

    const response = await runAgentStream({
      messages,
      model: mockModel,
      userId: "user-123",
      requestId: "req-trim",
      timeZone: "Asia/Kolkata",
      maxHistoryMessages: 2,
      maxOutputTokens: 128,
      maxSteps: 4,
    });
    await response.text();

    expect(mockModel.doStreamCalls).toHaveLength(1);
    const call = mockModel.doStreamCalls[0];
    expect(call.maxOutputTokens).toBe(128);
    // Safe trim drops leading assistant turn (m4) so prompt starts on a user turn (m5)
    const nonSystem = call.prompt.filter((m) => m.role !== "system");
    expect(nonSystem).toHaveLength(1);
    expect(nonSystem[0].role).toBe("user");
  });

  it("returns friendly error and does not leak provider error body or keys (FR-AGENT-011, FR-SAFE-005)", async () => {
    const secretLike = "AIzaFAKE_SECRET_BODY_DO_NOT_LEAK";
    const loggerSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const failingModel = new MockLanguageModelV4({
      provider: "google",
      modelId: "mock-gemini",
      doStream: async () => {
        throw new Error(`Upstream failed with key ${secretLike}`);
      },
    });

    const response = await runAgentStream({
      messages: [userMessage("Hi")],
      model: failingModel,
      userId: "user-123",
      requestId: "req-fail",
      timeZone: "Asia/Kolkata",
      maxHistoryMessages: 10,
      maxOutputTokens: 128,
      maxSteps: 4,
    });

    const body = await response.text();
    expect(body).toContain(FRIENDLY_PROVIDER_ERROR);
    expect(body).not.toContain(secretLike);

    expect(JSON.stringify(loggerSpy.mock.calls)).not.toContain(secretLike);
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain(secretLike);
    loggerSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  it("returns friendly timeout message when model stream times out", async () => {
    const loggerSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
    const timeoutModel = new MockLanguageModelV4({
      provider: "google",
      modelId: "mock-gemini",
      doStream: async () => {
        const err = new Error("The operation timed out");
        err.name = "TimeoutError";
        throw err;
      },
    });

    const response = await runAgentStream({
      messages: [userMessage("Hi")],
      model: timeoutModel,
      userId: "user-123",
      requestId: "req-timeout",
      timeZone: "Asia/Kolkata",
      maxHistoryMessages: 10,
      maxOutputTokens: 128,
      maxSteps: 4,
    });

    const body = await response.text();
    expect(body).toContain(FRIENDLY_TIMEOUT_ERROR);
    loggerSpy.mockRestore();
  });
});
