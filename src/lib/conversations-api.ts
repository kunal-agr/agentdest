import { ApiError, getFriendlyErrorMessage } from "@/lib/tasks-api";

export const CONVERSATIONS_LIST_KEY = "/api/conversations";

export interface ConversationDto {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  parts: unknown[];
  createdAt: string;
}

export interface ConversationWithMessagesDto extends ConversationDto {
  messages: MessageDto[];
}

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, string[]>;
  };
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as ApiErrorBody;
    const code = body.error?.code ?? "INTERNAL";
    const message = body.error?.message ?? "Something went wrong. Please try again.";
    return new ApiError(response.status, code, message, body.error?.details);
  } catch {
    return new ApiError(
      response.status,
      "INTERNAL",
      "Unable to complete the request. Please try again.",
    );
  }
}

export async function fetchConversations(url: string = CONVERSATIONS_LIST_KEY): Promise<ConversationDto[]> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { conversations: ConversationDto[] };
  return data.conversations;
}

export async function fetchConversation(
  id: string,
  signal?: AbortSignal,
): Promise<ConversationWithMessagesDto> {
  const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { conversation: ConversationWithMessagesDto };
  return data.conversation;
}

export async function renameConversation(id: string, title: string): Promise<ConversationDto> {
  const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { conversation: ConversationDto };
  return data.conversation;
}

export async function deleteConversation(id: string): Promise<void> {
  const response = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export { ApiError, getFriendlyErrorMessage };
