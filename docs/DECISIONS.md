# DECISIONS.md

Ambiguity register for ServeMind, per `AGENT_BRIEF.md` Rule 14. Every unresolved ambiguity gets a
four-part entry: **(a) the ambiguity**, **(b) the assumption in force**, **(c) technical impact**,
**(d) a reversible default** — and a **Review trigger / status**. Items that are irreversible or
commercially significant are flagged **⛔ OWNER APPROVAL REQUIRED** and are not acted on until the owner
answers.

**Created:** 2026-12-29 · **Author:** Principal Engineer (agent) · **Open items:** 4

| ID | Title | Severity | Status |
| --- | --- | --- | --- |
| D-001 | Two source-of-truth documents not supplied | Blocker for spec-grounded work | Open — default in force |
| D-002 | "Connected Readdy project (React)" and the frontend stack | Blocker for frontend work | Open — ⛔ owner approval required |
| D-003 | Sibling branch `arena/8c28ad4c-resturent` holds all existing code; merge or abandon? | High — direction | Open — ⛔ owner approval required for merge |
| D-004 | Supabase stack (brief) vs Fastify + Drizzle + Next.js stack (existing code) | High — architecture | Open — ⛔ owner approval required |

---

## D-001 — The ServeMind Product Thesis and Master Technical Specification were not supplied

**Status:** Open — reversible default in force · **Flagged:** no irreversible decision blocked yet
**Raised:** 2026-12-29, when the brief was pinned. **Related:** [PRODUCT_THESIS.md](PRODUCT_THESIS.md),
[TECHNICAL_SPECIFICATION.md](TECHNICAL_SPECIFICATION.md).

**(a) The ambiguity.** The brief says: "SOURCE OF TRUTH: The ServeMind Product Thesis and Master
Technical Specification. Before any work, save both as docs/PRODUCT_THESIS.md and
docs/TECHNICAL_SPECIFICATION.md. Read them fully. Refer to section numbers in your reports." Neither
document exists in the workspace, in git history on any branch, or in the connected Google Drive /
GitHub accounts (full search log in `docs/PRODUCT_THESIS.md` §1). Typical causes: the document lives
outside the connected apps (Notion, email, local files), has a different name, or was meant to be one
of the Drive docs.

**(b) The assumption.** The owner's most recent product document is the Drive doc " ServeMind Pd"
("Complete Product Requirements & Technical Foundation … PRD + System Specification", v1.0). The
closest technical document is the sibling branch's authored `SYSTEM_ARCHITECTURE.md` (v1.0), derived
from that PRD. Therefore, until told otherwise: the **PRD is the product source of truth**, and
**SYSTEM_ARCHITECTURE.md (on the sibling branch) is the technical source of truth**; both
`docs/PRODUCT_THESIS.md` and `docs/TECHNICAL_SPECIFICATION.md` are clearly marked placeholders and
no section number is ever cited from them. No product-shaped or architecture-shaped work happens on
this branch until the owner answers or supplies the documents.

**(c) The technical impact.** Reports can only cite PRD / SYSTEM_ARCHITECTURE section numbers. Any
agent that starts implementation without the real pair risks building against the wrong thesis. The
substitution is documented in one place so it can be reversed cleanly.

**(d) The reversible default.** Placeholders + precedence chain (see `AGENT_BRIEF.md` §2.2). When the
owner supplies the documents (or confirms the substitution), their content replaces the placeholders
verbatim with a provenance header; nothing else has to change. Reversing it costs one commit.

---

## D-002 — "The connected Readdy project (React frontend)" is absent, and the brief mandates React

**Status:** Open — ⛔ OWNER APPROVAL REQUIRED before any frontend work
**Raised:** 2026-12-29.

**(a) The ambiguity.** The brief says ServeMind is built "using the connected Readdy project (React
frontend)". On inspection: Readdy is **not** one of the apps connected to this session (only
Google Drive, Supabase and Vercel are); no Readdy-generated project exists in this repository; and the
brief's Rule 13 refers to "visual-builder-generated components" (consistent with Readdy) that do not
exist yet. Meanwhile the existing code on the sibling branch is **Next.js 15 App Router** (which *is*
React, but not a Readdy/v0 export), governed by ADR-0004 and the TOOLING rule "do not replace the
existing stack without a documented reason". The brief also says "check the generated Readdy project's
stack" — there is no generated project to check.

**(b) The assumption.** No frontend code is written or replaced until the owner answers one of:
(1) Readdy project will be supplied / connected — wait for it; (2) the sibling branch's Next.js apps
*are* the frontend — treat as settled; (3) generate a fresh React app with a named stack — provide it.

**(c) The technical impact.** Next.js App Router (server components, file-based routing, RSC data
fetching) vs a Vite/Readdy SPA (client-side fetch, own routing) change how the frontend talks to the
API (server vs client Supabase calls), how auth cookies flow, and where validation lives. Choosing
wrong means rework of every screen.

**(d) The reversible default.** If the owner does not answer before frontend work is needed, the
default is **the existing Next.js apps on the sibling branch** (Rule 1: inspect, and TOOLING: do not
replace an existing stack silently) — React, TypeScript strict, Tailwind, tokens per
`docs/engineering/DESIGN_SYSTEM.md`. Reversible: a Readdy export can replace the app shell later
without touching the API/DB contracts if business logic stays in `services` (Rule 13).

---

## D-003 — The only code that exists is on an unmerged sibling branch

**Status:** Open — ⛔ OWNER APPROVAL REQUIRED for the merge decision
**Raised:** 2026-12-29.

