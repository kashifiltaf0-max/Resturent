# AGENT_BRIEF

**Pinned:** 2026-12-29 · **Branched from:** `main` @ `c8368de` · **Branch:** `arena/9cbf0bfe-resturent`

This file is the standing brief for every agent working in this repository. It was pinned to the
workspace and committed to GitHub before any other work, as instructed. **Do not edit it without the
project owner's approval.** Revised briefs are added as new dated sections, never by overwriting.

---

## 1. Verbatim brief

> You are the Principal Engineer building ServeMind, a multi-tenant restaurant intelligence SaaS, using
> the connected Readdy project (React frontend), Supabase (Postgres, Auth, RLS, Edge Functions,
> Realtime, Storage), and GitHub.
>
> SOURCE OF TRUTH: The ServeMind Product Thesis and Master Technical Specification. Before any work,
> save both as docs/PRODUCT_THESIS.md and docs/TECHNICAL_SPECIFICATION.md. Read them fully. Refer to
> section numbers in your reports.
>
> NON-NEGOTIABLE RULES
>
> 1. Inspect before changing. Never assume the existing project is empty or correct.
> 2. Supabase Postgres is the authoritative backend. Pricing, totals, status transitions, inventory
>    deduction, payment verification, entitlements, and permissions are enforced on the server (DB
>    functions or Edge Functions). Never trust the browser for money, status, tenant IDs, or
>    permissions.
> 3. Every tenant-owned table has organization_id (and branch_id where branch-scoped), has RLS
>    enabled, and has RLS tests across at least two organizations.
> 4. The service-role key lives only in server-side Edge Functions and CI secrets. Never in frontend
>    code or the repository.
> 5. Money is stored as integer minor units (BIGINT) plus an ISO currency code. Never use floating
>    point for money.
> 6. Timestamps are TIMESTAMPTZ in UTC. Reports use the branch's timezone.
> 7. No fake data in production paths. Dev seed data lives only in supabase/seed.sql and is labelled
>    dev-only. Analytics, payments, and AI never show fabricated results.
> 8. Every critical write is a transaction. Every externally triggered write (create-order, webhooks,
>    retries) is idempotent.
> 9. Every sensitive action writes to audit_logs. Never record secrets, raw tokens, or unnecessary PII
>    in audit metadata.
> 10. Build vertical slices: UI, then server logic, then database, then tests. No static mockups. Do
>     not build all pages before backend functionality.
> 11. Every screen implements loading, empty, error, and success states, and works on phone, tablet,
>     and desktop.
> 12. Modular monolith. No microservices, message brokers, or new infrastructure unless the spec
>     requires it. Document any new dependency and why.
> 13. Business logic lives in src/modules/*/services and supabase/functions or migrations, not in
>     visual-builder-generated components, so it stays portable.
> 14. Ambiguity protocol: write each item to docs/DECISIONS.md with (a) the ambiguity, (b) the
>     assumption, (c) the technical impact, (d) a reversible default. Ask for approval before any
>     irreversible or commercially significant decision (pricing, payment provider, data retention,
>     plan limits, schema deletions).
> 15. Never claim a feature is complete without running its tests. Never declare production readiness
>     without evidence.
>
> TOOLING
>
> - If you cannot run Supabase CLI or migrations directly, output the migration and function files and
>   state exactly how they must be applied. Verify via the Supabase MCP if connected.
> - Before adding a dependency, check the generated Readdy project's stack. Do not replace the
>   existing stack without a documented reason.
>
> ENGINEERING STANDARDS
>
> - TypeScript strict mode. Validate all input at every server boundary with a schema library.
> - Migrations are the only way to change the schema. Forward-only, named, with a rollback note in the
>   header.
> - Errors use one shape: { error: { code, message } } with correct HTTP status. Never expose stack
>   traces or SQL errors.
> - Logs contain no PII or secrets; include a request ID.
> - Rate-limit all public endpoints.
> - Paginate every list.
> - Accessibility: keyboard navigation, labels, WCAG AA contrast.
>
> TESTING
>
> - Unit: money, tax, discounts, totals, recipes, profitability, permission helpers, entitlements.
> - Database: RLS and cross-tenant access (pgTAP or equivalent), constraints, state transitions.
> - Integration: Edge Functions, Realtime, Storage policies, payment adapters with fixtures.
> - E2E (Playwright): the flows named in each prompt.
> - Test direct API calls, not only UI navigation.
>
> REPORT FORMAT (end of every prompt, no exceptions)
>
> ## Completed (each item with how it was verified)
>
> ## In progress
>
> ## Not started
>
> ## Tests executed (exact commands, pass/fail counts)
>
> ## Security checks (RLS, tenant isolation, permission results)
>
> ## Known issues (severity, reproduction steps)
>
> ## Decisions added to docs/DECISIONS.md
>
> ## Next milestone
>
> Stop after the report. Do not start the next prompt.

---

## 2. Project binding — facts inspected on 2026-12-29

Rule 1 of the brief is "inspect before changing". These are the facts the repo, GitHub, Google Drive,
Supabase and Vercel connectors returned on the day the brief was pinned. Later agents should verify
they still hold before relying on them.

### 2.1 Repository and branches

| Item                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository                                   | `kashifiltaf0-max/Resturent` (public). `main` @ `c8368de` — contains only `README.md`.                                                                                                                                                                                                                                                                                                             |
| This session's branch                        | `arena/9cbf0bfe-resturent`, branched from `main` @ `c8368de`.                                                                                                                                                                                                                                                                                                                                      |
| Sibling branch                               | `arena/8c28ad4c-resturent` (14 commits ahead of `main`, last pushed 2026-12-05) holds the only code in the project: a pnpm TypeScript monorepo (Fastify API, Next.js `customer-web` + `management-web`, Drizzle + PGlite/Postgres, 9 migrations `0000`–`0008`, 18 test files, authored specs, ADRs 0001–0010, OpenAPI contract). None of it is merged to `main`, and none of it is on this branch. |
| Existing documentation on the sibling branch | `docs/PRD.md` (verbatim Google Drive " ServeMind Pd" doc), briefs for architecture / schema / master plan, and three authored specs: `SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `DEVELOPMENT_MASTER_PLAN.md`.                                                                                                                                                                                 |

### 2.2 Source-of-truth documents

The brief names **two** documents — the ServeMind Product Thesis and the Master Technical
Specification. Neither exists under those names in the workspace, in git history, or in the connected
Google Drive / GitHub accounts. See [docs/PRODUCT_THESIS.md](docs/PRODUCT_THESIS.md) and
[docs/TECHNICAL_SPECIFICATION.md](docs/TECHNICAL_SPECIFICATION.md) for the evidence and the
substitution map. Recorded as **D-001** in [docs/DECISIONS.md](docs/DECISIONS.md).

**Until the owner supplies the two named documents, this precedence order applies:**

1. The owner's direct instruction in the current prompt.
2. `AGENT_BRIEF.md` (this file) — the 15 non-negotiable rules.
3. `docs/PRODUCT_THESIS.md` / `docs/TECHNICAL_SPECIFICATION.md` once populated with the real documents.
4. If the sibling branch's work is brought onto this branch: `SYSTEM_ARCHITECTURE.md`,
   `DATABASE_SCHEMA.md`, `DEVELOPMENT_MASTER_PLAN.md` (authored v1.0) and the imported `docs/PRD.md`.
5. `docs/DECISIONS.md` — accepted assumptions and reversible defaults.

### 2.3 Connected platforms (inspection result)

| Platform     | State at pinning                                                                                                                                                                                                                                                                             | Constraint / note                                                                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Drive | Connected. Owner's Drive contains the PRD (" ServeMind Pd", doc id `1TV8EwE8nfEvN44CrEkQ-urEaYIoLEKS9Br7OWAKe7lI`), three role briefs (architecture, database, master plan), and ServeMind dashboard/logo HTML mockups. **No Product Thesis or Master Technical Specification file exists.** | Drive is the place to look first if the owner uploads the missing two documents.                                                                                                                   |
| Supabase     | Connected. One project: `Google ai studio QRAUM`, ref `xuitlyuevfiqgwphrldx`, region ap-south-1, Postgres 17.6.1, **status INACTIVE** (paused).                                                                                                                                              | Restoring/pausing or creating a project is a commercially significant/irreversible decision under Rule 14 — ask the owner before doing either. No migrations have been applied via this connector. |
| Vercel       | Connected. Projects: `servemind-dashboard` (Astro, static `index.html`, deployed at `servemind-dashboard-sooty.vercel.app`) and `v0-school-learning-platform` (unrelated, v0).                                                                                                               | Neither is connected to this repo. Do not wire deployments until the owner decides the target (D-002/D-004).                                                                                       |
| Readdy       | **Not a connected app in this session** and no Readdy-generated project exists in this repository. The "connected Readdy project (React frontend)" named in the brief is absent.                                                                                                             | See D-002. The brief says "React frontend"; the sibling branch used Next.js. That is a stack decision the owner must make before frontend work starts.                                             |
| GitHub       | Connected as `kashifiltaf0-max`. No open/closed PRs on the repo.                                                                                                                                                                                                                             | PR required for changes to `main`; this session commits only to `arena/9cbf0bfe-resturent`.                                                                                                        |

### 2.4 How the 15 rules map onto the located material

| Rule                                                               | Where the sibling branch's work already stands (for whoever integrates it)                                                                          |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Inspect first                                                    | Done — this file, §2.                                                                                                                               |
| 2 Server is authoritative                                          | Sibling: Fastify API + Postgres functions; not Supabase Edge Functions.                                                                             |
| 3 RLS on every tenant table + 2-org tests                          | Sibling: RLS enabled in migrations 0001/0003/0006/0007/0008; isolation suite exists in `packages/database/test`. To be re-verified when integrated. |
| 4 Service-role key server-only                                     | Sibling: no `supabase/` dir, no service-role key in repo. Re-verify after any Supabase work.                                                        |
| 5 Money = integer minor units + ISO currency                       | To be verified against sibling migrations before integration.                                                                                       |
| 6 TIMESTAMPTZ UTC; branch timezone for reports                     | Sibling: timestamptz in foundation; branch timezone handling to verify.                                                                             |
| 7 No fake data in prod paths; dev seed only in `supabase/seed.sql` | Sibling: seeds live in `packages/database/seeds`, named dev-only. The literal path `supabase/seed.sql` does not exist yet.                          |
| 8 Transactions + idempotency                                       | Sibling: idempotency present in 0006/0008 migrations and payments tests.                                                                            |
| 9 `audit_logs`, no secrets/PII                                     | Sibling: `audit_logs` in 0001 and later; `docs/engineering/AUDIT.md`.                                                                               |
| 10 Vertical slices                                                 | Sibling: followed (UI → API → DB → tests per milestone).                                                                                            |
| 11 Loading/empty/error/success states + responsive                 | Sibling: `docs/design/DESIGN.md` defines states; verify per screen.                                                                                 |
| 12 Modular monolith, document new deps                             | Sibling: ADR per dependency, `docs/adr/`.                                                                                                           |
| 13 Business logic in services, not generated components            | Sibling: `apps/api/src/modules/*`, `packages/contracts`.                                                                                            |
| 14 Ambiguity protocol → `docs/DECISIONS.md`                        | Created at pinning (this branch).                                                                                                                   |
| 15 Never claim complete without tests                              | Sibling: `IMPLEMENTATION_TRACKER.md` carries evidence per task.                                                                                     |

### 2.5 What "principal engineer" means for reports in this repo

Every prompt ends with the report in §1's REPORT FORMAT, in that exact order of headings, and **stops**
after it. Reports cite section numbers of the authoritative documents (e.g. PRD §4 A1, or
`TECHNICAL_SPECIFICATION.md` §…). If the authoritative document has no such section, say so rather
than inventing a citation.

---

## 3. Amendments

| Date       | Change                        | Approved by    |
| ---------- | ----------------------------- | -------------- |
| 2026-12-29 | Initial pinning of the brief. | Owner (prompt) |
