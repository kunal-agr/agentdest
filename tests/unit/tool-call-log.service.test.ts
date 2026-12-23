import { describe, expect, it, vi } from "vitest";
import type { ToolCallLogRow } from "@/db/schema";
import { NotFoundError } from "@/lib/errors";
import type { ToolCallLogRepository } from "@/repositories/tool-call-log.repository";
import {
  DEFAULT_TOOL_CALL_LOG_RETENTION_DAYS,
  ToolCallLogService,
} from "@/services/tool-call-log.service";

const CONV_ID = "11111111-1111-4111-8111-111111111111";
const MSG_ID = "22222222-2222-4222-8222-222222222222";
const LOG_A_ID = "33333333-3333-4333-8333-333333333333";
const LOG_B_ID = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-23T12:00:00.000Z");

function makeLogRow(overrides: Partial<ToolCallLogRow> = {}): ToolCallLogRow {
  return {
    id: LOG_A_ID,
    userId: "user-a",
    conversationId: CONV_ID,
    messageId: MSG_ID,
    stepIndex: 1,
    toolName: "getAllTasks",
    arguments: { status: "pending" },
    result: { ok: true, data: { tasks: [] } },
    status: "success",
    durationMs: 18,
    createdAt: NOW,
    ...overrides,
  };
}

function makeMockRepo(): ToolCallLogRepository {
  return {
    insertMany: vi.fn(),
    findMessageForUser: vi.fn(),
    findByMessageId: vi.fn(),
    deleteOlderThan: vi.fn(),
  };
}

describe("ToolCallLogService (FR-TOOL-004, FR-CHAT-004)", () => {
  it("records ordered tool call logs and clamps durationMs >= 0", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.insertMany).mockResolvedValue([makeLogRow()]);
    const service = new ToolCallLogService(repo);

    const saved = await service.recordRun({
      userId: "user-a",
      conversationId: CONV_ID,
      messageId: MSG_ID,
      entries: [
        {
          stepIndex: 1,
          toolName: "getAllTasks",
          arguments: { status: "pending" },
          result: { ok: true, data: { tasks: [] } },
          status: "success",
          durationMs: -3.7,
        },
      ],
    });

    expect(repo.insertMany).toHaveBeenCalledWith([
      expect.objectContaining({
        userId: "user-a",
        conversationId: CONV_ID,
        messageId: MSG_ID,
        durationMs: 0,
      }),
    ]);
    expect(saved).toHaveLength(1);
    expect(saved[0].createdAt).toBe(NOW.toISOString());
  });

  it("skips repository insert when entries array is empty", async () => {
    const repo = makeMockRepo();
    const service = new ToolCallLogService(repo);

    const saved = await service.recordRun({
      userId: "user-a",
      conversationId: CONV_ID,
      messageId: MSG_ID,
      entries: [],
    });

    expect(saved).toEqual([]);
    expect(repo.insertMany).not.toHaveBeenCalled();
  });

  it("groups trace rows by stepIndex and uses message metadata for totalDurationMs", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.findMessageForUser).mockResolvedValue({
      messageId: MSG_ID,
      conversationId: CONV_ID,
      role: "assistant",
      metadata: {
        inputTokens: 120,
        outputTokens: 45,
        totalTokens: 165,
        stepCount: 2,
        stoppedByStepLimit: false,
        historyMessagesSent: 3,
        durationMs: 420,
      },
      createdAt: NOW,
    });
    vi.mocked(repo.findByMessageId).mockResolvedValue([
      makeLogRow({ id: LOG_A_ID, stepIndex: 1, toolName: "getAllTasks", durationMs: 12 }),
      makeLogRow({
        id: LOG_B_ID,
        stepIndex: 2,
        toolName: "completeTask",
        status: "error",
        durationMs: 25,
        result: { ok: false, error: { code: "NOT_FOUND", message: "Missing" } },
      }),
    ]);
    const service = new ToolCallLogService(repo);

    const trace = await service.getTraceForMessage("user-a", MSG_ID);

    expect(trace.totalDurationMs).toBe(420);
    expect(trace.metadata?.totalTokens).toBe(165);
    expect(trace.steps.map((s) => s.stepIndex)).toEqual([1, 2]);
    expect(trace.toolCalls).toHaveLength(2);
  });

  it("throws NotFoundError for missing, foreign, or non-assistant messages", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.findMessageForUser).mockResolvedValueOnce(null);
    vi.mocked(repo.findMessageForUser).mockResolvedValueOnce({
      messageId: MSG_ID,
      conversationId: CONV_ID,
      role: "user",
      metadata: null,
      createdAt: NOW,
    });
    const service = new ToolCallLogService(repo);

    await expect(service.getTraceForMessage("user-b", MSG_ID)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.getTraceForMessage("user-a", MSG_ID)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("deletes logs older than the configured retention period", async () => {
    const repo = makeMockRepo();
    vi.mocked(repo.deleteOlderThan).mockResolvedValue(4);
    const service = new ToolCallLogService(repo);

    const removed = await service.cleanupOldLogs(DEFAULT_TOOL_CALL_LOG_RETENTION_DAYS, NOW);

    expect(removed).toBe(4);
    const expectedCutoff = new Date(
      NOW.getTime() - DEFAULT_TOOL_CALL_LOG_RETENTION_DAYS * 86_400_000,
    );
    expect(repo.deleteOlderThan).toHaveBeenCalledWith(expectedCutoff);
  });
});
