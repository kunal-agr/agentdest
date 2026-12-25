"use client";

import { useRef, useState, type FormEvent } from "react";
import { LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { dateTimeLocalToIso, isoToDateTimeLocal } from "@/lib/dates";
import {
  ApiError,
  getFriendlyErrorMessage,
  type CreateTaskPayload,
  type TaskDto,
  type TaskPriority,
  type UpdateTaskPayload,
} from "@/lib/tasks-api";

export interface TaskFormDialogProps {
  open: boolean;
  task: TaskDto | null;
  timeZone: string;
  onClose: () => void;
  onCreate: (payload: CreateTaskPayload) => Promise<void>;
  onUpdate: (id: string, payload: UpdateTaskPayload) => Promise<void>;
}

const PRIORITIES: Array<{ value: TaskPriority; label: string }> = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
];

export function TaskFormDialog({
  open,
  task,
  timeZone,
  onClose,
  onCreate,
  onUpdate,
}: TaskFormDialogProps) {
  const isEdit = task !== null;
  const titleInputRef = useRef<HTMLInputElement>(null);
  const dueInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [dueLocal, setDueLocal] = useState(isoToDateTimeLocal(task?.dueDate ?? null, timeZone));
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "MEDIUM");
  const [completed, setCompleted] = useState(task?.completed ?? false);
  const [submitting, setSubmitting] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [dueError, setDueError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    let hasValidationError = false;

    let firstInvalid: "title" | "due" | null = null;

    if (!trimmedTitle) {
      setTitleError("Title is required.");
      firstInvalid = "title";
      hasValidationError = true;
    } else if (trimmedTitle.length > 200) {
      setTitleError("Title must be at most 200 characters.");
      firstInvalid = "title";
      hasValidationError = true;
    } else {
      setTitleError(null);
    }

    let dueDateIso: string | null = null;
    if (dueLocal.trim().length > 0) {
      dueDateIso = dateTimeLocalToIso(dueLocal, timeZone);
      if (!dueDateIso) {
        setDueError("Enter a valid date and time.");
        if (!firstInvalid) firstInvalid = "due";
        hasValidationError = true;
      } else {
        setDueError(null);
      }
    } else {
      setDueError(null);
    }

    if (hasValidationError) {
      if (firstInvalid === "title") {
        titleInputRef.current?.focus();
      } else if (firstInvalid === "due") {
        dueInputRef.current?.focus();
      }
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const normalizedDescription = description.trim().length > 0 ? description.trim() : null;
      if (isEdit && task) {
        await onUpdate(task.id, {
          title: trimmedTitle,
          description: normalizedDescription,
          dueDate: dueDateIso,
          priority,
          completed,
        });
      } else {
        await onCreate({
          title: trimmedTitle,
          description: normalizedDescription,
          dueDate: dueDateIso,
          priority,
        });
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.details?.title?.[0]) {
        setTitleError(err.details.title[0]);
      }
      if (err instanceof ApiError && err.details?.dueDate?.[0]) {
        setDueError(err.details.dueDate[0]);
      }
      setFormError(
        getFriendlyErrorMessage(
          err,
          isEdit ? "Could not save changes. Please try again." : "Could not create task. Please try again.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      titleId="task-form-dialog-title"
      initialFocusRef={titleInputRef}
      maxWidthClass="sm:max-w-[520px]"
      closeOnBackdropClick={!submitting}
      padded={false}
    >
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-4 py-3 sm:border-b-0 sm:px-6 sm:pt-6 sm:pb-0">
        <h2 id="task-form-dialog-title" className="font-display text-lg font-semibold text-ink">
          {isEdit ? "Edit task" : "Create task"}
        </h2>
        <button
          type="button"
          aria-label="Close dialog"
          disabled={submitting}
          onClick={onClose}
          className="inline-flex h-11 w-11 -mt-2 -mr-2 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-subtle hover:text-ink disabled:cursor-not-allowed disabled:text-faint sm:h-10 sm:w-10"
        >
          <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden" noValidate>
        <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-6">
          {formError ? (
            <div
              role="alert"
              className="rounded-sm border border-danger/40 bg-danger-bg px-3 py-2 text-xs font-medium text-ink"
            >
              {formError}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor="task-title-field" className="block text-xs font-medium text-ink">
              Title <span className="text-danger">*</span>
            </label>
            <input
              ref={titleInputRef}
              id="task-title-field"
              type="text"
              value={title}
              maxLength={200}
              disabled={submitting}
              aria-invalid={titleError ? "true" : undefined}
              aria-describedby={titleError ? "task-title-error" : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                if (titleError) setTitleError(null);
              }}
              placeholder="e.g. Send the revised proposal to Maya"
              className="h-11 w-full min-w-0 max-w-full rounded-sm border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
            />
            {titleError ? (
              <p id="task-title-error" role="alert" className="text-xs font-medium text-danger">
                {titleError}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-description-field" className="block text-xs font-medium text-ink">
              Description
            </label>
            <textarea
              id="task-description-field"
              value={description}
              maxLength={2000}
              rows={3}
              disabled={submitting}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional notes or context"
              className="w-full min-w-0 max-w-full rounded-sm border border-line bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-faint hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <label htmlFor="task-due-field" className="block text-xs font-medium text-ink">
                Due date &amp; time
              </label>
              <input
                ref={dueInputRef}
                id="task-due-field"
                type="datetime-local"
                value={dueLocal}
                disabled={submitting}
                aria-invalid={dueError ? "true" : undefined}
                aria-describedby={dueError ? "task-due-error task-due-hint" : "task-due-hint"}
                onChange={(event) => {
                  setDueLocal(event.target.value);
                  if (dueError) setDueError(null);
                }}
                className="min-h-11 w-full min-w-0 max-w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm leading-normal text-ink hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
              />
              <p id="task-due-hint" className="text-[11px] text-muted">
                Timezone: {timeZone}
              </p>
              {dueError ? (
                <p id="task-due-error" role="alert" className="text-xs font-medium text-danger">
                  {dueError}
                </p>
              ) : null}
            </div>

            <div className="min-w-0 space-y-1.5">
              <label htmlFor="task-priority-field" className="block text-xs font-medium text-ink">
                Priority
              </label>
              <select
                id="task-priority-field"
                value={priority}
                disabled={submitting}
                onChange={(event) => setPriority(event.target.value as TaskPriority)}
                className="min-h-11 w-full min-w-0 max-w-full rounded-sm border border-line bg-surface px-3 py-2 text-sm leading-normal text-ink hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
              >
                {PRIORITIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isEdit ? (
            <label
              htmlFor="task-completed-field"
              className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm px-1 py-1 sm:min-h-0"
            >
              <input
                id="task-completed-field"
                type="checkbox"
                checked={completed}
                disabled={submitting}
                onChange={(event) => setCompleted(event.target.checked)}
                className="h-[18px] w-[18px] rounded-[5px] accent-[var(--primary)]"
              />
              <span className="text-sm text-ink">Mark as completed</span>
            </label>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-line bg-raised px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4">
          <Button variant="secondary" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? (
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
            ) : null}
            <span>{submitting ? "Saving…" : isEdit ? "Save changes" : "Create task"}</span>
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
