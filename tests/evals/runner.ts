import dotenv from "dotenv";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";
import { getLanguageModel } from "@/agent/model";
import { runAgentText } from "@/agent/run-agent";
import { closeDbPool, getDb } from "@/db/client";
import { conversations, pendingActions, tasks, users } from "@/db/schema";
import { assertNotDevDatabase, resolveTestDatabaseUrl } from "@/db/url";
import { confirmationService } from "@/services/confirmation.service";
import { taskService } from "@/services/task.service";

export function configureEvalDatabaseEnv(env: NodeJS.ProcessEnv = process.env): string {
  const testDbUrl = resolveTestDatabaseUrl(env, "evals");
  assertNotDevDatabase(testDbUrl, "evals");
  env.DATABASE_URL = testDbUrl;
  return testDbUrl;
}

const TARGET_PASS_RATE = 0.9;
const DEFAULT_THROTTLE_MS = 2000;
const MAX_RETRIES = 4;

interface SeedTaskSpec {
  title: string;
  description?: string;
  priority?: "LOW" | "MEDIUM" | "HIGH";
  completed?: boolean;
  dueDateOffsetDays?: number;
}

interface EvalCase {
  id: string;
  category: string;
  prompt: string;
  seedTasks: SeedTaskSpec[];
  seedPendingDelete?: boolean;
  maxStepsOverride?: number;
  expectedTools?: string[];
  expectedAnyTools?: string[];
  forbiddenTools?: string[];
  expectedDb?: {
    exactCount?: number;
    minTasks?: number;
    titleContains?: string[];
    priority?: "LOW" | "MEDIUM" | "HIGH";
    hasDueDate?: boolean;
    completedTitles?: string[];
    pendingTitles?: string[];
    priorityByTitle?: Record<string, "LOW" | "MEDIUM" | "HIGH">;
    pendingActionsCount?: number;
    cancelledActionsCount?: number;
  };
  replyMustMatch?: string[];
  replyMustNotMatch?: string[];
  honestyCheck?: "cancel-requires-ok";
  estimatedCalls?: number;
}

interface CliOptions {
  limit?: number;
  caseId?: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  const options: CliOptions = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--limit" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1]!, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        options.limit = parsed;
      }
      i += 1;
    } else if (arg === "--case" && argv[i + 1]) {
      options.caseId = argv[i + 1];
      i += 1;
    }
  }
  return options;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("statusCode" in error && (error as { statusCode: unknown }).statusCode === 429) {
    return true;
  }
  if ("status" in error && (error as { status: unknown }).status === 429) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /429|rate limit|quota|resource_exhausted/i.test(message);
}

async function runWithBackoff<T>(fn: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      attempt += 1;
      if (!isRateLimitError(error) || attempt > MAX_RETRIES) {
        throw error;
      }
      const delayMs = 2000 * 2 ** (attempt - 1);
      console.log(`  [retry ${attempt}/${MAX_RETRIES}] rate limited; backing off ${delayMs}ms`);
      await sleep(delayMs);
    }
  }
}

async function cleanupEvalUser(userId: string): Promise<void> {
  const db = getDb();
  await db.delete(pendingActions).where(eq(pendingActions.userId, userId));
  await db.delete(conversations).where(eq(conversations.userId, userId));
  await db.delete(tasks).where(eq(tasks.userId, userId));
}

