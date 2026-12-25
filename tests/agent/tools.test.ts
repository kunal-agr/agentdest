import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AgentContext } from "@/agent/context";
import type { ToolResult } from "@/agent/result";
import { buildTaskTools, TASK_TOOL_NAMES } from "@/agent/tools";
import { ConflictError, NotFoundError } from "@/lib/errors";
import type { ConfirmationService } from "@/services/confirmation.service";
import type { TaskDto, TaskService } from "@/services/task.service";

const USER_ID = "user-agent-1";
const ID_1 = "11111111-1111-4111-8111-111111111111";
const ID_2 = "22222222-2222-4222-8222-222222222222";
const ID_3 = "33333333-3333-4333-8333-333333333333";

const ctx: AgentContext = {
  userId: USER_ID,
  conversationId: "conv-1",
  now: new Date("2026-12-23T07:00:00.000Z"),
  timezone: "Asia/Kolkata",
};

const execOptions = {
  toolCallId: "tc-1",
  messages: [],
  context: {},
};

async function execTool<TInput, TOutput>(
  toolDef: { execute?: (input: TInput, options: typeof execOptions) => ToolResult<TOutput> | AsyncIterable<ToolResult<TOutput>> | PromiseLike<ToolResult<TOutput>> },
  input: TInput,
): Promise<ToolResult<TOutput>> {
  const result = await toolDef.execute!(input, execOptions);
  if (typeof result === "object" && result !== null && Symbol.asyncIterator in result) {
    throw new Error("Expected non-streaming tool result");
  }
  return result as ToolResult<TOutput>;
}

function makeTask(overrides: Partial<TaskDto> = {}): TaskDto {
  return {
    id: ID_1,
    title: "Buy milk",
    description: null,
    completed: false,
    dueDate: "2026-12-24T11:30:00.000Z",
    priority: "MEDIUM",
    createdAt: "2026-12-23T07:00:00.000Z",
    updatedAt: "2026-12-23T07:00:00.000Z",
    ...overrides,
  };
}

function createMockService(): TaskService {
  return {
    create: vi.fn(),
    list: vi.fn(),
    getById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    complete: vi.fn(),
    getPending: vi.fn(),
    bulkCreate: vi.fn(),
    bulkUpdate: vi.fn(),
    bulkDelete: vi.fn(),
  } as unknown as TaskService;
}

describe("Agent tools registry and security invariants", () => {
  it("exposes exactly the 11 tools listed in SRS section 4.4 and NO confirm tool (FR-AGENT-002, FR-TOOL-008)", () => {
    const tools = buildTaskTools(ctx, createMockService());
    const names = Object.keys(tools).sort();
    expect(names).toEqual([...TASK_TOOL_NAMES].sort());
    expect(TASK_TOOL_NAMES).toHaveLength(11);
    expect(names).toContain("cancelPendingAction");
    expect(names.some((name) => /confirm/i.test(name))).toBe(false);
  });

  it("never exposes userId in any tool input schema (FR-AGENT-007)", () => {
    const tools = buildTaskTools(ctx, createMockService());

    for (const [name, toolDef] of Object.entries(tools)) {
      const schema = toolDef.inputSchema;
      if (schema instanceof z.ZodObject) {
        const keys = Object.keys(schema.shape);
        expect(keys, `Tool ${name} schema must not include userId`).not.toContain("userId");
      }
      const json = JSON.stringify(z.toJSONSchema(schema as z.ZodTypeAny));
      expect(json, `Tool ${name} JSON schema must not reference userId`).not.toContain('"userId"');
    }
  });

  it("never imports repositories or db in src/agent/tools (FR-TOOL-003)", () => {
    const toolsDir = path.resolve(process.cwd(), "src/agent/tools");
    const files = fs.readdirSync(toolsDir).filter((file) => file.endsWith(".ts"));
    expect(files.length).toBeGreaterThanOrEqual(11);

    for (const file of files) {
      const content = fs.readFileSync(path.join(toolsDir, file), "utf8");
      expect(content, `${file} must not import repositories`).not.toMatch(
        /from\s+["'](?:@\/repositories|\.\.\/.*repositories)/,
      );
      expect(content, `${file} must not import db`).not.toMatch(
        /from\s+["'](?:@\/db|\.\.\/.*db)/,
      );
    }
  });
});

describe("createTask (FR-TOOL-001, FR-TOOL-002, FR-SAFE-005, FR-SAFE-006)", () => {
  it("creates a task using ctx.userId and returns ok envelope", async () => {
    const service = createMockService();
    const created = makeTask();
    vi.mocked(service.create).mockResolvedValue(created);
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.createTask, {
      title: "Buy milk",
      priority: "HIGH",
      dueDate: "2026-12-24T11:30:00.000Z",
    });

    expect(service.create).toHaveBeenCalledWith(USER_ID, {
      title: "Buy milk",
      priority: "HIGH",
      dueDate: "2026-12-24T11:30:00.000Z",
    });
    expect(result).toEqual({ ok: true, data: created });
  });

  it("returns VALIDATION_ERROR naming offending field and skips service on invalid args", async () => {
    const service = createMockService();
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.createTask, { title: "   ", priority: "MEDIUM" });

    expect(service.create).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_ERROR");
      expect(result.error.message).toContain("title");
    }
  });

  it("maps unexpected errors to generic INTERNAL without leaking details (FR-SAFE-005)", async () => {
    const service = createMockService();
    vi.mocked(service.create).mockRejectedValue(new Error("postgres://secret@host/db password=xyz"));
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.createTask, { title: "Buy milk", priority: "MEDIUM" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INTERNAL");
      expect(result.error.message).not.toContain("secret");
      expect(result.error.message).not.toContain("postgres");
    }
  });
});

