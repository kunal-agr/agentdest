import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  conversations,
  messages,
  type ConversationRow,
  type MessageRow,
  type MessageRunMetadata,
} from "@/db/schema";

export interface AppendMessageInput {
  id?: string;
  role: "user" | "assistant";
  parts: unknown[];
  metadata?: MessageRunMetadata | null;
}

export type AppendUserMessageIfIdleResult =
  | { status: "inserted"; message: MessageRow }
  | { status: "not_found" }
  | { status: "busy" };

export interface ConversationRepository {
  create(userId: string, data: { title?: string | null }): Promise<ConversationRow>;
  findMany(
    userId: string,
    options: { limit: number; offset: number },
  ): Promise<ConversationRow[]>;
  findById(userId: string, id: string): Promise<ConversationRow | null>;
  findMessages(userId: string, conversationId: string): Promise<MessageRow[]>;
  findRecentMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<MessageRow[]>;
  rename(userId: string, id: string, title: string): Promise<ConversationRow | null>;
  delete(userId: string, id: string): Promise<boolean>;
  appendMessage(
    userId: string,
    conversationId: string,
    message: AppendMessageInput,
  ): Promise<MessageRow | null>;
  appendUserMessageIfIdle(
    userId: string,
    conversationId: string,
    parts: unknown[],
    options: { staleAfterMs: number; now: Date },
  ): Promise<AppendUserMessageIfIdleResult>;
}

export class DrizzleConversationRepository implements ConversationRepository {
  async create(userId: string, data: { title?: string | null }): Promise<ConversationRow> {
    const db = getDb();
    const [row] = await db
      .insert(conversations)
      .values({
        userId,
        title: data.title ?? null,
      })
      .returning();
    return row!;
  }

  async findMany(
    userId: string,
    options: { limit: number; offset: number },
  ): Promise<ConversationRow[]> {
    const db = getDb();
    return db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, userId))
      .orderBy(desc(conversations.updatedAt), desc(conversations.createdAt), desc(conversations.id))
      .limit(options.limit)
      .offset(options.offset);
  }

  async findById(userId: string, id: string): Promise<ConversationRow | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
    return row ?? null;
  }

  async findMessages(userId: string, conversationId: string): Promise<MessageRow[]> {
    const db = getDb();
    const rows = await db
      .select({ message: messages })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(and(eq(messages.conversationId, conversationId), eq(conversations.userId, userId)))
      .orderBy(asc(messages.createdAt), asc(messages.id));
    return rows.map((row) => row.message);
  }

  async findRecentMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<MessageRow[]> {
    if (limit <= 0) return [];
    const db = getDb();
    const rows = await db
      .select({ message: messages })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(and(eq(messages.conversationId, conversationId), eq(conversations.userId, userId)))
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(limit);
    return rows.map((row) => row.message).reverse();
  }

  async rename(userId: string, id: string, title: string): Promise<ConversationRow | null> {
    const db = getDb();
    const [row] = await db
      .update(conversations)
      .set({
        title,
        updatedAt: new Date(),
      })
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
      .returning();
    return row ?? null;
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const db = getDb();
    const deleted = await db
      .delete(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
      .returning({ id: conversations.id });
    return deleted.length > 0;
  }

  async appendMessage(
    userId: string,
    conversationId: string,
    message: AppendMessageInput,
  ): Promise<MessageRow | null> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [updated] = await tx
        .update(conversations)
        .set({ updatedAt: new Date() })
        .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
        .returning({ id: conversations.id });

      if (!updated) {
        return null;
      }

      const [inserted] = await tx
        .insert(messages)
        .values({
          ...(message.id ? { id: message.id } : {}),
          conversationId,
          role: message.role,
          parts: message.parts,
          metadata: message.metadata ?? null,
        })
        .returning();

      return inserted ?? null;
    });
  }

  async appendUserMessageIfIdle(
    userId: string,
    conversationId: string,
    parts: unknown[],
    options: { staleAfterMs: number; now: Date },
  ): Promise<AppendUserMessageIfIdleResult> {
    const db = getDb();
    return db.transaction(async (tx) => {
      // Transaction-scoped lock: safe with Supabase Transaction Pooler (6543) and auto-releases on commit/rollback.
      const lockKey = `${userId}:${conversationId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

      const [conversation] = await tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)));

      if (!conversation) {
        return { status: "not_found" as const };
      }

      const [latest] = await tx
        .select({ role: messages.role, createdAt: messages.createdAt })
        .from(messages)
        .where(eq(messages.conversationId, conversationId))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(1);

      if (
        latest &&
        latest.role === "user" &&
        options.now.getTime() - latest.createdAt.getTime() < options.staleAfterMs
      ) {
        return { status: "busy" as const };
      }

      await tx
        .update(conversations)
        .set({ updatedAt: options.now })
        .where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)));

      const [inserted] = await tx
        .insert(messages)
        .values({
          conversationId,
          role: "user",
          parts,
          metadata: null,
        })
        .returning();

      return { status: "inserted" as const, message: inserted! };
    });
  }
}

export const conversationRepository: ConversationRepository = new DrizzleConversationRepository();
