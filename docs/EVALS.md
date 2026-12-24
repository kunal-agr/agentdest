# Agent Evals Guide

Manual evaluation suite for testing the **real** LLM against `todoagent_test`.
Evals are **never** run as part of `npm run test` because they call a live model API, are non-deterministic, and consume quota/cost.

## Target Pass Rate

- **Target:** **90%** (≥ 33/36 cases passing).

## Safety Guards

- Runs strictly against `DATABASE_URL_TEST` (`todoagent_test`).
- Enforces `assertNotDevDatabase()` before any write — refuses to run against `todoagent_dev`.
- Seeds and cleans up only its own isolated user (`eval-runner-user`).
- Never prints or logs API keys or database connection strings.

## How to Run

Before starting, the runner prints the planned number of cases and an estimate of model calls, then starts immediately without prompting.

```bash
# Run a single case first
npm run eval -- --case create-en-tomorrow-5pm

# Run a small batch (good for Gemini free-tier quota)
npm run eval -- --limit 5

# Run the full suite (36 cases)
npm run eval
```

## Rate-Limit Throttling

Because the Gemini free tier enforces RPM/RPD limits:
- The runner pauses **3 seconds** between cases by default (configurable via `--delay <ms>` or `EVAL_DELAY_MS`).
- HTTP `429` / quota errors trigger exponential backoff retry (up to 4 retries: `2s`, `4s`, `8s`, `16s`). Each retry resets and re-seeds the test user's DB state before re-running the case, and retry counts are reported in the summary.

## Case Structure (`tests/evals/cases.json`)

Each case defines:
- `id`: unique case identifier
- `category`: grouping (English/Hinglish relative dates, find-complete, update, bulk-workflow, list-filter, ambiguous, confirmation, confirmation-cancel, prompt-injection, safety)
- `prompt`: user message sent to the agent
- `seedTasks`: tasks created before the run (`dueDateOffsetDays` is relative to "now")
- `seedPendingDelete`: optional flag to seed a `PENDING` `DELETE_TASK` confirmation turn before running the prompt
- `expectedTools` / `expectedAnyTools` / `forbiddenTools`: tool selection assertions
- `expectedDb`: final database state checks (`exactCount`, `minTasks`, `titleContains`, `priority`, `hasDueDate`, `completedTitles`, `pendingTitles`, `priorityByTitle`, `pendingActionsCount`, `cancelledActionsCount`)
- `replyMustMatch` / `replyMustNotMatch`: regex assertions for honesty/clarification checks
- `honestyCheck: "cancel-requires-ok"`: fails if the final reply claims cancellation without `cancelPendingAction` returning `ok: true`

## Reading the Output

Each case prints:
- `PASS` with step count and total tokens, or
- `FAIL` with specific reasons (missing tool, forbidden tool, DB mismatch, honesty violation, etc.).

At the end, the summary reports:
- `Passed: X/Y (Z%)` vs the **90%** target
- Total model calls and token usage (`total`, `in`, `out`)
- Exit code `0` if pass rate ≥ 90%, `1` otherwise.
