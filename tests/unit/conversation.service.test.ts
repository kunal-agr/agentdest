import { describe, expect, it, vi } from "vitest";
import type { ConversationRow, MessageRow } from "@/db/schema";
import { NotFoundError } from "@/lib/errors";
import type { ConversationRepository } from "@/repositories/conversation.repository";
import {
  AUTO_TITLE_MAX_LENGTH,
  ConversationService,
  deriveTitleFromMessage,
  sanitizeMessagePartsForModel,
  trimMessagesSafely,
} from "@/services/conversation.service";

const CONV_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_CONV_ID = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2026-12-23T08:00:00.000Z");

function makeConversationRow(overrides: Partial<ConversationRow> = {}): ConversationRow {
  return {
    id: CONV_ID,
    userId: "user-a",
    title: "My chat",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeMessageRow(overrides: Partial<MessageRow> = {}): MessageRow {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    conversationId: CONV_ID,
    role: "user",
    parts: [{ type: "text", text: "Hello" }],
    metadata: null,
    createdAt: NOW,
    ...overrides,
  };
}

function makeMockRepo(): ConversationRepository {
  return {
    create: vi.fn(),
    findMany: vi.fn(),
    findById: vi.fn(),
    findMessages: vi.fn(),
    findRecentMessages: vi.fn(),
    rename: vi.fn(),
    delete: vi.fn(),
    appendMessage: vi.fn(),
    appendUserMessageIfIdle: vi.fn(),
  };
}

describe("deriveTitleFromMessage", () => {
  it("collapses whitespace and keeps short titles intact", () => {
    expect(deriveTitleFromMessage("  add   task\n buy milk  ")).toBe("add task buy milk");
  });

  it("truncates long messages cleanly to AUTO_TITLE_MAX_LENGTH", () => {
    const long = "word ".repeat(40);
    const title = deriveTitleFromMessage(long);
    expect(title.length).toBeLessThanOrEqual(AUTO_TITLE_MAX_LENGTH);
    expect(title.endsWith("…")).toBe(true);
  });

  it("falls back to 'New conversation' for blank text", () => {
    expect(deriveTitleFromMessage("   ")).toBe("New conversation");
  });
});

describe("sanitizeMessagePartsForModel & trimMessagesSafely (FR-CONV-006)", () => {
  it("keeps text and completed tool parts while dropping incomplete tool calls and step-start/reasoning", () => {
    const parts = [
      { type: "step-start" },
      { type: "reasoning", text: "thinking" },
      {
        type: "tool-createTask",
        toolCallId: "tc-done",
        state: "output-available",
        input: { title: "Buy milk" },
        output: { ok: true, data: { id: "t1" } },
      },
      {
        type: "tool-getAllTasks",
        toolCallId: "tc-err",
        state: "output-error",
        input: {},
        errorText: "boom",
      },
      {
        type: "tool-updateTask",
        toolCallId: "tc-incomplete",
        state: "input-available",
        input: { id: "t1" },
      },
      { type: "text", text: "Created your task!" },
    ];

    const clean = sanitizeMessagePartsForModel("assistant", parts);
    expect(clean).toHaveLength(3);
    expect(clean[0]).toMatchObject({ toolCallId: "tc-done", state: "output-available" });
    expect(clean[1]).toMatchObject({ toolCallId: "tc-err", state: "output-error" });
    expect(clean[2]).toEqual({ type: "text", text: "Created your task!" });
  });

  it("never starts the trimmed history window on an assistant turn (no orphaned tool exchange)", () => {
    const history = [
      { role: "user" as const, parts: [{ type: "text", text: "u1" }] },
      {
        role: "assistant" as const,
        parts: [
          {
            type: "tool-createTask",
            toolCallId: "tc-1",
            state: "output-available",
            input: { title: "Call mom" },
            output: { ok: true, data: { id: "t1" } },
          },
          { type: "text", text: "Added Call mom." },
        ],
      },
      { role: "user" as const, parts: [{ type: "text", text: "u2" }] },
      { role: "assistant" as const, parts: [{ type: "text", text: "a2" }] },
    ];

    // maxMessages = 3 would naively start on assistant (tc-1); safe trim drops leading assistant -> [u2, a2]
    const trimmed = trimMessagesSafely(history, 3);
    expect(trimmed).toHaveLength(2);
    expect(trimmed[0].role).toBe("user");
    expect(trimmed[0].parts).toEqual([{ type: "text", text: "u2" }]);
  });

  it("drops assistant messages that only contained incomplete tool calls", () => {
    const history = [
      { role: "user" as const, parts: [{ type: "text", text: "u1" }] },
      {
        role: "assistant" as const,
        parts: [
          {
            type: "tool-createTask",
            toolCallId: "tc-dangling",
            state: "input-available",
            input: { title: "Milk" },
          },
        ],
      },
      { role: "user" as const, parts: [{ type: "text", text: "u2" }] },
    ];

    const trimmed = trimMessagesSafely(history, 10);
    expect(trimmed).toHaveLength(2);
    expect(trimmed.every((m) => m.role === "user")).toBe(true);
  });
});

describe("ConversationService", () => {
  it("omits userId from returned DTOs and defaults list limit to 50", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.findMany).mockResolvedValue([makeConversationRow()]);
    const service = new ConversationService(repo);

    const list = await service.list("user-a");
    expect(repo.findMany).toHaveBeenCalledWith("user-a", { limit: 50, offset: 0 });
    expect(list).toHaveLength(1);
    expect("userId" in list[0]).toBe(false);
  });

  it("creates a conversation with derived title when conversationId is omitted", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.create).mockResolvedValue(makeConversationRow({ title: "add task call mom" }));
    const service = new ConversationService(repo);

    const conv = await service.ensureConversation("user-a", undefined, "  add task call mom  ");
    expect(repo.create).toHaveBeenCalledWith("user-a", { title: "add task call mom" });
    expect(conv.title).toBe("add task call mom");
  });

  it("throws NotFoundError when conversationId is missing or owned by another user", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.findById).mockResolvedValue(null);
    vi.mocked(repo.rename).mockResolvedValue(null);
    vi.mocked(repo.delete).mockResolvedValue(false);
    vi.mocked(repo.appendMessage).mockResolvedValue(null);
    const service = new ConversationService(repo);

    await expect(service.getById("user-b", OTHER_CONV_ID)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.ensureConversation("user-b", OTHER_CONV_ID, "hi"),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.rename("user-b", OTHER_CONV_ID, { title: "Nope" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.delete("user-b", OTHER_CONV_ID)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.appendUserMessage("user-b", OTHER_CONV_ID, [{ type: "text", text: "hi" }]),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("returns messages ordered from repository in getById", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.findById).mockResolvedValue(makeConversationRow());
    vi.mocked(repo.findMessages).mockResolvedValue([makeMessageRow()]);
    const service = new ConversationService(repo);

    const result = await service.getById("user-a", CONV_ID);
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe("user");
  });
});
