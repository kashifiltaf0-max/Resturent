# TECHNICAL_SPECIFICATION.md

**Status:** ⚠️ **SOURCE DOCUMENT NOT SUPPLIED** — this file is a tracked placeholder, not a specification.
**Created:** 2026-12-29 · **Owner action required:** yes · **Decision:** D-001 in [DECISIONS.md](DECISIONS.md)

---

## 1. What was asked for and what was found

`AGENT_BRIEF.md` (pinned 2026-12-29) says:

> SOURCE OF TRUTH: The ServeMind Product Thesis and Master Technical Specification. Before any work,
> save both as docs/PRODUCT_THESIS.md and docs/TECHNICAL_SPECIFICATION.md. Read them fully. Refer to
> section numbers in your reports.

**A document titled "Master Technical Specification" does not exist** in the workspace, in git history
on any branch, in the owner's connected Google Drive, or in the GitHub account. The search log is in
[PRODUCT_THESIS.md §1](PRODUCT_THESIS.md#1-what-was-asked-for-and-what-was-found); the same search
covered both documents.

What **does** exist — and is the closest thing the project has to a technical source of truth — is on
the sibling branch `arena/8c28ad4c-resturent` (14 commits, last pushed 2026-12-05, **not merged**):

| Candidate document on `arena/8c28ad4c-resturent`                          | What it is                                                                                                                                                                               | Is it the named document?                                                                                                                                 |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/SYSTEM_ARCHITECTURE.md` (677 lines, authored v1.0)                  | Technical architecture: 29 modules, ownership, boundaries, data flows, API conventions, multi-tenancy/security, AI layer, realtime/outbox, offline resilience, infrastructure, evolution | **Closest match** to a technical specification, but written as an architecture doc, and it was generated from the PRD + briefs, not supplied by the owner |
| `docs/DATABASE_SCHEMA.md` (2 443 lines, authored v1.5)                    | Every table, column, index, policy, ledger, retention rule                                                                                                                               | Companion, not the spec                                                                                                                                   |
| `docs/DEVELOPMENT_MASTER_PLAN.md` (747 lines, authored v1.0)              | Milestones M0–M7, workstreams, dependency graph, tests, CI/CD, risk register                                                                                                             | Companion, not the spec                                                                                                                                   |
| `docs/*.brief.md` (3 files, imported verbatim)                            | The briefs that commissioned the three authored docs — `ROLE: Principal Software Architect`, `Data base scheme`, `Devolapment MasterPlane` from Drive                                    | Commissions, not the spec                                                                                                                                 |
| `docs/PRD.md` (1 365 lines, imported verbatim from Drive " ServeMind Pd") | The owner's product requirements + system specification                                                                                                                                  | **Product** source of truth                                                                                                                               |

## 2. Reversible default in force until the real document arrives

Recorded as **D-001** in [DECISIONS.md](DECISIONS.md). Summary:

1. **The product source of truth** is the Drive document " ServeMind Pd" (`docs/PRD.md` on the sibling
   branch). It is the only product document the owner produced and its own header calls it "Complete
   Product Requirements & Technical Foundation … PRD + System Specification".
2. **The technical source of truth** — until the owner supplies a document explicitly named _Master
   Technical Specification_ — is the sibling branch's `docs/SYSTEM_ARCHITECTURE.md` (v1.0) **once it is
   present on this branch**. That requires the owner's decision on whether to merge/bring over the
   sibling branch's work (D-002/D-003).
3. **Precedence**: owner's prompt > `AGENT_BRIEF.md` > PRD (product behaviour) > `SYSTEM_ARCHITECTURE.md`
   (technical structure) > `DATABASE_SCHEMA.md` > `DEVELOPMENT_MASTER_PLAN.md` > `docs/DECISIONS.md`.
4. Reports cite the PRD / SYSTEM_ARCHITECTURE by **their own section numbers** and state which document
   the number comes from. No §N citation of this file is valid until the real document replaces it.

## 3. Stack conflict the owner must resolve before implementation (summary; details D-002, D-004)

The brief says ServeMind is built on **"the connected Readdy project (React frontend), Supabase (Postgres,
Auth, RLS, Edge Functions, Realtime, Storage), and GitHub"**, and mandates `supabase/seed.sql`,
`supabase/functions`, Edge Functions as the server enforcement layer and pgTAP RLS tests.

**None of that exists in the repository.** What exists on the sibling branch is a different stack that
the same brief's Rule 1 ("inspect before changing") and the TOOLING rule ("Do not replace the existing
stack without a documented reason") protect:

| Concern               | Brief names                            | Sibling branch has                                                                                                                                   | Where it lives                                    |
| --------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Frontend              | Readdy-generated React app             | Next.js apps (`apps/customer-web`, `apps/management-web`) — not connected to Vercel or Readdy                                                        | `docs/adr/0004`, `docs/engineering/TECH_STACK.md` |
| Backend               | Supabase Edge Functions + DB functions | Fastify (Node) modular monolith API                                                                                                                  | `docs/adr/0002-fastify-modular-monolith.md`       |
| Database & migrations | Supabase migrations under `supabase/`  | Drizzle schema + hand-written SQL migrations `packages/database/migrations/0000`–`0008`, run against Postgres or PGlite; RLS enabled in 5 migrations | `docs/adr/0003-drizzle-postgres-pglite.md`        |
| Auth                  | Supabase Auth                          | Custom session/identity tables in the API                                                                                                            | `docs/engineering/ACCESS_CONTROL.md`              |
| Realtime              | Supabase Realtime                      | Postgres LISTEN/NOTIFY-style/outbox plan                                                                                                             | `docs/adr/0007-realtime-outbox-analytics.md`      |
| Storage               | Supabase Storage                       | Not yet implemented                                                                                                                                  | —                                                 |
| Functions             | Edge Functions                         | —                                                                                                                                                    | —                                                 |
| Dev seed              | `supabase/seed.sql`                    | `packages/database/seeds/*` (dev-only)                                                                                                               | —                                                 |
| Tests                 | pgTAP + Playwright                     | 18 test files under pnpm; isolation suite in `packages/database/test`                                                                                | `docs/engineering/TESTING_STRATEGY.md`            |
| Hosting               | Vercel                                 | No project connected to this repo (`servemind-dashboard` is an unrelated static HTML deploy)                                                         | —                                                 |
| Supabase project      | Should exist                           | One paused project `xuitlyuevfiqgwphrldx` ("Google ai studio QRAUM") — **not** ServeMind-branded; status INACTIVE                                    | Supabase connector                                |

Until the owner rules (D-002/D-004), no implementation work on either stack can be called "correct".
The brief's own conflict-resolution rule (Rule 1 + TOOLING: inspect, don't silently replace) is the
reason this is escalated instead of guessed.

## 4. Definition of done for this file

- [ ] Owner supplies the Master Technical Specification **or** confirms in D-001 that
      `SYSTEM_ARCHITECTURE.md` (sibling branch, brought onto this branch) **is** the technical source of
      truth.
- [ ] Document stored here verbatim (or the sibling doc's content copied in) with a provenance header.
- [ ] D-002 (Readdy) and D-004 (Supabase vs Fastify/Drizzle stack) resolved against it.
- [ ] `docs/README.md` status table updated; D-001 closed.
