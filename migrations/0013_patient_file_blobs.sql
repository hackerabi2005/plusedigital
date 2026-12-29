-- Dentagram — D1 Patient File Binary Storage Fallback (X-Rays, OPGs, PDFs when R2 is not bound)
-- Additive, non-destructive migration. Never modify migrations 0001..0012.

CREATE TABLE IF NOT EXISTS patient_file_blobs (
  tenant_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data_b64 TEXT NOT NULL,
  thumb_mime_type TEXT NOT NULL DEFAULT '',
  thumb_b64 TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, file_id)
);

CREATE INDEX IF NOT EXISTS idx_patient_file_blobs_tenant_patient
  ON patient_file_blobs (tenant_id, patient_id);
