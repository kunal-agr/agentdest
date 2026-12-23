import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { pathToFileURL } from "node:url";
import { getLanguageModel } from "../src/agent/model";
import { runAgentText } from "../src/agent/run-agent";
import { closeDbPool, getDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { assertDevDatabase } from "../src/db/url";
import { getEnv } from "../src/lib/env";

export interface ParsedCliArgs {
  userId: string;
  prompt: string;
}

export function parseAgentCliArgs(argv: ReadonlyArray<string>): ParsedCliArgs {
  let userId: string | undefined;
  const promptParts: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--user") {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("Missing value for --user <users.id>.");
      }
      userId = value.trim();
      i += 1;
      continue;
    }
    if (arg.startsWith("--user=")) {
      userId = arg.slice("--user=".length).trim();
      continue;
    }
    promptParts.push(arg);
  }

  if (!userId) {
    throw new Error(
      'Missing required --user <users.id> argument.\nUsage: npm run agent:cli -- --user <users.id> "your prompt"',
    );
  }

  const prompt = promptParts.join(" ").trim();
  if (!prompt) {
    throw new Error(
      'Missing prompt text.\nUsage: npm run agent:cli -- --user <users.id> "your prompt"',
    );
  }

  return { userId, prompt };
}

async function main(): Promise<void> {
  config({ path: ".env.local" });

  const { userId, prompt } = parseAgentCliArgs(process.argv.slice(2));
  const env = getEnv();

  assertDevDatabase(env.DATABASE_URL, "agent CLI");

  const db = getDb();
  const [userRow] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) {
    throw new Error(
      `User "${userId}" was not found in the users table. Sign in once in the browser and copy your id using npm run db:studio.`,
    );
  }

  const model = getLanguageModel(env);
  const requestId = `cli-${crypto.randomUUID()}`;

  console.log(`=== Agent CLI (${requestId}) ===`);
  console.log(`User: ${userRow.id}`);
  console.log(`Prompt: ${prompt}\n`);

  const result = await runAgentText({
    messages: [{ role: "user", parts: [{ type: "text", text: prompt }] }],
    model,
    userId: userRow.id,
    requestId,
    timeZone: env.APP_TIMEZONE,
    maxSteps: env.MAX_AGENT_STEPS,
    maxHistoryMessages: env.MAX_HISTORY_MESSAGES,
    maxOutputTokens: env.MAX_OUTPUT_TOKENS,
  });

  for (const step of result.steps) {
    console.log(`--- Step ${step.stepIndex} (finish: ${step.finishReason}) ---`);
    if (step.text.trim().length > 0) {
      console.log(`Model text: ${step.text}`);
    }
    if (step.toolCalls.length === 0) {
      console.log("Tool calls: (none)");
    } else {
      for (const call of step.toolCalls) {
        console.log(`Tool call: ${call.toolName} [${call.isError ? "ERROR" : "OK"}]`);
        console.log(`  Args:   ${JSON.stringify(call.args)}`);
        console.log(`  Result: ${JSON.stringify(call.result)}`);
      }
    }
    console.log("");
  }

  console.log("=== Final Answer ===");
  console.log(result.text || "(empty response)");
  console.log("");
  console.log("=== Run Summary ===");
  console.log(`Model calls (steps): ${result.stepCount}`);
  console.log(`Stopped by limit:    ${result.stoppedByLimit ? `yes (MAX_AGENT_STEPS=${env.MAX_AGENT_STEPS})` : "no"}`);
  console.log(
    `Token usage:         input=${result.usage.inputTokens ?? "n/a"}, output=${result.usage.outputTokens ?? "n/a"}, total=${result.usage.totalTokens ?? "n/a"}`,
  );
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main()
    .catch((error) => {
      console.error("Agent CLI failed:", error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDbPool();
    });
}