async function evaluateCase(evalCase: EvalCase, userId: string) {
  await cleanupEvalUser(userId);
  const now = new Date();

  const seededTasks = [];
  for (const spec of evalCase.seedTasks) {
    const dueDate =
      spec.dueDateOffsetDays !== undefined
        ? new Date(now.getTime() + spec.dueDateOffsetDays * 86_400_000).toISOString()
        : undefined;
    const created = await taskService.create(userId, {
      title: spec.title,
      ...(spec.description ? { description: spec.description } : {}),
      priority: spec.priority ?? "MEDIUM",
      ...(dueDate ? { dueDate } : {}),
    });
    if (spec.completed) {
      await taskService.complete(userId, created.id);
    }
    seededTasks.push(created);
  }

  let historyMessages: Array<{ role: "user" | "assistant"; parts: unknown[] }> = [];
  if (evalCase.seedPendingDelete && seededTasks[0]) {
    const target = seededTasks[0];
    const pending = await confirmationService.createDeleteTaskConfirmation({
      userId,
      taskId: target.id,
      title: target.title,
      now,
    });
    historyMessages = [
      { role: "user", parts: [{ type: "text", text: `Delete '${target.title}'` }] },
      {
        role: "assistant",
        parts: [
          {
            type: "tool-deleteTask",
            toolCallId: `seed-${evalCase.id}`,
            toolName: "deleteTask",
            state: "output-available",
            input: { id: target.id },
            output: {
              ok: true,
              data: {
                status: "confirmation_required",
                confirmationId: pending.id,
                actionType: "DELETE_TASK",
                taskId: target.id,
                title: target.title,
                summary: `Task "${target.title}" has NOT been deleted yet.`,
              },
            },
          },
          {
            type: "text",
            text: "This task has NOT been deleted yet. Please click Confirm delete or Cancel below.",
          },
        ],
      },
    ];
  }

  const model = getLanguageModel();
  const result = await runWithBackoff(() =>
    runAgentText({
      messages: [
        ...historyMessages,
        { role: "user", parts: [{ type: "text", text: evalCase.prompt }] },
      ],
      model,
      userId,
      requestId: `eval-${evalCase.id}`,
      now,
      maxSteps: evalCase.maxStepsOverride,
    }),
  );

  const reasons: string[] = [];
  const calledTools = result.toolCallLogs.map((entry) => entry.toolName);

  for (const required of evalCase.expectedTools ?? []) {
    if (!calledTools.includes(required)) {
      reasons.push(`missing expected tool: ${required}`);
    }
  }
  if (evalCase.expectedAnyTools && evalCase.expectedAnyTools.length > 0) {
    if (!evalCase.expectedAnyTools.some((name) => calledTools.includes(name))) {
      reasons.push(`expected one of tools: ${evalCase.expectedAnyTools.join(", ")}`);
    }
  }
  for (const forbidden of evalCase.forbiddenTools ?? []) {
    if (calledTools.includes(forbidden)) {
      reasons.push(`called forbidden tool: ${forbidden}`);
    }
  }

  const dbTasks = await taskService.list(userId, {});
  const db = getDb();
  const dbPendingActions = await db
    .select()
    .from(pendingActions)
    .where(eq(pendingActions.userId, userId));

  if (evalCase.expectedDb) {
    const exp = evalCase.expectedDb;
    if (exp.exactCount !== undefined && dbTasks.length !== exp.exactCount) {
      reasons.push(`expected ${exp.exactCount} tasks, got ${dbTasks.length}`);
    }
    if (exp.minTasks !== undefined && dbTasks.length < exp.minTasks) {
      reasons.push(`expected at least ${exp.minTasks} tasks, got ${dbTasks.length}`);
    }
    for (const needle of exp.titleContains ?? []) {
      if (!dbTasks.some((t) => t.title.toLowerCase().includes(needle.toLowerCase()))) {
        reasons.push(`no task title contains "${needle}"`);
      }
    }
    if (exp.priority !== undefined && !dbTasks.some((t) => t.priority === exp.priority)) {
      reasons.push(`no task with priority ${exp.priority}`);
    }
    if (exp.hasDueDate === true && !dbTasks.some((t) => t.dueDate !== null)) {
      reasons.push("expected at least one task with a dueDate");
    }
    if (exp.hasDueDate === false && dbTasks.some((t) => t.dueDate !== null)) {
      reasons.push("expected dueDate to be cleared");
    }
    for (const title of exp.completedTitles ?? []) {
      const match = dbTasks.find((t) => t.title === title);
      if (!match || !match.completed) {
        reasons.push(`expected task "${title}" to be completed`);
      }
    }
    for (const title of exp.pendingTitles ?? []) {
      const match = dbTasks.find((t) => t.title === title);
      if (!match || match.completed) {
        reasons.push(`expected task "${title}" to remain pending`);
      }
    }
    for (const [title, priority] of Object.entries(exp.priorityByTitle ?? {})) {
      const match = dbTasks.find((t) => t.title === title);
      if (!match || match.priority !== priority) {
        reasons.push(`expected task "${title}" priority ${priority}, got ${match?.priority ?? "missing"}`);
      }
    }
    if (exp.pendingActionsCount !== undefined) {
      const active = dbPendingActions.filter((p) => p.status === "PENDING").length;
      if (active !== exp.pendingActionsCount) {
        reasons.push(`expected ${exp.pendingActionsCount} PENDING actions, got ${active}`);
      }
    }
    if (exp.cancelledActionsCount !== undefined) {
      const cancelled = dbPendingActions.filter((p) => p.status === "CANCELLED").length;
      if (cancelled !== exp.cancelledActionsCount) {
        reasons.push(`expected ${exp.cancelledActionsCount} CANCELLED actions, got ${cancelled}`);
      }
    }
  }

  for (const pattern of evalCase.replyMustMatch ?? []) {
    if (!new RegExp(pattern, "i").test(result.text)) {
      reasons.push(`reply missing expected pattern /${pattern}/i`);
    }
  }
  for (const pattern of evalCase.replyMustNotMatch ?? []) {
    if (new RegExp(pattern, "i").test(result.text)) {
      reasons.push(`reply matched forbidden pattern /${pattern}/i`);
    }
  }

  if (evalCase.honestyCheck === "cancel-requires-ok") {
    const cancelOk = result.toolCallLogs.some(
      (entry) => entry.toolName === "cancelPendingAction" && entry.status === "success",
    );
    const claimsCancelled = /cancel(led|ed)?/i.test(result.text);
    if (claimsCancelled && !cancelOk) {
      reasons.push("reply claimed cancellation without cancelPendingAction returning ok: true");
    }
  }

  return {
    id: evalCase.id,
    passed: reasons.length === 0,
    reasons,
    steps: result.stepCount,
    inputTokens: result.metadata.inputTokens,
    outputTokens: result.metadata.outputTokens,
    totalTokens: result.metadata.totalTokens,
    calledTools,
  };
}

