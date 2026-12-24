// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "./render";
import { type UIMessageChunk } from "ai";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FRIENDLY_OVERLOADED_ERROR,
  FRIENDLY_RATE_LIMIT_ERROR,
  FRIENDLY_TIMEOUT_ERROR,
  serializeStreamError,
} from "@/agent/errors";
import {
  ChatPanel,
  MUTATING_TOOL_ERROR_HINT,
  RATE_LIMIT_RETRY_COOLDOWN_SECONDS,
} from "@/components/chat/ChatPanel";

function makeSseResponse(chunks: UIMessageChunk[]): Response {
  const sseText =
    chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(sseText));
        controller.close();
      },
    }),
    {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "x-conversation-id": "11111111-1111-4111-8111-111111111111",
      },
    },
  );
}

function renderPanel() {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />
    </SWRConfig>,
  );
}

describe("Batch D (QA-16) ChatPanel provider error UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows plain-English 429 message and disables Retry for 15s with countdown", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let chatCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/conversations")) {
        return new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      chatCalls += 1;
      return makeSseResponse([
        {
          type: "error",
          errorText: serializeStreamError({
            code: "PROVIDER_RATE_LIMITED",
            message: FRIENDLY_RATE_LIMIT_ERROR,
            retryable: true,
            toolsExecuted: false,
          }),
        },
      ]);
    });

    renderPanel();

    const textarea = screen.getByLabelText("Message AgentDest");
    fireEvent.change(textarea, { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(FRIENDLY_RATE_LIMIT_ERROR);
    });
    expect(chatCalls).toBe(1);

    const retryBtn = screen.getByRole("button", {
      name: new RegExp(`Retry \\(${RATE_LIMIT_RETRY_COOLDOWN_SECONDS}s\\)`),
    });
    expect(retryBtn).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(screen.getByRole("button", { name: "Retry (10s)" })).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    const enabledRetry = screen.getByRole("button", { name: "Retry" });
    expect(enabledRetry).toBeEnabled();
  });

  it("shows Retry when only read-only tools ran (toolsExecuted: false) and guards double-click", async () => {
    let chatCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/conversations")) {
        return new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      chatCalls += 1;
      if (chatCalls === 1) {
        return makeSseResponse([
          {
            type: "error",
            errorText: serializeStreamError({
              code: "PROVIDER_OVERLOADED",
              message: FRIENDLY_OVERLOADED_ERROR,
              retryable: true,
              toolsExecuted: false,
            }),
          },
        ]);
      }
      return makeSseResponse([
        { type: "start" },
        { type: "text-start", id: "t1" },
        { type: "text-delta", id: "t1", delta: "Recovered response." },
        { type: "text-end", id: "t1" },
        { type: "finish", finishReason: "stop" },
      ]);
    });

    renderPanel();

    const textarea = screen.getByLabelText("Message AgentDest");
    fireEvent.change(textarea, { target: { value: "list my tasks" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(FRIENDLY_OVERLOADED_ERROR);
    });
    expect(screen.getByRole("alert")).not.toHaveTextContent(MUTATING_TOOL_ERROR_HINT);

    // Double-click Retry rapidly — submit guard must allow only 1 retry POST.
    const retryBtn = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retryBtn);
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText("Recovered response.")).toBeInTheDocument();
    });
    expect(chatCalls).toBe(2);
  });

  it("hides Retry and shows honest Classic-mode hint when a mutating tool already ran", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/conversations")) {
        return new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return makeSseResponse([
        {
          type: "error",
          errorText: serializeStreamError({
            code: "PROVIDER_TIMEOUT",
            message: FRIENDLY_TIMEOUT_ERROR,
            retryable: false,
            toolsExecuted: true,
          }),
        },
      ]);
    });

    renderPanel();

    const textarea = screen.getByLabelText("Message AgentDest");
    fireEvent.change(textarea, { target: { value: "add task buy milk" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(FRIENDLY_TIMEOUT_ERROR);
      expect(alert).toHaveTextContent(MUTATING_TOOL_ERROR_HINT);
    });
    expect(screen.queryByRole("button", { name: /Retry/ })).not.toBeInTheDocument();
  });
});
