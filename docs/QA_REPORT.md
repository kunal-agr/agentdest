# QA Report

- **Date:** 2026-12-24
- **Scope:** Local app at `http://localhost:3000` (desktop `1366×768` / tablet `768×1024` / landscape `800×360` plus mobile `360×800`, `360×400`, and `390×844` in Light and Dark themes)
- **Mode:** Report only (`14 / 25` Agent-mode messages used; all QA-created tasks and conversations deleted at the end; browser signed out at `/login`)

## Status Table

| ID | Severity | Area | Status | Batch |
|---|---|---|---|---|
| QA-01 | High | Agent mode / Chat Send (`double-click` duplicates) | Fixed | A |
| QA-04 | Medium | Classic mode / Quick Add `Add` (`double-click` duplicates) | Fixed | A |
| QA-05 | Medium | Agent mode / `ConfirmationCard` Cancel triggers redundant `cancelPendingAction` | Fixed | A |
| QA-07 | Low–Medium | Classic mode / `Delete task` confirmation (`double-click` duplicate `DELETE`) | Fixed | A |
| QA-08 | Low–Medium | Agent mode / Outer `ToolCallCard` header stuck on `Waiting for confirmation` | Fixed | A |
| QA-02 | High | Header / `ModeToggle` clipping at `360px` | Fixed | B |
| QA-03 | High | Classic mode / `Create task` modal overflow at `360×400` | Fixed | B |
| QA-06 | Medium | Classic & Agent / Mobile touch targets smaller than `44×44px` | Fixed | B |
| QA-09 | Low–Medium | Classic mode / Filter chip scrollbar and clipped `High` chip at `360px` | Fixed | B |
| QA-13 (UI) | Low | Agent mode / `ToolCallCard` truncation & chat right-edge gutter at `360px` | Fixed | B |
| QA-10 | Low | Assets / Missing `/favicon.ico` (`404`) | Fixed | C |
| QA-11 | Low | Classic mode / Un-debounced search input | Fixed | C |
| QA-12 | Low | Classic mode / `Any date` does not restore `status=all` | Fixed | C |
| QA-13 (non-UI) | Low | Agent mode / Text direction, 4100-char edge case, stale live region, StrictMode abort noise | Open | Later |
| QA-14 | Observation | Agent mode / Token usage and >5s responses on multi-step turns | Open | Later |
| QA-15 | Low | Agent mode / Replayed tool-call parts lack `thoughtSignature` (AI SDK warning) | Open | Later |
| QA-16 | Low–Medium | Agent mode / Provider HTTP `429` / `503` / timeout handling in chat | Fixed | D |
| QA-17 | High | Agent mode / Switching conversations mid-stream aborts response | Fixed | Later |
| QA-18 | Low | Agent mode / Crossing desktop↔mobile breakpoint resets view to empty New chat | Open | Later |
| Brand wordmark | — | Header/title spelling (`AgentDest`) | Open | Ignored |
| Next.js Dev badge | — | Floating dev-only `N` badge overlap at `360px` / `390px` | Open | Ignored |

---

## Bugs & Findings (Full Details)

### `QA-01` — High — Agent mode / Chat Send (`double-click` duplicates conversations, messages, and tool actions)
- **Batch:** A
- **Steps to reproduce:**
  1. In Agent mode, click **New chat**.
  2. Type `"QA-Conv2 remember the word mango"`.
  3. Rapidly double-click **Send message**.
- **Expected:** 1 `POST /api/chat`, 1 conversation created, 1 user bubble, 1 assistant reply.
- **Actual:** **2 concurrent `POST /api/chat`** (`reqid=356`, `reqid=357`) fired, creating **2 duplicate conversations**, rendering **2 user bubbles + 2 assistant replies** in the same chat log, and executing tool calls twice (creating **2 duplicate `"mango"` tasks**).
- **Evidence:** Network `reqid=356`, `reqid=357` (`POST /api/chat`).
- **Suspected area of code:** `src/components/chat/ChatPanel.tsx` — missing synchronous in-flight ref guard before React disables the Send button on re-render.

