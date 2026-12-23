import { z } from "zod";

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export const TASK_STATUSES = ["all", "pending", "completed"] as const;
export const TASK_SORT_FIELDS = ["dueDate", "priority", "createdAt"] as const;
export const TASK_SORT_ORDERS = ["asc", "desc"] as const;
export const MAX_BULK_ITEMS = 50;
export const DEFAULT_TOOL_LIMIT = 50;
export const MAX_TOOL_LIMIT = 100;

export const taskPrioritySchema = z.enum(TASK_PRIORITIES);
export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskSortFieldSchema = z.enum(TASK_SORT_FIELDS);
export const taskSortOrderSchema = z.enum(TASK_SORT_ORDERS);

export const taskIdSchema = z.uuid("Task id must be a valid UUID.");

export const taskIdInputSchema = z.object({
  id: taskIdSchema,
});

export const taskLimitSchema = z.coerce
  .number()
  .int("Limit must be an integer.")
  .min(1, "Limit must be at least 1.")
  .max(MAX_TOOL_LIMIT, `Limit must be at most ${MAX_TOOL_LIMIT}.`);

const isoDateTimeSchema = z.iso.datetime({
  offset: true,
  message: "Must be a valid ISO 8601 date-time string.",
});

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required.")
    .max(200, "Title must be at most 200 characters."),
  description: z
    .string()
    .max(2000, "Description must be at most 2000 characters.")
    .nullable()
    .optional(),
  dueDate: isoDateTimeSchema.nullable().optional(),
  priority: taskPrioritySchema.default("MEDIUM"),
});

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Title cannot be empty.")
      .max(200, "Title must be at most 200 characters.")
      .optional(),
    description: z
      .string()
      .max(2000, "Description must be at most 2000 characters.")
      .nullable()
      .optional(),
    dueDate: isoDateTimeSchema.nullable().optional(),
    priority: taskPrioritySchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.dueDate !== undefined ||
      data.priority !== undefined ||
      data.completed !== undefined,
    { message: "At least one field must be provided to update." },
  );

export const listTasksQuerySchema = z.object({
  status: taskStatusSchema.default("all"),
  priority: taskPrioritySchema.optional(),
  dueBefore: isoDateTimeSchema.optional(),
  dueAfter: isoDateTimeSchema.optional(),
  q: z.string().trim().max(200, "Search query must be at most 200 characters.").optional(),
  sortBy: taskSortFieldSchema.default("createdAt"),
  sortOrder: taskSortOrderSchema.default("desc"),
  limit: taskLimitSchema.optional(),
});

export const getAllTasksInputSchema = z.object({
  status: taskStatusSchema.default("all"),
  priority: taskPrioritySchema.optional(),
  dueBefore: isoDateTimeSchema.optional(),
  dueAfter: isoDateTimeSchema.optional(),
  search: z.string().trim().max(200, "Search query must be at most 200 characters.").optional(),
  limit: taskLimitSchema.default(DEFAULT_TOOL_LIMIT),
});

export const getPendingTasksInputSchema = z.object({
  limit: taskLimitSchema.default(DEFAULT_TOOL_LIMIT),
});

export const bulkCreateTasksSchema = z.object({
  items: z
    .array(createTaskSchema)
    .min(1, "At least one task is required.")
    .max(MAX_BULK_ITEMS, `At most ${MAX_BULK_ITEMS} tasks can be created at once.`),
});

export const bulkUpdateTaskItemSchema = z
  .object({
    id: taskIdSchema,
    title: z
      .string()
      .trim()
      .min(1, "Title cannot be empty.")
      .max(200, "Title must be at most 200 characters.")
      .optional(),
    description: z
      .string()
      .max(2000, "Description must be at most 2000 characters.")
      .nullable()
      .optional(),
    dueDate: isoDateTimeSchema.nullable().optional(),
    priority: taskPrioritySchema.optional(),
    completed: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.dueDate !== undefined ||
      data.priority !== undefined ||
      data.completed !== undefined,
    { message: "At least one field besides id must be provided to update." },
  );

export const bulkUpdateTasksSchema = z.object({
  items: z
    .array(bulkUpdateTaskItemSchema)
    .min(1, "At least one task is required.")
    .max(MAX_BULK_ITEMS, `At most ${MAX_BULK_ITEMS} tasks can be updated at once.`),
});

export const bulkDeleteTasksSchema = z.object({
  ids: z
    .array(taskIdSchema)
    .min(1, "At least one task id is required.")
    .max(MAX_BULK_ITEMS, `At most ${MAX_BULK_ITEMS} tasks can be deleted at once.`),
});

export const updateTaskToolSchema = z
  .object({
    id: taskIdSchema,
    title: z
      .string()
      .trim()
      .min(1, "Title cannot be empty.")
      .max(200, "Title must be at most 200 characters.")
      .optional(),
    description: z
      .string()
      .max(2000, "Description must be at most 2000 characters.")
      .nullable()
      .optional(),
    dueDate: isoDateTimeSchema.nullable().optional(),
    priority: taskPrioritySchema.optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.dueDate !== undefined ||
      data.priority !== undefined,
    { message: "At least one field besides id must be provided to update." },
  );

export type TaskPriority = z.infer<typeof taskPrioritySchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type TaskSortField = z.infer<typeof taskSortFieldSchema>;
export type TaskSortOrder = z.infer<typeof taskSortOrderSchema>;
export type TaskIdInput = z.infer<typeof taskIdInputSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type UpdateTaskToolInput = z.infer<typeof updateTaskToolSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
export type GetAllTasksInput = z.infer<typeof getAllTasksInputSchema>;
export type GetPendingTasksInput = z.infer<typeof getPendingTasksInputSchema>;
export type BulkCreateTasksInput = z.infer<typeof bulkCreateTasksSchema>;
export type BulkUpdateTaskItem = z.infer<typeof bulkUpdateTaskItemSchema>;
export type BulkUpdateTasksInput = z.infer<typeof bulkUpdateTasksSchema>;
export type BulkDeleteTasksInput = z.infer<typeof bulkDeleteTasksSchema>;
