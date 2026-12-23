import type { MessageRunMetadata, ToolCallLogRow } from "@/db/schema";
export type { MessageRunMetadata };
import { NotFoundError } from "@/lib/errors";
import {
  toolCallLogRepository,
  type InsertToolCallLogInput,
  type ToolCallLogRepository,
  type ToolCallStatus,
} from "@/repositories/tool-call-log.repository";
import { traceMessageIdSchema } from "@/validation/trace.schema";

export const DEFAULT_TOOL_CALL_LOG_RETENTION_DAYS = 90;

export interface ToolCallLogEntryInput {
  stepIndex: number;
  toolName: string;
  arguments: unknown;
  result: unknown;
  status: ToolCallStatus;
  durationMs: number;
}

export interface ToolCallTraceItemDto {
  id: string;
  stepIndex: number;
  toolName: string;
  arguments: unknown;
  result: unknown;
  status: ToolCallStatus;
  durationMs: number;
  createdAt: string;
}

export interface TraceStepDto {
  stepIndex: number;
  toolCalls: ToolCallTraceItemDto[];
}

export interface MessageTraceDto {
  messageId: string;
  conversationId: string;
  createdAt: string;
  totalDurationMs: number;
  metadata: MessageRunMetadata | null;
  steps: TraceStepDto[];
  toolCalls: ToolCallTraceItemDto[];
}

function toToolCallTraceItemDto(row: ToolCallLogRow): ToolCallTraceItemDto {
  return {
    id: row.id,
    stepIndex: row.stepIndex,
    toolName: row.toolName,
    arguments: row.arguments,
    result: row.result,
    status: row.status,
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  };
}

function groupByStepIndex(toolCalls: ToolCallTraceItemDto[]): TraceStepDto[] {
  const byStep = new Map<number, ToolCallTraceItemDto[]>();
  for (const item of toolCalls) {
    const bucket = byStep.get(item.stepIndex);
    if (bucket) {
      bucket.push(item);
    } else {
      byStep.set(item.stepIndex, [item]);
    }
  }
  return Array.from(byStep.entries())
    .sort(([a], [b]) => a - b)
    .map(([stepIndex, calls]) => ({ stepIndex, toolCalls: calls }));
}

export class ToolCallLogService {
  constructor(private readonly repo: ToolCallLogRepository) {}

  async recordRun(params: {
    userId: string;
    conversationId: string;
    messageId: string;
    entries: ToolCallLogEntryInput[];
  }): Promise<ToolCallTraceItemDto[]> {
    if (params.entries.length === 0) return [];
    const payload: InsertToolCallLogInput[] = params.entries.map((entry) => ({
      userId: params.userId,
      conversationId: params.conversationId,
      messageId: params.messageId,
      stepIndex: entry.stepIndex,
      toolName: entry.toolName,
      arguments: entry.arguments,
      result: entry.result,
      status: entry.status,
      durationMs: Math.max(0, Math.round(entry.durationMs)),
    }));
    const inserted = await this.repo.insertMany(payload);
    return inserted.map(toToolCallTraceItemDto);
  }

  async getTraceForMessage(userId: string, messageId: string): Promise<MessageTraceDto> {
    const validId = traceMessageIdSchema.parse(messageId);
    const message = await this.repo.findMessageForUser(userId, validId);
    if (!message || message.role !== "assistant") {
      throw new NotFoundError("Message trace not found.");
    }

    const rows = await this.repo.findByMessageId(userId, validId);
    const toolCalls = rows.map(toToolCallTraceItemDto);
    const totalDurationMs =
      message.metadata?.durationMs ??
      toolCalls.reduce((sum, call) => sum + call.durationMs, 0);

    return {
      messageId: message.messageId,
      conversationId: message.conversationId,
      createdAt: message.createdAt.toISOString(),
      totalDurationMs,
      metadata: message.metadata,
      steps: groupByStepIndex(toolCalls),
      toolCalls,
    };
  }

  async cleanupOldLogs(
    retentionDays: number = DEFAULT_TOOL_CALL_LOG_RETENTION_DAYS,
    now: Date = new Date(),
  ): Promise<number> {
    const safeDays = Math.max(1, Math.floor(retentionDays));
    const cutoff = new Date(now.getTime() - safeDays * 24 * 60 * 60 * 1000);
    return this.repo.deleteOlderThan(cutoff);
  }
}

export const toolCallLogService = new ToolCallLogService(toolCallLogRepository);