describe("getAllTasks and getPendingTasks (FR-TOOL-001, FR-SAFE-006)", () => {
  it("getAllTasks applies default limit 50, maps search->q, and reports total when not truncated", async () => {
    const service = createMockService();
    const tasks = [makeTask()];
    vi.mocked(service.list).mockResolvedValue(tasks);
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.getAllTasks, {
      status: "pending",
      search: "milk",
      limit: 50,
    });

    expect(service.list).toHaveBeenCalledWith(USER_ID, {
      status: "pending",
      priority: undefined,
      dueBefore: undefined,
      dueAfter: undefined,
      q: "milk",
      limit: 51,
    });
    expect(result).toEqual({
      ok: true,
      data: { tasks, count: 1, limit: 50, truncated: false, total: 1 },
    });
  });

  it("getAllTasks marks truncated:true and slices when limit+1 rows come back", async () => {
    const service = createMockService();
    const rows = Array.from({ length: 3 }, (_, i) => makeTask({ id: `id-${i}`, title: `T${i}` }));
    vi.mocked(service.list).mockResolvedValue(rows);
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.getAllTasks, { status: "all", limit: 2 });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.tasks).toHaveLength(2);
      expect(result.data.count).toBe(2);
      expect(result.data.truncated).toBe(true);
      expect("total" in result.data).toBe(false);
    }
  });

  it("getAllTasks rejects limit > 100 and marks truncated conservatively at limit 100", async () => {
    const service = createMockService();
    const tools = buildTaskTools(ctx, service);

    const invalid = await execTool(tools.getAllTasks, { status: "all", limit: 101 });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.error.code).toBe("VALIDATION_ERROR");
      expect(invalid.error.message).toContain("limit");
    }

    const hundred = Array.from({ length: 100 }, (_, i) => makeTask({ id: `id-${i}` }));
    vi.mocked(service.list).mockResolvedValue(hundred);
    const atMax = await execTool(tools.getAllTasks, { status: "all", limit: 100 });
    expect(atMax.ok).toBe(true);
    if (atMax.ok) {
      expect(atMax.data.truncated).toBe(true);
      expect(atMax.data.tasks).toHaveLength(100);
    }
  });

  it("getPendingTasks returns truncated flag and total when not truncated", async () => {
    const service = createMockService();
    vi.mocked(service.getPending).mockResolvedValue([makeTask(), makeTask({ id: ID_2 })]);
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.getPendingTasks, { limit: 50 });
    expect(service.getPending).toHaveBeenCalledWith(USER_ID, 51);
    expect(result).toEqual({
      ok: true,
      data: { tasks: [makeTask(), makeTask({ id: ID_2 })], count: 2, limit: 50, truncated: false, total: 2 },
    });
  });

  it("getPendingTasks rejects limit > 100", async () => {
    const service = createMockService();
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.getPendingTasks, { limit: 101 });
    expect(service.getPending).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_ERROR");
      expect(result.error.message).toContain("limit");
    }
  });
});

