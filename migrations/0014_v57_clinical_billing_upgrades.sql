-- Dentagram — v57 Clinical, Billing, Waitlist, Inventory & Audit Upgrades
-- Additive, non-destructive migration. Never modify migrations 0001..0013.

-- 1. Optional invoice tax, discount, due date & terms (tax default 0 = off for exempt healthcare)
ALTER TABLE patient_bills ADD COLUMN subtotal REAL;
ALTER TABLE patient_bills ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0;
ALTER TABLE patient_bills ADD COLUMN tax_rate REAL NOT NULL DEFAULT 0;
ALTER TABLE patient_bills ADD COLUMN tax_components_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE patient_bills ADD COLUMN due_date TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_bills ADD COLUMN terms TEXT NOT NULL DEFAULT '';

-- 2. Partial/full payment refunds preserving cashbook history
ALTER TABLE bill_payments ADD COLUMN refund_amount REAL NOT NULL DEFAULT 0;
ALTER TABLE bill_payments ADD COLUMN refund_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE bill_payments ADD COLUMN refunded_at TEXT NOT NULL DEFAULT '';

-- 3. Optional appointment cancellation reason
ALTER TABLE appointments ADD COLUMN cancel_reason TEXT NOT NULL DEFAULT '';

-- 4. Surface-level tooth condition tagging (M/O/D/B/L/I)
ALTER TABLE dental_conditions ADD COLUMN surfaces TEXT NOT NULL DEFAULT '';

-- 5. Canvas signature capture for patient consents
ALTER TABLE patient_consents ADD COLUMN signature_data TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_consents ADD COLUMN signed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_consents ADD COLUMN signed_name TEXT NOT NULL DEFAULT '';

-- 6. Treatment plan acceptance & progress tracking
ALTER TABLE patient_estimates ADD COLUMN status TEXT NOT NULL DEFAULT 'Proposed';
ALTER TABLE patient_estimates ADD COLUMN accepted_at TEXT NOT NULL DEFAULT '';

-- 7. Normalized 0-1 vector annotations on X-rays/radiographs
ALTER TABLE patient_files ADD COLUMN annotations_json TEXT NOT NULL DEFAULT '[]';

-- 8. Inventory batch, expiry, unit cost & supplier tracking
ALTER TABLE inventory ADD COLUMN unit_cost REAL NOT NULL DEFAULT 0;
ALTER TABLE inventory ADD COLUMN batch_no TEXT NOT NULL DEFAULT '';
ALTER TABLE inventory ADD COLUMN expiry_date TEXT NOT NULL DEFAULT '';
ALTER TABLE inventory ADD COLUMN supplier_name TEXT NOT NULL DEFAULT '';

-- 9. Lab order status transition history (compact JSON array)
ALTER TABLE lab_orders ADD COLUMN history_json TEXT NOT NULL DEFAULT '[]';

-- 10. Waitlist for filling cancelled slots
CREATE TABLE IF NOT EXISTS waitlist (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL DEFAULT '',
  patient_name TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  doctor_id TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL DEFAULT '',
  preferred_days TEXT NOT NULL DEFAULT '',
  preferred_window TEXT NOT NULL DEFAULT 'Any',
  reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Waiting',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_waitlist_tenant_status ON waitlist (tenant_id, status);

-- 11. Append-only tenant-scoped operational audit log (secrets masked)
CREATE TABLE IF NOT EXISTS audit_logs (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  entity_label TEXT NOT NULL DEFAULT '',
  diff_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON audit_logs (tenant_id, created_at);
