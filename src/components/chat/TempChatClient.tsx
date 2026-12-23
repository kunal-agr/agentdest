"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { AlertCircle, ArrowLeft, LoaderCircle, RotateCcw, Send, Square } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type KeyboardEvent, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";

function extractFriendlyError(error: Error): string {
  const raw = error.message?.trim();
  if (!raw) {
    return "Something went wrong while sending your message. Please try again.";
  }
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: unknown } };
    if (typeof parsed.error?.message === "string" && parsed.error.message.trim().length > 0) {
      return parsed.error.message;
    }
  } catch {
    // Plain text message from stream error handler.
  }
  return raw;
}

/**
 * Minimal temporary chat UI for Phase 2 streaming verification.
 * Uses only semantic tokens from docs/DESIGN.md; replaced in Phase 4.
 */
export function TempChatClient() {
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, stop, regenerate, status, error, clearError } = useChat({
    transport,
  });

  const [input, setInput] = useState("");
  const isBusy = status === "submitted" || status === "streaming";

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy) return;
    clearError();
    setInput("");
    try {
      await sendMessage({ text: trimmed });
    } catch {
      // Error state is surfaced via useChat's `error`. Preserve input on failure.
      setInput(trimmed);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-4 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="font-display text-xl font-bold text-ink">Agent Chat (Preview)</h1>
          <p className="text-xs text-muted">
            Temporary preview chat (text replies only; tool cards arrive in Phase 4).
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-raised"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Classic tasks
        </Link>
      </div>

      <section
        aria-label="Conversation messages"
        aria-live="polite"
        className="flex flex-1 flex-col gap-4 overflow-y-auto pb-4"
      >
        {messages.length === 0 && (
          <div className="rounded-md border border-dashed border-line bg-subtle px-4 py-6 text-sm text-muted">
            <p className="font-medium text-ink">Say hello to test streaming.</p>
            <p className="mt-1 text-xs text-muted">
              Try English or Hinglish, e.g. &ldquo;Kal 5 baje milna yaad dilana&rdquo;.
            </p>
          </div>
        )}

        {messages.map((message) => {
          const text = message.parts
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join("");
          const isUser = message.role === "user";

          return (
            <div
              key={message.id}
              className={
                isUser
                  ? "ml-auto max-w-[78%] rounded-md rounded-br-xs border border-line bg-raised px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-ink"
                  : "mr-auto max-w-full text-sm leading-relaxed whitespace-pre-wrap text-ink"
              }
            >
              {!isUser && (
                <div className="mb-1 text-xs font-medium text-muted">AgentDest</div>
              )}
              {text}
            </div>
          );
        })}

        {status === "submitted" && (
          <div className="flex items-center gap-2 text-xs text-muted">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Thinking…
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-danger/40 bg-danger-bg px-3 py-2 text-xs text-danger"
        >
          <span className="flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {extractFriendlyError(error)}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              clearError();
              void regenerate();
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="sticky bottom-0 flex items-end gap-2 rounded-lg border border-line bg-surface p-2 focus-within:ring-2 focus-within:ring-focus"
      >
        <label htmlFor="temp-chat-input" className="sr-only">
          Message AgentDest
        </label>
        <textarea
          id="temp-chat-input"
          rows={1}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isBusy}
          maxLength={4000}
          placeholder="Message AgentDest…"
          className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-ink placeholder:text-faint focus:outline-none disabled:text-muted"
        />

        {isBusy ? (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={() => void stop()}
            aria-label="Stop generating"
          >
            <Square className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : (
          <Button
            type="submit"
            variant="primary"
            size="icon"
            disabled={!input.trim()}
            aria-label="Send message"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </form>
      <p className="hidden text-center text-[11px] text-faint sm:block">
        Enter to send · Shift+Enter for new line
      </p>
    </main>
  );
}
