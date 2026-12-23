import { tool } from "ai";
import { z } from "zod";
import type { AgentContext } from "@/agent/context";
import { ok, runTool } from "@/agent/result";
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
 */
export function buildCancelPendingActionTool(
  ctx: AgentContext,
  confirmations: ConfirmationService = confirmationService,
) {
  return tool({
    description:
      "Cancel a pending deletion confirmation by its `confirmationId` when the user says no or changes their mind. " +
      "This tool ONLY cancels the pending confirmation (marking it CANCELLED) and NEVER deletes any tasks. " +
      "There is no tool to confirm deletion — only the user clicking the Confirm button can confirm.",
    inputSchema: cancelPendingActionInputSchema,
    execute: async (rawArgs) =>
      runTool(
        "cancelPendingAction",
        cancelPendingActionInputSchema,
        rawArgs,
        async ({ confirmationId }) => {
          const result = await confirmations.cancelAction(
            ctx.userId,
            confirmationId,
            ctx.now,
          );
          return ok({
            status: "CANCELLED" as const,
            confirmationId: result.confirmation.id,
            actionType: result.confirmation.actionType,
            summary: "Deletion confirmation cancelled. No tasks were deleted.",
          });
        },
      ),
  });
}
