-- Dentagram — Doctor-Specific Quick Apply Prescription Kits
-- Non-destructive additive migration (never modify migrations 0001..0011).

CREATE TABLE IF NOT EXISTS doctor_rx_kits (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  doctor_name TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  items_json TEXT NOT NULL DEFAULT '[]',
  indications TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_doctor_rx_kits_tenant_doctor
  ON doctor_rx_kits (tenant_id, doctor_id);

-- Preserve any existing tenant-configured packageRemediesList entries by attributing them
-- strictly to that tenant's primary doctor account (doctor_id = tenant_id), never shared globally.
INSERT OR IGNORE INTO doctor_rx_kits (
  tenant_id, id, doctor_id, doctor_name, name, items_json, indications, created_at, updated_at
)
SELECT
  s.tenant_id,
  s.id,
  s.tenant_id,
  COALESCE((SELECT doctor_name FROM doctor_accounts WHERE id = s.tenant_id LIMIT 1), ''),
  COALESCE(json_extract(s.data_json, '$.name'), 'Quick Apply Kit'),
  COALESCE(json_extract(s.data_json, '$.items'), '[]'),
  COALESCE(json_extract(s.data_json, '$.indications'), ''),
  '',
  ''
FROM settings_items s
WHERE s.catalog = 'packageRemediesList'
  AND json_valid(s.data_json) = 1
  AND COALESCE(json_extract(s.data_json, '$.name'), '') != '';
