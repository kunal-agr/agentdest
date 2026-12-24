"use client";

import type { KeyboardEvent } from "react";
import { ListTodo, MessageSquare } from "lucide-react";

export type WorkspaceMode = "classic" | "agent";

export const WORKSPACE_MODE_STORAGE_KEY = "agentdest-mode";

export function readStoredMode(): WorkspaceMode {
  try {
    const stored = window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY);
    if (stored === "classic" || stored === "agent") {
      return stored;
    }
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions).
  }
  return "classic";
}

export function saveStoredMode(mode: WorkspaceMode): void {
  try {
    window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors.
  }
}

export interface ModeToggleProps {
  mode: WorkspaceMode;
  onModeChange: (mode: WorkspaceMode) => void;
  disabled?: boolean;
}

const SEGMENTS: ReadonlyArray<{
  value: WorkspaceMode;
  label: string;
  Icon: typeof ListTodo;
}> = [
  { value: "classic", label: "Classic", Icon: ListTodo },
  { value: "agent", label: "Agent", Icon: MessageSquare },
];

export function ModeToggle({ mode, onModeChange, disabled = false }: ModeToggleProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: WorkspaceMode) {
    if (disabled) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const next: WorkspaceMode = current === "classic" ? "agent" : "classic";
      onModeChange(next);
      const group = event.currentTarget.closest('[role="group"]');
      const nextButton = group?.querySelector<HTMLButtonElement>(`[data-mode="${next}"]`);
      nextButton?.focus();
    }
  }

  return (
    <div
      role="group"
      aria-label="Workspace mode"
      className="grid h-11 w-full max-w-[260px] grid-cols-2 gap-0.5 rounded-[10px] border border-line bg-subtle p-1 sm:h-10 sm:w-[220px] sm:gap-1"
    >
      {SEGMENTS.map(({ value, label, Icon }) => {
        const selected = mode === value;
        return (
          <button
            key={value}
            type="button"
            data-mode={value}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => {
              if (!selected) {
                onModeChange(value);
              }
            }}
            onKeyDown={(event) => handleKeyDown(event, value)}
            className={`relative inline-flex h-full min-w-0 cursor-pointer items-center justify-center gap-1 rounded-xs px-1.5 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-150 ease-[var(--ease-ui)] before:absolute before:-inset-y-1.5 before:inset-x-0 disabled:cursor-not-allowed disabled:text-faint sm:gap-1.5 sm:px-2 sm:before:hidden ${
              selected
                ? "border border-line bg-raised text-ink after:absolute after:right-1.5 after:bottom-0 after:left-1.5 after:h-[3px] after:rounded-full after:bg-lime sm:after:right-2 sm:after:left-2"
                : "border border-transparent text-muted hover:text-ink"
            }`}
          >
            <Icon
              className={`h-3.5 w-3.5 shrink-0 ${selected ? "text-ink" : "text-muted"}`}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
