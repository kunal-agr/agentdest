import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { fail, ok, runTool } from "@/agent/result";
import { NotFoundError } from "@/lib/errors";
import type { TaskService } from "@/services/task.service";
import { bulkDeleteTasksSchema } from "@/validation/task.schema";

export function buildBulkDeleteTasksTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "Request deletion of multiple tasks by UUID `ids` (minimum 1, maximum 50 items per call). " +
      "This tool NEVER deletes any tasks immediately; it verifies every unique task ID exists and belongs to the user, then returns `confirmation_required` waiting for explicit user confirmation. " +
      "If any task ID is missing, it returns an error listing all missing IDs with no partial confirmation. " +
      "Call `getAllTasks` with `search` or filters first to obtain exact task IDs.",
    inputSchema: bulkDeleteTasksSchema,
    execute: async (rawArgs) =>
      runTool("bulkDeleteTasks", bulkDeleteTasksSchema, rawArgs, async ({ ids }) => {
        const uniqueIds = Array.from(new Set(ids));
        const items: Array<{ id: string; title: string }> = [];
        const missingIds: string[] = [];

        for (const id of uniqueIds) {
          try {
            const task = await service.getById(ctx.userId, id);
            items.push({ id: task.id, title: task.title });
          } catch (error) {
            if (error instanceof NotFoundError) {
              missingIds.push(id);
            } else {
              throw error;
            }
          }
        }

        if (missingIds.length > 0) {
          return fail(
            "NOT_FOUND",
            `Task id(s) not found: ${missingIds.join(", ")}. No tasks have been deleted and no confirmation was created.`,
          );
        }

        return ok({
          status: "confirmation_required" as const,
          actionType: "BULK_DELETE_TASKS" as const,
          items,
          count: items.length,
          summary: `${items.length} task(s) have NOT been deleted yet. Waiting for explicit user confirmation before deleting them.`,
        });
      }),
  });
}
