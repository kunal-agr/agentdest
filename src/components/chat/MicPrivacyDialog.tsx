"use client";

import { Mic } from "lucide-react";
import { useId, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";

export interface MicPrivacyDialogProps {
  open: boolean;
  onClose: () => void;
  onAccept: () => void;
}

export function MicPrivacyDialog({ open, onClose, onAccept }: MicPrivacyDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      titleId={titleId}
      descriptionId={descriptionId}
      initialFocusRef={cancelRef}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-subtle text-ink">
          <Mic className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-ink">
            Use voice input?
          </h2>
          <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-muted">
            Your browser&apos;s speech recognition may send your microphone audio to its
            speech service to turn it into text. Transcripts only fill the chat box —
            nothing is sent to AgentDest until you press Send.
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          ref={cancelRef}
          type="button"
          variant="secondary"
          className="min-h-[40px]"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="primary"
          className="min-h-[40px]"
          onClick={onAccept}
        >
          Continue &amp; use mic
        </Button>
      </div>
    </Dialog>
  );
}