### `QA-02` — High — Header / `ModeToggle` clips text and icons at `360px` mobile width
- **Batch:** B
- **Steps to reproduce:**
  1. Emulate `360×800` portrait (Light or Dark theme) and reload `http://localhost:3000/`.
  2. Inspect the top header in both Classic and Agent mode.
- **Expected:** Brand icon, `Classic | Agent` toggle, theme toggle, and account avatar fit cleanly with readable text.
- **Actual:** The `Classic | Agent` pill is squeezed between the logo and the 3-button theme toggle + avatar. In Classic mode, both the icon and `"Classic"` text clip and the active underline is truncated; in Agent mode, `"Agent"` hits the border and `"Classic"` is clipped. At `390×844` it barely fits (~2px margin). Landscape `800×360` and tablet `768×1024` fit cleanly.
- **Suspected area of code:** `src/components/ui/AppHeader.tsx`, `src/components/ui/ModeToggle.tsx`, `src/components/ui/ThemeToggle.tsx` flex sizing below `420px`.

### `QA-03` — High — `Create task` modal overflows off-screen at `360×400` (keyboard-open height)
- **Batch:** B
- **Steps to reproduce:**
  1. At `360×800`, open **New task** (renders nicely as a full-width bottom sheet).
  2. Resize viewport height to `360×400` (simulating an open virtual keyboard with `Title` focused).
- **Expected:** Modal stays within viewport height (`max-h-[...]`), scrolls internally, and keeps `Create task` / `Cancel` reachable without horizontal clipping.
- **Actual:** Both `Create task` and `Cancel` buttons are pushed off-screen below the viewport, and the right edge (including close `×` and input edge) is clipped.
- **Suspected area of code:** `src/components/ui/Dialog.tsx` / `src/components/tasks/TaskFormDialog.tsx`.

### `QA-04` — Medium — Classic mode Quick Add `Add` double-click creates duplicate tasks
- **Batch:** A
- **Steps to reproduce:** Enter `QA-DoubleClick` in Quick Add and click **Add** twice rapidly.
- **Expected:** 1 `POST /api/tasks` and 1 task created.
- **Actual:** **2 concurrent `POST /api/tasks [201]`** fired, creating **2 duplicate `"QA-DoubleClick"` tasks** plus 2 duplicate `GET /api/tasks` refetches.
- **Evidence:** Network `reqid=225`, `reqid=226` (`POST /api/tasks [201]`), `reqid=227`, `reqid=228` (`GET /api/tasks [200]`).
- **Suspected area of code:** `src/components/tasks/QuickAddForm.tsx` — no synchronous ref guard before React disables submit.

### `QA-05` — Medium — Clicking **Cancel** on `ConfirmationCard` triggers a redundant `cancelPendingAction` that renders a red **Failed** card
- **Batch:** A
- **Steps to reproduce:**
  1. Ask the agent `"Delete QA-Bulk3"`.
  2. On the `ConfirmationCard`, click **Cancel**.
- **Expected:** Card updates to `Cancelled` and the follow-up message acknowledges cancellation cleanly without any failed tool call.
- **Actual:** Clicking **Cancel** cancels the action via `POST /api/confirmations/:id/cancel [200]`, then posts the automatic follow-up user message `"Deletion cancelled."`. The model redundantly calls `cancelPendingAction`, which returns **`Failed: This confirmation was already cancelled.`**
- **Suspected area of code:** `src/agent/prompts.ts` (clarify that `"Deletion cancelled."` follow-up means the card is already resolved) and/or `src/lib/confirmations-api.ts` follow-up wording.

### `QA-06` — Medium — Several mobile touch targets appear smaller than `44×44px`
- **Batch:** B
- **Steps to reproduce:** Inspect Classic and Agent views at `360×800` and `390×844`.
- **Expected:** Interactive controls meet comfortable mobile tap-target sizing (~`44×44px` or sufficient hit padding).
- **Actual (visual inspection):** Header theme toggle buttons (~28–32px square), task checkboxes (~20×20px), task Edit/Delete icon buttons (~28–32px), filter chips (~30–32px tall), and compressed `Classic | Agent` buttons (~32px tall) look tight. *(New task, Quick Add, modal actions, drawer New chat, and Send are comfortably sized.)*
- **Suspected area of code:** Header, task row, and filter chip button sizing styles under `src/components/`.

