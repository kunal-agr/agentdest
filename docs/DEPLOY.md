# Deployment Guide (Vercel + Supabase)

This runbook deploys `todo-agent` to **Vercel** with hosted **Supabase PostgreSQL**. No `Dockerfile` or `vercel.json` is required.

> [!IMPORTANT]
> Never commit `.env*` files (except `.env.example`), never paste real connection strings or API keys into chat/issues, and never run tests or evals against the production database. Tests and evals always use `todoagent_test`.

---

## 1. Region & Architecture

Keep the database and serverless functions in the **same region** to minimize round-trip latency on multi-step tool loops and Auth.js session lookups:

- **Supabase project region:** `ap-south-1` (Mumbai)
- **Vercel Function region:** `bom1` (Mumbai) — configure in **Vercel → Project Settings → Functions → Function Region**

Runtime configuration enforced in code:

- `/api/chat` runs on `runtime = "nodejs"` (required for `pg`, `node:crypto`, and Auth.js Drizzle adapter) with `maxDuration = 60` seconds.
- `DEFAULT_CHAT_TIMEOUT_MS` stays at `30_000` ms so the app aborts cleanly and persists a partial assistant message before Vercel's hard 60s timeout.
- `src/db/client.ts` caps `pg.Pool` at `max: 5` in production (`idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`), and `buildPgPoolConfig()` verifies TLS against the bundled public Supabase Root 2021 CA (`src/db/supabase-ca.ts`) with `rejectUnauthorized: true` for remote hosts (stripping `sslmode`/`ssl*` query params so `pg` does not override `config.ssl`). Local hosts (`localhost`, `127.0.0.1`, `::1`) stay non-SSL.
- `src/lib/rate-limit.ts` uses `pg_advisory_xact_lock` (transaction-scoped, released on commit/rollback), which is compatible with Supabase's transaction pooler.

---

## 2. Supabase Connection Strings

In **Supabase Dashboard → Connect**, you will use **two different pooler URLs**:

1. **Runtime (`DATABASE_URL` in Vercel):** use the **Transaction pooler** (port **`6543`**). `buildPgPoolConfig()` strips `sslmode`/`ssl*` and verifies the certificate chain using the bundled public Supabase Root 2021 CA (`src/db/supabase-ca.ts`).
2. **Manual migrations (from your machine):** use the **Session pooler** (port **`5432`**). Do **not** use the **Direct connection** URL — Supabase's direct connection is IPv6-only on the free tier and fails on most IPv4 home/office networks.

### Verify runtime SSL before redeploying

Test your pooled `DATABASE_URL` from your own PowerShell terminal using `scripts/check-db-ssl.ts` (reads `DATABASE_URL` from `process.env` only, never loads `.env.local`, prints only `OK` or `FAIL: <code>`):

```powershell
$env:DATABASE_URL = "<Supabase Transaction pooler URL, port 6543>"
npx tsx scripts/check-db-ssl.ts
Remove-Item Env:DATABASE_URL
```

---

## 3. Manual Production Database Migrations

Do **not** run migrations during `next build` or automatically on every Vercel build. Run them manually from your own machine against the **Session pooler (port `5432`)** with verified TLS using the downloaded public Supabase CA certificate file (`prod-ca-2021.crt`, kept outside the repo):

> [!NOTE]
> **Untested against the live production URL.** Per `pg-connection-string@2.14.1` (`node_modules/pg-connection-string/index.js`), passing `sslmode=verify-full&sslrootcert=<path>` makes `pg` read the CA file via `fs.readFileSync()` and verify the full certificate chain. Confirm it works on your machine before relying on it in CI or automation.

1. Download the public Supabase Root 2021 CA certificate (`.crt`) from **Supabase Dashboard → Connect / Database Settings** to a local path outside this repo (e.g., `C:\certs\prod-ca-2021.crt`).
2. In your own PowerShell terminal (never in chat), set `DATABASE_URL` for the current shell session only. `drizzle.config.ts` loads `.env.local` via `dotenv`, which does **not** overwrite an already-set environment variable:
   ```powershell
   $env:DATABASE_URL = "<Supabase Session pooler URL, port 5432>?sslmode=verify-full&sslrootcert=C:/certs/prod-ca-2021.crt"
   ```
