import { z } from "zod";

export const confirmationIdSchema = z.uuid("Confirmation id must be a valid UUID.");

export const pendingActionTypeSchema = z.enum(["DELETE_TASK", "BULK_DELETE_TASKS"]);
export const pendingActionStatusSchema = z.enum(["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"]);

export const deleteTaskPendingPayloadSchema = z.object({
  taskId: z.uuid(),
  title: z.string().min(1).max(200),
});

export const bulkDeleteTasksPendingPayloadSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.uuid(),
        title: z.string().min(1).max(200),
      }),
    )
    .min(1)
    .max(50),
});

export type ConfirmationStatus = z.infer<typeof pendingActionStatusSchema>;
export type ConfirmationActionType = z.infer<typeof pendingActionTypeSchema>;