### `QA-07` — Low–Medium — Double-clicking `Delete task` confirmation fires duplicate `DELETE` (`404`)
- **Batch:** A
- **Steps to reproduce:** Open Delete dialog for a task and click **Delete task** twice rapidly.
- **Expected:** 1 `DELETE /api/tasks/:id`.
- **Actual:** **2 `DELETE`** requests sent for the same UUID (`reqid=305 [404]`, `reqid=306 [204]`), logging a console error (`msgid=41`).
- **Evidence:** Console `msgid=41 [error] Failed to load resource: the server responded with a status of 404 (Not Found)`.
- **Suspected area of code:** `src/components/tasks/DeleteConfirmDialog.tsx` — missing synchronous in-flight guard.

### `QA-08` — Low–Medium — Outer `ToolCallCard` header stays stuck on `Waiting for confirmation` after resolution
- **Batch:** A
- **Steps to reproduce:** Trigger any delete confirmation and resolve it via **Cancel**, **Confirm delete**, or replying `"no, don't delete"` (observed on all 3 flows and after page reload).
- **Expected:** Outer card header reflects final state (`Cancelled` / `Confirmed`) instead of staying `Waiting for confirmation`.
- **Actual:** Inner `ConfirmationCard` shows the accurate resolved state (`Cancelled — no tasks were deleted.` / `Confirmed — 1 task deleted.`), while the outer header remains `Delete task · Waiting for confirmation`.
- **Suspected area of code:** `src/components/chat/ToolCallCard.tsx` (derives header badge from persisted `output` stub rather than hydrated confirmation status).

### `QA-09` — Low–Medium — Filter chip strip shows raw horizontal scrollbar and hard-clips `"High"` chip at `360px`
- **Batch:** B
- **Steps to reproduce:** Load Classic mode at `360×800` portrait and look at the filter chip row.
- **Expected:** Clean horizontal scroll with subtle/hidden scrollbar and fade hint.
- **Actual:** Heavy scrollbar overlaps right against the bottom border of `All / Pending / Completed`, and `"High"` is hard-clipped (`"H..."`).
- **Suspected area of code:** `src/components/tasks/TaskFilters.tsx`.

### `QA-10` — Low — Missing `/favicon.ico` returns `404`
- **Batch:** C
- **Steps to reproduce:** Load `http://localhost:3000/login` cleanly.
- **Expected:** Valid favicon served (`200`) or no request.
- **Actual:** `GET http://localhost:3000/favicon.ico [404]` logs console error `msgid=3`.
- **Suspected area of code:** `src/app/` (missing `icon.svg` / `favicon.ico` metadata asset).

### `QA-11` — Low — Un-debounced Classic search sends per-keystroke API requests
- **Batch:** C
- **Steps to reproduce:** Type `zzzzzz-no-match-999` in the Search tasks input.
- **Expected:** Debounced request or aborted superseded fetches.
- **Actual:** Fired **19 separate `GET /api/tasks?q=...`** requests (one per character).
- **Suspected area of code:** `src/components/tasks/TaskFilters.tsx` / `src/components/tasks/TaskWorkspace.tsx`.

### `QA-12` — Low — Clicking `Any date` after a due filter does not restore `status=all`
- **Batch:** C
- **Steps to reproduce:** Click `Overdue` / `Today` / `Upcoming` (which auto-switches status to `pending`), then click `Any date`.
- **Expected (UX):** Either restore previous status or make it clear `Pending` is still filtering completed tasks out.
- **Actual:** `status=pending` remains active (`reqid=269`), hiding completed tasks until the user clicks `All`.
- **Suspected area of code:** `src/components/tasks/TaskFilters.tsx` / `src/components/tasks/TaskWorkspace.tsx`.

