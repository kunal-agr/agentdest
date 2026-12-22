import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { assertNotDevDatabase, closeDbPool, getDb } from "@/db/client";
import { tasks } from "@/db/schema";
import { NotFoundError } from "@/lib/errors";
import { escapeLikePattern, taskRepository } from "@/repositories/task.repository";

const USER_A = "user-a";
const USER_B = "user-b";

async function cleanTestTasks(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL must be set to todoagent_test.");
  }
  assertNotDevDatabase(url, "task repository integration test cleanup");
  await getDb().delete(tasks);
}

describe("TaskRepository (integration)", () => {
  beforeEach(async () => {
    await cleanTestTasks();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it("FR-TASK-010: isolates tasks strictly by user_id", async () => {
    const taskA = await taskRepository.create(USER_A, {
      title: "User A private task",
      priority: "HIGH",
    });
    const taskB = await taskRepository.create(USER_B, {
      title: "User B private task",
      priority: "LOW",
    });

    const listA = await taskRepository.findMany(USER_A, {
      status: "all",
      sortBy: "createdAt",
      sortOrder: "desc",
    });
    const listB = await taskRepository.findMany(USER_B, {
      status: "all",
      sortBy: "createdAt",
      sortOrder: "desc",
    });

    expect(listA.map((t) => t.id)).toEqual([taskA.id]);
    expect(listB.map((t) => t.id)).toEqual([taskB.id]);

    expect(await taskRepository.findById(USER_B, taskA.id)).toBeNull();
    expect(await taskRepository.update(USER_B, taskA.id, { title: "Hijack" })).toBeNull();
    expect(await taskRepository.markCompleted(USER_B, taskA.id)).toBeNull();
    expect(await taskRepository.delete(USER_B, taskA.id)).toBeNull();

    const deletedByB = await taskRepository.bulkDelete(USER_B, [taskA.id]);
    expect(deletedByB).toHaveLength(0);
    expect(await taskRepository.findById(USER_A, taskA.id)).not.toBeNull();
  });

  it("FR-TASK-002: escapes % and _ in q search term so wildcards match literally", async () => {
    expect(escapeLikePattern("100%_done\\now")).toBe("100\\%\\_done\\\\now");

    await taskRepository.create(USER_A, { title: "100% done", priority: "MEDIUM" });
    await taskRepository.create(USER_A, { title: "1000 done", priority: "MEDIUM" });
    await taskRepository.create(USER_A, { title: "task_one", priority: "MEDIUM" });
    await taskRepository.create(USER_A, { title: "taskXone", priority: "MEDIUM" });

    const percentMatches = await taskRepository.findMany(USER_A, {
      status: "all",
      q: "100%",
      sortBy: "createdAt",
      sortOrder: "desc",
    });
    expect(percentMatches.map((t) => t.title)).toEqual(["100% done"]);

    const underscoreMatches = await taskRepository.findMany(USER_A, {
      status: "all",
      q: "task_one",
      sortBy: "createdAt",
      sortOrder: "desc",
    });
    expect(underscoreMatches.map((t) => t.title)).toEqual(["task_one"]);
  });

  it("FR-TASK-002: sorts priority as LOW < MEDIUM < HIGH", async () => {
    await taskRepository.create(USER_A, { title: "Medium task", priority: "MEDIUM" });
    await taskRepository.create(USER_A, { title: "High task", priority: "HIGH" });
    await taskRepository.create(USER_A, { title: "Low task", priority: "LOW" });

    const asc = await taskRepository.findMany(USER_A, {
      status: "all",
      sortBy: "priority",
      sortOrder: "asc",
    });
    expect(asc.map((t) => t.priority)).toEqual(["LOW", "MEDIUM", "HIGH"]);

    const desc = await taskRepository.findMany(USER_A, {
      status: "all",
      sortBy: "priority",
      sortOrder: "desc",
    });
    expect(desc.map((t) => t.priority)).toEqual(["HIGH", "MEDIUM", "LOW"]);
  });

  it("FR-TASK-002: sorts dueDate with NULL due dates last in both directions", async () => {
    await taskRepository.create(USER_A, {
      title: "No due date",
      dueDate: null,
      priority: "MEDIUM",
    });
    await taskRepository.create(USER_A, {
      title: "Earlier due",
      dueDate: "2026-12-23T10:00:00.000Z",
      priority: "MEDIUM",
    });
    await taskRepository.create(USER_A, {
      title: "Later due",
      dueDate: "2026-12-25T10:00:00.000Z",
      priority: "MEDIUM",
    });

    const asc = await taskRepository.findMany(USER_A, {
      status: "all",
      sortBy: "dueDate",
      sortOrder: "asc",
    });
    expect(asc.map((t) => t.title)).toEqual(["Earlier due", "Later due", "No due date"]);

    const desc = await taskRepository.findMany(USER_A, {
      status: "all",
      sortBy: "dueDate",
      sortOrder: "desc",
    });
    expect(desc.map((t) => t.title)).toEqual(["Later due", "Earlier due", "No due date"]);
  });

  it("FR-TOOL-006: rolls back bulkUpdate transaction if any task is missing or foreign", async () => {
    const owned = await taskRepository.create(USER_A, { title: "Owned", priority: "LOW" });
    const foreign = await taskRepository.create(USER_B, { title: "Foreign", priority: "LOW" });

    await expect(
      taskRepository.bulkUpdate(USER_A, [
        { id: owned.id, priority: "HIGH" },
        { id: foreign.id, priority: "HIGH" },
      ]),
    ).rejects.toThrow(NotFoundError);

    const refetched = await taskRepository.findById(USER_A, owned.id);
    expect(refetched?.priority).toBe("LOW");
  });

  it("FR-TOOL-006: bulkCreate and bulkDelete run atomically for the current user", async () => {
    const created = await taskRepository.bulkCreate(USER_A, [
      { title: "One", priority: "LOW" },
      { title: "Two", priority: "HIGH" },
    ]);
    expect(created).toHaveLength(2);

    const deleted = await taskRepository.bulkDelete(
      USER_A,
      created.map((t) => t.id),
    );
    expect(deleted).toHaveLength(2);

    const remaining = await taskRepository.findMany(USER_A, {
      status: "all",
      sortBy: "createdAt",
      sortOrder: "desc",
    });
    expect(remaining).toHaveLength(0);
  });
});
