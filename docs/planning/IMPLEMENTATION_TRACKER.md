# Implementation tracker

Single place to see what is built, what is next and what is blocked. It is the working subset of
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md), which is now authored and
authoritative: milestone scope, deliverable IDs (`M1-01`…`M1-11`) and acceptance criteria live there,
and this file tracks their state. Where the two disagree, the plan wins until it is amended.

**Update rule:** the tracker is updated in the same pull request that changes a status. A task is
`Done` only when its acceptance criteria are met and its tests pass in CI.

## Status legend

| Status         | Meaning                                |
| -------------- | -------------------------------------- |
| ✅ Done        | Merged, tested, no known gaps          |
| 🚧 In progress | Actively being implemented             |
| ⏭ Next         | Ready to start; dependencies satisfied |
| ⛔ Blocked     | Cannot start; blocker named            |
| ⏸ Deferred     | Deliberately postponed, reason named   |

## Milestones

| ID  | Milestone                 | State              | Exit criteria                                                                                                   |
| --- | ------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------- |
| M0  | Engineering foundation    | ✅ **Complete**    | Repo, tooling, DB + migrations, env management, lint/types/tests, API docs, design system, screen inventory, CI |
| M1  | Platform core             | 🚧 **In progress** | Auth, organizations, branches, memberships, RBAC, catalogue read model, audit log — with tenant-isolation tests |
| M2  | Customer ordering loop    | ⏸ Next after M1    | QR → menu → cart → order → kitchen → tracked status, end to end                                                 |
| M3  | Payments and operations   | ⏸ Deferred         | Payment adapters, POS, tables, refunds, operational reports                                                     |
| M4  | Inventory and procurement | ⏸ Deferred         | Ingredients, recipe versioning, stock movements, purchasing, wastage, reconciliation                            |
| M5  | Business intelligence     | ⏸ Deferred         | Financial calculations, profitability, branch analytics, customer insights                                      |
| M6  | AI intelligence           | ⏸ Deferred         | Tool registry, grounded analytics, recommendations, forecasting, approvals                                      |
| M7  | Production readiness      | ⏸ Deferred         | Multi-branch hardening, load/security testing, offline resilience, backup restore, pilot                        |

