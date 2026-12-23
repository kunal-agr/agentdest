import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { fail, ok, runTool } from "@/agent/result";
import { NotFoundError } from "@/lib/errors";
import type { TaskService } from "@/services/task.service";
import { taskIdInputSchema } from "@/validation/task.schema";

export function buildDeleteTaskTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "Request deletion of a single task by UUID `id`. This tool NEVER deletes the task immediately; it verifies the task exists and returns `confirmation_required` waiting for explicit user confirmation. " +
      "If you only know the task name, call `getAllTasks` with `search` first to get its `id`.",
    inputSchema: taskIdInputSchema,
    execute: async (rawArgs) =>
      runTool("deleteTask", taskIdInputSchema, rawArgs, async ({ id }) => {
        try {
          const task = await service.getById(ctx.userId, id);
          return ok({
            status: "confirmation_required" as const,
            actionType: "DELETE_TASK" as const,
            taskId: task.id,
            title: task.title,
            summary: `Task "${task.title}" has NOT been deleted yet. Waiting for explicit user confirmation before deleting it.`,
          });
        } catch (error) {
          if (error instanceof NotFoundError) {
            return fail("NOT_FOUND", `Task ${id} was not found.`);
          }
          throw error;
        }
      }),
  });
}
