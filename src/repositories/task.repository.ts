import { and, asc, desc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { getDb, type Database } from "@/db/client";
import { tasks, type TaskRow } from "@/db/schema";
import { NotFoundError } from "@/lib/errors";
import type {
  BulkUpdateTaskItem,
  CreateTaskInput,
  ListTasksQuery,
  UpdateTaskInput,
} from "@/validation/task.schema";

export type DbTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface TaskRepository {
  create(userId: string, input: CreateTaskInput): Promise<TaskRow>;
  findMany(userId: string, query: ListTasksQuery): Promise<TaskRow[]>;
  findById(userId: string, id: string): Promise<TaskRow | null>;
  findByIdsForUpdate(userId: string, ids: string[], tx: DbTransaction): Promise<TaskRow[]>;
  update(userId: string, id: string, input: UpdateTaskInput): Promise<TaskRow | null>;
  delete(userId: string, id: string, tx?: DbTransaction): Promise<TaskRow | null>;
  markCompleted(userId: string, id: string): Promise<TaskRow | null>;
  bulkCreate(userId: string, items: CreateTaskInput[]): Promise<TaskRow[]>;
  bulkUpdate(userId: string, items: BulkUpdateTaskItem[]): Promise<TaskRow[]>;
  bulkDelete(userId: string, ids: string[], tx?: DbTransaction): Promise<TaskRow[]>;
}

/**
 * Escapes SQL LIKE/ILIKE wildcard characters so user search terms match literally.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function buildUpdateSet(input: UpdateTaskInput): Partial<typeof tasks.$inferInsert> {
  const updates: Partial<typeof tasks.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.title !== undefined) {
    updates.title = input.title;
  }
  if (input.description !== undefined) {
    updates.description = input.description;
  }
  if (input.dueDate !== undefined) {
    updates.dueDate = input.dueDate === null ? null : new Date(input.dueDate);
  }
  if (input.priority !== undefined) {
    updates.priority = input.priority;
  }
  if (input.completed !== undefined) {
    updates.completed = input.completed;
  }

  return updates;
}

function buildOrderBy(sortBy: ListTasksQuery["sortBy"], sortOrder: ListTasksQuery["sortOrder"]) {
  if (sortBy === "dueDate") {
    const dueOrder =
      sortOrder === "asc"
        ? sql`${tasks.dueDate} ASC NULLS LAST`
        : sql`${tasks.dueDate} DESC NULLS LAST`;
    return [dueOrder, desc(tasks.createdAt)];
  }

  if (sortBy === "priority") {
    // Explicit LOW < MEDIUM < HIGH rank matching the task_priority enum declaration order.
    const priorityRank = sql`CASE ${tasks.priority} WHEN 'LOW' THEN 1 WHEN 'MEDIUM' THEN 2 WHEN 'HIGH' THEN 3 END`;
    return [sortOrder === "asc" ? asc(priorityRank) : desc(priorityRank), desc(tasks.createdAt)];
  }

  return [sortOrder === "asc" ? asc(tasks.createdAt) : desc(tasks.createdAt)];
}

function buildWhereConditions(userId: string, query: ListTasksQuery): SQL[] {
  const conditions: SQL[] = [eq(tasks.userId, userId)];

  if (query.status === "pending") {
    conditions.push(eq(tasks.completed, false));
  } else if (query.status === "completed") {
    conditions.push(eq(tasks.completed, true));
  }

  if (query.priority !== undefined) {
    conditions.push(eq(tasks.priority, query.priority));
  }

  if (query.dueAfter !== undefined) {
    conditions.push(gte(tasks.dueDate, new Date(query.dueAfter)));
  }

  if (query.dueBefore !== undefined) {
    conditions.push(lte(tasks.dueDate, new Date(query.dueBefore)));
  }

  if (query.q !== undefined && query.q.length > 0) {
    const pattern = `%${escapeLikePattern(query.q)}%`;
    const titleMatch = sql`${tasks.title} ILIKE ${pattern} ESCAPE '\\'`;
    const descriptionMatch = sql`${tasks.description} ILIKE ${pattern} ESCAPE '\\'`;
    const searchCondition = or(titleMatch, descriptionMatch);
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  return conditions;
}

export class DrizzleTaskRepository implements TaskRepository {
  async create(userId: string, input: CreateTaskInput): Promise<TaskRow> {
    const db = getDb();
    const [row] = await db
      .insert(tasks)
      .values({
        userId,
        title: input.title,
        description: input.description ?? null,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        priority: input.priority,
        completed: false,
      })
      .returning();

    return row;
  }

  async findMany(userId: string, query: ListTasksQuery): Promise<TaskRow[]> {
    const db = getDb();
    const conditions = buildWhereConditions(userId, query);
    const orderBy = buildOrderBy(query.sortBy, query.sortOrder);

    const baseQuery = db
      .select()
      .from(tasks)
      .where(and(...conditions))
      .orderBy(...orderBy);

    if (query.limit !== undefined) {
      return baseQuery.limit(query.limit);
    }

    return baseQuery;
  }

  async findById(userId: string, id: string): Promise<TaskRow | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.id, id)))
      .limit(1);

    return row ?? null;
  }

  /**
   * Locks matching task rows inside a transaction in deterministic UUID order (ORDER BY id ASC)
   * to avoid deadlocks between concurrent bulk operations (e.g. confirm vs update/bulkDelete).
   */
  async findByIdsForUpdate(userId: string, ids: string[], tx: DbTransaction): Promise<TaskRow[]> {
    if (ids.length === 0) {
      return [];
    }
    const sortedUniqueIds = Array.from(new Set(ids)).sort();
    return tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), inArray(tasks.id, sortedUniqueIds)))
      .orderBy(asc(tasks.id))
      .for("update");
  }

  async update(userId: string, id: string, input: UpdateTaskInput): Promise<TaskRow | null> {
    const db = getDb();
    const [row] = await db
      .update(tasks)
      .set(buildUpdateSet(input))
      .where(and(eq(tasks.userId, userId), eq(tasks.id, id)))
      .returning();

    return row ?? null;
  }

  async delete(userId: string, id: string, tx?: DbTransaction): Promise<TaskRow | null> {
    const executor = tx ?? getDb();
    const [row] = await executor
      .delete(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.id, id)))
      .returning();

    return row ?? null;
  }

  async markCompleted(userId: string, id: string): Promise<TaskRow | null> {
    const db = getDb();
    const [row] = await db
      .update(tasks)
      .set({ completed: true, updatedAt: new Date() })
      .where(and(eq(tasks.userId, userId), eq(tasks.id, id)))
      .returning();

    return row ?? null;
  }

  async bulkCreate(userId: string, items: CreateTaskInput[]): Promise<TaskRow[]> {
    const db = getDb();
    return db.transaction(async (tx) => {
      return tx
        .insert(tasks)
        .values(
          items.map((item) => ({
            userId,
            title: item.title,
            description: item.description ?? null,
            dueDate: item.dueDate ? new Date(item.dueDate) : null,
            priority: item.priority,
            completed: false,
          })),
        )
        .returning();
    });
  }

  async bulkUpdate(userId: string, items: BulkUpdateTaskItem[]): Promise<TaskRow[]> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const updatedRows: TaskRow[] = [];

      for (const item of items) {
        const { id, ...fields } = item;
        const [row] = await tx
          .update(tasks)
          .set(buildUpdateSet(fields))
          .where(and(eq(tasks.userId, userId), eq(tasks.id, id)))
          .returning();

        if (!row) {
          throw new NotFoundError(`Task not found: ${id}`);
        }

        updatedRows.push(row);
      }

      return updatedRows;
    });
  }

  async bulkDelete(userId: string, ids: string[], tx?: DbTransaction): Promise<TaskRow[]> {
    if (tx) {
      return tx
        .delete(tasks)
        .where(and(eq(tasks.userId, userId), inArray(tasks.id, ids)))
        .returning();
    }
    const db = getDb();
    return db.transaction(async (innerTx) => {
      return innerTx
        .delete(tasks)
        .where(and(eq(tasks.userId, userId), inArray(tasks.id, ids)))
        .returning();
    });
  }
}

export const taskRepository: TaskRepository = new DrizzleTaskRepository();