### `QA-13` — Low — Agent UI polish & minor issues
- **Batch B (UI parts):**
  - **ToolCallCard truncation (`360px`):** Title truncates to `"Delete t..."` next to `"Waiting for confirmation"`.
    - *Suspected area:* `src/components/chat/ToolCallCard.tsx`.
  - **Chat right-edge gutter (`360px`):** Assistant text (`"QA-Bulk2"`) touches the right-edge overlay scrollbar.
    - *Suspected area:* `src/components/chat/ChatPanel.tsx`.
- **Later (non-UI parts):**
  - **Assistant text direction mismatch:** After `deleteTask`, the model says *"on the confirmation card **below** to proceed"*, while `ConfirmationCard` renders **above** the assistant text.
    - *Suspected area:* `src/agent/prompts.ts`.
  - **Very long chat message (`4100` chars):** Programmatically setting 4100 chars left Send enabled with no visible character counter/warning (textarea enforces `maxLength=4000` for typing; not sent to save tokens).
    - *Suspected area:* `src/components/chat/ChatPanel.tsx`.
  - **Stale live-region announcement:** Switching back to Classic briefly retained `"Task \"QA-Quick Add Edited\" deleted."` from earlier in the session.
    - *Suspected area:* `src/components/tasks/TaskWorkspace.tsx`.
  - **Dev-mode StrictMode abort noise:** 3 aborted duplicate `GET /api/confirmations/:id [net::ERR_ABORTED]` immediately followed by `[200]` (`reqid=334`, `340`, `347`).
    - *Suspected area:* `src/components/chat/ConfirmationCard.tsx`.

### `QA-14` — Observation — High token usage & >5s responses on multi-step turns
- **Batch:** Later
- **Steps to reproduce:** Run single-step (`"hi"`) and multi-step tool turns (bulk create, list pending, delete flows) and inspect the Trace panel and network timing.
- **Expected:** Compact prompt token footprint and responsive latency.
- **Actual:**
  - **Token footprint:** Single-step `"hi"` consumed **`4,711` tokens** (`in 4699 / out 12`); 2-step bulk create consumed **`10,546` tokens** (`in 10477 / out 69`).
  - **Responses >5s:**
    - Bulk create 3 tasks: **`7,066ms`** (Trace: `6,028ms`, `bulkCreateTasks` DB tool `29ms`)
    - List pending tasks: **`5,111ms`**
    - Delete `QA-Bulk3` (list + confirm): **`9,035ms`**
    - Delete `QA-Bulk2`: **`6,061ms`**; reply `"no, don't delete"`: **`5,279ms`**
- **Suspected area of code:** `src/agent/prompts.ts`, tool schemas under `src/agent/tools/`, and persisted history replay (`src/services/conversation.service.ts`).

### `QA-15` — Low — Agent mode / Replayed tool-call parts lack `providerOptions.google.thoughtSignature`
- **Batch:** Later (investigation note only; no code changed yet)
- **Observation:** During multi-turn evals with Gemini, the AI SDK logs a warning that replayed tool-call parts lack `providerOptions.google.thoughtSignature`.
- **Where persisted and replayed:**
  - `src/agent/run-agent.ts` → `AssistantPartsCollector.record()` records `tool-input-available` as `{ type, toolCallId, state, input }` and drops `chunk.providerMetadata`.
  - `src/db/schema.ts` → stored in `messages.parts` (`jsonb`).
  - `src/services/conversation.service.ts` → `sanitizeMessagePartsForModel()` passes completed tool parts straight through (preserving extra keys present on stored parts).
  - `src/agent/run-agent.ts` → `prepareAgentRun()` replays them via `convertToModelMessages(uiMessages)`.
- **SDK availability:**
  - `ai@7.1.18` exposes optional `providerMetadata?: ProviderMetadata` on the `tool-input-available` `UIMessageChunk` (`node_modules/ai/dist/parse-partial-json-BdNqfRQK.d.ts`).
  - `@ai-sdk/google@4.0.148` includes `thoughtSignature` on candidate `functionCall` parts (`node_modules/@ai-sdk/google/dist/index.d.ts`) and reads `providerOptions.google.thoughtSignature` when converting tool calls back to Gemini requests (`dist/index.js`).
