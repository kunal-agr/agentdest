import { tool } from "ai";
import type { AgentContext } from "@/agent/context";
import { ok, runTool } from "@/agent/result";
import type { TaskService } from "@/services/task.service";
import { getAllTasksInputSchema, MAX_TOOL_LIMIT } from "@/validation/task.schema";

export function buildGetAllTasksTool(ctx: AgentContext, service: TaskService) {
  return tool({
    description:
      "List and search the user's tasks with optional filters (status, priority, dueBefore, dueAfter, search, limit). " +
      "Always call this tool first with `search` to find tasks by title/description before acting on them by `id` (updating, completing, or requesting deletion). " +
      "`dueBefore` and `dueAfter` must be ISO 8601 date-time strings with offset or 'Z'. " +
      "`limit` defaults to 50 and has a maximum of 100. If `truncated` is true, narrow the search with filters.",
    inputSchema: getAllTasksInputSchema,
    execute: async (rawArgs) =>
      runTool("getAllTasks", getAllTasksInputSchema, rawArgs, async (input) => {
        const limit = input.limit;
        const fetchLimit = limit < MAX_TOOL_LIMIT ? limit + 1 : MAX_TOOL_LIMIT;
        const rows = await service.list(ctx.userId, {
          status: input.status,
          priority: input.priority,
          dueBefore: input.dueBefore,
          dueAfter: input.dueAfter,
          q: input.search,
          limit: fetchLimit,
        });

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
