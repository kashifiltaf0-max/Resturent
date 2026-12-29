# DEVELOPMENT_ROADMAP.md

> **Location note (2026-12-29):** this is one of the Task-2 audit documents. They were moved from `docs/` to `docs/audit/` when the sibling implementation branch was merged and its own specs took the plain names (`docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` are the v1.0/v1.5 specifications; the audit's files are these). Sibling links inside this set (`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`) refer to the files in this folder.

**Date:** 2026-12-29 · **Starting point:** 54 tables, 128 API paths, 58 pages, 127 tests, M0–M3
complete on `arena/8c28ad4c-resturent` (verified) · **Nothing deployed.**
**Sequence** is from the Master Plan on the implementation branch (`docs/DEVELOPMENT_MASTER_PLAN.md`
M0–M7) with the fixes and gates this audit adds. Each milestone is a **vertical slice**: UI → server
logic → DB → tests, nothing static.

> **Two things to settle before the first line of code (both are decisions, not work):**
> **D-003 / D-004** — where the code lives (bring the existing branch into the working line or
> rebuild from scratch) and which Supabase project hosts the data. **D-008** — the money
> representation conflict. None of these blocks the first two small milestones (M0 fixes), but
> M0.5 and anything that writes money should not start until D-008 is answered.

---

## 0. Where we are, and what "M0 fix" means in this branch

~~The implementation lives on another branch (`arena/8c28ad4c-resturent`, unmerged — no PR).~~
**Update 2026-12-29 (fix round):** the sibling implementation was **merged into this branch**
(`7c257d2`, D-003 option 1, on the owner's instruction), and BUG-01…BUG-07 were fixed in code — see
the "Fixed" column in `PROJECT_AUDIT.md` §6. Code + docs + CI now live together on
`arena/9cbf0bfe-resturent`; the test suite grew 127 → 165. The roadmap below is written
**exclusively in terms of milestones on top of the existing implementation** — it is not re-planned
from zero, because ~45,500 lines that pass the suite are the largest asset the project has.

**Phase 0 (half a day — before anything else):**

| #   | Task                                                                                                                                                                                                | Output                                                                                           | Why                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| 0.1 | Bring the implementation into the active line (merge `arena/8c28ad4c-resturent` into this branch, or open a PR and merge it) — **decision D-003 by the owner** — ✅ **done 2026-12-29** (`7c257d2`) | a branch where code + docs + CI live together                                                    | right now the code is on a branch nobody is working on                |
| 0.2 | Fix **BUG-01** (`packages/database/src/client.ts` postgres `ping()` uses `pgliteDb`) — ✅ **done 2026-12-29**                                                                                       | 5-line fix + `packages/database/test/postgres-ping.test.ts` (wire-protocol stub)                 | `/health/ready` is always 503 on real Postgres — a blocked deployment |
| 0.3 | Fix **BUG-02** (`PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET` read via `process.env`) — ✅ **done 2026-12-29** (also BUG-03…07)                                                                      | both are in `EnvSchema`, `config.payments` threaded through the module; `stripe` refuses to boot | config fail-fast rule                                                 |
| 0.4 | Decide **D-004** (Supabase project) and **D-008** (money)                                                                                                                                           | recorded answers in `DECISIONS.md`                                                               | blocks everything that writes money or needs a hosted DB              |

No new features in Phase 0.

**Status 2026-12-29:** 0.1, 0.2 and 0.3 are **done**; BUG-03 (web-app unit tests, 0 → 23), BUG-04
(dangling CSS exports removed, exports tested), BUG-05 (`workspace:*`), BUG-06 (`is_simulated`
column, migration 0009 + backfill) and BUG-07 (exact pins) were fixed in the same round. **0.4 is
still open** — D-004 (hosted Supabase project) and D-008 (money representation) need the owner, and
D-010 (payment provider) still gates M3.5.

---

## 1. Milestones (after M3)

| Milestone | Theme                                            | Depends on         | Exit criteria (must all be true)                                                                                                                                                                                                                                                                                                                                             |
| --------- | ------------------------------------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M0.5**  | Contracts & data foundations                     | D-008, D-003       | money columns migrated to BIGINT minor units (forward-only, two migrations, backfill verified against a snapshot); table renames (`dining_tables`→`tables`, `menu_items`→`menu_products`, `order_refunds`→`refunds`, `branch_product_overrides`→`branch_product_settings`); `idempotency_keys` + `processed_events`; CI green; no API contract break (OpenAPI diff reviewed) |
| **M2.5**  | Platform hardening & worker                      | M0.5               | outbox consumer process (idempotent, `processed_events` dedupe) driving realtime fan-out and notifications; object storage for `assets` (D-012); per-route rate limits; `loading/error/not-found` files on every route; Playwright installed with smoke E2E for guest ordering and staff sign-in; per-route Zod validation coverage review                                   |
| **M3.5**  | Payments for real + guest payment                | **D-010**, M2.5    | one real gateway adapter behind `PaymentProvider` (chosen by D-010) with signature-verified, idempotent webhooks; guest payment page `/t/[token]/payment`; cash drawer events; ETA on order tracking; receipt PDF; `guest_feedback_tokens` for post-visit review; provider fixtures in tests                                                                                 |
| **M4**    | Inventory, recipes, procurement, CRM, promotions | M0.5, D-014, D-016 | 22 inventory/recipe/procurement tables, 15 CRM/promotions tables; recipe-versioned auto-deduction on order confirm; no negative stock; stock count/adjust/transfer/waste; supplier + PO + goods receipt; customers + consents + loyalty ledger; promotions + coupons + price lists; menu availability windows; every table with RLS + 2-org test; permission set extended    |
| **M5**    | Business intelligence + workforce                | M4                 | `daily_summaries`, `reporting_snapshots`, `expense_records`, `financial_adjustments`; owner dashboard + branch comparison; sales, profitability, product performance, operational analytics; custom reports; employees, assignments, schedules; operational task checklists; offline queue (PRD §10) after reports                                                           |
| **M6**    | AI intelligence + platform billing               | M5, **D-013**      | AI gateway + tool registry + approvals; assistant with grounded answers (figures + limits shown); forecasts (needs 4+ weeks of data); recommendations; AI reliability (no fabrication, tool-only reads, audit); subscription plans/entitlements/super-admin                                                                                                                  |
| **M7**    | Production readiness                             | M6                 | load test at target concurrency; external security review; backup/restore + PITR drill; monitoring/alerts; staging with synthetic data; pilot restaurant onboarding; runbooks (secret rotation, incident, restore)                                                                                                                                                           |

**Rough effort shape** (not commitments — the owner sets pace): Phase 0 < 1 day · M0.5 2–3 d · M2.5
3–5 d · M3.5 4–6 d (gateway integration dominates) · M4 10–15 d (39 tables, 4 domains) · M5 8–10 d ·
M6 8–12 d (AI + billing) · M7 5–10 d. **The critical path runs through D-004 → hosted Postgres →
migrations applied.**

---

## 2. Sequence rules (unchanged from the Master Plan on the implementation branch)

1. **Migrations are forward-only.** Every new table ships with RLS enabled+forced, a policy, grants to
   `app_api` only, and a two-org test. No migration drops a table without an approved deletion
   decision (brief non-negotiable 14).
2. **Money never changes representation without a snapshot.** D-008's migration compares totals before
   and after on a seeded dataset; if a cent differs, stop.
3. **No module starts without its permission keys seeded and its permission constants in the
   contracts package.**
4. **Every new mutation writes `audit_logs` + `outbox_events` in the same transaction.**
5. **Every feature ships with its loading/empty/error/success states and one E2E path if it is on the
   guest or staff critical path** (from M2.5 when Playwright exists).
6. **Externally-triggered writes are idempotent** (webhooks, order placement, refunds, outbound jobs).
7. **Wire format never carries amounts the server did not compute.** Guest/API clients send ids and
   quantities, never prices.
8. **No new infrastructure without a documented reason** (brief non-negotiable 12): Redis only when
   > 1 API instance; object storage when D-012 is answered; the worker from M2.5.
9. **A milestone is not "done" until its exit criteria are demonstrated by a command whose output is
   quoted in the report** (brief non-negotiable 15).

---

## 3. Dependencies in graph form

```mermaid
flowchart LR
    P0["Phase 0<br/>merge · BUG-01 · BUG-02 · D-004 · D-008"] --> M05["M0.5<br/>money + renames + idempotency tables"]
    M05 --> M25["M2.5<br/>worker · object storage · rate limits · E2E"]
    M05 --> M4["M4<br/>inventory · recipes · procurement · CRM · promotions"]
    M25 --> M35["M3.5<br/>real payments · guest payment"]
    D010["D-010 payment provider"] --> M35
    M4 --> M5["M5<br/>analytics · workforce · offline"]
    M35 --> M5
    M5 --> M6["M6<br/>AI · platform billing"]
    D013["D-013 plan limits"] --> M6
    M6 --> M7["M7<br/>production readiness"]
```

**Parallelisable:** M4 (inventory/recipes/procurement) is independent of M3.5 (payments) and can run
alongside the worker work once M0.5 is done — they touch disjoint tables. M5 needs M4 (cost data) and
M3.5 (revenue by tender); M6 needs M5 (grounded analytics).

---

## 4. Risks that move the roadmap

| Risk                                                        | Effect                                      | Mitigation                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Owner never answers D-003/D-004 (branch + Supabase project) | no hosted database; nothing can be deployed | Phase 0 asks for both in writing; work on PGlite continues regardless                            |
| D-010 (payment provider) delayed                            | M3.5 and everything revenue-dependent slips | keep the simulated provider labelled; land the adapter interface so the gateway swap is one file |
| Money migration (D-008) breaks a total                      | data incident                               | snapshot + diff before switching; two-step migration; feature-flag the new columns               |
| M4 scope (~39 tables, 4 domains) underestimated             | schedule slips                              | split M4 into M4a inventory+recipes, M4b procurement, M4c CRM+promotions, each shippable         |
| Realtime breaks at 2 API instances                          | production correctness bug                  | worker fan-out moves before any second instance is allowed (M2.5)                                |
| Supabase project is a scratch project, not ServeMind's      | wrong data home / config drift              | D-004 requires the owner to confirm; auth config fix runbook before any user signs up            |
| No browser → no E2E                                         | regressions in 58 pages ship unnoticed      | Playwright in M2.5 (needs a browser in CI, which exists there — this sandbox's lack is not CI's) |
| AI (M6) promises outrun the data                            | fabricated answers                          | tool-only reads, "figures and limitations" contract, approval workflow (G6)                      |

---

## 5. Definition of Done for each feature (from the brief, restated)

- unit tests (money, tax, discount, totals, recipes, profitability, permissions, entitlements)
- DB tests (RLS across ≥2 orgs, constraints, status transitions)
- integration tests (API/edge functions, realtime, storage, payment adapter fixtures)
- E2E path for guest/staff critical path (once Playwright exists)
- the screen has loading / empty / error / success states; responsive; WCAG AA basics
- no mock data in production paths; no hardcoded prices/tenant ids
- audit + outbox rows for mutations
- OpenAPI updated (drift test passes)
- docs: ADR if a decision was made; `DECISIONS.md` row if an ambiguity was resolved

---

_End of DEVELOPMENT_ROADMAP.md. Related: `GAP_ANALYSIS.md` · `FEATURE_STATUS_MATRIX.md` ·
`DATABASE_SCHEMA.md` §7 · `SECURITY_PLAN.md` §8 · `DECISIONS.md`._