- **What a fix would touch:** Capture `providerMetadata` in `AssistantPartsCollector.record()` (in `src/agent/run-agent.ts`), verify `convertToModelMessages()` forwards it as `providerOptions` (or map it to `callProviderMetadata` if required by v7), decide whether to strip it from client-facing responses, and note that synthetic `seedPendingDelete` history in `tests/evals/runner.ts` has no real signature.

### `QA-16` — Low–Medium — Agent mode / Provider HTTP `429` / `503` / timeout handling in chat
- **Batch:** D (`Fixed`)
- **What changed:**
  - Added typed provider error classification & unwrapping in `src/agent/errors.ts` (`PROVIDER_RATE_LIMITED`, `PROVIDER_OVERLOADED`, `PROVIDER_TIMEOUT`, `PROVIDER_UNKNOWN`), walking AI SDK `RetryError.lastError` / `errors[]` / `cause` chains safely without exposing error bodies, stack traces, or secrets.
  - Plain-English user-facing copy matching existing UI tone; typed JSON SSE error payload `{ code, message, retryable, toolsExecuted }` with backward-compatible parsing in `ChatPanel.tsx`.
  - Set SDK `maxRetries: 0` in `src/agent/run-agent.ts` and added **at most 1 controlled server-side retry** for `5xx` (`PROVIDER_OVERLOADED`) only before any chunk or tool call (`elapsed < 10_000ms`, abortable, never on `429`, never after any tool executed).
  - Separated `timeoutSignal.aborted` (`outcome: "error"`, `PROVIDER_TIMEOUT`) from user-clicked Stop (`outcome: "aborted"`, `ABORTED_ASSISTANT_NOTE`).
  - Defined `toolsExecuted` as **mutating tools only** (`createTask`, `updateTask`, `completeTask`, `deleteTask`, `bulkCreateTasks`, `bulkUpdateTasks`, `bulkDeleteTasks`, `cancelPendingAction`). Case (c) writes an honest note listing what actually completed (or that a confirmation card was created and no task was deleted), hides blind Retry in UI, and preserves `toolCallLogs` via recorder fallback. Read-only-only errors keep Retry enabled and never mention actions that did not run.
  - For `PROVIDER_RATE_LIMITED`, Retry is disabled for `15s` with a visible countdown (`Retry (15s)` → `Retry`).
- **Deferred (documented in `docs/TECHNICAL_DEPTH.md`):**
  - Cleaner retry history replacement (dropping the trailing error assistant row via a `retry: true` flag); Retry currently uses existing `regenerate()`.
  - Quota refund on provider failure via a `refunded_at` column on `chat_usage_events` (requires a production migration so per-minute counting still includes refunded events).
  - Multi-provider fallback (e.g., Gemini → OpenAI/Anthropic on `503`).

### `QA-17` — High — Agent mode / Switching conversations mid-stream aborts response
- **Batch:** Fixed (Option A — keep-alive multi-slot host)
- **Root cause:** `ChatPanel` previously mounted a single `<ConversationChat key={chatSlot.key} />`, so switching conversations or clicking **New chat** unmounted it and called `managedTransport.dispose(); void stop();`, aborting `POST /api/chat` (`net::ERR_ABORTED`). Both dev and production builds behaved identically.
- **Dev & prod reproduction note:** Across all four scenarios (existing chat sidebar switch, brand-new chat sidebar switch before first token, `New chat` switch, and page refresh mid-stream), the server **does** persist both the user message and the `"Response stopped before finishing."` assistant note. The real loss was the aborted SSE stream and incomplete answer.
- **Fix:** Replaced the single `chatSlot` with a capped LRU multi-slot host (`MAX_CACHED_CHAT_SLOTS = 5`) in `src/components/chat/ChatPanel.tsx`:
  - Inactive slots stay mounted with `hidden`, `aria-hidden="true"`, and `inert` (silent `aria-live`, no auto-scroll side effects, no focus stealing).
  - Returning to a live slot shows its in-memory state immediately with **no DB refetch**.
  - Never evicts the active slot, an in-flight (`submitted`/`streaming`) slot, or a slot with an active `PROVIDER_RATE_LIMITED` cooldown; finished slots are kept until the cap is exceeded.
  - Added a subtle `Responding` spinner indicator in `ConversationSidebar` (desktop sidebar & mobile drawer).
  - Accepted limitation: page refresh / tab close still aborts the stream (server persists `"Response stopped before finishing."`). Option B (server-detached streams) is deferred.

