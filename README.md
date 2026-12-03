# ServeMind — Restaurant OS

An integrated restaurant operating system: guests order from a QR code, kitchens cook from a live
display, managers run menus, stock and staff, and owners read the business — on one shared data
foundation, with AI as an intelligence layer over real operational records.

**Status: M2c complete — the kitchen now runs on tickets.** A guest scans the QR code on a table, orders
from the live menu and watches the order move from _placed_ to _served_ over a server-sent event stream.
The restaurant accepts the order (routing each dish to the station that cooks it), the pass works one
ticket per station, and the guest's status is **derived** from those tickets rather than typed by
anyone. Orders can be edited while they cook — re-priced by the server, recorded with a reason — and
refunds are requested by one person and authorised by another. Underneath: M1 platform (authentication,
organizations, restaurants, branches, memberships, RBAC, audit logging), M2 (profile, branch settings and
hours, floor plan, per-table QR codes, catalogue, variants, modifiers, versioned menus, publishing, price
history) and M2b (dining sessions, server-priced ordering, idempotency, tracking, reviews).

Next: **M3 — payments**. See
[`docs/planning/IMPLEMENTATION_TRACKER.md`](docs/planning/IMPLEMENTATION_TRACKER.md).

## Quick start

```bash
pnpm install
pnpm setup        # local .env files (never overwrites)
pnpm db:migrate   # embedded PostgreSQL — no server required
pnpm dev          # API :4000 · guest app :3000 · management app :3001
```

| URL                                | What                                          |
| ---------------------------------- | --------------------------------------------- |
| http://localhost:3000              | Guest app — scan-to-order entry page          |
| http://localhost:3000/design       | Design system gallery (tokens + primitives)   |
| http://localhost:3001              | Management app — setup, menus, products, team |
| http://localhost:4000/docs         | API reference (OpenAPI, generated)            |
| http://localhost:4000/health/ready | Readiness probe (checks PostgreSQL)           |

## Repository layout

```
apps/
  api/              Fastify modular monolith (HTTP, contracts, migrations runner)
  customer-web/     Guest surface — QR menu, cart, order tracking
  management-web/   Owner / manager / staff surface
packages/
  contracts/        HTTP schemas + types shared by API and clients
  database/         Schema, migrations, seeds, driver factory, CLI
  design-tokens/    Two-layer design tokens (CSS source of truth)
  ui/               Shared React primitives + living gallery
docs/               PRD, engineering standards, design briefs, planning, ADRs
infrastructure/     Docker Compose for real PostgreSQL/Redis (optional)
```

## Stack

TypeScript · Node 22 · Fastify 5 · PostgreSQL (Drizzle ORM; PGlite for zero-setup local dev) ·
Next.js 16 · React 19 · Tailwind CSS v4 · TypeBox contracts · Zod config · Vitest · ESLint ·
Prettier · GitHub Actions.

Rationale and alternatives: [`docs/engineering/TECH_STACK.md`](docs/engineering/TECH_STACK.md),
[`docs/adr/`](docs/adr/).

## Commands

| Command                                                    | Does                                        |
| ---------------------------------------------------------- | ------------------------------------------- |
| `pnpm dev`                                                 | API + both web apps                         |
| `pnpm dev:api` / `dev:customer` / `dev:management`         | One surface                                 |
| `pnpm check`                                               | Format, lint, types, tests (what CI runs)   |
| `pnpm build`                                               | API bundle + both apps                      |
| `pnpm test`                                                | Vitest across all workspaces                |
| `pnpm db:migrate` / `db:generate` / `db:reset` / `db:seed` | Schema lifecycle                            |
| `pnpm api:openapi`                                         | Regenerate `docs/api/openapi.json`          |
| `node scripts/acceptance/seed-demo.mjs`                    | Seed a demo restaurant + table QR URLs      |
| `node scripts/acceptance/live-m3.mjs`                      | 53-check acceptance run, QR to review       |
| `node scripts/acceptance/live-m2c.mjs`                     | 56-check acceptance run, kitchen operations |

