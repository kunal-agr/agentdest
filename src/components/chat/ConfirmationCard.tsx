"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, LoaderCircle, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  cancelPendingAction,
  confirmPendingAction,
  fetchConfirmation,
  type ConfirmationResolutionEvent,
  type ConfirmationStatus,
} from "@/lib/confirmations-api";
import { ApiError } from "@/lib/tasks-api";

export const BULK_PREVIEW_LIMIT = 10;

export interface ConfirmationItemPreview {
  id: string;
  title: string;
}

export interface ConfirmationCardProps {
  confirmationId: string;
  actionType: "DELETE_TASK" | "BULK_DELETE_TASKS";
  title?: string;
  items?: ConfirmationItemPreview[];
  /** Incremented when a matching cancelPendingAction tool call succeeds so the card refreshes. */
  refreshKey?: number;
  onStatusChange?: (status: ConfirmationStatus) => void;
  onResolved?: (event: ConfirmationResolutionEvent) => void;
}

function getPreviewItems(props: ConfirmationCardProps): ConfirmationItemPreview[] {
  if (props.actionType === "BULK_DELETE_TASKS" && Array.isArray(props.items)) {
    return props.items;
  }
  if (props.title) {
    return [{ id: "single", title: props.title }];
  }
  return [];
}

function FinalStatusBanner({
  status,
  summary,
  isBulk,
}: {
  status: Exclude<ConfirmationStatus, "PENDING">;
  summary: string | null;
  isBulk: boolean;
}) {
  if (status === "CONFIRMED") {
    return (
      <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-success">
        <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span>{summary ? `Confirmed — ${summary}` : "Confirmed"}</span>
      </div>
    );
  }
  if (status === "CANCELLED") {
    return (
      <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted">
        <XCircle className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span>Cancelled — no tasks were deleted.</span>
      </div>
    );
  }
  if (status === "STALE") {
    return (
      <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning">
        <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
        <span>
          {isBulk
            ? "One or more tasks changed since the confirmation was created. Please ask again."
            : "This task changed since the confirmation was created. Please ask again."}
        </span>
      </div>
    );
  }
  return (
    <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning">
      <Clock className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <span>Expired — ask again if you still want to delete.</span>
    </div>
  );
}

/**
 * Interactive confirmation card for destructive Agent actions (DESIGN.md §4.8, FR-CHAT-007).
 * Hydrates real server status via GET /api/confirmations/[id] so page reloads show the truth.
 */