describe("getTaskById, completeTask, updateTask (FR-TOOL-001, FR-TOOL-002, FR-SAFE-006)", () => {
  it("getTaskById handles success, NOT_FOUND (naming id), and invalid UUID", async () => {
    const service = createMockService();
    const task = makeTask();
    vi.mocked(service.getById).mockResolvedValueOnce(task);
    vi.mocked(service.getById).mockRejectedValueOnce(new NotFoundError("Task not found."));
    const tools = buildTaskTools(ctx, service);

    expect(await execTool(tools.getTaskById, { id: ID_1 })).toEqual({ ok: true, data: task });

    const missing = await execTool(tools.getTaskById, { id: ID_2 });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
      expect(missing.error.message).toContain(ID_2);
    }

    const bad = await execTool(tools.getTaskById, { id: "not-a-uuid" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("VALIDATION_ERROR");
      expect(bad.error.message).toContain("id");
    }
  });

  it("completeTask handles success, NOT_FOUND (naming id), and invalid UUID", async () => {
    const service = createMockService();
    const completed = makeTask({ completed: true });
    vi.mocked(service.complete).mockResolvedValueOnce(completed);
    vi.mocked(service.complete).mockRejectedValueOnce(new NotFoundError("Task not found."));
    const tools = buildTaskTools(ctx, service);

    expect(await execTool(tools.completeTask, { id: ID_1 })).toEqual({
      ok: true,
      data: completed,
    });

    const missing = await execTool(tools.completeTask, { id: ID_2 });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
      expect(missing.error.message).toContain(ID_2);
    }

    const bad = await execTool(tools.completeTask, { id: "bad" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("VALIDATION_ERROR");
      expect(bad.error.message).toContain("id");
    }
  });

  it("updateTask clears dueDate with null, requires at least one field besides id, and handles NOT_FOUND", async () => {
    const service = createMockService();
    const updated = makeTask({ dueDate: null });
    vi.mocked(service.update).mockResolvedValueOnce(updated);
    vi.mocked(service.update).mockRejectedValueOnce(new NotFoundError("Task not found."));
    const tools = buildTaskTools(ctx, service);

    const okRes = await execTool(tools.updateTask, { id: ID_1, dueDate: null });
    expect(service.update).toHaveBeenCalledWith(USER_ID, ID_1, { dueDate: null });
    expect(okRes).toEqual({ ok: true, data: updated });

    const missing = await execTool(tools.updateTask, { id: ID_2, title: "New" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
      expect(missing.error.message).toContain(ID_2);
    }

    const emptyPatch = await execTool(tools.updateTask, { id: ID_1 });
    expect(service.update).toHaveBeenCalledTimes(2);
    expect(emptyPatch.ok).toBe(false);
    if (!emptyPatch.ok) {
      expect(emptyPatch.error.code).toBe("VALIDATION_ERROR");
      expect(emptyPatch.error.message).toContain("At least one field");
    }
  });
});

const CONFIRMATION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CONVERSATION_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function createMockConfirmationService(): ConfirmationService {
  return {
    createDeleteTaskConfirmation: vi.fn(async (input) => ({
      id: CONFIRMATION_ID,
      conversationId: input.conversationId ?? null,
      actionType: "DELETE_TASK" as const,
      payload: { taskId: input.taskId, title: input.title },
      status: "PENDING" as const,
      createdAt: "2026-12-23T12:00:00.000Z",
      expiresAt: "2026-12-23T12:10:00.000Z",
      resolvedAt: null,
    })),
    createBulkDeleteTasksConfirmation: vi.fn(async (input) => ({
      id: CONFIRMATION_ID,
      conversationId: input.conversationId ?? null,
      actionType: "BULK_DELETE_TASKS" as const,
      payload: { items: input.items },
      status: "PENDING" as const,
      createdAt: "2026-12-23T12:00:00.000Z",
      expiresAt: "2026-12-23T12:10:00.000Z",
      resolvedAt: null,
    })),
    getConfirmation: vi.fn(),
    confirmAction: vi.fn(),
    cancelAction: vi.fn(),
    cancelActionIdempotent: vi.fn(),
  } as unknown as ConfirmationService;
}

describe("deleteTask and bulkDeleteTasks confirmation creation (FR-TOOL-007, FR-SAFE-001, FR-SAFE-002)", () => {
  it("deleteTask creates a pending action with conversationId, returns confirmation_required, and never calls service.delete", async () => {
    const service = createMockService();
    const confirmations = createMockConfirmationService();
    vi.mocked(service.getById).mockResolvedValueOnce(makeTask({ id: ID_1, title: "Pay rent" }));
    const tools = buildTaskTools({ ...ctx, conversationId: CONVERSATION_ID }, service, confirmations);

    const result = await execTool(tools.deleteTask, { id: ID_1 });
    expect(service.delete).not.toHaveBeenCalled();
    expect(confirmations.createDeleteTaskConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ctx.userId,
        conversationId: CONVERSATION_ID,
        taskId: ID_1,
        title: "Pay rent",
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.status).toBe("confirmation_required");
      expect(result.data.confirmationId).toBe(CONFIRMATION_ID);
      expect(result.data.actionType).toBe("DELETE_TASK");
      expect(result.data.taskId).toBe(ID_1);
      expect(result.data.summary).toContain("NOT been deleted");
    }
  });

  it("deleteTask returns ok:false CONFLICT when the per-user pending cap is reached", async () => {
    const service = createMockService();
    const confirmations = createMockConfirmationService();
    vi.mocked(service.getById).mockResolvedValueOnce(makeTask({ id: ID_1, title: "Pay rent" }));
    vi.mocked(confirmations.createDeleteTaskConfirmation).mockRejectedValueOnce(
      new ConflictError(
        "You already have 20 pending deletion confirmations. Please confirm or cancel some before creating more.",
      ),
    );
    const tools = buildTaskTools(ctx, service, confirmations);

    const result = await execTool(tools.deleteTask, { id: ID_1 });
    expect(service.delete).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("CONFLICT");
      expect(result.error.message).toMatch(/20 pending deletion confirmations/i);
    }
  });

  it("deleteTask returns NOT_FOUND naming id when missing and VALIDATION_ERROR on invalid UUID", async () => {
    const service = createMockService();
    const confirmations = createMockConfirmationService();
    vi.mocked(service.getById).mockRejectedValueOnce(new NotFoundError("Task not found."));
    const tools = buildTaskTools(ctx, service, confirmations);

    const missing = await execTool(tools.deleteTask, { id: ID_2 });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
      expect(missing.error.message).toContain(ID_2);
    }

    const bad = await execTool(tools.deleteTask, { id: "invalid" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("VALIDATION_ERROR");
      expect(bad.error.message).toContain("id");
    }
    expect(service.delete).not.toHaveBeenCalled();
    expect(confirmations.createDeleteTaskConfirmation).not.toHaveBeenCalled();
  });

  it("bulkDeleteTasks deduplicates ids, creates ONE pending action with conversationId, and never calls service.bulkDelete", async () => {
    const service = createMockService();
    const confirmations = createMockConfirmationService();
    vi.mocked(service.getById).mockImplementation(async (_uid, id) =>
      makeTask({ id, title: id === ID_1 ? "Task 1" : "Task 2" }),
    );
    const tools = buildTaskTools({ ...ctx, conversationId: CONVERSATION_ID }, service, confirmations);

    const result = await execTool(tools.bulkDeleteTasks, { ids: [ID_1, ID_2, ID_1] });

    expect(service.bulkDelete).not.toHaveBeenCalled();
    expect(service.getById).toHaveBeenCalledTimes(2);
    expect(confirmations.createBulkDeleteTasksConfirmation).toHaveBeenCalledTimes(1);
    expect(confirmations.createBulkDeleteTasksConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ctx.userId,
        conversationId: CONVERSATION_ID,
        items: [
          {
            id: ID_1,
            title: "Task 1",
            dueDate: "2026-12-24T11:30:00.000Z",
            completed: false,
            updatedAt: "2026-12-23T07:00:00.000Z",
          },
          {
            id: ID_2,
            title: "Task 2",
            dueDate: "2026-12-24T11:30:00.000Z",
            completed: false,
            updatedAt: "2026-12-23T07:00:00.000Z",
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.status).toBe("confirmation_required");
      expect(result.data.confirmationId).toBe(CONFIRMATION_ID);
      expect(result.data.actionType).toBe("BULK_DELETE_TASKS");
      expect(result.data.count).toBe(2);
      expect(result.data.items).toEqual([
        {
          id: ID_1,
          title: "Task 1",
          dueDate: "2026-12-24T11:30:00.000Z",
          completed: false,
          updatedAt: "2026-12-23T07:00:00.000Z",
        },
        {
          id: ID_2,
          title: "Task 2",
          dueDate: "2026-12-24T11:30:00.000Z",
          completed: false,
          updatedAt: "2026-12-23T07:00:00.000Z",
        },
      ]);
      expect(result.data.summary).toContain("NOT been deleted");
    }
  });

  it("bulkDeleteTasks returns NOT_FOUND listing all missing ids with no partial result", async () => {
    const service = createMockService();
    const confirmations = createMockConfirmationService();
    vi.mocked(service.getById).mockImplementation(async (_uid, id) => {
      if (id === ID_1) return makeTask({ id: ID_1 });
      throw new NotFoundError("Task not found.");
    });
    const tools = buildTaskTools(ctx, service, confirmations);

    const result = await execTool(tools.bulkDeleteTasks, { ids: [ID_1, ID_2, ID_3] });

    expect(service.bulkDelete).not.toHaveBeenCalled();
    expect(confirmations.createBulkDeleteTasksConfirmation).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("NOT_FOUND");
      expect(result.error.message).toContain(ID_2);
      expect(result.error.message).toContain(ID_3);
      expect(result.error.message).not.toContain(ID_1);
    }
  });

  it("bulkDeleteTasks rejects > 50 items (FR-TOOL-005)", async () => {
    const service = createMockService();
    const confirmations = createMockConfirmationService();
    const tools = buildTaskTools(ctx, service, confirmations);
    const ids = Array.from({ length: 51 }, () => ID_1);

    const result = await execTool(tools.bulkDeleteTasks, { ids });
    expect(service.getById).not.toHaveBeenCalled();
    expect(service.bulkDelete).not.toHaveBeenCalled();
    expect(confirmations.createBulkDeleteTasksConfirmation).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_ERROR");
      expect(result.error.message).toContain("ids");
    }
  });
  it("cancelPendingAction is idempotent for CANCELLED and returns ok:false for CONFIRMED/EXPIRED/NOT_FOUND (FR-TOOL-008, QA-05)", async () => {
    const service = createMockService();
    const confirmations = createMockConfirmationService();
    const baseDto = {
      id: CONFIRMATION_ID,
      conversationId: CONVERSATION_ID,
      actionType: "DELETE_TASK" as const,
      payload: { taskId: ID_1, title: "Pay rent" },
      createdAt: "2026-12-23T12:00:00.000Z",
      expiresAt: "2026-12-23T12:10:00.000Z",
      resolvedAt: "2026-12-23T12:01:00.000Z",
    };

    const tools = buildTaskTools(ctx, service, confirmations);

    // 1. Newly cancelled -> ok: true, alreadyResolved: false
    vi.mocked(confirmations.cancelActionIdempotent).mockResolvedValueOnce({
      status: "CANCELLED",
      alreadyResolved: false,
      confirmation: { ...baseDto, status: "CANCELLED" },
    });
    const okRes = await execTool(tools.cancelPendingAction, { confirmationId: CONFIRMATION_ID });
    expect(service.delete).not.toHaveBeenCalled();
    expect(confirmations.cancelActionIdempotent).toHaveBeenCalledWith(
      ctx.userId,
      CONFIRMATION_ID,
      ctx.now,
    );
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.data.status).toBe("CANCELLED");
      expect(okRes.data.alreadyResolved).toBe(false);
      expect(okRes.data.confirmationId).toBe(CONFIRMATION_ID);
    }

    // 2. Already cancelled -> ok: true, alreadyResolved: true (idempotent)
    vi.mocked(confirmations.cancelActionIdempotent).mockResolvedValueOnce({
      status: "CANCELLED",
      alreadyResolved: true,
      confirmation: { ...baseDto, status: "CANCELLED" },
    });
    const alreadyCancelled = await execTool(tools.cancelPendingAction, {
      confirmationId: CONFIRMATION_ID,
    });
    expect(alreadyCancelled.ok).toBe(true);
    if (alreadyCancelled.ok) {
      expect(alreadyCancelled.data.status).toBe("CANCELLED");
      expect(alreadyCancelled.data.alreadyResolved).toBe(true);
      expect(alreadyCancelled.data.summary).toContain("already cancelled");
    }

    // 3. Already confirmed -> ok: false, ALREADY_CONFIRMED
    vi.mocked(confirmations.cancelActionIdempotent).mockResolvedValueOnce({
      status: "CONFIRMED",
      alreadyResolved: true,
      confirmation: { ...baseDto, status: "CONFIRMED" },
    });
    const alreadyConfirmed = await execTool(tools.cancelPendingAction, {
      confirmationId: CONFIRMATION_ID,
    });
    expect(alreadyConfirmed.ok).toBe(false);
    if (!alreadyConfirmed.ok) {
      expect(alreadyConfirmed.error.code).toBe("ALREADY_CONFIRMED");
      expect(alreadyConfirmed.error.message).toMatch(/already confirmed/i);
    }

    // 4. Expired -> ok: false, CONFIRMATION_EXPIRED
    vi.mocked(confirmations.cancelActionIdempotent).mockResolvedValueOnce({
      status: "EXPIRED",
      alreadyResolved: true,
      confirmation: { ...baseDto, status: "EXPIRED" },
    });
    const expired = await execTool(tools.cancelPendingAction, {
      confirmationId: CONFIRMATION_ID,
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.error.code).toBe("CONFIRMATION_EXPIRED");
      expect(expired.error.message).toMatch(/expired/i);
    }

    // 4b. Already STALE -> ok: false, CONFIRMATION_STALE
    vi.mocked(confirmations.cancelActionIdempotent).mockResolvedValueOnce({
      status: "STALE",
      alreadyResolved: true,
      confirmation: { ...baseDto, status: "STALE" },
    });
    const stale = await execTool(tools.cancelPendingAction, {
      confirmationId: CONFIRMATION_ID,
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.error.code).toBe("CONFIRMATION_STALE");
      expect(stale.error.message).toMatch(/changed/i);
    }

    // 5. Missing -> ok: false, NOT_FOUND
    vi.mocked(confirmations.cancelActionIdempotent).mockRejectedValueOnce(
      new NotFoundError("Confirmation not found."),
    );
    const missing = await execTool(tools.cancelPendingAction, { confirmationId: CONFIRMATION_ID });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
    }

    // 6. Invalid UUID -> ok: false, VALIDATION_ERROR
    const bad = await execTool(tools.cancelPendingAction, { confirmationId: "not-a-uuid" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("VALIDATION_ERROR");
    }
  });
});