## Documentation

| Start here                                                                                 |                                                                        |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| [docs/README.md](docs/README.md)                                                           | Documentation index and reading order                                  |
| [docs/PRD.md](docs/PRD.md)                                                                 | Product requirements and system specification                          |
| [docs/engineering/AUDIT.md](docs/engineering/AUDIT.md)                                     | What this repository was, what it is now, and what blocks product work |
| [docs/engineering/DEVELOPMENT_ENVIRONMENT.md](docs/engineering/DEVELOPMENT_ENVIRONMENT.md) | Setup, env vars, database workflows                                    |
| [docs/engineering/CODING_STANDARDS.md](docs/engineering/CODING_STANDARDS.md)               | Review criteria                                                        |
| [docs/design/SCREEN_INVENTORY.md](docs/design/SCREEN_INVENTORY.md)                         | Every screen, by role                                                  |
| [docs/planning/IMPLEMENTATION_TRACKER.md](docs/planning/IMPLEMENTATION_TRACKER.md)         | Milestones, workstreams, next 30 tasks                                 |
| [CONTRIBUTING.md](CONTRIBUTING.md)                                                         | Definition of done                                                     |

## Status

Foundation (M0) is complete and green. The three specifications that gated product work are authored:

| Spec                                                               | Version | Content                                                       |
| ------------------------------------------------------------------ | ------- | ------------------------------------------------------------- |
| [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md)         | v1.0    | Modules, boundaries, flows, API, tenancy/security, AI, events |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)                 | v1.3    | 114-table target (42 live), RLS, ledgers, indexing, retention |
| [docs/DEVELOPMENT_MASTER_PLAN.md](docs/DEVELOPMENT_MASTER_PLAN.md) | v1.0    | M0–M7 with deliverables, acceptance criteria and gates        |

Platform foundation (M1) is complete: a live end-to-end run covers register → organization →
restaurant → branch → invite → accept → access control, and tenant isolation is asserted at both the
repository and the database (RLS) layer. How it works:
[`docs/engineering/ACCESS_CONTROL.md`](docs/engineering/ACCESS_CONTROL.md).

M2 is complete: 42 tables at the time of writing include the M2 catalogue, menus and floor; publishing
freezes an immutable snapshot — a later price change does not rewrite what guests were already served —
and every price change appends to `product_price_history`. The arithmetic (variant replaces base price,
modifier deltas per unit, service charge, tax base) is proved by test rather than by eye.

M2c is complete: **46 tables, 40 of them under forced Row-Level Security, 9 cross-tenant-safe functions,
8 append-only tables enforced by grants, 115 automated tests and 105 documented API paths**, plus two
live acceptance runs (53 checks for the guest loop, 56 for kitchen operations). A guest request carries
no prices — the server re-resolves every line from the published snapshot and re-prices at checkout; a
repeated submit returns the same order instead of a second one; scanning a retired table code fails
closed; an order's status reaches the guest's phone as an SSE frame, not a poll; and a ticket marked
ready on the kitchen board is the same fact as the guest's "ready" screen, because one function derives
both.

Tenant transactions run as the unprivileged `app_api` role (`set local role` inside `withTenant`), so the
policies are enforced by the database rather than by remembering to filter. That change was made after the
M2c live run caught a cross-tenant read; the finding, the fix and the evidence are in
[`docs/engineering/AUDIT.md` §10](docs/engineering/AUDIT.md) and
[ADR-0009](docs/adr/0009-tenant-transactions-run-as-app-role.md).

Not yet built, deliberately: online payments and refund movement, POS order entry, promotions, inventory,
review replies, and a browser-level E2E suite (no browser in this environment — blockers are named in
[`docs/engineering/AUDIT.md`](docs/engineering/AUDIT.md) §4).
