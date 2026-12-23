import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { ok, runTool } from "@/agent/result";
import type { TaskService } from "@/services/task.service";
import { bulkCreateTasksSchema } from "@/validation/task.schema";

export function buildBulkCreateTasksTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "Create multiple tasks atomically in one transaction (minimum 1, maximum 50 items per call). " +
      "Each item follows the same fields as `createTask`, with `dueDate` in ISO 8601 format with offset or 'Z'. " +
      "If any item fails validation or creation fails, no tasks are created.",
    inputSchema: bulkCreateTasksSchema,
    execute: async (rawArgs) =>
      runTool("bulkCreateTasks", bulkCreateTasksSchema, rawArgs, async (input) => {
        const tasks = await service.bulkCreate(ctx.userId, input);
        return ok({ tasks, count: tasks.length });
      }),
  });
}
