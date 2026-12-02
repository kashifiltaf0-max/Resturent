# Access control

How authentication, authorization and tenant isolation actually work in this codebase. Read this
before adding a route: the rules here are the difference between a tenant leak and a safe endpoint.

`SYSTEM_ARCHITECTURE.md` §6 decides the model; this document records the implementation.

## 1. The three levels

```
organization   ← the tenant and the isolation boundary (every tenant row carries organization_id)
  restaurant   ← a brand the organization operates (menus, pricing, branding live here later)
    branch     ← a physical site (staff, orders, stock live here later)
```

A user's access is expressed as **one membership per organization** plus role assignments that are
organization-wide or narrowed to a single branch.

## 2. Sessions

| Item           | Value                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access token   | JWT, HS256, issuer `serve-mind-api`, audience `serve-mind-app`, TTL **900 s**                                                                        |
| Claims         | `sub` (user id), `org` (active organization or `null`), `sid` (session id)                                                                           |
| Refresh token  | opaque, 32 random bytes, base64url; only its SHA-256 hash is stored in `sessions.refresh_token_hash`                                                 |
| Refresh cookie | `sm_refresh`, `httpOnly`, `SameSite=Lax`, `Path=/`, 30 days                                                                                          |
| Rotation       | every `/auth/refresh` issues a new refresh token and revokes the presented one                                                                       |
| Revocation     | logout, password change/reset and member removal delete the session rows, so the access token dies with them (the next request re-reads the session) |

The browser keeps the access token **in memory only** — never `localStorage`. A page reload
re-establishes the session with one `/auth/refresh` call, single-flighted so concurrent 401s cannot
burn two rotations.

Passwords: `scrypt` with `N=16384, r=8, p=1`, 64-byte key, 16-byte random salt, stored as
`scrypt$N$r$p$salt$hash`. Comparison is constant-time. Invitations and resets store only a SHA-256
hash of their token.

## 3. Authorization on every request

1. `authenticate` verifies the token, loads the session, then loads `user_status` and the membership
   named by `org`. A token for a deleted membership is rejected (`401`), not honoured until expiry.
2. `requirePermission('<code>')` runs before the handler, so denial happens before any data access.
   Missing permission → `403 FORBIDDEN`.
3. The effective permission set is computed by joining `user_role_assignments → roles →
role_permissions`. No cross-request cache: revoking a role is effective on the next call.
4. A role assigned for a single branch narrows `branches` in the request context; such a token can only
   reach rows in that branch.

**Tenant mismatch returns `404`, not `403`.** A caller who names another tenant's id must not learn
that the resource exists.

## 4. Permissions

21 codes, format `resource:action` in the database (`resource`/`action` columns) and joined as
`resource.action` in the token and API.

| Area         | Codes                                                                            |
| ------------ | -------------------------------------------------------------------------------- |
| Organization | `organization.read`, `organization.update`, `organization.delete`                |
| Restaurant   | `restaurant.read`, `restaurant.create`, `restaurant.update`, `restaurant.delete` |
| Branch       | `branch.read`, `branch.create`, `branch.update`, `branch.delete`                 |
| Team         | `member.read`, `member.invite`, `member.update`, `member.remove`                 |
| Roles        | `role.read`, `role.manage`, `role.assign`                                        |
| Audit        | `audit.read`                                                                     |
| Self         | `profile.read`, `profile.update`                                                 |

### System roles

| Role            | Grants                                 | Deliberately cannot                                      |
| --------------- | -------------------------------------- | -------------------------------------------------------- |
| `owner`         | all 21                                 | —                                                        |
| `administrator` | 18                                     | close the organization, edit its profile, redefine roles |
| `manager`       | 8 (reads + `audit.read` + own profile) | create or edit anything                                  |
| `staff`         | 5 (reads + own profile)                | see the audit trail                                      |

System roles have `organization_id = null`; they are shared, cannot be edited or deleted, and a role
that still has assignments cannot be deleted either.

### Guard rails the API enforces

- you cannot remove your own membership;
- the last active owner cannot be removed or demoted;
- a member must keep at least one role;
- an invitation for an existing member is a `409`, not a silent duplicate.

## 5. Isolation, in two layers

| Layer      | Mechanism                                                                                                     | Test                            |
| ---------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Repository | every query filters on the request's `organization_id`; ids from the client are looked up _within_ the tenant | `apps/api/test/tenancy.test.ts` |
| Database   | RLS enabled **and forced** on 10 tenant tables, policy = `organization_id = app.current_organization_id()`    | `apps/api/test/rls.test.ts`     |

The database layer is not decoration: it is what saves a future endpoint that forgets a `where`
clause. `withTenant(db, organizationId, fn)` opens a transaction and sets `app.organization_id` with
`set_config(..., true)`, so the value cannot outlive the transaction on a pooled connection.

Two `security definer` functions exist because these lookups happen _before_ a tenant is bound:
`app.auth_memberships_for_user(uuid)` (sign-in lists your organizations) and
`app.invitation_by_token(text)` (an invitation link is opened signed-out). Both pin `search_path` and
never accept an `organization_id`.

## 6. Invitations

1. `POST /organizations/:id/invitations` — permission `member.invite`; creates a row with a hashed
   token, 7-day expiry and the requested roles. Response includes `acceptUrl` (`APP_PUBLIC_URL` +
   `/accept-invitation?token=…`).
2. `GET /invitations/:token` — **public**; returns organization name, email and whether an account
   already exists (`requiresAccount`), so the page can ask for a password only when needed.
3. `POST /auth/accept-invitation` — creates or reuses the account, activates the membership, assigns
   the roles, marks the token used and returns a session.

Tokens are single-use: acceptance fails with `410`/`422` once used or expired.

## 7. Audit trail

`app.audit_logs` records `actor_user_id`, `action`, `target_type`, `target_id`, `metadata`, `ip`,
`user_agent`, `request_id`, `created_at`. M1 writes: `organization.created`, `organization.updated`,
`restaurant.created`, `member.invited`, `profile.updated`, `password.changed`. Rows are append-only —
`UPDATE`/`DELETE` are denied at the database level (`42501`) — and readable with `audit.read` at
`GET /api/v1/organizations/:id/audit-logs`.

## 8. Adding a permission

1. Add the code to `packages/database/seeds/0001_access_control.sql` (`ON CONFLICT DO NOTHING`).
2. Grant it in the role blocks that should have it — the owner block is a `JOIN ... ON true`, so it
   picks the new code up automatically.
3. Re-run `pnpm db:seed`, then use `requirePermission('<code>')` on the route.
4. Add an allow case and a deny case to `apps/api/test/rbac.test.ts`.
5. Update the table in §4 of this document.
