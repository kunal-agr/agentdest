import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { assertNotDevDatabase, closeDbPool, getDb } from "@/db/client";
import { conversations, messages } from "@/db/schema";
import { conversationRepository } from "@/repositories/conversation.repository";

const USER_A = "conv-repo-user-a";
const USER_B = "conv-repo-user-b";

beforeEach(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set to todoagent_test.");
  assertNotDevDatabase(url, "conversation repository integration test cleanup");
  const db = getDb();
  await db.delete(conversations).where(eq(conversations.userId, USER_A));
  await db.delete(conversations).where(eq(conversations.userId, USER_B));
});

afterAll(async () => {
  await closeDbPool();
});

describe("ConversationRepository (integration)", () => {
  it("isolates conversations strictly by user_id (FR-CONV-005)", async () => {
    const convA = await conversationRepository.create(USER_A, { title: "User A chat" });
    await conversationRepository.create(USER_B, { title: "User B chat" });

    const listA = await conversationRepository.findMany(USER_A, { limit: 50, offset: 0 });
    expect(listA.map((c) => c.id)).toEqual([convA.id]);

    expect(await conversationRepository.findById(USER_B, convA.id)).toBeNull();
    expect(await conversationRepository.rename(USER_B, convA.id, "Hijack")).toBeNull();
    expect(await conversationRepository.delete(USER_B, convA.id)).toBe(false);
    expect(
      await conversationRepository.appendMessage(USER_B, convA.id, {
        role: "user",
        parts: [{ type: "text", text: "sneaky" }],
      }),
    ).toBeNull();
  });

  it("orders conversations by newest activity first and bumps updated_at on appendMessage (FR-CONV-002)", async () => {
    const first = await conversationRepository.create(USER_A, { title: "First" });
    await new Promise((r) => setTimeout(r, 15));
    const second = await conversationRepository.create(USER_A, { title: "Second" });
    await new Promise((r) => setTimeout(r, 15));

    await conversationRepository.appendMessage(USER_A, first.id, {
      role: "user",
      parts: [{ type: "text", text: "Activity on first" }],
    });

    const list = await conversationRepository.findMany(USER_A, { limit: 50, offset: 0 });
    expect(list.map((c) => c.id)).toEqual([first.id, second.id]);
    expect(list[0].updatedAt.getTime()).toBeGreaterThan(first.updatedAt.getTime());
  });

  it("persists and round-trips JSONB AI SDK tool parts (FR-CONV-003)", async () => {
    const conv = await conversationRepository.create(USER_A, { title: "Tool round trip" });
    const toolParts = [
      {
        type: "tool-createTask",
        toolCallId: "call-1",
        state: "output-available",
        input: { title: "Buy milk", priority: "HIGH" },
        output: { ok: true, data: { id: "task-123", title: "Buy milk", priority: "HIGH" } },
      },
      { type: "text", text: "Added Buy milk with high priority." },
    ];

    await conversationRepository.appendMessage(USER_A, conv.id, {
      role: "assistant",
      parts: toolParts,
    });

    const loaded = await conversationRepository.findMessages(USER_A, conv.id);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].role).toBe("assistant");
    expect(loaded[0].parts).toEqual(toolParts);
  });

  it("cascade deletes messages when a conversation is deleted (FR-CONV-007)", async () => {
    const conv = await conversationRepository.create(USER_A, { title: "Delete me" });
    await conversationRepository.appendMessage(USER_A, conv.id, {
      role: "user",
      parts: [{ type: "text", text: "Hello" }],
    });
    await conversationRepository.appendMessage(USER_A, conv.id, {
      role: "assistant",
      parts: [{ type: "text", text: "Hi!" }],
    });

    const deleted = await conversationRepository.delete(USER_A, conv.id);
    expect(deleted).toBe(true);

    const remaining = await getDb()
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conv.id));
    expect(remaining).toHaveLength(0);
  });
});
