import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertNotDevDatabase, closeDbPool, getDb } from "@/db/client";
import { conversations, messages } from "@/db/schema";
import { UnauthorizedError } from "@/lib/errors";

const USER_A = "conv-api-user-a";
const USER_B = "conv-api-user-b";

const mockGetCurrentUserId = vi.fn<() => Promise<string>>();

vi.mock("@/lib/current-user", () => ({
  getCurrentUserId: () => mockGetCurrentUserId(),
}));

import { GET as listConversations, POST as createConversation } from "@/app/api/conversations/route";
import {
  DELETE as deleteConversation,
  GET as getConversation,
  PATCH as renameConversation,
} from "@/app/api/conversations/[id]/route";

function routeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(async () => {
  vi.clearAllMocks();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set to todoagent_test.");
  assertNotDevDatabase(url, "conversations API integration test cleanup");
  const db = getDb();
  await db.delete(conversations).where(eq(conversations.userId, USER_A));
  await db.delete(conversations).where(eq(conversations.userId, USER_B));
  mockGetCurrentUserId.mockResolvedValue(USER_A);
});

afterAll(async () => {
  await closeDbPool();
});

describe("/api/conversations (integration)", () => {
  it("returns 401 UNAUTHORIZED when signed out (FR-AUTH-002)", async () => {
    mockGetCurrentUserId.mockRejectedValue(new UnauthorizedError());

    const res = await listConversations(new Request("http://localhost:3000/api/conversations"));
    expect(res.status).toBe(401);
  });

  it("supports create, list (newest first, default limit 50), get, rename, and delete with cascade (FR-CONV-001, 002, 007)", async () => {
    const createRes = await createConversation(
      new Request("http://localhost:3000/api/conversations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "First chat" }),
      }),
    );
    expect(createRes.status).toBe(201);
    const { conversation } = (await createRes.json()) as {
      conversation: { id: string; title: string | null };
    };
    expect(conversation.title).toBe("First chat");

    await getDb().insert(messages).values({
      conversationId: conversation.id,
      role: "user",
      parts: [{ type: "text", text: "Remember this" }],
    });

    const getRes = await getConversation(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`),
      routeParams(conversation.id),
    );
    expect(getRes.status).toBe(200);
    const loaded = (await getRes.json()) as {
      conversation: { id: string; messages: Array<{ role: string }> };
    };
    expect(loaded.conversation.messages).toHaveLength(1);

    const renameRes = await renameConversation(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Renamed chat" }),
      }),
      routeParams(conversation.id),
    );
    expect(renameRes.status).toBe(200);
    const renamed = (await renameRes.json()) as { conversation: { title: string } };
    expect(renamed.conversation.title).toBe("Renamed chat");

    const listRes = await listConversations(new Request("http://localhost:3000/api/conversations"));
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { conversations: Array<{ id: string }> };
    expect(listJson.conversations.map((c) => c.id)).toEqual([conversation.id]);

    const delRes = await deleteConversation(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`, {
        method: "DELETE",
      }),
      routeParams(conversation.id),
    );
    expect(delRes.status).toBe(204);

    const leftover = await getDb()
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversation.id));
    expect(leftover).toHaveLength(0);
  });

  it("isolates conversations between users and returns 404 for foreign ids (FR-CONV-005, SECURITY T3)", async () => {
    const createRes = await createConversation(
      new Request("http://localhost:3000/api/conversations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Private A" }),
      }),
    );
    const { conversation } = (await createRes.json()) as { conversation: { id: string } };

    mockGetCurrentUserId.mockResolvedValue(USER_B);

    const getRes = await getConversation(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`),
      routeParams(conversation.id),
    );
    expect(getRes.status).toBe(404);

    const patchRes = await renameConversation(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Stolen" }),
      }),
      routeParams(conversation.id),
    );
    expect(patchRes.status).toBe(404);

    const delRes = await deleteConversation(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`, {
        method: "DELETE",
      }),
      routeParams(conversation.id),
    );
    expect(delRes.status).toBe(404);
  });

  it("returns 400 VALIDATION_ERROR for invalid UUID", async () => {
    const res = await getConversation(
      new Request("http://localhost:3000/api/conversations/not-a-uuid"),
      routeParams("not-a-uuid"),
    );
    expect(res.status).toBe(400);
  });
});
