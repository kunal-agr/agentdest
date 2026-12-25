// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "./render";
import userEvent from "@testing-library/user-event";
import {
  parseJsonEventStream,
  readUIMessageStream,
  simulateReadableStream,
  uiMessageChunkSchema,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { SWRConfig } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPanel, DAILY_LIMIT_MESSAGE } from "@/components/chat/ChatPanel";
import { ConversationSidebar } from "@/components/chat/ConversationSidebar";
import type { ConversationDto, ConversationWithMessagesDto } from "@/lib/conversations-api";
import { formatRelativeDate } from "@/lib/dates";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function buildRealUIMessage(chunks: UIMessageChunk[]): Promise<UIMessage> {
  const sseText =
    chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";
  const byteStream = simulateReadableStream({
    chunks: [new TextEncoder().encode(sseText)],
  });

  const chunkStream = parseJsonEventStream({
    stream: byteStream,
    schema: uiMessageChunkSchema,
  }).pipeThrough(
    new TransformStream({
      transform(result, controller) {
        if (result.success) {
          controller.enqueue(result.value);
        }
      },
    }),
  );

  let latest: UIMessage | undefined;
  for await (const msg of readUIMessageStream({ stream: chunkStream })) {
    latest = msg;
  }
  if (!latest) {
    throw new Error("Expected at least one UIMessage from stream.");
  }
  return latest;
}

function makeSseResponse(chunks: UIMessageChunk[], headers?: Record<string, string>): Response {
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
        ...headers,
      },
    },
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderChatPanel(props?: Partial<{ timeZone: string; isVisible: boolean; onTasksMutated: () => void }>) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ChatPanel
        timeZone={props?.timeZone ?? "UTC"}
        isVisible={props?.isVisible ?? true}
        onTasksMutated={props?.onTasksMutated ?? vi.fn()}
      />
    </SWRConfig>,
  );
}

const CONV_A: ConversationDto = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Morning errands",
  createdAt: "2026-12-23T08:00:00.000Z",
  updatedAt: "2026-12-23T08:50:00.000Z",
};

const CONV_B: ConversationDto = {
  id: "22222222-2222-4222-8222-222222222222",
  title: "Quarterly report planning",
  createdAt: "2026-12-22T08:00:00.000Z",
  updatedAt: "2026-12-22T10:00:00.000Z",
};

describe("formatRelativeDate (APP_TIMEZONE aware)", () => {
  it("formats recent, today, yesterday, same-year, and prior-year labels in APP_TIMEZONE", () => {
    const now = new Date("2026-03-10T10:00:00.000Z"); // 15:30 IST

    expect(formatRelativeDate("2026-03-10T09:59:30.000Z", "Asia/Kolkata", now)).toBe("Just now");
    expect(formatRelativeDate("2026-03-10T09:55:00.000Z", "Asia/Kolkata", now)).toBe("5m ago");
    expect(formatRelativeDate("2026-03-10T07:00:00.000Z", "Asia/Kolkata", now)).toBe("3h ago");
    // 2026-03-09T19:00:00Z is 2026-03-10T00:30 IST (today in IST, yesterday in UTC)
    expect(formatRelativeDate("2026-03-09T19:00:00.000Z", "Asia/Kolkata", now)).toBe("15h ago");
    expect(formatRelativeDate("2026-03-09T19:00:00.000Z", "UTC", now)).toBe("Yesterday");
    expect(formatRelativeDate("2026-03-04T12:00:00.000Z", "UTC", now)).toBe("Mar 4");
    expect(formatRelativeDate("2025-12-25T12:00:00.000Z", "UTC", now)).toBe("Dec 25, 2025");
  });
});

