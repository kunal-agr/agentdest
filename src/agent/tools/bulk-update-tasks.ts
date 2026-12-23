import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { ok, runTool } from "@/agent/result";
import type { TaskService } from "@/services/task.service";
import { bulkUpdateTasksSchema } from "@/validation/task.schema";

export function buildBulkUpdateTasksTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "Update multiple tasks atomically in one transaction (minimum 1, maximum 50 items per call). " +
      "Each item requires a UUID `id` plus at least one field to update (`title`, `description`, `dueDate`, `priority`, `completed`). " +
      "Supports marking multiple tasks completed. Pass `dueDate: null` to clear a due date. " +
      "Call `getAllTasks` with `search` or filters first to get exact task IDs. If any task is missing, no changes are saved.",
    inputSchema: bulkUpdateTasksSchema,
    execute: async (rawArgs) =>
      runTool("bulkUpdateTasks", bulkUpdateTasksSchema, rawArgs, async (input) => {
        const tasks = await service.bulkUpdate(ctx.userId, input);
        return ok({ tasks, count: tasks.length });
      }),
  });
}
