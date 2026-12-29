-- Permissions for the restaurant's side of service: the kitchen, the floor and money going back out.
--
-- Two separations are deliberate and load-bearing:
--   * `kitchen.manage` (start, ready, recall a ticket) is a station-level action and belongs to the
--     people standing at the pass.
--   * `refund.approve` is not one of them. Anybody at the counter may *request* a refund; only a
--     manager or above may approve one, because approving is the moment money leaves the business.
--
-- Idempotent, like every seed: re-running it changes nothing.

INSERT INTO app.permissions (code, resource, action, description)
VALUES
  ('kitchen.read',   'kitchen', 'read',   'View the kitchen board and its tickets'),
  ('kitchen.manage', 'kitchen', 'manage', 'Start, finish and recall kitchen tickets'),
  ('order.modify',   'order',   'modify', 'Change an order after it was placed, with a recorded reason'),
  ('refund.request', 'refund',  'request', 'Ask for a refund against an order'),
  ('refund.approve', 'refund',  'approve', 'Approve or reject a refund request'),
  ('session.close',  'session', 'close',  'Close a table session and free the table')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint

-- Owner and administrator: everything.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN (
    'kitchen.read', 'kitchen.manage', 'order.modify',
    'refund.request', 'refund.approve', 'session.close'
  )
WHERE r.organization_id IS NULL AND r.code IN ('owner', 'administrator')
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Manager: runs the floor, so everything including the refund decision.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN (
    'kitchen.read', 'kitchen.manage', 'order.modify',
    'refund.request', 'refund.approve', 'session.close'
  )
WHERE r.organization_id IS NULL AND r.code = 'manager'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Staff: the pass and the counter. They bump tickets, adjust an order, ask for a refund — and they
-- cannot approve one.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN ('kitchen.read', 'kitchen.manage', 'order.modify', 'refund.request')
WHERE r.organization_id IS NULL AND r.code = 'staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint
