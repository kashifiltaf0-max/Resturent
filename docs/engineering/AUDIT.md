# Repository Audit and Engineering Foundation

**Task:** PROMPT 0 — project audit and engineering foundation
**Date:** 2026-12-01
**Branch:** `arena/8c28ad4c-resturent`
**Author role:** Lead Software Architect / DevOps
**Scope:** prepare the repository for reliable development. No product features.

---

## 1. What the repository contained

Before this task the repository was a shell: a `README.md` and four documents imported from the
Google Drive folder `Resturent`.

```
Resturent/
├── README.md
└── docs/
    ├── README.md                            (import index)
    ├── PRD.md                               (ServeMind PRD + system specification, v1.0)
    ├── SYSTEM_ARCHITECTURE.brief.md          (instructions *for producing* SYSTEM_ARCHITECTURE.md)
    ├── DATABASE_SCHEMA.brief.md              (instructions *for producing* DATABASE_SCHEMA.md)
    └── DEVELOPMENT_MASTER_PLAN.brief.md      (instructions *for producing* DEVELOPMENT_MASTER_PLAN.md)
```

There was no `package.json`, no source code, no build, no tests, no CI, no database configuration,
no environment template and no design system. Every item below therefore had to be created rather
than adjusted.

### 1.1 Documents the task asked me to read

| Document                | Expected                  | Found                                             | Consequence                                                                                                                        |
| ----------------------- | ------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| PRD                     | Product requirements      | ✅ `docs/PRD.md` — complete, v1.0                 | Authoritative. Used for all product constraints.                                                                                   |
| System Architecture     | Approved technical design | ❌ Only the **brief** at audit time (now ✅ v1.0) | Technology choices were derived from PRD §7 and the brief, and recorded as ADRs; all six reconciled against the authored document. |
| Database Schema         | Approved data model       | ❌ Only the **brief** at audit time (now ✅ v1.0) | No domain tables were created then. Conventions documented, migration pipeline built; the 113-table model is now specified.        |
| Development Master Plan | Approved work breakdown   | ❌ Only the **brief** at audit time (now ✅ v1.0) | M0–M7 came from the brief; the authored plan now defines deliverables, acceptance criteria and gates.                              |

This was the single most important finding of the audit — see **Blocker B1**, now resolved.

---

## 2. Technology stack: approved vs. adopted

