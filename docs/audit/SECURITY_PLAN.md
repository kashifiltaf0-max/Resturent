# SECURITY_PLAN.md

> **Location note (2026-12-29):** this is one of the Task-2 audit documents. They were moved from `docs/` to `docs/audit/` when the sibling implementation branch was merged and its own specs took the plain names (`docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` are the v1.0/v1.5 specifications; the audit's files are these). Sibling links inside this set (`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`) refer to the files in this folder.

**Date:** 2026-12-29 · **Applies to:** the target system (the next milestones) and documents what
the existing implementation already does.
**Evidence convention:** `(existing)` = verified on `arena/8c28ad4c-resturent`; `(target)` = to be
built. Sources: `docs/PRD.md` §9 (Security, Privacy and Compliance), §8.4 (multi-tenant integrity),
§7.1.7 (secure authorization); `docs/SECURITY.md` on the implementation branch; the brief's
non-negotiables 2–9.

---

## 1. Security model in one page

| Principle                                             | How it is enforced                                                                                                                                                                            | Where                                                               |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| The browser is never trusted                          | Every price, total, tax, discount, status transition, stock deduction, payment verification, entitlement and permission is computed server-side. Client-sent amounts are ignored or rejected. | API services (`apps/api/src/modules/*/services`)                    |
| Tenancy is never taken from the request               | `organization_id` comes from the authenticated session or the signed guest token; a branch id from the client is checked against the caller's authorised branches                             | `requireOrganization()`, branch-membership check                    |
| The database enforces tenancy even if the API forgets | RLS **enabled + forced** on every tenant table; API runs every tenant transaction as the **non-owner** role `app_api` (`set local role app_api` inside `withTenant`)                          | migrations 0000–0008; `packages/database/src/client.ts::withTenant` |
| Least privilege                                       | `app_api` has only what a request needs; append-only tables have `UPDATE, DELETE` revoked; no `GRANT … TO PUBLIC`; owner role used only by migrations                                         | 0000_foundation; `REVOKE` blocks                                    |
| Defence in depth                                      | App-level scope + RLS + transport-level (guest token cannot address staff routes; branch mismatch = 404 not 403) + a test suite that must fail on cross-tenant access                         | `rls.test.ts`, `tenancy.test.ts`                                    |
| Everything sensitive is audited                       | `audit_logs` written in the same transaction as the change; append-only                                                                                                                       | `platform.ts`, `recordAudit()`                                      |
| Secrets never reach the client or the repo            | No service-role key in code; only the publishable/anon key is ever public; secrets in platform env                                                                                            | see §6                                                              |
| Errors do not leak                                    | One envelope `{ error: { code, message, details? } }`; no stack traces, no SQL, no table names in messages                                                                                    | `platform/errors`                                                   |
| Logs do not leak                                      | pino with redaction (`authorization`, `cookie`, passwords, tokens); request id on every line; no PII body logging                                                                             | `platform/logging`                                                  |

---

## 2. RLS model (the tenancy contract)

### 2.1 What the rule is

1. **Every tenant-owned table** has `organization_id uuid NOT NULL` (and `branch_id uuid NOT NULL`
   where branch-scoped). 48 of 54 tables today; the 6 without RLS are global (`users`,
   `user_profiles`, `sessions`, `password_reset_tokens`, `permissions`, `role_permissions`) and are
   only reachable through `SECURITY DEFINER` functions or auth paths.
2. Every such table has `ALTER TABLE … ENABLE ROW LEVEL SECURITY` **and**
   `FORCE ROW LEVEL SECURITY` (48/48 today, verified).
3. The policy is the same shape everywhere:

```sql
CREATE POLICY tenant_isolation ON app.<table>
  USING (organization_id = app.current_organization_id())
  WITH CHECK (organization_id = app.current_organization_id());
```

`app.current_organization_id()` reads the transaction-local GUC
`set_config('app.current_organization_id', <uuid>, true)` set by `withTenant()`. Because it is
transaction-local, a pooled connection cannot carry a tenant to the next request. 4. **The connecting role is the table owner, which bypasses RLS by default.** That is why every
tenant operation runs `set local role app_api` inside the transaction. Without it, RLS would be a
decoration. This is the single most important line of defence in the system (ADR-0009) — a code
path that forgets `withTenant` runs as owner with no tenant filter. 5. Guest reads go through **security-definer functions** with a pinned `search_path` and a token
argument (`table_qr_by_token`, `published_menu_for_branch`, `guest_table_context`,
`ensure_guest_session`, `guest_order_lookup`). The guest never gets a role that could query a
table directly. 6. `USING` is required for reads; `WITH CHECK` for writes. A child table's `WITH CHECK` also pins
`organization_id` so a row cannot be moved across tenants by an UPDATE.

### 2.2 What a new table must ship with

A migration that creates a tenant table is not done until it includes, in the same file:

- `organization_id` (+ `branch_id`) NOT NULL with FK and index;
- `ENABLE` + `FORCE ROW LEVEL SECURITY` and the policy above;
- `GRANT SELECT/INSERT/UPDATE/DELETE` to `app_api` as needed (or `REVOKE UPDATE, DELETE` if append-only);
- a test that (a) a second organisation gets 0 rows, (b) a cross-tenant INSERT is rejected, (c) a
  cross-tenant UPDATE affects 0 rows.

The existing `rls.test.ts` + `tenancy.test.ts` pattern is the template (two orgs, cross-tenant 404).

### 2.3 Known limits of the RLS model (be honest about them)

- RLS is per-organization, not per-branch. Branch scoping is enforced in the API (branch-membership
  check) and by `user_role_assignments.branch_id` narrowing the permission set — not by a row policy.
  A future branch-level policy would need `app.current_branch_ids()`; not adopted (adds a second
  policy per table for little gain while all staff roles are org-scoped — revisit when branch-manager
  isolation is a real requirement).
- The table owner (migration/CI role) can read everything. That role is never used at runtime.
- `SECURITY DEFINER` functions are a privileged surface: every one pins `search_path = app, pg_temp`
  and takes only IDs/tokens, never SQL text.

---

## 3. Authorization helper design (RBAC)

### 3.1 The model

```
user ──< membership (organization) ──< user_role_assignment (role, branch_id nullable) ──< role_permission ──< permission
```

- **Permission** = `resource:action` string (`order:create`, `payment:refund`, `inventory:adjust`).
  **51 exist today** (seeded reference data). New modules add theirs in their own migration's seed.
- **Role** = a named bundle. 4 system roles today (owner, administrator, manager, staff) with
  seeded grants (owner 51, administrator 48, manager 40, staff 21). Custom roles per organization
  are supported (roles are org rows; system roles have `organization_id IS NULL`).
- **Assignment** is to a membership, optionally narrowed to **one branch** (`branch_id IS NULL` =
  org-wide).
- **Resolution** on each request: user → active membership (from token, re-validated against the
  DB) → role assignments (org-wide + those matching the requested branch) → permission set. **No
  cross-request permission cache**, so removing a role takes effect on the next call — not when the
  access token expires.
- **Deny by default**: a route without a `permission` pre-handler is a bug; every staff route
  declares the permission it needs.

### 3.2 The helper (target: keep the existing contract, make it a first-class util)

```
requirePermission('payment:refund')      // route-level: 403 if the caller's set lacks it
assertBranchAccess(branchId)             // 404 (not 403) if the branch is outside the caller's set
requireOrganization()                    // rejects anything with no active org on the token
```

Design rules:

1. **Helpers run before the handler**, fail closed, and never read a permission from the request
   body or a query param.
2. **Guest paths have their own guard** (`requireGuestToken`) which resolves table/branch/org from
   the token and refuses every staff route.
3. **The permission set is computed in the same transaction** as the tenant context (it uses
   `auth_memberships_for_user` / membership rows under RLS) so it cannot drift within a request.
4. **Sensitive permission changes are audited** (who granted/revoked which role, before/after).
5. **The owner role cannot be removed from the last owner** (existing guard tested).
6. A permission map is exposed to the UI for _cosmetic_ gating only; the server never trusts it.

### 3.3 Entitlements (plan limits) — target

Entitlements are a second, orthogonal check (does this organization's _plan_ allow this feature /
this many branches / this many AI calls?). It is **not** a permission: a manager may be allowed
`inventory:adjust` by role but the org's plan may not include inventory. Target design: a small
`entitlements` resolver (plan → feature flags + limits), checked by a helper next to the permission
helper, returning the same `{ error: { code: 'plan_limit' … } }` shape. **Plan limits and pricing
are commercially significant → D-013, blocked on the owner.**

---

## 4. Edge Function / server-function auth pattern

The system has two kinds of server-side code: **the Fastify API** (existing) and, if Supabase is
adopted as the backend host, **Supabase Edge Functions** (none exist today — `list_edge_functions`
→ `[]`). The pattern is the same for both:

| Rule                        | Fastify API (existing)                                                                  | Supabase Edge Function (target, if used)                                                                                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secret key location         | Server env only (Zod-validated config)                                                  | Function env / Supabase secrets; **never** `NEXT_PUBLIC_*`, never in a client bundle                                                                                                     |
| Verify identity per request | Verify the access JWT (signature, `exp`, `iss`, `aud`, `sid` bound to a live session)   | Verify the `Authorization: Bearer` JWT against the project JWKS (`SUPABASE_JWT_SECRET` if symmetric) — do not trust an unverified `sub`                                                  |
| Tenant resolution           | Org from the token's active org, re-checked against membership                          | Same, from the verified JWT + a membership lookup under RLS                                                                                                                              |
| DB access                   | `withTenant()` → `set local role app_api` → RLS                                         | Use the anon/user-scoped client (RLS applies). **The service-role client bypasses RLS → only for admin tasks, allow-listed, audited, never for tenant reads/writes on behalf of a user** |
| Validate input              | Zod/TypeBox at the boundary                                                             | Same, in the function                                                                                                                                                                    |
| Error shape                 | `{ error: { code, message } }`                                                          | Same                                                                                                                                                                                     |
| Public endpoints            | Rate-limited, no auth, no tenant data beyond a valid guest token                        | Same (`verify_jwt = false` only for deliberately public functions, each one reviewed)                                                                                                    |
| Webhooks (payment provider) | Verify signature over raw body; idempotency by provider event id; no session auth       | Same                                                                                                                                                                                     |
| CORS                        | Explicit origin allow-list; no `*` with credentials                                     | Same                                                                                                                                                                                     |
| CORS + cookies              | httpOnly, Secure, SameSite=Lax session cookie for the web apps (if cookie mode is used) | —                                                                                                                                                                                        |

**Concrete pattern for a new Edge Function (template):**

```
1. Read env (fail fast if a required secret is absent).
2. If the route is not public: verify JWT (signature, exp, aud/iss) → subject; reject 401 on failure.
3. Resolve organization from the token; assert membership; reject 403/404.
4. Reject any organization_id/branch_id in the body that differs from the resolved one.
5. Rate-limit by subject + IP (a counter in Postgres or Redis).
6. Validate the body against a schema; 422 on failure with the single envelope.
7. Do the work in ONE transaction; write audit_logs + outbox_events in it for any mutation.
8. Catch → map to { error: { code, message } }; never echo the cause; log with request id, no PII.
```

**Whether Edge Functions will be used at all** depends on **D-003** (which backend hosts the apps)
and **D-009** (auth source of truth). If the Fastify API stays the single backend, this section's
rules apply verbatim to it and Edge Functions are not needed. Either way, the _pattern_ above is
binding.

---

## 5. QR token model

### 5.1 What exists (existing — verified)

- Each table gets a QR code row in `table_qr_codes`: `token_hash` = **SHA-256 of the token**, never
  the token itself; the raw token is **18 random bytes, base64url** (~144 bits of entropy),
  generated once and shown to staff as a QR image; **one active code per table** (partial unique
  index on active rows); old codes can be revoked/rotated without changing the table.
- The QR encodes a **URL**, not the token bare: `<guest-web>/t/<token>`.
- Resolution: `app.table_qr_by_token(token_hash)` is a `SECURITY DEFINER` function with pinned
  `search_path` that returns only `{organization_id, branch_id, table_id, table_name}` for a live,
  active code — the guest never queries tables directly.
- A dining session is created/looked up per (table, visit) via `app.guest_table_context` /
  `app.ensure_guest_session`; the guest's subsequent calls carry the token (path segment) and the
  session id; `app.guest_order_lookup` restricts order visibility to the session that created the
  order.
- The token is **not** a JWT and carries no tenant data; it is an opaque bearer reference whose hash
  is the lookup key. Guest routes are read-mostly + one narrow write (place order) and are
  rate-limited.

### 5.2 Rules that must stay true (target, tested)

| Rule                                                                                                   | Reason                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The raw token is never stored, only its hash                                                           | A DB read must not yield a working QR credential                                                                                                                 |
| Token entropy ≥ 128 bits, URL-safe, generated with a CSPRNG                                            | Guess-resistant                                                                                                                                                  |
| Rotation revokes the old hash atomically (new active row, old `is_active = false` / `revoked_at`)      | Lost table cards cannot be used forever                                                                                                                          |
| Resolution returns the minimum (org/branch/table), never prices or PII                                 | Blast radius of a leaked link is one table's public menu                                                                                                         |
| A guest token cannot authenticate any `/api/v1` staff route                                            | Transport-layer separation                                                                                                                                       |
| The guest cannot set prices/status/tenant ids                                                          | Server re-prices, server transitions                                                                                                                             |
| Guest order placement is idempotent per `(session, idempotencyKey)` and rate-limited per table/session | No duplicate charges, no spam                                                                                                                                    |
| A token screenshot is a shared credential: anyone at the table can order                               | Accepted product property (documented); **mitigation**: staff confirm orders; optional per-session PIN/“confirm before kitchen” flag is a future setting (D-017) |
| QR tokens are per-**table**, not per-**order** or per-person                                           | A token is not an identity — it identifies a place                                                                                                               |

### 5.3 Threats and mitigations

| Threat                                        | Mitigation                                                                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Token guessing/enumeration                    | 144-bit random; lookup by hash; rate limit on the public lookup; 404 on miss (no oracle differences)                        |
| Token leaked in a screenshot/printed card     | Rotate; staff confirm orders; order lookup bound to session; no PII in session view                                         |
| Guest orders without paying ("dine and dash") | Product/business control (pay-at-table model); no technical fix claimed                                                     |
| Replay of an order POST                       | Idempotency key + session binding; duplicate returns the original order                                                     |
| QR URL points to an attacker's menu?          | Tokens are generated per tenant and resolved server-side to that tenant's org/branch — there is no cross-tenant lookup path |
| Stale session after table release             | Session has a status; released sessions can no longer create orders (server check)                                          |

---

## 6. Secret handling per environment

### 6.1 Inventory (verified and target)

| Secret                                                       | Where it lives                                                                                                    | Who can read               | Rotation                                                                      |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL` / DB password                                 | env (local `.env`; CI secret; platform env var in staging/prod)                                                   | API, worker, migration job | on suspicion; platform-managed                                                |
| `JWT_SECRET` (HS256 signing key)                             | env; **production boot refuses the dev default** (`apps/api/src/platform/config/env.ts`)                          | API                        | 90 days or on suspicion; rotating invalidates sessions (acceptable, re-login) |
| `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_PROVIDER`                 | env — **in the Zod `EnvSchema` since 2026-12-29 (BUG-02 fixed); unknown `PAYMENT_PROVIDER` names refuse to boot** | API                        | with the provider                                                             |
| Payment gateway API key (target)                             | platform secret store → API env                                                                                   | API only                   | provider guidance                                                             |
| Supabase publishable key (`sb_publishable_…`)                | public by design (client)                                                                                         | browser                    | n/a                                                                           |
| Supabase secret key (`sb_secret_…`, service_role equivalent) | **server env only** — never `NEXT_PUBLIC_*`, never committed, never in an Edge Function bundle sent to the client | API/worker/admin scripts   | Supabase-managed                                                              |
| LLM provider key (target)                                    | platform secret store → worker/API env                                                                            | AI gateway only            | on suspicion                                                                  |
| Mail provider key (target)                                   | platform secret store                                                                                             | worker only                | on suspicion                                                                  |
| CI secrets (`GH_TOKEN` here)                                 | GitHub Actions secrets                                                                                            | CI only                    | —                                                                             |
| Drive/Supabase/Vercel connector tokens used by this agent    | the platform's connector store — **not in the repo, not pasted into docs**                                        | —                          | —                                                                             |

**What must never be in the repository:** any `sb_secret_…`, service-role JWT, DB password, gateway
key, LLM key. Verified: `grep -rn "sb_secret\|service_role"` in the sibling source → only the
README warning text; the publishable key value does **not** appear in code. `.env.example` contains
placeholders only.

### 6.2 Per environment

| Environment    | Config                                                                                                                                                          | Secrets                                                  | Notes                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Local**      | `.env` (gitignored) from `.env.example`; PGlite default; `DEVELOPMENT_JWT_SECRET` allowed because `NODE_ENV != production`                                      | dev values only                                          | Never reuse a dev secret in staging/prod                                                                             |
| **CI**         | GitHub Actions secrets; ephemeral `postgres:16` service container                                                                                               | test-only secrets from `secrets.*`                       | No production secret in CI. The `database` job only needs a throwaway DB URL                                         |
| **Staging**    | platform env vars; same topology as prod, synthetic data                                                                                                        | separate values from prod; separate payment sandbox keys | The place a payment-provider integration is proven                                                                   |
| **Production** | platform secret manager → injected env; `NODE_ENV=production` forces config validation (no dev JWT secret, `PAYMENT_PROVIDER=stripe` refused until implemented) | platform-managed, access-controlled                      | Supabase secret key scoped to server; DB credentials least-privilege; logs redacted; alerts on 5xx and auth failures |

### 6.3 Rules

1. **Config is read once** through the Zod schema (`EnvSchema`) at boot; a missing/invalid required
   variable stops the process. (`PAYMENT_*` joined the schema on 2026-12-29 — BUG-02 fixed; no module
   reads `process.env` any more.)
2. **No secret in a log line, an error message, an audit row, or a URL.** The logging config redacts
   `authorization`, `cookie`, `set-cookie`, `password`, `token`, `secret` paths.
3. **No secret in a client bundle.** Anything prefixed `NEXT_PUBLIC_` is public by definition; only
   the API base URL and (if used) the Supabase publishable key belong there.
4. **Service-role key is server-only**; if Supabase is adopted, its use is confined to a small set of
   audited admin operations, never to serve a tenant request.
5. **Supabase project today has no secrets set and no Edge Functions** — nothing to leak yet. When a
   payment provider exists, its secret goes into Supabase secrets (if Edge Functions) or the API's
   env (if Fastify stays the host) — **not both**.
6. **Rotation is a documented runbook** per secret (not yet written — M7 deliverable).

---

## 7. Supabase specifics — verified state and how migrations get applied

### 7.1 The project, as found

| Field          | Value                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Project ref    | `xuitlyuevfiqgwphrldx` — name "Google ai studio QRAUM"                                                                                                                                                                                                                                                                                                                                     |
| Organization   | `lxhtgefquwjildgantyc`                                                                                                                                                                                                                                                                                                                                                                     |
| Region         | ap-south-1 · Postgres 17.6.1.121                                                                                                                                                                                                                                                                                                                                                           |
| Status         | **INACTIVE (paused)** — no services; DB DNS does not resolve                                                                                                                                                                                                                                                                                                                               |
| Edge Functions | 0                                                                                                                                                                                                                                                                                                                                                                                          |
| Secrets        | none                                                                                                                                                                                                                                                                                                                                                                                       |
| Auth config    | `site_url: http://localhost:3000`, **no redirect allow-list**, email+password signup **on**, `mailer_autoconfirm: false` (email confirmation required), phone auth off, no OAuth providers, `password_min_length: 6`, refresh-token rotation on, MFA TOTP available, **no SMTP**, rate limits: email 2/h, token refresh 150/5min, anon 30, verify 30, OTP 30; OTP expiry 3600 s / 8 digits |
| Keys           | publishable `sb_publishable_…` (public); secret key present (never to be exposed)                                                                                                                                                                                                                                                                                                          |
| Tables         | **unknown** — cannot be read while paused; no migration was applied through the connector                                                                                                                                                                                                                                                                                                  |

**Observations that matter for security:** the project looks like a _scratch_
project from another experiment (the name, the localhost site_url, the open signup, no redirect
allow-list, password min length 6 < the recommended 8+). It is **not** a ServeMind-configured
project. Before it is used for ServeMind the auth config must be fixed (site URL, allow-list,
confirmation, min length, rate limits, SMTP) and its existing schema dropped/verified — that is a
decision for the owner (**D-004**).

### 7.2 Can migrations be applied to Supabase from this environment?

**No — and the reasons are specific, not generic:**

1. The project is **INACTIVE** — every DB-facing connector call fails (400 "not accessible",
   544 timeout, 400 "No active services"). Nothing can be applied until the owner resumes it.
2. The **Supabase CLI** runs here (`npx supabase --version` → `3.8.0`) but there is **no access
   token** (`SUPABASE_ACCESS_TOKEN` unset; `supabase projects list` → "Access token not provided"),
   so it cannot authenticate against the Management API.
3. There is **no Docker** in the sandbox, so `supabase start` (local stack) is not available.
4. Outbound network to the project's own host is blocked. Local PGlite replay works.

### 7.3 How migrations will be applied — the plan

**Today (existing branch):** SQL migrations live in `packages/database/migrations/0000…0008` and
are applied by the project's own runner (`pnpm db:migrate` → Drizzle journal against PGlite or the
`postgres` driver). They have never been applied to Supabase.

