"use client";

import { useState, type FormEvent } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { getFriendlyErrorMessage } from "@/lib/tasks-api";
import { useSubmitGuard } from "@/lib/use-submit-guard";

export interface QuickAddFormProps {
  onQuickAdd: (title: string) => Promise<void>;
  onOpenFullCreate: () => void;
}

export function QuickAddForm({ onQuickAdd, onOpenFullCreate }: QuickAddFormProps) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { isSubmitting: submitting, run } = useSubmitGuard();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError("Enter a task title to add.");
      return;
    }

    await run(async () => {
      setError(null);
      try {
        await onQuickAdd(trimmed);
        setTitle("");
      } catch (err) {
        setError(getFriendlyErrorMessage(err, "Could not create task. Please try again."));
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2" noValidate>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor="quick-add-input" className="sr-only">
            Quick add task
          </label>
          <input
            id="quick-add-input"
            type="text"
            value={title}
            maxLength={200}
            disabled={submitting}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Quick add a task..."
            className="h-11 w-full rounded-sm border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint transition-[border-color,background-color] duration-150 hover:border-line-strong disabled:cursor-not-allowed disabled:bg-subtle disabled:text-faint"
          />
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="submit"
            variant="primary"
            disabled={submitting || title.trim().length === 0}
            className="h-11 flex-1 sm:flex-initial"
          >
            {submitting ? (
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{submitting ? "Adding…" : "Add"}</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={onOpenFullCreate}
            className="h-11"
          >
            More details
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
