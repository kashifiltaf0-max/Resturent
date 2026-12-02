-- Reference data for M1: the permission catalogue and the system roles.
--
-- Everything here is idempotent: `pnpm db:seed` twice must leave the same state. System roles have
-- organization_id = null, so they exist once for the whole platform and every tenant can use them.
-- Tenants may add their own roles later; they can never edit these.

INSERT INTO app.permissions (code, resource, action, description)
VALUES
  ('organization.read',        'organization', 'read',   'View organization profile and settings'),
  ('organization.update',      'organization', 'update', 'Change organization profile and settings'),
  ('organization.delete',      'organization', 'delete', 'Close the organization'),
  ('restaurant.read',          'restaurant',   'read',   'View restaurants'),
  ('restaurant.create',        'restaurant',   'create', 'Create restaurants'),
  ('restaurant.update',        'restaurant',   'update', 'Edit restaurants'),
  ('restaurant.delete',        'restaurant',   'delete', 'Archive restaurants'),
  ('branch.read',              'branch',       'read',   'View branches'),
  ('branch.create',            'branch',       'create', 'Create branches'),
  ('branch.update',            'branch',       'update', 'Edit branches'),
  ('branch.delete',            'branch',       'delete', 'Archive branches'),
  ('member.read',              'member',       'read',   'View team members'),
  ('member.invite',            'member',       'invite', 'Invite new team members'),
  ('member.update',            'member',       'update', 'Change a member''s roles'),
  ('member.remove',            'member',       'remove', 'Remove team members'),
  ('role.read',                'role',         'read',   'View roles and permissions'),
  ('role.manage',              'role',         'manage', 'Create and edit roles'),
  ('role.assign',              'role',         'assign', 'Assign roles to members'),
  ('audit.read',               'audit',        'read',   'Read the administrative audit log'),
  ('profile.read',             'profile',      'read',   'View own profile'),
  ('profile.update',           'profile',      'update', 'Edit own profile and password')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint

INSERT INTO app.roles (organization_id, code, name, description, is_system)
VALUES
  (NULL, 'owner',         'Owner',         'Full control of the organization, including roles and closure', true),
  (NULL, 'administrator', 'Administrator', 'Runs the organization day to day; cannot close it or redefine roles', true),
  (NULL, 'manager',       'Manager',       'Read access across the organization plus the audit trail', true),
  (NULL, 'staff',         'Staff',         'Sees the restaurants and branches they work in', true)
ON CONFLICT DO NOTHING;
--> statement-breakpoint

-- Owner: every M1 permission.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p ON true
WHERE r.organization_id IS NULL AND r.code = 'owner'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Administrator: everything except closing the organization, editing its profile, and redefining roles.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p ON p.code NOT IN ('organization.delete', 'organization.update', 'role.manage')
WHERE r.organization_id IS NULL AND r.code = 'administrator'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Manager: read across the organization, and the audit trail.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN (
    'organization.read', 'restaurant.read', 'branch.read',
    'member.read', 'role.read', 'audit.read',
    'profile.read', 'profile.update'
  )
WHERE r.organization_id IS NULL AND r.code = 'manager'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Staff: the minimum needed to sign in and see where they work.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN ('organization.read', 'restaurant.read', 'branch.read', 'profile.read', 'profile.update')
WHERE r.organization_id IS NULL AND r.code = 'staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint
