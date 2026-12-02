-- Permissions for the M2 modules: menu, catalogue, floor/tables.
--
-- Kept in its own seed rather than appended to 0001 so the M1 grant matrix stays legible in history
-- and this file can be reasoned about against the M2 screens it unlocks. Idempotent, like every seed.

INSERT INTO app.permissions (code, resource, action, description)
VALUES
  ('menu.read',       'menu',    'read',    'View menus and published versions'),
  ('menu.create',     'menu',    'create',  'Create menus'),
  ('menu.update',     'menu',    'update',  'Edit drafts, sections and items'),
  ('menu.delete',     'menu',    'delete',  'Archive menus'),
  ('menu.publish',    'menu',    'publish', 'Publish a menu version to guests'),
  ('product.read',    'product', 'read',    'View categories and products'),
  ('product.create',  'product', 'create',  'Create categories, products and modifiers'),
  ('product.update',  'product', 'update',  'Edit categories, products, prices and modifiers'),
  ('product.delete',  'product', 'delete',  'Archive products, categories and modifier groups'),
  ('table.read',      'table',   'read',    'View seating areas, tables and QR codes'),
  ('table.manage',    'table',   'manage',  'Create and arrange tables, rotate QR codes')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint

-- Owner: everything (the M1 block joined on `true`, this one is explicit so a new permission is never
-- silently missing from the owner role).
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.resource IN ('menu', 'product', 'table')
WHERE r.organization_id IS NULL AND r.code = 'owner'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.resource IN ('menu', 'product', 'table')
WHERE r.organization_id IS NULL AND r.code = 'administrator'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Manager: runs the restaurant day to day, so the whole menu/catalogue/floor surface is theirs. What
-- they still cannot do is anything that changes the organization itself: closing it, editing its
-- profile, or redefining roles (those grants live in 0001 and are untouched here).
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN (
    'menu.read', 'menu.create', 'menu.update', 'menu.delete', 'menu.publish',
    'product.read', 'product.create', 'product.update', 'product.delete',
    'table.read', 'table.manage',
    'restaurant.update', 'branch.update'
  )
WHERE r.organization_id IS NULL AND r.code = 'manager'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Staff: read-only. They need to answer "do we have the mushroom risotto?" without being able to
-- change its price.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN ('menu.read', 'product.read', 'table.read')
WHERE r.organization_id IS NULL AND r.code = 'staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint
