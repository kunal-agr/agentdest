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

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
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
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface sm:h-10 sm:w-10"
      >
        <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
      </button>

      {open ? (
        <>
          {/* Mobile / short-height backdrop for bottom-sheet presentation */}
          <div
            aria-hidden="true"
            onClick={() => {
              setOpen(false);
              triggerRef.current?.focus();
            }}
            className="fixed inset-0 z-30 bg-[var(--overlay)] sm:hidden [@media(max-height:500px)]:block"
          />
          <div
            ref={panelRef}
            role="dialog"
            aria-labelledby={titleId}
            className="fixed inset-x-3 bottom-3 z-40 max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[13px] border border-line bg-raised p-4 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:right-0 sm:bottom-full sm:mb-2 sm:max-h-[calc(100dvh-7rem)] sm:w-72 [@media(max-height:500px)]:fixed [@media(max-height:500px)]:inset-x-auto [@media(max-height:500px)]:right-3 [@media(max-height:500px)]:bottom-3 [@media(max-height:500px)]:mb-0 [@media(max-height:500px)]:max-h-[calc(100dvh-1.5rem)] [@media(max-height:500px)]:w-[min(22rem,calc(100vw-1.5rem))]"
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
              className="inline-flex h-11 w-11 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:h-8 sm:w-8"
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
                  className="min-h-10 w-full rounded-sm border border-line bg-surface px-2.5 py-2 text-xs leading-normal text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
                  className="min-h-10 w-full rounded-sm border border-line bg-surface px-2.5 py-2 text-xs leading-normal text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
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
        </>
      ) : null}
    </div>
  );
}
