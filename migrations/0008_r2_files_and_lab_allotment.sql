-- Dentagram — R2 Binary X-Ray/OPG/PDF Storage & Lab File Allotment (v8)
-- Additive, non-destructive migration. Never modify migrations 0001..0007.

ALTER TABLE patient_files ADD COLUMN r2_key TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_files ADD COLUMN thumb_r2_key TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_files ADD COLUMN size_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE patient_files ADD COLUMN sha256 TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_files ADD COLUMN category TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_files ADD COLUMN tooth TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS lab_order_files (
  tenant_id TEXT NOT NULL,
  lab_order_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  allotted_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, lab_order_id, file_id)
);

CREATE INDEX IF NOT EXISTS idx_lab_order_files_tenant_order ON lab_order_files (tenant_id, lab_order_id);
CREATE INDEX IF NOT EXISTS idx_lab_order_files_tenant_file ON lab_order_files (tenant_id, file_id);
