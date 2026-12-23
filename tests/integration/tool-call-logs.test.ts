import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDbPool, getDb } from "@/db/client";
import { conversations, messages, toolCallLogs } from "@/db/schema";
import { UnauthorizedError } from "@/lib/errors";
import { conversationService } from "@/services/conversation.service";
import { toolCallLogService } from "@/services/tool-call-log.service";

const { mockGetCurrentUserId } = vi.hoisted(() => ({
  mockGetCurrentUserId: vi.fn<() => Promise<string>>(),
}));

vi.mock("@/lib/current-user", () => ({
  getCurrentUserId: mockGetCurrentUserId,
}));

import { GET as getMessageTrace } from "@/app/api/messages/[id]/trace/route";

const USER_A = "trace-test-user-a";
const USER_B = "trace-test-user-b";

describe("tool_call_logs repository & GET /api/messages/[id]/trace (FR-TOOL-004, FR-CHAT-004)", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockGetCurrentUserId.mockResolvedValue(USER_A);
    const db = getDb();
    await db.delete(conversations).where(eq(conversations.userId, USER_A));
    await db.delete(conversations).where(eq(conversations.userId, USER_B));
    await db.delete(toolCallLogs).where(eq(toolCallLogs.userId, USER_A));
    await db.delete(toolCallLogs).where(eq(toolCallLogs.userId, USER_B));
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it("persists ordered logs + message metadata, returns 200 for owner and 404 for foreign user", async () => {
    const conv = await conversationService.create(USER_A, { title: "Trace chat" });
    const msgId = crypto.randomUUID();
    await conversationService.appendAssistantMessage(
      USER_A,
      conv.id,
      [{ type: "text", text: "Done." }],
      {
        id: msgId,
        metadata: {
          inputTokens: 100,
          outputTokens: 30,
          totalTokens: 130,
          stepCount: 2,
          stoppedByStepLimit: false,
          historyMessagesSent: 1,
          durationMs: 250,
        },
      },
    );

    await toolCallLogService.recordRun({
      userId: USER_A,
      conversationId: conv.id,
      messageId: msgId,
      entries: [
        {
          stepIndex: 1,
          toolName: "getAllTasks",
          arguments: { status: "pending" },
          result: { ok: true, data: { tasks: [] } },
          status: "success",
          durationMs: 12,
        },
        {
          stepIndex: 2,
          toolName: "createTask",
          arguments: { title: "" },
          result: { ok: false, error: { code: "TOOL_ERROR", message: "Invalid input" } },
          status: "error",
          durationMs: 0,
        },
      ],
    });

    const resOwner = await getMessageTrace(new Request(`http://localhost/api/messages/${msgId}/trace`), {
      params: Promise.resolve({ id: msgId }),
    });
    expect(resOwner.status).toBe(200);
    const body = (await resOwner.json()) as {
      messageId: string;
      totalDurationMs: number;
      metadata: { totalTokens: number };
      steps: Array<{ stepIndex: number; toolCalls: Array<{ toolName: string; status: string }> }>;
    };
    expect(body.messageId).toBe(msgId);
    expect(body.totalDurationMs).toBe(250);
    expect(body.metadata.totalTokens).toBe(130);
    expect(body.steps.map((s) => s.stepIndex)).toEqual([1, 2]);
    expect(body.steps[1].toolCalls[0]).toMatchObject({
      toolName: "createTask",
      status: "error",
    });

    // Foreign user gets 404 NOT_FOUND
    mockGetCurrentUserId.mockResolvedValueOnce(USER_B);
    const resForeign = await getMessageTrace(
      new Request(`http://localhost/api/messages/${msgId}/trace`),
      { params: Promise.resolve({ id: msgId }) },
    );
    expect(resForeign.status).toBe(404);
  });

  it("returns 400 for invalid UUID and 401 when unauthenticated", async () => {
    const resInvalid = await getMessageTrace(
      new Request("http://localhost/api/messages/not-a-uuid/trace"),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );
    expect(resInvalid.status).toBe(400);

    mockGetCurrentUserId.mockRejectedValueOnce(new UnauthorizedError("Sign in required."));
    const resUnauth = await getMessageTrace(
      new Request("http://localhost/api/messages/11111111-1111-4111-8111-111111111111/trace"),
      { params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }) },
    );
    expect(resUnauth.status).toBe(401);
  });

  it("cascades delete from conversation to messages and tool_call_logs and supports retention cleanup", async () => {
    const conv = await conversationService.create(USER_A, { title: "Cascade chat" });
    const msgId = crypto.randomUUID();
    await conversationService.appendAssistantMessage(
      USER_A,
      conv.id,
      [{ type: "text", text: "Hi" }],
      { id: msgId },
    );

    await toolCallLogService.recordRun({
      userId: USER_A,
      conversationId: conv.id,
      messageId: msgId,
      entries: [
        {
          stepIndex: 1,
          toolName: "getPendingTasks",
          arguments: {},
          result: { ok: true, data: { tasks: [] } },
          status: "success",
          durationMs: 5,
        },
      ],
    });

    // Backdate row to verify retention cleanup
    const db = getDb();
    await db
      .update(toolCallLogs)
      .set({ createdAt: new Date("2020-01-01T00:00:00.000Z") })
      .where(eq(toolCallLogs.messageId, msgId));
    const cleaned = await toolCallLogService.cleanupOldLogs(90, new Date("2026-12-23T00:00:00.000Z"));
    expect(cleaned).toBeGreaterThanOrEqual(1);

    // Insert fresh row and verify cascade delete
    await toolCallLogService.recordRun({
      userId: USER_A,
      conversationId: conv.id,
      messageId: msgId,
      entries: [
        {
          stepIndex: 1,
          toolName: "getAllTasks",
          arguments: {},
          result: { ok: true, data: { tasks: [] } },
          status: "success",
          durationMs: 7,
        },
      ],
    });
    await conversationService.delete(USER_A, conv.id);

    const remainingMsgs = await db.select().from(messages).where(eq(messages.id, msgId));
    const remainingLogs = await db
      .select()
      .from(toolCallLogs)
      .where(eq(toolCallLogs.messageId, msgId));
    expect(remainingMsgs).toHaveLength(0);
    expect(remainingLogs).toHaveLength(0);
  });
});
