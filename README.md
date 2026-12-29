# Resturent

A new experience for restaurants — **ServeMind**, a multi-tenant restaurant intelligence SaaS.

> **Read first:** [`AGENT_BRIEF.md`](AGENT_BRIEF.md) — the pinned brief and non-negotiable engineering
> rules for every agent working in this repository.

## Where things stand (2026-12-29)

| Path | Contents |
| --- | --- |
| [`AGENT_BRIEF.md`](AGENT_BRIEF.md) | Pinned principal-engineer brief: verbatim instructions, project binding, rules mapping |
| [`docs/PRODUCT_THESIS.md`](docs/PRODUCT_THESIS.md) | ⚠️ **Placeholder** — the named source document has not been supplied (see `docs/DECISIONS.md` D-001) |
| [`docs/TECHNICAL_SPECIFICATION.md`](docs/TECHNICAL_SPECIFICATION.md) | ⚠️ **Placeholder** — the named source document has not been supplied (see D-001); stack conflict summarised in §3 |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Ambiguity register: D-001 … D-019, plus team-lead D1–D13 (pending text / approval) |

### Task-2 audit set (read-only inspection — no application code changed)

| Document | One line |
| --- | --- |
| [`docs/PROJECT_AUDIT.md`](docs/PROJECT_AUDIT.md) | What exists, what works (with evidence), mock/hardcoded data map, unfinished flows, bugs BUG-01…BUG-07, dependency versions |
| [`docs/SYSTEM_ARCHITECTURE.md`](docs/SYSTEM_ARCHITECTURE.md) | Current vs target four-layer architecture (Mermaid), deployment topology |
| [`docs/GAP_ANALYSIS.md`](docs/GAP_ANALYSIS.md) | Spec section → Exists / Partial / Missing / Conflicts, with evidence |
| [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) | 54 built tables vs 114-table target → final list, additions, redundancy, ERD |
| [`docs/SECURITY_PLAN.md`](docs/SECURITY_PLAN.md) | RLS model, auth helpers, Edge Function auth pattern, QR token model, secrets per environment; Supabase migration path |
| [`docs/FEATURE_STATUS_MATRIX.md`](docs/FEATURE_STATUS_MATRIX.md) | One row per feature: status + blocking dependency |
| [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md) | Phase 0 → M7 sequence, gates, risks |

**Existing code lives on the unmerged sibling branch `arena/8c28ad4c-resturent`** (14 commits: engineering
foundation, tenancy/identity/RBAC, menu & catalogue, customer ordering, kitchen operations, payments/POS;
verified this session: 127/127 tests, lint/typecheck/format green). See
`docs/DECISIONS.md` D-003 (merge it?) and D-004 (which stack / which Supabase project).

**Supabase:** the only project is **INACTIVE** and has no schema, no Edge Functions, no secrets.
Migrations cannot be applied from this environment — see `docs/SECURITY_PLAN.md` §7.
