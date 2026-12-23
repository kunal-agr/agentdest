# ADR 0001: Use `pending_actions` instead of AI SDK tool approval

- **Status:** Accepted (Phase 6a)
- **Context:** SRS decision D-2 asks us to revisit Vercel AI SDK's built-in tool approval mechanism as an alternative to our own `pending_actions` PostgreSQL table for destructive task deletions (`DELETE_TASK`, `BULK_DELETE_TASKS`).

## Comparison

| Concern | `pending_actions` table (current design) | AI SDK v7 tool approval |
|---|---|---|
| Enforcement boundary | Separate REST endpoints (`POST /api/confirmations/:id/{confirm,cancel}`) outside `/api/chat`; model cannot invoke them | Coupled to the chat stream and `useChat` approval callbacks |
| Expiry & single-use | Enforced atomically in PostgreSQL (`UPDATE ... WHERE status = 'PENDING' AND expires_at > now() RETURNING *`) | Requires custom server-side tracking anyway |
| Concurrent double-click | Guarded by one DB transaction + conditional `UPDATE` | Easy to double-execute if not backed by a DB lock |
| Page reload / multi-device | `GET /api/confirmations/:id` returns real status (`PENDING`, `CONFIRMED`, `CANCELLED`, `EXPIRED`) | Approval state is tied to client message history |
| User binding & pending cap | Queries always scoped by `user_id`; capped at 20 `PENDING` actions per user | Requires additional server enforcement |
| SDK upgrade resilience | Zero dependency on AI SDK approval APIs across major versions | Coupled to evolving AI SDK v7+ approval wire format |

## Decision

Keep our own `pending_actions` PostgreSQL table and dedicated `/api/confirmations/:id` endpoints. Do **not** switch to AI SDK tool approval.

## Consequences

- Slightly more code (`confirmation.repository.ts`, `confirmation.service.ts`, 3 thin API routes, `ConfirmationCard`).
- Stronger, auditable security boundary that survives reloads, concurrent clicks, prompt injection, and future AI SDK upgrades.
- Follow-up chat messages posted after Confirm/Cancel are treated as user-typed text (not trusted system state); the `pending_actions` row and card state remain the sole source of truth.
