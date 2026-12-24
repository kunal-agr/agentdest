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

function makeRow(overrides: Partial<PendingActionRow> = {}): PendingActionRow {
  const now = new Date("2026-12-23T12:00:00.000Z");
  return {
    id: CONF_ID,
    userId: USER_ID,
    conversationId: CONV_ID,
    actionType: "DELETE_TASK",
    payload: { taskId: TASK_1, title: "Buy milk" },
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
    claimConfirmed: vi.fn(async () => null),
    claimCancelled: vi.fn(async () => null),
    runInTransaction: vi.fn(async (fn) => fn({} as never)),
  };

  const tasks = {
    delete: vi.fn(async () => {}),
    bulkDelete: vi.fn(async () => []),
  } as unknown as TaskService;

  const service = new ConfirmationService(repo, tasks, 2);
  return { repo, tasks, service };
}

describe("ConfirmationService (unit)", () => {
  it("creates DELETE_TASK and BULK_DELETE_TASKS confirmations with conversationId and TTL", async () => {
    const { repo, service } = makeMocks();
    const now = new Date("2026-12-23T12:00:00.000Z");

    const single = await service.createDeleteTaskConfirmation({
      userId: USER_ID,
      conversationId: CONV_ID,
      taskId: TASK_1,
      title: "Buy milk",
      now,
    });
    expect(single.conversationId).toBe(CONV_ID);
    expect(single.expiresAt).toBe(new Date(now.getTime() + CONFIRMATION_TTL_MS).toISOString());
    expect(repo.markExpiredDueForUser).toHaveBeenCalledWith(USER_ID, now);

    const bulk = await service.createBulkDeleteTasksConfirmation({
      userId: USER_ID,
      conversationId: CONV_ID,
      items: [
        { id: TASK_1, title: "A" },
        { id: TASK_2, title: "B" },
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

  it("confirmAction deletes single task, handles already-gone task, and handles bulk delete counts", async () => {
    const { repo, tasks, service } = makeMocks();
    const now = new Date("2026-12-23T12:01:00.000Z");

    // Single delete succeeds
    vi.mocked(repo.claimConfirmed).mockResolvedValueOnce(makeRow({ status: "CONFIRMED", resolvedAt: now }));
    const res1 = await service.confirmAction(USER_ID, CONF_ID, now);
    expect(res1.deletedCount).toBe(1);
    expect(res1.alreadyGoneCount).toBe(0);

    // Single delete already gone
    vi.mocked(repo.claimConfirmed).mockResolvedValueOnce(makeRow({ status: "CONFIRMED", resolvedAt: now }));
    vi.mocked(tasks.delete).mockRejectedValueOnce(new NotFoundError("Task not found."));
    const res2 = await service.confirmAction(USER_ID, CONF_ID, now);
    expect(res2.deletedCount).toBe(0);
    expect(res2.alreadyGoneCount).toBe(1);

    // Bulk delete partial already gone
    vi.mocked(repo.claimConfirmed).mockResolvedValueOnce(
      makeRow({
        actionType: "BULK_DELETE_TASKS",
        payload: {
          items: [
            { id: TASK_1, title: "A" },
            { id: TASK_2, title: "B" },
          ],
        },
        status: "CONFIRMED",
        resolvedAt: now,
      }),
    );
    vi.mocked(tasks.bulkDelete).mockResolvedValueOnce([{ id: TASK_1 } as never]);
    const res3 = await service.confirmAction(USER_ID, CONF_ID, now);
    expect(res3.deletedCount).toBe(1);
    expect(res3.alreadyGoneCount).toBe(1);
    expect(res3.totalCount).toBe(2);
  });

  it("confirmAction and cancelAction map not_found, expired, confirmed, and cancelled states", async () => {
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

  it("cancelActionIdempotent returns CANCELLED for newly/already cancelled, and explicit CONFIRMED/EXPIRED states", async () => {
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
