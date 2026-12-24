import type { ConversationRow, MessageRow, MessageRunMetadata } from "@/db/schema";
import { ConflictError, NotFoundError } from "@/lib/errors";
import {
  conversationRepository,
  type ConversationRepository,
} from "@/repositories/conversation.repository";
import {
  conversationIdSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  renameConversationSchema,
  type CreateConversationInput,
  type ListConversationsQueryInput,
  type RenameConversationInput,
} from "@/validation/conversation.schema";

export const AUTO_TITLE_MAX_LENGTH = 80;

export interface ConversationDto {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  parts: unknown[];
  createdAt: string;
}

export interface ConversationWithMessagesDto extends ConversationDto {
  messages: MessageDto[];
}

function toConversationDto(row: ConversationRow): ConversationDto {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMessageDto(row: MessageRow): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role,
    parts: Array.isArray(row.parts) ? row.parts : [],
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Derives a compact conversation title from the first user message without an extra model call.
 */
export function deriveTitleFromMessage(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length === 0) {
    return "New conversation";
  }
  if (normalized.length <= AUTO_TITLE_MAX_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, AUTO_TITLE_MAX_LENGTH - 1).trimEnd()}…`;
}

export function extractTextFromParts(parts: ReadonlyArray<unknown>): string {
  const chunks: string[] = [];
  for (const part of parts) {
    if (
      typeof part === "object" &&
      part !== null &&
      "type" in part &&
      (part as { type: unknown }).type === "text" &&
      "text" in part &&
      typeof (part as { text: unknown }).text === "string"
    ) {
      chunks.push((part as { text: string }).text);
    }
  }
  return chunks.join(" ");
}

function isCompletedToolPart(part: Record<string, unknown>): boolean {
  const type = part.type;
  const isToolType =
    (typeof type === "string" && type.startsWith("tool-")) || type === "dynamic-tool";
  if (!isToolType) return false;
  if (typeof part.toolCallId !== "string" || part.toolCallId.length === 0) return false;

  if (part.state === "output-available") {
    return "output" in part && part.output !== undefined;
  }
  if (part.state === "output-error") {
    return true;
  }
  return false;
}

/**
 * Keeps only text parts and *complete* (paired call+result) tool parts so persisted
 * histories never hand an orphaned tool call or dangling stream state to the model.
 */
export function sanitizeMessagePartsForModel(
  role: "user" | "assistant",
  parts: ReadonlyArray<unknown>,
): unknown[] {
  const result: unknown[] = [];

  for (const part of parts) {
    if (typeof part !== "object" || part === null) continue;
    const record = part as Record<string, unknown>;

    if (record.type === "text" && typeof record.text === "string" && record.text.length > 0) {
      result.push({ type: "text", text: record.text });
      continue;
    }

    if (role === "assistant" && isCompletedToolPart(record)) {
      result.push(record);
    }
  }

  return result;
}

/**
 * Safely trims persisted conversation history to at most `maxMessages` turns:
 * 1. Strips incomplete/unpaired tool parts inside every message.
 * 2. Drops assistant messages that became empty after sanitization.
 * 3. Slices the last `maxMessages` entries.
 * 4. Drops any leading assistant messages so the window starts cleanly on a user turn
 *    and never begins mid-exchange or splits a tool call from its result.
 */
export function trimMessagesSafely<T extends { role: "user" | "assistant"; parts: unknown[] }>(
  messages: ReadonlyArray<T>,
  maxMessages: number,
): T[] {
  if (maxMessages <= 0 || messages.length === 0) return [];

  const sanitized: T[] = [];
  for (const msg of messages) {
    const cleanParts = sanitizeMessagePartsForModel(msg.role, msg.parts);
    if (msg.role === "assistant" && cleanParts.length === 0) {
      continue;
    }
    if (msg.role === "user" && cleanParts.length === 0) {
      continue;
    }
    sanitized.push({
      ...msg,
      parts: cleanParts,
    });
  }

  let window = sanitized.slice(-maxMessages);

  // Drop leading assistant turns so the model always sees a clean user -> assistant boundary.
  const firstUserIndex = window.findIndex((msg) => msg.role === "user");
  if (firstUserIndex === -1) {
    return [];
  }
  if (firstUserIndex > 0) {
    window = window.slice(firstUserIndex);
  }

  return window;
}

/** Slightly above /api/chat maxDuration (60s) so crashed requests self-heal without blocking retries. */
export const CHAT_IN_FLIGHT_STALE_MS = 65_000;

export class ConversationService {
  constructor(private readonly repo: ConversationRepository) {}

  async create(userId: string, input: CreateConversationInput = {}): Promise<ConversationDto> {
    const parsed = createConversationSchema.parse(input);
    const row = await this.repo.create(userId, { title: parsed.title ?? null });
    return toConversationDto(row);
  }

  async list(
    userId: string,
    query: ListConversationsQueryInput = {},
  ): Promise<ConversationDto[]> {
    const parsed = listConversationsQuerySchema.parse(query);
    const rows = await this.repo.findMany(userId, {
      limit: parsed.limit,
      offset: parsed.offset,
    });
    return rows.map(toConversationDto);
  }

  async getById(userId: string, id: string): Promise<ConversationWithMessagesDto> {
    const validId = conversationIdSchema.parse(id);
    const row = await this.repo.findById(userId, validId);
    if (!row) {
      throw new NotFoundError("Conversation not found.");
    }
    const messageRows = await this.repo.findMessages(userId, validId);
    return {
      ...toConversationDto(row),
      messages: messageRows.map(toMessageDto),
    };
  }

  async rename(
    userId: string,
    id: string,
    input: RenameConversationInput,
  ): Promise<ConversationDto> {
    const validId = conversationIdSchema.parse(id);
    const parsed = renameConversationSchema.parse(input);
    const updated = await this.repo.rename(userId, validId, parsed.title);
    if (!updated) {
      throw new NotFoundError("Conversation not found.");
    }
    return toConversationDto(updated);
  }

  async delete(userId: string, id: string): Promise<void> {
    const validId = conversationIdSchema.parse(id);
    const deleted = await this.repo.delete(userId, validId);
    if (!deleted) {
      throw new NotFoundError("Conversation not found.");
    }
  }

  async ensureConversation(
    userId: string,
    conversationId: string | undefined,
    firstUserMessageText: string,
  ): Promise<ConversationDto> {
    if (conversationId !== undefined) {
      const validId = conversationIdSchema.parse(conversationId);
      const existing = await this.repo.findById(userId, validId);
      if (!existing) {
        throw new NotFoundError("Conversation not found.");
      }
      return toConversationDto(existing);
    }

    const row = await this.repo.create(userId, {
      title: deriveTitleFromMessage(firstUserMessageText),
    });
    return toConversationDto(row);
  }

  async getHistoryForModel(
    userId: string,
    conversationId: string,
    maxMessages: number,
  ): Promise<MessageDto[]> {
    const validId = conversationIdSchema.parse(conversationId);
    // Fetch a small buffer so dropping a leading orphan assistant turn still preserves context.
    const fetchLimit = maxMessages > 0 ? maxMessages + 4 : 0;
    const rows = await this.repo.findRecentMessages(userId, validId, fetchLimit);
    return trimMessagesSafely(rows.map(toMessageDto), maxMessages);
  }

  async appendUserMessage(
    userId: string,
    conversationId: string,
    parts: unknown[],
  ): Promise<MessageDto> {
    const validId = conversationIdSchema.parse(conversationId);
    const inserted = await this.repo.appendMessage(userId, validId, {
      role: "user",
      parts,
    });
    if (!inserted) {
      throw new NotFoundError("Conversation not found.");
    }
    return toMessageDto(inserted);
  }

  async appendUserMessageIfIdle(
    userId: string,
    conversationId: string,
    parts: unknown[],
    options?: { staleAfterMs?: number; now?: Date },
  ): Promise<MessageDto> {
    const validId = conversationIdSchema.parse(conversationId);
    const result = await this.repo.appendUserMessageIfIdle(userId, validId, parts, {
      staleAfterMs: options?.staleAfterMs ?? CHAT_IN_FLIGHT_STALE_MS,
      now: options?.now ?? new Date(),
    });
    if (result.status === "not_found") {
      throw new NotFoundError("Conversation not found.");
    }
    if (result.status === "busy") {
      throw new ConflictError(
        "A response is already in progress for this conversation. Please wait a moment and try again.",
      );
    }
    return toMessageDto(result.message);
  }

  async appendAssistantMessage(
    userId: string,
    conversationId: string,
    parts: unknown[],
    options?: { id?: string; metadata?: MessageRunMetadata | null },
  ): Promise<MessageDto> {
    const validId = conversationIdSchema.parse(conversationId);
    const inserted = await this.repo.appendMessage(userId, validId, {
      ...(options?.id ? { id: options.id } : {}),
      role: "assistant",
      parts,
      metadata: options?.metadata ?? null,
    });
    if (!inserted) {
      throw new NotFoundError("Conversation not found.");
    }
    return toMessageDto(inserted);
  }
}

export const conversationService = new ConversationService(conversationRepository);
