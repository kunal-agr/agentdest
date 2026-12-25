import { tool } from "ai";
import { z } from "zod";
import type { AgentContext } from "@/agent/context";
import { fail, ok, runTool } from "@/agent/result";
import {
  confirmationService,
  type ConfirmationService,
} from "@/services/confirmation.service";
import { confirmationIdSchema } from "@/validation/confirmation.schema";

export const cancelPendingActionInputSchema = z.object({
  confirmationId: confirmationIdSchema,
});

/**
 * Cancels a pending destructive confirmation action owned by ctx.userId.
 * Safe harm-reducing tool: never deletes tasks and cannot confirm actions.
 * Idempotent for CANCELLED (returns ok: true with alreadyResolved: true).
 * Returns ok: false with distinct codes for CONFIRMED, EXPIRED, or STALE.
 */
export function buildCancelPendingActionTool(
  ctx: AgentContext,
  confirmations: ConfirmationService = confirmationService,
) {
  return tool({
    description:
      "Cancel a pending deletion confirmation by its `confirmationId` when the user says no or changes their mind. " +
      "This tool ONLY cancels the pending confirmation (marking it CANCELLED) and NEVER deletes any tasks. " +
      "Idempotent if already CANCELLED. Returns ok: false (ALREADY_CONFIRMED, CONFIRMATION_EXPIRED, or CONFIRMATION_STALE) otherwise. " +
      "There is no tool to confirm deletion — only the user clicking the Confirm button can confirm.",
    inputSchema: cancelPendingActionInputSchema,
    execute: async (rawArgs) =>
      runTool(
        "cancelPendingAction",
        cancelPendingActionInputSchema,
        rawArgs,
        async ({ confirmationId }) => {
          const result = await confirmations.cancelActionIdempotent(
            ctx.userId,
            confirmationId,
            ctx.now,
          );
          if (result.status === "CONFIRMED") {
            return fail(
              "ALREADY_CONFIRMED",
              "This deletion was already confirmed and cannot be cancelled.",
            );
          }
          if (result.status === "EXPIRED") {
            return fail(
              "CONFIRMATION_EXPIRED",
              "This confirmation has already expired. No tasks were deleted.",
            );
          }
          if (result.status === "STALE") {
            return fail(
              "CONFIRMATION_STALE",
              "This confirmation is no longer valid because the task changed since it was created. No tasks were deleted.",
            );
          }
          return ok({
            status: "CANCELLED" as const,
            alreadyResolved: result.alreadyResolved,
            confirmationId: result.confirmation.id,
            actionType: result.confirmation.actionType,
            summary: result.alreadyResolved
              ? "This deletion confirmation was already cancelled. No tasks were deleted."
              : "Deletion confirmation cancelled. No tasks were deleted.",
          });
        },
      ),
  });
}
