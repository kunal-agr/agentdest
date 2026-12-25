export const VOICE_SETTINGS_STORAGE_KEY = "agentdest:voice-settings";

export const SPEECH_RATE_OPTIONS = [0.85, 0.95, 1, 1.15, 1.3, 1.5] as const;
export const DEFAULT_SPEECH_PITCH = 1.0;
export const RECOGNITION_LANGUAGES = ["en-IN", "hi-IN"] as const;
export type RecognitionLanguage = (typeof RECOGNITION_LANGUAGES)[number];

export interface VoiceSettings {
  voiceURI: string | null;
  rate: number;
  autoRead: boolean;
  recognitionLang: RecognitionLanguage;
  micNoticeAccepted: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  voiceURI: null,
  rate: 0.95,
  autoRead: false,
  recognitionLang: "en-IN",
  micNoticeAccepted: false,
};

const MIN_RATE = 0.5;
const MAX_RATE = 2;

export interface VoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

function clampRate(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_VOICE_SETTINGS.rate;
  }
  return Math.min(MAX_RATE, Math.max(MIN_RATE, value));
}

function sanitizeRecognitionLang(value: unknown): RecognitionLanguage {
  return value === "hi-IN" ? "hi-IN" : "en-IN";
}

function normalizeSettings(raw: unknown): VoiceSettings {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_VOICE_SETTINGS;
  }
  const obj = raw as Record<string, unknown>;
  return {
    voiceURI:
      typeof obj.voiceURI === "string" && obj.voiceURI.trim().length > 0
        ? obj.voiceURI
        : null,
    rate: clampRate(obj.rate),
    autoRead: typeof obj.autoRead === "boolean" ? obj.autoRead : false,
    recognitionLang: sanitizeRecognitionLang(obj.recognitionLang),
    micNoticeAccepted:
      typeof obj.micNoticeAccepted === "boolean" ? obj.micNoticeAccepted : false,
  };
}

let memorySettings: VoiceSettings = DEFAULT_VOICE_SETTINGS;
let lastRawStorageValue: string | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function readVoiceSettings(): VoiceSettings {
  if (typeof window === "undefined") {
    return DEFAULT_VOICE_SETTINGS;
  }
  try {
    const raw = window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY);
    if (!raw) {
      lastRawStorageValue = null;
      return memorySettings;
    }
    if (raw === lastRawStorageValue) {
      return memorySettings;
    }
    const parsed = normalizeSettings(JSON.parse(raw));
    lastRawStorageValue = raw;
    memorySettings = parsed;
    return parsed;
  } catch {
    return memorySettings;
  }
}

export function writeVoiceSettings(next: VoiceSettings): VoiceSettings {
  const normalized = normalizeSettings(next);
  memorySettings = normalized;
  const serialized = JSON.stringify(normalized);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(VOICE_SETTINGS_STORAGE_KEY, serialized);
      lastRawStorageValue = serialized;
    } catch {
      lastRawStorageValue = null;
      // Storage unavailable (private mode, quota, blocked): keep in-memory settings.
    }
  }
  notifyListeners();
  return normalized;
}

export function updateVoiceSettings(patch: Partial<VoiceSettings>): VoiceSettings {
  const current = readVoiceSettings();
  return writeVoiceSettings({ ...current, ...patch });
}

export function subscribeVoiceSettings(listener: () => void): () => void {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === VOICE_SETTINGS_STORAGE_KEY) {
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

export function getVoiceSettingsServerSnapshot(): VoiceSettings {
  return DEFAULT_VOICE_SETTINGS;
}

/** Test-only helper to reset the in-memory fallback between unit tests. */
export function resetVoiceSettingsMemoryCache(): void {
  memorySettings = DEFAULT_VOICE_SETTINGS;
  lastRawStorageValue = null;
}

function normalizeLang(lang: string): string {
  return lang.toLowerCase().replace(/_/g, "-");
}

function isEnglishIndian(lang: string): boolean {
  return normalizeLang(lang) === "en-in";
}

function isHindiIndian(lang: string): boolean {
  return normalizeLang(lang) === "hi-in";
}

export function isSupportedSpeechVoice(voice: Pick<VoiceLike, "lang">): boolean {
  return isEnglishIndian(voice.lang) || isHindiIndian(voice.lang);
}

/**
 * Keeps ONLY `en-IN` and `hi-IN` voices so US/UK/other voices are never silently
 * shown or selected. Orders `en-IN` first, then `hi-IN`, preferring local voices
 * over online ones within each tier, then alphabetically by name.
 */
export function sortVoicesForPicker<T extends VoiceLike>(voices: T[]): T[] {
  return voices
    .filter(isSupportedSpeechVoice)
    .sort((a, b) => {
      const tier = (v: VoiceLike) => (isEnglishIndian(v.lang) ? 0 : 1);
      const tierDiff = tier(a) - tier(b);
      if (tierDiff !== 0) return tierDiff;
      if (a.localService !== b.localService) {
        return a.localService ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
}

/**
 * Picks the preferred `en-IN` or `hi-IN` voice:
 * 1. Exact saved `preferredVoiceURI` if present and in `en-IN` / `hi-IN`.
 * 2. First `en-IN` voice, preferring `localService === true`.
 * 3. First `hi-IN` voice, preferring `localService === true`.
 * 4. `null` if neither `en-IN` nor `hi-IN` is available (never falls back to US/UK).
 */
export function pickPreferredVoice<T extends VoiceLike>(
  voices: T[],
  preferredVoiceURI: string | null,
): T | null {
  const supported = voices.filter(isSupportedSpeechVoice);
  if (supported.length === 0) return null;

  if (preferredVoiceURI) {
    const exact = supported.find((v) => v.voiceURI === preferredVoiceURI);
    if (exact) return exact;
  }

  const pickTier = (predicate: (v: T) => boolean): T | null => {
    const matches = supported.filter(predicate);
    if (matches.length === 0) return null;
    const localMatch = matches.find((v) => v.localService);
    return localMatch ?? matches[0] ?? null;
  };

  return (
    pickTier((v) => isEnglishIndian(v.lang)) ??
    pickTier((v) => isHindiIndian(v.lang)) ??
    null
  );
}