### `QA-18` — Low — Agent mode / Crossing desktop↔mobile breakpoint resets view to empty New chat
- **Batch:** Later (`Open`)
- **Summary:** Crossing the desktop↔mobile responsive breakpoint while a conversation is open resets the visible active view back to an empty **New chat** screen.
- **Investigation note:** Neither `ChatPanel.tsx`, `ConversationSidebar.tsx`, nor `WorkspaceShell.tsx` has any `matchMedia` or `resize` listener that resets `selectedConversationId` or `slots`. So this is **not** the same lifecycle problem as `QA-17` (likely Chrome DevTools mobile emulation reloading the page). Left `Open` to verify with a plain window resize.

### Ignored / Notable Items
- **Brand wordmark spelling (`Ignored`):** Header and page title show **`AgentDest`** (note whether intentional or a typo for `AgentDesk`).
- **Dev-only floating Next.js `N` badge (`Ignored`):** Overlaps the composer / task checkbox at `360px` / `390px` in dev builds only (not production).
- **LLM task-creation over-eagerness (observation):** `"QA-Conv2 remember the word mango"` was interpreted as creating a task titled `"mango"` rather than just acknowledging/remembering in chat.

---

## What Passed

- **Auth & routing:** Logged-out `/` → `307` → `/login` (`200`), logged-in `/login` → `/`, protected APIs (`/api/tasks`, `/api/conversations`) return `401 UNAUTHORIZED` JSON with no crash, Sign out → `/login`, `/` redirects back to `/login`.
- **Classic mode:** Quick add, full form (`LOW`/`MEDIUM`/`HIGH` with & without due dates), edit, complete/uncomplete, filters & sorts, empty filter state + `Clear filters`, XSS (`<img src=x onerror=alert(1)>` + `<script>` rendered safely as plain text), 622-char description, 200-char unbroken title (`maxLength={200}`), reload persistence, `Cancel`-first delete dialog.
- **Agent mode:** `"hi"` / `"what is 2+2"` (no tool calls), natural-language create (`tomorrow 5pm high priority` → `Dec 25, 2026, 5:00 PM` IST), bulk create (3 tasks), bulk update (high priority), list pending tasks, delete Cancel/Confirm via buttons, delete + `"no, don't delete"` chat cancellation (called `cancelPendingAction`, card updated live to Cancelled, task preserved, reply matched state).
- **Conversations & Toggle:** Empty **New chat** doesn't POST until first message, empty/whitespace messages disabled, Conv 1 ↔ Conv 2 isolation, reload persistence of history + tool cards + confirmation statuses, rename & delete conversation, Classic ↔ Agent toggle synced `QA-Agent Milk` without manual reload and preserved chat state.
- **Trace panel:** Shows tool calls, args, results, durations, step counts, token counts, and `Show more`/`Show less` truncation cleanly with zero overflow.
- **Theme & Layout:** Light & Dark themes look crisp and consistent; `768×1024`, `800×360` landscape, and `1366×768` desktop have clean spacing and zero clipping; mobile drawer (`360×800`) traps focus, closes on `Escape`, and restores focus to trigger.
- **Console / Hydration:** **0 React hydration warnings** across the entire session.

---

## Not tested yet

- **Rate limit message:** Skipped to avoid burning the daily cap / sending rapid burst chat requests beyond the 25-message budget (`14/25` used).
- **Chat auto-scroll while streaming:** Skipped sending an extra streaming message during mobile pass to keep token spend low.
- **200% zoom:** Not tested in this pass.
- **20+ task scroll:** Scroll smoothness with 20+ tasks was not tested.
- **Mid-stream rotation:** Rotating viewport/device while an assistant response is streaming was not tested.
- **Real phone check on the production URL:** Testing was performed locally via desktop Chrome mobile emulation only.
