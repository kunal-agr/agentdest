import { ApiError } from "@/lib/tasks-api";

export interface TraceRunMetadataDto {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  stepCount: number;
  stoppedByStepLimit: boolean;
  historyMessagesSent: number;
  durationMs: number;
}

export interface ToolCallTraceItemDto {
  id: string;
  stepIndex: number;
  toolName: string;
  arguments: unknown;
  result: unknown;
  status: "success" | "error";
  durationMs: number;
  createdAt: string;
}

export interface TraceStepDto {
  stepIndex: number;
  toolCalls: ToolCallTraceItemDto[];
}

export interface MessageTraceDto {
  messageId: string;
  conversationId: string;
  createdAt: string;
  totalDurationMs: number;
  metadata: TraceRunMetadataDto | null;
  steps: TraceStepDto[];
  toolCalls: ToolCallTraceItemDto[];
}

export async function fetchMessageTrace(messageId: string): Promise<MessageTraceDto> {
  const response = await fetch(`/api/messages/${encodeURIComponent(messageId)}/trace`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    let code = "INTERNAL";
    let message = "Failed to load trace.";
    try {
      const body = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (body.error?.code) code = body.error.code;
      if (body.error?.message) message = body.error.message;
    } catch {
      // Keep default error message when body is not JSON.
    }
    throw new ApiError(response.status, code, message);
  }

  return (await response.json()) as MessageTraceDto;
}
