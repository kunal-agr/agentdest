"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  RECOGNITION_LANGUAGES,
  SPEECH_RATE_OPTIONS,
  type RecognitionLanguage,
  type VoiceSettings,
} from "@/lib/voice-settings";

const RECOGNITION_LANGUAGE_LABELS: Record<RecognitionLanguage, string> = {
  "en-IN": "English (India) — en-IN",
  "hi-IN": "Hindi (India) — hi-IN",
};

export interface VoiceSettingsPopoverProps {
  supported: boolean;
  micSupported?: boolean;
  voices: SpeechSynthesisVoice[];
  settings: VoiceSettings;
  onUpdateSettings: (patch: Partial<VoiceSettings>) => void;
}

export function VoiceSettingsPopover({
  supported,
  micSupported = false,
  voices,
  settings,
  onUpdateSettings,
}: VoiceSettingsPopoverProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const voiceSelectId = useId();
  const rateSelectId = useId();
  const autoReadId = useId();
  const micLangSelectId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  const savedVoiceValue =
    settings.voiceURI && voices.some((v) => v.voiceURI === settings.voiceURI)
      ? settings.voiceURI
      : "";

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Voice settings"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Voice settings"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:h-9 sm:w-9"
      >
        <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby={titleId}
          className="absolute right-0 z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md border border-line bg-raised p-4 shadow-panel"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id={titleId} className="text-sm font-semibold text-ink">
              Voice settings
            </h2>
            <button
              type="button"
              aria-label="Close voice settings"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <X className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          {!supported ? (
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Read aloud isn&apos;t supported in this browser.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="space-y-1">
                <label htmlFor={voiceSelectId} className="block text-xs font-medium text-muted">
                  Voice
                </label>
                <select
                  id={voiceSelectId}
                  value={savedVoiceValue}
                  onChange={(event) =>
                    onUpdateSettings({
                      voiceURI: event.target.value || null,
                    })
                  }
                  className="h-10 w-full rounded-sm border border-line bg-surface px-2.5 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <option value="">Default (prefer local en-IN)</option>
                  {voices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang}
                      {voice.localService === false ? ", online" : ""})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] leading-snug text-faint">
                  Online voices send reply text to a speech service.
                </p>
              </div>

              <div className="space-y-1">
                <label htmlFor={rateSelectId} className="block text-xs font-medium text-muted">
                  Speed
                </label>
                <select
                  id={rateSelectId}
                  value={String(settings.rate)}
                  onChange={(event) => {
                    const parsed = Number(event.target.value);
                    if (Number.isFinite(parsed)) {
                      onUpdateSettings({ rate: parsed });
                    }
                  }}
                  className="h-10 w-full rounded-sm border border-line bg-surface px-2.5 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {SPEECH_RATE_OPTIONS.map((rate) => (
                    <option key={rate} value={String(rate)}>
                      {rate}x
                    </option>
                  ))}
                </select>
              </div>

              <label
                htmlFor={autoReadId}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-sm border border-line bg-surface px-3 py-2.5 text-xs font-medium text-ink"
              >
                <span>Auto-read replies</span>
                <input
                  id={autoReadId}
                  type="checkbox"
                  checked={settings.autoRead}
                  onChange={(event) =>
                    onUpdateSettings({ autoRead: event.target.checked })
                  }
                  className="h-4 w-4 accent-lime focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                />
              </label>
            </div>
          )}

          {micSupported ? (
            <div className="mt-3 space-y-1 border-t border-line pt-3">
              <label htmlFor={micLangSelectId} className="block text-xs font-medium text-muted">
                Voice input language
              </label>
              <select
                id={micLangSelectId}
                value={settings.recognitionLang}
                onChange={(event) => {
                  const next = event.target.value === "hi-IN" ? "hi-IN" : "en-IN";
                  onUpdateSettings({ recognitionLang: next });
                }}
                className="h-10 w-full rounded-sm border border-line bg-surface px-2.5 text-xs text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {RECOGNITION_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {RECOGNITION_LANGUAGE_LABELS[code]}
                  </option>
                ))}
              </select>
              <p className="text-[11px] leading-snug text-faint">
                Dictated text only fills the chat box. You press Send.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
