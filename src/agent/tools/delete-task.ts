import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { fail, ok, runTool } from "@/agent/result";
import { NotFoundError } from "@/lib/errors";
import {
  confirmationService,
  type ConfirmationService,
} from "@/services/confirmation.service";
import type { TaskService } from "@/services/task.service";
import { taskIdInputSchema } from "@/validation/task.schema";

export function buildDeleteTaskTool(
  ctx: AgentContext,
  service: TaskService,
  confirmations: ConfirmationService = confirmationService,
) {
  return tool({
    description:
      "Request deletion of a single task by UUID `id`. This tool NEVER deletes the task immediately; it verifies the task exists, creates a pending confirmation action, and returns `confirmation_required` waiting for the user to click Confirm or Cancel. " +
      "If you only know the task name, call `getAllTasks` with `search` first to get its `id`.",
    inputSchema: taskIdInputSchema,
    execute: async (rawArgs) =>
      runTool("deleteTask", taskIdInputSchema, rawArgs, async ({ id }) => {
        try {
          const task = await service.getById(ctx.userId, id);
          const confirmation = await confirmations.createDeleteTaskConfirmation({
            userId: ctx.userId,
            conversationId: ctx.conversationId ?? null,
            taskId: task.id,
            title: task.title,
            dueDate: task.dueDate,
            completed: task.completed,
            updatedAt: task.updatedAt,
            now: ctx.now,
          });
          return ok({
            status: "confirmation_required" as const,
            confirmationId: confirmation.id,
            actionType: "DELETE_TASK" as const,
            taskId: task.id,
            title: task.title,
            dueDate: task.dueDate,
            completed: task.completed,
            updatedAt: task.updatedAt,
            expiresAt: confirmation.expiresAt,
            summary: `Task "${task.title}" has NOT been deleted yet. Ask the user to click Confirm or Cancel below.`,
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