**Target (Supabase as the hosted Postgres):**

| Step                                                   | Mechanism                                                                                                                                                     | Who runs it                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 1. Resolve the project question                        | Owner resumes the project or creates a dedicated ServeMind project; confirm schema is empty of conflicting objects                                            | Owner (D-004)                       |
| 2. Move the SQL to `supabase/migrations/NNNN_name.sql` | Same statements, Supabase's timestamp naming, forward-only, rollback note in header                                                                           | Build                               |
| 3. Primary path — platform connector                   | Supabase connector **`apply_migration` / `execute_query`** once the project is active; read back with `list_migrations` and a smoke query                     | Agent/owner from this session or CI |
| 4. Secondary path — CLI in CI                          | `supabase link --project-ref …` + `supabase db push` with `SUPABASE_ACCESS_TOKEN` and DB password in CI secrets; `supabase db diff` in checks                 | CI only (needs the token)           |
| 5. Local replay                                        | PGlite harness (`pnpm db:migrate` + tests) as today                                                                                                           | Build                               |
| 6. Verification                                        | migration count equals files; RLS enabled on every tenant table; `rls.test.ts` against the hosted DB in a rolled-back transaction; a `db push --dry-run` diff | CI                                  |
| 7. Auth config                                         | Apply the auth settings (§7.1) through the connector (`update_auth_config`) or the dashboard once the project is active                                       | Owner/agent                         |

