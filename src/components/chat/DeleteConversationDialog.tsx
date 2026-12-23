"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { getFriendlyErrorMessage, type ConversationDto } from "@/lib/conversations-api";

export interface DeleteConversationDialogProps {
  conversation: ConversationDto | null;
  onClose: () => void;
  onConfirm: (conversation: ConversationDto) => Promise<void>;
}

export function DeleteConversationDialog({
  conversation,
  onClose,
  onConfirm,
}: DeleteConversationDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = conversation !== null;
  const displayTitle = conversation?.title?.trim() || "Untitled conversation";

  async function handleConfirm() {
    if (!conversation) return;
    setDeleting(true);
    setError(null);
    try {
      await onConfirm(conversation);
      onClose();
    } catch (err) {
      setError(getFriendlyErrorMessage(err, "Could not delete conversation. Please try again."));
    } finally {
      setDeleting(false);
    }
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
      titleId="delete-conversation-dialog-title"
      descriptionId="delete-conversation-dialog-description"
      initialFocusRef={cancelRef}
      closeOnBackdropClick={!deleting}
    >
      <h2
        id="delete-conversation-dialog-title"
        className="font-display text-lg font-semibold text-ink"
      >
        Delete conversation?
      </h2>
      <p id="delete-conversation-dialog-description" className="mt-2 text-sm text-muted">
        Are you sure you want to delete{" "}
        <span className="font-medium text-ink">&ldquo;{displayTitle}&rdquo;</span>? All messages
        in this conversation will be deleted permanently. This action cannot be undone.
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
          <span>{deleting ? "Deleting…" : "Delete conversation"}</span>
        </Button>
      </div>
    </Dialog>
  );
}
