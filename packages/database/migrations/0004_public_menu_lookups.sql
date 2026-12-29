-- Public (pre-authentication) lookups for the guest surface.
--
-- A guest who scans a table QR code has no session and therefore no tenant: RLS would deny every
-- read. Rather than weaken the policies, the two questions the guest journey actually asks are
-- answered by narrow `security definer` functions that take a secret (the QR token) and return only
-- what the menu needs. Neither accepts an organization id, neither lists rows, and both pin
-- `search_path`.

-- ---------------------------------------------------------------------------------------------
-- Scan a table QR token.
--
-- The token is random and only its SHA-256 is stored, so a leaked database cannot produce a working
-- QR code. Returns the table, its branch and the restaurant, which is everything the guest page needs
-- to title itself before the menu loads.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.table_qr_by_token(p_token_hash text)
RETURNS TABLE (
  qr_code_id      uuid,
  organization_id uuid,
  restaurant_id   uuid,
  restaurant_name text,
  restaurant_slug text,
  branch_id       uuid,
  branch_name     text,
  branch_city     text,
  table_id        uuid,
  table_name      text,
  table_code      text,
  table_seats     integer,
  seating_area    text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  SELECT q.id, b.organization_id, r.id, r.name, r.slug, b.id, b.name, b.city,
         t.id, t.name, t.code, t.seats, a.name
  FROM app.table_qr_codes q
  JOIN app.dining_tables t ON t.id = q.table_id
  JOIN app.branches b ON b.id = q.branch_id
  JOIN app.restaurants r ON r.id = b.restaurant_id
  LEFT JOIN app.seating_areas a ON a.id = t.seating_area_id
  WHERE q.token_hash = p_token_hash
    AND q.status = 'active'
    AND t.deleted_at IS NULL
    AND b.deleted_at IS NULL
    AND r.deleted_at IS NULL
    AND r.status = 'active'
$$;
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Read the menu a guest should see at a branch.
--
-- Resolution order: the branch's explicitly assigned menu, otherwise the restaurant's most recently
-- published menu. Only a **published version** is returned — a draft is invisible to guests even when
-- it is the newest row. `snapshot` is the frozen document written at publish time, so the answer
-- cannot change because someone edited a product five minutes ago.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.published_menu_for_branch(p_branch_id uuid)
RETURNS TABLE (
  organization_id uuid,
  restaurant_id   uuid,
  branch_id       uuid,
  menu_id         uuid,
  menu_name       text,
  version_id      uuid,
  version         integer,
  published_at    timestamptz,
  snapshot        jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = app, pg_temp
AS $$
  WITH chosen AS (
    SELECT b.id AS branch_id, COALESCE(
             s.menu_id,
             (
               SELECT m.id
               FROM app.menus m
               WHERE m.restaurant_id = b.restaurant_id
                 AND m.status = 'published'
                 AND m.deleted_at IS NULL
                 AND m.published_version_id IS NOT NULL
               ORDER BY m.published_at DESC NULLS LAST
               LIMIT 1
             )
           ) AS menu_id
    FROM app.branches b
    LEFT JOIN app.branch_settings s ON s.branch_id = b.id
    WHERE b.id = p_branch_id
      AND b.deleted_at IS NULL
  )
  SELECT m.organization_id, m.restaurant_id, c.branch_id, m.id, m.name,
         v.id, v.version, v.published_at, v.snapshot
  FROM chosen c
  JOIN app.menus m ON m.id = c.menu_id
  JOIN app.menu_versions v ON v.id = m.published_version_id
  WHERE m.deleted_at IS NULL
    AND m.status <> 'archived'
$$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.table_qr_by_token(text) TO app_api;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.published_menu_for_branch(uuid) TO app_api;
