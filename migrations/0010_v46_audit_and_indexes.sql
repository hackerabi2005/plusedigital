-- Dentagram — v46 Structured Price Override Audit, First-Party Events & Index Cleanup
-- Non-destructive additive migration (never modify migrations 0001..0009).

-- 1. Structured procedure price-override audit columns (replaces [catalog:X] tag in notes)
ALTER TABLE dental_procedures ADD COLUMN catalog_cost REAL;
ALTER TABLE dental_procedures ADD COLUMN price_override_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE dental_procedures ADD COLUMN price_override_by TEXT NOT NULL DEFAULT '';

-- 2. Privacy-safe first-party aggregate UI telemetry (zero PII, zero free text, zero IDs)
CREATE TABLE IF NOT EXISTS ui_events (
  tenant_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  event_date TEXT NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'unknown',
  screen_bucket TEXT NOT NULL DEFAULT 'unknown',
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, event_date, event_name, device_type, screen_bucket)
);
CREATE INDEX IF NOT EXISTS idx_ui_events_tenant_date ON ui_events (tenant_id, event_date);

-- 3. Backfill any remaining pre-ledger paid/partial invoices so legacy NOT EXISTS fallbacks can be removed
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

-- 4. Recall lookup index for /api/recalls & /api/dashboard/summary
CREATE INDEX IF NOT EXISTS idx_consultations_tenant_followup ON consultations (tenant_id, followup_date);

-- 5. Drop redundant indexes proven covered by composite/unique/PK indexes via EXPLAIN QUERY PLAN:
--    - idx_checkins_tenant_patient: covered by UNIQUE (tenant_id, patient_id)
--    - idx_patients_tenant_active: leftmost prefix of idx_patients_tenant_mobile (tenant_id, active, mobile)
--    - idx_lab_order_files_tenant_order: leftmost prefix of PRIMARY KEY (tenant_id, lab_order_id, file_id)
DROP INDEX IF EXISTS idx_checkins_tenant_patient;
DROP INDEX IF EXISTS idx_patients_tenant_active;
DROP INDEX IF EXISTS idx_lab_order_files_tenant_order;
