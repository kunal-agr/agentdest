import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import type { TaskRow } from "@/db/schema";
import { NotFoundError } from "@/lib/errors";
import type { TaskRepository } from "@/repositories/task.repository";
import { TaskService } from "@/services/task.service";
import { MAX_BULK_ITEMS } from "@/validation/task.schema";

const USER_ID = "user-a";
const TASK_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_TASK_ID = "22222222-2222-4222-8222-222222222222";

function makeTaskRow(overrides: Partial<TaskRow> = {}): TaskRow {
  const now = new Date("2026-12-22T12:00:00.000Z");
  return {
    id: TASK_ID,
    userId: USER_ID,
    title: "Buy milk",
    description: null,
    completed: false,
    dueDate: null,
    priority: "MEDIUM",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockRepo(): { [K in keyof TaskRepository]: ReturnType<typeof vi.fn<TaskRepository[K]>> } {
  return {
    create: vi.fn<TaskRepository["create"]>(),
    findMany: vi.fn<TaskRepository["findMany"]>(),
    findById: vi.fn<TaskRepository["findById"]>(),
    findByIdsForUpdate: vi.fn<TaskRepository["findByIdsForUpdate"]>(),
    update: vi.fn<TaskRepository["update"]>(),
    delete: vi.fn<TaskRepository["delete"]>(),
    markCompleted: vi.fn<TaskRepository["markCompleted"]>(),
    bulkCreate: vi.fn<TaskRepository["bulkCreate"]>(),
    bulkUpdate: vi.fn<TaskRepository["bulkUpdate"]>(),
    bulkDelete: vi.fn<TaskRepository["bulkDelete"]>(),
  };
}

describe("TaskService (unit)", () => {
  let repo: ReturnType<typeof createMockRepo>;
  let service: TaskService;

  beforeEach(() => {
    repo = createMockRepo();
    service = new TaskService(repo);
  });

  it("FR-TASK-001: creates a task with default MEDIUM priority and returns ISO timestamps", async () => {
    const row = makeTaskRow({ title: "Write tests", priority: "MEDIUM" });
    repo.create.mockResolvedValueOnce(row);

    const result = await service.create(USER_ID, { title: "  Write tests  " });

    expect(repo.create).toHaveBeenCalledWith(USER_ID, {
      title: "Write tests",
      priority: "MEDIUM",
    });
    expect(result).toEqual({
      id: row.id,
      title: "Write tests",
      description: null,
      completed: false,
      dueDate: null,
      priority: "MEDIUM",
      createdAt: "2026-12-22T12:00:00.000Z",
      updatedAt: "2026-12-22T12:00:00.000Z",
    });
    expect(result).not.toHaveProperty("userId");
  });

  it("FR-TASK-008: rejects invalid create payloads with ZodError", async () => {
    await expect(service.create(USER_ID, { title: "   " })).rejects.toThrow(ZodError);
    await expect(
      service.create(USER_ID, { title: "Bad date", dueDate: "not-a-date" }),
    ).rejects.toThrow(ZodError);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it("FR-TASK-002: lists tasks with default query options", async () => {
    repo.findMany.mockResolvedValueOnce([makeTaskRow()]);

    const tasks = await service.list(USER_ID);

    expect(repo.findMany).toHaveBeenCalledWith(USER_ID, {
      status: "all",
      sortBy: "createdAt",
      sortOrder: "desc",
    });
    expect(tasks).toHaveLength(1);
  });

  it("FR-TASK-003: returns task by id or throws NotFoundError", async () => {
    repo.findById.mockResolvedValueOnce(makeTaskRow());
    const found = await service.getById(USER_ID, TASK_ID);
    expect(found.id).toBe(TASK_ID);

    repo.findById.mockResolvedValueOnce(null);
    await expect(service.getById(USER_ID, OTHER_TASK_ID)).rejects.toThrow(NotFoundError);

    await expect(service.getById(USER_ID, "not-a-uuid")).rejects.toThrow(ZodError);
  });

  it("FR-TASK-004: updates partial fields and rejects empty update body", async () => {
    const updated = makeTaskRow({
      priority: "HIGH",
      updatedAt: new Date("2026-12-22T12:05:00.000Z"),
    });
    repo.update.mockResolvedValueOnce(updated);

    const result = await service.update(USER_ID, TASK_ID, { priority: "HIGH" });
    expect(repo.update).toHaveBeenCalledWith(USER_ID, TASK_ID, { priority: "HIGH" });
    expect(result.priority).toBe("HIGH");
    expect(result.updatedAt).toBe("2026-12-22T12:05:00.000Z");

    await expect(service.update(USER_ID, TASK_ID, {})).rejects.toThrow(ZodError);

    repo.update.mockResolvedValueOnce(null);
    await expect(service.update(USER_ID, OTHER_TASK_ID, { title: "Missing" })).rejects.toThrow(
      NotFoundError,
    );
  });

  it("FR-TASK-005: deletes an existing task or throws NotFoundError", async () => {
    repo.delete.mockResolvedValueOnce(makeTaskRow());
    await expect(service.delete(USER_ID, TASK_ID)).resolves.toBeUndefined();

    repo.delete.mockResolvedValueOnce(null);
    await expect(service.delete(USER_ID, OTHER_TASK_ID)).rejects.toThrow(NotFoundError);
  });

  it("FR-TASK-006: completes a task idempotently or throws NotFoundError", async () => {
    repo.markCompleted.mockResolvedValueOnce(makeTaskRow({ completed: true }));
    const first = await service.complete(USER_ID, TASK_ID);
    expect(first.completed).toBe(true);

    repo.markCompleted.mockResolvedValueOnce(makeTaskRow({ completed: true }));
    const second = await service.complete(USER_ID, TASK_ID);
    expect(second.completed).toBe(true);

    repo.markCompleted.mockResolvedValueOnce(null);
    await expect(service.complete(USER_ID, OTHER_TASK_ID)).rejects.toThrow(NotFoundError);
  });

  it("FR-TASK-007: getPending filters to pending status and optional limit", async () => {
    repo.findMany.mockResolvedValueOnce([makeTaskRow({ completed: false })]);

    const pending = await service.getPending(USER_ID, 5);

    expect(repo.findMany).toHaveBeenCalledWith(USER_ID, {
      status: "pending",
      sortBy: "createdAt",
      sortOrder: "desc",
      limit: 5,
    });
    expect(pending).toHaveLength(1);
  });

  it("FR-TOOL-005 / FR-TOOL-006: validates bulk limits (max 50) and delegates to repo", async () => {
    const tooManyCreates = Array.from({ length: MAX_BULK_ITEMS + 1 }, (_, idx) => ({
      title: `Task ${idx + 1}`,
    }));
    await expect(service.bulkCreate(USER_ID, { items: tooManyCreates })).rejects.toThrow(ZodError);
    await expect(service.bulkCreate(USER_ID, { items: [] })).rejects.toThrow(ZodError);

    const tooManyUpdates = Array.from({ length: MAX_BULK_ITEMS + 1 }, () => ({
      id: TASK_ID,
      completed: true,
    }));
    await expect(service.bulkUpdate(USER_ID, { items: tooManyUpdates })).rejects.toThrow(ZodError);
    await expect(service.bulkUpdate(USER_ID, { items: [{ id: TASK_ID }] })).rejects.toThrow(
      ZodError,
    );

    const tooManyDeletes = Array.from({ length: MAX_BULK_ITEMS + 1 }, () => TASK_ID);
    await expect(service.bulkDelete(USER_ID, { ids: tooManyDeletes })).rejects.toThrow(ZodError);

    repo.bulkCreate.mockResolvedValueOnce([makeTaskRow({ title: "A" })]);
    const created = await service.bulkCreate(USER_ID, { items: [{ title: "A" }] });
    expect(created).toHaveLength(1);
    expect(repo.bulkCreate).toHaveBeenCalledTimes(1);

    repo.bulkUpdate.mockResolvedValueOnce([makeTaskRow({ completed: true })]);
    const updated = await service.bulkUpdate(USER_ID, {
      items: [{ id: TASK_ID, completed: true }],
    });
    expect(updated[0]?.completed).toBe(true);
    expect(repo.bulkUpdate).toHaveBeenCalledTimes(1);

    repo.bulkDelete.mockResolvedValueOnce([makeTaskRow()]);
    const deleted = await service.bulkDelete(USER_ID, { ids: [TASK_ID] });
    expect(deleted).toHaveLength(1);
    expect(repo.bulkDelete).toHaveBeenCalledTimes(1);
  });
});