describe("ConversationSidebar + ChatPanel (FR-CHAT-005, FR-CONV-001/002/007)", () => {
  it("loads empty state, list error with Retry, and conversation load error with Retry", async () => {
    const user = userEvent.setup();
    let listCalls = 0;
    let getACalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/conversations") {
          listCalls += 1;
          if (listCalls === 1) {
            return jsonResponse({ error: { code: "INTERNAL", message: "DB down" } }, 500);
          }
          if (listCalls === 2) {
            return jsonResponse({ conversations: [] });
          }
          return jsonResponse({ conversations: [CONV_A] });
        }
        if (url === `/api/conversations/${CONV_A.id}`) {
          getACalls += 1;
          if (getACalls === 1) {
            return jsonResponse({ error: { code: "INTERNAL", message: "Load failed" } }, 500);
          }
          const conv: ConversationWithMessagesDto = {
            ...CONV_A,
            messages: [
              {
                id: "m-1",
                conversationId: CONV_A.id,
                role: "user",
                parts: [{ type: "text", text: "Hello from A" }],
                createdAt: CONV_A.createdAt,
              },
            ],
          };
          return jsonResponse({ conversation: conv });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    const { unmount } = renderChatPanel();

    // Error state for list -> Retry -> empty state
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Conversations couldn't load/i);
    await user.click(within(alert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No conversations yet")).toBeInTheDocument();
    unmount();

    // Re-render with list returning CONV_A, test conversation load error -> Retry
    renderChatPanel();
    const convBtn = await screen.findByRole("button", { name: /^Morning errands/i });
    await user.click(convBtn);

    const loadAlert = await screen.findByRole("alert");
    expect(loadAlert).toHaveTextContent("Load failed");
    await user.click(within(loadAlert).getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Hello from A")).toBeInTheDocument();
  });

  it("renders persisted tool parts into ToolCallCard on switch and keeps conversations isolated", async () => {
    const user = userEvent.setup();
    const onTasksMutated = vi.fn();

    const assistantWithTool = await buildRealUIMessage([
      { type: "start", messageId: "asst-tool-1" },
      { type: "start-step" },
      { type: "tool-input-start", toolCallId: "tc-persisted-1", toolName: "createTask" },
      {
        type: "tool-input-available",
        toolCallId: "tc-persisted-1",
        toolName: "createTask",
        input: { title: "Buy milk" },
      },
      {
        type: "tool-output-available",
        toolCallId: "tc-persisted-1",
        output: { ok: true, data: { id: "t-1", title: "Buy milk" } },
      },
      { type: "text-start", id: "txt-1" },
      { type: "text-delta", id: "txt-1", delta: "Added Buy milk to your tasks." },
      { type: "text-end", id: "txt-1" },
      { type: "finish-step" },
      { type: "finish", finishReason: "stop" },
    ]);

    const sentChatBodies: Array<{ conversationId?: string; message?: unknown }> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/conversations") {
          return jsonResponse({ conversations: [CONV_A, CONV_B] });
        }
        if (url === `/api/conversations/${CONV_A.id}`) {
          return jsonResponse({
            conversation: {
              ...CONV_A,
              messages: [
                {
                  id: "u-a1",
                  conversationId: CONV_A.id,
                  role: "user",
                  parts: [{ type: "text", text: "add buy milk" }],
                  createdAt: CONV_A.createdAt,
                },
                {
                  id: assistantWithTool.id,
                  conversationId: CONV_A.id,
                  role: "assistant",
                  parts: assistantWithTool.parts,
                  createdAt: CONV_A.updatedAt,
                },
              ],
            },
          });
        }
        if (url === `/api/conversations/${CONV_B.id}`) {
          return jsonResponse({
            conversation: {
              ...CONV_B,
              messages: [
                {
                  id: "u-b1",
                  conversationId: CONV_B.id,
                  role: "user",
                  parts: [{ type: "text", text: "Review Q4 numbers" }],
                  createdAt: CONV_B.createdAt,
                },
              ],
            },
          });
        }
        if (url === "/api/chat") {
          sentChatBodies.push(JSON.parse(String(init?.body)));
          return makeSseResponse([
            { type: "start", messageId: "asst-follow" },
            { type: "text-start", id: "t-f" },
            { type: "text-delta", id: "t-f", delta: "Sure, noted!" },
            { type: "text-end", id: "t-f" },
            { type: "finish", finishReason: "stop" },
          ]);
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    renderChatPanel({ onTasksMutated });

    await user.click(await screen.findByRole("button", { name: /^Morning errands/i }));
    expect(await screen.findByText("add buy milk")).toBeInTheDocument();
    expect(screen.getByText("Added Buy milk to your tasks.")).toBeInTheDocument();
    expect(screen.getByText("Create task")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    // Loading already-persisted tool calls should not trigger redundant task list revalidation.
    expect(onTasksMutated).not.toHaveBeenCalled();

    // Switch to B: A's messages must be hidden (inert background slot) and never visible in B.
    await user.click(screen.getByRole("button", { name: /^Quarterly report planning/i }));
    expect(await screen.findByText("Review Q4 numbers")).toBeInTheDocument();
    expect(screen.getByText("add buy milk")).not.toBeVisible();
    expect(screen.getByText("Added Buy milk to your tasks.")).not.toBeVisible();

    // Follow-up in B sends B's conversationId (role query selects only the visible, non-inert composer).
    const input = screen.getByRole("textbox", { name: "Message AgentDest" });
    await user.type(input, "Move it to Friday{Enter}");
    expect(await screen.findByText("Sure, noted!")).toBeInTheDocument();
    expect(sentChatBodies).toHaveLength(1);
    expect(sentChatBodies[0].conversationId).toBe(CONV_B.id);
  });

  it("does not call POST on New chat, captures x-conversation-id on first message, and revalidates list", async () => {
    const user = userEvent.setup();
    let listFetches = 0;
    let postConversationsCalls = 0;
    const NEW_ID = "33333333-3333-4333-8333-333333333333";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/conversations" && (!init?.method || init.method === "GET")) {
          listFetches += 1;
          if (listFetches >= 2) {
            return jsonResponse({
              conversations: [
                {
                  id: NEW_ID,
                  title: "Add gym tomorrow",
                  createdAt: "2026-12-23T09:00:00.000Z",
                  updatedAt: "2026-12-23T09:00:00.000Z",
                },
              ],
            });
          }
          return jsonResponse({ conversations: [] });
        }
        if (url === "/api/conversations" && init?.method === "POST") {
          postConversationsCalls += 1;
          return jsonResponse({}, 201);
        }
        if (url === "/api/chat") {
          return makeSseResponse(
            [
              { type: "start", messageId: "a-new-1" },
              { type: "text-start", id: "t-1" },
              { type: "text-delta", id: "t-1", delta: "Created gym task." },
              { type: "text-end", id: "t-1" },
              { type: "finish", finishReason: "stop" },
            ],
            { "x-conversation-id": NEW_ID },
          );
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    renderChatPanel();

    await screen.findByText("No conversations yet");
    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(postConversationsCalls).toBe(0);

    await user.type(screen.getByLabelText("Message AgentDest"), "Add gym tomorrow{Enter}");
    expect(await screen.findByText("Created gym task.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Add gym tomorrow/i })).toBeInTheDocument();
    expect(postConversationsCalls).toBe(0);
  });

  it("prevents a late stream chunk from a previous conversation from writing into the newly selected conversation", async () => {
    const user = userEvent.setup();
    const streamARef: { current: ReadableStreamDefaultController<Uint8Array> | null } = {
      current: null,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/conversations") {
          return jsonResponse({ conversations: [CONV_A, CONV_B] });
        }
        if (url === `/api/conversations/${CONV_A.id}`) {
          return jsonResponse({ conversation: { ...CONV_A, messages: [] } });
        }
        if (url === `/api/conversations/${CONV_B.id}`) {
          return jsonResponse({
            conversation: {
              ...CONV_B,
              messages: [
                {
                  id: "m-b",
                  conversationId: CONV_B.id,
                  role: "user",
                  parts: [{ type: "text", text: "Clean message in B" }],
                  createdAt: CONV_B.createdAt,
                },
              ],
            },
          });
        }
        if (url === "/api/chat") {
          return new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                streamARef.current = controller;
                const firstChunk: UIMessageChunk[] = [
                  { type: "start", messageId: "a-slow" },
                  { type: "text-start", id: "t-slow" },
                  { type: "text-delta", id: "t-slow", delta: "Starting A..." },
                ];
                controller.enqueue(
                  new TextEncoder().encode(
                    firstChunk.map((c) => `data: ${JSON.stringify(c)}\n\n`).join(""),
                  ),
                );
              },
            }),
            {
              status: 200,
              headers: {
                "content-type": "text/event-stream; charset=utf-8",
                "x-conversation-id": CONV_A.id,
              },
            },
          );
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    renderChatPanel();

    await user.click(await screen.findByRole("button", { name: /^Morning errands/i }));
    await user.type(await screen.findByLabelText("Message AgentDest"), "slow prompt{Enter}");
    expect(await screen.findByText("Starting A...")).toBeInTheDocument();

    // Switch to B while A's stream is still open.
    await user.click(screen.getByRole("button", { name: /^Quarterly report planning/i }));
    expect(await screen.findByText("Clean message in B")).toBeInTheDocument();

    // Push a late chunk into A's stream (ignore if already closed/aborted by unmount).
    const lateChunk: UIMessageChunk[] = [
      { type: "text-delta", id: "t-slow", delta: "LEAKED_FROM_A" },
      { type: "text-end", id: "t-slow" },
      { type: "finish", finishReason: "stop" },
    ];
    try {
      streamARef.current?.enqueue(
        new TextEncoder().encode(
          lateChunk.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n",
        ),
      );
      streamARef.current?.close();
    } catch {
      // Expected if stream was already aborted/cancelled on unmount.
    }

    // Wait a tick and verify B is completely untouched (A's late chunk stays in A's hidden inert slot).
    await waitFor(() => {
      expect(screen.getByText("Clean message in B")).toBeInTheDocument();
    });
    const activeSlot = document.querySelector('[data-slot-active="true"]');
    expect(activeSlot).not.toBeNull();
    expect(activeSlot?.textContent).toContain("Clean message in B");
    expect(activeSlot?.textContent).not.toContain("LEAKED_FROM_A");
    expect(activeSlot?.textContent).not.toContain("Starting A...");
  });

  it("keeps daily-cap state active after clicking New chat", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/conversations") {
          return jsonResponse({ conversations: [CONV_A] });
        }
        if (url === "/api/chat") {
          return jsonResponse(
            {
              error: {
                code: "RATE_LIMITED",
                message: "Daily limit reached.",
                details: {
                  reason: "DAILY_CAP",
                  retryAfterSeconds: 3600,
                  resetAt: "2026-12-24T00:00:00.000Z",
                },
              },
            },
            429,
          );
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    renderChatPanel();

    await screen.findByRole("button", { name: /^Morning errands/i });
    await user.type(screen.getByLabelText("Message AgentDest"), "hi{Enter}");

    expect(await screen.findByText(DAILY_LIMIT_MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText("Message AgentDest")).toBeDisabled();

    // Clicking New chat must NOT clear the per-user daily cap state.
    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(screen.getByText(DAILY_LIMIT_MESSAGE)).toBeInTheDocument();
    expect(screen.getByLabelText("Message AgentDest")).toBeDisabled();
  });

  it("supports overflow menu keyboard navigation, Escape focus return, inline rename validation, and delete confirmation", async () => {
    const user = userEvent.setup();
    let conversations = [CONV_A];
    const patchBodies: Array<{ title: string }> = [];
    const deletedIds: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/conversations") {
          return jsonResponse({ conversations });
        }
        if (url === `/api/conversations/${CONV_A.id}` && (!init?.method || init.method === "GET")) {
          return jsonResponse({
            conversation: {
              ...CONV_A,
              messages: [
                {
                  id: "m-open",
                  conversationId: CONV_A.id,
                  role: "user",
                  parts: [{ type: "text", text: "Open chat message" }],
                  createdAt: CONV_A.createdAt,
                },
              ],
            },
          });
        }
        if (url === `/api/conversations/${CONV_A.id}` && init?.method === "PATCH") {
          const body = JSON.parse(String(init.body)) as { title: string };
          patchBodies.push(body);
          conversations = [{ ...CONV_A, title: body.title }];
          return jsonResponse({ conversation: conversations[0] });
        }
        if (url === `/api/conversations/${CONV_A.id}` && init?.method === "DELETE") {
          deletedIds.push(CONV_A.id);
          conversations = [];
          return new Response(null, { status: 204 });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    renderChatPanel();

    // Open conversation A first so deleting it also verifies reset to empty new chat.
    await user.click(await screen.findByRole("button", { name: /^Morning errands/i }));
    expect(await screen.findByText("Open chat message")).toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "More options for Morning errands" });
    await user.click(trigger);

    const renameItem = screen.getByRole("menuitem", { name: "Rename" });
    const deleteItem = screen.getByRole("menuitem", { name: "Delete" });
    expect(renameItem).toHaveFocus();

    // Arrow key navigation + wrap-around.
    await user.keyboard("{ArrowDown}");
    expect(deleteItem).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(renameItem).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(deleteItem).toHaveFocus();

    // Escape closes menu and returns focus to trigger.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Re-open menu and choose Rename.
    await user.click(trigger);
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));

    const renameInput = screen.getByLabelText("Rename conversation");
    expect(renameInput).toHaveFocus();

    // Reject empty/whitespace title.
    await user.clear(renameInput);
    await user.type(renameInput, "   {Enter}");
    expect(await screen.findByText(/Title is required/i)).toBeInTheDocument();
    expect(patchBodies).toHaveLength(0);

    // Reject >200 chars title.
    fireEvent.change(renameInput, { target: { value: "a".repeat(201) } });
    await user.keyboard("{Enter}");
    expect(await screen.findByText(/at most 200 characters/i)).toBeInTheDocument();
    expect(patchBodies).toHaveLength(0);

    // Save valid title.
    fireEvent.change(renameInput, { target: { value: "Updated errands" } });
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(patchBodies).toEqual([{ title: "Updated errands" }]);
    });
    expect(await screen.findByRole("button", { name: /^Updated errands/i })).toBeInTheDocument();

    // Open Delete confirmation dialog: Cancel first, initial focus on Cancel.
    await user.click(screen.getByRole("button", { name: "More options for Updated errands" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));

    const dialog = await screen.findByRole("dialog");
    const buttons = within(dialog).getAllByRole("button");
    expect(buttons[0]).toHaveTextContent("Cancel");
    expect(buttons[1]).toHaveTextContent("Delete conversation");
    expect(buttons[0]).toHaveFocus();

    await user.click(buttons[1]);
    await waitFor(() => {
      expect(deletedIds).toEqual([CONV_A.id]);
    });
    // Deleting the open conversation resets to an empty new chat.
    expect(screen.queryByText("Open chat message")).not.toBeInTheDocument();
    expect(await screen.findByText("Tell AgentDest what you want to get done.")).toBeInTheDocument();
  });

  it("opens and closes the mobile conversation drawer with Escape and restores focus to trigger", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === "/api/conversations") {
          return jsonResponse({ conversations: [CONV_A] });
        }
        throw new Error(`Unexpected fetch: ${String(input)}`);
      }),
    );

    renderChatPanel();

    const trigger = await screen.findByRole("button", { name: "Open conversations" });
    await user.click(trigger);

    const drawer = screen.getByRole("dialog", { name: "Conversations" });
    const closeButton = within(drawer).getByRole("button", { name: "Close conversations" });
    expect(closeButton).toHaveFocus();

    // Escape closes drawer and restores focus to trigger.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Conversations" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Backdrop click also closes drawer and restores focus to trigger.
    await user.click(trigger);
    await user.click(screen.getByTestId("conversation-drawer-backdrop"));
    expect(screen.queryByRole("dialog", { name: "Conversations" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("sends POST /api/chat with { message } on first message of a new chat under StrictMode", async () => {
    const user = userEvent.setup();
    const sentRequests: Array<{ url: string; method?: string; body?: unknown }> = [];
    const NEW_ID = "44444444-4444-4444-8444-444444444444";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/conversations") {
          return jsonResponse({ conversations: [] });
        }
        if (url === "/api/chat") {
          sentRequests.push({
            url,
            method: init?.method,
            body: init?.body ? JSON.parse(String(init.body)) : undefined,
          });
          return makeSseResponse(
            [
              { type: "start", messageId: "a-strict-1" },
              { type: "text-start", id: "t-strict" },
              { type: "text-delta", id: "t-strict", delta: "Reply under StrictMode." },
              { type: "text-end", id: "t-strict" },
              { type: "finish", finishReason: "stop" },
            ],
            { "x-conversation-id": NEW_ID },
          );
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    renderChatPanel();

    await screen.findByText("No conversations yet");
    await user.type(screen.getByLabelText("Message AgentDest"), "Buy coffee beans{Enter}");

    expect(await screen.findByText("Reply under StrictMode.")).toBeInTheDocument();
    expect(sentRequests).toHaveLength(1);
    expect(sentRequests[0].method).toBe("POST");
    expect(sentRequests[0].body).toMatchObject({
      message: {
        role: "user",
        parts: [{ type: "text", text: "Buy coffee beans" }],
      },
    });
    expect((sentRequests[0].body as Record<string, unknown>).conversationId).toBeUndefined();
  });

  it("shows a friendly alert with Retry when a client-side transport failure prevents sending", async () => {
    const user = userEvent.setup();
    let chatCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/conversations") {
          return jsonResponse({ conversations: [] });
        }
        if (url === "/api/chat") {
          chatCalls += 1;
          if (chatCalls === 1) {
            throw new Error("Unable to send message right now. Please try again.");
          }
          return makeSseResponse([
            { type: "start", messageId: "a-retry-1" },
            { type: "text-start", id: "t-retry" },
            { type: "text-delta", id: "t-retry", delta: "Recovered after retry." },
            { type: "text-end", id: "t-retry" },
            { type: "finish", finishReason: "stop" },
          ]);
        }
        throw new Error(`Unexpected fetch: ${url}`);
      }),
    );

    renderChatPanel();

    await screen.findByText("No conversations yet");
    await user.type(screen.getByLabelText("Message AgentDest"), "Retry test{Enter}");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to send message right now. Please try again.");
    const retryButton = within(alert).getByRole("button", { name: "Retry" });

    await user.click(retryButton);
    expect(await screen.findByText("Recovered after retry.")).toBeInTheDocument();
    expect(chatCalls).toBe(2);
  });

  it("uses text-brand on the New chat icon so it stays visible in Orbit Planner Light mode", () => {
    render(
      <ConversationSidebar
        conversations={[]}
        isLoading={false}
        error={null}
        timeZone="Asia/Kolkata"
        isDrawerOpen={false}
        triggerRef={{ current: null }}
        onCloseDrawer={vi.fn()}
        onRetryList={vi.fn()}
        onNewChat={vi.fn()}
        onSelectConversation={vi.fn()}
        onRenameConversation={vi.fn()}
        onRequestDeleteConversation={vi.fn()}
      />,
    );

    const newChatBtn = screen.getByRole("button", { name: "New chat" });
    const icon = newChatBtn.querySelector("svg");
    expect(icon).toHaveClass("text-brand");
    expect(icon).not.toHaveClass("text-lime-ink");
  });

  it("traps Tab and Shift+Tab focus inside the mobile Conversations drawer", async () => {
    const user = userEvent.setup();
    const convA: ConversationDto = {
      id: "conv-trap-1",
      title: "Plan weekend trip",
      createdAt: "2026-12-23T10:00:00.000Z",
      updatedAt: "2026-12-23T10:00:00.000Z",
    };
    render(
      <ConversationSidebar
        conversations={[convA]}
        isLoading={false}
        error={null}
        timeZone="Asia/Kolkata"
        isDrawerOpen={true}
        triggerRef={{ current: null }}
        onCloseDrawer={vi.fn()}
        onRetryList={vi.fn()}
        onNewChat={vi.fn()}
        onSelectConversation={vi.fn()}
        onRenameConversation={vi.fn()}
        onRequestDeleteConversation={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Conversations" });
    const closeBtn = within(dialog).getByRole("button", { name: "Close conversations" });
    const moreBtn = within(dialog).getByRole("button", {
      name: /More options for Plan weekend trip/i,
    });

    closeBtn.focus();
    expect(closeBtn).toHaveFocus();

    // Shift+Tab from the first focusable control wraps to the last control inside the drawer.
    await user.tab({ shift: true });
    expect(moreBtn).toHaveFocus();

    // Tab from the last focusable control wraps back to the first control inside the drawer.
    await user.tab();
    expect(closeBtn).toHaveFocus();
  });
});
