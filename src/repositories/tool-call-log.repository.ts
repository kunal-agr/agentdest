import { and, asc, eq, lt } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  conversations,
  messages,
  toolCallLogs,
  type MessageRunMetadata,
  type ToolCallLogRow,
} from "@/db/schema";

export type ToolCallStatus = "success" | "error";

export interface InsertToolCallLogInput {
  userId: string;
  conversationId: string;
  messageId: string;
  stepIndex: number;
  toolName: string;
  arguments: unknown;
  result: unknown;
  status: ToolCallStatus;
  durationMs: number;
}

export interface MessageTraceLookup {
  messageId: string;
  conversationId: string;
  role: "user" | "assistant";
  metadata: MessageRunMetadata | null;
  createdAt: Date;
}

export interface ToolCallLogRepository {
  insertMany(entries: InsertToolCallLogInput[]): Promise<ToolCallLogRow[]>;
  findMessageForUser(userId: string, messageId: string): Promise<MessageTraceLookup | null>;
  findByMessageId(userId: string, messageId: string): Promise<ToolCallLogRow[]>;
  deleteOlderThan(cutoff: Date): Promise<number>;
}

export class DrizzleToolCallLogRepository implements ToolCallLogRepository {
  async insertMany(entries: InsertToolCallLogInput[]): Promise<ToolCallLogRow[]> {
    if (entries.length === 0) return [];
    const db = getDb();
    return db
      .insert(toolCallLogs)
      .values(
        entries.map((entry) => ({
          userId: entry.userId,
          conversationId: entry.conversationId,
          messageId: entry.messageId,
          stepIndex: entry.stepIndex,
          toolName: entry.toolName,
          arguments: entry.arguments ?? {},
          result: entry.result ?? {},
          status: entry.status,
          durationMs: Math.max(0, Math.round(entry.durationMs)),
        })),
      )
      .returning();
  }

  async findMessageForUser(userId: string, messageId: string): Promise<MessageTraceLookup | null> {
    const db = getDb();
    const [row] = await db
      .select({
        messageId: messages.id,
        conversationId: messages.conversationId,
        role: messages.role,
        metadata: messages.metadata,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(and(eq(messages.id, messageId), eq(conversations.userId, userId)));
    return row ?? null;
  }

  async findByMessageId(userId: string, messageId: string): Promise<ToolCallLogRow[]> {
    const db = getDb();
    return db
      .select()
      .from(toolCallLogs)
      .where(and(eq(toolCallLogs.userId, userId), eq(toolCallLogs.messageId, messageId)))
      .orderBy(asc(toolCallLogs.stepIndex), asc(toolCallLogs.createdAt), asc(toolCallLogs.id));
  }

  async deleteOlderThan(cutoff: Date): Promise<number> {
    const db = getDb();
    const deleted = await db
      .delete(toolCallLogs)
      .where(lt(toolCallLogs.createdAt, cutoff))
      .returning({ id: toolCallLogs.id });
    return deleted.length;
  }
}

export const toolCallLogRepository: ToolCallLogRepository = new DrizzleToolCallLogRepository();
