import { ApiError } from "@/lib/tasks-api";

export type ConfirmationStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED" | "STALE";
export type ConfirmationActionType = "DELETE_TASK" | "BULK_DELETE_TASKS";

export interface DeleteTaskPayloadDto {
  taskId: string;
  title: string;
  dueDate?: string | null;
  completed?: boolean;
  updatedAt?: string;
}

export interface BulkDeleteTasksPayloadDto {
  items: Array<{
    id: string;
    title: string;
    dueDate?: string | null;
    completed?: boolean;
    updatedAt?: string;
  }>;
}

export interface ConfirmationDto {
  id: string;
  conversationId: string | null;
  actionType: ConfirmationActionType;
  payload: DeleteTaskPayloadDto | BulkDeleteTasksPayloadDto;
  status: ConfirmationStatus;
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}

export interface ConfirmActionResponse {
  confirmation: ConfirmationDto;
  deletedCount: number;
  alreadyGoneCount: number;
  totalCount: number;
}

export interface CancelActionResponse {
  confirmation: ConfirmationDto;
}

export interface ConfirmationResolutionEvent {
  status: "CONFIRMED" | "CANCELLED";
  deletedCount?: number;
  alreadyGoneCount?: number;
  totalCount?: number;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as {
      error?: { code?: unknown; message?: unknown; details?: unknown };
    };
    const code = typeof body.error?.code === "string" ? body.error.code : "INTERNAL";
    const message =
      typeof body.error?.message === "string" && body.error.message.trim().length > 0
        ? body.error.message
        : "Something went wrong. Please try again.";
    const details =
      body.error?.details && typeof body.error.details === "object"
        ? (body.error.details as Record<string, string[]>)
        : undefined;
    return new ApiError(response.status, code, message, details);
  } catch {
    return new ApiError(response.status, "INTERNAL", "Something went wrong. Please try again.");
  }
}

export async function fetchConfirmation(
  id: string,
  signal?: AbortSignal,
): Promise<ConfirmationDto> {
  const response = await fetch(`/api/confirmations/${encodeURIComponent(id)}`, {
    method: "GET",
    signal,
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { confirmation: ConfirmationDto };
  return data.confirmation;
}

export async function confirmPendingAction(id: string): Promise<ConfirmActionResponse> {
  const response = await fetch(`/api/confirmations/${encodeURIComponent(id)}/confirm`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as ConfirmActionResponse;
}

export async function cancelPendingAction(id: string): Promise<CancelActionResponse> {
  const response = await fetch(`/api/confirmations/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return (await response.json()) as CancelActionResponse;
}

/**
 * Fixed follow-up template sent after Confirm or Cancel (ARCHITECTURE.md 6.3 step 5).
 * Includes ONLY status and counts — NEVER task titles (titles are untrusted text).
 */
export function formatConfirmationFollowUpMessage(event: ConfirmationResolutionEvent): string {
  if (event.status === "CANCELLED") {
    return "Deletion cancelled.";
  }

  const deleted = event.deletedCount ?? 0;
  const alreadyGone = event.alreadyGoneCount ?? 0;

  if (alreadyGone > 0 && deleted === 0) {
    const noun = alreadyGone === 1 ? "task was" : "tasks were";
    return `Deletion confirmed: ${alreadyGone} ${noun} already gone.`;
  }

  if (alreadyGone > 0) {
    const deletedNoun = deleted === 1 ? "task" : "tasks";
    const goneNoun = alreadyGone === 1 ? "was" : "were";
    return `Deletion confirmed: ${deleted} ${deletedNoun} deleted, ${alreadyGone} ${goneNoun} already gone.`;
  }

  const deletedNoun = deleted === 1 ? "task" : "tasks";
  return `Deletion confirmed: ${deleted} ${deletedNoun} deleted.`;
}
