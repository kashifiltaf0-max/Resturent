# DECISIONS.md

Ambiguity register for ServeMind, per `AGENT_BRIEF.md` Rule 14. Every unresolved ambiguity gets a
four-part entry: **(a) the ambiguity**, **(b) the assumption in force**, **(c) technical impact**,
**(d) a reversible default** — and a **Review trigger / status**. Items that are irreversible or
commercially significant are flagged **⛔ OWNER APPROVAL REQUIRED** and are not acted on until the owner
answers.

**Created:** 2026-12-29 · **Author:** Principal Engineer (agent) · **Open items:** 19 project decisions (D-003 executed, D-020 resolved) + 13 team-lead decisions pending text

**Sections:** §A project decisions **D-001…D-004** (raised when the brief was pinned) · §B project decisions **D-005…D-019** (raised by the Task-2 audit) · §C **team-lead decisions D1–D13** — _all pending approval; their text has not been supplied to this session_.

## Register

### §A — raised at brief-pinning (Task 1)

| ID    | Title                                                                                | Severity                       | Status                                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-001 | Two source-of-truth documents not supplied                                           | Blocker for spec-grounded work | Open — default in force                                                                                                                            |
| D-002 | "Connected Readdy project (React)" and the frontend stack                            | Blocker for frontend work      | Open — ⛔ owner approval required                                                                                                                  |
| D-003 | Sibling branch `arena/8c28ad4c-resturent` holds all existing code; merge or abandon? | High — direction               | **Executed 2026-12-29** on owner instruction — option (1) merged into `arena/9cbf0bfe-resturent` (`7c257d2`, 14 commits); owner may still redirect |
| D-004 | Supabase stack (brief) vs Fastify + Drizzle + Next.js stack (existing code)          | High — architecture            | Open — ⛔ owner approval required                                                                                                                  |

### §B — raised by the Task-2 audit (2026-12-29)

| ID    | Title                                                                                                       | Severity              | Status                                                             |
| ----- | ----------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------ |
| D-005 | The "Spec / PRD" numbering (Parts I–XIX, Modules 1–10, §5.2, §6.6) does not exist in any reachable document | Medium — traceability | Open — default in force                                            |
| D-006 | "The four-layer architecture in Spec Part II" is undefined                                                  | Medium — architecture | Open — definition adopted as default                               |
| D-007 | Team-lead decisions D1–D13: text not supplied                                                               | Medium — planning     | Open — all marked pending approval (§C)                            |
| D-008 | Money representation: `numeric(14,4)` (existing) vs BIGINT minor units (brief)                              | **High** — data       | Open — ⛔ owner approval required (data migration)                 |
| D-009 | Auth source of truth: API's own JWT auth (existing) vs Supabase Auth (brief)                                | High — architecture   | Open — ⛔ owner approval required                                  |
| D-010 | Payment provider: none chosen; only `SimulatedProvider` exists                                              | **High** — commercial | Open — ⛔ owner approval required                                  |
| D-011 | Realtime transport: SSE (existing) vs WebSocket (PRD §7.3/§14)                                              | Medium                | Open — default in force                                            |
| D-012 | Image/receipt storage: local disk (existing) vs object storage                                              | Medium                | Open — default in force                                            |
| D-013 | Subscription plans, plan limits and entitlements (PRD §13)                                                  | **High** — commercial | Open — ⛔ owner approval required                                  |
| D-014 | Adopt the 7 built-but-untargetted tables; skip `carts`/`cart_items`                                         | Low — schema          | Open — default in force                                            |
| D-015 | Idempotency state lives in a new `idempotency_keys` table                                                   | Low — schema          | Open — default in force                                            |
| D-016 | Ingredient quantity representation (`numeric` + unit vs integer milli-units)                                | Medium — schema       | Open — decide in M4                                                |
| D-017 | A QR token is a shared credential (screenshot = anyone at the table can order)                              | Low — product         | Open — accepted product property                                   |
| D-018 | Time-based menus (breakfast/lunch/dinner windows) have no model                                             | Medium — feature      | Open — wait for D-005 confirmation                                 |
| D-019 | Price lists / tiered pricing: build `price_lists` or not                                                    | Low — schema          | Open — default in force                                            |
| D-020 | BUG-06 resolution: `is_simulated` — add the promised column, or correct the docs?                           | Low — schema          | **Resolved 2026-12-29** — column added (migration 0009 + backfill) |

