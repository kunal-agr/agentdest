import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AgentContext } from "@/agent/context";
import type { ToolResult } from "@/agent/result";
import { buildTaskTools } from "@/agent/tools";
import { assertNotDevDatabase, closeDbPool, getDb } from "@/db/client";
import { pendingActions, tasks } from "@/db/schema";
import { taskService } from "@/services/task.service";

const USER_A = "tool-int-user-a";
const USER_B = "tool-int-user-b";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";

const ctxA: AgentContext = {
  userId: USER_A,
  now: new Date("2026-12-23T07:00:00.000Z"),
  timezone: "Asia/Kolkata",
};

const execOptions = { toolCallId: "tc-int-1", messages: [], context: {} };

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

beforeEach(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL must be set to todoagent_test.");
  }
  assertNotDevDatabase(url, "agent tools integration test cleanup");
  const db = getDb();
  await db.delete(pendingActions).where(eq(pendingActions.userId, USER_A));
  await db.delete(pendingActions).where(eq(pendingActions.userId, USER_B));
  await db.delete(tasks).where(eq(tasks.userId, USER_A));
  await db.delete(tasks).where(eq(tasks.userId, USER_B));
});

afterAll(async () => {
  await closeDbPool();
});

describe("Agent tools integration (todoagent_test)", () => {
  it("bulkUpdateTasks is all-or-nothing when one task id is missing (FR-TOOL-006)", async () => {
    const tools = buildTaskTools(ctxA, taskService);
    const created = await execTool(tools.createTask, { title: "Keep me LOW", priority: "LOW" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const failed = await execTool(tools.bulkUpdateTasks, {
      items: [
        { id: created.data.id, priority: "HIGH" },
        { id: MISSING_ID, priority: "HIGH" },
      ],
    });

    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error.code).toBe("NOT_FOUND");
    }

    const reloaded = await execTool(tools.getTaskById, { id: created.data.id });
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok) {
      expect(reloaded.data.priority).toBe("LOW");
    }
  });

  it("deleteTask and bulkDeleteTasks leave database rows untouched and isolate users (FR-TOOL-007, FR-SAFE-001)", async () => {
    const toolsA = buildTaskTools(ctxA, taskService);
    const t1 = await taskService.create(USER_A, { title: "Task A1" });
    const t2 = await taskService.create(USER_A, { title: "Task A2" });
    const foreign = await taskService.create(USER_B, { title: "Task B1" });

    const singleStub = await execTool(toolsA.deleteTask, { id: t1.id });
    expect(singleStub.ok).toBe(true);
    if (singleStub.ok) {
      expect(singleStub.data.status).toBe("confirmation_required");
    }

    const bulkStub = await execTool(toolsA.bulkDeleteTasks, { ids: [t1.id, t2.id] });
    expect(bulkStub.ok).toBe(true);
    if (bulkStub.ok) {
      expect(bulkStub.data.status).toBe("confirmation_required");
      expect(bulkStub.data.count).toBe(2);
    }

    const foreignAttempt = await execTool(toolsA.bulkDeleteTasks, { ids: [t1.id, foreign.id] });
    expect(foreignAttempt.ok).toBe(false);
    if (!foreignAttempt.ok) {
      expect(foreignAttempt.error.code).toBe("NOT_FOUND");
      expect(foreignAttempt.error.message).toContain(foreign.id);
    }

    const remainingA = await taskService.list(USER_A);
    const remainingB = await taskService.list(USER_B);
    expect(remainingA).toHaveLength(2);
    expect(remainingB).toHaveLength(1);
  });
});
