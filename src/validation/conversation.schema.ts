import { z } from "zod";

export const DEFAULT_CONVERSATION_LIST_LIMIT = 50;
export const MAX_CONVERSATION_LIST_LIMIT = 100;
export const MAX_CONVERSATION_TITLE_LENGTH = 200;

export const conversationIdSchema = z.uuid("Invalid conversation id.");

export const conversationTitleSchema = z
  .string()
  .trim()
  .min(1, "Title is required.")
  .max(
    MAX_CONVERSATION_TITLE_LENGTH,
    `Title must be at most ${MAX_CONVERSATION_TITLE_LENGTH} characters.`,
  );

export const createConversationSchema = z.object({
  title: conversationTitleSchema.optional(),
});

export const renameConversationSchema = z.object({
  title: conversationTitleSchema,
});

export const listConversationsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1.")
    .max(MAX_CONVERSATION_LIST_LIMIT, `Limit must be at most ${MAX_CONVERSATION_LIST_LIMIT}.`)
    .default(DEFAULT_CONVERSATION_LIST_LIMIT),
  offset: z.coerce.number().int().min(0, "Offset must be 0 or greater.").default(0),
});

export type CreateConversationInput = z.input<typeof createConversationSchema>;
export type RenameConversationInput = z.input<typeof renameConversationSchema>;
export type ListConversationsQueryInput = z.input<typeof listConversationsQuerySchema>;
