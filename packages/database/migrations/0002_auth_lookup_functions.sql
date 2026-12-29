-- Cross-tenant reads that authentication legitimately needs.
--
-- Login must answer "which organizations does this person belong to?" before any tenant is bound,
-- and an invitation must be resolvable by someone who is not yet a member. Both are implemented as
-- SECURITY DEFINER functions with a fixed search_path: they run with the definer's rights (bypassing
-- RLS) but expose a narrow, read-only projection — never the underlying tables.
CREATE OR REPLACE FUNCTION app.auth_memberships_for_user(target_user_id uuid)
RETURNS TABLE (
  organization_id uuid,
  organization_name text,
  organization_slug text,
  membership_id uuid,
  membership_status text,
  role_codes text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT m.organization_id, o.name, o.slug, m.id, m.status,
         coalesce(
           (SELECT array_agg(DISTINCT r.code ORDER BY r.code)
              FROM app.user_role_assignments ura
              JOIN app.roles r ON r.id = ura.role_id
             WHERE ura.membership_id = m.id),
           ARRAY[]::text[]
         )
  FROM app.memberships m
  JOIN app.organizations o ON o.id = m.organization_id
  WHERE m.user_id = target_user_id
    AND o.deleted_at IS NULL
  ORDER BY o.name
$$;
--> statement-breakpoint
COMMENT ON FUNCTION app.auth_memberships_for_user(uuid) IS
  'Tenant list for the sign-in flow. Read-only and column-limited; bypasses RLS by design.';
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.invitation_by_token(target_token_hash text)
RETURNS TABLE (
  invitation_id uuid,
  organization_id uuid,
  organization_name text,
  email text,
  role_id uuid,
  role_name text,
  branch_id uuid,
  expires_at timestamptz,
  accepted_at timestamptz,
  revoked_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT i.id, i.organization_id, o.name, i.email, i.role_id, r.name, i.branch_id,
         i.expires_at, i.accepted_at, i.revoked_at
  FROM app.invitations i
  JOIN app.organizations o ON o.id = i.organization_id
  JOIN app.roles r ON r.id = i.role_id
  WHERE i.token_hash = target_token_hash
    AND o.deleted_at IS NULL
$$;
--> statement-breakpoint
COMMENT ON FUNCTION app.invitation_by_token(text) IS
  'Resolves an invitation for a not-yet-member. Read-only; the accept step runs inside the tenant transaction.';
--> statement-breakpoint

GRANT EXECUTE ON FUNCTION app.auth_memberships_for_user(uuid) TO app_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.invitation_by_token(text) TO app_api;
