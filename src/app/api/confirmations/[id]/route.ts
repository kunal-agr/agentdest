import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute } from "@/lib/http";
import { confirmationService } from "@/services/confirmation.service";
import { confirmationIdSchema } from "@/validation/confirmation.schema";

export const dynamic = "force-dynamic";

interface ConfirmationRouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Read-only, user-bound confirmation lookup used by ConfirmationCard
 * to display the real status after a page reload (FR-SAFE-002, FR-CHAT-007).
 * Not counted by the chat rate limiter.
 */
export const GET = handleRoute<[ConfirmationRouteParams]>(
  async (_request, _context, routeParams) => {
    const userId = await getCurrentUserId();
    const { id: rawId } = await routeParams.params;
    const id = confirmationIdSchema.parse(rawId);

    const confirmation = await confirmationService.getConfirmation(userId, id);
    return NextResponse.json({ confirmation }, { status: 200 });
  },
);
