"use client";

import { useState } from "react";
import { getToolName, type DynamicToolUIPart, type ToolUIPart } from "ai";
import {
  ConfirmationCard,
  type ConfirmationItemPreview,
} from "@/components/chat/ConfirmationCard";
import type {
  ConfirmationResolutionEvent,
  ConfirmationStatus,
} from "@/lib/confirmations-api";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ListTodo,
  LoaderCircle,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";

export type AnyToolUIPart = ToolUIPart | DynamicToolUIPart;

const TOOL_LABELS: Record<string, string> = {
  createTask: "Create task",
  getAllTasks: "List tasks",
  getTaskById: "Get task",
  updateTask: "Update task",
  deleteTask: "Delete task",
  completeTask: "Complete task",
  getPendingTasks: "List pending tasks",
  bulkCreateTasks: "Bulk create tasks",
  bulkUpdateTasks: "Bulk update tasks",
  bulkDeleteTasks: "Bulk delete tasks",
  cancelPendingAction: "Cancel deletion",
};

const SENSITIVE_KEY_PATTERN =
  /(api[-_]?key|secret|token|password|authorization|cookie|connection[-_]?string|database[-_]?url|auth[-_]?secret)/i;

function sanitizeForDisplay(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForDisplay(item, depth + 1));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = "[redacted]";
      } else {
        out[key] = sanitizeForDisplay(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(sanitizeForDisplay(value), null, 2);
  } catch {
    return String(value);
  }
}

interface ParsedToolOutcome {
  status:
    | "running"
    | "success"
    | "error"
    | "awaiting_confirmation"
    | "checking_confirmation"
    | "cancelled"
    | "expired";
  statusLabel: string;
  summary: string;
}

function getToolOutcome(part: AnyToolUIPart): ParsedToolOutcome {
  if (part.state === "input-streaming" || part.state === "input-available") {
    return {
      status: "running",
      statusLabel: "Working…",
      summary: "Waiting for tool result…",
    };
  }

  if (part.state === "output-error") {
    return {
      status: "error",
      statusLabel: "Failed",
      summary: part.errorText || "Tool call failed.",
    };
  }

  if (part.state === "output-denied") {
    return {
      status: "error",
      statusLabel: "Denied",
      summary: "Tool execution was denied.",
    };
  }

  if (part.state === "output-available") {
    const output = part.output;
    if (output !== null && typeof output === "object") {
      const envelope = output as {
        ok?: unknown;
        data?: unknown;
        error?: { code?: unknown; message?: unknown };
      };

      if (envelope.ok === false) {
        const message =
          typeof envelope.error?.message === "string" && envelope.error.message.trim().length > 0
            ? envelope.error.message
            : "The tool returned an error.";
        return {
          status: "error",
          statusLabel: "Failed",
          summary: message,
        };
      }

      if (envelope.ok === true && envelope.data !== null && typeof envelope.data === "object") {
        const data = envelope.data as Record<string, unknown>;
        if (data.status === "confirmation_required") {
          const summary =
            typeof data.summary === "string" && data.summary.trim().length > 0
              ? data.summary
              : "This task has NOT been deleted yet. Waiting for confirmation.";
          return {
            status: "awaiting_confirmation",
            statusLabel: "Waiting for confirmation",
            summary,
          };
        }

        if (typeof data.title === "string") {
          return {
            status: "success",
            statusLabel: "Completed",
            summary: data.title,
          };
        }

        if (Array.isArray(data.tasks)) {
          const count = data.tasks.length;
          return {
            status: "success",
            statusLabel: "Completed",
            summary: `Returned ${count} ${count === 1 ? "task" : "tasks"}${data.truncated === true ? " (truncated)" : ""}.`,
          };
        }

        if (typeof data.count === "number") {
          return {
            status: "success",
            statusLabel: "Completed",
            summary: `Processed ${data.count} ${data.count === 1 ? "task" : "tasks"}.`,
          };
        }
      }
    }

    return {
      status: "success",
      statusLabel: "Completed",
      summary: "Done.",
    };
  }

  return {
    status: "running",
    statusLabel: "Working…",
    summary: "In progress…",
  };
}

function ToolGlyph({ toolName }: { toolName: string }) {
  if (toolName === "createTask" || toolName === "bulkCreateTasks") {
    return <Plus className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />;
  }
  if (toolName === "deleteTask" || toolName === "bulkDeleteTasks") {
    return <Trash2 className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />;
  }
  return <ListTodo className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />;
}

function StatusGlyph({ status }: { status: ParsedToolOutcome["status"] }) {
  if (status === "success") {
    return <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />;
  }
  if (status === "error") {
    return <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />;
  }
  if (status === "cancelled") {
    return <XCircle className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />;
  }
  if (status === "awaiting_confirmation" || status === "expired") {
    return <Clock className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />;
  }
  return <LoaderCircle className="h-3.5 w-3.5 animate-spin" strokeWidth={1.8} aria-hidden="true" />;
}

interface ParsedConfirmationPayload {
  confirmationId: string;
  actionType: "DELETE_TASK" | "BULK_DELETE_TASKS";
  title?: string;
  items?: ConfirmationItemPreview[];
}

