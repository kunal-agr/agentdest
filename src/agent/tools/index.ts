import type { AgentContext } from "@/agent/context";
import { taskService, type TaskService } from "@/services/task.service";
import { buildBulkCreateTasksTool } from "@/agent/tools/bulk-create-tasks";
import { buildBulkDeleteTasksTool } from "@/agent/tools/bulk-delete-tasks";
import { buildBulkUpdateTasksTool } from "@/agent/tools/bulk-update-tasks";
import { buildCompleteTaskTool } from "@/agent/tools/complete-task";
import { buildCreateTaskTool } from "@/agent/tools/create-task";
import { buildDeleteTaskTool } from "@/agent/tools/delete-task";
import { buildGetAllTasksTool } from "@/agent/tools/get-all-tasks";
import { buildGetPendingTasksTool } from "@/agent/tools/get-pending-tasks";
import { buildGetTaskByIdTool } from "@/agent/tools/get-task-by-id";
import { buildUpdateTaskTool } from "@/agent/tools/update-task";

export const TASK_TOOL_NAMES = [
  "createTask",
  "getAllTasks",
  "getTaskById",
  "updateTask",
  "deleteTask",
  "completeTask",
  "getPendingTasks",
  "bulkCreateTasks",
  "bulkUpdateTasks",
  "bulkDeleteTasks",
] as const;

export type TaskToolName = (typeof TASK_TOOL_NAMES)[number];

/**
 * Builds all tools listed in docs/SRS.md section 4.4 with `ctx.userId` bound in closures.
 * `userId` never appears in any tool input schema (FR-AGENT-007).
 */
export function buildTaskTools(ctx: AgentContext, service: TaskService = taskService) {
  return {
    createTask: buildCreateTaskTool(ctx, service),
    getAllTasks: buildGetAllTasksTool(ctx, service),
    getTaskById: buildGetTaskByIdTool(ctx, service),
    updateTask: buildUpdateTaskTool(ctx, service),
    deleteTask: buildDeleteTaskTool(ctx, service),
    completeTask: buildCompleteTaskTool(ctx, service),
    getPendingTasks: buildGetPendingTasksTool(ctx, service),
    bulkCreateTasks: buildBulkCreateTasksTool(ctx, service),
    bulkUpdateTasks: buildBulkUpdateTasksTool(ctx, service),
    bulkDeleteTasks: buildBulkDeleteTasksTool(ctx, service),
  };
}
