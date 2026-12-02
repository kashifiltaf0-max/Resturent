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
| [`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md)                 | v1.2    | 114-table target (36 implemented), ER diagrams, ledgers and snapshots, indexing, RLS, transaction boundaries, retention                    |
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
