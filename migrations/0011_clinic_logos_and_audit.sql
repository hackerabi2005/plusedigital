-- Dentagram — Clinic Logos & UI Events Audit Index
-- Non-destructive additive migration (never modify migrations 0001..0010).

CREATE TABLE IF NOT EXISTS clinic_logos (
  tenant_id TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  etag TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ui_events_tenant_name_date
  ON ui_events (tenant_id, event_name, event_date);
