"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { getFriendlyErrorMessage, type TaskDto } from "@/lib/tasks-api";
import { useSubmitGuard } from "@/lib/use-submit-guard";

export interface DeleteConfirmDialogProps {
  task: TaskDto | null;
  onClose: () => void;
  onConfirm: (task: TaskDto) => Promise<void>;
}

export function DeleteConfirmDialog({ task, onClose, onConfirm }: DeleteConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { isSubmitting: deleting, run } = useSubmitGuard();

  const open = task !== null;

  async function handleConfirm() {
    if (!task) return;
    await run(async () => {
      setError(null);
      try {
        await onConfirm(task);
        onClose();
      } catch (err) {
        setError(getFriendlyErrorMessage(err, "Could not delete task. Please try again."));
      }
    });
  }

  function handleClose() {
    if (deleting) return;
    setError(null);
    onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      titleId="delete-task-dialog-title"
      descriptionId="delete-task-dialog-description"
      initialFocusRef={cancelRef}
      closeOnBackdropClick={!deleting}
    >
      <h2 id="delete-task-dialog-title" className="font-display text-lg font-semibold text-ink">
        Delete task?
      </h2>
      <p id="delete-task-dialog-description" className="mt-2 text-sm text-muted">
        Are you sure you want to delete{" "}
        <span className="font-medium text-ink">&ldquo;{task?.title}&rdquo;</span>? This action
        cannot be undone.
      </p>

      {error ? (
        <div
          role="alert"
          className="mt-3 rounded-sm border border-danger/40 bg-danger-bg px-3 py-2 text-xs font-medium text-ink"
        >
          {error}
        </div>
      ) : null}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button ref={cancelRef} variant="secondary" disabled={deleting} onClick={handleClose}>
          Cancel
        </Button>
        <Button variant="danger" disabled={deleting} onClick={handleConfirm}>
          {deleting ? (
            <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={1.8} aria-hidden="true" />
          ) : null}
          <span>{deleting ? "Deleting…" : "Delete task"}</span>
        </Button>
      </div>
    </Dialog>
  );
}
