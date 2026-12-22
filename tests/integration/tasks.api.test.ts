import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.fn();
vi.mock("@/lib/auth", () => ({
  auth: () => authMock(),
}));

import { GET as listTasks, POST as createTask } from "@/app/api/tasks/route";
import { POST as completeTask } from "@/app/api/tasks/[id]/complete/route";
import {
  DELETE as deleteTask,
  GET as getTask,
  PATCH as updateTask,
} from "@/app/api/tasks/[id]/route";
import { assertNotDevDatabase, closeDbPool, getDb } from "@/db/client";
import { tasks, users } from "@/db/schema";

const USER_A = {
  id: "user-a-id",
  name: "Alice Example",
  email: "alice@example.com",
  image: null,
};

const USER_B = {
  id: "user-b-id",
  name: "Bob Example",
  email: "bob@example.com",
  image: null,
};

function signInAs(user: typeof USER_A | typeof USER_B | null) {
  authMock.mockImplementation(async () => (user ? { user } : null));
}

async function cleanAndSeedUsers(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL must be set to todoagent_test.");
  }
  assertNotDevDatabase(url, "tasks API integration test cleanup");
  const db = getDb();
  await db.delete(tasks);
  await db.delete(users);
  await db.insert(users).values([USER_A, USER_B]);
}

function makeRouteParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("/api/tasks routes (integration)", () => {
  beforeEach(async () => {
    await cleanAndSeedUsers();
    signInAs(USER_A);
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it("FR-AUTH-002: unauthenticated requests to /api/tasks* return 401 UNAUTHORIZED", async () => {
    signInAs(null);
    const id = "11111111-1111-4111-8111-111111111111";

    const listRes = await listTasks(new Request("http://localhost:3000/api/tasks"));
    expect(listRes.status).toBe(401);
    expect(((await listRes.json()) as { error: { code: string } }).error.code).toBe("UNAUTHORIZED");

    const createRes = await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Blocked" }),
      }),
    );
    expect(createRes.status).toBe(401);

    const getRes = await getTask(
      new Request(`http://localhost:3000/api/tasks/${id}`),
      makeRouteParams(id),
    );
    expect(getRes.status).toBe(401);

    const patchRes = await updateTask(
      new Request(`http://localhost:3000/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Nope" }),
      }),
      makeRouteParams(id),
    );
    expect(patchRes.status).toBe(401);

    const deleteRes = await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${id}`, { method: "DELETE" }),
      makeRouteParams(id),
    );
    expect(deleteRes.status).toBe(401);

    const completeRes = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${id}/complete`, { method: "POST" }),
      makeRouteParams(id),
    );
    expect(completeRes.status).toBe(401);
  });

  it("FR-TASK-001 / FR-TASK-003 / FR-TASK-005: creates, gets, deletes a task without exposing userId", async () => {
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
    expect(createdBody.task).not.toHaveProperty("userId");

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

  it("FR-TASK-008 / FR-TASK-009 / FR-TASK-010 / FR-AUTH-007: isolates two real users and returns 400/404", async () => {
    const badIdRes = await getTask(
      new Request("http://localhost:3000/api/tasks/not-a-uuid"),
      makeRouteParams("not-a-uuid"),
    );
    expect(badIdRes.status).toBe(400);
    const badIdBody = (await badIdRes.json()) as {
      error: { code: string; message: string; details?: unknown };
    };
    expect(badIdBody.error.code).toBe("VALIDATION_ERROR");

    // User A creates a task
    const userACreate = await createTask(
      new Request("http://localhost:3000/api/tasks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Alice private task" }),
      }),
    );
    expect(userACreate.status).toBe(201);
    const { task: aliceTask } = (await userACreate.json()) as { task: { id: string } };

    // Switch session to User B
    signInAs(USER_B);

    const bobList = await listTasks(new Request("http://localhost:3000/api/tasks"));
    expect(bobList.status).toBe(200);
    expect(((await bobList.json()) as { tasks: unknown[] }).tasks).toHaveLength(0);

    const bobGet = await getTask(
      new Request(`http://localhost:3000/api/tasks/${aliceTask.id}`),
      makeRouteParams(aliceTask.id),
    );
    expect(bobGet.status).toBe(404);
    expect(((await bobGet.json()) as { error: { code: string } }).error.code).toBe("NOT_FOUND");

    const bobPatch = await updateTask(
      new Request(`http://localhost:3000/api/tasks/${aliceTask.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Hijacked" }),
      }),
      makeRouteParams(aliceTask.id),
    );
    expect(bobPatch.status).toBe(404);

    const bobDelete = await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${aliceTask.id}`, { method: "DELETE" }),
      makeRouteParams(aliceTask.id),
    );
    expect(bobDelete.status).toBe(404);
  });
});
