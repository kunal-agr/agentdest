import type {
  BulkDeleteTasksPendingPayload,
  DeleteTaskPendingPayload,
  PendingActionPayload,
  PendingActionRow,
  PendingActionType,
} from "@/db/schema";
import { ConflictError, NotFoundError } from "@/lib/errors";
import {
  confirmationRepository,
  type ConfirmationRepository,
} from "@/repositories/confirmation.repository";
import { taskService, type TaskService } from "@/services/task.service";
import {
  bulkDeleteTasksPendingPayloadSchema,
  bulkDeleteTasksSnapshotPayloadSchema,
  confirmationIdSchema,
  deleteTaskPendingPayloadSchema,
  deleteTaskSnapshotPayloadSchema,
  type ConfirmationStatus,
} from "@/validation/confirmation.schema";
import type { TaskDto } from "@/services/task.service";

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;
export const MAX_PENDING_CONFIRMATIONS_PER_USER = 20;

export const STALE_SINGLE_MESSAGE =
  "This task changed since the confirmation was created. Please ask again.";
export const STALE_BULK_MESSAGE =
  "One or more tasks changed since the confirmation was created. Please ask again.";

export interface ConfirmationDto {
  id: string;
  conversationId: string | null;
  actionType: PendingActionType;
  payload: PendingActionPayload;
  status: ConfirmationStatus;
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}

export interface ConfirmActionResult {
  confirmation: ConfirmationDto;
  deletedCount: number;
  alreadyGoneCount: number;
  totalCount: number;
}

export interface CancelActionResult {
  confirmation: ConfirmationDto;
}

export type CancelActionIdempotentResult =
  | {
      status: "CANCELLED";
      alreadyResolved: boolean;
      confirmation: ConfirmationDto;
    }
  | {
      status: "CONFIRMED";
      alreadyResolved: true;
      confirmation: ConfirmationDto;
    }
  | {
      status: "EXPIRED";
      alreadyResolved: true;
      confirmation: ConfirmationDto;
    }
  | {
      status: "STALE";
      alreadyResolved: true;
      confirmation: ConfirmationDto;
    };

interface TaskSnapshotCandidate {
  id: string;
  title: string;
  dueDate?: string | null;
  completed?: boolean;
  updatedAt?: string;
}

function isSnapshotFresh(snapshot: TaskSnapshotCandidate, current: TaskDto | undefined): boolean {
  if (!current) {
    return false;
  }
  // Fail closed for legacy payloads created before snapshot hardening.
  if (
    snapshot.updatedAt === undefined ||
    snapshot.completed === undefined ||
    snapshot.dueDate === undefined
  ) {
    return false;
  }
  return (
    current.title === snapshot.title &&
    current.dueDate === snapshot.dueDate &&
    current.completed === snapshot.completed &&
    current.updatedAt === snapshot.updatedAt
  );
}

function toConfirmationDto(row: PendingActionRow): ConfirmationDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    actionType: row.actionType,
    payload: row.payload,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

function conflictForStatus(status: ConfirmationStatus, isBulk = false): ConflictError {
  if (status === "EXPIRED") {
    return new ConflictError(
      "This confirmation has expired. Please ask again if you still want to delete.",
    );
  }
  if (status === "STALE") {
    return new ConflictError(isBulk ? STALE_BULK_MESSAGE : STALE_SINGLE_MESSAGE);
  }
  if (status === "CONFIRMED") {
    return new ConflictError("This confirmation has already been used.");
  }
  if (status === "CANCELLED") {
    return new ConflictError("This confirmation was already cancelled.");
  }
  return new ConflictError("This confirmation is no longer pending.");
}

export class ConfirmationService {
  constructor(
    private readonly repo: ConfirmationRepository = confirmationRepository,
    private readonly tasks: TaskService = taskService,
    private readonly maxPendingPerUser: number = MAX_PENDING_CONFIRMATIONS_PER_USER,
  ) {}

  private async ensureUnderPendingCap(userId: string, now: Date): Promise<void> {
    await this.repo.markExpiredDueForUser(userId, now);
    const activeCount = await this.repo.countActivePending(userId, now);
    if (activeCount >= this.maxPendingPerUser) {
      throw new ConflictError(
        `You already have ${this.maxPendingPerUser} pending deletion confirmations. Please confirm or cancel some before creating more.`,
      );
    }
  }