describe("bulkCreateTasks and bulkUpdateTasks (FR-TOOL-005, FR-SAFE-006)", () => {
  it("bulkCreateTasks creates tasks and rejects > 50 items", async () => {
    const service = createMockService();
    const created = [makeTask({ id: ID_1 }), makeTask({ id: ID_2 })];
    vi.mocked(service.bulkCreate).mockResolvedValueOnce(created);
    const tools = buildTaskTools(ctx, service);

    const okRes = await execTool(tools.bulkCreateTasks, {
      items: [
        { title: "One", priority: "LOW" },
        { title: "Two", priority: "HIGH" },
      ],
    });
    expect(okRes).toEqual({ ok: true, data: { tasks: created, count: 2 } });

    const tooMany = Array.from({ length: 51 }, (_, i) => ({
      title: `Task ${i}`,
      priority: "MEDIUM" as const,
    }));
    const badRes = await execTool(tools.bulkCreateTasks, { items: tooMany });
    expect(service.bulkCreate).toHaveBeenCalledTimes(1);
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.error.code).toBe("VALIDATION_ERROR");
      expect(badRes.error.message).toContain("items");
    }
  });

  it("bulkUpdateTasks updates tasks, maps NOT_FOUND, and rejects > 50 items", async () => {
    const service = createMockService();
    const updated = [makeTask({ id: ID_1, completed: true })];
    vi.mocked(service.bulkUpdate).mockResolvedValueOnce(updated);
    vi.mocked(service.bulkUpdate).mockRejectedValueOnce(new NotFoundError("One or more tasks were not found."));
    const tools = buildTaskTools(ctx, service);

    const okRes = await execTool(tools.bulkUpdateTasks, {
      items: [{ id: ID_1, completed: true }],
    });
    expect(okRes).toEqual({ ok: true, data: { tasks: updated, count: 1 } });

    const missing = await execTool(tools.bulkUpdateTasks, {
      items: [{ id: ID_2, completed: true }],
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error.code).toBe("NOT_FOUND");
    }

    const tooMany = Array.from({ length: 51 }, () => ({ id: ID_1, completed: true }));
    const badRes = await execTool(tools.bulkUpdateTasks, { items: tooMany });
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.error.code).toBe("VALIDATION_ERROR");
      expect(badRes.error.message).toContain("items");
    }
  });
});