### §C — team-lead decisions D1–D13 (text not received)

| ID       | Decision text supplied?                                                                                                                                                                                                                                                         | Status                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| D1 … D13 | **No.** The instruction to this session was to "include decisions D1–D13 from the team lead, marked pending approval unless the team lead has answered". Their text was not present in the brief (`AGENT_BRIEF.md`), this repo, the sibling branch, the Drive files, or GitHub. | **PENDING APPROVAL** (all 13) |

**What is needed to close §C:** the owner pastes the 13 decision lines verbatim (one per row). They will be transcribed into the table above with the same four parts as §A/§B — (a) ambiguity, (b) assumption, (c) impact, (d) reversible default — and each marked _pending approval_ until the team lead answers, per the instruction. No decision text has been invented here.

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
exist yet. Meanwhile the existing code on the sibling branch is **Next.js 15 App Router** (which _is_
React, but not a Readdy/v0 export), governed by ADR-0004 and the TOOLING rule "do not replace the
existing stack without a documented reason". The brief also says "check the generated Readdy project's
stack" — there is no generated project to check.

**(b) The assumption.** No frontend code is written or replaced until the owner answers one of:
(1) Readdy project will be supplied / connected — wait for it; (2) the sibling branch's Next.js apps
_are_ the frontend — treat as settled; (3) generate a fresh React app with a named stack — provide it.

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

