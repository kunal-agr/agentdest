import { getLanguageModel } from "@/agent/model";
import { handleModelError, runAgentStream } from "@/agent/run-agent";
import { getCurrentUserId } from "@/lib/current-user";
import { getEnv } from "@/lib/env";
import { ModelUnavailableError } from "@/lib/errors";
import { handleRoute, parseJsonBody } from "@/lib/http";
import { logger } from "@/lib/logger";
import { getDefaultRateLimiter } from "@/lib/rate-limit";
import { conversationService, extractTextFromParts } from "@/services/conversation.service";
import { toolCallLogService } from "@/services/tool-call-log.service";
import { chatRequestSchema } from "@/validation/chat.schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export const POST = handleRoute(async (request, { requestId }) => {
  // 1. Auth
  const userId = await getCurrentUserId();

  // 2. Validate { conversationId?, message } (only NEW user message; client history rejected)
  const rawBody = await parseJsonBody(request);
  const input = chatRequestSchema.parse(rawBody);

  // 3. Model config check (before charging quota)
  const model = getLanguageModel();

  // 4. Rate limit BEFORE creating a conversation so a rate-limited request never creates an empty row
  await getDefaultRateLimiter().checkAndConsume(userId);

  // 5. Verify ownership or create conversation with title derived from the first user message
  const firstUserText = extractTextFromParts(input.message.parts);
  const conversation = await conversationService.ensureConversation(
    userId,
    input.conversationId,
    firstUserText,
  );

  // 6. Load recent history from DB (never trust client history) and persist the new user message
  const maxHistoryMessages = getEnv().MAX_HISTORY_MESSAGES;
  const history = await conversationService.getHistoryForModel(
    userId,
    conversation.id,
    Math.max(0, maxHistoryMessages - 1),
  );

  await conversationService.appendUserMessageIfIdle(userId, conversation.id, input.message.parts);

  const combinedMessages = [
    ...history.map((msg) => ({
      id: msg.id,
      role: msg.role,
      parts: msg.parts,
    })),
    {
      role: "user" as const,
      parts: input.message.parts,
    },
  ];

  // 7. Stream agent response, persist assistant message + metadata, then record tool_call_logs (best-effort)
  const assistantMessageId = crypto.randomUUID();
  try {
    return await runAgentStream({
      messages: combinedMessages,
      model,
      userId,
      conversationId: conversation.id,
      assistantMessageId,
      requestId,
      maxHistoryMessages,
      abortSignal: request.signal,
      onFinish: async ({ parts, metadata, toolCallLogs }) => {
        const persistedParts =
          parts.length === 0 ? [{ type: "text", text: "Done." }] : parts;
        await conversationService.appendAssistantMessage(
          userId,
          conversation.id,
          persistedParts,
          { id: assistantMessageId, metadata },
        );

        if (toolCallLogs.length > 0) {
          try {
            await toolCallLogService.recordRun({
              userId,
              conversationId: conversation.id,
              messageId: assistantMessageId,
              entries: toolCallLogs,
            });
          } catch (logError) {
            // Tool call logging is best-effort and must never break a chat request (FR-TOOL-004).
            logger.error("Failed to record tool call logs", {
              requestId,
              conversationId: conversation.id,
              messageId: assistantMessageId,
              errorName: logError instanceof Error ? logError.name : "UnknownError",
            });
          }
        }
      },
    });
  } catch (error) {
    await conversationService.appendAssistantMessage(
      userId,
      conversation.id,
      [
        {
          type: "text",
          text: "Sorry, I couldn't finish responding because of an error. Please try again.",
        },
      ],
      { id: assistantMessageId },
    );
    const message = handleModelError(error, requestId);
    throw new ModelUnavailableError(message);
  }
});
