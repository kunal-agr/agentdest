import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { ok, runTool } from "@/agent/result";
import type { TaskService } from "@/services/task.service";
import { getPendingTasksInputSchema, MAX_TOOL_LIMIT } from "@/validation/task.schema";

export function buildGetPendingTasksTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "List the user's incomplete (pending) tasks. " +
      "`limit` defaults to 50 and has a maximum of 100. If `truncated` is true, call `getAllTasks` with narrower filters (priority, dueBefore, dueAfter, or search).",
    inputSchema: getPendingTasksInputSchema,
    execute: async (rawArgs) =>
      runTool("getPendingTasks", getPendingTasksInputSchema, rawArgs, async ({ limit }) => {
        const fetchLimit = limit < MAX_TOOL_LIMIT ? limit + 1 : MAX_TOOL_LIMIT;
        const rows = await service.getPending(ctx.userId, fetchLimit);

        const truncated = limit < MAX_TOOL_LIMIT ? rows.length > limit : rows.length === MAX_TOOL_LIMIT;
        const tasks = rows.slice(0, limit);

        return ok({
          tasks,
          count: tasks.length,
          limit,
          truncated,
          ...(truncated ? {} : { total: tasks.length }),
        });
      }),
  });
}
