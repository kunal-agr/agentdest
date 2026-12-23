import { z } from "zod";
import { conversationIdSchema } from "@/validation/conversation.schema";

export const MAX_CHAT_MESSAGE_LENGTH = 4000;
export const MAX_PARTS_PER_MESSAGE = 20;

export const chatTextPartSchema = z.object({
  type: z.literal("text"),
  text: z.string().min(1, "Message text cannot be empty.").max(MAX_CHAT_MESSAGE_LENGTH),
  state: z.enum(["streaming", "done"]).optional(),
});

export const userChatMessageSchema = z
  .object({
    id: z.string().min(1).max(200).optional(),
    role: z.literal("user"),
    parts: z
      .array(chatTextPartSchema)
      .min(1, "Message must contain at least one text part.")
      .max(MAX_PARTS_PER_MESSAGE),
  })
  .superRefine((message, ctx) => {
    const totalLength = message.parts.reduce((sum, part) => sum + part.text.length, 0);
    if (totalLength > MAX_CHAT_MESSAGE_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Message text must be at most ${MAX_CHAT_MESSAGE_LENGTH} characters.`,
        path: ["parts"],
      });
    }
  })
  .transform((message) => ({
    ...(message.id !== undefined ? { id: message.id } : {}),
    role: "user" as const,
    parts: message.parts.map((part) => ({
      type: "text" as const,
      text: part.text,
    })),
  }));

/**
 * POST /api/chat request contract (Phase 5a):
 * Only accepts an optional conversationId and the NEW user message.
 * Strict object rejects client-sent `messages` / assistant history / `userId`.
 */
export const chatRequestSchema = z.strictObject({
  conversationId: conversationIdSchema.optional(),
  message: userChatMessageSchema,
});

export type ChatTextPart = { type: "text"; text: string };
export type UserChatMessageInput = z.output<typeof userChatMessageSchema>;
export type ChatRequestInput = z.output<typeof chatRequestSchema>;