export function ConfirmationCard(props: ConfirmationCardProps) {
  const { confirmationId, actionType, refreshKey = 0, onStatusChange, onResolved } = props;
  const [status, setStatus] = useState<ConfirmationStatus>("PENDING");
  const [isHydrating, setIsHydrating] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState<"confirm" | "cancel" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [outcomeSummary, setOutcomeSummary] = useState<string | null>(null);

  const onStatusChangeRef = useRef(onStatusChange);
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  const applyServerStatus = useCallback((nextStatus: ConfirmationStatus) => {
    setStatus(nextStatus);
    onStatusChangeRef.current?.(nextStatus);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetchConfirmation(confirmationId, controller.signal)
      .then((confirmation) => {
        if (!active) return;
        applyServerStatus(confirmation.status);
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) {
          applyServerStatus("EXPIRED");
          return;
        }
        setErrorMessage("Couldn't check confirmation status. Please try again.");
      })
      .finally(() => {
        if (!active) return;
        setIsHydrating(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [confirmationId, refreshKey, applyServerStatus]);

  // Refresh a pending card when the tab regains focus so stale cards update across tabs.
  useEffect(() => {
    if (status !== "PENDING") return;

    const handleFocus = () => {
      fetchConfirmation(confirmationId)
        .then((confirmation) => {
          applyServerStatus(confirmation.status);
        })
        .catch(() => {
          // Ignore silent background focus-refresh errors.
        });
    };

    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [confirmationId, status, applyServerStatus]);

  const items = getPreviewItems(props);
  const isBulk = actionType === "BULK_DELETE_TASKS";
  const totalCount = isBulk ? items.length : 1;
  const visibleItems = isBulk ? items.slice(0, BULK_PREVIEW_LIMIT) : items;
  const hiddenCount = isBulk ? Math.max(0, items.length - visibleItems.length) : 0;

  async function refreshStatusAfterConflict(): Promise<void> {
    try {
      const latest = await fetchConfirmation(confirmationId);
      applyServerStatus(latest.status);
      if (latest.status !== "PENDING") {
        setErrorMessage(null);
      }
    } catch {
      // Keep the displayed conflict message if status lookup also fails.
    }
  }

  async function handleConfirm(): Promise<void> {
    setErrorMessage(null);
    setIsSubmitting("confirm");
    try {
      const result = await confirmPendingAction(confirmationId);
      applyServerStatus(result.confirmation.status);

      const parts: string[] = [];
      if (result.deletedCount > 0) {
        parts.push(
          `${result.deletedCount} ${result.deletedCount === 1 ? "task" : "tasks"} deleted`,
        );
      }
      if (result.alreadyGoneCount > 0) {
        parts.push(
          `${result.alreadyGoneCount} already gone`,
        );
      }
      setOutcomeSummary(parts.length > 0 ? `${parts.join(", ")}.` : null);

      onResolved?.({
        status: "CONFIRMED",
        deletedCount: result.deletedCount,
        alreadyGoneCount: result.alreadyGoneCount,
        totalCount: result.totalCount,
      });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
        if (error.status === 409) {
          await refreshStatusAfterConflict();
        }
      } else {
        setErrorMessage("Couldn't confirm deletion. Please try again.");
      }
    } finally {
      setIsSubmitting(null);
    }
  }

  async function handleCancel(): Promise<void> {
    setErrorMessage(null);
    setIsSubmitting("cancel");
    try {
      const result = await cancelPendingAction(confirmationId);
      applyServerStatus(result.confirmation.status);
      onResolved?.({ status: "CANCELLED" });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
        if (error.status === 409) {
          await refreshStatusAfterConflict();
        }
      } else {
        setErrorMessage("Couldn't cancel deletion. Please try again.");
      }
    } finally {
      setIsSubmitting(null);
    }
  }

  const borderClass =
    status === "PENDING"
      ? "border-warning/60"
      : status === "CONFIRMED"
        ? "border-success/40"
        : "border-line";

  return (
    <section
      aria-label="Confirm deletion"
      className={`rounded-[12px] border bg-surface p-4 ${borderClass}`}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-danger-bg text-danger">
          <Trash2 className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-sm font-semibold text-ink">Confirm deletion?</h3>

          {isBulk ? (
            <div className="mt-1.5 text-xs text-muted">
              <p>
                This will permanently delete{" "}
                <span className="font-medium text-ink">
                  {totalCount} {totalCount === 1 ? "task" : "tasks"}
                </span>
                :
              </p>
              {visibleItems.length > 0 ? (
                <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto rounded-xs border border-line bg-subtle px-2.5 py-2 text-ink">
                  {visibleItems.map((item) => (
                    <li key={item.id} className="truncate">
                      {item.title}
                    </li>
                  ))}
                  {hiddenCount > 0 ? (
                    <li className="text-muted">and {hiddenCount} more</li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted">
              This will permanently delete{" "}
              <span className="font-medium text-ink">
                {props.title ? `“${props.title}”` : "this task"}
              </span>
              .
            </p>
          )}

          {isHydrating ? (
            <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Checking status…</span>
            </div>
          ) : status === "PENDING" ? (
            <>
              {errorMessage ? (
                <p
                  role="alert"
                  className="mt-2.5 flex items-center gap-1.5 text-xs text-danger"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </p>
              ) : null}

              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSubmitting !== null}
                  onClick={() => void handleCancel()}
                  className="min-h-[40px] w-full sm:w-auto"
                >
                  {isSubmitting === "cancel" ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : null}
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  disabled={isSubmitting !== null}
                  onClick={() => void handleConfirm()}
                  className="min-h-[40px] w-full sm:w-auto"
                >
                  {isSubmitting === "confirm" ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : null}
                  Confirm delete
                </Button>
              </div>
            </>
          ) : (
            <>
              <FinalStatusBanner status={status} summary={outcomeSummary} isBulk={isBulk} />
              {errorMessage ? (
                <p className="mt-1 text-xs text-muted">{errorMessage}</p>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
