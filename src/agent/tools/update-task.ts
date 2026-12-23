import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { fail, ok, runTool } from "@/agent/result";
import { NotFoundError } from "@/lib/errors";
import type { TaskService } from "@/services/task.service";
import { updateTaskToolSchema } from "@/validation/task.schema";

export function buildUpdateTaskTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "Partially update an existing task identified by UUID `id`. At least one field besides `id` (`title`, `description`, `dueDate`, `priority`) is required. " +
      "`dueDate` must be an ISO 8601 date-time string with offset or 'Z'; pass `null` to clear the due date. " +
      "If you only know the task name, call `getAllTasks` with `search` first to get its `id`. To mark a task completed, use `completeTask`.",
    inputSchema: updateTaskToolSchema,
    execute: async (rawArgs) =>
      runTool("updateTask", updateTaskToolSchema, rawArgs, async ({ id, ...patch }) => {
        try {
          const task = await service.update(ctx.userId, id, patch);
          return ok(task);
        } catch (error) {
          if (error instanceof NotFoundError) {
            return fail("NOT_FOUND", `Task ${id} was not found.`);
          }
          throw error;
        }
      }),
  });
}
