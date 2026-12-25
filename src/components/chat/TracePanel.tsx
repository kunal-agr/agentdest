"use client";

import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Clock, Loader2 } from "lucide-react";
import { useState } from "react";
import { getFriendlyErrorMessage } from "@/lib/tasks-api";
import {
  fetchMessageTrace,
  type MessageTraceDto,
  type ToolCallTraceItemDto,
} from "@/lib/trace-api";

export const TRACE_TRUNCATE_LIMIT = 240;

function formatPlainJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? "null";
  } catch {
    return String(value);
  }
}

interface TruncatedPreProps {
  label: string;
  value: unknown;
}

function TruncatedPre({ label, value }: TruncatedPreProps) {
  const [expanded, setExpanded] = useState(false);
  const fullText = formatPlainJson(value);
  const isLong = fullText.length > TRACE_TRUNCATE_LIMIT;
  const displayed = isLong && !expanded ? `${fullText.slice(0, TRACE_TRUNCATE_LIMIT)}…` : fullText;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted">
          {label}
        </span>
        {isLong ? (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-11 items-center rounded-sm px-2 text-[11px] font-medium text-muted underline underline-offset-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:min-h-0 sm:px-0"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        ) : null}
      </div>
      <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-line bg-subtle p-2 font-mono text-[11px] leading-relaxed text-ink">
        {displayed}
      </pre>
    </div>
  );
}

function summarizeResult(result: unknown): string {
  if (typeof result === "object" && result !== null) {
    const record = result as {
      ok?: unknown;
      data?: unknown;
      error?: { code?: unknown; message?: unknown };
    };
    if (record.ok === true) {
      if (typeof record.data === "object" && record.data !== null && "status" in record.data) {
        return `ok: ${String((record.data as { status: unknown }).status)}`;
      }
      return "ok";
    }
    if (record.ok === false) {
      const code = record.error?.code ? String(record.error.code) : "ERROR";
      return `error: ${code}`;
    }
  }
  return "completed";
}

function TraceToolCallRow({ call }: { call: ToolCallTraceItemDto }) {
  const isError = call.status === "error";
  return (
    <div className="space-y-2 rounded-sm border border-line bg-surface p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 font-mono font-medium text-ink">
          {isError ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-danger" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
          )}
          <span>{call.toolName}</span>
          <span
            className={
              isError
                ? "rounded-sm bg-danger-bg px-1.5 py-0.5 font-sans text-[11px] text-danger"
                : "rounded-sm bg-subtle px-1.5 py-0.5 font-sans text-[11px] text-muted"
            }
          >
            {call.status}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted">
          <span>{summarizeResult(call.result)}</span>
          <span className="inline-flex items-center gap-1 font-mono">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {call.durationMs}ms
          </span>
        </div>
      </div>

      <TruncatedPre label="Arguments" value={call.arguments} />
      <TruncatedPre label="Result" value={call.result} />
    </div>
  );
}

interface TracePanelProps {
  messageId: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function TracePanel({ messageId }: TracePanelProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [trace, setTrace] = useState<MessageTraceDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!UUID_PATTERN.test(messageId)) {
    return null;
  }

  async function loadTrace() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMessageTrace(messageId);
      setTrace(data);
    } catch (err) {
      setError(getFriendlyErrorMessage(err, "Could not load trace. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && !trace && !loading) {
      void loadTrace();
    }
  }

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        className="inline-flex min-h-11 items-center gap-1 rounded-sm px-2 text-xs font-medium text-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:min-h-0 sm:px-1.5 sm:py-1"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{open ? "Hide trace" : "Show trace"}</span>
      </button>

      {open ? (
        <section
          aria-label="Agent run trace"
          className="mt-2 space-y-3 rounded-md border border-line bg-subtle p-3 text-xs text-ink"
        >
          {loading ? (
            <div className="flex items-center gap-2 text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Loading trace…</span>
            </div>
          ) : error ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-danger">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadTrace()}
                className="inline-flex min-h-11 items-center rounded-sm border border-line bg-surface px-3 text-[11px] font-medium text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus sm:min-h-0 sm:px-2 sm:py-1"
              >
                Retry
              </button>
            </div>
          ) : trace ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line pb-2 text-[11px] text-muted">
                <span>
                  Duration:{" "}
                  <strong className="font-mono text-ink">{trace.totalDurationMs}ms</strong>
                </span>
                {trace.metadata ? (
                  <>
                    <span>
                      Steps:{" "}
                      <strong className="font-mono text-ink">{trace.metadata.stepCount}</strong>
                      {trace.metadata.stoppedByStepLimit ? " (limit hit)" : ""}
                    </span>
                    <span>
                      Tokens:{" "}
                      <strong className="font-mono text-ink">{trace.metadata.totalTokens}</strong>{" "}
                      (in {trace.metadata.inputTokens} / out {trace.metadata.outputTokens})
                    </span>
                  </>
                ) : null}
              </div>

              {trace.steps.length === 0 ? (
                <p className="text-muted">No tool calls recorded for this reply.</p>
              ) : (
                <div className="space-y-2.5">
                  {trace.steps.map((step) => (
                    <div key={step.stepIndex} className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Step {step.stepIndex}
                      </div>
                      <div className="space-y-2">
                        {step.toolCalls.map((call) => (
                          <TraceToolCallRow key={call.id} call={call} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
