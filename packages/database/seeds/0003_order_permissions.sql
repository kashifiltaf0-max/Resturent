-- Permissions for guest ordering and the floor staff who move an order along.
--
-- Guests never appear here: placing an order needs a table token, not a permission. These four codes
-- authorise the *staff* side — seeing orders, moving status, cancelling, and reading reviews.
--
-- Idempotent, like every seed: re-running it changes nothing.

INSERT INTO app.permissions (code, resource, action, description)
VALUES
  ('order.read',          'order',  'read',   'View orders and their status history'),
  ('order.update_status', 'order',  'update', 'Move an order through the kitchen lifecycle'),
  ('order.cancel',        'order',  'cancel', 'Cancel an order with a recorded reason'),
  ('review.read',         'review', 'read',   'Read guest reviews and ratings')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint

-- Owner and administrator: everything new. Written per role rather than "all resources" so adding a
-- resource later is a deliberate act, not an automatic grant.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN ('order.read', 'order.update_status', 'order.cancel', 'review.read')
WHERE r.organization_id IS NULL AND r.code IN ('owner', 'administrator')
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Manager: runs service, so they move and cancel orders and read feedback.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN ('order.read', 'order.update_status', 'order.cancel', 'review.read')
WHERE r.organization_id IS NULL AND r.code = 'manager'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Staff: the people actually bumping tickets. Cancelling is a manager decision — a cancellation has
-- money attached to it, and it must leave a name behind.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN ('order.read', 'order.update_status')
WHERE r.organization_id IS NULL AND r.code = 'staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint
