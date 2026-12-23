import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute, parseJsonBody } from "@/lib/http";
import { conversationService } from "@/services/conversation.service";
import {
  conversationIdSchema,
  renameConversationSchema,
} from "@/validation/conversation.schema";

export const dynamic = "force-dynamic";

interface ConversationRouteParams {
  params: Promise<{ id: string }>;
}

export const GET = handleRoute<[ConversationRouteParams]>(
  async (_request, _context, routeParams) => {
    const userId = await getCurrentUserId();
    const { id: rawId } = await routeParams.params;
    const id = conversationIdSchema.parse(rawId);

    const conversation = await conversationService.getById(userId, id);
    return NextResponse.json({ conversation }, { status: 200 });
  },
);

export const PATCH = handleRoute<[ConversationRouteParams]>(
  async (request, _context, routeParams) => {
    const userId = await getCurrentUserId();
    const { id: rawId } = await routeParams.params;
    const id = conversationIdSchema.parse(rawId);

    const body = await parseJsonBody(request);
    const input = renameConversationSchema.parse(body);

    const conversation = await conversationService.rename(userId, id, input);
    return NextResponse.json({ conversation }, { status: 200 });
  },
);

export const DELETE = handleRoute<[ConversationRouteParams]>(
  async (_request, _context, routeParams) => {
    const userId = await getCurrentUserId();
    const { id: rawId } = await routeParams.params;
    const id = conversationIdSchema.parse(rawId);

    await conversationService.delete(userId, id);
    return new NextResponse(null, { status: 204 });
  },
);
