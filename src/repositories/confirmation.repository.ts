import { and, count, eq, gt, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  pendingActions,
  type PendingActionPayload,
  type PendingActionRow,
  type PendingActionType,
} from "@/db/schema";
import type { DbTransaction } from "@/repositories/task.repository";

export interface CreatePendingActionInput {
  userId: string;
  conversationId?: string | null;
  actionType: PendingActionType;
  payload: PendingActionPayload;
  expiresAt: Date;
}

export interface ConfirmationRepository {
  create(input: CreatePendingActionInput): Promise<PendingActionRow>;
  findById(userId: string, id: string, tx?: DbTransaction): Promise<PendingActionRow | null>;
  markExpiredDueForUser(userId: string, now: Date): Promise<void>;
  countActivePending(userId: string, now: Date): Promise<number>;
  markExpiredById(
    userId: string,
    id: string,
    now: Date,
    tx?: DbTransaction,
  ): Promise<PendingActionRow | null>;
  markStaleById(
    userId: string,
    id: string,
    now: Date,
    tx: DbTransaction,
  ): Promise<PendingActionRow | null>;
  claimConfirmed(
    userId: string,
    id: string,
    now: Date,
    tx: DbTransaction,
  ): Promise<PendingActionRow | null>;
  claimCancelled(
    userId: string,
    id: string,
    now: Date,
    tx: DbTransaction,
  ): Promise<PendingActionRow | null>;
  runInTransaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T>;
}

class DrizzleConfirmationRepository implements ConfirmationRepository {
  async create(input: CreatePendingActionInput): Promise<PendingActionRow> {
    const db = getDb();
    const [row] = await db
      .insert(pendingActions)
      .values({
        userId: input.userId,
        conversationId: input.conversationId ?? null,
        actionType: input.actionType,
        payload: input.payload,
        status: "PENDING",
        expiresAt: input.expiresAt,
      })
      .returning();

    return row;
  }

  async findById(
    userId: string,
    id: string,
    tx?: DbTransaction,
  ): Promise<PendingActionRow | null> {
    const executor = tx ?? getDb();
    const [row] = await executor
      .select()
      .from(pendingActions)
      .where(and(eq(pendingActions.userId, userId), eq(pendingActions.id, id)));

    return row ?? null;
  }

  async markExpiredDueForUser(userId: string, now: Date): Promise<void> {
    const db = getDb();
    await db
      .update(pendingActions)
      .set({ status: "EXPIRED", resolvedAt: now })
      .where(
        and(
          eq(pendingActions.userId, userId),
          eq(pendingActions.status, "PENDING"),
          lte(pendingActions.expiresAt, now),
        ),
      );
  }

  async countActivePending(userId: string, now: Date): Promise<number> {
    const db = getDb();
    const [result] = await db
      .select({ total: count() })
      .from(pendingActions)
      .where(
        and(
          eq(pendingActions.userId, userId),
          eq(pendingActions.status, "PENDING"),
          gt(pendingActions.expiresAt, now),
        ),
      );

    return Number(result?.total ?? 0);
  }

  async markExpiredById(
    userId: string,
    id: string,
    now: Date,
    tx?: DbTransaction,
  ): Promise<PendingActionRow | null> {
    const executor = tx ?? getDb();
    const [row] = await executor
      .update(pendingActions)
      .set({ status: "EXPIRED", resolvedAt: now })
      .where(
        and(
          eq(pendingActions.userId, userId),
          eq(pendingActions.id, id),
          eq(pendingActions.status, "PENDING"),
          lte(pendingActions.expiresAt, now),
        ),
      )
      .returning();

    return row ?? null;
  }

  async markStaleById(
    userId: string,
    id: string,
    now: Date,
    tx: DbTransaction,
  ): Promise<PendingActionRow | null> {
    const [row] = await tx
      .update(pendingActions)
      .set({ status: "STALE", resolvedAt: now })
      .where(
        and(
          eq(pendingActions.userId, userId),
          eq(pendingActions.id, id),
          eq(pendingActions.status, "PENDING"),
          gt(pendingActions.expiresAt, now),
        ),
      )
      .returning();

    return row ?? null;
  }

  async claimConfirmed(
    userId: string,
    id: string,
    now: Date,
    tx: DbTransaction,
  ): Promise<PendingActionRow | null> {
    const [row] = await tx
      .update(pendingActions)
      .set({ status: "CONFIRMED", resolvedAt: now })
      .where(
        and(
          eq(pendingActions.userId, userId),
          eq(pendingActions.id, id),
          eq(pendingActions.status, "PENDING"),
          gt(pendingActions.expiresAt, now),
        ),
      )
      .returning();

    return row ?? null;
  }

  async claimCancelled(
    userId: string,
    id: string,
    now: Date,
    tx: DbTransaction,
  ): Promise<PendingActionRow | null> {
    const [row] = await tx
      .update(pendingActions)
      .set({ status: "CANCELLED", resolvedAt: now })
      .where(
        and(
          eq(pendingActions.userId, userId),
          eq(pendingActions.id, id),
          eq(pendingActions.status, "PENDING"),
          gt(pendingActions.expiresAt, now),
        ),
      )
      .returning();

    return row ?? null;
  }

  async runInTransaction<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
    const db = getDb();
    return db.transaction(fn);
  }
}

export const confirmationRepository: ConfirmationRepository =
  new DrizzleConfirmationRepository();
