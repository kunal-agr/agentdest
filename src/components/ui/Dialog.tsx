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
  padded?: boolean;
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
  padded = true,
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

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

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
      className={`mx-2 my-0 max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-full overflow-hidden rounded-t-lg border border-line bg-raised p-0 text-ink shadow-[var(--shadow-dialog)] open:flex open:flex-col sm:m-auto sm:max-h-[calc(100dvh-2rem)] sm:w-full sm:rounded-lg ${maxWidthClass} max-sm:mt-auto max-sm:mb-0`}
    >
      {open ? (
        padded ? (
          <div className="min-h-0 w-full min-w-0 overflow-y-auto p-4 sm:p-6">{children}</div>
        ) : (
          <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
            {children}
          </div>
        )
      ) : null}
    </dialog>
  );
}