**Status:** **Executed 2026-12-29 on the owner's instruction** ("fix these with best possible
solutions") — option (1): `arena/8c28ad4c-resturent` merged into this branch with `--no-ff` (`7c257d2`,
14 commits). Conflict resolution: the sibling's `docs/SYSTEM_ARCHITECTURE.md` (v1.0) and
`docs/DATABASE_SCHEMA.md` (v1.5) keep the plain names because ~19 files cross-reference them by
filename; the audit documents from this branch moved to `docs/audit/` (`PROJECT_AUDIT`,
`SYSTEM_ARCHITECTURE`, `GAP_ANALYSIS`, `DATABASE_SCHEMA`, `SECURITY_PLAN`, `FEATURE_STATUS_MATRIX`,
`DEVELOPMENT_ROADMAP`), each with a location note. Integration verified after the merge: `pnpm
install --frozen-lockfile`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm
build` all pass. Still reversible: the merge is a normal commit; `git revert -m 1 7c257d2` returns
this branch to the docs-only state if the owner prefers another direction.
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
merging — only in deciding _what_ `main` should be.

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
_greenfield_, while the existing stack contradicts it in six of eight rows.

**(b) The assumption.** The brief's rules 2–9 (server-authoritative money, RLS on every tenant table,
service key isolation, integer minor units, TIMESTAMPTZ UTC, no fake data, transactions +
idempotency, audit_logs) are **behavioural and stack-independent** — they hold on either stack. The
_names_ (Edge Functions, `supabase/seed.sql`, pgTAP, Realtime, Storage) are stack-specific and cannot
both be honoured alongside the existing Fastify/Drizzle code. Until the owner chooses, this session
does not apply migrations to any Supabase project, does not create Edge Functions, does not restore
the paused Supabase project, and does not rewrite the sibling branch's schema.

**Options for the owner:**

| Option                                                                    | What it means                                                                                                                                                                                                                                           | Cost                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Brief's stack (Supabase-native)**                                    | Port the domain to `supabase/migrations` + `supabase/functions` (Deno) + `supabase/seed.sql`; RLS policies in SQL; pgTAP; Supabase Auth/Realtime/Storage; React (Readdy) frontend; restore or create a ServeMind Supabase project (new project = cost). | Discards most of sibling branch's API layer; re-implements auth, sessions, RLS tests; effort high; but matches the brief's literal text and the paused project becomes the backend. |
| **B. Existing stack (Fastify + Drizzle + Next.js), Postgres at Supabase** | Keep the monolith; point `DATABASE_URL` at the Supabase Postgres (or a fresh project); keep RLS + integer money + audit + idempotency; skip Edge Functions/Auth/Realtime/Storage; Vercel hosts Next.js, API elsewhere.                                  | Lowest effort; deviates from brief's named services; needs an ADR amending the brief (the brief allows "document any new dependency / do not replace stack without reason").        |
| **C. Hybrid**                                                             | Existing schema and API logic, but move enforcement to DB functions + RLS (already partly there), and deploy API on Supabase Edge Functions only if a concrete need appears.                                                                            | Medium; risks two sources of truth unless boundaries are documented.                                                                                                                |

**(c) The technical impact.** Option A touches every table, policy, function and test; Option B is
mostly configuration + documentation of the deviation; Option C is a refactor with a period of
duplication. Features (orders, payments, KDS) are unaffected in _scope_ but rewritten in _plumbing_.
The paused Supabase project may need restoring (commercial) or replacing.

**(d) The reversible default.** Default while undecided: **do not write schema or server code on
either stack**; documentation and inspection only. If a reversible default must be chosen for a
non-critical piece, prefer the brief's rules (behaviour) over the brief's service names (stack), and
record every deviation here. Reversible: schema porting is mechanical if the domain model is right.

---

## D-005 — The requested spec numbering (Parts I–XIX, Modules 1–10, §5.2, §6.6) exists in no reachable document

**Status:** Open — default in force · **Raised:** 2026-12-29 (Task 2, while writing GAP_ANALYSIS).

**(a) The ambiguity.** The Task-2 prompt asks for the gap analysis to map "every spec section (Parts I–XIX, Modules 1–10, Sections 6.1–6.6)", the database doc to reconcile "against Spec 5.2", and the system architecture doc to compare with "the target four-layer architecture in Spec Part II". None of these structures exists: `docs/PRD.md` numbers its sections 1–16 and its modules A–I; the sibling `SYSTEM_ARCHITECTURE.md` ends at §6.5 (no 6.6); `DATABASE_SCHEMA.md` uses lettered sections A–L (no 5.2). Full search log: `GAP_ANALYSIS.md` §0.

**(b) The assumption.** The PRD is the product spec; the sibling `SYSTEM_ARCHITECTURE.md` and `DATABASE_SCHEMA.md` are the technical specs. The gap analysis is mapped to the PRD's real sections, with an explicit cross-walk table at the top showing which real section stands in for each requested one.

**(c) The technical impact.** Reports cite the real section numbers; if the owner's "Parts I–XIX" doc is supplied, this mapping is re-keyed (mechanical, no new facts). No code impact.

**(d) The reversible default.** Keep the cross-walk table; when the missing structure is supplied, add a second column with the owner's numbering next to each row. One document edit, reversible.

---

## D-006 — "The four-layer architecture in Spec Part II" is undefined

**Status:** Open — definition adopted as default · **Raised:** 2026-12-29.

**(a) The ambiguity.** The Task-2 prompt refers to "the target four-layer architecture in Spec Part II". No such document exists (`GAP_ANALYSIS.md` §0). The PRD's §7.2 describes a _six_-level drawing (clients → API → domain → data → events → AI) inside one monolith.

**(b) The assumption.** Adopted in `SYSTEM_ARCHITECTURE.md` §1.1: **L1 Clients · L2 API edge & access control · L3 Domain modules & platform services · L4 Data & platform storage**, with the AI gateway/tool registry and the worker placed inside L3 (shared services), and external providers behind adapters on L4's boundary. This is a faithful compression of PRD §7.1–§7.4 and a common SaaS layering; it does not contradict anything located.

**(c) The technical impact.** Everything in the architecture doc is keyed to these four names. If the owner's Part II differs (e.g. "Presentation / Application / Domain / Infrastructure" or "Frontend / Backend / Database / AI"), the names change; the boundaries and rules (server-authoritative, RLS at L4, no business logic in L1) stay the same.

**(d) The reversible default.** Names are labels; re-labelling costs one pass over `SYSTEM_ARCHITECTURE.md`. No code impact.

---

## D-007 — Team-lead decisions D1–D13 not supplied

**Status:** Open — **all 13 marked PENDING APPROVAL** · **Raised:** 2026-12-29.

**(a) The ambiguity.** The instruction says to include D1–D13 from the team lead, marked pending approval unless answered. Their text appears nowhere in this session's material (`AGENT_BRIEF.md`, this repo, the sibling branch, Drive, GitHub).

**(b) The assumption.** None of the 13 has been answered; none is transcribed yet. The register marks all 13 as pending approval without inventing content (§C).

**(c) The technical impact.** Any of the 13 could touch money, tenancy, retention or plan limits. Until their text exists, the §A/§B decisions stand as the only working record.

**(d) The reversible default.** Paste the 13 lines; transcribe into §C with the standard four-part format. Costs one edit.

---

## D-008 — Money representation: `numeric(14,4)` (existing) vs integer minor units (brief)

**Status:** Open — ⛔ OWNER APPROVAL REQUIRED (migrates every money column) · **Raised:** 2026-12-29.

**(a) The ambiguity.** Brief non-negotiable 5: "money = integer minor units (BIGINT) + ISO currency code, never float". The existing schema stores money as `numeric(14,4)` in **16 tables / 34 money columns** (`products.base_price`, `product_variants.price`, `modifiers.price_delta`, `menu_items.price_override`, `branch_product_overrides.price`, `product_price_history.old_price/new_price`, `orders` totals + `tax_rate`, `order_items` unit_price/line totals/tax, `order_item_modifiers.price_delta`, `bills` + `bill_items`, `payments` amount/tip/refunded, `payment_transactions.amount`, `order_refunds.amount`, `pos_shifts` float/expected/counted cash, `receipts.total`); the API converts to scaled BigInt in `platform/money.ts`. Both are exact decimals (no float anywhere) — they differ in representation, not correctness.

**(b) The assumption.** New tables (inventory costs, purchase orders, AI usage, entitlements) use **BIGINT minor units + `currency char(3)`** from day one. Existing columns are migrated in two forward-only migrations (add `*_minor` + backfill ×10⁴ → verify → drop old), **only after owner approval**, because it touches live data.

**(c) The technical impact.** 16 tables (34 columns) + every service that reads them + the API DTOs (already strings, so wire format may not change) + tests. `money.ts` is the single conversion point, which makes it feasible; without that helper it would be a rewrite.

**(d) The reversible default.** Keep `numeric(14,4)` for the existing tables in the short term (exact, working, tested) and write all new money as BIGINT minor units; the mixed state is legal and is documented in `DATABASE_SCHEMA.md` §5.5. Reversible per table: a migration back to numeric is the inverse of the forward migration.

---

## D-009 — Auth source of truth: API-managed JWT (existing) vs Supabase Auth (brief)

**Status:** Open — ⛔ OWNER APPROVAL REQUIRED · **Raised:** 2026-12-29.

**(a) The ambiguity.** The brief names Supabase Auth (GoTrue) as part of the stack. The existing implementation has its own auth: `users`/`sessions`/`password_reset_tokens`/`invitations` tables, scrypt passwords, jose HS256 access tokens, opaque rotating refresh tokens. The connected Supabase project's auth config is default/unused (site_url localhost, signup on, min password 6, no SMTP) and 0 users.

**(b) The assumption.** The API's own auth remains the **source of truth for staff identity** unless the owner chooses the Supabase-native option (D-004 option A). Reason: it is implemented, tested, has RLS-integrated membership lookups, and password/session rules the brief requires (revocation, rotation) already pass tests. Supabase Auth is not adopted halfway: either it replaces the auth module completely or it is not used.

**(c) The technical impact.** Adopting Supabase Auth = re-implementing sessions, invitations, reset, RBAC joins, RLS `auth.uid()` everywhere, migrating password hashes (GoTrue does not import scrypt). It's a milestone-sized change, not a config flip.

**(d) The reversible default.** Keep API auth; if Supabase Auth is later chosen, the boundary is the auth module (everything downstream reads `request.user`/`membership`) so the swap is contained there.

---

## D-010 — Payment provider has not been chosen; only a simulated adapter exists

**Status:** Open — ⛔ OWNER APPROVAL REQUIRED (commercial) · **Raised:** 2026-12-29.

**(a) The ambiguity.** PRD A7/B5 require digital payments. No provider is named anywhere. The code has a `PaymentProvider` interface and a `SimulatedProvider` (deterministic approve/decline, `isSimulated: true`), and refuses to start with an unimplemented provider name. Which gateway (Stripe, Paymob, JazzCash/EasyPaisa, local acquirers — the owner is in Pakistan) is a commercial choice.

**(b) The assumption.** No real gateway is integrated until the owner answers. The simulated provider stays clearly labelled. Requirements the chosen provider must meet: card/wallet support, webhooks with signature verification, refunds, idempotency, sandbox for staging, ability to operate in the owner's market and currency.

**(c) The technical impact.** The adapter is one file (`provider.ts`) plus a webhook route and fixtures; the bill/payment/refund/shift model does not change. Provider choice affects fees, settlement, refund latency, and which payment methods (wallet, QR-pay, cash) are offered.

**(d) The reversible default.** Keep `SimulatedProvider` (labelled); no card payment is ever reported as real. Implementing a second provider later is additive.

---

## D-011 — Realtime transport: SSE (existing) vs WebSocket (PRD §7.3, §14)

**Status:** Open — default in force · **Raised:** 2026-12-29.

**(a) The ambiguity.** PRD §7.3 says "WebSockets or an appropriate realtime transport"; the existing code uses SSE (EventSource) on 2 endpoints for kitchen/operations/guest tracking. SSE is simpler, works through proxies, is one-directional (which is all the use cases need today).

**(b) The assumption.** Keep **SSE**; move fan-out from in-process memory to the outbox consumer (M2.5) before a second API instance is allowed. Add WebSocket only if a bidirectional feature (e.g. live chat, collaborative order editing) arrives.

**(c) The technical impact.** Today: single API instance only, or streams are fragmented. Fixing that is the worker's job (a Redis pub/sub or Postgres LISTEN/NOTIFY channel behind the outbox). No client change if SSE is kept.

**(d) The reversible default.** SSE is a subset of what a WS transport can do; switching is a client-side transport change behind a hook, no API route changes.

---

## D-012 — Images/receipts on local disk (existing) vs object storage (brief)

**Status:** Open — default in force · **Raised:** 2026-12-29.

**(a) The ambiguity.** The `assets` module writes uploaded product images to the API process's local filesystem under content-addressed names (SHA-256, 5 MB cap, magic-number check). Brief/PRD expect object storage (menu images, receipts).

**(b) The assumption.** Local disk is a development default. Production needs object storage (Supabase Storage if D-004=A, or S3-compatible). The **contract** does not change: `assets` rows keep `storage_path`/`checksum`; only the write/read backend changes.

**(c) The technical impact.** Without a shared store, 2 API instances see different files; a redeploy loses them. With storage: a config-driven driver (`local` | `s3`/`supabase-storage`), signed URLs for private receipts.

**(d) The reversible default.** Keep the local driver for development; implement the storage driver behind the same interface when the environment exists.

---

## D-013 — Subscription plans, limits, entitlements (PRD §13)

**Status:** Open — ⛔ OWNER APPROVAL REQUIRED (commercial) · **Raised:** 2026-12-29.

**(a) The ambiguity.** PRD §13 defines a SaaS model with subscription tiers, but names no prices, limits (branches per plan, users, AI calls) or billing rails. Target schema has `subscription_plans`, `subscriptions`, `subscription_invoices`; none is built.

**(b) The assumption.** No plan limits are enforced and no billing code is written until the owner sets plans and prices. The entitlement resolver's interface is designed in `SECURITY_PLAN.md` §3.3 so limits can be added later as data, not code.

**(c) The technical impact.** Pricing, entitlements, AI usage metering (PRD G) and platform super-admin all depend on it. Getting limits wrong later is a churn/complaint risk.

**(d) The reversible default.** Treat every organisation as "unlimited / trial" while unset; add the three tables empty so nothing is blocked.

---

## D-014 — Adopt the 7 built-but-untargetted tables; skip `carts`

**Status:** Open — default in force · **Raised:** 2026-12-29.

**(a) The ambiguity.** The target schema (v1.5, 114 tables) doesn't list `assets`, `tax_rates`, `product_price_history`, `menu_versions`, `order_edits`, `branch_operating_hours`, `seating_areas` — all of which exist and are in use. Conversely the target lists `carts`/`cart_items` which the implementation deliberately doesn't have (the cart is client-side and the server prices it).

**(b) The assumption.** Adopt the 7 into the target list (they are good); do not build `carts` unless abandoned-cart marketing (H3) needs it. See `DATABASE_SCHEMA.md` §2.2–§2.3.

**(c) The technical impact.** Target count changes (±). No code change.

**(d) The reversible default.** The list is documentation; adopting/dropping a row is one edit. Building `carts` later is additive.

---

## D-015 — Durable idempotency state in an `idempotency_keys` table

**Status:** Open — default in force · **Raised:** 2026-12-29.

**(a) The ambiguity.** Order placement and payment webhooks are idempotent today (request key / provider event id). The state that makes that true lives in request handling and the affected tables (`orders.idempotency_key`, `payment_webhook_events`). Multi-instance deployments need shared state.

**(b) The assumption.** Add `idempotency_keys` (scope, key, request hash, response status/body, expires_at) in M2.5; unique per `(organization_id/scope, key)`.

**(c) The technical impact.** One table + a middleware; cleans the order path; makes all POST money endpoints safe to retry.

**(d) The reversible default.** Existing per-endpoint keys keep working; the table is additive.

---

## D-016 — Ingredient quantity representation

**Status:** Open — decide in M4 · **Raised:** 2026-12-29.

**(a) The ambiguity.** The target has `units_of_measure`, `measurement_conversions`, `ingredients` with no precision rule. Quantities today (menu side) are `numeric(14,6)`.

**(b) The assumption.** Inventory quantities `numeric(18,6)` in the ingredient's base unit, `unit_cost numeric(18,6)` or BIGINT minor units per D-008; conversions table gives factor + rounding rule.

**(c) The technical impact.** Recipe explosion arithmetic and stock counts must agree to the gram; float is forbidden.

**(d) The reversible default.** `numeric` is exact; if milli-units are preferred later, conversion is a migration.

---

## D-017 — A QR token is a shared credential

**Status:** Open — accepted product property · **Raised:** 2026-12-29.

**(a) The ambiguity.** A table QR is a printed card; anyone who photographs it can order at that table (and a screenshot can be used from elsewhere). The PRD doesn't define a stronger guest identity.

**(b) The assumption.** Accepted: the token identifies a **place**, not a person; it is 144-bit random, hashed at rest, revocable, and bound to one table via the session model. Staff confirm orders. No PII is exposed by the guest token.

**(c) The technical impact.** No account needed for guests; fraud controls are procedural, not technical.

**(d) The reversible default.** A future per-session confirm step (staff PIN/approve-before-kitchen) is a setting, not a redesign.

---

## D-018 — Time-based menus have no model

**Status:** Open — wait for owner confirmation of scope · **Raised:** 2026-12-29.

**(a) The ambiguity.** PRD A2 mentions time-based menus; nothing in the schema models a day-part or availability window.

**(b) The assumption.** Not built; the proposed model is a `menu_item_availability` table (menu item × day-of-week × from/to time × branch), evaluated server-side when the guest menu is published/served.

**(c) The technical impact.** Adds a join to the published-menu function; affects guest menu and POS ordering rules.

**(d) The reversible default.** Without it, menus are all-day; add the table in M4.

---

## D-019 — Price lists / tiered pricing

**Status:** Open — default in force · **Raised:** 2026-12-29.

**(a) The ambiguity.** The target lists `price_lists` and `product_prices`; the implementation has a single base price per variant, branch overrides, and a price history. PRD C3 wants "pricing management" but doesn't require tiers.

**(b) The assumption.** Do not build price lists unless a real requirement (e.g. happy-hour, delivery menu, channel pricing) appears; model price changes via `branch_product_overrides` + `product_price_history` until then.

**(c) The technical impact.** `product_prices` would add a resolution order (price list → branch override → base) to every price read in the menu function and the order pricing path.

**(d) The reversible default.** Current single-price model is a strict subset; adding price lists later is additive.

---

## D-020 — BUG-06: `is_simulated` promised in six documents but absent from the schema

**Status:** **Resolved 2026-12-29** (fix round) — reversible (one forward migration, one column)
**Raised:** 2026-12-29, by the Task-2 audit (BUG-06).

**(a) The ambiguity.** ADR-0010, `docs/engineering/PAYMENTS.md`, `DEVELOPMENT_ENVIRONMENT.md`,
`DATABASE_SCHEMA.md`, the README and the master plan all state that every payment produced by the
simulated adapter is **stamped `is_simulated` in the database**. No such column existed
(migrations 0000–0008); the API returned `isSimulated` computed at read time from
`provider === 'simulated'`. Either the column had to be added or six documents corrected.

**(b) The assumption.** Add the column. The claim appears in an ADR and is the stated evidence
guarantee ("a demo can never be mistaken for a transaction"); a flag **derived** from a mutable
`provider` column is not evidence — editing the provider name would silently re-label history. Code
now wins over docs: `payments.is_simulated boolean not null default false`, set by the simulator on
insert, returned by `paymentView`/receipt snapshots from the stored value.

**(c) The technical impact.** Forward-only migration
`packages/database/migrations/0009_payment_is_simulated.sql` (add column + `UPDATE … SET
is_simulated = true WHERE provider = 'simulated'`); schema column in
`packages/database/src/schema/payments.ts`; insert sites in `payments.service.ts` (cash → `false`,
card → `adapter.mode === 'simulated'`). No API wire change (`isSimulated` already existed). If the
owner later adopts D-008 (BIGINT money), migration numbering continues from 0009.

**(d) The reversible default.** The column defaults to `false` and backfills only `'simulated'`
rows; the opposite resolution (drop the column, correct the six documents) is one migration down —
but is **not** recommended because it abandons the ADR-0010 evidence guarantee.

---

## Changelog

| Date       | Item          | Change                                                                                                                                                                                                                                                                              |
| ---------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-29 | D-001 … D-004 | Created when the brief was pinned: inspection of repo, sibling branch, Drive, Supabase, Vercel.                                                                                                                                                                                     |
| 2026-12-29 | D-020         | BUG-06 resolved: `payments.is_simulated` added by migration 0009 (column + backfill) rather than correcting six documents                                                                                                                                                           |
| 2026-12-29 | D-005 … D-019 | Created by the Task-2 audit: spec numbering, four-layer definition, team-lead D1–D13 placeholder, and the open questions surfaced while writing PROJECT_AUDIT / SYSTEM_ARCHITECTURE / GAP_ANALYSIS / DATABASE_SCHEMA / SECURITY_PLAN / FEATURE_STATUS_MATRIX / DEVELOPMENT_ROADMAP. |
