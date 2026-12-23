/**
 * Server-constructed execution context passed to tool factories.
 * `userId` always comes from the server session and is never a tool argument (FR-AGENT-007).
 */
export interface AgentContext {
  userId: string;
  conversationId?: string;
  now: Date;
  timezone: string;
}
