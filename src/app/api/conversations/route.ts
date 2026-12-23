import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/current-user";
import { handleRoute, parseJsonBody } from "@/lib/http";
import { conversationService } from "@/services/conversation.service";
import {
  createConversationSchema,
  listConversationsQuerySchema,
} from "@/validation/conversation.schema";

export const dynamic = "force-dynamic";

export const GET = handleRoute(async (request) => {
  const userId = await getCurrentUserId();
  const { searchParams } = new URL(request.url);
  const query = listConversationsQuerySchema.parse({
    limit: searchParams.get("limit") ?? undefined,
    offset: searchParams.get("offset") ?? undefined,
  });

  const conversations = await conversationService.list(userId, query);
  return NextResponse.json({ conversations });
});

export const POST = handleRoute(async (request) => {
  const userId = await getCurrentUserId();
  const rawBody = await parseJsonBody(request);
  const input = createConversationSchema.parse(rawBody);

  const conversation = await conversationService.create(userId, input);
  return NextResponse.json({ conversation }, { status: 201 });
});
