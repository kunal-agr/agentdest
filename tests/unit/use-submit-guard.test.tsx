// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { DeleteConfirmDialog } from "@/components/tasks/DeleteConfirmDialog";
import { QuickAddForm } from "@/components/tasks/QuickAddForm";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { render } from "./render";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("useSubmitGuard (QA-01, QA-04, QA-07)", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("blocks synchronous double invocation, releases on failure, and is StrictMode safe", async () => {
    let resolveFirst: (() => void) | undefined;
    const fn = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFirst = () => resolve("ok");
        }),
    );

    const { result } = renderHook(() => useSubmitGuard(), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    });

    let p1!: Promise<string | undefined>;
    let p2!: Promise<string | undefined>;
    act(() => {
      p1 = result.current.run(fn);
      p2 = result.current.run(fn);
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(await p2).toBeUndefined();
    expect(result.current.isSubmitting).toBe(true);

    await act(async () => {
      resolveFirst?.();
      expect(await p1).toBe("ok");
    });
    expect(result.current.isSubmitting).toBe(false);

    // Failure releases the guard so a retry executes cleanly.
    const failing = vi.fn(async () => {
      throw new Error("boom");
    });
    await act(async () => {
      await expect(result.current.run(failing)).rejects.toThrow("boom");
    });
    expect(result.current.isSubmitting).toBe(false);

    const retry = vi.fn(async () => "retried");
    let retriedValue: string | undefined;
    await act(async () => {
      retriedValue = await result.current.run(retry);
    });
    expect(retry).toHaveBeenCalledTimes(1);
    expect(retriedValue).toBe("retried");
  });

  it("prevents duplicate POSTs on rapid double-click in QuickAddForm and DeleteConfirmDialog", async () => {
    let resolveAdd: (() => void) | undefined;
    const onQuickAdd = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveAdd = resolve;
        }),
    );

    render(<QuickAddForm onQuickAdd={onQuickAdd} onOpenFullCreate={vi.fn()} />);
    const input = screen.getByLabelText("Quick add task");
    fireEvent.change(input, { target: { value: "Buy oats" } });

    const addBtn = screen.getByRole("button", { name: "Add" });
    fireEvent.click(addBtn);
    fireEvent.click(addBtn);

    expect(onQuickAdd).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveAdd?.();
    });

    cleanup();

    let resolveDelete: (() => void) | undefined;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDelete = resolve;
        }),
    );

    render(
      <DeleteConfirmDialog
        task={{
          id: "11111111-1111-4111-8111-111111111111",
          title: "Old task",
          description: null,
          completed: false,
          dueDate: null,
          priority: "MEDIUM",
          createdAt: "2026-12-23T12:00:00.000Z",
          updatedAt: "2026-12-23T12:00:00.000Z",
        }}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    const deleteBtn = screen.getByRole("button", { name: "Delete task" });
    fireEvent.click(deleteBtn);
    fireEvent.click(deleteBtn);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveDelete?.();
    });
  });

  it("blocks rapid double-click Send in ChatPanel within a few ms (QA-01)", async () => {
    let chatCalls = 0;
    let resolveChat: ((res: Response) => void) | undefined;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/conversations")) {
        return jsonResponse({ conversations: [] });
      }
      if (url.endsWith("/api/chat")) {
        chatCalls += 1;
        return new Promise<Response>((resolve) => {
          resolveChat = resolve;
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    render(<ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />);

    const input = screen.getByLabelText("Message AgentDest");
    fireEvent.change(input, { target: { value: "add task buy milk" } });
    const sendBtn = screen.getByRole("button", { name: "Send message" });

    // Two synchronous clicks mimicking a real fast double-click before React re-renders.
    fireEvent.click(sendBtn);
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(chatCalls).toBe(1);
    });

    await act(async () => {
      resolveChat?.(
        new Response("data: [DONE]\n\n", {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        }),
      );
    });
  });

  it("shows friendly inline message, preserves typed text, and releases guard on 409 CONFLICT from /api/chat", async () => {
    let chatCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/conversations")) {
        return jsonResponse({ conversations: [] });
      }
      if (url.endsWith("/api/chat")) {
        chatCalls += 1;
        return jsonResponse(
          {
            error: {
              code: "CONFLICT",
              message:
                "A response is already in progress for this conversation. Please wait a moment and try again.",
            },
          },
          409,
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    render(<ChatPanel timeZone="Asia/Kolkata" isVisible={true} onTasksMutated={vi.fn()} />);

    const input = screen.getByLabelText("Message AgentDest") as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: "keep this text" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(
      await screen.findByText(/A response is already in progress for this conversation/i),
    ).toBeInTheDocument();

    // User's typed text is restored and guard is released so Send is enabled again.
    await waitFor(() => {
      expect(input.value).toBe("keep this text");
      expect(screen.getByRole("button", { name: "Send message" })).not.toBeDisabled();
    });
    expect(chatCalls).toBe(1);
  });
});
