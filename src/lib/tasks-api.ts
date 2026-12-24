import { getOverdueBeforeIso, getTodayRangeIso, getUpcomingStartIso } from "@/lib/dates";

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH";
export type TaskStatus = "all" | "pending" | "completed";
export type TaskSortField = "dueDate" | "priority" | "createdAt";
export type TaskSortOrder = "asc" | "desc";
export type DueDateFilter = "all" | "overdue" | "today" | "upcoming";

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  completed: boolean;
  dueDate: string | null;
  priority: TaskPriority;
  createdAt: string;
  updatedAt: string;
}

export interface TaskFilterState {
  status: TaskStatus;
  priority: "ALL" | TaskPriority;
  dueDate: DueDateFilter;
  q: string;
  sortBy: TaskSortField;
  sortOrder: TaskSortOrder;
}

export const DEFAULT_TASK_FILTERS: TaskFilterState = {
  status: "all",
  priority: "ALL",
  dueDate: "all",
  q: "",
  sortBy: "createdAt",
  sortOrder: "desc",
};

export interface CreateTaskPayload {
  title: string;
  description?: string | null;
  dueDate?: string | null;
  priority?: TaskPriority;
}

export interface UpdateTaskPayload {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
  priority?: TaskPriority;
  completed?: boolean;
}

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, string[]>;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, string[]>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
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

export function buildTasksUrl(
  filters: TaskFilterState,
  timeZone: string,
  now: Date = new Date(),
): string {
  const params = new URLSearchParams();

  // Overdue only applies to pending tasks; override status to pending when overdue filter is active.
  const effectiveStatus = filters.dueDate === "overdue" ? "pending" : filters.status;
  params.set("status", effectiveStatus);

  if (filters.priority !== "ALL") {
    params.set("priority", filters.priority);
  }

  const trimmedQuery = filters.q.trim();
  if (trimmedQuery.length > 0) {
    params.set("q", trimmedQuery);
  }

  if (filters.dueDate === "overdue") {
    params.set("dueBefore", getOverdueBeforeIso(now));
  } else if (filters.dueDate === "today") {
    const range = getTodayRangeIso(timeZone, now);
    params.set("dueAfter", range.start);
    params.set("dueBefore", range.end);
  } else if (filters.dueDate === "upcoming") {
    params.set("dueAfter", getUpcomingStartIso(timeZone, now));
  }

  params.set("sortBy", filters.sortBy);
  params.set("sortOrder", filters.sortOrder);

  return `/api/tasks?${params.toString()}`;
}

export async function fetchTasks(url: string, signal?: AbortSignal): Promise<TaskDto[]> {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { tasks: TaskDto[] };
  return data.tasks;
}

export async function createTask(payload: CreateTaskPayload): Promise<TaskDto> {
  const response = await fetch("/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function updateTask(id: string, payload: UpdateTaskPayload): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function completeTask(id: string): Promise<TaskDto> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(id)}/complete`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  const data = (await response.json()) as { task: TaskDto };
  return data.task;
}

export async function deleteTask(id: string): Promise<void> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
}

export function getFriendlyErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message || fallback;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return fallback;
  }
  return fallback;
}

export function hasActiveFilters(filters: TaskFilterState): boolean {
  return (
    filters.status !== "all" ||
    filters.priority !== "ALL" ||
    filters.dueDate !== "all" ||
    filters.q.trim().length > 0
  );
}
