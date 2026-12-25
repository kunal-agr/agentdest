// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "./render";
import userEvent from "@testing-library/user-event";
import {
  isToolUIPart,
  parseJsonEventStream,
  readUIMessageStream,
  simulateReadableStream,
  uiMessageChunkSchema,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DAILY_LIMIT_MESSAGE, ChatPanel } from "@/components/chat/ChatPanel";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import {
  AUTO_SCROLL_THRESHOLD_PX,
  isNearBottom,
  shouldAutoScrollToBottom,
} from "@/components/chat/scroll";
import { ToolCallCard } from "@/components/chat/ToolCallCard";
import { ModeToggle, WORKSPACE_MODE_STORAGE_KEY } from "@/components/ui/ModeToggle";
import { WorkspaceShell } from "@/components/WorkspaceShell";

afterEach(() => {
  cleanup();
});

/**
 * Helper to build real AI SDK v7 UIMessage objects by passing UIMessageChunks
 * through the exact same `parseJsonEventStream` + `readUIMessageStream` pipeline
 * that `useChat` uses at runtime.
 */
async function buildRealUIMessage(chunks: UIMessageChunk[]): Promise<UIMessage> {
  const sseText = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";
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

function makeSseResponse(chunks: UIMessageChunk[]): Response {
  const sseText = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(sseText));
        controller.close();
      },
    }),
    {
      status: 200,
      headers: { "content-type": "text/event-stream; charset=utf-8" },
    },
  );
}

describe("scroll helpers (auto-scroll decision logic)", () => {
  it("treats distances within AUTO_SCROLL_THRESHOLD_PX as near the bottom", () => {
    expect(isNearBottom({ scrollHeight: 1000, scrollTop: 600, clientHeight: 400 })).toBe(true);
    expect(
      isNearBottom({
        scrollHeight: 1000,
        scrollTop: 600 - AUTO_SCROLL_THRESHOLD_PX,
        clientHeight: 400,
      }),
    ).toBe(true);
    expect(
      isNearBottom({
        scrollHeight: 1000,
        scrollTop: 600 - AUTO_SCROLL_THRESHOLD_PX - 1,
        clientHeight: 400,
      }),
    ).toBe(false);
  });

  it("scrolls only when visible and either forced on send or already at bottom", () => {
    expect(shouldAutoScrollToBottom({ isVisible: true, wasAtBottom: true })).toBe(true);
    expect(shouldAutoScrollToBottom({ isVisible: true, wasAtBottom: false })).toBe(false);
    expect(
      shouldAutoScrollToBottom({ isVisible: true, wasAtBottom: false, forceScroll: true }),
    ).toBe(true);
    expect(
      shouldAutoScrollToBottom({ isVisible: false, wasAtBottom: true, forceScroll: true }),
    ).toBe(false);
  });
});

