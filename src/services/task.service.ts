import type { z } from "zod";
import type { TaskRow } from "@/db/schema";
import { NotFoundError } from "@/lib/errors";
import {
  taskRepository,
  type DbTransaction,
  type TaskRepository,
} from "@/repositories/task.repository";
import {
  bulkCreateTasksSchema,
  bulkDeleteTasksSchema,
  bulkUpdateTasksSchema,
  createTaskSchema,
  listTasksQuerySchema,
  taskIdSchema,
  updateTaskSchema,
  type TaskPriority,
} from "@/validation/task.schema";

export type CreateTaskServiceInput = z.input<typeof createTaskSchema>;
export type UpdateTaskServiceInput = z.input<typeof updateTaskSchema>;
export type ListTasksServiceQuery = z.input<typeof listTasksQuerySchema>;
export type BulkCreateTasksServiceInput = z.input<typeof bulkCreateTasksSchema>;
export type BulkUpdateTasksServiceInput = z.input<typeof bulkUpdateTasksSchema>;
export type BulkDeleteTasksServiceInput = z.input<typeof bulkDeleteTasksSchema>;

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  completed: boolean;
  dueDate: string | null;
  priority: TaskPriority;
  createdAt: string;
  updatedAt: string;
}

function toTaskDto(row: TaskRow): TaskDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    completed: row.completed,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    priority: row.priority,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class TaskService {
  constructor(private readonly repo: TaskRepository = taskRepository) {}

  async create(userId: string, rawInput: CreateTaskServiceInput): Promise<TaskDto> {
    const input = createTaskSchema.parse(rawInput);
    const row = await this.repo.create(userId, input);
    return toTaskDto(row);
  }

  async list(userId: string, rawQuery: ListTasksServiceQuery = {}): Promise<TaskDto[]> {
    const query = listTasksQuerySchema.parse(rawQuery);
    const rows = await this.repo.findMany(userId, query);
    return rows.map(toTaskDto);
  }

  async getById(userId: string, rawId: string): Promise<TaskDto> {
    const id = taskIdSchema.parse(rawId);
    const row = await this.repo.findById(userId, id);
    if (!row) {
      throw new NotFoundError("Task not found.");
    }
    return toTaskDto(row);
  }

  /**
   * Reads and row-locks tasks inside a transaction in deterministic id order.
   * Used by ConfirmationService to verify task snapshots before deleting.
   */
  async getByIdsForUpdate(
    userId: string,
    rawIds: string[],
    tx: DbTransaction,
  ): Promise<TaskDto[]> {
    const ids = rawIds.map((rawId) => taskIdSchema.parse(rawId));
    const rows = await this.repo.findByIdsForUpdate(userId, ids, tx);
    return rows.map(toTaskDto);
  }

  async update(userId: string, rawId: string, rawInput: UpdateTaskServiceInput): Promise<TaskDto> {
    const id = taskIdSchema.parse(rawId);
    const input = updateTaskSchema.parse(rawInput);
    const row = await this.repo.update(userId, id, input);
    if (!row) {
      throw new NotFoundError("Task not found.");
    }
    return toTaskDto(row);
  }

  async delete(userId: string, rawId: string, tx?: DbTransaction): Promise<void> {
    const id = taskIdSchema.parse(rawId);
    const deleted = await this.repo.delete(userId, id, tx);
    if (!deleted) {
      throw new NotFoundError("Task not found.");
    }
  }

  async complete(userId: string, rawId: string): Promise<TaskDto> {
    const id = taskIdSchema.parse(rawId);
    const row = await this.repo.markCompleted(userId, id);
    if (!row) {
      throw new NotFoundError("Task not found.");
    }
    return toTaskDto(row);
  }

  async getPending(userId: string, limit?: number): Promise<TaskDto[]> {
    const query = listTasksQuerySchema.parse({
      status: "pending",
      limit,
    });
    const rows = await this.repo.findMany(userId, query);
    return rows.map(toTaskDto);
  }

  async bulkCreate(userId: string, rawInput: BulkCreateTasksServiceInput): Promise<TaskDto[]> {
    const input = bulkCreateTasksSchema.parse(rawInput);
    const rows = await this.repo.bulkCreate(userId, input.items);
    return rows.map(toTaskDto);
  }

  async bulkUpdate(userId: string, rawInput: BulkUpdateTasksServiceInput): Promise<TaskDto[]> {
    const input = bulkUpdateTasksSchema.parse(rawInput);
    const rows = await this.repo.bulkUpdate(userId, input.items);
    return rows.map(toTaskDto);
  }

  /**
   * Deletes multiple tasks atomically in a single transaction.
   *
   * Safety note (FR-TOOL-007): no REST route or agent tool may call this method directly.
   * Only the Phase 6 ConfirmationService may invoke it after explicit user confirmation.
   */
  async bulkDelete(
    userId: string,
    rawInput: BulkDeleteTasksServiceInput,
    tx?: DbTransaction,
  ): Promise<TaskDto[]> {
    const input = bulkDeleteTasksSchema.parse(rawInput);
    const rows = await this.repo.bulkDelete(userId, input.ids, tx);
    return rows.map(toTaskDto);
  }
}

export const taskService = new TaskService();
