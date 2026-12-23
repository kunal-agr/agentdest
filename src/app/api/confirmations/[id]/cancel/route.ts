import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute } from "@/lib/http";
import { confirmationService } from "@/services/confirmation.service";
import { confirmationIdSchema } from "@/validation/confirmation.schema";

export const dynamic = "force-dynamic";

/**
 * Cancels a pending destructive action without touching any tasks (FR-SAFE-001, FR-SAFE-002).
 * Not counted by the chat rate limiter.
 */
export const POST = handleRoute<[{ params: Promise<{ id: string }> }]>(
  async (_request, _context, routeParams) => {
    const userId = await getCurrentUserId();
    const { id: rawId } = await routeParams.params;
    const id = confirmationIdSchema.parse(rawId);

    const result = await confirmationService.cancelAction(userId, id);
    return NextResponse.json(result, { status: 200 });
  },
);
