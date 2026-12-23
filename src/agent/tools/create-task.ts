import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { ok, runTool } from "@/agent/result";
import type { TaskService } from "@/services/task.service";
import { createTaskSchema } from "@/validation/task.schema";

export function buildCreateTaskTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "Create a single new task for the user. Use this when the user asks to add or remember one task. " +
      "Convert relative dates (like 'tomorrow 5pm') to an ISO 8601 date-time string with offset or 'Z' using the current date and timezone from the system prompt. " +
      "Optional priority defaults to 'MEDIUM'.",
    inputSchema: createTaskSchema,
    execute: async (rawArgs) =>
      runTool("createTask", createTaskSchema, rawArgs, async (input) => {
        const task = await service.create(ctx.userId, input);
        return ok(task);
      }),
  });
}
