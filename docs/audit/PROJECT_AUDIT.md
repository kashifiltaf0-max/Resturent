# PROJECT_AUDIT.md

> **Location note (2026-12-29):** this is one of the Task-2 audit documents. They were moved from `docs/` to `docs/audit/` when the sibling implementation branch was merged and its own specs took the plain names (`docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` are the v1.0/v1.5 specifications; the audit's files are these). Sibling links inside this set (`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`) refer to the files in this folder.

> **Follow-up note (2026-12-29, fix round):** the counts in this audit (127 tests, 0 → 1 web
> test files, migrations 0000–0008, `pgliteDb` ping defect, etc.) describe the **state at inspection
> time**. Later the same day the sibling implementation was merged (`7c257d2`) and BUG-01…BUG-07 were
> fixed in code — see the **"Fixed"** column in §6. Current figures after the fixes: **165 tests**,
> migrations **0000–0009**, web apps **23 tests**. Other numbers (tables, paths, pages, LOC) are
> unchanged by the fixes.

**Inspection date:** 2026-12-29 · **Mode:** read-only (no application code modified)
**Inspected by:** Principal Engineer (agent), this session's branch `arena/9cbf0bfe-resturent`
**Evidence standard:** every claim below is either a file reference in the repository, a command
whose output is quoted, or a connector response quoted verbatim. Where something could not be
verified it says **NOT VERIFIED** instead of assuming.

---

## 0. Executive summary — read this first

### 0.1 The inspection's single most important finding

**This session's branch is empty of code.** The ServeMind application exists in two other places
and in no single one:

| Where                                                            | What it is                                                                                                                                                                     | State on 2026-12-29           |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| Branch `arena/9cbf0bfe-resturent` (this branch)                  | This session's branch. `AGENT_BRIEF.md` + `docs/*` only (created 2026-12-29 in the previous step).                                                                             | No code.                      |
| Branch `arena/8c28ad4c-resturent` (sibling, **unmerged**, no PR) | The (only) actual ServeMind implementation: 14 commits, 2026-12-01 → 2026-12-05, M0–M3 "complete" by its own tracker. **Inspected from a read-only mirror at `/tmp/sibling`.** | Real, tested, green — see §3. |
| Connected platforms                                              | Supabase (1 project, **INACTIVE / paused**), Vercel (`servemind-dashboard` = a static HTML file, unrelated), Google Drive (PRD + briefs + 3 static dashboard HTML mockups)     | Nothing hostable.             |

This audit is therefore written against **the sibling branch as the existing system**, because
that is what exists. Every path quoted in this document (`apps/…`, `packages/…`, `docs/…`) is a
path **on `arena/8c28ad4c-resturent`**, not on this branch. They are not yet present here (D-003).

### 0.2 What "the Readdy project, its GitHub repository" turned out to be

The prompt asks to inspect _the Readdy project_. After inspecting every connected surface:

- **Readdy is not a connected app to this session** (connected apps: Google Drive, Supabase, Vercel;
  no Readdy connector exists in the session's tool list).
- **No Readdy-generated project exists in the GitHub repository** — no branch, no commit, no
  `README` mention, no `gh repo list` hit (account has two repos: `Resturent`, `Argus`).
- **No Readdy-generated project exists in Google Drive** — `search_files` for `Readdy`, `react`,
  `App` returned 0 files among the owner's 17 Drive files.
- The only visual-builder artifacts that exist are **three static HTML dashboard mockups in Drive**
  (`ServeMind_Dashboard.html` 526 KB, `..._v2_OurPlan.html` 553 KB, `..._v3_logo.html` 71 KB, plus
  `RESTAURANT_OS_DASHBOARD.html` 520 KB and `ServeMind_Logo.png`): plain HTML/CSS/JS with a
  `<style>` block, no React, no build tooling, no backend calls. They are **design references**, not
  an application. Their design tokens are recorded in `docs/design/DESIGN.md` on the sibling branch.

⇒ Recorded as **D-002** in `docs/DECISIONS.md`. No frontend code will be written or replaced until
the owner answers. The working assumption used for this audit: **the sibling branch's Next.js apps
are "the project"** and the Drive HTML mockups are visual references only.

### 0.3 "Spec Parts I–XIX, Modules 1–10, Sections 6.1–6.6, Spec 5.2, D1–D13"

**None of that structure exists in any document reachable from here.** Searched: workspace, git
history on all branches (`git log --all`), every file on the sibling branch, Drive full-text search
(`fullText contains 'Part II'`, `'four-layer'`, `'D13'`, `'Modules 1 to 10'`, `'6.6'`), GitHub
(no issues, no PRs, no discussions). Full evidence in `docs/audit/GAP_ANALYSIS.md` §0.

What exists instead: **`docs/PRD.md`** (1,365 lines, imported verbatim from Drive " ServeMind Pd",
the owner's complete PRD + system specification, v1.0) and three sibling-authored documents
(`SYSTEM_ARCHITECTURE.md` v1.0, `DATABASE_SCHEMA.md` v1.5, `DEVELOPMENT_MASTER_PLAN.md` v1.0).
`GAP_ANALYSIS.md` is therefore mapped to the **PRD's own sections** (§1–§20, Modules A–I,
sub-sections A1…I3) and says so; the un-locatable spec items are recorded as **D-005/D-006/D-007**
(the Parts/Modules numbering, the "four-layer architecture in Spec Part II", the "Spec 5.2 table
list", and the team-lead decisions **D1–D13**) and marked _blocked on source_.

### 0.4 Supabase — the one question the prompt explicitly asks

| Question                                                                 | Answer (verified)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Can migrations be applied to the Supabase project from this environment? | **Not by Supabase CLI. Not right now.** The only project (`xuitlyuevfiqgwphrldx`, "Google ai studio QRAUM", ap-south-1, PG 17.6.1) is **INACTIVE**. Management API calls fail: `execute_query` → `400 "Database is possibly not accessible at the moment"`; `list_migrations` → `544 "Connection terminated due to connection timeout"`; `get_project_health` → `400 "No active services for this project"`. The Supabase CLI v3.8.0 runs here (`npx supabase --version` → `3.8.0`) but has **no access token** (`SUPABASE_ACCESS_TOKEN` unset; `supabase projects list` → "Access token not provided"), and there is **no Docker** in the sandbox for a local stack. Direct network to `xuitlyuevfiqgwphrldx.supabase.co` does not resolve (sandbox outbound allowlist). |
| What edge functions exist?                                               | **None.** `list_edge_functions` → `{"items": []}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| What tables/policies exist?                                              | **Cannot be read** while the project is paused (same 400/544 errors). No migration has ever been applied through this connector. Storage/auth scheme: default publishable + secret key exist; no secrets configured (`list_secrets` → `[]`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Auth config (read successfully)                                          | `site_url: http://localhost:3000`, no redirect allow-list, email signup enabled, email confirmation required (`mailer_autoconfirm: false`), phone auth off, no OAuth providers, `password_min_length: 6`, refresh-token rotation on, MFA TOTP available. Essentially a **default** config of a project created 2026-05-18 and never touched.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| How will migrations be applied?                                          | See `SECURITY_PLAN.md` §7 and `DEVELOPMENT_ROADMAP.md` M0. Summary: (1) owner restores the paused project **or** creates a dedicated ServeMind project (commercially significant → D-004); (2) migrations become `supabase/migrations/*.sql`; (3) applied **via the Supabase connector's `create_migration`/`execute_query` (works when the project is active) as the primary path**, and via `supabase db push` with `SUPABASE_ACCESS_TOKEN` in CI as the secondary path; (4) verified by re-reading `list_migrations` + a smoke query. Today the existing 9 migrations target plain Postgres/PGlite through Drizzle (`pnpm db:migrate`), **not** Supabase.                                                                                                              |

### 0.5 The rest of this audit

§1 what exists per surface · §2 what works (how verified) · §3 independent re-verification this
session · §4 mock / hardcoded data, every location · §5 unfinished flows & known gaps · §6 existing
bugs & defects found during this audit · §7 dependency list with versions · §8 how to reproduce
this inspection.

---

## 1. What exists — per inspected surface

### 1.1 GitHub repository (`kashifiltaf0-max/Resturent`, public)

| Ref                                       | Commit    | Date       | Content                                                                                                                                                                                                     |
| ----------------------------------------- | --------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main`                                    | `c8368de` | 2026-11-30 | `README.md` only ("A new experince for resturents")                                                                                                                                                         |
| `arena/9cbf0bfe-resturent` (this session) | `46d87ea` | 2026-12-29 | `AGENT_BRIEF.md`, `docs/PRODUCT_THESIS.md` (placeholder), `docs/TECHNICAL_SPECIFICATION.md` (placeholder), `docs/DECISIONS.md` (D-001…D-004), `docs/README.md`, updated `README.md`                         |
| `arena/8c28ad4c-resturent` (sibling)      | `f065121` | 2026-12-05 | **The implementation.** 304 files, ~45,500 lines of TS/TSX/SQL, 14 commits, pnpm monorepo, 9 SQL migrations, 5 seed files, 18 test files, 10 ADRs (0001–0010), 3 authored specs, 128-path OpenAPI, 58 pages |
| PRs                                       | —         | —          | none (open or closed); **nothing has ever been merged into `main`**                                                                                                                                         |

Sibling commit sequence: `55a819b` import Drive docs → `7100e78` M0 foundation → `e8b4114` author 3
specs → `8dce54a` M1 API/DB → `e620f49` M1 screens → `96b3497` docs → `0bf438c` M2 catalogue → `17c57d0` nav → `0feb73e` prettier → `fa1d394` M2b ordering loop → `adac19e` fix → `4ab41f6` M2c kitchen operations → `5ca50c9` seed shift → `f065121` M3 payments/POS.

### 1.2 Monorepo layout (sibling branch)

```
apps/
  api/              Fastify 5 modular monolith — 16 module dirs (15 domain + health), 128 documented paths, 111 tests
  customer-web/     Next.js 16 guest app — 10 pages (/t/[token]/*), 0 tests
  management-web/   Next.js 16 staff/owner app — 48 pages (/app/*, /sign-in, /register, …), 0 tests
packages/
  database/         Drizzle schema (10 table files + base/index, 54 tables), 9 migrations, 5 seed files, dual driver
                    (PGlite for dev/tests, postgres for real), CLI (migrate/reset/seed/status/ping)
  contracts/        TypeBox HTTP schemas shared API ↔ clients (6 files, 4 tests)
  design-tokens/    Two-layer CSS custom properties (tokens.css, 238 lines)
  ui/               React primitives (button, card, field, badge, select, notice, gallery)
docs/               36 markdown files: PRD, 3 authored specs, 10 ADRs (+README), 12 engineering docs,
                    design, planning tracker, openapi.json (136,852 lines)
infrastructure/     docker-compose for Postgres+Redis (optional, unused in dev)
scripts/            setup-env.mjs + 4 acceptance harnesses (live-m2c 56 checks, live-m3 53,
                    live-pos 106, seed-demo)
tests/              README only (no E2E suite; Playwright never installed)
.github/workflows/  CI: verify (format, lint, types, 127 tests, build, OpenAPI drift) + database
                    (migrations against real Postgres 16, replay, reset)
```

### 1.3 Database (from `packages/database/migrations/*.sql`, all in schema `app`)

- **54 tables** — full list in `docs/audit/DATABASE_SCHEMA.md` §2 of this audit set. 48 of them have
  **RLS enabled and forced** (`ENABLE` 48 = `FORCE` 48 across migrations 0001/0003/0006/0007/0008).
  The 6 without RLS: `users`, `user_profiles`, `sessions`, `password_reset_tokens`, `permissions`,
  `role_permissions` — global identity/reference tables reached only through security-definer
  functions.
- **48 RLS policies**; 9 `SECURITY DEFINER` functions with pinned `search_path`:
  `current_organization_id`, `set_updated_at`, `auth_memberships_for_user`, `invitation_by_token`,
  `table_qr_by_token`, `published_menu_for_branch`, `guest_table_context`, `ensure_guest_session`,
  `guest_order_lookup`.
- **11 append-only tables** enforced by `REVOKE UPDATE, DELETE` from `app_api`: `audit_logs`,
  `outbox_events`, `menu_versions`, `product_price_history`, `order_status_history`,
  `order_item_modifiers`, `kitchen_ticket_items`, `order_edits`, `payment_transactions`,
  `bill_items`, `receipts` (+ `payment_webhook_events` DELETE revoked).
- Roles: `app_api` (unprivileged, all tenant transactions run `set local role app_api` inside
  `withTenant`, ADR-0009 — **this is what makes RLS actually enforce**, since the connecting role
  is the table owner and owners bypass RLS) and the owner/migration role.
- Money is `numeric(14,4)` (decimal strings, converted to BigInt scaled integers in
  `apps/api/src/platform/money.ts`); quantities `numeric(14,6)`; rates `numeric(9,6)`;
  timestamps `timestamptz`.
- **9 migrations**: `0000_foundation` (schema, roles, helper, grants) → `0001_platform_foundation`
  (16 tables) → `0002_auth_lookup_functions` → `0003_catalog_menus_and_floor` (24 tables) →
  `0004_public_menu_lookups` → `0005_restaurant_profile` → `0006_ordering_and_sessions` (10 tables)
  → `0007_operations` (5 tables) → `0008_payments` (8 tables).
  Drizzle snapshot/journal bookkeeping in `migrations/meta/` (7 snapshots; `_journal.json` lists 9).
- **5 seeds** (reference data only, idempotent): `0001_access_control` (21 permissions + 4 system
  roles), `0002_catalog_permissions` (+10 → 31), `0003_order_permissions` (+7 → 38),
  `0004_operations_permissions` (+4 → 42), `0005_payments_permissions` (+9 → 51). Final:
  **51 permissions**; role grants: owner 51, administrator 48, manager 40, staff 21.

### 1.4 API surface (128 OpenAPI paths under `/api/v1` + `GET /`, `/health`, `/health/ready`)

By tag: Operations 24 · Catalogue 22 · Menus 16 · Payments 12 · Floor 10 · Public ordering 10 ·
Branches 9 · Authentication 8 · Bills 7 · Organizations 6 · Restaurants 6 · Members 6 · POS 6 ·
Roles 5 · Orders 5 · Account 2 · Assets 2 · Invitations 2 · Platform 2 · Public 2 · Audit 1.

Route modules in `apps/api/src/modules/` — **16 directories**: `assets`, `audit`, `auth`,
`branches`, `catalog`, `floor`, `health`, `members`, `menus` (incl. `public.routes.ts`),
`operations`, `orders` (guest + staff), `organizations`, `payments`, `restaurants`, `roles`, `users`.
Platform: config (Zod), errors (single envelope `{error:{code,message,details?}}`), logging
(pino + redaction + request id), auth (jose HS256, sid-bound access token, rotating opaque refresh
token hashed in DB), tenant transaction helper (`withTenant`), OpenAPI.

> **Naming note:** the sibling's authored `SYSTEM_ARCHITECTURE.md` describes a _target_ of "29
> domain modules" (a design inventory, not code). Only **16 module directories exist** in the API.

### 1.5 Web apps

- **customer-web** (guest, mobile-first), 10 pages: `/` (entry), `/t/[token]` (session start),
  `/t/[token]/menu`, `/t/[token]/item/[productId]`, `/t/[token]/cart`, `/t/[token]/checkout`,
  `/t/[token]/orders`, `/t/[token]/order/[orderId]`, `/t/[token]/order/[orderId]/review`,
  `/design`. Uses SSE for live status, server re-prices every line (guest sends no prices).
- **management-web** (staff/owner), 48 pages: auth (sign-in, register, forgot/reset password,
  accept-invitation), onboarding, account, restaurant (profile, categories, products (+new),
  modifiers, menus (+preview), pricing), branches (new, settings, hours, floor, qr-codes),
  tables, team, roles, settings/organization, reviews, orders (incoming, history, detail),
  kitchen, operations, preparation, exceptions, POS (dashboard, bills, bill payment, payment
  detail, refund, receipt, transactions, closing), `/design`. Uses SSE for kitchen/operations.
- No Stitch/Readdy import happened: `docs/design/STITCH_MCP.md` records the MCP could not be
  driven; screens were hand-built on the token system (screens inventory columns say "✅ built",
  "Stitch" column records the _idea_ only).

### 1.6 Connected platforms

| Platform     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Google Drive | 17 files. Project docs: " ServeMind Pd" (PRD, id `1TV8EwE8nfEvN44CrEkQ-urEaYIoLEKS9Br7OWAKe7lI`), "ROLE: Principal Software Architect", "Data base scheme", "Devolapment MasterPlane" (the three briefs), folder "Resturent" (contains those four). Design references: `ServeMind_Dashboard.html`, `_v2_OurPlan.html`, `_v3_logo.html`, `RESTAURANT_OS_DASHBOARD.html`, `ServeMind_Logo.png`. Other unrelated files (HMPI-X proposal, school textbooks). **No Readdy project, no Product Thesis, no Master Technical Specification.**                                                                                                      |
| Supabase     | 1 project `xuitlyuevfiqgwphrldx` "Google ai studio QRAUM", org `lxhtgefquwjildgantyc`, ap-south-1, PG 17.6.1, created 2026-05-18, **INACTIVE**. 0 edge functions, 0 secrets, default auth config, default publishable + secret keys exist. Not ServeMind-branded; no evidence it was ever used for ServeMind.                                                                                                                                                                                                                                                                                                                              |
| Vercel       | 2 projects. `servemind-dashboard` (prj_dBNyU11ri43sNd8ZsLCgpqwI6m1M, team `team_iBkxrDDUf4vizDGaYoAR6yvZ`, framework "astro", build `mkdir -p dist && cp index.html dist/index.html`, install `echo skip-install`, output `dist`, latest production deployment `dpl_3WzB1zPaYegWsrEr9EbDr44taiWJ` READY at alias `servemind-dashboard-sooty.vercel.app`; deployment files = one `index.html`) — a **static one-page HTML**, not connected to the GitHub repo (`gitProviderOptions.createDeployments: "disabled"`). `v0-school-learning-platform` — unrelated (v0 school project). **No deployment of the ServeMind apps exists anywhere.** |
| GitHub       | `kashifiltaf0-max`; repos `Resturent` (public) and `Argus` (unrelated); no PRs, no issues; Actions CI present on sibling branch only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

---

## 2. What works — and how each claim is evidenced

Evidence classes: **[R]** = re-verified by me in this session; **[D]** = documented on the sibling
branch with cited file evidence, not re-run by me; **[N]** = NOT VERIFIED.

| Capability                      | State              | Evidence                                                                                                                                                                                                                                 |
| ------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install from lockfile           | works              | [R] `pnpm install --frozen-lockfile` in `/tmp/sibling` → "Done in 10.7s" (pnpm 9.15.4 installed via npm; Node 22.22.3)                                                                                                                   |
| Format check                    | works              | [R] `pnpm format:check` → "All matched files use Prettier code style!" exit 0                                                                                                                                                            |
| Lint                            | works              | [R] `pnpm lint` (eslint 9 flat) exit 0                                                                                                                                                                                                   |
| Type check (strict TS)          | works              | [R] `pnpm typecheck` across 7 workspaces exit 0                                                                                                                                                                                          |
| Unit/API tests                  | **127/127 pass**   | [R] `pnpm test`: api **111** (14 files), database **8** (2), contracts **4** (1), ui **4** (1); customer-web & management-web: 0 test files (`--passWithNoTests`)                                                                        |
| Migrations replay from empty DB | works              | [R] database tests build an in-memory PGlite, apply 9 migrations, assert 9 recorded, assert 9 functions exist, assert replay is a no-op                                                                                                  |
| Seeds idempotent                | works              | [R] seeds.test.ts (3 tests) asserts 51 permissions and role grant map                                                                                                                                                                    |
| RBAC & tenancy isolation        | works at API level | [R] rls.test.ts, tenancy.test.ts, rbac.test.ts pass (2-org isolation, cross-tenant 404, branch-scope, last-owner guard)                                                                                                                  |
| Guest ordering loop             | works              | [R] ordering.test.ts passes; [D] live-m3.mjs 53/53 on 2026-12-03; [N] not re-run by me (needs a live server + seed script)                                                                                                               |
| Kitchen operations              | works              | [R] operations.test.ts passes; [D] live-m2c.mjs 56/56; [N] not re-run                                                                                                                                                                    |
| Payments/bills/POS              | works (simulated)  | [R] payments.test.ts (12 cases) passes; [D] live-pos.mjs 106/106; [N] not re-run. **No live payment provider** — README says so explicitly; `PAYMENT_PROVIDER=stripe` refused at startup                                                 |
| Build (`pnpm build`)            | [N]                | I did not run `next build` (slow, and not needed for this audit). Sibling tracker says build renders 48 management + 11 guest routes. CI runs it.                                                                                        |
| Real-Postgres migrations        | [N]                | CI job `database` runs against `postgres:16` (migrate, replay, status, reset). **One defect found in that path — see §6 BUG-01.**                                                                                                        |
| OpenAPI current                 | works              | [R] 128 paths counted from `docs/api/openapi.json`; openapi.test.ts passes                                                                                                                                                               |
| Browser E2E (Playwright)        | **does not exist** | no Playwright dependency, no browser in the sandbox; `tests/` has only README. Tracker T-29                                                                                                                                              |
| Realtime (SSE)                  | implemented        | EventSource in management kitchen/operations and guest order page; 2 SSE endpoints (`/operations/branch/{id}/stream`, `/public/tables/{token}/orders/{orderId}/stream`); [D] verified over HTTP by live harnesses; [N] browser behaviour |
| Push notifications / email      | **does not exist** | no mailer, no notification table; invitations return tokens via API only                                                                                                                                                                 |

---

## 3. Independent re-verification performed this session

All on a read-only archive of `arena/8c28ad4c-resturent` extracted to `/tmp/sibling` (the repo
itself was not touched; `git status` on this branch clean apart from the previous step's docs).

| Command                                                                                        | Result                                                                                              |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `git archive origin/arena/8c28ad4c-resturent \| tar -x -C /tmp/sibling`                        | 304 files extracted                                                                                 |
| `npm i -g pnpm@9.15.4 && pnpm install --frozen-lockfile`                                       | ok, 10.7s, node_modules 704 MB                                                                      |
| `pnpm format:check`                                                                            | PASS (exit 0)                                                                                       |
| `pnpm lint`                                                                                    | PASS (exit 0)                                                                                       |
| `pnpm typecheck`                                                                               | PASS (exit 0)                                                                                       |
| `pnpm test`                                                                                    | PASS — api 111/111 (14 files, 180 s), database 8/8, contracts 4/4, ui 4/4 = **127 tests, 0 failed** |
| Count migrations / tables / RLS / policies / append-only                                       | 9 / 54 / 48 enabled+forced / 48 / 11 (+1 delete-revoked)                                            |
| Count OpenAPI paths                                                                            | 128 (get 69, post 57, patch 19, delete 14, put 4)                                                   |
| Count pages                                                                                    | 58 (customer-web 10, management-web 48)                                                             |
| Count test files                                                                               | 18 (api 14, database 2, contracts 1, ui 1)                                                          |
| `npx supabase --version`                                                                       | `3.8.0` (works); `supabase projects list` → "Access token not provided"                             |
| Supabase connector: `list_projects`                                                            | 1 project, status **INACTIVE**                                                                      |
| Supabase connector: `list_edge_functions`                                                      | `[]`                                                                                                |
| Supabase connector: `execute_query`                                                            | ERROR 400 "Database is possibly not accessible at the moment"                                       |
| Supabase connector: `list_migrations`                                                          | ERROR 544 connection timeout                                                                        |
| Supabase connector: `get_project_health`                                                       | ERROR 400 "No active services"                                                                      |
| Supabase connector: `get_auth_config`                                                          | default config (site_url localhost:3000, email+password, confirm email required)                    |
| Supabase connector: `list_secrets` / `list_api_keys`                                           | `[]` / publishable + secret default keys only                                                       |
| `curl https://xuitlyuevfiqgwphrldx.supabase.co/rest/v1/`                                       | DNS not resolvable from sandbox (outbound allowlist)                                                |
| Drive `list_files` (17 files) + `search_files` (thesis / specification / Readdy / React / App) | no matching docs; full text of " ServeMind Pd" matches PRD.md on sibling branch                     |
| `gh pr list --state all`, `gh issue list --state all`                                          | both empty                                                                                          |
| `du`-free LOC count                                                                            | 45,489 lines across `apps/` + `packages/` (`*.ts`/`*.tsx`/`*.sql`)                                  |

Things I did **not** re-run and therefore do not claim: `pnpm build`, the three live acceptance
harnesses (`live-m2c/m3/pos`), the real-Postgres CI job, any browser interaction.

---

## 4. Mock, demo or hardcoded data — every location found

The codebase is unusually clean on this point: **no mock API layer and no embedded sample dataset in
production paths**. Complete inventory of what _is_ demo/sample/test-flavoured, by location:

| Location                                                                                                                                                                                                                                                                      | What                                                                                                                                                                                                                                                                       | Classification                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `scripts/acceptance/seed-demo.mjs` (383 lines)                                                                                                                                                                                                                                | Drives the **public API** to create a demo tenant (`Ember Group <ts>`, `Ember Kitchen`, branch `Gulberq…`, `demo-<ts>@serve-mind.test`, password `correct-horse-battery-staple`), menu, table QR, open shift, sample bill + cash/card payment. Prints guest URL + sign-in. | **Dev-only tooling, not imported by app code.** Not run in production. Hardcoded password is a demo credential — never a real one.                                                   |
| `scripts/acceptance/live-m2c.mjs` (592), `live-m3.mjs` (422), `live-pos.mjs` (831)                                                                                                                                                                                            | Live HTTP acceptance harnesses that assert real responses; create their own throwaway tenants.                                                                                                                                                                             | Dev-only verification.                                                                                                                                                               |
| `apps/api/src/modules/payments/payments.service.ts:80-82`                                                                                                                                                                                                                     | On first use of a branch's till, `card_terminal`, `card_online`, `wallet` payment methods are auto-seeded with `provider: 'simulated'`.                                                                                                                                    | **Design decision (ADR-0010)**, labelled simulated in responses (`isSimulated: true`) — not fake data, but **no real provider exists**. Any "card" payment is simulated.             |
| `apps/api/src/modules/payments/provider.ts`                                                                                                                                                                                                                                   | `SimulatedProvider`: deterministic approve/decline (the "show me a declined payment" affordance), `mode: 'simulated'`, `verifiedAgainstProvider: false`.                                                                                                                   | Deliberate, documented, labelled (`isSimulated`, `mode`). This _is_ mock behaviour in a production path **for cards** — allowed only because it is explicitly reported as simulated. |
| `packages/ui/src/gallery.tsx`                                                                                                                                                                                                                                                 | `/design` living gallery: `placeholder="Ember & Oak"`, `defaultValue="owner@example.com"`, "Sample layout only — no data is fetched."                                                                                                                                      | Design-system demo screen, clearly labelled, not linked from business flows.                                                                                                         |
| `apps/*/app/design/page.tsx`                                                                                                                                                                                                                                                  | Design token gallery pages.                                                                                                                                                                                                                                                | Demo screens.                                                                                                                                                                        |
| `apps/api/test/fixtures.ts`, `*.test.ts` (14 files) + `packages/*/test`                                                                                                                                                                                                       | Test tenants (`Audit Group`, `Alpha Group`, `Menu Kitchen`, …), password `correct-horse-battery-staple`, in-memory PGlite.                                                                                                                                                 | Tests only.                                                                                                                                                                          |
| `packages/database/seeds/*.sql`                                                                                                                                                                                                                                               | Permissions, 4 system roles, role→permission grants. **Reference data only** — no demo org/user/restaurant. `packages/database/src/seed.ts:17-19` states this rule and enforces it by policy.                                                                              | Legitimate reference seeds.                                                                                                                                                          |
| Hardcoded UI strings `placeholder="…"` (≈25)                                                                                                                                                                                                                                  | Form input placeholders (`"No onions, extra spicy…"`, `"Search by name or SKU"`, …).                                                                                                                                                                                       | Not data.                                                                                                                                                                            |
| Hardcoded default config: `apps/api/src/platform/config/env.ts` `DEVELOPMENT_JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET` examples in `.env.example`; `site_url=http://localhost:3000` in Supabase auth config; `payment_methods` defaults; `organization_settings.currency = 'USD'` | Dev defaults / provisioning defaults                                                                                                                                                                                                                                       | Must be changed for production (production boot **refuses** the dev JWT secret — good).                                                                                              |
| The three Drive dashboard HTML files                                                                                                                                                                                                                                          | Static pages with hardcoded KPIs ("tier A/B/C" tenants, Islamabad/Peshawar city pills) and an embedded base64 logo.                                                                                                                                                        | **Design mockups only**, never imported.                                                                                                                                             |
| `docs/api/openapi.json` examples                                                                                                                                                                                                                                              | Schema examples in the OpenAPI document.                                                                                                                                                                                                                                   | Documentation.                                                                                                                                                                       |

No `faker`, `msw`, `nock`, `json-server`, `mock` folder, or `fixtures.json` exists anywhere
(`grep -rniE "mock|fake|dummy"` on `apps/`+`packages/` returned only the two comments quoted above
and `packages/database/src/cli.ts` help text).

---

## 5. Unfinished flows and known gaps (documented + observed)

From the sibling's own tracker (`docs/planning/IMPLEMENTATION_TRACKER.md`), README "Not yet built",
and my inspection:

| Milestone                      | State          | Notes                                                                                                                                                                                                              |
| ------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M0 foundation                  | ✅             | pnpm monorepo, CI, config, logging, errors, OpenAPI, design tokens, screen inventory                                                                                                                               |
| M1 platform core               | ✅             | auth, orgs, restaurants, branches, memberships, RBAC (51 permissions, 4 system roles), invitations, audit, tenant isolation tests                                                                                  |
| M2 restaurant & catalogue      | ✅             | profile, hours, seating areas, tables, QR codes, categories, products, variants, modifiers, menus, versioned publish snapshot, price history, branch overrides                                                     |
| M2b ordering loop              | ✅             | dining sessions, guest menu via security-definer lookup, cart→server-priced quote→idempotent order, tracking SSE, reviews                                                                                          |
| M2c kitchen ops                | ✅             | stations, tickets per station, start/ready/recall, accept/reject with refund decision, order edits, table release, attention queue, SSE                                                                            |
| M3 payments/POS                | ✅ (simulated) | bills, split, discount, void, cash with change, simulated card, refunds, receipts, shifts with variance + reconciliation, ledger                                                                                   |
| **M4 inventory & procurement** | ⏸ deferred     | ingredients, units, recipes/versions, inventory balances/movements, stock counts, transfers, wastage, suppliers, PO, goods receipt — **zero files** (`grep -ril 'ingredient\|recipe\|inventory' apps/api/src` → 0) |
| **M5 business intelligence**   | ⏸ deferred     | daily summaries, reporting snapshots, profitability, branch analytics, customer insights, expense records — none                                                                                                   |
| **M6 AI intelligence**         | ⏸ deferred     | no `ai_*` tables, no tool registry, no conversational assistant, no forecasts (`grep -ril 'ai_\|forecast\|recommend'` → 0)                                                                                         |
| **M7 production readiness**    | ⏸ deferred     | load/security testing, offline resilience, backup restore, pilot onboarding                                                                                                                                        |

Unfinished _flows_ inside otherwise-complete milestones:

1. **Guest payment** — the guest surface has no payment screen; the tracker marks `SCR-GST-07
Payment status` as M3 but the route `/t/[token]/payment` does not exist. Guests order and the
   bill is settled by staff at the till (bills module). **Order → bill is not automatic**; a staff
   member creates a bill from the POS (a dining-session bill can include orders).
2. **Delivery** — `orders.order_type` allows `delivery`, branch setting `accepts_delivery` exists
   (default false), but there is no delivery address, no delivery UI, no fleet/dispatch.
3. **Takeaway/QR for counter** — supported via `order_type` but only from the guest token flow —
   there is no public "takeaway QR" separate from a table token.
4. **Recommendations on the menu (PRD A3)** — none. Featured flag exists (`is_featured`) only.
5. **Reviews** — guest submit + staff read exist (`/reviews`, review screen); **no owner reply**
   (`review_responses` table not created), no complaint categorisation UI (field exists),
   no feedback analytics.
6. **Promotions / discounts / coupons (PRD C4)** — none (`grep promotion|coupon` → 0). Bill-level
   manual discount exists (with permission).
7. **Employees / rosters (PRD I, WS-18)** — none. Shifts reference the opening user, not an
   employee record.
8. **Outbox consumer** — `outbox_events` rows are written in-transaction (order placed, status
   change, etc.) and **nothing consumes them** (no worker, no dispatcher; grep for `processed_at`
   outside schema → 0). Realtime is in-process (SSE via the same API process), so the outbox is
   currently write-only. Documented in ADR-0007 as deferred.
9. **MFA "require_mfa" setting** exists on `organization_settings` but no MFA implementation.
10. **Password reset / invitation e-mail delivery** — tokens are generated and (invitation) returned
    through the API; there is **no mail transport**; a real invite acceptance e-mail is not sent.
11. **Printers, cash drawer hardware, PDF receipts** — none; receipts are print-ready HTML with a
    frozen snapshot.
12. **Offline mode** — none (PRD §10). No service worker, no local queue.
13. **Multi-language menu** — `locale` fields exist; no translated content tables (`menu_item`
    translations) exist beyond single-language text.
14. **Scheduled/time-based menus** (breakfast/lunch/dinner windows) — `branch_operating_hours` exists
    for branch hours, but menu availability schedules (PRD A2 "time-based menus") are not modelled.
15. **Platform super-admin (PRD §3.1)** — no platform-level admin role/screens; system roles are
    org-scoped (`organization_id = null` roles are templates, not a super-admin).
16. **Subscription/billing (PRD §13)** — `subscription_plans` etc. are specified in
    `DATABASE_SCHEMA.md` but not created; no SaaS billing code.
17. **Customer accounts, loyalty, campaigns (PRD H)** — none; guest is anonymous with a tracking
    token; `reviews` exist; `customers` table not created.
18. **E2E (Playwright)** — never installed; no browser in the sandbox (documented blocker B2 in
    `docs/engineering/AUDIT.md` §4).
19. **`/t/[token]/menu?q=` search & filters (SCR-GST-03)** and `/t/[token]/info` (GST-10) — marked
    M2 in the inventory but **no such routes exist** (customer-web has 10 pages, listed in §1.5).
20. **Menu search UI in guest app** — no search field in the built menu page (the inventory says
    M2). Verify: `apps/customer-web/app/t/[token]/menu/page.tsx` has no `q` parameter.

---

## 6. Bugs / defects found during this inspection

Only defects I can evidence are listed. They were found during the read-only audit (no code changes then) and **fixed in the follow-up round** — the "Fixed" column records what was changed and which test covers it.

| ID | Severity | Where | Defect | Evidence | Consequence | Fixed |
| ---------- | ------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **BUG-01** | **High (blocks real Postgres deployments)** | `packages/database/src/client.ts:62-63` | In the `postgres` driver branch, `ping()` calls `pgliteDb.execute(...)` — `pgliteDb` is the **PGlite** variable declared later in the other branch (`const pgliteDb = drizzlePglite(...)` line 77). In the postgres branch it is never initialised, so `ping()` throws `ReferenceError: Cannot access 'pgliteDb' before initialization` (temporal dead zone). | Static read of lines 48-70; `grep -rn "driver: 'postgres'"` in tests → 0 matches (the postgres path is never unit-tested; the CI `database` job only runs the CLI: `migrate`, `status`, `reset` — **none of those call `ping()`**, so CI cannot catch it). | `GET /health/ready` on a real PostgreSQL deployment always returns **503** (`checks[0] = {name:'postgres', status:'error'}`), which makes any load balancer/orchestrator pull the healthy API out of service. PGlite (dev/tests) is unaffected. Reproduction: set `DATABASE_DRIVER=postgres` + `DATABASE_URL`, start API, `curl localhost:4000/health/ready` → 503. | **Fixed** — `packages/database/src/client.ts`: the postgres branch `ping()` now runs `db.execute(sql`select 1`)` on its own handle. Regression test `packages/database/test/postgres-ping.test.ts` speaks enough of the wire protocol to prove the query crosses the socket (restoring the old line makes it fail with the original `ReferenceError`). |
| **BUG-02** | Medium (config hygiene) | `apps/api/src/modules/payments/provider.ts:136,178,185` | Reads `process.env.PAYMENT_WEBHOOK_SECRET` / `PAYMENT_PROVIDER` directly, bypassing the Zod `EnvSchema` (`apps/api/src/platform/config/env.ts`), whose header states "Nothing else in the codebase reads `process.env`". `PAYMENT_PROVIDER` and `PAYMENT_WEBHOOK_SECRET` are **not declared** in the schema at all, so a malformed value cannot fail-fast and no type is enforced. | file reads; `grep -n "PAYMENT" env.ts` → 0 hits | No validation/defaulting; a typo silently disables webhooks (`secret` undefined ⇒ every callback rejected) or turns card methods off. Contradicts the project's own documented rule. | **Fixed** — `PAYMENT_PROVIDER` and `PAYMENT_WEBHOOK_SECRET` are in the Zod `EnvSchema` (`apps/api/src/platform/config/env.ts`), validated once at boot (`PAYMENT_PROVIDER` in `none | cash | manual | simulated`; anything else — `stripe` included — is refused at startup). `provider.ts` no longer reads `process.env`: the resolved `config.payments` is passed routes → service → adapter. Tests: `apps/api/test/config.test.ts` (4 cases) and a `PAYMENT_PROVIDER=manual` API case in `payments.test.ts`; the webhook test now passes the secret via `configOverrides` instead of mutating `process.env`. |
| **BUG-03** | Low–Medium | `apps/ci`, `pnpm test` for web apps | `apps/customer-web` and `apps/management-web` declare `"test": "vitest run --passWithNoTests"` and have **0 test files**; `pnpm test` reports pass even though 58 pages are completely untested at unit level. | `find apps/customer-web -name '*.test.*'` → 0; same for management-web | The "127 tests" figure covers API + packages only. UI regressions are caught only by `next build`/tsc. | **Fixed** — both web apps gained `vitest.config.ts` + tests, and `--passWithNoTests` was removed so a missing test file fails: `apps/customer-web/test/{cart,money}.test.ts` (16 cases: cart identity/merge/cap, checkout payload stripping, storage round-trip and corruption, money/percent formatting, checkout key) and `apps/management-web/test/api.test.ts` (7 cases: bearer token, 204, error envelope → `ApiError`, refresh-once + retry, failed refresh drops the session with no loop). Web tests: 0 → 23. Pages remain smoke-covered only by `next build`; browser E2E is still the M2.5 Playwright item. |
| **BUG-04** | Low | `packages/ui/package.json` exports `./styles.css` → `./src/styles.css` | File does not exist (`ls packages/ui/src` → no styles.css). Any consumer importing `@restaurant-os/ui/styles.css` would fail the build. | ls output | Latent only: current consumers import `design-tokens` CSS instead. | **Fixed** — both dangling CSS exports were removed rather than given invented files (`design-tokens` `./theme.css`, `ui` `./styles.css`; `tokens.css` is the documented single stylesheet). Each package now tests that every path in its `exports` map exists on disk: `packages/design-tokens/test/tokens.test.ts` (also the `tokens.test.ts` its source comment promised: mirror ↔ CSS sync, chart order, intent tones; the package gained a `test` script) and `packages/ui/test/exports.test.ts`. |
| **BUG-05** | Low | `apps/management-web/package.json` | `"@restaurant-os/contracts": "workspace:^"` — inconsistent with `workspace:*` used everywhere else (lenient, not a known failure). | package.json diff | Cosmetic. | **Fixed** — `apps/management-web/package.json`: `workspace:^` → `workspace:*`; lockfile specifier updated, resolved link unchanged. |
| **BUG-06** | Info (documentation drift) | README.md (sibling) `M3` paragraph | Says a payment row is "stamped `is_simulated`". No column and no response field named `is_simulated` exists; the API returns `isSimulated: true` (camelCase) computed from `provider === 'simulated'` (`payments.service.ts:259,900`). | grep `is_simulated` → 0; grep `isSimulated` → 40 in OpenAPI | Readers look for a column that doesn't exist. | **Fixed as code, not only docs** — migration `packages/database/migrations/0009_payment_is_simulated.sql` adds `payments.is_simulated boolean not null default false` and backfills rows whose `provider = 'simulated'`; the column is in `packages/database/src/schema/payments.ts`, the simulator stamps rows on insert, and the API reads the stored column instead of re-deriving `provider === 'simulated'`. Tests: `migrations.test.ts` (column exists, 10 migrations applied) and a `payments.test.ts` case asserting the cash row is `false` and the card row is `true` in the database. |
| **BUG-07** | Info | `apps/api/package.json` | `"@fastify/cookie": "11"` — range, not exact pin, unlike every other dependency. `"jose": "6"` same. | package.json | Supply-chain reproducibility is marginally weaker than the rest of the file. | **Fixed** — `apps/api/package.json`: `@fastify/cookie` pinned `11.1.5`, `jose` pinned `6.2.19`; `pnpm-lock.yaml` specifiers updated (the resolved versions were already those). |

Not bugs, but traps worth recording — from `docs/engineering/AUDIT.md` §10 and §11:

- PGlite is single-process; running `pnpm db:migrate` while the API holds `.data/pglite` corrupts
  the directory (recovery: stop server, delete `apps/api/.data/pglite` (or `.data/pglite`), migrate, seed, run `seed-demo.mjs`).
- `pos_shifts` has no `updated_at`; the `set_updated_at` trigger was (correctly) not applied to it.
- Realtime is **in-process SSE only** — two API instances do not share streams, and there is no
  cross-process fan-out (outbox unconsumed).
- `withTenant` runs `set local role app_api`; any new code path that forgets `withTenant`
  runs as owner and **bypasses RLS silently** (this was the exact defect found and fixed in M2c —
  ADR-0009). A future module can reintroduce it; a test guard exists (`rls.test.ts`) but only for
  paths it exercises.

---

## 7. Dependencies with versions (from `package.json` files + lockfile resolved versions)

**Runtime/platform:** Node ≥ 22 (`engines`, `.nvmrc` = 22), pnpm 9.15.4, TypeScript 5.9.3 (strict),
PostgreSQL (PGlite 0.6.1 for dev/tests; `postgres` 4.2.0 driver for real DB), Ubuntu GitHub Actions.

| Workspace                  | Package                                                         | Declared             | Resolved (lockfile)                       |
| -------------------------- | --------------------------------------------------------------- | -------------------- | ----------------------------------------- |
| **root** (dev)             | eslint                                                          | 9.39.5               | 9.39.5                                    |
| root                       | @eslint/js                                                      | 9.39.5               | 9.39.5                                    |
| root                       | eslint-config-prettier                                          | 10.1.9               | 10.1.9                                    |
| root                       | eslint-plugin-react-hooks                                       | 7.1.1                | 7.1.1                                     |
| root                       | globals                                                         | 17.14.0              | 17.14.0                                   |
| root                       | prettier                                                        | 3.10.1               | 3.10.1                                    |
| root                       | typescript                                                      | 5.9.3                | 5.9.3                                     |
| root                       | typescript-eslint                                               | 8.74.0               | 8.74.0                                    |
| root                       | @types/node                                                     | 22.20.7              | 22.20.7                                   |
| **apps/api**               | fastify                                                         | 5.12.8               | 5.12.8                                    |
| apps/api                   | @fastify/cookie                                                 | 11                   | 11.1.5                                    |
| apps/api                   | @fastify/cors                                                   | 11.4.3               | 11.4.3                                    |
| apps/api                   | @fastify/swagger                                                | 9.9.5                | 9.9.5                                     |
| apps/api                   | @fastify/swagger-ui                                             | 6.1.5                | 6.1.5                                     |
| apps/api                   | @fastify/type-provider-typebox                                  | 5.2.0                | 5.2.0                                     |
| apps/api                   | @sinclair/typebox                                               | 0.34.52              | 0.34.52                                   |
| apps/api                   | ajv                                                             | 8.20.0               | 8.20.0                                    |
| apps/api                   | ajv-formats                                                     | 3.0.1                | 3.0.1                                     |
| apps/api                   | drizzle-orm                                                     | 0.45.4               | 0.45.4                                    |
| apps/api                   | dotenv                                                          | 18.0.10              | 18.0.10                                   |
| apps/api                   | jose                                                            | 6                    | 6.2.19                                    |
| apps/api                   | pino                                                            | 10.4.0               | 10.4.0                                    |
| apps/api                   | qrcode                                                          | 1.5.4                | 1.5.4                                     |
| apps/api                   | zod                                                             | 4.6.7                | 4.6.7                                     |
| apps/api (dev)             | pino-pretty                                                     | 13.2.0               | 13.2.0                                    |
| apps/api (dev)             | tsup                                                            | 9.0.0                | 9.0.0                                     |
| apps/api (dev)             | tsx                                                             | 4.23.15              | 4.23.15                                   |
| apps/api (dev)             | vitest                                                          | 3.2.7                | 3.2.7                                     |
| apps/api (dev)             | @types/qrcode                                                   | 1.5.5                | 1.5.5                                     |
| apps/api (dev)             | @types/node                                                     | 22.20.7              | 22.20.7                                   |
| apps/api (dev)             | typescript                                                      | 5.9.3                | 5.9.3                                     |
| **apps/customer-web**      | next                                                            | 16.4.6               | 16.4.6                                    |
| apps/customer-web          | react                                                           | 19.3.1               | 19.3.1                                    |
| apps/customer-web          | react-dom                                                       | 19.3.1               | 19.3.1                                    |
| apps/customer-web          | tailwindcss                                                     | 4.3.5                | 4.3.5                                     |
| apps/customer-web          | @tailwindcss/postcss                                            | 4.3.5                | 4.3.5                                     |
| apps/customer-web (dev)    | @types/react                                                    | 19.3.3               | 19.3.3                                    |
| apps/customer-web (dev)    | @types/react-dom                                                | 19.3.0               | 19.3.0                                    |
| apps/customer-web (dev)    | @types/node                                                     | 22.20.7              | 22.20.7                                   |
| apps/customer-web (dev)    | typescript                                                      | 5.9.3                | 5.9.3                                     |
| apps/customer-web (dev)    | vitest                                                          | 3.2.7                | 3.2.7                                     |
| **apps/management-web**    | next / react / react-dom / tailwindcss / @tailwindcss/postcss   | same as customer-web | 16.4.6 / 19.3.1 / 19.3.1 / 4.3.5 / 4.3.5  |
| apps/management-web (dev)  | @types/react, @types/react-dom, @types/node, typescript, vitest | same as customer-web | 19.3.3 / 19.3.0 / 22.20.7 / 5.9.3 / 3.2.7 |
| **packages/database**      | @electric-sql/pglite                                            | 0.6.1                | 0.6.1                                     |
| packages/database          | drizzle-orm                                                     | 0.45.4               | 0.45.4                                    |
| packages/database          | postgres                                                        | 4.2.0                | 4.2.0                                     |
| packages/database (dev)    | drizzle-kit                                                     | 0.31.11              | 0.31.11                                   |
| packages/database (dev)    | tsx                                                             | 4.23.15              | 4.23.15                                   |
| packages/database (dev)    | vitest                                                          | 3.2.7                | 3.2.7                                     |
| **packages/contracts**     | @sinclair/typebox                                               | 0.34.52              | 0.34.52                                   |
| packages/contracts (dev)   | vitest                                                          | 3.2.7                | 3.2.7                                     |
| **packages/ui**            | clsx                                                            | 2.1.1                | 2.1.1                                     |
| packages/ui                | tailwind-merge                                                  | 3.7.2                | 3.7.2                                     |
| packages/ui (peer)         | react / react-dom                                               | ^19 / ^19            | 19.3.1 (hoisted)                          |
| packages/ui (dev)          | react / react-dom                                               | 19.3.1 / 19.3.1      | 19.3.1                                    |
| packages/ui (dev)          | @types/react / @types/react-dom                                 | 19.3.3 / 19.3.0      | 19.3.3 / 19.3.0                           |
| packages/ui (dev)          | vitest                                                          | 3.2.7                | 3.2.7                                     |
| **packages/design-tokens** | (no dependencies)                                               | —                    | —                                         |

Not installed anywhere (relevant absences): Playwright, `@supabase/supabase-js`, `@supabase/ssr`,
Redis client (`ioredis`/`bullmq`), a mailer, an LLM SDK, an S3 client, a printer SDK, `pg` (uses
`postgres` instead), `msw`/`nock`/`faker`.

---

## 8. How to reproduce this inspection

```bash
# 1. Sibling branch → read-only mirror (the repo itself is untouched)
git fetch origin
git archive origin/arena/8c28ad4c-resturent | (mkdir -p /tmp/sibling && tar -x -C /tmp/sibling)

# 2. Verify claims independently
npm i -g pnpm@9.15.4
cd /tmp/sibling && pnpm install --frozen-lockfile
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test   # 127 tests, 0 failed

# 3. Count the artefacts (the numbers quoted throughout this audit)
grep -h -oE "CREATE TABLE( IF NOT EXISTS)? [a-z_\.\"]+" packages/database/migrations/*.sql | awk '{print $NF}' | sort -u | wc -l   # 54
grep -c "ENABLE ROW LEVEL SECURITY" packages/database/migrations/*.sql | awk -F: '{s+=$2} END{print s}'                        # 48
grep -h "REVOKE UPDATE, DELETE ON" packages/database/migrations/*.sql | sed -E 's/.*ON "app"\."([a-z_]+)".*/\1/' | sort -u       # 11 tables
node -e "const o=require('./docs/api/openapi.json'); console.log(Object.keys(o.paths).length)"                                # 128

# 4. The BUG-01 lines
sed -n '55,70p' packages/database/src/client.ts
```

---

_End of PROJECT_AUDIT.md. Related documents: `SYSTEM_ARCHITECTURE.md` · `GAP_ANALYSIS.md` ·
`DATABASE_SCHEMA.md` · `SECURITY_PLAN.md` · `FEATURE_STATUS_MATRIX.md` · `DEVELOPMENT_ROADMAP.md` ·
`DECISIONS.md`._
