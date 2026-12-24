"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RecognitionLanguage } from "@/lib/voice-settings";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type WindowWithSpeechRecognition = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function subscribeSupport(): () => void {
  return () => {};
}

function getClientSupport(): boolean {
  return getSpeechRecognitionConstructor() !== null;
}

function getServerSupport(): boolean {
  return false;
}

export function getSpeechRecognitionErrorMessage(code: string): string | null {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access was blocked. Allow microphone permission in your browser settings and try again.";
    case "no-speech":
      return "No speech was heard. Tap the mic and try speaking clearly.";
    case "audio-capture":
      return "No microphone was found. Check your microphone connection and try again.";
    case "network":
      return "Voice input couldn't reach the speech service. Check your connection and try again.";
    case "aborted":
      return null;
    default:
      return "Voice input stopped unexpectedly. Please try again or type your message.";
  }
}

export interface UseSpeechRecognitionOptions {
  lang: RecognitionLanguage;
  onFinalTranscript: (text: string) => void;
  onInterimTranscript?: (text: string) => void;
  onStart?: () => void;
}

export interface UseSpeechRecognitionResult {
  supported: boolean;
  listening: boolean;
  error: string | null;
  clearError: () => void;
  start: () => void;
  stop: () => void;
}

export function useSpeechRecognition({
  lang,
  onFinalTranscript,
  onInterimTranscript,
  onStart,
}: UseSpeechRecognitionOptions): UseSpeechRecognitionResult {
  const supported = useSyncExternalStore(
    subscribeSupport,
    getClientSupport,
    getServerSupport,
  );
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRef = useRef(true);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const runIdRef = useRef(0);
  const langRef = useRef(lang);
  const onFinalRef = useRef(onFinalTranscript);
  const onInterimRef = useRef(onInterimTranscript);
  const onStartRef = useRef(onStart);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onInterimRef.current = onInterimTranscript;
  }, [onInterimTranscript]);

  useEffect(() => {
    onStartRef.current = onStart;
  }, [onStart]);

  const stop = useCallback(() => {
    runIdRef.current += 1;
    const instance = recognitionRef.current;
    recognitionRef.current = null;
    if (instance) {
      instance.onstart = null;
      instance.onresult = null;
      instance.onerror = null;
      instance.onend = null;
      try {
        instance.abort();
      } catch {
        // Ignore browser abort errors during cleanup.
      }
    }
    if (activeRef.current) {
      setListening(false);
    }
    onInterimRef.current?.("");
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor || !activeRef.current) return;

    // Tear down any previous instance before starting a new session.
    stop();
    setError(null);
    onStartRef.current?.();

    runIdRef.current += 1;
    const runId = runIdRef.current;

    let instance: SpeechRecognitionInstance;
    try {
      instance = new Ctor();
    } catch {
      setError("Voice input couldn't start in this browser.");
      return;
    }

    instance.lang = langRef.current;
    instance.continuous = false;
    instance.interimResults = true;

    instance.onstart = () => {
      if (!activeRef.current || runIdRef.current !== runId) return;
      setListening(true);
    };

    instance.onresult = (event: SpeechRecognitionEventLike) => {
      if (!activeRef.current || runIdRef.current !== runId) return;
      let finalChunk = "";
      let interimChunk = "";

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const alt = result?.[0];
        if (!alt || typeof alt.transcript !== "string") continue;
        if (result.isFinal) {
          finalChunk += alt.transcript;
        } else {
          interimChunk += alt.transcript;
        }
      }

      if (interimChunk.trim()) {
        onInterimRef.current?.(interimChunk.trim());
      } else {
        onInterimRef.current?.("");
      }

      const trimmedFinal = finalChunk.trim();
      if (trimmedFinal) {
        onInterimRef.current?.("");
        onFinalRef.current(trimmedFinal);
      }
    };

    instance.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (!activeRef.current || runIdRef.current !== runId) return;
      onInterimRef.current?.("");
      const message = getSpeechRecognitionErrorMessage(event.error);
      if (message) {
        setError(message);
      }
      setListening(false);
    };

    instance.onend = () => {
      if (!activeRef.current || runIdRef.current !== runId) return;
      if (recognitionRef.current === instance) {
        recognitionRef.current = null;
      }
      onInterimRef.current?.("");
      setListening(false);
    };

    recognitionRef.current = instance;
    try {
      instance.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError("Voice input couldn't start. Please try again.");
    }
  }, [stop]);

  useEffect(() => {
    activeRef.current = true;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stop();
      }
    };
    const handlePageHide = () => {
      stop();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      activeRef.current = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
      runIdRef.current += 1;
      const instance = recognitionRef.current;
      recognitionRef.current = null;
      if (instance) {
        instance.onstart = null;
        instance.onresult = null;
        instance.onerror = null;
        instance.onend = null;
        try {
          instance.abort();
        } catch {
          // Ignore cleanup abort errors.
        }
      }
    };
  }, [stop]);

  return {
    supported,
    listening,
    error,
    clearError,
    start,
    stop,
  };
}