**(a) The ambiguity.** This branch (`arena/9cbf0bfe-resturent`, from `main` @ `c8368de`) contains one
`README.md`. `main` contains the same. A sibling branch `arena/8c28ad4c-resturent` — created by an
earlier session from the same base — has 14 commits (2026-12-01 → 2026-12-05) implementing the project
through milestone **M3**: engineering foundation, platform core (tenancy, identity, RBAC, audit),
restaurant & catalogue setup, the customer ordering loop, kitchen operations, and payments/bills/
receipts/shifts/POS. Nothing was merged to `main`; there are no PRs. The brief says "inspect before
changing — never assume the existing project is empty or correct", which presumes one project; here
the project exists on a branch this session is told not to work on.

**(b) The assumption.** The sibling branch's work is the real existing project ("never assume it is
empty"). This session does **not** merge, cherry-pick, or switch to that branch on its own (it cannot —
an agent session works only on its own branch) and does not rebuild from scratch in parallel, because
that would fork the codebase.

**(c) The technical impact.** Every foundational rule (RLS policies, money-as-integer, audit log,
idempotency, migrations 0000–0008) already has an implementation and tests on that branch. Duplicating
it here would create two divergent implementations. `main` is empty, so there is no conflict risk in
merging — only in deciding *what* `main` should be.

**(d) The reversible default.** Present the decision to the owner with three options:
(1) **Merge `arena/8c28ad4c-resturent` → `main`** (fast-forward; 14 commits; then re-branch this
session from `main` next session) — recommended if that work is trusted;
(2) bring selected commits/docs onto this branch (e.g. only `docs/` + `packages/database/migrations`);
(3) abandon the sibling branch and restart under the Supabase stack of the brief (see D-004).
Nothing is lost by waiting: the branch stays on GitHub.

---

## D-004 — Two incompatible technical stacks: brief (Supabase-native) vs existing code (Fastify + Drizzle + Next.js)

**Status:** Open — ⛔ OWNER APPROVAL REQUIRED (architecture-level, affects every rule in the brief)
**Raised:** 2026-12-29. **Related:** [TECHNICAL_SPECIFICATION.md §3](TECHNICAL_SPECIFICATION.md#3-stack-conflict-the-owner-must-resolve-before-implementation-summary-details-d-002-d-004).

**(a) The ambiguity.** The brief names the stack: Supabase Postgres + Supabase Auth + RLS + **Edge
Functions** + Realtime + Storage; `supabase/seed.sql`, `supabase/functions`; server enforcement in "DB
functions or Edge Functions"; pgTAP; service-role key "only in server-side Edge Functions". The
existing code (sibling branch) is a **pnpm TypeScript monorepo**: Fastify API (modular monolith,
29 modules), Next.js apps, Drizzle ORM + hand-written Postgres migrations (PGlite for tests),
custom auth/session tables, 18 test files, ADRs 0001–0010 justifying each choice. The connected
Supabase project is one **paused, unbranded** project (`xuitlyuevfiqgwphrldx`, "Google ai studio
QRAUM", ap-south-1) with no migrations applied via the connector. So the brief's stack is largely
*greenfield*, while the existing stack contradicts it in six of eight rows.

**(b) The assumption.** The brief's rules 2–9 (server-authoritative money, RLS on every tenant table,
service key isolation, integer minor units, TIMESTAMPTZ UTC, no fake data, transactions +
idempotency, audit_logs) are **behavioural and stack-independent** — they hold on either stack. The
*names* (Edge Functions, `supabase/seed.sql`, pgTAP, Realtime, Storage) are stack-specific and cannot
both be honoured alongside the existing Fastify/Drizzle code. Until the owner chooses, this session
does not apply migrations to any Supabase project, does not create Edge Functions, does not restore
the paused Supabase project, and does not rewrite the sibling branch's schema.

**Options for the owner:**
| Option | What it means | Cost |
| --- | --- | --- |
| **A. Brief's stack (Supabase-native)** | Port the domain to `supabase/migrations` + `supabase/functions` (Deno) + `supabase/seed.sql`; RLS policies in SQL; pgTAP; Supabase Auth/Realtime/Storage; React (Readdy) frontend; restore or create a ServeMind Supabase project (new project = cost). | Discards most of sibling branch's API layer; re-implements auth, sessions, RLS tests; effort high; but matches the brief's literal text and the paused project becomes the backend. |
| **B. Existing stack (Fastify + Drizzle + Next.js), Postgres at Supabase** | Keep the monolith; point `DATABASE_URL` at the Supabase Postgres (or a fresh project); keep RLS + integer money + audit + idempotency; skip Edge Functions/Auth/Realtime/Storage; Vercel hosts Next.js, API elsewhere. | Lowest effort; deviates from brief's named services; needs an ADR amending the brief (the brief allows "document any new dependency / do not replace stack without reason"). |
| **C. Hybrid** | Existing schema and API logic, but move enforcement to DB functions + RLS (already partly there), and deploy API on Supabase Edge Functions only if a concrete need appears. | Medium; risks two sources of truth unless boundaries are documented. |

**(c) The technical impact.** Option A touches every table, policy, function and test; Option B is
mostly configuration + documentation of the deviation; Option C is a refactor with a period of
duplication. Features (orders, payments, KDS) are unaffected in *scope* but rewritten in *plumbing*.
The paused Supabase project may need restoring (commercial) or replacing.

**(d) The reversible default.** Default while undecided: **do not write schema or server code on
either stack**; documentation and inspection only. If a reversible default must be chosen for a
non-critical piece, prefer the brief's rules (behaviour) over the brief's service names (stack), and
record every deviation here. Reversible: schema porting is mechanical if the domain model is right.

---

## Changelog

| Date | Item | Change |
| --- | --- | --- |
| 2026-12-29 | D-001 … D-004 | Created when the brief was pinned: inspection of repo, sibling branch, Drive, Supabase, Vercel. |