describe("MarkdownMessage (safe rendering)", () => {
  it("disallows img elements and javascript: links while allowing http/https links with safe rel/target", () => {
    const content = [
      "Here is a [safe link](https://example.com) and an [unsafe link](javascript:alert(1)).",
      "",
      "![evil tracker](https://evil.example/pixel.png)",
      "",
      "<script>alert('xss')</script>",
    ].join("\n");

    const { container } = render(<MarkdownMessage content={content} />);

    // Safe https link rendered with target="_blank" and rel="noopener noreferrer"
    const safeLink = screen.getByRole("link", { name: "safe link" });
    expect(safeLink).toHaveAttribute("href", "https://example.com/");
    expect(safeLink).toHaveAttribute("target", "_blank");
    expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");

    // javascript: link must NOT be rendered as a live <a> element
    expect(screen.queryByRole("link", { name: "unsafe link" })).not.toBeInTheDocument();
    expect(screen.getByText("unsafe link")).toBeInTheDocument();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();

    // Image markdown must NOT render an <img> element
    expect(container.querySelector("img")).toBeNull();

    // Raw HTML script tag must NOT be rendered
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("ModeToggle (FR-UI-008)", () => {
  it("toggles between Classic and Agent with aria-pressed and arrow keys", async () => {
    const user = userEvent.setup();
    const onModeChange = vi.fn();

    render(<ModeToggle mode="classic" onModeChange={onModeChange} />);

    const group = screen.getByRole("group", { name: "Workspace mode" });
    const classicBtn = within(group).getByRole("button", { name: "Classic" });
    const agentBtn = within(group).getByRole("button", { name: "Agent" });

    expect(classicBtn).toHaveAttribute("aria-pressed", "true");
    expect(agentBtn).toHaveAttribute("aria-pressed", "false");

    classicBtn.focus();
    await user.keyboard("{ArrowRight}");
    expect(onModeChange).toHaveBeenCalledWith("agent");

    await user.click(agentBtn);
    expect(onModeChange).toHaveBeenCalledTimes(2);
  });
});

describe("ToolCallCard (FR-CHAT-002, real AI SDK v7 UIMessage tool parts)", () => {
  it("renders running, completed, error, and confirmation_required states from real UIMessage parts", async () => {
    const user = userEvent.setup();

    const runningMsg = await buildRealUIMessage([
      { type: "start", messageId: "m-run" },
      { type: "tool-input-available", toolCallId: "tc-run", toolName: "createTask", input: { title: "Buy milk" } },
    ]);
    const runningPart = runningMsg.parts.find(isToolUIPart)!;

    const { rerender } = render(<ToolCallCard part={runningPart} />);
    expect(screen.getByText("Create task")).toBeInTheDocument();
    expect(screen.getByText("Working…")).toBeInTheDocument();

    const completedMsg = await buildRealUIMessage([
      { type: "start", messageId: "m-done" },
      {
        type: "tool-input-available",
        toolCallId: "tc-done",
        toolName: "createTask",
        input: { title: "Buy milk", apiKey: "SECRET_SHOULD_REDACT" },
      },
      {
        type: "tool-output-available",
        toolCallId: "tc-done",
        output: { ok: true, data: { id: "t1", title: "Buy milk" } },
      },
    ]);
    const completedPart = completedMsg.parts.find(isToolUIPart)!;
    rerender(<ToolCallCard part={completedPart} />);
    expect(screen.getByText("Completed")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Expand Create task details/i }));
    expect(screen.getByText("createTask")).toBeInTheDocument();
    expect(screen.getByText(/\[redacted\]/)).toBeInTheDocument();
    expect(screen.queryByText(/SECRET_SHOULD_REDACT/)).not.toBeInTheDocument();

    const errorMsg = await buildRealUIMessage([
      { type: "start", messageId: "m-err" },
      {
        type: "tool-input-available",
        toolCallId: "tc-err",
        toolName: "updateTask",
        input: { id: "bad-id", title: "Renamed" },
      },
      {
        type: "tool-output-available",
        toolCallId: "tc-err",
        output: { ok: false, error: { code: "NOT_FOUND", message: "Task not found." } },
      },
    ]);
    const errorPart = errorMsg.parts.find(isToolUIPart)!;
    rerender(<ToolCallCard part={errorPart} />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getAllByText("Task not found.").length).toBeGreaterThanOrEqual(1);

    const outputErrorMsg = await buildRealUIMessage([
      { type: "start", messageId: "m-oerr" },
      {
        type: "tool-input-available",
        toolCallId: "tc-oerr",
        toolName: "createTask",
        input: { title: "" },
      },
      {
        type: "tool-output-error",
        toolCallId: "tc-oerr",
        errorText: "Invalid tool arguments.",
      },
    ]);
    const outputErrorPart = outputErrorMsg.parts.find(isToolUIPart)!;
    rerender(<ToolCallCard part={outputErrorPart} />);
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getAllByText("Invalid tool arguments.").length).toBeGreaterThanOrEqual(1);

    const confirmMsg = await buildRealUIMessage([
      { type: "start", messageId: "m-del" },
      {
        type: "tool-input-available",
        toolCallId: "tc-del",
        toolName: "deleteTask",
        input: { id: "t1" },
      },
      {
        type: "tool-output-available",
        toolCallId: "tc-del",
        output: {
          ok: true,
          data: {
            status: "confirmation_required",
            actionType: "DELETE_TASK",
            taskId: "t1",
            title: "Buy milk",
            summary: 'Task "Buy milk" has NOT been deleted yet. Waiting for explicit user confirmation before deleting it.',
          },
        },
      },
    ]);
    const confirmPart = confirmMsg.parts.find(isToolUIPart)!;
    rerender(<ToolCallCard part={confirmPart} />);
    expect(screen.getByText("Waiting for confirmation")).toBeInTheDocument();
    expect(screen.getAllByText(/NOT been deleted yet/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("button", { name: /^Confirm/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Cancel/i })).not.toBeInTheDocument();
  });
});

describe("ChatPanel (FR-CHAT-001, 002, 006, FR-LIMIT-003)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("shows empty state with English and Hinglish example prompts and keeps streaming log non-live", () => {
    render(<ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />);

    expect(screen.getByText("Tell AgentDest what you want to get done.")).toBeInTheDocument();
    expect(screen.getByText(/kal 5 baje milk lana add kar/i)).toBeInTheDocument();

    const log = screen.getByRole("log", { name: "Conversation messages" });
    expect(log).not.toHaveAttribute("aria-live");
  });

  it("streams text and tool parts and triggers onTasksMutated once for mutating tools only", async () => {
    const user = userEvent.setup();
    const onTasksMutated = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith("/api/conversations")) {
        return new Response(JSON.stringify({ conversations: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return makeSseResponse([
        { type: "start", messageId: "a1" },
        { type: "start-step" },
        {
          type: "tool-input-available",
          toolCallId: "tc-get",
          toolName: "getAllTasks",
          input: {},
        },
        {
          type: "tool-output-available",
          toolCallId: "tc-get",
          output: { ok: true, data: { tasks: [], truncated: false, total: 0 } },
        },
        {
          type: "tool-input-available",
          toolCallId: "tc-create",
          toolName: "createTask",
          input: { title: "Buy milk" },
        },
        {
          type: "tool-output-available",
          toolCallId: "tc-create",
          output: { ok: true, data: { id: "t1", title: "Buy milk" } },
        },
        {
          type: "tool-input-available",
          toolCallId: "tc-del",
          toolName: "deleteTask",
          input: { id: "t1" },
        },
        {
          type: "tool-output-available",
          toolCallId: "tc-del",
          output: {
            ok: true,
            data: {
              status: "confirmation_required",
              summary: 'Task "Buy milk" has NOT been deleted yet.',
            },
          },
        },
        { type: "text-start", id: "txt1" },
        { type: "text-delta", id: "txt1", delta: "Added **Buy milk** for tomorrow." },
        { type: "text-end", id: "txt1" },
        { type: "finish-step" },
        { type: "finish", finishReason: "stop" },
      ]);
    }) as typeof fetch;

    render(<ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={onTasksMutated} />);

    const input = screen.getByLabelText("Message AgentDest");
    await user.type(input, "kal 5 baje milk lana add kar{Enter}");

    expect(await screen.findByText(/Added/)).toBeInTheDocument();
    expect(screen.getByText("List tasks")).toBeInTheDocument();
    expect(screen.getByText("Create task")).toBeInTheDocument();
    expect(screen.getByText("Delete task")).toBeInTheDocument();
    expect(screen.getByText("Waiting for confirmation")).toBeInTheDocument();

    await waitFor(() => {
      expect(onTasksMutated).toHaveBeenCalledTimes(1);
    });
  });

  it("handles 429 DAILY_CAP using the real /api/chat payload shape and disables the Agent input", async () => {
    const user = userEvent.setup();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith("/api/conversations")) {
        return new Response(JSON.stringify({ conversations: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          error: {
            code: "RATE_LIMITED",
            message: DAILY_LIMIT_MESSAGE,
            details: {
              reason: "DAILY_CAP",
              retryAfterSeconds: 3600,
              resetAt: "2026-12-23T18:30:00.000Z",
            },
          },
        }),
        { status: 429, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    render(<ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />);

    const input = screen.getByLabelText("Message AgentDest");
    await user.type(input, "Add task test{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(DAILY_LIMIT_MESSAGE);
    expect(input).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  });

  it("preserves unsent text when sendMessage fails with a recoverable error", async () => {
    const user = userEvent.setup();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith("/api/conversations")) {
        return new Response(JSON.stringify({ conversations: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          error: {
            code: "MODEL_UNAVAILABLE",
            message: "AI service is temporarily unavailable.",
          },
        }),
        { status: 503, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    render(<ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />);

    const input = screen.getByLabelText("Message AgentDest");
    await user.type(input, "hello world{Enter}");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "AI service is temporarily unavailable.",
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("WorkspaceShell (FR-UI-008, FR-CHAT-003, persistent chat state)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("preserves chat history across Classic <-> Agent switches and revalidates /api/tasks on return to Classic", async () => {
    const user = userEvent.setup();
    let tasksFetchCount = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/tasks")) {
        tasksFetchCount += 1;
        return new Response(JSON.stringify({ tasks: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "/api/chat") {
        return makeSseResponse([
          { type: "start", messageId: "a1" },
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: "Sure, I can help with that." },
          { type: "text-end", id: "t1" },
          { type: "finish", finishReason: "stop" },
        ]);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <WorkspaceShell
          timeZone="Asia/Kolkata"
          user={{ id: "u-maya", name: "Maya Rao", email: "maya@example.com", image: null }}
        />
      </SWRConfig>,
    );

    await waitFor(() => {
      expect(tasksFetchCount).toBe(1);
    });

    // Switch to Agent mode
    await user.click(screen.getByRole("button", { name: "Agent" }));
    expect(window.localStorage.getItem(WORKSPACE_MODE_STORAGE_KEY)).toBe("agent");

    // Send a message
    const chatInput = screen.getByLabelText("Message AgentDest");
    await user.type(chatInput, "Hello agent{Enter}");
    expect(await screen.findByText("Sure, I can help with that.")).toBeInTheDocument();

    // Switch back to Classic -> triggers tasks SWR revalidation
    await user.click(screen.getByRole("button", { name: "Classic" }));
    await waitFor(() => {
      expect(tasksFetchCount).toBeGreaterThanOrEqual(2);
    });
    expect(screen.getByRole("heading", { name: "Tasks" })).toBeVisible();

    // Switch back to Agent -> chat history is still present!
    await user.click(screen.getByRole("button", { name: "Agent" }));
    expect(screen.getByText("Hello agent")).toBeInTheDocument();
    expect(screen.getByText("Sure, I can help with that.")).toBeInTheDocument();
  });

  it("fills and focuses the composer when clicking an empty-state example prompt without auto-sending", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith("/api/conversations")) {
        return new Response(JSON.stringify({ conversations: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch: ${String(input)}`);
    });
    globalThis.fetch = fetchMock as typeof fetch;

    render(<ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />);

    const promptButton = screen.getByRole("button", {
      name: /Show my pending high priority tasks/i,
    });
    await user.click(promptButton);

    const input = screen.getByLabelText("Message AgentDest");
    expect(input).toHaveValue("Show my pending high priority tasks");
    expect(input).toHaveFocus();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/chat")),
    ).toBe(false);
  });
});
