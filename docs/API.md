# REST API Reference

Generated from the Phase 1a endpoints (`src/app/api/tasks/**` and `src/app/api/health/route.ts`).

All task endpoints scope queries by the server-side `userId` from `getCurrentUserId()` (`FR-TASK-010`). From Phase 1.5 this reads the Auth.js database session; unauthenticated requests return `401 UNAUTHORIZED`.

## Common conventions

### Task object (`TaskDto`)

```json
{
  "id": "11111111-1111-4111-8111-111111111111",
  "title": "Buy groceries",
  "description": "Milk and eggs",
  "completed": false,
  "dueDate": "2026-12-23T17:00:00.000Z",
  "priority": "HIGH",
  "createdAt": "2026-12-22T12:00:00.000Z",
  "updatedAt": "2026-12-22T12:00:00.000Z"
}
```

- `userId` is intentionally omitted from API responses; ownership is enforced server-side.
- Dates are stored in UTC (`timestamptz`) and serialized as ISO 8601 strings.
- `priority` is one of `"LOW"`, `"MEDIUM"`, `"HIGH"` (default `"MEDIUM"`).
- `description` and `dueDate` are nullable.

### Error envelope (`FR-TASK-009`)

All errors return a consistent JSON shape with an `x-request-id` response header:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": {
      "title": ["Title is required."]
    }
  }
}
```

| Error code | HTTP status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | `400` | Invalid JSON, invalid query/body fields, empty PATCH body, or invalid UUID `:id` |
| `UNAUTHORIZED` | `401` | Missing or invalid session (enforced from Phase 1.5) |
| `NOT_FOUND` | `404` | Task does not exist or belongs to another user |
| `CONFLICT` | `409` | Conflict with current resource state |
| `RATE_LIMITED` | `429` | Rate limit exceeded (Phase 1.5, `/api/chat` only) |
| `MODEL_UNAVAILABLE` | `503` | AI provider temporarily unavailable (Phase 2+) |
| `INTERNAL` | `500` | Unexpected server error (stack traces and DB errors are never returned) |

> **Invalid UUID vs missing/foreign id:**
> - Passing a malformed UUID such as `/api/tasks/not-a-uuid` returns **`400 VALIDATION_ERROR`**.
> - Passing a valid UUID that does not exist or belongs to another user returns **`404 NOT_FOUND`**.

---

## Endpoints

### `GET /api/health`

Returns application and database connectivity status.

- **200 OK** when DB is reachable.

---

### `GET /api/tasks`

Lists tasks owned by the current user (`FR-TASK-002`, `FR-TASK-007`).

#### Query parameters

| Param | Type | Default | Description |
|---|---|---|---|
| `status` | `"all" \| "pending" \| "completed"` | `"all"` | Filter by completion state |
| `priority` | `"LOW" \| "MEDIUM" \| "HIGH"` | — | Filter by priority |
| `dueBefore` | ISO 8601 datetime (with offset) | — | Tasks with `dueDate <= dueBefore` |
| `dueAfter` | ISO 8601 datetime (with offset) | — | Tasks with `dueDate >= dueAfter` |
| `q` | string (max 200) | — | Case-insensitive literal substring search on `title` and `description` (`%`, `_`, and `\` are escaped) |
| `sortBy` | `"dueDate" \| "priority" \| "createdAt"` | `"createdAt"` | Sort field. `priority` sorts `LOW < MEDIUM < HIGH`. `dueDate` always places `null` due dates last (`NULLS LAST`). |
| `sortOrder` | `"asc" \| "desc"` | `"desc"` | Sort direction |
| `limit` | integer `1..100` | — | Maximum number of tasks to return |

#### Response

- **200 OK**: `{ "tasks": TaskDto[] }`
- **400 `VALIDATION_ERROR`**: Invalid query parameters

---

### `POST /api/tasks`

Creates a new task (`FR-TASK-001`, `FR-TASK-008`).

#### Request body

| Field | Type | Required | Constraints |
|---|---|---|---|
| `title` | string | Yes | Trimmed, `1..200` chars |
| `description` | string \| null | No | Max `2000` chars |
| `dueDate` | ISO 8601 datetime (with offset) \| null | No | Valid ISO 8601 string with timezone offset |
| `priority` | `"LOW" \| "MEDIUM" \| "HIGH"` | No | Defaults to `"MEDIUM"` |

#### Response

- **201 Created**: `{ "task": TaskDto }` (`completed` is `false`, `createdAt` and `updatedAt` are set)
- **400 `VALIDATION_ERROR`**: Invalid JSON or invalid fields (with `details`)

---

### `GET /api/tasks/:id`

Returns a single task owned by the current user (`FR-TASK-003`).

#### Response

- **200 OK**: `{ "task": TaskDto }`
- **400 `VALIDATION_ERROR`**: `:id` is not a valid UUID
- **404 `NOT_FOUND`**: Task does not exist or belongs to another user

---

### `PATCH /api/tasks/:id`

Partially updates a task owned by the current user (`FR-TASK-004`). Only supplied fields are changed, and `updatedAt` is updated explicitly on every update.

#### Request body

At least one of the following fields is required (an empty body returns `400 VALIDATION_ERROR`):

| Field | Type | Constraints |
|---|---|---|
| `title` | string | Trimmed, `1..200` chars |
| `description` | string \| null | Max `2000` chars |
| `dueDate` | ISO 8601 datetime (with offset) \| null | Valid ISO 8601 string with timezone offset, or `null` to clear |
| `priority` | `"LOW" \| "MEDIUM" \| "HIGH"` | Enum value |
| `completed` | boolean | Completion flag |

#### Response

- **200 OK**: `{ "task": TaskDto }`
- **400 `VALIDATION_ERROR`**: Invalid UUID, invalid JSON, invalid fields, or empty body
- **404 `NOT_FOUND`**: Task does not exist or belongs to another user

---

### `DELETE /api/tasks/:id`

Deletes a single task owned by the current user (`FR-TASK-005`).

#### Response

- **204 No Content**
- **400 `VALIDATION_ERROR`**: `:id` is not a valid UUID
- **404 `NOT_FOUND`**: Task does not exist or belongs to another user

---

### `POST /api/tasks/:id/complete`

Marks a task completed (`FR-TASK-006`). This operation is idempotent — calling it on an already completed task still returns `200 OK` with `completed: true` and updates `updatedAt`.

#### Response

- **200 OK**: `{ "task": TaskDto }`
- **400 `VALIDATION_ERROR`**: `:id` is not a valid UUID
- **404 `NOT_FOUND`**: Task does not exist or belongs to another user

---

## Service-only bulk operations (not exposed as REST routes)

The following `TaskService` methods exist for internal/agent use and run inside a single PostgreSQL transaction (`FR-TOOL-005`, `FR-TOOL-006`, max 50 items per call):

- `taskService.bulkCreate(userId, { items })`
- `taskService.bulkUpdate(userId, { items })` (rolls back the entire transaction if any task id is missing or belongs to another user)
- `taskService.bulkDelete(userId, { ids })`

> **Safety note (`FR-TOOL-007`):** No REST route or agent tool may call `TaskService.bulkDelete` directly. Only the Phase 6 `ConfirmationService` will invoke it after explicit user confirmation via the pending-action flow.
