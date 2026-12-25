import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";

export const taskPriorityEnum = pgEnum("task_priority", ["LOW", "MEDIUM", "HIGH"]);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // No FK to users.id yet so legacy 'local-user' rows and repo tests stay valid (see TECHNICAL_DEPTH.md).
    userId: text("user_id").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    completed: boolean("completed").notNull().default(false),
    dueDate: timestamp("due_date", { withTimezone: true }),
    priority: taskPriorityEnum("priority").notNull().default("MEDIUM"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("tasks_user_id_completed_idx").on(table.userId, table.completed),
    index("tasks_user_id_due_date_idx").on(table.userId, table.dueDate),
  ],
);

export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { mode: "date", withTimezone: true }),
  image: text("image"),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (account) => [
    primaryKey({
      columns: [account.provider, account.providerAccountId],
    }),
  ],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date", withTimezone: true }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date", withTimezone: true }).notNull(),
  },
  (verificationToken) => [
    primaryKey({
      columns: [verificationToken.identifier, verificationToken.token],
    }),
  ],
);

export const chatUsageEvents = pgTable(
  "chat_usage_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chat_usage_events_user_id_created_at_idx").on(table.userId, table.createdAt)],
);

export const messageRoleEnum = pgEnum("message_role", ["user", "assistant"]);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").notNull(),
    title: varchar("title", { length: 200 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("conversations_user_id_updated_at_idx").on(table.userId, table.updatedAt.desc()),
  ],
);

export interface MessageRunMetadata {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  stepCount: number;
  stoppedByStepLimit: boolean;
  historyMessagesSent: number;
  durationMs: number;
  errorCode?: string;
  mutatingToolsExecuted?: number;
}

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: messageRoleEnum("role").notNull(),
    parts: jsonb("parts").$type<unknown[]>().notNull(),
    metadata: jsonb("metadata").$type<MessageRunMetadata | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("messages_conversation_id_created_at_idx").on(table.conversationId, table.createdAt)],
);

export const pendingActionStatusEnum = pgEnum("pending_action_status", [
  "PENDING",
  "CONFIRMED",
  "CANCELLED",
  "EXPIRED",
  "STALE",
]);

export type PendingActionType = "DELETE_TASK" | "BULK_DELETE_TASKS";

export interface DeleteTaskPendingPayload {
  taskId: string;
  title: string;
  dueDate?: string | null;
  completed?: boolean;
  updatedAt?: string;
}

export interface BulkDeleteTasksPendingItem {
  id: string;
  title: string;
  dueDate?: string | null;
  completed?: boolean;
  updatedAt?: string;
}

export interface BulkDeleteTasksPendingPayload {
  items: BulkDeleteTasksPendingItem[];
}

export type PendingActionPayload = DeleteTaskPendingPayload | BulkDeleteTasksPendingPayload;

export const pendingActions = pgTable(
  "pending_actions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").notNull(),
    conversationId: uuid("conversation_id"),
    actionType: text("action_type").$type<PendingActionType>().notNull(),
    payload: jsonb("payload").$type<PendingActionPayload>().notNull(),
    status: pendingActionStatusEnum("status").notNull().default("PENDING"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [index("pending_actions_user_id_status_idx").on(table.userId, table.status)],
);

export const toolCallStatusEnum = pgEnum("tool_call_status", ["success", "error"]);

export const toolCallLogs = pgTable(
  "tool_call_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").notNull(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    stepIndex: integer("step_index").notNull(),
    toolName: text("tool_name").notNull(),
    arguments: jsonb("arguments").$type<unknown>().notNull(),
    result: jsonb("result").$type<unknown>().notNull(),
    status: toolCallStatusEnum("status").notNull(),
    durationMs: integer("duration_ms").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("tool_call_logs_message_id_step_index_idx").on(table.messageId, table.stepIndex),
    index("tool_call_logs_user_id_created_at_idx").on(table.userId, table.createdAt),
  ],
);

export type TaskRow = typeof tasks.$inferSelect;
export type NewTaskRow = typeof tasks.$inferInsert;
export type UserRow = typeof users.$inferSelect;
export type ChatUsageEventRow = typeof chatUsageEvents.$inferSelect;
export type ConversationRow = typeof conversations.$inferSelect;
export type NewConversationRow = typeof conversations.$inferInsert;
export type MessageRow = typeof messages.$inferSelect;
export type NewMessageRow = typeof messages.$inferInsert;
export type PendingActionRow = typeof pendingActions.$inferSelect;
export type NewPendingActionRow = typeof pendingActions.$inferInsert;
export type ToolCallLogRow = typeof toolCallLogs.$inferSelect;
export type NewToolCallLogRow = typeof toolCallLogs.$inferInsert;