3. Double-check the hostname is your Supabase project host (not `localhost`, not `todoagent_dev`).
4. Apply migrations:
   ```powershell
   npm run db:migrate
   ```
5. Immediately clear the variable from your shell session:
   ```powershell
   Remove-Item Env:DATABASE_URL
   ```
6. In Supabase Table Editor, confirm these tables exist: `tasks`, `users`, `accounts`, `sessions`, `verification_tokens`, `chat_usage_events`, `conversations`, `messages`, `pending_actions`, `tool_call_logs`.

### Rollout order for `0005_smart_the_hand.sql` (`STALE` enum value)

Because `0005_smart_the_hand.sql` adds `'STALE'` to `pending_action_status` (a single additive `ALTER TYPE` statement that does **not** use the new value in the same migration), and Vercel deploys automatically on push:

1. **Run the production migration FIRST** (old deployed code keeps working normally because `'STALE'` is purely additive).
2. Use the verified-SSL method above in your own PowerShell terminal (Session pooler port **`5432`**, `?sslmode=verify-full&sslrootcert=C:/certs/prod-ca-2021.crt`, `npm run db:migrate`, then `Remove-Item Env:DATABASE_URL`).
   - **Honesty note:** This `sslmode=verify-full&sslrootcert=...` migration method has **not** been tested against the live production URL yet. Verify it works on your machine before automating it.
3. **THEN push/deploy the code** so the new code that writes `'STALE'` only runs after the enum value already exists in production.

---

## 4. Production Environment Variables (Vercel)

Set these under **Vercel → Project Settings → Environment Variables** (Production scope). Names only — never commit real values.

| Variable | Required? | Purpose | Safe Example Format |
|---|---|---|---|
| `DATABASE_URL` | **Yes** | Supabase **Transaction pooler** (port `6543`) | `postgresql://USER:PASSWORD@HOST:6543/postgres?sslmode=require` |
| `AUTH_SECRET` | **Yes** | Auth.js secret (separate from dev) | Generate with Node crypto below |
| `AUTH_GOOGLE_ID` | **Yes** | Google OAuth Client ID | `<id>.apps.googleusercontent.com` |
| `AUTH_GOOGLE_SECRET` | **Yes** | Google OAuth Client Secret | `<google-client-secret>` |
| `AUTH_URL` | **Recommended** | Canonical production origin | `https://your-app.vercel.app` |
| `AUTH_TRUST_HOST` | **Recommended** | Trust Vercel proxy headers (`trustHost: true` is also set in `src/lib/auth.ts`) | `true` |
| `AI_PROVIDER` | **Yes** | Provider selector | `google` |
| `AI_MODEL` | **Yes** | Gemini model id | `gemini-3.5-flash-lite` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | **Yes** | **Separate production** Gemini API key | `<gemini-api-key>` |
| `RATE_LIMIT_PER_MINUTE` | Optional (`10`) | Per-user `/api/chat` requests/min | `10` |
| `DAILY_MESSAGE_CAP` | Optional (`50`) | Per-user `/api/chat` messages/day | `50` |
| `APP_TIMEZONE` | Optional (`Asia/Kolkata`) | Timezone for prompts, date filters, daily cap reset | `Asia/Kolkata` |
| `MAX_AGENT_STEPS` | Optional (`8`) | Max tool-loop steps per turn | `8` |
| `MAX_HISTORY_MESSAGES` | Optional (`30`) | Max DB messages sent to the model | `30` |
| `MAX_OUTPUT_TOKENS` | Optional (`1024`) | Max tokens per model step | `1024` |
| `LOG_LEVEL` | Optional (`info`) | Structured JSON log level | `info` |