  async createDeleteTaskConfirmation(input: {
    userId: string;
    conversationId?: string | null;
    taskId: string;
    title: string;
    dueDate: string | null;
    completed: boolean;
    updatedAt: string;
    now?: Date;
  }): Promise<ConfirmationDto> {
    const now = input.now ?? new Date();
    const payload: DeleteTaskPendingPayload = deleteTaskSnapshotPayloadSchema.parse({
      taskId: input.taskId,
      title: input.title,
      dueDate: input.dueDate,
      completed: input.completed,
      updatedAt: input.updatedAt,
    });

    await this.ensureUnderPendingCap(input.userId, now);

    const row = await this.repo.create({
      userId: input.userId,
      conversationId: input.conversationId ?? null,
      actionType: "DELETE_TASK",
      payload,
      expiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS),
    });

    return toConfirmationDto(row);
  }

  async createBulkDeleteTasksConfirmation(input: {
    userId: string;
    conversationId?: string | null;
    items: Array<{
      id: string;
      title: string;
      dueDate: string | null;
      completed: boolean;
      updatedAt: string;
    }>;
    now?: Date;
  }): Promise<ConfirmationDto> {
    const now = input.now ?? new Date();
    const payload: BulkDeleteTasksPendingPayload = bulkDeleteTasksSnapshotPayloadSchema.parse({
      items: input.items,
    });

    await this.ensureUnderPendingCap(input.userId, now);

    const row = await this.repo.create({
      userId: input.userId,
      conversationId: input.conversationId ?? null,
      actionType: "BULK_DELETE_TASKS",
      payload,
      expiresAt: new Date(now.getTime() + CONFIRMATION_TTL_MS),
    });

    return toConfirmationDto(row);
  }

  async getConfirmation(
    userId: string,
    rawId: string,
    now: Date = new Date(),
  ): Promise<ConfirmationDto> {
    const id = confirmationIdSchema.parse(rawId);
    const row = await this.repo.findById(userId, id);
    if (!row) {
      throw new NotFoundError("Confirmation not found.");
    }

    if (row.status === "PENDING" && row.expiresAt.getTime() <= now.getTime()) {
      const expired = await this.repo.markExpiredById(userId, id, now);
      return toConfirmationDto(expired ?? { ...row, status: "EXPIRED", resolvedAt: now });
    }

    return toConfirmationDto(row);
  }

  async confirmAction(
    userId: string,
    rawId: string,
    now: Date = new Date(),
  ): Promise<ConfirmActionResult> {
    const id = confirmationIdSchema.parse(rawId);

    const outcome = await this.repo.runInTransaction(async (tx) => {
      const existing = await this.repo.findById(userId, id, tx);
      if (!existing) {
        return { kind: "not_found" as const };
      }

      const isBulk = existing.actionType === "BULK_DELETE_TASKS";
      if (existing.status === "PENDING" && existing.expiresAt.getTime() <= now.getTime()) {
        await this.repo.markExpiredById(userId, id, now, tx);
        return { kind: "conflict" as const, status: "EXPIRED" as const, isBulk };
      }
      if (existing.status !== "PENDING") {
        return { kind: "conflict" as const, status: existing.status, isBulk };
      }

      const snapshots: TaskSnapshotCandidate[] = isBulk
        ? bulkDeleteTasksPendingPayloadSchema.parse(existing.payload).items
        : (() => {
            const p = deleteTaskPendingPayloadSchema.parse(existing.payload);
            return [
              {
                id: p.taskId,
                title: p.title,
                dueDate: p.dueDate,
                completed: p.completed,
                updatedAt: p.updatedAt,
              },
            ];
          })();

      const targetIds = snapshots.map((item) => item.id);
      const lockedTasks = await this.tasks.getByIdsForUpdate(userId, targetIds, tx);
      const taskById = new Map(lockedTasks.map((task) => [task.id, task]));

      const allFresh = snapshots.every((snap) => isSnapshotFresh(snap, taskById.get(snap.id)));
      if (!allFresh) {
        await this.repo.markStaleById(userId, id, now, tx);
        // Return instead of throwing so Postgres commits the STALE transition.
        return { kind: "conflict" as const, status: "STALE" as const, isBulk };
      }

      const claimed = await this.repo.claimConfirmed(userId, id, now, tx);
      if (!claimed) {
        const latest = await this.repo.findById(userId, id, tx);
        if (!latest) {
          return { kind: "not_found" as const };
        }
        if (latest.status === "PENDING" && latest.expiresAt.getTime() <= now.getTime()) {
          await this.repo.markExpiredById(userId, id, now, tx);
          return { kind: "conflict" as const, status: "EXPIRED" as const, isBulk };
        }
        return { kind: "conflict" as const, status: latest.status, isBulk };
      }

      if (!isBulk) {
        await this.tasks.delete(userId, targetIds[0], tx);
        return {
          kind: "confirmed" as const,
          confirmation: toConfirmationDto(claimed),
          deletedCount: 1,
          alreadyGoneCount: 0,
          totalCount: 1,
        };
      }

      const deletedRows = await this.tasks.bulkDelete(userId, { ids: targetIds }, tx);
      const deletedCount = deletedRows.length;
      const alreadyGoneCount = Math.max(0, targetIds.length - deletedCount);

      return {
        kind: "confirmed" as const,
        confirmation: toConfirmationDto(claimed),
        deletedCount,
        alreadyGoneCount,
        totalCount: targetIds.length,
      };
    });

    if (outcome.kind === "not_found") {
      throw new NotFoundError("Confirmation not found.");
    }
    if (outcome.kind === "conflict") {
      throw conflictForStatus(outcome.status, outcome.isBulk);
    }

    return {
      confirmation: outcome.confirmation,
      deletedCount: outcome.deletedCount,
      alreadyGoneCount: outcome.alreadyGoneCount,
      totalCount: outcome.totalCount,
    };
  }

  async cancelAction(
    userId: string,
    rawId: string,
    now: Date = new Date(),
  ): Promise<CancelActionResult> {
    const id = confirmationIdSchema.parse(rawId);

    const outcome = await this.repo.runInTransaction(async (tx) => {
      const claimed = await this.repo.claimCancelled(userId, id, now, tx);

      if (!claimed) {
        const existing = await this.repo.findById(userId, id, tx);
        if (!existing) {
          return { kind: "not_found" as const };
        }
        const isBulk = existing.actionType === "BULK_DELETE_TASKS";
        if (existing.status === "PENDING" && existing.expiresAt.getTime() <= now.getTime()) {
          await this.repo.markExpiredById(userId, id, now, tx);
          return { kind: "conflict" as const, status: "EXPIRED" as const, isBulk };
        }
        return { kind: "conflict" as const, status: existing.status, isBulk };
      }

      return {
        kind: "cancelled" as const,
        confirmation: toConfirmationDto(claimed),
      };
    });

    if (outcome.kind === "not_found") {
      throw new NotFoundError("Confirmation not found.");
    }
    if (outcome.kind === "conflict") {
      throw conflictForStatus(outcome.status, outcome.isBulk);
    }

    return { confirmation: outcome.confirmation };
  }

  /**
   * Idempotent variant used by the cancelPendingAction agent tool (QA-05).
   * Returns the resolved status instead of throwing ConflictError so the tool can return
   * ok: true only for CANCELLED and distinct error codes for CONFIRMED/EXPIRED/STALE.
   */
  async cancelActionIdempotent(
    userId: string,
    rawId: string,
    now: Date = new Date(),
  ): Promise<CancelActionIdempotentResult> {
    const id = confirmationIdSchema.parse(rawId);

    const outcome = await this.repo.runInTransaction(async (tx) => {
      const claimed = await this.repo.claimCancelled(userId, id, now, tx);
      if (claimed) {
        return {
          status: "CANCELLED" as const,
          alreadyResolved: false,
          confirmation: toConfirmationDto(claimed),
        };
      }

      const existing = await this.repo.findById(userId, id, tx);
      if (!existing) {
        return null;
      }

      if (existing.status === "PENDING" && existing.expiresAt.getTime() <= now.getTime()) {
        const expired = await this.repo.markExpiredById(userId, id, now, tx);
        return {
          status: "EXPIRED" as const,
          alreadyResolved: true as const,
          confirmation: toConfirmationDto(
            expired ?? { ...existing, status: "EXPIRED", resolvedAt: now },
          ),
        };
      }

      if (existing.status === "CANCELLED") {
        return {
          status: "CANCELLED" as const,
          alreadyResolved: true as const,
          confirmation: toConfirmationDto(existing),
        };
      }

      if (existing.status === "CONFIRMED") {
        return {
          status: "CONFIRMED" as const,
          alreadyResolved: true as const,
          confirmation: toConfirmationDto(existing),
        };
      }

      if (existing.status === "STALE") {
        return {
          status: "STALE" as const,
          alreadyResolved: true as const,
          confirmation: toConfirmationDto(existing),
        };
      }

      return {
        status: "EXPIRED" as const,
        alreadyResolved: true as const,
        confirmation: toConfirmationDto(existing),
      };
    });

    if (!outcome) {
      throw new NotFoundError("Confirmation not found.");
    }

    return outcome;
  }
}

export const confirmationService = new ConfirmationService();
