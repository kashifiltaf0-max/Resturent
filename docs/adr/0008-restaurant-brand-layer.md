# 0008 — A restaurant (brand) layer between organization and branch

**Date:** 2026-12-01 · **Status:** Accepted · **Amends:** `DATABASE_SCHEMA.md` §C.1, §C.4

## Context

`PRD.md` describes customers arriving at "a restaurant", while `DATABASE_SCHEMA.md` v1.0 modelled
`organizations → branches` directly: the tenant owned branches, and nothing sat between them.

Prompt 1 asks for two separate screens — _create restaurant_ and _create branch_ — and the acceptance
criterion is "create an organization, create a restaurant, add branches". A branch therefore has to
belong to a restaurant, not straight to the company.

The modelling question is real, not cosmetic. One owner commonly runs two brands under one company
(a grill house and a bakery), each with several sites. If branches hang directly off the organization:

- the menu, price list and category namespace is shared by brands that must not share one;
- per-brand reporting ("how is the bakery doing?") needs a join that does not exist;
- per-brand settings (receipt branding, tax profile) have nowhere to live;
- adding the layer later means a migration that must guess, for every existing branch, which brand it
  belonged to.

## Decision

Insert `restaurants` between `organizations` and `branches`:

```
organization (tenant, billing, isolation boundary)
  └─ restaurant (brand: menu, pricing, branding)
       └─ branch (physical site: address, hours, staff, orders)
```

- `restaurants` is tenant-owned: it carries `organization_id`, is covered by the same RLS policy, and
  `slug` is unique per organization.
- `branches.restaurant_id` is `not null` with `on delete restrict`: a brand cannot be deleted while it
  still has sites, and a branch cannot exist without a brand.
- Permissions stay **organization-scoped** (`restaurant.create`, `branch.create`), not per-brand. Role
  assignment granularity remains organization + optional branch; per-restaurant scoping is deferred
  until a customer actually needs an operator limited to one brand.
- The API nests the resources the way the data nests them:
  `POST /organizations/:id/restaurants`, `GET /organizations/:id/restaurants`,
  `POST /restaurants/:id/branches`, `GET /restaurants/:id/branches`.

## Consequences

- A new tenant creates a restaurant before a branch; the UI enforces the order and the API returns
  `422` when `restaurant_id` is missing.
- Branch codes are unique **per organization**, not per restaurant, so a receipt short-code is
  unambiguous across the company.
- Every later module (catalogue, menus, pricing) attaches to `restaurant_id`, and inventory/orders
  attach to `branch_id`. That split was always in `DATABASE_SCHEMA.md`; the parent row now exists.
- Migrations stay additive: `0001_platform_foundation` creates all three tables, so no backfill.

## Alternatives

- **Keep `organizations → branches`, treat "restaurant" as a UI label for the organization** — cheapest
  now, but it makes a two-brand owner impossible to model and conflicts with the screen list.
- **Make `restaurants` the tenant** (organization becomes an owner-account grouping) — moves the
  isolation boundary, invalidates every RLS policy and complicates billing. Rejected.
- **Optional `restaurant_id`** on branches — leaves ambiguous rows that every later query must special-case.
