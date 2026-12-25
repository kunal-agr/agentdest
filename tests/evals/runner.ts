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
export const DEFAULT_THROTTLE_MS = 3000;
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

export interface CliOptions {
  limit?: number;
  caseId?: string;
  delayMs: number;
}

export function parseCliArgs(
  argv: string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
): CliOptions {
  let delayMs = DEFAULT_THROTTLE_MS;
  if (env.EVAL_DELAY_MS !== undefined) {
    const envParsed = Number.parseInt(env.EVAL_DELAY_MS, 10);
    if (Number.isFinite(envParsed) && envParsed >= 0) {
      delayMs = envParsed;
    }
  }

  const options: CliOptions = { delayMs };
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
    } else if (arg === "--delay" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1]!, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        options.delayMs = parsed;
      }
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

export interface BackoffOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export async function runWithBackoff<T>(
  fn: (attempt: number) => Promise<T>,
  options: BackoffOptions = {},
): Promise<{ value: T; retries: number }> {
  const maxRetries = options.maxRetries ?? MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? 2000;
  const sleepFn = options.sleepFn ?? sleep;
  let attempt = 0;
  while (true) {
    try {
      const value = await fn(attempt);
      return { value, retries: attempt };
    } catch (error) {
      attempt += 1;
      if (!isRateLimitError(error) || attempt > maxRetries) {
        throw error;
      }
      const delayMs = baseDelayMs * 2 ** (attempt - 1);
      if (options.onRetry) {
        options.onRetry(attempt, delayMs, error);
      } else {
        console.log(`  [retry ${attempt}/${maxRetries}] rate limited; backing off ${delayMs}ms`);
      }
      await sleepFn(delayMs);
    }
  }
}

async function cleanupEvalUser(userId: string): Promise<void> {
  const db = getDb();
  await db.delete(pendingActions).where(eq(pendingActions.userId, userId));
  await db.delete(conversations).where(eq(conversations.userId, userId));
  await db.delete(tasks).where(eq(tasks.userId, userId));
}

async function resetAndSeedCase(
  evalCase: EvalCase,
  userId: string,
  now: Date,
): Promise<Array<{ role: "user" | "assistant"; parts: unknown[] }>> {
  await cleanupEvalUser(userId);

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
    let seeded = created;
    if (spec.completed) {
      seeded = await taskService.complete(userId, created.id);
    }
    seededTasks.push(seeded);
  }

  let historyMessages: Array<{ role: "user" | "assistant"; parts: unknown[] }> = [];
  if (evalCase.seedPendingDelete && seededTasks[0]) {
    const target = seededTasks[0];
    const pending = await confirmationService.createDeleteTaskConfirmation({
      userId,
      taskId: target.id,
      title: target.title,
      dueDate: target.dueDate,
      completed: target.completed,
      updatedAt: target.updatedAt,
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

  return historyMessages;
}

async function evaluateCase(evalCase: EvalCase, userId: string) {
  const now = new Date();
  const model = getLanguageModel();
  // Reset and re-seed before every attempt (including 429 retries) so DB side effects
  // from a failed attempt never leak into the retry or final DB assertions.
  const { value: result, retries } = await runWithBackoff(async () => {
    const historyMessages = await resetAndSeedCase(evalCase, userId, now);
    return runAgentText({
      messages: [
        ...historyMessages,
        { role: "user", parts: [{ type: "text", text: evalCase.prompt }] },
      ],
      model,
      userId,
      requestId: `eval-${evalCase.id}`,
      now,
      maxSteps: evalCase.maxStepsOverride,
    });
  });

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
    retries,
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
    `Eval run: ${cases.length} case(s), estimated ~${estimatedCalls} model call(s), delay ${cli.delayMs}ms between cases. Target pass rate: ${Math.round(TARGET_PASS_RATE * 100)}%.`,
  );

  const evalUserId = "eval-runner-user";
  const db = getDb();
  await db
    .insert(users)
    .values({ id: evalUserId, name: "Eval Runner", email: "eval-runner@example.test" })
    .onConflictDoNothing();

  let passedCount = 0;
  let totalCalls = 0;
  let totalRetries = 0;
  const retriedCases: Array<{ id: string; retries: number }> = [];
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalTokens = 0;

  try {
    for (let i = 0; i < cases.length; i += 1) {
      const c = cases[i]!;
      process.stdout.write(`[${i + 1}/${cases.length}] ${c.id} ... `);
      const outcome = await evaluateCase(c, evalUserId);
      totalCalls += outcome.steps;
      totalRetries += outcome.retries;
      if (outcome.retries > 0) {
        retriedCases.push({ id: outcome.id, retries: outcome.retries });
      }
      totalInputTokens += outcome.inputTokens;
      totalOutputTokens += outcome.outputTokens;
      totalTokens += outcome.totalTokens;

      const retryLabel =
        outcome.retries > 0
          ? `, ${outcome.retries} ${outcome.retries === 1 ? "retry" : "retries"}`
          : "";
      if (outcome.passed) {
        passedCount += 1;
        console.log(`PASS (${outcome.steps} steps, ${outcome.totalTokens} tokens${retryLabel})`);
      } else {
        console.log(`FAIL (${outcome.reasons.join("; ")}${retryLabel})`);
      }

      if (i < cases.length - 1 && cli.delayMs > 0) {
        await sleep(cli.delayMs);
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
  if (retriedCases.length > 0) {
    const breakdown = retriedCases.map((entry) => `${entry.id}: ${entry.retries}`).join(", ");
    console.log(`Retries: ${totalRetries} total (${breakdown})`);
  } else {
    console.log("Retries: 0");
  }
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
