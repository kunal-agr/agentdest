// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "./render";
import { type UIMessageChunk } from "ai";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ChatPanel,
  evictIdleSlots,
  MAX_CACHED_CHAT_SLOTS,
  type ChatSlotState,
} from "@/components/chat/ChatPanel";
import { WORKSPACE_MODE_STORAGE_KEY } from "@/components/ui/ModeToggle";
import { WorkspaceShell } from "@/components/WorkspaceShell";

const CONV_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CONV_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CONV_NEW = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function makeConversationSummary(id: string, title: string) {
  return {
    id,
    title,
    createdAt: "2026-12-24T10:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
  };
}

function makeGatedSseResponse(conversationId: string) {
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;
      const startChunk: UIMessageChunk = { type: "start" };
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(startChunk)}\n\n`));
    },
  });

  const pushChunks = (chunks: UIMessageChunk[]) => {
    if (!controllerRef) return;
    for (const chunk of chunks) {
      controllerRef.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
    }
  };

  const finish = (text: string) => {
    pushChunks([
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: text },
      { type: "text-end", id: "t1" },
      { type: "finish", finishReason: "stop" },
    ]);
    controllerRef?.enqueue(encoder.encode("data: [DONE]\n\n"));
    controllerRef?.close();
  };

  return {
    response: new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "x-conversation-id": conversationId,
      },
    }),
    finish,
  };
}

function makeSlot(overrides: Partial<ChatSlotState> & { key: number }): ChatSlotState {
  return {
    conversationId: `conv-${overrides.key}`,
    initialMessages: [],
    lastUsedAt: overrides.key,
    inFlight: false,
    hasCooldown: false,
    ...overrides,
  };
}

describe("QA-17 evictIdleSlots (LRU eviction rules)", () => {
  it("keeps finished slots up to MAX_CACHED_CHAT_SLOTS and never evicts active, in-flight, or cooldown slots", () => {
    const fiveIdle = [1, 2, 3, 4, 5].map((k) => makeSlot({ key: k, lastUsedAt: k }));
    expect(evictIdleSlots(fiveIdle, 5, MAX_CACHED_CHAT_SLOTS)).toHaveLength(5);

    const withInFlightOldest = [
      makeSlot({ key: 1, lastUsedAt: 1, inFlight: true }),
      makeSlot({ key: 2, lastUsedAt: 2, hasCooldown: true }),
      makeSlot({ key: 3, lastUsedAt: 3 }),
      makeSlot({ key: 4, lastUsedAt: 4 }),
      makeSlot({ key: 5, lastUsedAt: 5 }),
      makeSlot({ key: 6, lastUsedAt: 6 }),
    ];

    const kept = evictIdleSlots(withInFlightOldest, 6, 5);
    expect(kept.map((s) => s.key)).toEqual([1, 2, 4, 5, 6]);
  });

  it("retains more than maxSlots when all extra slots are actively in-flight or cooling down", () => {
    const allProtected = [1, 2, 3, 4, 5, 6].map((k) =>
      makeSlot({ key: k, lastUsedAt: k, inFlight: k !== 6 }),
    );
    expect(evictIdleSlots(allProtected, 6, 5)).toHaveLength(6);
  });
});

describe("QA-17 ChatPanel background streaming slots", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("keeps a streaming conversation alive when switching away, marks it Responding, keeps hidden slot inert, and shows full reply with NO DB refetch on return", async () => {
    let convAGets = 0;
    let convASignalAborted = false;
    const gated = makeGatedSseResponse(CONV_A);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/conversations") {
        return new Response(
          JSON.stringify({
            conversations: [
              makeConversationSummary(CONV_A, "Conv A"),
              makeConversationSummary(CONV_B, "Conv B"),
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === `/api/conversations/${CONV_A}`) {
        convAGets += 1;
        return new Response(
          JSON.stringify({
            conversation: { ...makeConversationSummary(CONV_A, "Conv A"), messages: [] },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === `/api/conversations/${CONV_B}`) {
        return new Response(
          JSON.stringify({
            conversation: {
              ...makeConversationSummary(CONV_B, "Conv B"),
              messages: [
                {
                  id: "m-b-1",
                  conversationId: CONV_B,
                  role: "user",
                  parts: [{ type: "text", text: "Hello from B" }],
                  createdAt: "2026-12-24T10:00:00.000Z",
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === "/api/chat") {
        init?.signal?.addEventListener("abort", () => {
          convASignalAborted = true;
        });
        return gated.response;
      }
      return new Response("[]", { status: 200 });
    });

    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />
      </SWRConfig>,
    );

    // Open Conv A and start streaming
    await waitFor(() => expect(screen.getByRole("button", { name: /^Conv A/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Conv A/ }));
    await waitFor(() => expect(convAGets).toBe(1));

    const inputA = screen.getByRole("textbox", { name: "Message AgentDest" });
    fireEvent.change(inputA, { target: { value: "Slow prompt in A" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Responding")).toBeInTheDocument();
    });

    // Switch to Conv B while Conv A is streaming
    fireEvent.click(screen.getByRole("button", { name: /^Conv B/ }));
    await waitFor(() => {
      expect(screen.getByText("Hello from B")).toBeInTheDocument();
    });

    // Stream must NOT be aborted, and hidden slot must be inert + aria-hidden + silent aria-live
    expect(convASignalAborted).toBe(false);
    const hiddenSlot = document.querySelector('[data-slot-active="false"]');
    expect(hiddenSlot).not.toBeNull();
    expect(hiddenSlot).toHaveAttribute("aria-hidden", "true");
    expect(hiddenSlot).toHaveAttribute("hidden");
    expect(hiddenSlot?.querySelector('[aria-live="polite"]')?.textContent).toBe("");

    // Finish Conv A's stream while user is reading Conv B
    await act(async () => {
      gated.finish("Full background reply from A.");
    });

    await waitFor(() => {
      expect(screen.queryByLabelText("Responding")).not.toBeInTheDocument();
    });

    // Switch back to Conv A — MUST show in-memory reply with NO extra GET /api/conversations/CONV_A
    fireEvent.click(screen.getByRole("button", { name: /^Conv A/ }));
    await waitFor(() => {
      expect(screen.getByText("Full background reply from A.")).toBeInTheDocument();
    });
    expect(convAGets).toBe(1);
    expect(convASignalAborted).toBe(false);
  });

  it("binds x-conversation-id for a brand-new chat switched away before first token and keeps Classic/Agent toggle alive", async () => {
    window.localStorage.setItem(WORKSPACE_MODE_STORAGE_KEY, "agent");
    let listCalls = 0;
    const gated = makeGatedSseResponse(CONV_NEW);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/conversations") {
        listCalls += 1;
        return new Response(
          JSON.stringify({
            conversations:
              listCalls >= 2
                ? [makeConversationSummary(CONV_NEW, "Brand new chat")]
                : [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === "/api/tasks" || url.startsWith("/api/tasks?")) {
        return new Response(JSON.stringify({ tasks: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "/api/chat") {
        return gated.response;
      }
      return new Response("[]", { status: 200 });
    });

    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <WorkspaceShell timeZone="Asia/Kolkata" />
      </SWRConfig>,
    );

    const textarea = screen.getByLabelText("Message AgentDest");
    fireEvent.change(textarea, { target: { value: "New chat streaming prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    // Immediately click New chat while the first chat is still streaming
    await waitFor(() => expect(screen.getByText("New chat streaming prompt")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));

    // Toggle Agent -> Classic -> Agent while the background slot is still active
    fireEvent.click(screen.getByRole("button", { name: "Classic" }));
    fireEvent.click(screen.getByRole("button", { name: "Agent" }));

    // Finish background new-chat stream
    await act(async () => {
      gated.finish("Finished brand-new reply.");
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Brand new chat/ })).toBeInTheDocument();
    });

    // Return to Brand new chat and verify full in-memory reply is shown
    fireEvent.click(screen.getByRole("button", { name: /^Brand new chat/ }));
    await waitFor(() => {
      expect(screen.getByText("Finished brand-new reply.")).toBeInTheDocument();
    });
  });
});
