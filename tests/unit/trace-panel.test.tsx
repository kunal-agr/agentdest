// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TRACE_TRUNCATE_LIMIT, TracePanel } from "@/components/chat/TracePanel";
import { render } from "./render";

const MSG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CONV_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("TracePanel (FR-CHAT-004)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hides toggle for non-UUID client message ids", () => {
    render(<TracePanel messageId="temp-client-id" />);
    expect(screen.queryByRole("button", { name: /trace/i })).not.toBeInTheDocument();
  });

  it("lazy-loads trace on expand, renders plain text without HTML, and truncates long values with Show more", async () => {
    const longText = `<b>not html</b> ${"x".repeat(TRACE_TRUNCATE_LIMIT + 40)}`;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          messageId: MSG_ID,
          conversationId: CONV_ID,
          createdAt: "2026-12-23T12:00:00.000Z",
          totalDurationMs: 310,
          metadata: {
            inputTokens: 150,
            outputTokens: 60,
            totalTokens: 210,
            stepCount: 2,
            stoppedByStepLimit: false,
            historyMessagesSent: 2,
            durationMs: 310,
          },
          steps: [
            {
              stepIndex: 1,
              toolCalls: [
                {
                  id: "log-1",
                  stepIndex: 1,
                  toolName: "getAllTasks",
                  arguments: { note: longText },
                  result: { ok: true, data: { tasks: [] } },
                  status: "success",
                  durationMs: 14,
                  createdAt: "2026-12-23T12:00:00.000Z",
                },
              ],
            },
          ],
          toolCalls: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<TracePanel messageId={MSG_ID} />);

    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Show trace" }));

    await waitFor(() => {
      expect(screen.getByText("getAllTasks")).toBeInTheDocument();
    });
    expect(screen.getByText("310ms")).toBeInTheDocument();
    expect(screen.getByText("210")).toBeInTheDocument();
    expect(screen.getByText(/Step 1/i)).toBeInTheDocument();

    // Must render literal <b> text rather than an HTML <b> element
    expect(document.querySelector("pre b")).toBeNull();
    expect(screen.getByText(/<b>not html<\/b>/)).toBeInTheDocument();

    // Truncated with Show more / Show less toggle
    const showMoreBtn = screen.getByRole("button", { name: "Show more" });
    await user.click(showMoreBtn);
    expect(screen.getByRole("button", { name: "Show less" })).toBeInTheDocument();
  });

  it("shows a friendly error and Retry button on failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: "NOT_FOUND", message: "Message trace not found." } }),
          { status: 404, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            messageId: MSG_ID,
            conversationId: CONV_ID,
            createdAt: "2026-12-23T12:00:00.000Z",
            totalDurationMs: 50,
            metadata: null,
            steps: [],
            toolCalls: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(<TracePanel messageId={MSG_ID} />);
    await user.click(screen.getByRole("button", { name: "Show trace" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText("No tool calls recorded for this reply.")).toBeInTheDocument();
    });
  });
});
