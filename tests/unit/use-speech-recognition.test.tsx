// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { MIC_UNSUPPORTED_LABEL } from "@/components/chat/VoiceButton";
import {
  getSpeechRecognitionErrorMessage,
  useSpeechRecognition,
} from "@/components/chat/useSpeechRecognition";
import {
  readVoiceSettings,
  resetVoiceSettingsMemoryCache,
  updateVoiceSettings,
} from "@/lib/voice-settings";
import { render } from "./render";

interface MockRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; length: number; [index: number]: { transcript: string } }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  abort: ReturnType<typeof vi.fn>;
}

function installMockSpeechRecognition() {
  const instances: MockRecognitionInstance[] = [];

  class FakeSpeechRecognition implements MockRecognitionInstance {
    lang = "";
    continuous = false;
    interimResults = false;
    onstart: (() => void) | null = null;
    onresult: MockRecognitionInstance["onresult"] = null;
    onerror: MockRecognitionInstance["onerror"] = null;
    onend: (() => void) | null = null;
    start = vi.fn(() => {
      this.onstart?.();
    });
    stop = vi.fn(() => {
      this.onend?.();
    });
    abort = vi.fn(() => {
      this.onend?.();
    });

    constructor() {
      instances.push(this);
    }
  }

  Object.defineProperty(window, "SpeechRecognition", {
    value: FakeSpeechRecognition,
    configurable: true,
    writable: true,
  });

  return { instances };
}