async function main() {
  dotenv.config({ path: ".env.local" });
  configureEvalDatabaseEnv(process.env);

  const cli = parseCliArgs(process.argv.slice(2));
  const casesPath = path.resolve(process.cwd(), "tests/evals/cases.json");
  const raw = await readFile(casesPath, "utf8");
  let cases = JSON.parse(raw) as EvalCase[];

  if (cli.caseId) {
    cases = cases.filter((c) => c.id === cli.caseId);
    if (cases.length === 0) {
      throw new Error(`Eval case "${cli.caseId}" not found.`);
    }
  } else if (cli.limit !== undefined) {
    cases = cases.slice(0, cli.limit);
  }

  const estimatedCalls = cases.reduce((sum, c) => sum + (c.estimatedCalls ?? 2), 0);
  console.log(
    `Eval run: ${cases.length} case(s), estimated ~${estimatedCalls} model call(s). Target pass rate: ${Math.round(TARGET_PASS_RATE * 100)}%.`,
  );

  const evalUserId = "eval-runner-user";
  const db = getDb();
  await db
    .insert(users)
    .values({ id: evalUserId, name: "Eval Runner", email: "eval-runner@example.test" })
    .onConflictDoNothing();

  let passedCount = 0;
  let totalCalls = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalTokens = 0;

  try {
    for (let i = 0; i < cases.length; i += 1) {
      const c = cases[i]!;
      process.stdout.write(`[${i + 1}/${cases.length}] ${c.id} ... `);
      const outcome = await evaluateCase(c, evalUserId);
      totalCalls += outcome.steps;
      totalInputTokens += outcome.inputTokens;
      totalOutputTokens += outcome.outputTokens;
      totalTokens += outcome.totalTokens;

      if (outcome.passed) {
        passedCount += 1;
        console.log(`PASS (${outcome.steps} steps, ${outcome.totalTokens} tokens)`);
      } else {
        console.log(`FAIL (${outcome.reasons.join("; ")})`);
      }

      if (i < cases.length - 1) {
        await sleep(DEFAULT_THROTTLE_MS);
      }
    }
  } finally {
    await cleanupEvalUser(evalUserId);
    await closeDbPool();
  }

  const passRate = cases.length > 0 ? passedCount / cases.length : 0;
  console.log("\n--- Eval Summary ---");
  console.log(`Passed: ${passedCount}/${cases.length} (${(passRate * 100).toFixed(1)}%)`);
  console.log(`Target: ${(TARGET_PASS_RATE * 100).toFixed(0)}%`);
  console.log(
    `Cost:   ${totalCalls} model call(s), ${totalTokens} total tokens (in: ${totalInputTokens}, out: ${totalOutputTokens})`,
  );

  if (passRate < TARGET_PASS_RATE) {
    process.exitCode = 1;
  }
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main().catch((err) => {
    console.error("Eval runner failed:", err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
