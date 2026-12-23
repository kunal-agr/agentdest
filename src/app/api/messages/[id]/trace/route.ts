import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute } from "@/lib/http";
import { toolCallLogService } from "@/services/tool-call-log.service";

export const dynamic = "force-dynamic";

interface TraceRouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Read-only, user-bound trace endpoint for one assistant message (FR-CHAT-004).
 * Missing or foreign message IDs return 404 NOT_FOUND. Not counted by the chat rate limiter.
 */
export const GET = handleRoute<[TraceRouteParams]>(
  async (_request, _context, routeParams) => {
    const userId = await getCurrentUserId();
    const { id } = await routeParams.params;
    const trace = await toolCallLogService.getTraceForMessage(userId, id);
    return NextResponse.json(trace, { status: 200 });
  },
);
