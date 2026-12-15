-- Dentagram — Per-Appointment Check-In Binding & Invoice Void Audit (v6)
-- Non-destructive additive migration:
-- 1. Adds `appointment_id` to `checkins` so checking in binds to the specific appointment instead of all patient appointments.
-- 2. Adds `void_reason` and `voided_at` to `patient_bills` for non-destructive invoice voiding with audit trail.

ALTER TABLE checkins ADD COLUMN appointment_id TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_bills ADD COLUMN void_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_bills ADD COLUMN voided_at TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_checkins_tenant_appt ON checkins (tenant_id, appointment_id);
CREATE INDEX IF NOT EXISTS idx_bills_tenant_status ON patient_bills (tenant_id, status);
