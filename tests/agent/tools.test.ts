import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { AgentContext } from "@/agent/context";
import type { ToolResult } from "@/agent/result";
import { buildTaskTools, TASK_TOOL_NAMES } from "@/agent/tools";
import { NotFoundError } from "@/lib/errors";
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
  it("exposes exactly the 10 tools listed in SRS section 4.4 (FR-AGENT-002)", () => {
    const tools = buildTaskTools(ctx, createMockService());
    expect(Object.keys(tools).sort()).toEqual([...TASK_TOOL_NAMES].sort());
    expect(TASK_TOOL_NAMES).toHaveLength(10);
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

describe("deleteTask and bulkDeleteTasks stubs (FR-TOOL-007, FR-SAFE-001)", () => {
  it("deleteTask returns confirmation_required stating NOT deleted and never calls service.delete", async () => {
    const service = createMockService();
    vi.mocked(service.getById).mockResolvedValueOnce(makeTask({ id: ID_1, title: "Pay rent" }));
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.deleteTask, { id: ID_1 });
    expect(service.delete).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.status).toBe("confirmation_required");
      expect(result.data.actionType).toBe("DELETE_TASK");
      expect(result.data.taskId).toBe(ID_1);
      expect(result.data.summary).toContain("NOT been deleted");
      expect(result.data.summary.toLowerCase()).toContain("confirmation");
    }
  });

  it("deleteTask returns NOT_FOUND naming id when missing and VALIDATION_ERROR on invalid UUID", async () => {
    const service = createMockService();
    vi.mocked(service.getById).mockRejectedValueOnce(new NotFoundError("Task not found."));
    const tools = buildTaskTools(ctx, service);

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
  });

  it("bulkDeleteTasks deduplicates ids, returns confirmation_required, and never calls service.bulkDelete", async () => {
    const service = createMockService();
    vi.mocked(service.getById).mockImplementation(async (_uid, id) =>
      makeTask({ id, title: id === ID_1 ? "Task 1" : "Task 2" }),
    );
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.bulkDeleteTasks, { ids: [ID_1, ID_2, ID_1] });

    expect(service.bulkDelete).not.toHaveBeenCalled();
    expect(service.getById).toHaveBeenCalledTimes(2);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.status).toBe("confirmation_required");
      expect(result.data.actionType).toBe("BULK_DELETE_TASKS");
      expect(result.data.count).toBe(2);
      expect(result.data.items).toEqual([
        { id: ID_1, title: "Task 1" },
        { id: ID_2, title: "Task 2" },
      ]);
      expect(result.data.summary).toContain("NOT been deleted");
      expect(result.data.summary.toLowerCase()).toContain("confirmation");
    }
  });

  it("bulkDeleteTasks returns NOT_FOUND listing all missing ids with no partial result", async () => {
    const service = createMockService();
    vi.mocked(service.getById).mockImplementation(async (_uid, id) => {
      if (id === ID_1) return makeTask({ id: ID_1 });
      throw new NotFoundError("Task not found.");
    });
    const tools = buildTaskTools(ctx, service);

    const result = await execTool(tools.bulkDeleteTasks, { ids: [ID_1, ID_2, ID_3] });

    expect(service.bulkDelete).not.toHaveBeenCalled();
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
    const tools = buildTaskTools(ctx, service);
    const ids = Array.from({ length: 51 }, () => ID_1);

    const result = await execTool(tools.bulkDeleteTasks, { ids });
    expect(service.getById).not.toHaveBeenCalled();
    expect(service.bulkDelete).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_ERROR");
      expect(result.error.message).toContain("ids");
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
