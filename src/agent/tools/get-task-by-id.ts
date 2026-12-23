import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { fail, ok, runTool } from "@/agent/result";
import { NotFoundError } from "@/lib/errors";
import type { TaskService } from "@/services/task.service";
import { taskIdInputSchema } from "@/validation/task.schema";

export function buildGetTaskByIdTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "Fetch a single task by its UUID `id`. If you only know the task name, call `getAllTasks` with `search` first to find the exact `id`.",
    inputSchema: taskIdInputSchema,
    execute: async (rawArgs) =>
      runTool("getTaskById", taskIdInputSchema, rawArgs, async ({ id }) => {
        try {
          const task = await service.getById(ctx.userId, id);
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
