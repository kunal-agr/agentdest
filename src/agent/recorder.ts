import type { StepResult, ToolSet } from "ai";
import type { ToolCallLogEntryInput } from "@/services/tool-call-log.service";

interface RecordedExecution {
  stepIndex: number;
  toolCallId: string;
  toolName: string;
  arguments: unknown;
  result: unknown;
  status: "success" | "error";
  durationMs: number;
}

function classifyOutcome(output: unknown): "success" | "error" {
  if (typeof output === "object" && output !== null && "ok" in output) {
    return (output as { ok: unknown }).ok === true ? "success" : "error";
  }
  return "error";
}

function serializeToolError(error: unknown): { ok: false; error: { code: string; message: string } } {
  const message = error instanceof Error ? error.message : String(error);
  return {
    ok: false,
    error: {
      code: "TOOL_ERROR",
      message,
    },
  };
}

/**
 * Tracks exact execution duration for every tool call that passes AI SDK schema validation.
 * Calls rejected before `execute` (e.g. invalid arguments) are merged in from `step.content`
 * as `tool-error` entries with `durationMs: 0`.
 */
export class ToolCallRecorder {
  private readonly durationsByCallId = new Map<string, RecordedExecution>();
  private readonly nowFn: () => number;
  private executedCount = 0;

  constructor(nowFn: () => number = () => performance.now()) {
    this.nowFn = nowFn;
  }

  hasAnyExecution(): boolean {
    return this.executedCount > 0;
  }

  getFallbackLogEntries(): ToolCallLogEntryInput[] {
    return Array.from(this.durationsByCallId.values()).map((entry) => ({
      stepIndex: entry.stepIndex,
      toolName: entry.toolName,
      arguments: entry.arguments ?? {},
      result: entry.result,
      status: entry.status,
      durationMs: entry.durationMs,
    }));
  }

  wrapTools<T extends ToolSet>(tools: T): T {
    const wrapped: Record<string, unknown> = {};

    for (const [toolName, toolDef] of Object.entries(tools)) {
      const originalExecute = toolDef.execute;
      if (typeof originalExecute !== "function") {
        wrapped[toolName] = toolDef;
        continue;
      }

      wrapped[toolName] = {
        ...toolDef,
        execute: async (input: unknown, options: unknown) => {
          this.executedCount += 1;
          const toolCallId =
            typeof options === "object" &&
            options !== null &&
            "toolCallId" in options &&
            typeof (options as { toolCallId: unknown }).toolCallId === "string"
              ? (options as { toolCallId: string }).toolCallId
              : `${toolName}-${this.durationsByCallId.size}`;
          const start = this.nowFn();
          let capturedResult: unknown;
          let capturedStatus: "success" | "error" = "error";
          try {
            const output = await (originalExecute as (i: unknown, o: unknown) => Promise<unknown>)(
              input,
              options,
            );
            capturedResult = output;
            capturedStatus = classifyOutcome(output);
            return output;
          } catch (error) {
            capturedResult = serializeToolError(error);
            capturedStatus = "error";
            throw error;
          } finally {
            const elapsed = Math.max(0, Math.round(this.nowFn() - start));
            this.durationsByCallId.set(toolCallId, {
              stepIndex: 1,
              toolCallId,
              toolName,
              arguments: input ?? {},
              result: capturedResult ?? serializeToolError("Tool call produced no result."),
              status: capturedStatus,
              durationMs: elapsed,
            });
          }
        },
      };
    }

    return wrapped as T;
  }

  /**
   * Builds ordered tool call log entries from AI SDK steps, merging recorded durations
   * and capturing ok:false, thrown-error, and SDK-rejected invalid-argument calls (FR-TOOL-004).
   */
  buildLogEntries<TOOLS extends ToolSet>(
    steps: ReadonlyArray<StepResult<TOOLS>>,
  ): ToolCallLogEntryInput[] {
    const entries: ToolCallLogEntryInput[] = [];

    steps.forEach((step, idx) => {
      const stepIndex = idx + 1;
      const outcomesByCallId = new Map<
        string,
        { result: unknown; status: "success" | "error" }
      >();

      for (const part of step.content) {
        if (part.type === "tool-result") {
          outcomesByCallId.set(part.toolCallId, {
            result: part.output,
            status: classifyOutcome(part.output),
          });
        } else if (part.type === "tool-error") {
          outcomesByCallId.set(part.toolCallId, {
            result: serializeToolError(part.error),
            status: "error",
          });
        }
      }

      const seenCallIds = new Set<string>();
      for (const call of step.toolCalls) {
        seenCallIds.add(call.toolCallId);
        const outcome = outcomesByCallId.get(call.toolCallId);
        const timing = this.durationsByCallId.get(call.toolCallId);
        entries.push({
          stepIndex,
          toolName: call.toolName,
          arguments: call.input ?? {},
          result:
            outcome?.result ??
            serializeToolError("Tool call produced no result."),
          status: outcome?.status ?? "error",
          durationMs: timing?.durationMs ?? 0,
        });
      }

      // Catch any tool-error emitted in step.content that was absent from step.toolCalls.
      for (const part of step.content) {
        if (part.type === "tool-error" && !seenCallIds.has(part.toolCallId)) {
          entries.push({
            stepIndex,
            toolName: part.toolName,
            arguments: part.input ?? {},
            result: serializeToolError(part.error),
            status: "error",
            durationMs: 0,
          });
        }
      }
    });

    return entries;
  }
}
