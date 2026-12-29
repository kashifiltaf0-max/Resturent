# docs/

| File | Status | Notes |
| --- | --- | --- |
| [`../AGENT_BRIEF.md`](../AGENT_BRIEF.md) | Pinned 2026-12-29 | Standing brief for all agents; verbatim + project binding |
| [`PRODUCT_THESIS.md`](PRODUCT_THESIS.md) | ⚠️ **Placeholder** | Named source document not supplied — no §N citation valid (D-001) |
| [`TECHNICAL_SPECIFICATION.md`](TECHNICAL_SPECIFICATION.md) | ⚠️ **Placeholder** | Named source document not supplied — no §N citation valid (D-001) |
| [`DECISIONS.md`](DECISIONS.md) | Live — D-001 … D-019 + team-lead D1–D13 (pending) | Ambiguity register (Rule 14) |

## Task-2 audit set (2026-12-29 — read-only inspection, no application code)

| File | What it answers |
| --- | --- |
| [`PROJECT_AUDIT.md`](PROJECT_AUDIT.md) | What exists on every inspected surface (repo, branches, Drive, Supabase, Vercel), what works with evidence, every mock/hardcoded location, unfinished flows, **bugs found (BUG-01 … BUG-07)**, dependency list with versions |
| [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) | Current architecture (Mermaid) vs the target **four-layer** architecture; comparison grid; deployment topology |
| [`GAP_ANALYSIS.md`](GAP_ANALYSIS.md) | Every section of the located spec mapped to Exists / Partial / Missing / Conflicts with evidence (and a cross-walk for the un-locatable "Parts I–XIX / Modules 1–10 / §6.1–6.6") |
| [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) | The 54 built tables, the 114-table target, proposed final list, additions beyond the spec with reasons, redundancy flags, ERD, migration sequence |
| [`SECURITY_PLAN.md`](SECURITY_PLAN.md) | RLS model, authorization helper design, Edge Function / server auth pattern, QR token model, secret handling per environment, **Supabase migration answer** |
| [`FEATURE_STATUS_MATRIX.md`](FEATURE_STATUS_MATRIX.md) | One row per feature: status, what exists, blocking dependency |
| [`DEVELOPMENT_ROADMAP.md`](DEVELOPMENT_ROADMAP.md) | Phase 0 → M0.5 → M2.5 → M3.5 → M4 → M5 → M6 → M7, sequence rules, dependency graph, risks |
| [`DECISIONS.md`](DECISIONS.md) | Ambiguities with assumption / impact / reversible default; D-005 … D-019 added by the audit; team-lead D1–D13 pending text |

Every Task-2 document states its evidence explicitly and marks anything it could not verify as
**NOT VERIFIED**. The baseline for all of them is the sibling branch
`arena/8c28ad4c-resturent` @ `f065121` (the only implementation that exists) — inspected from a
read-only mirror; nothing on that branch was modified.

The specifications authored and imported on the sibling branch `arena/8c28ad4c-resturent`
(`PRD.md`, `SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `DEVELOPMENT_MASTER_PLAN.md`, engineering
docs, ADRs) are **not** on this branch yet. Bringing them over is decision D-003.
