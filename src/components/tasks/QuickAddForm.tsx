"use client";

import { useRef, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, LoaderCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { dateTimeLocalToIso } from "@/lib/dates";
import {
  getFriendlyErrorMessage,
  type CreateTaskPayload,
  type TaskPriority,
} from "@/lib/tasks-api";
import { useSubmitGuard } from "@/lib/use-submit-guard";

export interface QuickAddFormProps {
  timeZone: string;
  onQuickAdd: (payload: CreateTaskPayload) => Promise<void>;
}

const PRIORITIES: Array<{ value: TaskPriority; label: string }> = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
];

export function QuickAddForm({ timeZone, onQuickAdd }: QuickAddFormProps) {
  const [title, setTitle] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [description, setDescription] = useState("");
  const [dueLocal, setDueLocal] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [error, setError] = useState<string | null>(null);
  const [dueError, setDueError] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const dueInputRef = useRef<HTMLInputElement>(null);
  const { isSubmitting: submitting, run } = useSubmitGuard();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Enter a task title to add.");
      titleInputRef.current?.focus();
      return;
    }

    let dueDateIso: string | null = null;
    if (expanded && dueLocal.trim().length > 0) {
      dueDateIso = dateTimeLocalToIso(dueLocal, timeZone);
      if (!dueDateIso) {
        setDueError("Enter a valid date and time.");
        dueInputRef.current?.focus();
        return;
      }
    }
    setDueError(null);

    await run(async () => {
      setError(null);
      try {
        await onQuickAdd({
          title: trimmed,
          description: expanded && description.trim().length > 0 ? description.trim() : null,
          dueDate: expanded ? dueDateIso : null,
          priority: expanded ? priority : "MEDIUM",
        });
        setTitle("");
        setDescription("");
        setDueLocal("");
        setPriority("MEDIUM");
        setExpanded(false);
      } catch (err) {
        setError(getFriendlyErrorMessage(err, "Could not create task. Please try again."));
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-md border border-line bg-surface p-3 sm:p-3.5"
      noValidate
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor="quick-add-input" className="sr-only">
            Task title
          </label>
          <input
            ref={titleInputRef}
            id="quick-add-input"
            type="text"
            value={title}
            maxLength={200}
            disabled={submitting}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error ? "quick-add-error" : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Add a task..."
            className="h-11 w-full rounded-sm border border-line bg-app px-3 text-sm text-ink placeholder:text-faint transition-[border-color,background-color] duration-150 hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          disabled={submitting || title.trim().length === 0}
          className="h-11 w-full sm:w-auto"
        >
          {submitting ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{submitting ? "Adding…" : "Add task"}</span>
        </Button>
      </div>

      {expanded ? (
        <div
          id="quick-add-details"
          className="space-y-3 border-t border-line pt-3"
        >
          <div className="space-y-1.5">
            <label htmlFor="quick-add-description" className="block text-xs font-medium text-ink">
              Description
            </label>
            <textarea
              id="quick-add-description"
              value={description}
              maxLength={2000}
              rows={2}
              disabled={submitting}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional notes or context"
              className="w-full min-w-0 max-w-full rounded-sm border border-line bg-app px-3 py-2 text-sm text-ink placeholder:text-faint hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1.5">
              <label htmlFor="quick-add-due" className="block text-xs font-medium text-ink">
                Due date &amp; time
              </label>
              <input
                ref={dueInputRef}
                id="quick-add-due"
                type="datetime-local"
                value={dueLocal}
                disabled={submitting}
                aria-invalid={dueError ? "true" : undefined}
                aria-describedby={dueError ? "quick-add-due-error quick-add-due-hint" : "quick-add-due-hint"}
                onChange={(event) => {
                  setDueLocal(event.target.value);
                  if (dueError) setDueError(null);
                }}
                className="h-11 w-full min-w-0 max-w-full rounded-sm border border-line bg-app px-3 text-sm text-ink hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
              />
              <p id="quick-add-due-hint" className="text-[11px] text-muted">
                Timezone: {timeZone}
              </p>
              {dueError ? (
                <p id="quick-add-due-error" role="alert" className="text-xs font-medium text-danger">
                  {dueError}
                </p>
              ) : null}
            </div>

            <div className="min-w-0 space-y-1.5">
              <label htmlFor="quick-add-priority" className="block text-xs font-medium text-ink">
                Priority
              </label>
              <select
                id="quick-add-priority"
                value={priority}
                disabled={submitting}
                onChange={(event) => setPriority(event.target.value as TaskPriority)}
                className="min-h-11 w-full min-w-0 max-w-full rounded-sm border border-line bg-app px-3 py-2 text-sm leading-normal text-ink hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
              >
                {PRIORITIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={submitting}
          aria-expanded={expanded}
          aria-controls="quick-add-details"
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-sm px-1 text-xs font-medium text-muted transition-colors hover:text-ink disabled:cursor-not-allowed disabled:text-faint sm:min-h-0 sm:py-0.5"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span>Fewer details</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span>More details</span>
            </>
          )}
        </button>

        {error ? (
          <p id="quick-add-error" role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
