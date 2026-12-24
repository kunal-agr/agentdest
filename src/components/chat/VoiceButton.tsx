"use client";

import { Mic, Square } from "lucide-react";

export const MIC_UNSUPPORTED_LABEL = "Voice input isn't supported in this browser.";

export interface VoiceButtonProps {
  supported: boolean;
  listening: boolean;
  disabled?: boolean;
  onClick: () => void;
}

export function VoiceButton({
  supported,
  listening,
  disabled = false,
  onClick,
}: VoiceButtonProps) {
  const isDisabled = !supported || disabled;
  const label = !supported
    ? MIC_UNSUPPORTED_LABEL
    : listening
      ? "Stop listening"
      : "Start voice input";

  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-label={label}
      aria-pressed={supported ? listening : undefined}
      title={label}
      onClick={onClick}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-45 sm:h-10 sm:w-10 ${
        listening
          ? "bg-danger-bg text-danger hover:bg-danger-bg/80"
          : "text-muted hover:bg-subtle hover:text-ink"
      }`}
    >
      {listening ? (
        <Square className="h-4 w-4 animate-pulse" strokeWidth={2} aria-hidden="true" />
      ) : (
        <Mic className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
      )}
    </button>
  );
}
