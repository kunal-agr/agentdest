import { describe, expect, it, vi } from "vitest";
import type { PendingActionRow } from "@/db/schema";
import { ConflictError, NotFoundError } from "@/lib/errors";
import type { ConfirmationRepository } from "@/repositories/confirmation.repository";
import {
  CONFIRMATION_TTL_MS,
  ConfirmationService,
} from "@/services/confirmation.service";
import type { TaskService } from "@/services/task.service";

const USER_ID = "user-1";
const CONV_ID = "11111111-1111-4111-8111-111111111111";
const CONF_ID = "22222222-2222-4222-8222-222222222222";
const TASK_1 = "33333333-3333-4333-8333-333333333333";
const TASK_2 = "44444444-4444-4444-8444-444444444444";
const BASE_UPDATED_AT = "2026-12-23T11:55:00.000Z";
const BASE_DUE_DATE = "2026-12-24T11:30:00.000Z";

function makeTaskDto(overrides: Partial<import("@/services/task.service").TaskDto> = {}) {
  return {
    id: TASK_1,
    title: "Buy milk",
    description: null,
    completed: false,
    dueDate: BASE_DUE_DATE,
    priority: "MEDIUM" as const,
    createdAt: BASE_UPDATED_AT,
    updatedAt: BASE_UPDATED_AT,
    ...overrides,
  };
}

function makeRow(overrides: Partial<PendingActionRow> = {}): PendingActionRow {
  const now = new Date("2026-12-23T12:00:00.000Z");
  return {
    id: CONF_ID,
    userId: USER_ID,
    conversationId: CONV_ID,
    actionType: "DELETE_TASK",
    payload: {
      taskId: TASK_1,
      title: "Buy milk",
      dueDate: BASE_DUE_DATE,
      completed: false,
      updatedAt: BASE_UPDATED_AT,
    },
    status: "PENDING",
    createdAt: now,
    expiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS),
    resolvedAt: null,
    ...overrides,
  };
}

function makeMocks() {
  const repo: ConfirmationRepository = {
    create: vi.fn(async (input) =>
      makeRow({
        userId: input.userId,
        conversationId: input.conversationId ?? null,
        actionType: input.actionType,
        payload: input.payload,
        expiresAt: input.expiresAt,
      }),
    ),
    findById: vi.fn(async () => null),
    markExpiredDueForUser: vi.fn(async () => {}),
    countActivePending: vi.fn(async () => 0),
    markExpiredById: vi.fn(async () => null),
    markStaleById: vi.fn(async () => null),
    claimConfirmed: vi.fn(async () => null),
    claimCancelled: vi.fn(async () => null),
    runInTransaction: vi.fn(async (fn) => fn({} as never)),
  };

  const tasks = {
    getByIdsForUpdate: vi.fn(async () => []),
    delete: vi.fn(async () => {}),
    bulkDelete: vi.fn(async () => []),
  } as unknown as TaskService;

  const service = new ConfirmationService(repo, tasks, 2);
  return { repo, tasks, service };
}

