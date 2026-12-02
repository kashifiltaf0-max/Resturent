# API conventions

The API is the contract between every surface (guest, management, kitchen, POS) and the business
rules. These rules exist so that adding the twentieth endpoint is as predictable as the first.

## Base paths and versioning

| Concern               | Rule                                                                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| Business endpoints    | `/api/v1/...` — the version is in the path, never in a header                                        |
| Operational endpoints | `/health`, `/health/ready` — deliberately unversioned; monitors must not change with releases        |
| Documentation         | `/docs` (UI), `/docs/json` (document)                                                                |
| Version bump          | Breaking change → new path version. Additive changes (new optional field, new endpoint) stay in `v1` |
| Deprecation           | Announce in the OpenAPI description, keep the old field for at least one milestone, then remove      |

## Resources and verbs

- Nouns, plural, lowercase: `/orders`, `/menu-items`, `/branches`.
- Nested only for genuine ownership: `/orders/{orderId}/items`. If a child has an independent
  identity and lifecycle, give it a top-level path.
- `GET` (list/read), `POST` (create), `PATCH` (partial update), `PUT` (full replace), `DELETE`
  (idempotent delete).
- Actions that are not CRUD use a sub-path verb: `POST /orders/{id}/confirm`,
  `POST /payments/{id}/refund`. Never encode an action in the resource name.
- IDs are UUIDs in URLs. Sequential integers are never exposed (enumeration risk across tenants).

## Request rules

- Bodies are JSON; `Content-Type: application/json`.
- All input is validated by a TypeBox schema on the route (body, params, query).
- Unknown body fields are rejected rather than ignored — a typo must fail loudly.
- Money arrives as a string (`"12.50"`) or as an integer in minor units; never as a float.
- Timestamps are ISO-8601 UTC (`2026-12-01T09:30:00.000Z`). Never local time without an offset.
- Pagination: `?limit=` (1–100, default 20) and `?cursor=` (opaque). No offsets on high-volume
  tables — they get slower and produce duplicates while data changes.
- Filtering uses explicit named parameters (`?status=preparing&branchId=…`), never a query DSL.
- **Idempotency:** any request that creates money movement or an order accepts
  `Idempotency-Key`. A replay returns the original result instead of duplicating it.

## Response rules

Single resources return the object:

```json
{ "id": "…", "status": "confirmed", "createdAt": "2026-12-01T09:30:00.000Z" }
```

Lists return data plus page metadata:

```json
{ "data": [ … ], "page": { "limit": 20, "hasMore": true, "nextCursor": "…" } }
```

Created resources return `201` with a `Location` header. Deletes return `204`. Everything else
returns `200`.

## Error contract

Every non-2xx response uses one shape (`ErrorEnvelope` in `@restaurant-os/contracts`):

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "The request payload is invalid.",
    "requestId": "0f4b1f1e-…",
    "timestamp": "2026-12-01T09:30:00.000Z",
    "details": [{ "path": "items[0].quantity", "message": "Must be greater than zero." }]
  }
}
```

| Code                     | HTTP | Meaning                                                                          |
| ------------------------ | ---- | -------------------------------------------------------------------------------- |
| `VALIDATION_FAILED`      | 422  | Schema or business-rule validation failed; `details` names the fields            |
| `NOT_FOUND`              | 404  | Resource does not exist **or is not visible to this tenant** (never distinguish) |
| `UNAUTHENTICATED`        | 401  | No valid session                                                                 |
| `FORBIDDEN`              | 403  | Authenticated but not permitted                                                  |
| `CONFLICT`               | 409  | State conflict (table already occupied, duplicate order)                         |
| `RATE_LIMITED`           | 429  | Too many requests; `Retry-After` is set                                          |
| `DEPENDENCY_UNAVAILABLE` | 503  | Payment provider or database unreachable                                         |
| `INTERNAL_ERROR`         | 500  | Defect. `requestId` is the only useful information for the client                |

Client rules:

1. Switch on `error.code`, never on `message` text.
2. Always display `requestId` when reporting a problem.
3. Never retry `4xx` except `429`; retry `5xx` and `503` with backoff and an idempotency key.

## Authentication and authorisation

- Staff and owner sessions: `Authorization: Bearer <jwt>` (`bearerAuth` in OpenAPI).
- Guest QR sessions: a scoped, short-lived table token — it authorises ordering at _that_ table and
  nothing else. It is never a staff credential.
- Authorisation is enforced server-side per route and per tenant scope. The frontend hiding a button
  is a UX affordance, never a security control.
- Payment webhooks are verified by signature, are idempotent, and never trust body content as
  authorisation.

**Implemented in M1.** Browser sessions get the refresh token as an `httpOnly` cookie and the access
token in the response body; a client that cannot hold cookies (scripts, mobile) asks for the refresh
token in the body by sending `x-client-type: api`. Every business route is registered with
`requirePermission('<resource.action>')`; the permission list and role matrix live in
[`ACCESS_CONTROL.md`](ACCESS_CONTROL.md).

## Realtime

Planned for M2 (kitchen display, order tracking). Reserved channel names:

```
branch:{branchId}:orders        order created / status changed
branch:{branchId}:kitchen       kitchen ticket lifecycle
session:{diningSessionId}       guest-facing order progress
org:{organizationId}:alerts     operational alerts
```

Event names are past tense (`order.confirmed`, `ticket.ready`) and carry an envelope with
`eventId`, `occurredAt`, `organizationId`, `branchId`, `version` and `payload`. Connections are
authorised at subscribe time, not by trusting the client's claimed branch.

## Documentation is generated, not written

OpenAPI is produced from the route schemas. Consequences:

- A route without a schema is an incomplete route.
- `pnpm api:openapi` regenerates `docs/api/openapi.json`; the diff is reviewed like code, so a
  breaking change is visible in the pull request.
- Response schemas double as serialisation contracts: an accidental extra field is stripped instead
  of leaking.