The PRD (§7 "System Architecture", §12 "Product Configuration and Extensibility", §18 "Critical
Product Principles") and the architecture brief fix the following as **approved**:

- multi-tenant SaaS from day one, organization ownership, branch-level isolation;
- modular monolith initially — explicitly **no** unnecessary microservices;
- PostgreSQL as the primary database;
- REST for application communication, WebSockets for live operations;
- event-driven background processing, Redis for caching and job coordination only;
- provider-independent AI that never writes to the transactional database directly;
- strict transactional consistency, auditability, observability.

Everything else (language, framework, ORM, frontend) was unspecified. The adopted stack and the
reasoning for each choice is in [`TECH_STACK.md`](TECH_STACK.md) and the ADRs. Summary:

| Concern          | Adopted                                                | Status vs. approved architecture                         |
| ---------------- | ------------------------------------------------------ | -------------------------------------------------------- |
| Language         | TypeScript 5.9, Node 22 LTS                            | Neutral                                                  |
| Backend          | Fastify 5, modular monolith, module folders per domain | ✅ satisfies "modular monolith, clear domain boundaries" |
| Database         | PostgreSQL, Drizzle ORM, SQL migrations                | ✅ satisfies "PostgreSQL primary datastore"              |
| Local database   | PGlite (PostgreSQL 17 compiled to WASM)                | ✅ same engine and SQL; no server needed                 |
| Web              | Next.js 16 App Router + React 19                       | Neutral                                                  |
| Styling          | Tailwind CSS v4 with semantic design tokens            | Neutral                                                  |
| Validation       | TypeBox for HTTP contracts, Zod for configuration      | Neutral                                                  |
| Realtime / Redis | Not installed yet                                      | ⏸ deferred to the milestone that first needs them        |
| AI layer         | Not started                                            | ⏸ deferred to M6                                         |

**Nothing in the approved architecture was changed.** The only decisions that touch it are
deferrals, recorded in ADR-0006.

---

## 3. Gaps found and how each was closed

| #   | Gap                         | Resolution                                                                                             | Evidence                                                                         |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 1   | No repository structure     | pnpm workspace: `apps/*`, `packages/*`, `docs/*`, `infrastructure/*`, `tests/*`                        | [`REPOSITORY_STRUCTURE.md`](REPOSITORY_STRUCTURE.md)                             |
| 2   | No backend runtime          | Fastify modular monolith with composition root, health probes, error contract                          | `apps/api`                                                                       |
| 3   | No frontend runtime         | Next.js guest + management apps sharing one design system                                              | `apps/customer-web`, `apps/management-web`                                       |
| 4   | No database connectivity    | Drizzle + dual driver (Postgres / PGlite), pooling, readiness probe                                    | `packages/database`                                                              |
| 5   | No migration tooling        | `drizzle-kit generate`, SQL migrations, CLI (`migrate`, `reset`, `seed`, `status`, `ping`)             | `packages/database/src/cli.ts`                                                   |
| 6   | No environment management   | `.env.example` per app, Zod-validated config, fail-fast startup, `pnpm setup`                          | `apps/api/src/platform/config/env.ts`                                            |
| 7   | No lint / format / types    | ESLint 9 flat config, Prettier 3, `tsc --noEmit` in strict mode                                        | `eslint.config.js`, `tsconfig.base.json`                                         |
| 8   | No tests                    | Vitest: 27 tests across config, contracts, UI, error handling, migrations, health                      | `pnpm test`                                                                      |
| 9   | No API documentation        | OpenAPI 3.0.3 generated from route schemas, Swagger UI at `/docs`, artefact at `docs/api/openapi.json` | `docs/api/openapi.json`                                                          |
| 10  | No logging/error convention | Pino with redaction, request correlation ids, single error envelope                                    | [`LOGGING_AND_ERRORS.md`](LOGGING_AND_ERRORS.md)                                 |
| 11  | No design system            | Two-layer token system + 8 primitives + living gallery at `/design`                                    | [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md)                                           |
| 12  | No screen plan for Stitch   | Screen inventory by role, prompt template, MCP capability notes, `DESIGN.md`                           | `docs/design/`                                                                   |
| 13  | No implementation tracking  | Tracker mapped to milestones M0–M7 and 21 workstreams                                                  | [`../planning/IMPLEMENTATION_TRACKER.md`](../planning/IMPLEMENTATION_TRACKER.md) |
| 14  | No CI                       | GitHub Actions: lint, format, types, tests, build, migration replay, real-Postgres job                 | `.github/workflows/ci.yml`                                                       |
| 15  | No local infrastructure     | Docker Compose for PostgreSQL + Redis for developers who want real services                            | `infrastructure/docker/docker-compose.yml`                                       |

---

## 4. Foundational blockers (reported, not worked around)

### B1 — The three downstream specifications did not exist — ✅ **Resolved**

`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md` and `DEVELOPMENT_MASTER_PLAN.md` were absent from the
repository _and_ from the Drive folder — only the briefs that commissioned them. This was reported as a
stop-and-raise item because domain tables, the M1 API contract and the milestone breakdown all derive
from those documents, and inventing them would have produced migrations destined for a rewrite.

**Resolution:** all three are now authored, in dependency order, against the stack already in place:

| Document                                                         | Version | Content                                                                                                                                    |
| ---------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [`../SYSTEM_ARCHITECTURE.md`](../SYSTEM_ARCHITECTURE.md)         | v1.0    | 29 modules, boundary rules, 10 end-to-end flows, API architecture, tenancy/security, AI design, event envelope, offline matrix, deployment |
| [`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md)                 | v1.3    | 114-table target (42 implemented), ER diagrams, ledgers and snapshots, indexing, RLS, transaction boundaries, retention                    |
| [`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) | v1.0    | 21 workstreams, M0–M7 with deliverables and acceptance criteria, quality gates, risks, change control                                      |

**Impact:** the foundation migration remains intentionally empty of product tables — still correct,
because the schema document now governs what gets created, and its §L.4 specifies that M1's first
migration covers tenancy, identity and access only. Product work (M1 onward) is **unblocked**.
**One decision changed during authoring:** ADR-0006 deferred realtime/analytics/AI persistence; the
specifications now fix those choices (SSE, transactional outbox, rebuildable summaries, dedicated `ai_*`
tables), recorded in [ADR-0007](../adr/0007-realtime-outbox-analytics.md).

### B2 — This sandbox cannot host PostgreSQL, Docker or Redis

The environment provides Node 22, npm/pnpm, git and Python; it has no PostgreSQL server, no Docker
daemon and no Redis, and outbound network is restricted to package registries. Rather than leave the
database unverifiable, the embedded PGlite driver (real PostgreSQL 17 compiled to WASM) is used for
local development, CI tests and the demo instance. The production `postgres` driver is implemented,
selected automatically by `DATABASE_URL`, and exercised by a dedicated CI job against `postgres:16`.

**Impact:** none on correctness of the code paths; the real-server path is verified in CI rather
than locally.
**Action for the team:** run `docker compose -f infrastructure/docker/docker-compose.yml up -d`
locally (or point `DATABASE_URL` at a managed instance) to work against a server.

### B3 — Google Stitch cannot be driven from here

Stitch exposes a hosted MCP endpoint (`stitch.googleapis.com`) that requires a Google API key and
OAuth/API-key authentication, and screen generation is asynchronous (minutes per screen). This agent
has no Stitch credentials and no MCP client, so **no screens were generated**.

**Impact:** none on the foundation. Everything Stitch needs is prepared: token definitions,
component conventions, a role-grouped screen inventory, a reusable prompt template, a `DESIGN.md`
for upload, and a documented import workflow.
**Action for the team:** follow [`../design/STITCH_MCP.md`](../design/STITCH_MCP.md) with a project
API key. Because Stitch output is HTML + screenshot, the import step is a manual re-implementation
against `@restaurant-os/ui` — by design, since Stitch HTML is not production code.

### B4 — Recorded, not blocking: realtime and caching are not installed

Redis, WebSockets and the event transport are approved but unused by any current code. Installing
them now would add infrastructure with no consumer — explicitly ruled out by the task
("do not create unnecessary infrastructure"). Deferred to M2 (realtime) and M3+ (Redis), tracked in
the tracker as `INF-06`/`INF-07`.

**Update at M2b:** realtime shipped as **SSE** with an in-process fan-out (ADR-0007), and no new
infrastructure was required — Fastify streams, and the browser's `EventSource` reconnects by itself.
Redis, WebSockets and a queue are still not installed; the transactional outbox is written on every
order event and consumed by nothing yet, which is where cross-instance delivery will come from.

---

## 5. Verification performed

Every claim below was executed in this workspace, not assumed.

| Check                         | Command                                      | Result                                         |
| ----------------------------- | -------------------------------------------- | ---------------------------------------------- |
| Dependency install            | `pnpm install`                               | 515 packages, no peer warnings                 |
| Formatting                    | `pnpm format:check`                          | clean                                          |
| Linting                       | `pnpm lint`                                  | 0 errors                                       |
| Types (7 workspaces, strict)  | `pnpm typecheck`                             | clean                                          |
| Tests                         | `pnpm test`                                  | 61 passed (48 API + 13 packages)               |
| Migration applies (in-memory) | `pnpm --filter @restaurant-os/database test` | 5 passed                                       |
| Migration applies (on-disk)   | `pnpm db:migrate`                            | `3 recorded migration(s)`                      |
| Idempotent replay             | `migrate()` twice                            | no error, still 3 records                      |
| API build                     | `pnpm --filter @restaurant-os/api build`     | success                                        |
| Web builds                    | `next build` ×2                              | success, 17 management routes, TS-checked      |
| API runtime                   | `GET /health`                                | `{"status":"ok",...}`                          |
| Readiness                     | `GET /health/ready`                          | `200`, postgres check `ok`, latency measured   |
| Error contract                | `GET /nope`                                  | `404` with `ErrorEnvelope`, request id present |
| OpenAPI                       | `GET /docs`, `GET /docs/json`                | `200`, 33 documented paths                     |
| Web → API proxy               | `GET localhost:3000/health`                  | API response through the Next rewrite          |
| Token compilation             | generated CSS                                | semantic tokens + dark overrides present       |

---

## 6. What a new developer can do after this task

1. `pnpm install && pnpm setup` — dependencies and local env files.
2. `pnpm db:migrate` — create the database (embedded, zero setup).
3. `pnpm dev` — API on `:4000`, guest app on `:3000`, management app on `:3001`.
4. Open `/docs` for the API reference, `/design` for the design system.
5. `pnpm check` — formatting, lint, types and tests in one command.

At M0 that was the whole product. After M2 the management app also offers restaurant setup, branch
settings and hours, floor and QR management, categories, products with variants and modifiers, pricing
and tax, and a menu builder with publishing and preview — all against a real API. Ordering, kitchen and
payments are still absent and are not dressed up as present.

---

## 7. M1 verification — platform foundation

Everything in this section was executed against the running stack (API on `:4000`, management app on
`:3001` proxying `/api/v1`), not asserted from the design.

**Automated**

| Check                         | Command                                 | Result                                                  |
| ----------------------------- | --------------------------------------- | ------------------------------------------------------- |
| Full gate                     | `pnpm format && pnpm check`             | format, lint, 7 typechecks, 61 tests — all green        |
| Build                         | `pnpm build`                            | API bundle + 2 Next builds, 17 static management routes |
| API suite                     | `pnpm --filter @restaurant-os/api test` | 10 files, 48 tests                                      |
| Tenant isolation (DB level)   | `apps/api/test/rls.test.ts`             | RLS forced on 10 tables; foreign write → `42501`        |
| Tenant isolation (repo level) | `apps/api/test/tenancy.test.ts`         | cross-tenant read → `404`, branch-scoped token limited  |
| Authorization                 | `apps/api/test/rbac.test.ts`            | allow + deny asserted per system role                   |

**Live end-to-end run** (16 checks, script output retained in the session log)

| Scenario                                    | Expected               | Observed |
| ------------------------------------------- | ---------------------- | -------- |
| Register a new owner                        | `201` + session        | `201`    |
| Create organization                         | `201`                  | `201`    |
| Switch organization (new access token)      | session bound to org   | bound    |
| Create restaurant                           | `201`                  | `201`    |
| Create branch under that restaurant         | `201`                  | `201`    |
| Invite manager, open public invitation page | preview shows the org  | shown    |
| Accept invitation (brand-new account)       | session with `manager` | granted  |
| Manager reads roster                        | `200`, 2 members       | `200`    |
| Manager creates restaurant                  | `403`                  | `403`    |
| Owner's token used against the other tenant | `404`                  | `404`    |
| Audit trail                                 | 4 expected actions     | present  |
| Anonymous request                           | `401`                  | `401`    |
| Wrong password                              | `401` (same message)   | `401`    |
| Register through the Next proxy             | `201` + `sm_refresh`   | `201`    |
| Refresh with the httpOnly cookie only       | `200`, rotated cookie  | `200`    |
| Management routes render                    | `200` HTML             | `200`    |

**Deliberate gaps**

- Google Stitch could not be driven in this environment, so the eleven screens were built by hand on
  the shared design system. No Stitch output is claimed.

---

## 8. M2 verification — restaurant setup, menu and catalogue

Executed against the running stack (API on `:4000` over the embedded PGlite database, management app on
`:3001` proxying `/api/v1`).

**Automated**

| Check                           | Command                                 | Result                                                         |
| ------------------------------- | --------------------------------------- | -------------------------------------------------------------- |
| Full gate                       | `pnpm check`                            | format, lint, 7 typechecks, **81 tests** — all green           |
| Build                           | `pnpm build`                            | API bundle + 2 Next builds, **34 management routes**           |
| API suite                       | `pnpm --filter @restaurant-os/api test` | 11 files, **65 tests**                                         |
| Menu publishing and pricing     | `apps/api/test/menu.test.ts`            | 17 tests: publish rules, snapshots, QR, pricing, price history |
| Seed permission matrix          | `packages/database/test/seeds.test.ts`  | owner 32 · administrator 29 · manager 21 · staff 8, idempotent |
| Tenant isolation, all M2 tables | `apps/api/test/rls.test.ts`             | 19 M2 tables; foreign write → `42501`                          |
| Append-only grants              | `apps/api/test/rls.test.ts`             | `role_table_grants` shows no UPDATE/DELETE on the four tables  |
| OpenAPI                         | `pnpm api:openapi`                      | **71 documented paths**                                        |

**Live end-to-end run (45 checks, all passing)**

| Scenario                                               | Expected                                                  | Observed    |
| ------------------------------------------------------ | --------------------------------------------------------- | ----------- |
| Register → organization → switch → restaurant          | session bound to the org, `201`s                          | as expected |
| Restaurant profile patch (description, phone, address) | `200`, values persisted                                   | `200`       |
| Branch settings: 10% service charge, taxable           | `0.100000` stored at 6 decimals                           | `0.100000`  |
| Branch timezone set to `Asia/Karachi`                  | settings **and** hours agree on the zone                  | agreed      |
| Seven days of operating hours                          | 7 rows round-trip, `open now` computed                    | 7 rows      |
| Seating area, table, floor plan                        | table carries its area name                               | carried     |
| QR issue                                               | inline SVG + URL `…/t/<token>`                            | both        |
| Category, modifier group, +2.5000 modifier             | signed delta preserved                                    | preserved   |
| Product at 10.5000 with variant and modifier group     | `201`, detail returns both                                | both        |
| Menu, section, item, branch menu assignment            | `200`s, `draft` status                                    | as expected |
| Price preview, 2 × 10.5000                             | subtotal 21.0000 · SC 2.1000 · VAT 3.6960 · total 26.7960 | exact       |
| Publish                                                | version 1, 1 item                                         | v1          |
| Publish an empty menu                                  | refused with a reason                                     | refused     |
| Raise the price to 12.0000                             | `200`, history row appended                               | appended    |
| Re-read published version 1                            | still 10.5000                                             | 10.5000     |
| Re-publish                                             | version 2, not an edit of version 1                       | v2          |
| Guest scan (no session)                                | right restaurant, branch and table                        | exact       |
| Guest menu                                             | published 12.0000, variants + modifiers                   | exact       |
| Re-issue the QR code                                   | new token works, old token → `404`                        | `404`       |
| PNG upload                                             | `201`, served with `nosniff`                              | both        |
| Attach image via `PATCH /products/:id {imageAssetId}`  | `200` with `imageUrl`                                     | `200`       |
| Upload an HTML file labelled `image/png`               | rejected on content                                       | `422`       |

**Deliberate gaps**

- No dining sessions, cart, orders, kitchen or payments — those are M2b and are not faked in the UI.
- The guest app is untouched: a scan is served by the public JSON API, and the guest screen lands with M2b.
- Promotions, scheduled publishing and floor-plan geometry are still target-only in the schema document.
- Assets are served from local disk; object storage arrives with the deployment milestone.

## 9. M2b verification — customer ordering loop (QR to confirmation)

Executed against the running stack: API on `:4000` over the embedded PGlite database (reset and migrated
from `0001` to `0006`), guest app on `:3000`, management app on `:3001`, both proxying `/api/v1`.

**Automated**

| Check                        | Command                                     | Result                                                                     |
| ---------------------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| Full gate                    | `pnpm check`                                | format, lint, 8 typechecks, **99 tests** — all green                       |
| Build                        | `pnpm build`                                | API bundle + 2 Next builds: **34 management routes**, **11 guest routes**  |
| API suite                    | `pnpm --filter @restaurant-os/api test`     | 12 files, **83 tests**                                                     |
| Ordering behaviour           | `apps/api/test/ordering.test.ts`            | **17 tests** — pricing, idempotency, status machine, reviews, permissions  |
| Tenant isolation, all tables | `apps/api/test/rls.test.ts`                 | **35 tenant tables** including the six from `0006`                         |
| Append-only grants           | `apps/api/test/rls.test.ts`                 | no UPDATE/DELETE on the **six** history tables, including the two new ones |
| Seed permission matrix       | `packages/database/test/seeds.test.ts`      | owner 36 · administrator 33 · manager 25 · staff 10                        |
| Migrations replay            | `packages/database/test/migrations.test.ts` | 7 migrations, 9 functions                                                  |
| OpenAPI                      | `pnpm api:openapi`                          | **85 documented paths**                                                    |
| Duplicate organization       | `apps/api/test/tenancy.test.ts`             | second slug → `409`, not `500`                                             |

**Live acceptance run — `node scripts/acceptance/live-m3.mjs`, 53 checks, all passing**

| Scenario                                                                 | Expected                                                                  | Observed    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------- |
| Register → organization → switch → restaurant → branch → catalogue       | `201`s, menu published                                                    | as expected |
| Publish, branch settings 10% service charge, seven days of hours         | menu v1, `0.100000`, 7 rows                                               | as expected |
| Scan the table code                                                      | restaurant + branch + table + session id                                  | exact       |
| Scan the same code again                                                 | same session joined, not a second one                                     | same id     |
| Guest menu                                                               | published price 10.5000, required group flagged                           | exact       |
| Quote 2 × (Full 18.0000 + Garlic naan 2.5000)                            | unit 20.5000 · subtotal 41.0000 · SC 4.1000 · VAT 7.2160 · total 52.3160  | exact       |
| Quote with the required group missing                                    | `422` naming the group                                                    | `422`       |
| Place order                                                              | `201`, total = quoted total, tracking token once                          | exact       |
| Repeat the same idempotency key                                          | same order id, `x-idempotent-replay: true`, no token re-issued            | exact       |
| `GET /public/orders/:trackingToken/stream`                               | `text/event-stream`, `x-accel-buffering: no`, `snapshot` frame on connect | exact       |
| Staff `POST /orders/:id/status {confirmed}` while the guest is connected | `status` frame pushed to the guest within a second                        | pushed      |
| Staff move preparing → ready → served                                    | `200`s, history rows, guest status converges                              | exact       |
| Guest review after service                                               | `201`; a second review → `409`                                            | exact       |
| Staff tries to cancel                                                    | `403` — `order.cancel` is not in the staff role                           | `403`       |
| Owner cancels without a reason                                           | `422`                                                                     | `422`       |
| Re-issue the table QR code                                               | old code → `404`, new code → `200`                                        | exact       |
| Unknown tracking token                                                   | `404`                                                                     | `404`       |
| Branch board, summary, review list                                       | orders, counts and the review with its order number                       | exact       |

**Acceptance criterion (Prompt 3).** _A customer completes a real order from QR scan to confirmation, and
the order is correctly stored and associated with the correct restaurant, branch and table._ Met: the
live run above places the order through the same public endpoints the guest app calls, and asserts the
order's restaurant/branch/table/session through the staff API in the same run. The guest screens consume
those endpoints unchanged — `scripts/acceptance/seed-demo.mjs` prints a working table URL for a click-
through, and the guest routes are asserted to render (`/t/<token>` → `200` through the Next proxy).

**Deliberate gaps, stated rather than implied**

- **Kitchen display (M2b-07)** is not built: station routing needs its own ticket lifecycle. The staff
  order board replaces it for this milestone and shows the same status vocabulary.
- **Browser-level E2E (M2b-11)** is not built: no browser runtime exists in this environment. Coverage
  is API-level (53 live checks + 17 unit-level ordering cases); Playwright stays open as T-29.
- **Payments** are M3. The checkout screen says plainly that nothing is charged in the app.
- **Realtime** is in-process fan-out plus a 10 s convergence poll (ADR-0007). A second API instance
  would not see another instance's emits until the poll; the outbox is written and unconsumed, which is
  where cross-instance delivery will come from.

**Environment note (cost an hour, recorded so it costs nothing next time).** The database CLI resolves
`PGLITE_DATA_DIR` relative to its own working directory (`packages/database`) when run through
`pnpm db:migrate`, while the API reads `apps/api/.env` and resolves the same relative path against
`apps/api`. The two disagreed and the API started against an empty database. Migrating with an absolute
path fixes it:

```bash
PGLITE_DATA_DIR=$PWD/apps/api/.data/pglite pnpm db:migrate
PGLITE_DATA_DIR=$PWD/apps/api/.data/pglite pnpm db:seed
```

---

## 10. M2c verification — kitchen and order operations

Executed against the running stack: API on `:4000` over the embedded PGlite database (rebuilt from
`0001` to `0007` and reseeded), guest app on `:3000`, management app on `:3001`, both proxying `/api/v1`.

**Automated**

| Check                    | Command                                     | Result                                                                                                   |
| ------------------------ | ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Full gate                | `pnpm check`                                | format, lint, typechecks, **99 API tests** — all green                                                   |
| Build                    | `pnpm build`                                | API bundle + 2 Next builds: **40 management routes**, **11 guest routes**                                |
| Operations behaviour     | `apps/api/test/operations.test.ts`          | **16 tests** — stations, accept/replay, derived status, recall, edits, refunds, table service, isolation |
| Tenant isolation, schema | `apps/api/test/rls.test.ts`                 | **40 tenant tables**, including the five from `0007`                                                     |
| Append-only grants       | `apps/api/test/rls.test.ts`                 | no UPDATE/DELETE for `app_api` on the **eight** history tables                                           |
| Seed permission matrix   | `packages/database/test/seeds.test.ts`      | owner 42 · administrator 39 · manager 31 · staff 14                                                      |
| Migrations replay        | `packages/database/test/migrations.test.ts` | **8 migrations**, 9 functions                                                                            |
| OpenAPI                  | `pnpm api:openapi`                          | **105 documented paths**                                                                                 |

**Live acceptance run — `node scripts/acceptance/live-m2c.mjs`, 56 checks, all passing**

| Scenario                                     | Expected                                                       | Observed  |
| -------------------------------------------- | -------------------------------------------------------------- | --------- |
| Two stations created for a branch            | both listed with `openTickets: 0`                              | exact     |
| Product carries its station kind             | `hot` and `bar` on the two products                            | exact     |
| Guest orders a kebab and two lemonades       | one order, `placed`                                            | exact     |
| Accept                                       | `confirmed`, estimate 9 min (the slowest station), two tickets | exact     |
| Accept again                                 | 200 replay, still two tickets                                  | exact     |
| Refuse a second order with a reason + refund | `cancelled` with a readable `rejectionReason`, one refund row  | exact     |
| Refused order accepted afterwards            | `409`                                                          | `409`     |
| Ticket start / ready (one of two)            | order `preparing`, not ready                                   | exact     |
| Ready on the last station                    | order `ready`                                                  | exact     |
| Recall                                       | ticket `in_progress`, order `preparing`, `recallCount: 1`      | exact     |
| Extend an order that is cooking              | re-priced by the server, `items_added` edit with its reason    | exact     |
| Staff requests a refund, staff approves it   | `201`, then `403`                                              | unchanged |
| Manager approves                             | `approved`, note recorded, second decision `409`               | exact     |
| Board summary and attention                  | cooking and ready counted, refund surfaced, takings > 0        | exact     |
| Rush an order                                | `priority: 2`, first on the kitchen board                      | exact     |
| Release a table with food in the kitchen     | `409`                                                          | `409`     |
| History                                      | orders, totals and cancellations for the range                 | exact     |
| Second tenant reads this order / kitchen     | `404` on both                                                  | `404`     |

**Defect found and fixed in this milestone — cross-tenant reads through a superuser connection**

The first live run of the new suite failed on the last two rows: a freshly created second organization
could fetch another tenant's order detail and kitchen board with `200`. Investigation showed the cause
was not the new code's `organization_id` filtering but the connection itself:

- the application connects as the database owner, and PostgreSQL superusers **bypass row-level security**,
  so all 40 policies in the schema were decorative at runtime;
- tenant isolation therefore depended on every query remembering to filter, which is exactly the kind of
  invariant that survives until someone writes a new module (this audit is about that module).

Fix: `withTenant` now runs `set local role app_api` inside the transaction (ADR-0009). The migrations
already created `app_api`, granted it the privileges the application needs and revoked the ones it must
not have, so the role switch turned existing intent into enforcement. Evidence that the switch is real
rather than cosmetic:

- the entire API suite (99 tests, including `rls.test.ts` and the append-only grant checks) passes
  unchanged after the switch — nothing in the application needed a privilege it should not have;
- the live run's cross-tenant reads went from `200` to `404`, including branch-scoped reads that would
  otherwise have returned an empty `200` (`assertBranchInScope` now proves the branch is in the tenant).

**Operational note recorded while verifying.** PGlite is a single-process database. Running
`pnpm db:migrate` while the API process holds the data directory corrupted it (the migration journal
advanced while the tables were lost with it). The recovery is a rebuild: stop the server, delete
`apps/api/.data/pglite`, `db:migrate`, `db:seed`, reseed the demo tenant. This is written down in
[`DEVELOPMENT_ENVIRONMENT.md`](DEVELOPMENT_ENVIRONMENT.md) so the next person loses minutes, not a
schema.

**Not verified here, and not claimed.** A printer or KDS hardware hop, refund money movement (M3), and
Playwright browser E2E — there is still no browser in this environment (blocker B2). The operations
screens were exercised over HTTP (all eight routes return `200` from a production build) and through the
API acceptance run, not through a rendered-browser interaction.

---

## 11. M3 verification — payments, billing and POS

**What was built.** Migration `0008_payments.sql` (8 tables, RLS forced on all 8, 23 check constraints,
10 unique indexes (five of them partial), three tables added to the append-only set — eleven now), seed
`0005_payments_permissions.sql` (9 permissions → 51), a `payments` API module (23 documented paths,
105 → 128), eight management screens (till, bill, payment method, payment status, receipt, refund, ledger,
closing) and `scripts/acceptance/seed-demo.mjs` extended to open a shift, bill a table, take cash with
change and a simulated card payment, so every screen has data on first run.

**What was verified, and how.**

| Claim                                                             | Evidence                                                                                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Cash and simulated card payments work end to end                  | `test/payments.test.ts` (12 cases) + `scripts/acceptance/live-pos.mjs` **106/106** over real HTTP                                         |
| Refunds are append-only and cannot exceed the capture             | `refunded_amount <= amount` check + service guard; live refund moves the bill to `partially_refunded` and writes a ledger row             |
| Webhooks are signature-checked and replay-safe                    | HMAC over the raw body; unsigned callback rejected; the same `provider_event_id` twice produces one capture; unsigned probe cannot eat it |
| Idempotency                                                       | Same idempotency key twice → same payment; second call does not double-capture (asserted in the test suite)                               |
| No card data is stored                                            | No PAN/CVV/expiry column exists; a test posts `cardNumber`/`cvv` and asserts neither is persisted nor echoed                              |
| A shift cannot close twice, and variance is recorded not adjusted | `pos_shifts (branch_id) where status='open'` unique; close writes counted cash and variance; a second close is a 409                      |
| Reconciliation reports divergence without repairing               | `GET /pos/branch/:id/reconciliation` compares cache against ledger, returns per-payment detail and `ok`                                   |
| Tenant isolation still holds                                      | Every payments route goes through `withTenant`; cross-tenant bill/payment/receipt reads are 404s in the test suite                        |
| Screens compile and render                                        | `pnpm build` lists all eight `/app/pos/*` routes; `tsc --noEmit` clean                                                                    |

**Verification gates (all green at close):** `pnpm format:check`, `pnpm lint`, `pnpm typecheck`,
`pnpm test` — contracts 4, database 8 (2 files), ui 4, api **111** (14 files) — `pnpm build` (48 management
routes, 11 guest routes), OpenAPI regenerated at **128 paths**. Live harnesses: `live-pos.mjs` **106/106**,
`live-m3.mjs` 53/53, `live-m2c.mjs` 56/56.

**Defects found and fixed during this milestone.**

1. **Append-only violation in the service.** The capture path updated an existing `payment_transactions`
   row instead of appending the status change, which the database refused (correctly). The fix appends;
   the revoke stays.
2. **A trigger on a table with no `updated_at`.** `pos_shifts` has no `updated_at` column, so the
   `set_updated_at` trigger made every shift write fail. The trigger was removed, not the column invented.
3. **A missing grant on the webhook table.** `payment_webhook_events` was created after the `GRANT … ON ALL
TABLES` statement, so the application role could not insert callbacks. The grant is now explicit.
4. **A webhook dedupe that trusted unverified deliveries.** Any recorded event id counted as "already
   received", so an unsigned probe could swallow the genuine signed callback. Duplicates are now keyed on
   verified deliveries only.
5. **Two database fixtures that had drifted.** `migrations.test.ts` still expected 8 migrations and
   `seeds.test.ts` still expected 42 permissions / the old role-grant map. Both were corrected to the data
   (9 migrations; 51 permissions; owner 51, administrator 48, manager 40, staff 21).

**What is not verified, and is not claimed.**

- **No live payment provider.** `PAYMENT_PROVIDER=stripe` is refused at startup; everything here runs on
  the `simulated` adapter (plus cash, which needs no provider). No card has been charged, and no call has
  been made to a processor. `verifiedAgainstProvider` is `false` everywhere, by construction.
- **No browser end-to-end test.** There is no browser in this environment, so the eight screens are
  verified by compilation, by a route smoke test (each path returns 200 with the dev server compiling it)
  and by 16 assertions in `live-pos.mjs` that check the exact fields each screen reads — `bills[].balanceDue`,
  `summary.paymentMix[].refunded`, `data[].billNumber`, `snapshot.lines`, and so on. What that does _not_
  prove is that the rendered screen looks right or that a click reaches the right handler; no human or
  Playwright has clicked through them. Playwright remains T-29.
- **No printer, cash-drawer hardware or PDF renderer.** Receipts are print-ready HTML with a frozen
  snapshot, not a PDF file.
- **No employee records.** Shift attribution is the signed-in user (WS-18).