function extractConfirmationPayload(part: AnyToolUIPart): ParsedConfirmationPayload | null {
  if (part.state !== "output-available") return null;
  const output = part.output;
  if (output === null || typeof output !== "object") return null;
  const envelope = output as { ok?: unknown; data?: unknown };
  if (envelope.ok !== true || envelope.data === null || typeof envelope.data !== "object") {
    return null;
  }
  const data = envelope.data as Record<string, unknown>;
  if (data.status !== "confirmation_required") return null;
  if (typeof data.confirmationId !== "string" || !data.confirmationId.trim()) return null;

  const actionType =
    data.actionType === "BULK_DELETE_TASKS" ? "BULK_DELETE_TASKS" : "DELETE_TASK";
  const title = typeof data.title === "string" ? data.title : undefined;
  const items = Array.isArray(data.items)
    ? data.items
        .filter(
          (item): item is ConfirmationItemPreview =>
            item !== null &&
            typeof item === "object" &&
            typeof (item as { id?: unknown }).id === "string" &&
            typeof (item as { title?: unknown }).title === "string",
        )
        .map((item) => ({ id: item.id, title: item.title }))
    : undefined;

  return {
    confirmationId: data.confirmationId,
    actionType,
    title,
    items,
  };
}

export interface ToolCallCardProps {
  part: AnyToolUIPart;
  confirmationRefreshById?: Record<string, number>;
  onConfirmationResolved?: (event: ConfirmationResolutionEvent) => void;
}

export function ToolCallCard({
  part,
  confirmationRefreshById,
  onConfirmationResolved,
}: ToolCallCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [confirmationStatus, setConfirmationStatus] = useState<ConfirmationStatus | null>(null);
  const toolName = getToolName(part);
  const label = TOOL_LABELS[toolName] ?? toolName;
  const baseOutcome = getToolOutcome(part);
  const confirmationPayload = extractConfirmationPayload(part);

  let outcome: ParsedToolOutcome = baseOutcome;
  if (confirmationPayload && baseOutcome.status === "awaiting_confirmation") {
    if (confirmationStatus === null) {
      outcome = {
        ...baseOutcome,
        status: "checking_confirmation",
        statusLabel: "Checking…",
      };
    } else if (confirmationStatus === "CONFIRMED") {
      outcome = {
        ...baseOutcome,
        status: "success",
        statusLabel: "Confirmed",
      };
    } else if (confirmationStatus === "CANCELLED") {
      outcome = {
        ...baseOutcome,
        status: "cancelled",
        statusLabel: "Cancelled",
      };
    } else if (confirmationStatus === "EXPIRED") {
      outcome = {
        ...baseOutcome,
        status: "expired",
        statusLabel: "Expired",
      };
    } else if (confirmationStatus === "STALE") {
      outcome = {
        ...baseOutcome,
        status: "expired",
        statusLabel: "Changed",
      };
    }
  }

  const hasDetails =
    part.input !== undefined ||
    (part.state === "output-available" && part.output !== undefined) ||
    (part.state === "output-error" && Boolean(part.errorText));

  const statusColorClass =
    outcome.status === "success"
      ? "text-success"
      : outcome.status === "error"
        ? "text-danger"
        : outcome.status === "expired"
          ? "text-warning"
          : outcome.status === "awaiting_confirmation" ||
              outcome.status === "checking_confirmation" ||
              outcome.status === "cancelled"
            ? "text-muted"
            : "text-info";

  return (
    <div className="rounded-[12px] border border-line bg-subtle p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
          <ToolGlyph toolName={toolName} />
          <span className="text-sm font-medium text-ink">{label}</span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${statusColorClass}`}
          >
            <StatusGlyph status={outcome.status} />
            <span>{outcome.statusLabel}</span>
          </span>
        </div>

        <button
          type="button"
          aria-expanded={expanded}
          aria-label={`${expanded ? "Collapse" : "Expand"} ${label} details`}
          disabled={!hasDetails}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted transition-colors hover:bg-surface hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
          )}
        </button>
      </div>

      {confirmationPayload ? (
        <div className="mt-2.5">
          <ConfirmationCard
            confirmationId={confirmationPayload.confirmationId}
            actionType={confirmationPayload.actionType}
            title={confirmationPayload.title}
            items={confirmationPayload.items}
            refreshKey={confirmationRefreshById?.[confirmationPayload.confirmationId] ?? 0}
            onStatusChange={setConfirmationStatus}
            onResolved={onConfirmationResolved}
          />
        </div>
      ) : outcome.status === "awaiting_confirmation" ? (
        <p className="mt-1.5 text-xs text-muted">{outcome.summary}</p>
      ) : outcome.status === "error" ? (
        <p className="mt-1.5 text-xs text-danger">{outcome.summary}</p>
      ) : null}

      {expanded && hasDetails ? (
        <div className="mt-2.5 space-y-2 border-t border-line pt-2.5 text-xs">
          <div className="flex items-center gap-2 text-muted">
            <span className="font-medium">Tool:</span>
            <code className="font-mono text-ink">{toolName}</code>
          </div>

          {part.input !== undefined ? (
            <div>
              <div className="mb-1 font-medium text-muted">Arguments</div>
              <pre className="overflow-x-auto rounded-xs border border-line bg-surface p-2 font-mono text-[11px] leading-relaxed text-ink">
                {formatJson(part.input)}
              </pre>
            </div>
          ) : null}

          <div>
            <div className="mb-1 font-medium text-muted">Result summary</div>
            <p className="text-ink">{outcome.summary}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