**What this means for the next milestone:** the deliverable is the migration SQL + Edge Functions
(if any) as **files in `supabase/migrations/` and `supabase/functions/`**, plus a statement of how
they are applied (above). Nobody should claim the hosted database is migrated until
`list_migrations` shows them applied — the tool to do it exists, it just cannot reach a paused
project today.

---

## 8. Security testing plan (what "tested" will mean)

| Layer            | Test                                                                                                                                            | State                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| RLS / tenancy    | Two organizations: cross-tenant SELECT returns 0, INSERT rejected, UPDATE 0 rows, 404 on cross-tenant by id; a direct API call bypassing the UI | **Exists at API level** (`rls.test.ts`, `tenancy.test.ts`); direct-SQL RLS test = add                            |
| RBAC             | Every role's permission set; permission denial 403; last-owner guard; branch narrowing                                                          | **Exists** (`rbac.test.ts`)                                                                                      |
| Auth             | Expired/forged JWT rejected; revoked session rejected on next call; refresh rotation replay rejected                                            | **Exists** (`auth.test.ts`)                                                                                      |
| Guest token      | Unknown token 404; revoked QR 404; guest token on staff route 401/403; order idempotency                                                        | **Exists** (`ordering.test.ts`), add explicit revoked-QR case                                                    |
| Payments         | Verify-then-record, webhook signature, replay (idempotent), refund ceiling, no trust of client amount                                           | **Exists** against the simulated provider (`payments.test.ts`); real provider fixtures in the provider milestone |
| Input validation | Malformed body → 422 with the envelope and no internal detail                                                                                   | Partially (type tests)                                                                                           |
| Rate limiting    | Public lookup and guest write throttle                                                                                                          | Add test                                                                                                         |
| Headers/CORS     | No `*` with credentials; security headers present                                                                                               | Add                                                                                                              |
| Dependency scan  | `pnpm audit` in CI                                                                                                                              | Add                                                                                                              |
| Secrets          | Grep gate: no `sb_secret`, `service_role`, private key in the diff                                                                              | Add pre-commit/CI                                                                                                |
| Pen test         | External, before production                                                                                                                     | Future (M7)                                                                                                      |

---

_End of SECURITY_PLAN.md. Related: `PROJECT_AUDIT.md` §6 (BUG-02) · `SYSTEM_ARCHITECTURE.md` §1.1 ·
`DATABASE_SCHEMA.md` §5 · `FEATURE_STATUS_MATRIX.md` · `DEVELOPMENT_ROADMAP.md` · `DECISIONS.md`
(D-003, D-004, D-009, D-013, D-017)._