describe("ConfirmationService (unit)", () => {
  it("creates DELETE_TASK and BULK_DELETE_TASKS confirmations with snapshot, conversationId and TTL", async () => {
    const { repo, service } = makeMocks();
    const now = new Date("2026-12-23T12:00:00.000Z");

    const single = await service.createDeleteTaskConfirmation({
      userId: USER_ID,
      conversationId: CONV_ID,
      taskId: TASK_1,
      title: "Buy milk",
      dueDate: BASE_DUE_DATE,
      completed: false,
      updatedAt: BASE_UPDATED_AT,
      now,
    });
    expect(single.conversationId).toBe(CONV_ID);
    expect(single.expiresAt).toBe(new Date(now.getTime() + CONFIRMATION_TTL_MS).toISOString());
    expect(single.payload).toEqual({
      taskId: TASK_1,
      title: "Buy milk",
      dueDate: BASE_DUE_DATE,
      completed: false,
      updatedAt: BASE_UPDATED_AT,
    });
    expect(repo.markExpiredDueForUser).toHaveBeenCalledWith(USER_ID, now);

    const bulk = await service.createBulkDeleteTasksConfirmation({
      userId: USER_ID,
      conversationId: CONV_ID,
      items: [
        { id: TASK_1, title: "A", dueDate: null, completed: false, updatedAt: BASE_UPDATED_AT },
        { id: TASK_2, title: "B", dueDate: BASE_DUE_DATE, completed: true, updatedAt: BASE_UPDATED_AT },
      ],
      now,
    });
    expect(bulk.actionType).toBe("BULK_DELETE_TASKS");
    expect(bulk.conversationId).toBe(CONV_ID);
  });

  it("throws ConflictError when per-user pending cap is reached", async () => {
    const { repo, service } = makeMocks();
    vi.mocked(repo.countActivePending).mockResolvedValueOnce(2);

    await expect(
      service.createDeleteTaskConfirmation({
        userId: USER_ID,
        taskId: TASK_1,
        title: "Blocked",
        dueDate: null,
        completed: false,
        updatedAt: BASE_UPDATED_AT,
      }),
    ).rejects.toThrow(ConflictError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("getConfirmation returns dto, throws NotFoundError for missing, and lazily expires due rows", async () => {
    const { repo, service } = makeMocks();
    const now = new Date("2026-12-23T12:20:00.000Z");

    vi.mocked(repo.findById).mockResolvedValueOnce(null);
    await expect(service.getConfirmation(USER_ID, CONF_ID, now)).rejects.toThrow(NotFoundError);

    const pending = makeRow({ expiresAt: new Date("2026-12-23T12:30:00.000Z") });
    vi.mocked(repo.findById).mockResolvedValueOnce(pending);
    const active = await service.getConfirmation(USER_ID, CONF_ID, now);
    expect(active.status).toBe("PENDING");

    const due = makeRow({ expiresAt: new Date("2026-12-23T12:10:00.000Z") });
    vi.mocked(repo.findById).mockResolvedValueOnce(due);
    vi.mocked(repo.markExpiredById).mockResolvedValueOnce(
      makeRow({ status: "EXPIRED", resolvedAt: now }),
    );
    const expired = await service.getConfirmation(USER_ID, CONF_ID, now);
    expect(expired.status).toBe("EXPIRED");
  });

  it("confirmAction deletes single and bulk tasks when snapshots match exactly", async () => {
    const { repo, tasks, service } = makeMocks();
    const now = new Date("2026-12-23T12:01:00.000Z");

    // Single delete succeeds when snapshot matches
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow());
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([makeTaskDto()]);
    vi.mocked(repo.claimConfirmed).mockResolvedValueOnce(
      makeRow({ status: "CONFIRMED", resolvedAt: now }),
    );
    const res1 = await service.confirmAction(USER_ID, CONF_ID, now);
    expect(res1.deletedCount).toBe(1);
    expect(res1.alreadyGoneCount).toBe(0);
    expect(tasks.delete).toHaveBeenCalledWith(USER_ID, TASK_1, expect.anything());

    // Bulk delete succeeds when all snapshots match
    const bulkRow = makeRow({
      actionType: "BULK_DELETE_TASKS",
      payload: {
        items: [
          { id: TASK_1, title: "A", dueDate: null, completed: false, updatedAt: BASE_UPDATED_AT },
          { id: TASK_2, title: "B", dueDate: BASE_DUE_DATE, completed: false, updatedAt: BASE_UPDATED_AT },
        ],
      },
    });
    vi.mocked(repo.findById).mockResolvedValueOnce(bulkRow);
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([
      makeTaskDto({ id: TASK_1, title: "A", dueDate: null }),
      makeTaskDto({ id: TASK_2, title: "B", dueDate: BASE_DUE_DATE }),
    ]);
    vi.mocked(repo.claimConfirmed).mockResolvedValueOnce({
      ...bulkRow,
      status: "CONFIRMED",
      resolvedAt: now,
    });
    vi.mocked(tasks.bulkDelete).mockResolvedValueOnce([{ id: TASK_1 } as never, { id: TASK_2 } as never]);
    const res2 = await service.confirmAction(USER_ID, CONF_ID, now);
    expect(res2.deletedCount).toBe(2);
    expect(res2.alreadyGoneCount).toBe(0);
    expect(res2.totalCount).toBe(2);
  });

  it("rejects stale snapshots, marks STALE, and never calls delete or bulkDelete", async () => {
    const { repo, tasks, service } = makeMocks();
    const now = new Date("2026-12-23T12:01:00.000Z");

    // Title changed
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow());
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([makeTaskDto({ title: "Buy oat milk" })]);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(
      /This task changed since the confirmation was created/i,
    );

    // Due date changed
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow());
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([makeTaskDto({ dueDate: null })]);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(ConflictError);

    // Completed status changed
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow());
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([makeTaskDto({ completed: true })]);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(ConflictError);

    // updatedAt changed
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow());
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([
      makeTaskDto({ updatedAt: "2026-12-23T12:00:30.000Z" }),
    ]);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(ConflictError);

    // Missing task (deleted elsewhere)
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow());
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([]);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(ConflictError);

    // Legacy payload without snapshot fields fails closed as STALE
    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({ payload: { taskId: TASK_1, title: "Buy milk" } }),
    );
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([makeTaskDto()]);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(ConflictError);

    // Bulk where 1 of 2 changed
    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({
        actionType: "BULK_DELETE_TASKS",
        payload: {
          items: [
            { id: TASK_1, title: "A", dueDate: null, completed: false, updatedAt: BASE_UPDATED_AT },
            { id: TASK_2, title: "B", dueDate: null, completed: false, updatedAt: BASE_UPDATED_AT },
          ],
        },
      }),
    );
    vi.mocked(tasks.getByIdsForUpdate).mockResolvedValueOnce([
      makeTaskDto({ id: TASK_1, title: "A", dueDate: null }),
      makeTaskDto({ id: TASK_2, title: "B edited", dueDate: null }),
    ]);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(
      /One or more tasks changed since the confirmation was created/i,
    );

    expect(repo.markStaleById).toHaveBeenCalledTimes(7);
    expect(repo.claimConfirmed).not.toHaveBeenCalled();
    expect(tasks.delete).not.toHaveBeenCalled();
    expect(tasks.bulkDelete).not.toHaveBeenCalled();
  });

  it("confirmAction and cancelAction map not_found, expired, confirmed, cancelled, and stale states", async () => {
    const { repo, service } = makeMocks();
    const now = new Date("2026-12-23T12:20:00.000Z");

    // Missing
    vi.mocked(repo.findById).mockResolvedValueOnce(null);
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(NotFoundError);

    // Expired pending
    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({ status: "PENDING", expiresAt: new Date("2026-12-23T12:10:00.000Z") }),
    );
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(/expired/i);
    expect(repo.markExpiredById).toHaveBeenCalledTimes(1);

    // Already confirmed
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow({ status: "CONFIRMED" }));
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(/already been used/i);

    // Already cancelled
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow({ status: "CANCELLED" }));
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(/already cancelled/i);

    // Already expired
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow({ status: "EXPIRED" }));
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(/expired/i);

    // Already stale
    vi.mocked(repo.findById).mockResolvedValueOnce(makeRow({ status: "STALE" }));
    await expect(service.confirmAction(USER_ID, CONF_ID, now)).rejects.toThrow(/changed since/i);

    // Cancel success
    vi.mocked(repo.claimCancelled).mockResolvedValueOnce(makeRow({ status: "CANCELLED", resolvedAt: now }));
    const cancelled = await service.cancelAction(USER_ID, CONF_ID, now);
    expect(cancelled.confirmation.status).toBe("CANCELLED");

    // Cancel missing + expired
    vi.mocked(repo.findById).mockResolvedValueOnce(null);
    await expect(service.cancelAction(USER_ID, CONF_ID, now)).rejects.toThrow(NotFoundError);

    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({ status: "PENDING", expiresAt: new Date("2026-12-23T12:10:00.000Z") }),
    );
    await expect(service.cancelAction(USER_ID, CONF_ID, now)).rejects.toThrow(/expired/i);
  });

  it("cancelActionIdempotent returns CANCELLED for newly/already cancelled, and explicit CONFIRMED/EXPIRED/STALE states", async () => {
    const { repo, service } = makeMocks();
    const now = new Date("2026-12-23T12:20:00.000Z");

    // Newly cancelled
    vi.mocked(repo.claimCancelled).mockResolvedValueOnce(
      makeRow({ status: "CANCELLED", resolvedAt: now }),
    );
    const fresh = await service.cancelActionIdempotent(USER_ID, CONF_ID, now);
    expect(fresh.status).toBe("CANCELLED");
    expect(fresh.alreadyResolved).toBe(false);

    // Already cancelled (idempotent)
    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({ status: "CANCELLED", resolvedAt: now }),
    );
    const again = await service.cancelActionIdempotent(USER_ID, CONF_ID, now);
    expect(again.status).toBe("CANCELLED");
    expect(again.alreadyResolved).toBe(true);

    // Already confirmed
    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({ status: "CONFIRMED", resolvedAt: now }),
    );
    const confirmed = await service.cancelActionIdempotent(USER_ID, CONF_ID, now);
    expect(confirmed.status).toBe("CONFIRMED");
    expect(confirmed.alreadyResolved).toBe(true);

    // Already stale
    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({ status: "STALE", resolvedAt: now }),
    );
    const stale = await service.cancelActionIdempotent(USER_ID, CONF_ID, now);
    expect(stale.status).toBe("STALE");
    expect(stale.alreadyResolved).toBe(true);

    // Already expired (lazy)
    vi.mocked(repo.findById).mockResolvedValueOnce(
      makeRow({ status: "PENDING", expiresAt: new Date("2026-12-23T12:10:00.000Z") }),
    );
    vi.mocked(repo.markExpiredById).mockResolvedValueOnce(
      makeRow({ status: "EXPIRED", resolvedAt: now }),
    );
    const expired = await service.cancelActionIdempotent(USER_ID, CONF_ID, now);
    expect(expired.status).toBe("EXPIRED");
    expect(expired.alreadyResolved).toBe(true);

    // Missing throws NotFoundError
    vi.mocked(repo.findById).mockResolvedValueOnce(null);
    await expect(service.cancelActionIdempotent(USER_ID, CONF_ID, now)).rejects.toThrow(
      NotFoundError,
    );
  });
});
