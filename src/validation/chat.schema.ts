import { z } from "zod";

export const MAX_CHAT_MESSAGES = 100;
export const MAX_CHAT_MESSAGE_LENGTH = 4000;
export const MAX_ASSISTANT_MESSAGE_LENGTH = 16_000;
export const MAX_PARTS_PER_MESSAGE = 20;
export const MAX_ASSISTANT_PARTS = 50;

export const chatTextPartSchema = z.object({
  type: z.literal("text"),
  text: z.string().min(1, "Message text cannot be empty.").max(MAX_CHAT_MESSAGE_LENGTH),
  state: z.enum(["streaming", "done"]).optional(),
});

const userChatMessageSchema = z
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

const assistantChatMessageSchema = z
  .object({
    // AI SDK v7 UIMessage streams may emit an empty string id when none is generated.
    id: z.string().max(200).optional(),
    role: z.literal("assistant"),
    // Real AI SDK v7 UIMessages include non-text parts (e.g. step-start, reasoning).
    // Accept them here and strip everything except text parts server-side.
    parts: z.array(z.looseObject({ type: z.string() })).max(MAX_ASSISTANT_PARTS),
  })
  .transform((message) => {
    let remaining = MAX_ASSISTANT_MESSAGE_LENGTH;
    const textParts: Array<{ type: "text"; text: string }> = [];

    for (const part of message.parts) {
      if (part.type !== "text" || typeof part.text !== "string") {
        continue;
      }
      if (part.text.length === 0 || remaining <= 0) {
        continue;
      }
      const sliced = part.text.slice(0, remaining);
      remaining -= sliced.length;
      textParts.push({ type: "text", text: sliced });
    }

    return {
      ...(message.id ? { id: message.id } : {}),
      role: "assistant" as const,
      parts: textParts,
    };
  });

export const chatMessageSchema = z.discriminatedUnion("role", [
  userChatMessageSchema,
  assistantChatMessageSchema,
]);

export const chatRequestSchema = z
  .object({
    id: z.string().max(200).optional(),
    trigger: z.string().max(64).optional(),
    messageId: z.string().max(200).optional(),
    messages: z
      .array(chatMessageSchema)
      .min(1, "At least one message is required.")
      .max(MAX_CHAT_MESSAGES, `At most ${MAX_CHAT_MESSAGES} messages are allowed per request.`),
  })
  .superRefine((body, ctx) => {
    const lastMessage = body.messages[body.messages.length - 1];
    if (lastMessage && lastMessage.role !== "user") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "The last message must have role 'user'.",
        path: ["messages"],
      });
    }
  })
  .transform((body) => ({
    ...body,
    // Drop assistant messages that ended up with no text parts after sanitization.
    messages: body.messages.filter((message) => message.role === "user" || message.parts.length > 0),
  }));

export type ChatTextPart = { type: "text"; text: string };
export type ChatMessageInput = z.output<typeof chatMessageSchema>;
export type ChatRequestInput = z.output<typeof chatRequestSchema>;
