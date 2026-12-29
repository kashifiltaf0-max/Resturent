-- Permissions for money coming in: the till, the bill, the receipt and the closing count.
--
-- The split follows the physical world rather than the screens:
--   * `payment.take` is what a cashier does all day — open a bill, ring up a cash payment, print a
--     receipt. It is staff-level.
--   * `payment.refund` and `bill.void` are manager-level. They both move money that has already been
--     accounted for, and a void bill is a discount nobody signed off on.
--   * `shift.open` / `shift.close` sit with whoever holds the drawer, which is staff. `report.read`
--     covers the day's takings, so it is grantable without also granting the ability to change them.
--
-- `refund.approve` (seeded in 0004) stays the decision on an *order* refund; `payment.refund` is the
-- execution against a *captured payment*. A restaurant can hand the second one to a senior cashier
-- without handing over the first.
--
-- Idempotent, like every seed: re-running it changes nothing.

INSERT INTO app.permissions (code, resource, action, description)
VALUES
  ('bill.read',      'bill',    'read',   'View bills and their snapshotted lines'),
  ('bill.create',    'bill',    'create', 'Open a bill for a table or a counter order'),
  ('bill.void',      'bill',    'void',   'Void an unpaid bill with a recorded reason'),
  ('payment.read',   'payment', 'read',   'View payments, the provider ledger and receipts'),
  ('payment.take',   'payment', 'take',   'Record a cash payment or start a card payment'),
  ('payment.refund', 'payment', 'refund', 'Refund a captured payment'),
  ('shift.open',     'shift',   'open',   'Open a POS shift with a counted opening float'),
  ('shift.close',    'shift',   'close',  'Close a POS shift with a counted drawer'),
  ('report.read',    'report',  'read',   'View sales transactions and the daily closing report')
ON CONFLICT (code) DO NOTHING;
--> statement-breakpoint

-- Owner and administrator: everything, including voiding and refunding.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN (
    'bill.read', 'bill.create', 'bill.void',
    'payment.read', 'payment.take', 'payment.refund',
    'shift.open', 'shift.close', 'report.read'
  )
WHERE r.organization_id IS NULL AND r.code IN ('owner', 'administrator')
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Manager: runs the floor and the money, so the whole set.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN (
    'bill.read', 'bill.create', 'bill.void',
    'payment.read', 'payment.take', 'payment.refund',
    'shift.open', 'shift.close', 'report.read'
  )
WHERE r.organization_id IS NULL AND r.code = 'manager'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint

-- Staff: the till, and the count at the end of it. They cannot void a bill or push money back out.
INSERT INTO app.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app.roles r
JOIN app.permissions p
  ON p.code IN (
    'bill.read', 'bill.create',
    'payment.read', 'payment.take',
    'shift.open', 'shift.close', 'report.read'
  )
WHERE r.organization_id IS NULL AND r.code = 'staff'
ON CONFLICT (role_id, permission_id) DO NOTHING;
--> statement-breakpoint
