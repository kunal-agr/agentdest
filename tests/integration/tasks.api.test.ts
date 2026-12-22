import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as listTasks, POST as createTask } from "@/app/api/tasks/route";
import { POST as completeTask } from "@/app/api/tasks/[id]/complete/route";
import {
  DELETE as deleteTask,
  GET as getTask,
  PATCH as updateTask,
} from "@/app/api/tasks/[id]/route";
import { assertNotDevDatabase, closeDbPool, getDb } from "@/db/client";
import { tasks } from "@/db/schema";
import { taskRepository } from "@/repositories/task.repository";

async function cleanTestTasks(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL must be set to todoagent_test.");
  }
  assertNotDevDatabase(url, "tasks API integration test cleanup");
  await getDb().delete(tasks);
}

function makeRouteParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("/api/tasks routes (integration)", () => {
  beforeEach(async () => {
    await cleanTestTasks();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it("FR-TASK-001 / FR-TASK-003 / FR-TASK-005: creates, gets, deletes a task", async () => {
    const createRes = await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Buy groceries",
          description: "Milk and eggs",
          dueDate: "2026-12-23T17:00:00.000Z",
          priority: "HIGH",
        }),
      }),
    );

    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      task: {
        id: string;
        title: string;
        completed: boolean;
        priority: string;
        createdAt: string;
        updatedAt: string;
      };
    };
    expect(createdBody.task.title).toBe("Buy groceries");
    expect(createdBody.task.completed).toBe(false);
    expect(createdBody.task.priority).toBe("HIGH");
    expect(createdBody.task.createdAt).toBeTruthy();
    expect(createdBody.task.updatedAt).toBeTruthy();

    const getRes = await getTask(
      new Request(`http://localhost:3000/api/tasks/${createdBody.task.id}`),
      makeRouteParams(createdBody.task.id),
    );
    expect(getRes.status).toBe(200);

    const deleteRes = await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${createdBody.task.id}`, { method: "DELETE" }),
      makeRouteParams(createdBody.task.id),
    );
    expect(deleteRes.status).toBe(204);

    const afterDeleteRes = await getTask(
      new Request(`http://localhost:3000/api/tasks/${createdBody.task.id}`),
      makeRouteParams(createdBody.task.id),
    );
    expect(afterDeleteRes.status).toBe(404);
    const afterDeleteBody = (await afterDeleteRes.json()) as { error: { code: string } };
    expect(afterDeleteBody.error.code).toBe("NOT_FOUND");
  });

  it("FR-TASK-004: PATCH updates only sent fields, changes updatedAt, and rejects empty body", async () => {
    const createRes = await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Initial title", priority: "LOW" }),
      }),
    );
    const { task: created } = (await createRes.json()) as {
      task: { id: string; title: string; priority: string; updatedAt: string };
    };

    await new Promise((resolve) => setTimeout(resolve, 15));

    const patchRes = await updateTask(
      new Request(`http://localhost:3000/api/tasks/${created.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ priority: "HIGH" }),
      }),
      makeRouteParams(created.id),
    );
    expect(patchRes.status).toBe(200);
    const { task: updated } = (await patchRes.json()) as {
      task: { title: string; priority: string; updatedAt: string };
    };
    expect(updated.title).toBe("Initial title");
    expect(updated.priority).toBe("HIGH");
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThan(
      new Date(created.updatedAt).getTime(),
    );

    const emptyPatchRes = await updateTask(
      new Request(`http://localhost:3000/api/tasks/${created.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      makeRouteParams(created.id),
    );
    expect(emptyPatchRes.status).toBe(400);
    const emptyBody = (await emptyPatchRes.json()) as { error: { code: string } };
    expect(emptyBody.error.code).toBe("VALIDATION_ERROR");
  });

  it("FR-TASK-006: POST /api/tasks/[id]/complete is idempotent", async () => {
    const createRes = await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Complete me" }),
      }),
    );
    const { task: created } = (await createRes.json()) as { task: { id: string } };

    const first = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${created.id}/complete`, { method: "POST" }),
      makeRouteParams(created.id),
    );
    expect(first.status).toBe(200);
    expect(((await first.json()) as { task: { completed: boolean } }).task.completed).toBe(true);

    const second = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${created.id}/complete`, { method: "POST" }),
      makeRouteParams(created.id),
    );
    expect(second.status).toBe(200);
    expect(((await second.json()) as { task: { completed: boolean } }).task.completed).toBe(true);
  });

  it("FR-TASK-002 / FR-TASK-007: GET /api/tasks filters by status and priority", async () => {
    await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "High pending", priority: "HIGH" }),
      }),
    );
    const doneRes = await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "High done", priority: "HIGH" }),
      }),
    );
    const { task: doneTask } = (await doneRes.json()) as { task: { id: string } };
    await completeTask(
      new Request(`http://localhost:3000/api/tasks/${doneTask.id}/complete`, { method: "POST" }),
      makeRouteParams(doneTask.id),
    );

    const res = await listTasks(
      new Request("http://localhost:3000/api/tasks?status=pending&priority=HIGH"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tasks: Array<{ title: string }> };
    expect(body.tasks.map((t) => t.title)).toEqual(["High pending"]);
  });

  it("FR-TASK-008 / FR-TASK-009 / FR-TASK-010: returns 400 for invalid UUID and 404 for foreign task", async () => {
    const badIdRes = await getTask(
      new Request("http://localhost:3000/api/tasks/not-a-uuid"),
      makeRouteParams("not-a-uuid"),
    );
    expect(badIdRes.status).toBe(400);
    const badIdBody = (await badIdRes.json()) as {
      error: { code: string; message: string; details?: unknown };
    };
    expect(badIdBody.error.code).toBe("VALIDATION_ERROR");

    const invalidCreateRes = await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "" }),
      }),
    );
    expect(invalidCreateRes.status).toBe(400);
    const invalidCreateBody = (await invalidCreateRes.json()) as {
      error: { code: string; details?: Record<string, string[]> };
    };
    expect(invalidCreateBody.error.code).toBe("VALIDATION_ERROR");
    expect(invalidCreateBody.error.details).toHaveProperty("title");

    const foreignTask = await taskRepository.create("other-user", {
      title: "Other user task",
      priority: "MEDIUM",
    });
    const foreignRes = await getTask(
      new Request(`http://localhost:3000/api/tasks/${foreignTask.id}`),
      makeRouteParams(foreignTask.id),
    );
    expect(foreignRes.status).toBe(404);
    const foreignBody = (await foreignRes.json()) as { error: { code: string } };
    expect(foreignBody.error.code).toBe("NOT_FOUND");
  });
});
