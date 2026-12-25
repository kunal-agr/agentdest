"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  getVoicePreviewText,
  markdownToSpeechText,
  splitSpeechSentences,
} from "@/lib/speech-text";
import {
  DEFAULT_SPEECH_PITCH,
  getVoiceSettingsServerSnapshot,
  pickPreferredVoice,
  readVoiceSettings,
  sortVoicesForPicker,
  subscribeVoiceSettings,
  updateVoiceSettings,
  type VoiceSettings,
} from "@/lib/voice-settings";

export const SENTENCE_PAUSE_MS = 180;
export const VOICE_PREVIEW_MESSAGE_ID = "__voice_preview__";

function getSpeechSynthesis(): SpeechSynthesis | null {
  if (typeof window === "undefined") return null;
  if (typeof window.speechSynthesis === "undefined") return null;
  if (typeof window.SpeechSynthesisUtterance === "undefined") return null;
  return window.speechSynthesis;
}

function subscribeSupport(): () => void {
  return () => {};
}

function getClientSupport(): boolean {
  return getSpeechSynthesis() !== null;
}

function getServerSupport(): boolean {
  return false;
}

export interface UseSpeechSynthesisResult {
  supported: boolean;
  voicesReady: boolean;
  voices: SpeechSynthesisVoice[];
  settings: VoiceSettings;
  speakingMessageId: string | null;
  updateSettings: (patch: Partial<VoiceSettings>) => void;
  speak: (messageId: string, rawMarkdown: string) => void;
  previewVoice: (voiceURI?: string | null) => void;
  stop: () => void;
}

export function useSpeechSynthesis(): UseSpeechSynthesisResult {
  const supported = useSyncExternalStore(
    subscribeSupport,
    getClientSupport,
    getServerSupport,
  );
  const settings = useSyncExternalStore(
    subscribeVoiceSettings,
    readVoiceSettings,
    getVoiceSettingsServerSnapshot,
  );

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesReady, setVoicesReady] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const activeRef = useRef(true);
  const runIdRef = useRef(0);
  const queueRef = useRef<string[]>([]);
  const pauseTimerRef = useRef<number | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const settingsRef = useRef<VoiceSettings>(settings);

  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const clearPauseTimer = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    runIdRef.current += 1;
    queueRef.current = [];
    clearPauseTimer();
    const synth = getSpeechSynthesis();
    if (synth) {
      try {
        synth.cancel();
      } catch {
        // Ignore browser speech engine errors during cancel.
      }
    }
    if (activeRef.current) {
      setSpeakingMessageId(null);
    }
  }, [clearPauseTimer]);

  // Load voices asynchronously (voiceschanged), filter to en-IN/hi-IN only, and clean up under StrictMode.
  useEffect(() => {
    activeRef.current = true;
    const synth = getSpeechSynthesis();
    if (!synth) {
      return () => {
        activeRef.current = false;
      };
    }

    const loadVoices = () => {
      if (!activeRef.current) return;
      try {
        const list = synth.getVoices();
        const filtered = sortVoicesForPicker(Array.isArray(list) ? list : []);
        voicesRef.current = filtered;
        setVoices(filtered);
      } catch {
        // Keep empty voice list safely.
      } finally {
        if (activeRef.current) {
          setVoicesReady(true);
        }
      }
    };

    loadVoices();
    if (typeof synth.addEventListener === "function") {
      synth.addEventListener("voiceschanged", loadVoices);
    }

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
      if (typeof synth.removeEventListener === "function") {
        synth.removeEventListener("voiceschanged", loadVoices);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
      runIdRef.current += 1;
      queueRef.current = [];
      clearPauseTimer();
      try {
        synth.cancel();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, [stop, clearPauseTimer]);

  const speakQueue = useCallback(
    (
      messageId: string,
      sentences: string[],
      selectedVoice: SpeechSynthesisVoice,
    ) => {
      const synth = getSpeechSynthesis();
      if (!synth || !activeRef.current || sentences.length === 0) return;

      // Cancel any existing utterance queue and pending pause before starting.
      runIdRef.current += 1;
      const runId = runIdRef.current;
      clearPauseTimer();
      queueRef.current = [...sentences];
      try {
        synth.cancel();
      } catch {
        // Ignore cancel errors prior to starting a fresh utterance.
      }

      setSpeakingMessageId(messageId);

      const speakNext = () => {
        if (!activeRef.current || runIdRef.current !== runId) return;
        const nextChunk = queueRef.current.shift();
        if (!nextChunk) {
          setSpeakingMessageId(null);
          return;
        }

        const utterance = new window.SpeechSynthesisUtterance(nextChunk);
        const currentSettings = settingsRef.current;
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
        utterance.rate = currentSettings.rate;
        utterance.pitch = DEFAULT_SPEECH_PITCH;

        utterance.onend = () => {
          if (!activeRef.current || runIdRef.current !== runId) return;
          if (queueRef.current.length === 0) {
            setSpeakingMessageId(null);
            return;
          }
          // Short natural pause between sentences.
          pauseTimerRef.current = window.setTimeout(() => {
            pauseTimerRef.current = null;
            speakNext();
          }, SENTENCE_PAUSE_MS);
        };

        utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
          if (!activeRef.current || runIdRef.current !== runId) return;
          if (event.error === "canceled" || event.error === "interrupted") {
            return;
          }
          clearPauseTimer();
          queueRef.current = [];
          setSpeakingMessageId(null);
        };

        try {
          synth.speak(utterance);
        } catch {
          clearPauseTimer();
          queueRef.current = [];
          if (activeRef.current && runIdRef.current === runId) {
            setSpeakingMessageId(null);
          }
        }
      };

      speakNext();
    },
    [clearPauseTimer],
  );

  const speak = useCallback(
    (messageId: string, rawMarkdown: string) => {
      if (!activeRef.current) return;
      const selectedVoice = pickPreferredVoice(
        voicesRef.current,
        settingsRef.current.voiceURI,
      );
      // Never silently fall back to US/UK/other voices if no en-IN or hi-IN voice exists.
      if (!selectedVoice) return;

      const cleaned = markdownToSpeechText(rawMarkdown);
      const sentences = splitSpeechSentences(cleaned);
      if (sentences.length === 0) return;

      speakQueue(messageId, sentences, selectedVoice);
    },
    [speakQueue],
  );

  const previewVoice = useCallback(
    (voiceURI?: string | null) => {
      if (!activeRef.current) return;
      const targetURI =
        voiceURI !== undefined ? voiceURI : settingsRef.current.voiceURI;
      const selectedVoice = pickPreferredVoice(voicesRef.current, targetURI);
      if (!selectedVoice) return;

      const previewText = getVoicePreviewText(selectedVoice.lang);
      const sentences = splitSpeechSentences(previewText);
      speakQueue(VOICE_PREVIEW_MESSAGE_ID, sentences, selectedVoice);
    },
    [speakQueue],
  );

  const updateSettings = useCallback(
    (patch: Partial<VoiceSettings>) => {
      if (patch.voiceURI !== undefined) {
        stop();
      }
      updateVoiceSettings(patch);
    },
    [stop],
  );

  return {
    supported,
    voicesReady,
    voices,
    settings,
    speakingMessageId,
    updateSettings,
    speak,
    previewVoice,
    stop,
  };
}
