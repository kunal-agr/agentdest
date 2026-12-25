// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SWRConfig } from "swr";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { useSpeechSynthesis } from "@/components/chat/useSpeechSynthesis";
import { resetVoiceSettingsMemoryCache, updateVoiceSettings } from "@/lib/voice-settings";
import { render } from "./render";

interface MockUtterance {
  text: string;
  lang: string;
  rate: number;
  pitch: number;
  voice: SpeechSynthesisVoice | null;
  onend: ((event: SpeechSynthesisEvent) => void) | null;
  onerror: ((event: SpeechSynthesisErrorEvent) => void) | null;
}

function createMockSpeechSynthesis(initialVoices: SpeechSynthesisVoice[] = []) {
  let voices = initialVoices;
  const listeners = new Set<EventListener>();
  const spoken: MockUtterance[] = [];
  const cancel = vi.fn();
  const speak = vi.fn((utterance: MockUtterance) => {
    spoken.push(utterance);
  });

  const synth = {
    getVoices: vi.fn(() => voices),
    speak,
    cancel,
    addEventListener: vi.fn((type: string, listener: EventListener) => {
      if (type === "voiceschanged") listeners.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: EventListener) => {
      if (type === "voiceschanged") listeners.delete(listener);
    }),
  } as unknown as SpeechSynthesis;

  class FakeUtterance {
    text: string;
    lang = "";
    rate = 1;
    pitch = 1;
    voice: SpeechSynthesisVoice | null = null;
    onend: ((event: SpeechSynthesisEvent) => void) | null = null;
    onerror: ((event: SpeechSynthesisErrorEvent) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }

  return {
    synth,
    FakeUtterance,
    spoken,
    speak,
    cancel,
    setVoices(next: SpeechSynthesisVoice[]) {
      voices = next;
      for (const listener of listeners) {
        listener(new Event("voiceschanged"));
      }
    },
  };
}

function makeVoice(
  voiceURI: string,
  name: string,
  lang: string,
  localService: boolean,
): SpeechSynthesisVoice {
  return {
    voiceURI,
    name,
    lang,
    localService,
    default: false,
  } as SpeechSynthesisVoice;
}

function makeSseResponse(chunks: string[], conversationId?: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  const headers = new Headers({ "content-type": "text/event-stream" });
  if (conversationId) headers.set("x-conversation-id", conversationId);
  return new Response(stream, { status: 200, headers });
}

function makeGatedSseResponse(conversationId: string) {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const headers = new Headers({
    "content-type": "text/event-stream",
    "x-conversation-id": conversationId,
  });
  return {
    response: new Response(stream, { status: 200, headers }),
    send(text: string) {
      controller.enqueue(encoder.encode(text));
    },
    close() {
      controller.close();
    },
  };
}

function sseTextEvents(id: string, text: string): string[] {
  return [
    `data: ${JSON.stringify({ type: "start", messageId: id })}\n\n`,
    `data: ${JSON.stringify({ type: "text-start", id: "t1" })}\n\n`,
    `data: ${JSON.stringify({ type: "text-delta", id: "t1", delta: text })}\n\n`,
    `data: ${JSON.stringify({ type: "text-end", id: "t1" })}\n\n`,
    `data: ${JSON.stringify({ type: "finish" })}\n\n`,
  ];
}

function Harness({ onReady }: { onReady: (api: ReturnType<typeof useSpeechSynthesis>) => void }) {
  const api = useSpeechSynthesis();
  onReady(api);
  return (
    <div>
      <span data-testid="supported">{String(api.supported)}</span>
      <span data-testid="speaking">{api.speakingMessageId ?? "none"}</span>
      <span data-testid="voice-count">{api.voices.length}</span>
    </div>
  );
}

describe("useSpeechSynthesis (FR-VOICE-003)", () => {
  const originalSynth = window.speechSynthesis;
  const originalUtterance = window.SpeechSynthesisUtterance;

  beforeEach(() => {
    window.localStorage.clear();
    resetVoiceSettingsMemoryCache();
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, "speechSynthesis", {
      value: originalSynth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: originalUtterance,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it("loads voices on voiceschanged, filters to en-IN/hi-IN only, pauses between sentences, sets rate 0.95 & pitch 1.0", () => {
    vi.useFakeTimers();
    const mock = createMockSpeechSynthesis([]);
    Object.defineProperty(window, "speechSynthesis", {
      value: mock.synth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: mock.FakeUtterance,
      configurable: true,
      writable: true,
    });

    let api!: ReturnType<typeof useSpeechSynthesis>;
    render(<Harness onReady={(a) => (api = a)} />);

    expect(screen.getByTestId("supported")).toHaveTextContent("true");

    act(() => {
      mock.setVoices([
        makeVoice("us-online", "Google US", "en-US", false),
        makeVoice("in-online", "Google en-IN", "en-IN", false),
        makeVoice("in-local", "Rishi", "en-IN", true),
        makeVoice("hi-local", "Lekha", "hi-IN", true),
      ]);
    });

    // Only en-IN and hi-IN voices are kept (en-US excluded).
    expect(screen.getByTestId("voice-count")).toHaveTextContent("3");

    act(() => {
      api.speak("msg-1", "**Bold** First sentence. Second sentence.");
    });

    expect(mock.spoken).toHaveLength(1);
    expect(mock.spoken[0]?.voice?.voiceURI).toBe("in-local");
    expect(mock.spoken[0]?.rate).toBe(0.95);
    expect(mock.spoken[0]?.pitch).toBe(1.0);
    expect(mock.spoken[0]?.text).not.toContain("**");
    expect(screen.getByTestId("speaking")).toHaveTextContent("msg-1");

    // Finishing sentence 1 waits for the short natural pause before speaking sentence 2.
    act(() => {
      mock.spoken[0]?.onend?.({} as SpeechSynthesisEvent);
    });
    expect(mock.spoken).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(mock.spoken).toHaveLength(2);
    expect(mock.spoken[1]?.text).toBe("Second sentence.");

    act(() => {
      mock.spoken[1]?.onend?.({} as SpeechSynthesisEvent);
    });
    expect(screen.getByTestId("speaking")).toHaveTextContent("none");
    vi.useRealTimers();
  });

  it("refuses to silently fall back to US/UK voices when no en-IN or hi-IN voice is available", () => {
    const mock = createMockSpeechSynthesis([
      makeVoice("us-online", "Google US", "en-US", false),
      makeVoice("gb-local", "Daniel", "en-GB", true),
    ]);
    Object.defineProperty(window, "speechSynthesis", {
      value: mock.synth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: mock.FakeUtterance,
      configurable: true,
      writable: true,
    });

    let api!: ReturnType<typeof useSpeechSynthesis>;
    render(<Harness onReady={(a) => (api = a)} />);

    expect(screen.getByTestId("voice-count")).toHaveTextContent("0");
    act(() => {
      api.speak("msg-1", "Hello there.");
    });
    expect(mock.spoken).toHaveLength(0);
    expect(screen.getByTestId("speaking")).toHaveTextContent("none");
  });

  it("stops active speech when changing voiceURI and plays voice preview without overlap", () => {
    const mock = createMockSpeechSynthesis([
      makeVoice("in-local", "Rishi", "en-IN", true),
      makeVoice("hi-local", "Lekha", "hi-IN", true),
    ]);
    Object.defineProperty(window, "speechSynthesis", {
      value: mock.synth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: mock.FakeUtterance,
      configurable: true,
      writable: true,
    });

    let api!: ReturnType<typeof useSpeechSynthesis>;
    render(<Harness onReady={(a) => (api = a)} />);

    act(() => {
      api.speak("msg-1", "Playing reply.");
    });
    expect(screen.getByTestId("speaking")).toHaveTextContent("msg-1");

    act(() => {
      api.updateSettings({ voiceURI: "hi-local" });
    });
    expect(screen.getByTestId("speaking")).toHaveTextContent("none");

    act(() => {
      api.previewVoice("hi-local");
    });
    expect(mock.spoken[mock.spoken.length - 1]?.voice?.voiceURI).toBe("hi-local");
    expect(mock.spoken[mock.spoken.length - 1]?.text).toContain("नमस्ते");
  });

  it("ignores stale onend/onerror callbacks from cancelled utterances", () => {
    const mock = createMockSpeechSynthesis([
      makeVoice("in-local", "Rishi", "en-IN", true),
    ]);
    Object.defineProperty(window, "speechSynthesis", {
      value: mock.synth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: mock.FakeUtterance,
      configurable: true,
      writable: true,
    });

    let api!: ReturnType<typeof useSpeechSynthesis>;
    render(<Harness onReady={(a) => (api = a)} />);

    act(() => {
      api.speak(
        "old-msg",
        "Sentence one is quite long so it splits. Sentence two is also quite long to keep a queue. Sentence three is here too. Sentence four is here as well.",
      );
    });
    const staleUtterance = mock.spoken[0]!;

    act(() => {
      api.speak("new-msg", "Short replacement reply.");
    });
    expect(screen.getByTestId("speaking")).toHaveTextContent("new-msg");

    // Firing stale callbacks must not change speaking state or queue new chunks.
    const countBefore = mock.spoken.length;
    act(() => {
      staleUtterance.onend?.({} as SpeechSynthesisEvent);
      staleUtterance.onerror?.({ error: "synthesis-failed" } as SpeechSynthesisErrorEvent);
    });

    expect(mock.spoken.length).toBe(countBefore);
    expect(screen.getByTestId("speaking")).toHaveTextContent("new-msg");
  });

  it("stops speaking when page becomes hidden", () => {
    const mock = createMockSpeechSynthesis([
      makeVoice("in-local", "Rishi", "en-IN", true),
    ]);
    Object.defineProperty(window, "speechSynthesis", {
      value: mock.synth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: mock.FakeUtterance,
      configurable: true,
      writable: true,
    });

    let api!: ReturnType<typeof useSpeechSynthesis>;
    render(<Harness onReady={(a) => (api = a)} />);

    act(() => {
      api.speak("msg-1", "Hello there.");
    });
    expect(screen.getByTestId("speaking")).toHaveTextContent("msg-1");

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(screen.getByTestId("speaking")).toHaveTextContent("none");
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
  });
});

describe("ChatPanel TTS integration (FR-VOICE-003, FR-VOICE-004, QA-17)", () => {
  const originalSynth = window.speechSynthesis;
  const originalUtterance = window.SpeechSynthesisUtterance;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
    resetVoiceSettingsMemoryCache();
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, "speechSynthesis", {
      value: originalSynth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: originalUtterance,
      configurable: true,
      writable: true,
    });
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("disables speaker button cleanly when speechSynthesis is unavailable", async () => {
    Object.defineProperty(window, "speechSynthesis", {
      value: undefined,
      configurable: true,
      writable: true,
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/conversations") return Response.json({ conversations: [] });
      if (url.startsWith("/api/messages/")) return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
      return makeSseResponse(sseTextEvents("a1", "Task added."), "conv-1");
    }) as typeof fetch;

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ChatPanel timeZone="Asia/Kolkata" isVisible onTasksMutated={() => {}} />
      </SWRConfig>,
    );

    const textarea = screen.getByLabelText("Message AgentDest");
    fireEvent.change(textarea, { target: { value: "add milk" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    const speaker = await screen.findByRole("button", {
      name: "Read aloud isn't supported in this browser.",
    });
    expect(speaker).toBeDisabled();
  });

  it("stops speech on conversation switch and never auto-reads hidden background slot replies", async () => {
    const mock = createMockSpeechSynthesis([
      makeVoice("in-local", "Rishi", "en-IN", true),
    ]);
    Object.defineProperty(window, "speechSynthesis", {
      value: mock.synth,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: mock.FakeUtterance,
      configurable: true,
      writable: true,
    });

    updateVoiceSettings({ autoRead: true });

    const conv1Stream = makeGatedSseResponse("conv-1");
    const conv2Reply = makeSseResponse(sseTextEvents("a2", "Visible reply."), "conv-2");

    let chatCall = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/conversations") {
        return Response.json({ conversations: [] });
      }
      if (url.startsWith("/api/messages/")) {
        return Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 });
      }
      if (url === "/api/chat" && init?.method === "POST") {
        chatCall += 1;
        return chatCall === 1 ? conv1Stream.response : conv2Reply;
      }
      return Response.json({ conversations: [] });
    }) as typeof fetch;

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ChatPanel timeZone="Asia/Kolkata" isVisible onTasksMutated={() => {}} />
      </SWRConfig>,
    );

    // Start streaming in conv-1 and wait until React marks it in-flight.
    fireEvent.change(screen.getByLabelText("Message AgentDest"), {
      target: { value: "first" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(chatCall).toBe(1));
    await screen.findByRole("button", { name: "Stop generating" });

    // Switch to a new chat BEFORE conv-1 finishes.
    fireEvent.click(screen.getAllByRole("button", { name: "New chat" })[0]!);
    await screen.findByRole("button", { name: "Send message" });

    // Now finish conv-1 in the background.
    act(() => {
      for (const ev of sseTextEvents("a1", "Hidden background reply.")) {
        conv1Stream.send(ev);
      }
      conv1Stream.close();
    });

    await waitFor(() => {
      expect(mock.spoken).toHaveLength(0);
    });

    // Send in the visible active slot; auto-read speaks the visible reply.
    const activeSlot = document.querySelector('[data-slot-active="true"]') as HTMLElement;
    expect(activeSlot).toBeTruthy();
    fireEvent.change(within(activeSlot).getByLabelText("Message AgentDest"), {
      target: { value: "second" },
    });
    fireEvent.click(within(activeSlot).getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(chatCall).toBe(2);
      expect(screen.getByText("Visible reply.")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(mock.spoken.map((u) => u.text)).toContain("Visible reply.");
    });
    expect(mock.spoken.some((u) => u.text.includes("Hidden background"))).toBe(false);
  });
});
