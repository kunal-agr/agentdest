"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  descriptionId?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  maxWidthClass?: string;
  closeOnBackdropClick?: boolean;
  children: ReactNode;
}

/**
 * Accessible modal dialog built on the native `<dialog>` element.
 * Renders centered on desktop and as a bottom sheet on small screens.
 */
export function Dialog({
  open,
  onClose,
  titleId,
  descriptionId,
  initialFocusRef,
  maxWidthClass = "sm:max-w-[440px]",
  closeOnBackdropClick = true,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
      }

      const focusTarget = initialFocusRef?.current;
      if (focusTarget) {
        focusTarget.focus();
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
        previousFocusRef.current.focus();
        previousFocusRef.current = null;
      }
    }
  }, [open, initialFocusRef]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (closeOnBackdropClick && event.target === dialogRef.current) {
          onClose();
        }
      }}
      className={`m-0 w-full max-w-none rounded-t-lg border border-line bg-raised p-0 text-ink shadow-[var(--shadow-dialog)] open:flex open:flex-col sm:m-auto sm:rounded-lg ${maxWidthClass} max-sm:mt-auto max-sm:mb-0`}
    >
      {open ? <div className="w-full p-6">{children}</div> : null}
    </dialog>
  );
}