function clearMockSpeechRecognition() {
  Object.defineProperty(window, "SpeechRecognition", {
    value: undefined,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(window, "webkitSpeechRecognition", {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

function Harness({
  onFinal,
  onReady,
}: {
  onFinal: (text: string) => void;
  onReady: (api: ReturnType<typeof useSpeechRecognition>) => void;
}) {
  const api = useSpeechRecognition({
    lang: "en-IN",
    onFinalTranscript: onFinal,
  });
  onReady(api);
  return (
    <div>
      <span data-testid="supported">{String(api.supported)}</span>
      <span data-testid="listening">{String(api.listening)}</span>
      <span data-testid="error">{api.error ?? "none"}</span>
    </div>
  );
}

describe("getSpeechRecognitionErrorMessage (FR-VOICE-002)", () => {
  it("maps standard SpeechRecognition errors to plain-English copy", () => {
    expect(getSpeechRecognitionErrorMessage("not-allowed")).toContain("Microphone access");
    expect(getSpeechRecognitionErrorMessage("service-not-allowed")).toContain(
      "Microphone access",
    );
    expect(getSpeechRecognitionErrorMessage("no-speech")).toContain("No speech");
    expect(getSpeechRecognitionErrorMessage("network")).toContain("connection");
    expect(getSpeechRecognitionErrorMessage("audio-capture")).toContain("No microphone");
    expect(getSpeechRecognitionErrorMessage("aborted")).toBeNull();
  });
});

describe("useSpeechRecognition (FR-VOICE-001, FR-VOICE-002)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetVoiceSettingsMemoryCache();
    clearMockSpeechRecognition();
  });

  afterEach(() => {
    cleanup();
    clearMockSpeechRecognition();
    vi.restoreAllMocks();
  });

  it("handles final transcripts, stops on tab hide, and ignores stale callbacks", () => {
    const { instances } = installMockSpeechRecognition();
    const onFinal = vi.fn();
    let api!: ReturnType<typeof useSpeechRecognition>;

    render(<Harness onFinal={onFinal} onReady={(a) => (api = a)} />);
    expect(screen.getByTestId("supported")).toHaveTextContent("true");

    act(() => {
      api.start();
    });
    expect(instances).toHaveLength(1);
    const first = instances[0]!;
    expect(first.lang).toBe("en-IN");
    expect(screen.getByTestId("listening")).toHaveTextContent("true");

    act(() => {
      first.onresult?.({
        resultIndex: 0,
        results: [
          {
            isFinal: true,
            length: 1,
            0: { transcript: "buy milk tomorrow" },
          },
        ],
      });
    });
    expect(onFinal).toHaveBeenCalledWith("buy milk tomorrow");

    // Hide tab -> aborts active recognition cleanly.
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(first.abort).toHaveBeenCalled();
    expect(screen.getByTestId("listening")).toHaveTextContent("false");
    Object.defineProperty(document, "hidden", { value: false, configurable: true });

    // Start a second session; firing stale error on first must not surface.
    act(() => {
      api.start();
    });
    act(() => {
      first.onerror?.({ error: "network" });
    });
    expect(screen.getByTestId("error")).toHaveTextContent("none");
  });

  it("surfaces plain-English error for not-allowed", () => {
    const { instances } = installMockSpeechRecognition();
    let api!: ReturnType<typeof useSpeechRecognition>;

    render(<Harness onFinal={() => {}} onReady={(a) => (api = a)} />);
    act(() => {
      api.start();
    });
    act(() => {
      instances[0]?.onerror?.({ error: "not-allowed" });
    });

    expect(screen.getByTestId("error")).toHaveTextContent("Microphone access was blocked");
    expect(screen.getByTestId("listening")).toHaveTextContent("false");
  });
});

describe("ChatPanel mic input integration (FR-VOICE-001, FR-VOICE-002)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
    resetVoiceSettingsMemoryCache();
    clearMockSpeechRecognition();
  });

  afterEach(() => {
    cleanup();
    clearMockSpeechRecognition();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("disables mic button with clear tooltip when unsupported", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/conversations") {
        return Response.json({ conversations: [] });
      }
      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ChatPanel timeZone="Asia/Kolkata" isVisible onTasksMutated={() => {}} />
      </SWRConfig>,
    );

    const micBtn = await screen.findByRole("button", { name: MIC_UNSUPPORTED_LABEL });
    expect(micBtn).toBeDisabled();
  });

  it("shows one-time privacy notice before first use, appends transcript, and never auto-sends", async () => {
    const { instances } = installMockSpeechRecognition();
    let chatPostCount = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/conversations") {
        return Response.json({ conversations: [] });
      }
      if (url === "/api/chat" && init?.method === "POST") {
        chatPostCount += 1;
      }
      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ChatPanel timeZone="Asia/Kolkata" isVisible onTasksMutated={() => {}} />
      </SWRConfig>,
    );

    const textarea = screen.getByLabelText("Message AgentDest") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Existing" } });

    // First click opens privacy dialog instead of starting recognition immediately.
    fireEvent.click(screen.getByRole("button", { name: "Start voice input" }));
    expect(instances).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Use voice input?" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    await waitFor(() => expect(instances).toHaveLength(1));
    expect(readVoiceSettings().micNoticeAccepted).toBe(true);

    act(() => {
      instances[0]?.onresult?.({
        resultIndex: 0,
        results: [
          {
            isFinal: true,
            length: 1,
            0: { transcript: "kal 5 baje milk" },
          },
        ],
      });
    });

    // Transcript only fills/appends to the input; nothing is sent automatically.
    expect(textarea.value).toBe("Existing kal 5 baje milk");
    expect(chatPostCount).toBe(0);
  });

  it("lets user switch voice input language in VoiceSettingsPopover", async () => {
    const { instances } = installMockSpeechRecognition();
    updateVoiceSettings({ micNoticeAccepted: true });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/conversations") {
        return Response.json({ conversations: [] });
      }
      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ChatPanel timeZone="Asia/Kolkata" isVisible onTasksMutated={() => {}} />
      </SWRConfig>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Voice settings" }));
    const langSelect = await screen.findByLabelText("Voice input language");
    fireEvent.change(langSelect, { target: { value: "hi-IN" } });
    expect(readVoiceSettings().recognitionLang).toBe("hi-IN");

    fireEvent.click(screen.getByRole("button", { name: "Start voice input" }));
    await waitFor(() => expect(instances).toHaveLength(1));
    expect(instances[0]?.lang).toBe("hi-IN");
  });
});
