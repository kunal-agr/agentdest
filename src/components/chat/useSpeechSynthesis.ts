"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { chunkSpeechText, markdownToSpeechText } from "@/lib/speech-text";
import {
  getVoiceSettingsServerSnapshot,
  pickPreferredVoice,
  readVoiceSettings,
  sortVoicesForPicker,
  subscribeVoiceSettings,
  updateVoiceSettings,
  type VoiceSettings,
} from "@/lib/voice-settings";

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
  voices: SpeechSynthesisVoice[];
  settings: VoiceSettings;
  speakingMessageId: string | null;
  updateSettings: (patch: Partial<VoiceSettings>) => void;
  speak: (messageId: string, rawMarkdown: string) => void;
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
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const activeRef = useRef(true);
  const runIdRef = useRef(0);
  const queueRef = useRef<string[]>([]);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const settingsRef = useRef<VoiceSettings>(settings);

  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const stop = useCallback(() => {
    runIdRef.current += 1;
    queueRef.current = [];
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
  }, []);

  // Load voices asynchronously (voiceschanged) and clean up cleanly under StrictMode.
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
        const sorted = sortVoicesForPicker(Array.isArray(list) ? list : []);
        voicesRef.current = sorted;
        setVoices(sorted);
      } catch {
        // Keep empty voice list safely.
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
      try {
        synth.cancel();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, [stop]);

  const speak = useCallback((messageId: string, rawMarkdown: string) => {
    const synth = getSpeechSynthesis();
    if (!synth || !activeRef.current) return;

    const cleaned = markdownToSpeechText(rawMarkdown);
    const chunks = chunkSpeechText(cleaned);
    if (chunks.length === 0) return;

    // Cancel any existing utterance queue before starting the new message.
    runIdRef.current += 1;
    const runId = runIdRef.current;
    queueRef.current = chunks;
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
      const selectedVoice = pickPreferredVoice(
        voicesRef.current,
        currentSettings.voiceURI,
      );
      if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
      } else {
        utterance.lang = "en-IN";
      }
      utterance.rate = currentSettings.rate;

      utterance.onend = () => {
        if (!activeRef.current || runIdRef.current !== runId) return;
        speakNext();
      };

      utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
        if (!activeRef.current || runIdRef.current !== runId) return;
        if (event.error === "canceled" || event.error === "interrupted") {
          return;
        }
        queueRef.current = [];
        setSpeakingMessageId(null);
      };

      try {
        synth.speak(utterance);
      } catch {
        queueRef.current = [];
        if (activeRef.current && runIdRef.current === runId) {
          setSpeakingMessageId(null);
        }
      }
    };

    speakNext();
  }, []);

  const updateSettings = useCallback((patch: Partial<VoiceSettings>) => {
    updateVoiceSettings(patch);
  }, []);

  return {
    supported,
    voices,
    settings,
    speakingMessageId,
    updateSettings,
    speak,
    stop,
  };
}
