// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_VOICE_SETTINGS,
  pickPreferredVoice,
  readVoiceSettings,
  resetVoiceSettingsMemoryCache,
  sortVoicesForPicker,
  updateVoiceSettings,
  VOICE_SETTINGS_STORAGE_KEY,
  type VoiceLike,
} from "@/lib/voice-settings";

describe("voice-settings storage (FR-VOICE-003)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetVoiceSettingsMemoryCache();
    vi.restoreAllMocks();
  });

  it("returns safe defaults with rate 0.95, autoRead OFF, and no autoSend field", () => {
    const settings = readVoiceSettings();
    expect(settings).toEqual(DEFAULT_VOICE_SETTINGS);
    expect(settings.rate).toBe(0.95);
    expect(settings.autoRead).toBe(false);
    expect(settings.recognitionLang).toBe("en-IN");
    expect("autoSend" in settings).toBe(false);
  });

  it("persists and clamps valid voice settings", () => {
    updateVoiceSettings({
      voiceURI: "voice-en-in-local",
      rate: 99,
      autoRead: true,
      recognitionLang: "hi-IN",
    });

    const raw = JSON.parse(
      window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY) ?? "{}",
    ) as Record<string, unknown>;
    expect(raw.voiceURI).toBe("voice-en-in-local");
    expect(raw.rate).toBe(2);
    expect(raw.autoRead).toBe(true);
    expect(raw.recognitionLang).toBe("hi-IN");
    expect("autoSend" in raw).toBe(false);

    resetVoiceSettingsMemoryCache();
    expect(readVoiceSettings()).toMatchObject({
      voiceURI: "voice-en-in-local",
      rate: 2,
      autoRead: true,
      recognitionLang: "hi-IN",
    });
  });

  it("works in memory without throwing when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    expect(readVoiceSettings()).toEqual(DEFAULT_VOICE_SETTINGS);
    const updated = updateVoiceSettings({ autoRead: true, rate: 1.3 });
    expect(updated.autoRead).toBe(true);
    expect(updated.rate).toBe(1.3);
    expect(readVoiceSettings().autoRead).toBe(true);
  });
});

describe("pickPreferredVoice and sortVoicesForPicker (FR-VOICE-003)", () => {
  const voices: VoiceLike[] = [
    { voiceURI: "fr-local", name: "Thomas", lang: "fr-FR", localService: true },
    { voiceURI: "en-us-online", name: "Google US", lang: "en-US", localService: false },
    { voiceURI: "hi-in-online", name: "Google hi-IN", lang: "hi-IN", localService: false },
    { voiceURI: "en-in-online", name: "Google en-IN", lang: "en-IN", localService: false },
    { voiceURI: "en-gb-local", name: "Daniel", lang: "en-GB", localService: true },
    { voiceURI: "hi-in-local", name: "Lekha", lang: "hi-IN", localService: true },
    { voiceURI: "en-in-local", name: "Rishi", lang: "en-IN", localService: true },
  ];

  it("shows ONLY en-IN and hi-IN voices, with local voices before online", () => {
    const sorted = sortVoicesForPicker(voices);
    expect(sorted.map((v) => v.voiceURI)).toEqual([
      "en-in-local",
      "en-in-online",
      "hi-in-local",
      "hi-in-online",
    ]);
  });

  it("prefers local en-IN over online en-IN when no voiceURI is saved", () => {
    expect(pickPreferredVoice(voices, null)?.voiceURI).toBe("en-in-local");
  });

  it("falls back to online en-IN when no local en-IN exists", () => {
    const filtered = voices.filter((v) => v.voiceURI !== "en-in-local");
    expect(pickPreferredVoice(filtered, null)?.voiceURI).toBe("en-in-online");
  });

  it("falls back to local hi-IN when no en-IN voice exists", () => {
    const filtered = voices.filter((v) => !v.lang.startsWith("en-IN"));
    expect(pickPreferredVoice(filtered, null)?.voiceURI).toBe("hi-in-local");
  });

  it("returns null instead of silently picking US/UK/other voices when no en-IN or hi-IN exists", () => {
    const onlyForeign = voices.filter(
      (v) => v.lang !== "en-IN" && v.lang !== "hi-IN",
    );
    expect(pickPreferredVoice(onlyForeign, null)).toBeNull();
    expect(pickPreferredVoice(onlyForeign, "en-us-online")).toBeNull();
  });

  it("honors exact saved voiceURI when it is an en-IN or hi-IN voice", () => {
    expect(pickPreferredVoice(voices, "hi-in-online")?.voiceURI).toBe("hi-in-online");
  });

  it("returns null when no voices exist", () => {
    expect(pickPreferredVoice([], "en-in-local")).toBeNull();
  });
});