Milestone contents, deliverables and exit criteria are defined in
[`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §5. The dependency order above
(schema before product code) is not negotiable: it follows from the PRD's requirement that the domain
model exist before implementation. The three specifications that once gated M1 are now authored —
`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md` and `DEVELOPMENT_MASTER_PLAN.md`, all v1.0.

**M1 deliverables (from the plan):** `M1-01` domain migration + RLS · `M1-02` auth endpoints ·
`M1-03` tenant context · `M1-04` RBAC · `M1-05` branches/settings · `M1-06` invitations ·
`M1-07` audit log · `M1-08` catalogue · `M1-09` management UI · `M1-10` isolation suite · `M1-11` seeds.

---

## M0 — Engineering foundation (complete)

| ID     | Task                                                                              | Owner role         | Status | Evidence                                                                                                             |
| ------ | --------------------------------------------------------------------------------- | ------------------ | ------ | -------------------------------------------------------------------------------------------------------------------- |
| FND-01 | Repository audit and stack decision                                               | Lead architect     | ✅     | [`../engineering/AUDIT.md`](../engineering/AUDIT.md), [`../engineering/TECH_STACK.md`](../engineering/TECH_STACK.md) |
| FND-02 | pnpm workspace structure (`apps/*`, `packages/*`)                                 | DevOps             | ✅     | `pnpm-workspace.yaml`, [`../engineering/REPOSITORY_STRUCTURE.md`](../engineering/REPOSITORY_STRUCTURE.md)            |
| FND-03 | Shared TypeScript configuration (strict)                                          | Backend architect  | ✅     | `tsconfig.base.json`                                                                                                 |
| FND-04 | ESLint + Prettier across all workspaces                                           | QA                 | ✅     | `eslint.config.js`, `.prettierrc.json`, `pnpm lint` clean                                                            |
| FND-05 | Environment management and validation                                             | Backend architect  | ✅     | `.env.example` ×3, `apps/api/src/platform/config/env.ts`, fail-fast tests                                            |
| FND-06 | Database connectivity (dual driver)                                               | Database engineer  | ✅     | `packages/database/src/client.ts`, readiness probe test                                                              |
| FND-07 | Migration tooling and foundation migration                                        | Database engineer  | ✅     | `migrations/0000_foundation.sql`, `pnpm db:migrate`, replay test                                                     |
| FND-08 | Database CLI (migrate/reset/seed/status/ping)                                     | Database engineer  | ✅     | `packages/database/src/cli.ts`                                                                                       |
| FND-09 | API skeleton: composition root, plugins, lifecycle                                | Backend architect  | ✅     | `apps/api/src/app.ts`, `src/server.ts`                                                                               |
| FND-10 | Error contract and handler                                                        | Backend architect  | ✅     | `src/platform/errors/*`, 4 tests                                                                                     |
| FND-11 | Structured logging with redaction and correlation                                 | Backend architect  | ✅     | `src/platform/logging/logger.ts`, request-id test                                                                    |
| FND-12 | Health and readiness endpoints                                                    | Backend architect  | ✅     | `src/modules/health/health.routes.ts`, 5 tests                                                                       |
| FND-13 | Shared HTTP contracts (TypeBox)                                                   | Backend architect  | ✅     | `packages/contracts`, 4 tests                                                                                        |
| FND-14 | OpenAPI generation + Swagger UI + committed artefact                              | Backend architect  | ✅     | `docs/api/openapi.json`, `/docs`, generation test                                                                    |
| FND-15 | Design tokens (two-layer, dark mode)                                              | Frontend architect | ✅     | `packages/design-tokens`, `/design`                                                                                  |
| FND-16 | UI primitives + living gallery                                                    | Frontend architect | ✅     | `packages/ui` (8 exports), 4 tests                                                                                   |
| FND-17 | Guest and management app shells                                                   | Frontend architect | ✅     | `apps/customer-web`, `apps/management-web`, both build                                                               |
| FND-18 | API proxy wiring from web apps                                                    | Frontend architect | ✅     | `next.config.ts` rewrites, `/health` proxied                                                                         |
| FND-19 | Screen inventory by role                                                          | Product/design     | ✅     | [`../design/SCREEN_INVENTORY.md`](../design/SCREEN_INVENTORY.md)                                                     |
| FND-20 | Stitch preparation (prompt template, DESIGN.md, MCP notes)                        | Product/design     | ✅     | [`../design/`](../design/)                                                                                           |
| FND-21 | CI pipeline (lint, format, types, tests, builds, migration replay, real Postgres) | DevOps             | ✅     | `.github/workflows/ci.yml`                                                                                           |
| FND-22 | Docker Compose for PostgreSQL + Redis (developer opt-in)                          | DevOps             | ✅     | `infrastructure/docker/docker-compose.yml`                                                                           |
| FND-23 | Definition of done, coding standards, testing strategy                            | Lead architect     | ✅     | `docs/engineering/`                                                                                                  |

---

## M1 — Platform core (in progress)

Scope per [`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) §M1. The foundation is
complete and its tests pass; the catalogue deliverable (M1-08) belongs to the next increment, so M1 as
a whole is **not** closed.

| ID     | Deliverable               | Status | Evidence                                                                                                                                                                                                                        |
| ------ | ------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1-01  | Domain migration + RLS    | ✅     | `packages/database/migrations/0001_platform_foundation.sql` (17 tables, 10 RLS-enabled/forced), `0002_auth_lookup_functions.sql`; replay test in `packages/database/test/migrations.test.ts`                                    |
| M1-02  | Auth endpoints            | ✅     | `apps/api/src/modules/auth/` — register, login, refresh (rotating, revoking), logout, forgot/reset, accept invitation; `test/auth.test.ts` + `test/invitations.test.ts`                                                         |
| M1-03  | Tenant context            | ✅     | `src/platform/http/{context,tenant-guard}.ts`; foreign tenant → `404`; `test/tenancy.test.ts`                                                                                                                                   |
| M1-04  | RBAC                      | ✅     | Route-level `authorize('<permission>')`, 21 seeded permissions, 4 system roles; `test/rbac.test.ts` allows and denies per role                                                                                                  |
| M1-05  | Branches & settings       | ✅     | Branch CRUD under a restaurant, unique `code` per organization (409 on duplicate), organization settings read/update; branch-scoped tokens limited to their branch                                                              |
| M1-06  | Invitations & memberships | ✅     | Invite → preview → accept, single-use hashed token, expiry, duplicate-member 409, cannot remove own membership, last owner protected, member keeps ≥1 role                                                                      |
| M1-06a | Restaurants               | ✅     | Restaurant layer between organization and branch (ADR-0008); `POST /organizations/:id/restaurants`, per-org unique slug, branches require a restaurant                                                                          |
| M1-07  | Audit log                 | ✅     | `src/platform/audit/record.ts`; actions `organization.created/updated`, `restaurant.created`, `member.invited`, `profile.updated`, `password.changed`; UPDATE/DELETE denied at the DB level (42501)                             |
| M1-08  | Catalogue                 | ⏭      | Not started — deliberately out of this increment                                                                                                                                                                                |
| M1-09  | Management UI             | 🚧     | Eleven Prompt-1 screens built on `@restaurant-os/ui` against the real API: sign-in, register, forgot/reset password, onboarding, create restaurant, create branch, organization settings, team, roles, branch selector, account |
| M1-10  | Tenant isolation suite    | ✅     | `apps/api/test/{tenancy,rbac,rls}.test.ts` — repository-level scoping and database-level RLS, both asserted                                                                                                                     |
| M1-11  | Seeds                     | ✅     | `packages/database/seeds/0001_access_control.sql` — 21 permissions, 4 system roles (owner 21, administrator 18, manager 8, staff 5); idempotent                                                                                 |

**Test counts:** `apps/api` 48 tests in 10 files · `packages/database` 5 · `packages/contracts` 4 ·
`packages/ui` 4 → **61 passing**. Gates: `pnpm format && pnpm check` plus `pnpm build`.

**Screens and Stitch.** Google Stitch could not be driven from this environment (no MCP client, no API
key — see `docs/design/STITCH_MCP.md`). The eleven screens were therefore built by hand on the shared
design system, which is the fallback the standing instruction allows. No Stitch output was invented.

---

## Workstreams

Twenty-one workstreams from the Master Plan brief. "Owner" is the responsibility area, not a person.

| WS    | Workstream                   | Scope                                                            | M      | State | Depends on    |
| ----- | ---------------------------- | ---------------------------------------------------------------- | ------ | ----- | ------------- |
| WS-01 | Platform foundation          | App skeleton, config, logging, errors, CI, migrations            | M0     | ✅    | —             |
| WS-02 | Identity & access            | Accounts, sessions, MFA readiness, invitations                   | M1     | ✅    | M1-01         |
| WS-03 | Organization & multi-branch  | Tenants, restaurants, branches, settings, scope switching        | M1     | ✅    | M1-01, WS-02  |
| WS-04 | RBAC & audit                 | Roles, permissions, assignments, audit log                       | M1     | ✅    | WS-02, WS-03  |
| WS-05 | Customer experience          | Guest shell, menu, cart, tracking, feedback                      | M2     | ⏸     | WS-07, WS-08  |
| WS-06 | QR & tables                  | Table registry, QR issue/rotate, session lifecycle               | M2     | ⏸     | WS-03         |
| WS-07 | Products & menus             | Catalogue, categories, modifiers, pricing, availability          | M1, M2 | ⏭     | M1-01         |
| WS-08 | Orders & checkout            | Order lifecycle, snapshots, status history                       | M2     | ⏸     | WS-07         |
| WS-09 | Kitchen display              | Ticket routing, stations, timers, realtime                       | M2     | ⏸     | WS-08         |
| WS-10 | POS                          | Order entry, bills, payments, receipts                           | M3     | ⏸     | WS-08, WS-11  |
| WS-11 | Payments                     | Provider abstraction, webhooks, idempotency, refunds             | M3     | ⏸     | WS-08         |
| WS-12 | Inventory                    | Ingredients, units, balances, movement ledger                    | M4     | ⏸     | Schema, WS-07 |
| WS-13 | Recipes & BOM                | Versioned recipes, costing, consumption                          | M4     | ⏸     | WS-12         |
| WS-14 | Procurement                  | Suppliers, purchase orders, goods receipt                        | M4     | ⏸     | WS-12         |
| WS-15 | Financial analytics          | Sales, cost, contribution, P&L, derived tables                   | M5     | ⏸     | WS-08, WS-12  |
| WS-16 | Customer management          | Profiles, consent, loyalty, segmentation                         | M5     | ⏸     | WS-02, WS-05  |
| WS-17 | Reviews & marketing          | Feedback, responses, campaigns                                   | M5     | ⏸     | WS-05         |
| WS-18 | Employee management          | Staff records, assignments, shift coverage                       | M3     | ⏸     | WS-03, WS-04  |
| WS-19 | AI intelligence              | Tool registry, grounded retrieval, approvals, evals              | M6     | ⏸     | WS-15         |
| WS-20 | Notifications & integrations | Email/SMS/push, POS/accounting/webhook adapters                  | M3     | ⏸     | WS-01         |
| WS-21 | Infrastructure & QA/security | Deployments, backups, load, tenant isolation, pen-test readiness | M7     | ⏸     | all           |

---

## Next 30 engineering tasks

Ordered by dependency, not by wish. Each item is sized to be one reviewable pull request. `Depends on`
names the deliverable or document that must exist first; nothing here is blocked on a missing
specification any more — T-01…T-03 delivered them.

| ID   | Task                                                                                                 | Priority | Depends on           | Owner             | Acceptance                                                                                 |
| ---- | ---------------------------------------------------------------------------------------------------- | -------- | -------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| T-01 | Author `SYSTEM_ARCHITECTURE.md` from its brief, ratifying or amending the choices in `TECH_STACK.md` | P0       | —                    | Lead architect    | ✅ [`../SYSTEM_ARCHITECTURE.md`](../SYSTEM_ARCHITECTURE.md) v1.0; ADRs reconciled via 0007 |
| T-02 | Author `DATABASE_SCHEMA.md` (entity inventory, columns, keys, indexes, RLS)                          | P0       | T-01                 | Database engineer | ✅ [`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md) v1.1, 114 tables                       |
| T-03 | Author `DEVELOPMENT_MASTER_PLAN.md`; reconcile milestones M1–M7 with this tracker                    | P0       | T-01, T-02           | Eng manager       | ✅ [`../DEVELOPMENT_MASTER_PLAN.md`](../DEVELOPMENT_MASTER_PLAN.md) v1.0; tracker aligned  |
| T-04 | Project conventions: module template, repository pattern, service boundaries                         | P1       | T-01                 | Backend architect | One reference module in `apps/api/src/modules/` documented                                 |
| T-05 | Request context: tenant, branch, user, permissions resolved per request                              | P1       | T-02                 | Backend architect | Middleware + tests for missing/invalid context                                             |
| T-06 | Migrations for `organizations`, `branches`, `users`, `memberships`                                   | P1       | T-02                 | Database engineer | Replayable, FKs and tenant columns present                                                 |
| T-07 | Session authentication (password hashing, tokens, refresh, revocation)                               | P1       | T-06                 | Auth workstream   | Sign-in/out/refresh tests; no plaintext secrets                                            |
| T-08 | RBAC model: roles, permissions, assignment, enforcement helper                                       | P1       | T-06                 | Auth workstream   | Permission matrix tests, including deny-by-default                                         |
| T-09 | Tenant isolation enforcement (RLS policies + `SET LOCAL` per request)                                | P1       | T-06                 | Database engineer | Cross-tenant read/write attempts fail; test suite proves it                                |
| T-10 | Audit log write path for privileged actions                                                          | P1       | T-08                 | Platform          | Actor, action, target, before/after, request id recorded                                   |
| T-11 | Sign-in, invitation and password-reset screens on the design system                                  | P2       | T-07                 | Frontend          | SCR-SYS-01/02/03 implemented against `@restaurant-os/ui`                                   |
| T-12 | Management shell: navigation, branch/role switcher, empty states                                     | P2       | T-11                 | Frontend          | Shell renders for each role without business data                                          |
| T-13 | Catalogue schema: categories, products, variants, modifiers, price lists                             | P1       | T-02                 | Database engineer | Migrations + seed reference data                                                           |
| T-14 | Catalogue CRUD API with validation and OpenAPI                                                       | P1       | T-13                 | Backend           | Contract tests; OpenAPI regenerated                                                        |
| T-15 | Menu composition (menus, menu sections, branch availability, timing)                                 | P1       | T-14                 | Backend           | Branch-specific and time-based resolution tested                                           |
| T-16 | Table registry + QR issue/rotate with signed table tokens                                            | P1       | T-06                 | Backend           | Token cannot be forged or reused for another table                                         |
| T-17 | Guest menu API (public, rate-limited, cached)                                                        | P1       | T-15                 | Backend           | Public endpoint has no tenant leakage; cache invalidation on edit                          |
| T-18 | Guest menu screen (SCR-GST-02) and product sheet (SCR-GST-04)                                        | P1       | T-17, Stitch batch 1 | Frontend          | Renders real catalogue, all four states                                                    |
| T-19 | Cart (client state + server validation of prices and availability)                                   | P1       | T-17                 | Frontend/backend  | Server rejects stale price or unavailable item                                             |
| T-20 | Order schema and order lifecycle with status history                                                 | P1       | T-13                 | Database engineer | Snapshot fields present; illegal transitions rejected                                      |
| T-21 | Order creation API with idempotency keys                                                             | P1       | T-20                 | Backend           | Duplicate submit produces one order                                                        |
| T-22 | Kitchen ticket generation and station routing                                                        | P1       | T-21                 | Backend           | Multi-station orders produce coordinated tickets                                           |
| T-23 | Realtime transport (WebSocket/SSE) with authorisation                                                | P1       | T-22                 | Backend           | Unauthorised subscribe rejected; reconnect resumes                                         |
| T-24 | KDS screen (SCR-KDS-01) with timers and bump                                                         | P1       | T-22, T-23           | Frontend          | Live updates < 1 s; late tickets escalate visually                                         |
| T-25 | Customer order tracking screen (SCR-GST-08)                                                          | P1       | T-21, T-23           | Frontend          | Status vocabulary matches KDS exactly                                                      |
| T-26 | Payment provider abstraction + one adapter (sandbox)                                                 | P2       | T-21                 | Payments          | Idempotent capture, webhook verification, failure recovery                                 |
| T-27 | Branch dashboard (SCR-BRM-01) on derived reporting queries                                           | P2       | T-21                 | Frontend/backend  | Queries do not scan transactional tables unbounded                                         |
| T-28 | OpenAPI client generation for web apps                                                               | P2       | T-14                 | Frontend          | Types generated from the committed spec in CI                                              |
| T-29 | Playwright e2e: QR → order → kitchen → completed                                                     | P2       | T-21…T-25            | QA                | Runs in CI against seeded data                                                             |
| T-30 | Production deployment baseline (containers, migrations gate, backups, monitoring)                    | P2       | T-01                 | DevOps            | Staging deploy from CI with migration check and rollback drill                             |

**Rules for this backlog**

- No task is started while its dependency is unmet — that is how parallel agent work produces
  conflicting implementations.
- Tasks that add a table also add its migration, its tenant columns and its isolation test.
- Tasks that add an endpoint also regenerate `docs/api/openapi.json`.
- Tasks that add a screen also define empty, loading and error states.

---

## Decisions log

Architecture decisions are recorded as ADRs in [`../adr/`](../adr/):

| ADR                                                  | Decision                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| [0001](../adr/0001-pnpm-workspace-monorepo.md)       | pnpm workspace monorepo with `apps/*` and `packages/*`                      |
| [0002](../adr/0002-fastify-modular-monolith.md)      | Fastify 5 modular monolith, no microservices                                |
| [0003](../adr/0003-drizzle-postgres-pglite.md)       | Drizzle ORM; PostgreSQL in production, PGlite locally and in CI             |
| [0004](../adr/0004-nextjs-tailwind-design-tokens.md) | Next.js 16 + Tailwind v4 + two-layer design tokens                          |
| [0005](../adr/0005-contracts-typebox-zod.md)         | TypeBox for HTTP contracts, Zod for configuration                           |
| [0006](../adr/0006-deferred-infrastructure.md)       | Redis, realtime, AI and analytics deferred to the milestone that needs them |
