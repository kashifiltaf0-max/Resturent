# ServeMind — Restaurant OS

An integrated restaurant operating system: guests order from a QR code, kitchens cook from a live
display, managers run menus, stock and staff, and owners read the business — on one shared data
foundation, with AI as an intelligence layer over real operational records.

**Status: M3 complete — the till now takes money.** A guest scans the QR code on a table, orders from the
live menu and watches the order move from _placed_ to _served_ over a server-sent event stream. The
kitchen works one ticket per station and the guest's status is **derived** from those tickets. At the
counter, an authorised member of staff opens a shift with a float, bills a table or a counter sale, takes
cash (with change) or a card on the terminal, issues a numbered receipt, refunds part of it with a reason,
and closes the day against a count — with every capture, refund and void appended to a ledger that cannot
be edited, and a reconciliation that reports disagreement instead of hiding it.

**No live payment provider is operational.** The adapter seam is real (`cash`, `manual`, `simulated`), the
webhook path verifies an HMAC signature and deduplicates replays, and `PAYMENT_PROVIDER=stripe` is
refused at startup rather than silently simulated. Every payment the demo takes is stamped `is_simulated`
and reported as `mode: 'simulated'`, `verifiedAgainstProvider: false`. There are no keys and no network
reachable to a processor here, so no card has been charged — see
[ADR-0010](docs/adr/0010-payments-provider-seam-and-ledger.md).

Underneath: M1 platform (authentication, organizations, restaurants, branches, memberships, RBAC, audit
logging), M2 (profile, settings, hours, floor plan, QR codes, catalogue, variants, modifiers, versioned
menus, publishing, price history), M2b (dining sessions, server-priced ordering, idempotency, tracking,
reviews), M2c (stations, tickets, edits, refund decisions, table service) and M3 (bills, payments,
receipts, shifts, ledger, closing).

Next: **M4 — inventory and procurement**. See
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
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)                 | v1.5    | 114-table target (54 live), RLS, ledgers, indexing, retention |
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

M3 is complete: **54 tables, 48 under forced Row-Level Security, 11 append-only tables enforced by grants,
127 automated tests and 128 documented API paths**, plus a third live acceptance run (**106 checks** for
the till). Money is `numeric(14,4)` end to end; `payment_transactions` is the append-only truth and
`payments.status` a cache derived from it, so reconciliation compares two independently written records
and reports any divergence rather than repairing it. A refund cannot exceed the captured remainder — a
check constraint says so as well as the service. A retried tap, a redelivered webhook and a double-submit
all converge on the payment that already exists. No column anywhere holds a card number, CVV or expiry;
a test posts a full PAN to the cash endpoint to prove it is neither stored nor echoed.

Not yet built, deliberately: a **live** payment provider (see above), employee records and shift rosters
(WS-18), PDF receipts and printer/cash-drawer hardware, POS keypad order entry, promotions, inventory,
review replies, and a browser-level E2E suite (no browser in this environment — blockers are named in
[`docs/engineering/AUDIT.md`](docs/engineering/AUDIT.md) §4).

---

## Agent brief, audit and decision register

| Path                                                                         | Contents                                                                                     |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`AGENT_BRIEF.md`](AGENT_BRIEF.md)                                           | The pinned principal-engineer brief: verbatim instructions, project binding, rules mapping   |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                                     | Ambiguity register D-001 … D-019 (assumption · impact · reversible default)                  |
| [`docs/PRODUCT_THESIS.md`](docs/PRODUCT_THESIS.md)                           | ⚠️ Placeholder — the named source document was not supplied (D-001)                          |
| [`docs/TECHNICAL_SPECIFICATION.md`](docs/TECHNICAL_SPECIFICATION.md)         | ⚠️ Placeholder — the named source document was not supplied (D-001)                          |
| [`docs/audit/PROJECT_AUDIT.md`](docs/audit/PROJECT_AUDIT.md)                 | System audit: what exists, what works, mock-data map, defects found, dependency versions     |
| [`docs/audit/SYSTEM_ARCHITECTURE.md`](docs/audit/SYSTEM_ARCHITECTURE.md)     | Current architecture vs the four-layer target (Mermaid)                                      |
| [`docs/audit/GAP_ANALYSIS.md`](docs/audit/GAP_ANALYSIS.md)                   | Spec section → Exists / Partial / Missing / Conflicts, with evidence                         |
| [`docs/audit/DATABASE_SCHEMA.md`](docs/audit/DATABASE_SCHEMA.md)             | 54 built tables vs the 114-table target → final list, additions, redundancy, ERD             |
| [`docs/audit/SECURITY_PLAN.md`](docs/audit/SECURITY_PLAN.md)                 | RLS model, auth helpers, Edge Function auth pattern, QR token model, secrets per environment |
| [`docs/audit/FEATURE_STATUS_MATRIX.md`](docs/audit/FEATURE_STATUS_MATRIX.md) | One row per feature: status + blocking dependency                                            |
| [`docs/audit/DEVELOPMENT_ROADMAP.md`](docs/audit/DEVELOPMENT_ROADMAP.md)     | Phase 0 → M7 sequence, gates, risks                                                          |

**Supabase:** the only connected project is **INACTIVE** with no schema, no Edge Functions and no
secrets. Migrations cannot be applied from this environment — see
`docs/audit/SECURITY_PLAN.md` §7.

**Status of the defects in `docs/audit/PROJECT_AUDIT.md` §6:** BUG-01 … BUG-07 were fixed in code
on this branch (2026-12-29) — each row's **"Fixed"** column names the change and the test that covers
it. Notably: the `postgres` `ping()` regression is covered by a wire-protocol stub test, `PAYMENT_*`
settings moved into the Zod config (unknown provider names now refuse to boot), both web apps gained
unit tests (0 → 23), and `payments.is_simulated` became a real, backfilled column (migration 0009).
Test count after the fixes: **165**.
