-- Dentagram — QA Fresh Fixes (v7)
-- Additive, non-destructive migration:
-- 1. Adds `checkin_date` to `checkins` (backfilled from linked appointment date) so prior-day check-ins never pollute today's queue.
-- 2. Backfills 1 historical `bill_payments` row for pre-migration paid/partial invoices so legacy bills support native Edit/Delete payment controls.
-- 3. Adds `version` to `patients` for optimistic concurrency control across concurrent tabs/windows.

ALTER TABLE checkins ADD COLUMN checkin_date TEXT NOT NULL DEFAULT '';
UPDATE checkins
SET checkin_date = COALESCE(
  (SELECT a.date FROM appointments a WHERE a.tenant_id = checkins.tenant_id AND a.id = checkins.appointment_id LIMIT 1),
  ''
)
WHERE checkin_date = '';
CREATE INDEX IF NOT EXISTS idx_checkins_tenant_date ON checkins (tenant_id, checkin_date);

INSERT OR IGNORE INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
SELECT
  b.tenant_id,
  'legacy-pay-' || b.id,
  b.id,
  b.patient_id,
  b.date,
  b.paid,
  CASE WHEN b.mode IS NULL OR b.mode = '' OR lower(b.mode) = 'pending' THEN 'Cash' ELSE b.mode END,
  'Historical payment (migrated)',
  COALESCE(b.date, '')
FROM patient_bills b
WHERE b.paid > 0
  AND lower(COALESCE(b.status, '')) != 'voided'
  AND NOT EXISTS (
    SELECT 1 FROM bill_payments bp WHERE bp.tenant_id = b.tenant_id AND bp.bill_id = b.id
  );

ALTER TABLE patients ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
