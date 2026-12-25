import { z } from "zod";
import { MAX_BULK_ITEMS } from "@/validation/task.schema";

export const confirmationIdSchema = z.uuid("Confirmation id must be a valid UUID.");

export const pendingActionTypeSchema = z.enum(["DELETE_TASK", "BULK_DELETE_TASKS"]);
export const pendingActionStatusSchema = z.enum([
  "PENDING",
  "CONFIRMED",
  "CANCELLED",
  "EXPIRED",
  "STALE",
]);

const isoTimestampSchema = z.iso.datetime({
  offset: true,
  message: "Must be a valid ISO 8601 date-time string.",
});

/**
 * Snapshot stored when creating new delete confirmations (Phase 8 security hardening).
 * Ensures Confirm rejects tasks that were edited, completed, or deleted after creation.
 */
export const deleteTaskSnapshotPayloadSchema = z.object({
  taskId: z.uuid(),
  title: z.string().min(1).max(200),
  dueDate: isoTimestampSchema.nullable(),
  completed: z.boolean(),
  updatedAt: isoTimestampSchema,
});

export const bulkDeleteTaskSnapshotItemSchema = z.object({
  id: z.uuid(),
  title: z.string().min(1).max(200),
  dueDate: isoTimestampSchema.nullable(),
  completed: z.boolean(),
  updatedAt: isoTimestampSchema,
});

export const bulkDeleteTasksSnapshotPayloadSchema = z.object({
  items: z.array(bulkDeleteTaskSnapshotItemSchema).min(1).max(MAX_BULK_ITEMS),
});

/**
 * Read schemas for persisted JSONB payloads. Snapshot fields are optional only so
 * pre-hardening rows parse without crashing; confirmAction fails closed as STALE if missing.
 */
export const deleteTaskPendingPayloadSchema = z.object({
  taskId: z.uuid(),
  title: z.string().min(1).max(200),
  dueDate: isoTimestampSchema.nullable().optional(),
  completed: z.boolean().optional(),
  updatedAt: isoTimestampSchema.optional(),
});

export const bulkDeleteTasksPendingPayloadSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.uuid(),
        title: z.string().min(1).max(200),
        dueDate: isoTimestampSchema.nullable().optional(),
        completed: z.boolean().optional(),
        updatedAt: isoTimestampSchema.optional(),
      }),
    )
    .min(1)
    .max(MAX_BULK_ITEMS),
});

export type ConfirmationStatus = z.infer<typeof pendingActionStatusSchema>;
export type ConfirmationActionType = z.infer<typeof pendingActionTypeSchema>;