**Not needed in production:** `DATABASE_URL_TEST`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`.

### Generate `AUTH_SECRET` (Windows / cross-platform)

Run in PowerShell or any terminal with Node.js (do not paste the output into chat):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

---

## 5. Gemini Free-Tier Data Policy

> [!WARNING]
> On the **Google Gemini API free tier**, prompts and task content sent to the model may be reviewed or used by Google to improve its products. Do not store sensitive, confidential, or regulated personal data in this app when using a free-tier key.

- Use a **separate production Gemini API key** (not shared with local dev or eval runs) so you can revoke or track quota independently.
- If you later store sensitive data, switch to a **paid/billed** Gemini API tier (or provider with a zero-training data policy).
- The sign-in page includes a short notice advising users not to enter sensitive data.

---

## 6. Google OAuth Setup & Troubleshooting

In **Google Cloud Console → Google Auth Platform / Credentials**:

1. **Authorized JavaScript origins:** add `https://<your-vercel-domain>`
2. **Authorized redirect URIs:** add `https://<your-vercel-domain>/api/auth/callback/google` (exact HTTPS URL, no trailing slash)
3. **If sign-in shows "Access blocked" / `403: access_denied`:**
   - While the OAuth consent screen is in **Testing** mode, only listed **Test users** can sign in. Add each test Google account under **OAuth consent screen → Test users**, *or* publish the app to **In production** (basic `openid`, `email`, `profile` scopes do not require sensitive-scope verification).
   - Double-check that `AUTH_URL` and the redirect URI match the exact deployed domain (including custom domains).

---

## 7. Security & Origin Protection

- `next.config.ts` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and `Permissions-Policy: camera=(), geolocation=(), microphone=(self)` (`microphone=(self)` keeps Phase 7 Voice working).
- Auth.js database session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` (`__Secure-` prefix) over HTTPS in production.
- `handleRoute()` in `src/lib/http.ts` enforces a same-origin check (`assertSameOrigin`) on mutating `/api/*` requests (`POST`, `PUT`, `PATCH`, `DELETE`) except `/api/auth/*`: requests with no `Origin` header are allowed; otherwise `Origin` must match `x-forwarded-host`, `host`, or `AUTH_URL` (else `403 FORBIDDEN`).

---

## 8. Pre-Deploy Checks & Evals

Before deploying, verify locally (tests and evals use `todoagent_test` only):

```powershell
npm run lint
npm run typecheck
npm run test
npm run test:integration
npm run build
```

- Manual eval status (`npm run eval`, 36 cases on `todoagent_test`): **35/36 (97.2%)** passing — failing case: `<failing-case-id — fill in>`.

---

## 9. Post-Deploy Smoke Test Checklist

- [ ] `GET https://<your-domain>/api/health` returns `200` with `{ "status": "ok", "database": "connected" }`.
- [ ] Sign in with primary Google account → redirects to `/`.
- [ ] Sign in with a **second Google account** (incognito) → cannot see the first account's tasks or conversations.
- [ ] Classic mode: create, edit, complete, filter, and delete a task; reload to verify persistence.
- [ ] Agent mode: create a task in natural language, verify `ToolCallCard` renders, and toggle back to Classic to confirm it appears.
- [ ] Delete flow: ask Agent to delete a task → click **Cancel** (task stays); ask again → click **Confirm delete** (task removed; reload shows final `ConfirmationCard` state).
- [ ] Trace panel: expand trace on an assistant message and verify tool steps, durations, and token usage load.
- [ ] Rate-limit message: hit `RATE_LIMIT_PER_MINUTE` quickly and confirm the friendly `429` message shows while Classic mode still works.
- [ ] Logout via Account menu → redirects to `/login` → log back in.
- [ ] Mobile viewport: toggle Classic ↔ Agent, open conversation drawer, verify `ConfirmationCard` puts **Cancel** first.

---

## 10. Rollback Plan & Operational Notes

- **App rollback:** In **Vercel → Deployments**, promote the previous healthy deployment (**Instant Rollback**). Note that rolling back a deployment reverts code only; manually revert any changed env vars if needed.
- **Database rollback:** Keep migrations additive so older app deployments remain compatible with newer schemas. Take a Supabase backup before any future destructive migration.
- **Supabase free-tier auto-pause:** Free projects pause after 7 days of inactivity, causing `/api/health` and sign-in to fail until unpaused in the dashboard.
- **`tool_call_logs` retention:** `toolCallLogService.cleanupOldLogs(90)` exists in `src/services/tool-call-log.service.ts`; automated scheduled cleanup (e.g. Vercel Cron) is deferred post-v1.
