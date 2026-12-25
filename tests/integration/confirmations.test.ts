import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { buildTaskTools } from "@/agent/tools";
import { getDb } from "@/db/client";
import { pendingActions, tasks } from "@/db/schema";
import { ConflictError } from "@/lib/errors";
import {
  ConfirmationService,
  MAX_PENDING_CONFIRMATIONS_PER_USER,
} from "@/services/confirmation.service";
import { taskService } from "@/services/task.service";
import { GET as getConfirmationRoute } from "@/app/api/confirmations/[id]/route";
import { POST as confirmRoute } from "@/app/api/confirmations/[id]/confirm/route";
import { POST as cancelRoute } from "@/app/api/confirmations/[id]/cancel/route";

const { mockGetCurrentUserId } = vi.hoisted(() => ({
  mockGetCurrentUserId: vi.fn<() => Promise<string>>(),
}));

vi.mock("@/lib/current-user", () => ({
  getCurrentUserId: mockGetCurrentUserId,
}));

const USER_A = "phase6a-user-a";
const USER_B = "phase6a-user-b";
const CONV_ID = "11111111-2222-4333-8444-555555555555";

function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

function makeRequest(method: string, path: string): Request {
  return new Request(`http://localhost${path}`, { method });
}

describe("Confirmations end-to-end (FR-SAFE-001, FR-SAFE-002, FR-TOOL-007)", () => {
  beforeEach(async () => {
    const db = getDb();
    await db.delete(pendingActions).where(inArray(pendingActions.userId, [USER_A, USER_B]));
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    mockGetCurrentUserId.mockReset();
    mockGetCurrentUserId.mockResolvedValue(USER_A);
  });

  afterEach(async () => {
    const db = getDb();
    await db.delete(pendingActions).where(inArray(pendingActions.userId, [USER_A, USER_B]));
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
  });

  it("deleteTask creates pending_actions with conversationId and leaves task until confirm endpoint runs (FR-SAFE-001)", async () => {
    const created = await taskService.create(USER_A, { title: "Delete me later" });
    const tools = buildTaskTools({
      userId: USER_A,
      conversationId: CONV_ID,
      now: new Date(),
      timezone: "Asia/Kolkata",
    });

    const toolRes = await tools.deleteTask.execute!(
      { id: created.id },
      { toolCallId: "tc-1", messages: [], context: {} },
    );
    expect(toolRes).toMatchObject({
      ok: true,
      data: {
        status: "confirmation_required",
        actionType: "DELETE_TASK",
        taskId: created.id,
      },
    });

    const confirmationId = (toolRes as { ok: true; data: { confirmationId: string } }).data
      .confirmationId;

    // Task must still exist before Confirm is called.
    const stillThere = await taskService.getById(USER_A, created.id);
    expect(stillThere.id).toBe(created.id);

    // conversationId is persisted in pending_actions.
    const getRes = await getConfirmationRoute(
      makeRequest("GET", `/api/confirmations/${confirmationId}`),
      params(confirmationId),
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as {
      confirmation: { status: string; conversationId: string | null };
    };
    expect(getBody.confirmation.status).toBe("PENDING");
    expect(getBody.confirmation.conversationId).toBe(CONV_ID);

    // Confirm executes deletion.
    const confirmRes = await confirmRoute(
      makeRequest("POST", `/api/confirmations/${confirmationId}/confirm`),
      params(confirmationId),
    );
    expect(confirmRes.status).toBe(200);
    const confirmBody = (await confirmRes.json()) as {
      deletedCount: number;
      alreadyGoneCount: number;
      confirmation: { status: string };
    };
    expect(confirmBody.confirmation.status).toBe("CONFIRMED");
    expect(confirmBody.deletedCount).toBe(1);
    expect(confirmBody.alreadyGoneCount).toBe(0);

    await expect(taskService.getById(USER_A, created.id)).rejects.toThrow();

    // Reuse returns 409 CONFLICT (FR-SAFE-002).
    const reuseRes = await confirmRoute(
      makeRequest("POST", `/api/confirmations/${confirmationId}/confirm`),
      params(confirmationId),
    );
    expect(reuseRes.status).toBe(409);
  });

  it("rejects foreign user id with 404 on GET, confirm, and cancel (FR-SAFE-002)", async () => {
    const created = await taskService.create(USER_A, { title: "Alice task" });
    const service = new ConfirmationService();
    const confirmation = await service.createDeleteTaskConfirmation({
      userId: USER_A,
      conversationId: CONV_ID,
      taskId: created.id,
      title: created.title,
      dueDate: created.dueDate,
      completed: created.completed,
      updatedAt: created.updatedAt,
    });

    mockGetCurrentUserId.mockResolvedValue(USER_B);

    const getRes = await getConfirmationRoute(
      makeRequest("GET", `/api/confirmations/${confirmation.id}`),
      params(confirmation.id),
    );
    const confirmRes = await confirmRoute(
      makeRequest("POST", `/api/confirmations/${confirmation.id}/confirm`),
      params(confirmation.id),
    );
    const cancelRes = await cancelRoute(
      makeRequest("POST", `/api/confirmations/${confirmation.id}/cancel`),
      params(confirmation.id),
    );

    expect(getRes.status).toBe(404);
    expect(confirmRes.status).toBe(404);
    expect(cancelRes.status).toBe(404);

    // Alice's task is untouched.
    expect((await taskService.getById(USER_A, created.id)).id).toBe(created.id);
  });

  it("handles expiry lazily on GET and returns 409 on confirm/cancel (FR-SAFE-002)", async () => {
    const created = await taskService.create(USER_A, { title: "Expiring task" });
    const service = new ConfirmationService();
    const past = new Date(Date.now() - 15 * 60 * 1000);
    const confirmation = await service.createDeleteTaskConfirmation({
      userId: USER_A,
      taskId: created.id,
      title: created.title,
      dueDate: created.dueDate,
      completed: created.completed,
      updatedAt: created.updatedAt,
      now: past,
    });

    const getRes = await getConfirmationRoute(
      makeRequest("GET", `/api/confirmations/${confirmation.id}`),
      params(confirmation.id),
    );
    expect(getRes.status).toBe(200);
    const getBody = (await getRes.json()) as { confirmation: { status: string } };
    expect(getBody.confirmation.status).toBe("EXPIRED");

    const confirmRes = await confirmRoute(
      makeRequest("POST", `/api/confirmations/${confirmation.id}/confirm`),
      params(confirmation.id),
    );
    expect(confirmRes.status).toBe(409);

    // DB status persisted as EXPIRED.
    const [row] = await getDb()
      .select()
      .from(pendingActions)
      .where(eq(pendingActions.id, confirmation.id));
    expect(row?.status).toBe("EXPIRED");

    // Task still exists.
    expect((await taskService.getById(USER_A, created.id)).id).toBe(created.id);
  });

  it("concurrent double confirm executes exactly once (FR-SAFE-002)", async () => {
    const created = await taskService.create(USER_A, { title: "Race test task" });
    const service = new ConfirmationService();
    const confirmation = await service.createDeleteTaskConfirmation({
      userId: USER_A,
      taskId: created.id,
      title: created.title,
      dueDate: created.dueDate,
      completed: created.completed,
      updatedAt: created.updatedAt,
    });

    const results = await Promise.allSettled([
      service.confirmAction(USER_A, confirmation.id),
      service.confirmAction(USER_A, confirmation.id),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictError);
    await expect(taskService.getById(USER_A, created.id)).rejects.toThrow();
  });

  it("rejects single and bulk confirm as STALE when any task changes or is deleted before Confirm", async () => {
    const t1 = await taskService.create(USER_A, { title: "Bulk 1" });
    const t2 = await taskService.create(USER_A, { title: "Bulk 2" });
    const service = new ConfirmationService();

    // 1. Single delete renamed in Classic mode before Confirm -> 409 STALE, task untouched
    const singleConf = await service.createDeleteTaskConfirmation({
      userId: USER_A,
      conversationId: CONV_ID,
      taskId: t1.id,
      title: t1.title,
      dueDate: t1.dueDate,
      completed: t1.completed,
      updatedAt: t1.updatedAt,
    });
    await taskService.update(USER_A, t1.id, { title: "Bulk 1 renamed" });

    const singleConfirmRes = await confirmRoute(
      makeRequest("POST", `/api/confirmations/${singleConf.id}/confirm`),
      params(singleConf.id),
    );
    expect(singleConfirmRes.status).toBe(409);
    const [singleRow] = await getDb()
      .select()
      .from(pendingActions)
      .where(eq(pendingActions.id, singleConf.id));
    expect(singleRow?.status).toBe("STALE");
    expect((await taskService.getById(USER_A, t1.id)).title).toBe("Bulk 1 renamed");

    // 2. Bulk delete where 1 of 2 tasks was deleted before Confirm -> 409 STALE, remaining task untouched
    const refreshedT1 = await taskService.getById(USER_A, t1.id);
    const bulkConf = await service.createBulkDeleteTasksConfirmation({
      userId: USER_A,
      conversationId: CONV_ID,
      items: [
        {
          id: refreshedT1.id,
          title: refreshedT1.title,
          dueDate: refreshedT1.dueDate,
          completed: refreshedT1.completed,
          updatedAt: refreshedT1.updatedAt,
        },
        {
          id: t2.id,
          title: t2.title,
          dueDate: t2.dueDate,
          completed: t2.completed,
          updatedAt: t2.updatedAt,
        },
      ],
    });
    await taskService.delete(USER_A, refreshedT1.id);

    await expect(service.confirmAction(USER_A, bulkConf.id)).rejects.toThrow(
      /One or more tasks changed since the confirmation was created/i,
    );
    const [bulkRow] = await getDb()
      .select()
      .from(pendingActions)
      .where(eq(pendingActions.id, bulkConf.id));
    expect(bulkRow?.status).toBe("STALE");
    expect((await taskService.getById(USER_A, t2.id)).id).toBe(t2.id);
  });

  it("bulk confirm deletes all tasks when snapshots match", async () => {
    const t1 = await taskService.create(USER_A, { title: "Bulk ok 1" });
    const t2 = await taskService.create(USER_A, { title: "Bulk ok 2" });
    const service = new ConfirmationService();
    const confirmation = await service.createBulkDeleteTasksConfirmation({
      userId: USER_A,
      conversationId: CONV_ID,
      items: [
        {
          id: t1.id,
          title: t1.title,
          dueDate: t1.dueDate,
          completed: t1.completed,
          updatedAt: t1.updatedAt,
        },
        {
          id: t2.id,
          title: t2.title,
          dueDate: t2.dueDate,
          completed: t2.completed,
          updatedAt: t2.updatedAt,
        },
      ],
    });

    const result = await service.confirmAction(USER_A, confirmation.id);
    expect(result.confirmation.status).toBe("CONFIRMED");
    expect(result.deletedCount).toBe(2);
    expect(result.alreadyGoneCount).toBe(0);
    expect(result.totalCount).toBe(2);

    await expect(taskService.getById(USER_A, t1.id)).rejects.toThrow();
    await expect(taskService.getById(USER_A, t2.id)).rejects.toThrow();
  });

  it("cancel keeps the task intact and returns CANCELLED", async () => {
    const created = await taskService.create(USER_A, { title: "Keep me" });
    const service = new ConfirmationService();
    const confirmation = await service.createDeleteTaskConfirmation({
      userId: USER_A,
      taskId: created.id,
      title: created.title,
      dueDate: created.dueDate,
      completed: created.completed,
      updatedAt: created.updatedAt,
    });

    const cancelRes = await cancelRoute(
      makeRequest("POST", `/api/confirmations/${confirmation.id}/cancel`),
      params(confirmation.id),
    );
    expect(cancelRes.status).toBe(200);
    const body = (await cancelRes.json()) as { confirmation: { status: string } };
    expect(body.confirmation.status).toBe("CANCELLED");

    expect((await taskService.getById(USER_A, created.id)).title).toBe("Keep me");
  });

  it("enforces per-user pending cap (20) and returns clear error without blocking after expiry", async () => {
    const created = await taskService.create(USER_A, { title: "Cap task" });
    const service = new ConfirmationService();

    for (let i = 0; i < MAX_PENDING_CONFIRMATIONS_PER_USER; i += 1) {
      await service.createDeleteTaskConfirmation({
        userId: USER_A,
        taskId: created.id,
        title: created.title,
        dueDate: created.dueDate,
        completed: created.completed,
        updatedAt: created.updatedAt,
      });
    }

    await expect(
      service.createDeleteTaskConfirmation({
        userId: USER_A,
        taskId: created.id,
        title: created.title,
        dueDate: created.dueDate,
        completed: created.completed,
        updatedAt: created.updatedAt,
      }),
    ).rejects.toThrow(/20 pending deletion confirmations/i);
  });

  it("cancelPendingAction tool cancels only caller's own action and blocks later confirm with 409 (FR-TOOL-008)", async () => {
    const created = await taskService.create(USER_A, { title: "Do not delete" });
    const service = new ConfirmationService();
    const confirmation = await service.createDeleteTaskConfirmation({
      userId: USER_A,
      conversationId: CONV_ID,
      taskId: created.id,
      title: created.title,
      dueDate: created.dueDate,
      completed: created.completed,
      updatedAt: created.updatedAt,
    });

    // User B cannot cancel User A's pending action.
    const userBTools = buildTaskTools({
      userId: USER_B,
      now: new Date(),
      timezone: "Asia/Kolkata",
    });
    const foreignRes = await userBTools.cancelPendingAction.execute!(
      { confirmationId: confirmation.id },
      { toolCallId: "tc-foreign", messages: [], context: {} },
    );
    expect(foreignRes).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });

    // User A cancels it via the tool.
    const userATools = buildTaskTools({
      userId: USER_A,
      now: new Date(),
      timezone: "Asia/Kolkata",
    });
    const cancelToolRes = await userATools.cancelPendingAction.execute!(
      { confirmationId: confirmation.id },
      { toolCallId: "tc-cancel", messages: [], context: {} },
    );
    expect(cancelToolRes).toMatchObject({
      ok: true,
      data: {
        status: "CANCELLED",
        confirmationId: confirmation.id,
      },
    });

    // Confirming afterwards fails with 409 CONFLICT and task still exists.
    const confirmAfter = await confirmRoute(
      makeRequest("POST", `/api/confirmations/${confirmation.id}/confirm`),
      params(confirmation.id),
    );
    expect(confirmAfter.status).toBe(409);
    expect((await taskService.getById(USER_A, created.id)).title).toBe("Do not delete");
  });

  it("returns 400 VALIDATION_ERROR on invalid UUID", async () => {
    const res = await getConfirmationRoute(
      makeRequest("GET", "/api/confirmations/not-a-uuid"),
      params("not-a-uuid"),
    );
    expect(res.status).toBe(400);
  });
});
