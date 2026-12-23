import { getLanguageModel } from "@/agent/model";
import { handleModelError, runAgentStream } from "@/agent/run-agent";
import { getCurrentUserId } from "@/lib/current-user";
import { ModelUnavailableError } from "@/lib/errors";
import { handleRoute, parseJsonBody } from "@/lib/http";
import { getDefaultRateLimiter } from "@/lib/rate-limit";
import { chatRequestSchema } from "@/validation/chat.schema";

export const dynamic = "force-dynamic";

export const POST = handleRoute(async (request, { requestId }) => {
  const userId = await getCurrentUserId();

  const rawBody = await parseJsonBody(request);
  const input = chatRequestSchema.parse(rawBody);

  const model = getLanguageModel();

  // Enforce per-user per-minute rate limit and daily cap (FR-LIMIT-001, FR-LIMIT-002).
  // Checked after validating input and provider configuration so misconfig doesn't consume quota.
  // One request = one user turn sent to /api/chat. Classic CRUD routes are never limited.
  await getDefaultRateLimiter().checkAndConsume(userId);

  try {
    return await runAgentStream({
      messages: input.messages,
      model,
      userId,
      requestId,
      abortSignal: request.signal,
    });
  } catch (error) {
    const message = handleModelError(error, requestId);
    throw new ModelUnavailableError(message);
  }
});
