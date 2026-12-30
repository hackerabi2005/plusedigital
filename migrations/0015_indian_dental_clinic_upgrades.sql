-- Dentagram — v61 Indian Dental Clinic Upgrades
-- Strictly additive, non-destructive migration. Never modify migrations 0001..0014.

-- 1. Chairside & procedure billing/clinical extensions
ALTER TABLE dental_procedures ADD COLUMN source_condition_id TEXT NOT NULL DEFAULT '';
ALTER TABLE dental_procedures ADD COLUMN billing_unit TEXT NOT NULL DEFAULT 'tooth';
ALTER TABLE dental_procedures ADD COLUMN stages_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE dental_procedures ADD COLUMN doctor_id TEXT NOT NULL DEFAULT '';
ALTER TABLE dental_procedures ADD COLUMN hsn_sac TEXT NOT NULL DEFAULT '';
ALTER TABLE dental_procedures ADD COLUMN gst_rate REAL;

-- 2. Structured prescriptions (M-A-N, food timing, duration days, qty)
ALTER TABLE prescriptions ADD COLUMN qty TEXT NOT NULL DEFAULT '';
ALTER TABLE prescriptions ADD COLUMN m_a_n TEXT NOT NULL DEFAULT '';
ALTER TABLE prescriptions ADD COLUMN food_timing TEXT NOT NULL DEFAULT '';
ALTER TABLE prescriptions ADD COLUMN duration_days INTEGER;

-- 3. Chairside vitals RBS (random blood sugar)
ALTER TABLE patient_vitals ADD COLUMN rbs TEXT NOT NULL DEFAULT '';

-- 4. Medico-legal clinical exam lock timestamp
ALTER TABLE clinical_exams ADD COLUMN locked_at TEXT NOT NULL DEFAULT '';

-- 5. Family / household grouping on patients
ALTER TABLE patients ADD COLUMN household_id TEXT NOT NULL DEFAULT '';

-- 6. Lab shade, material, procedure link & remake tracking
ALTER TABLE lab_orders ADD COLUMN shade TEXT NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN material TEXT NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN procedure_id TEXT NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN remake_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE lab_orders ADD COLUMN remake_count INTEGER NOT NULL DEFAULT 0;

-- 7. Indian FY invoice numbering, line items & credit notes
ALTER TABLE patient_bills ADD COLUMN fy_label TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_bills ADD COLUMN line_items_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE patient_bills ADD COLUMN credit_note_no TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_bills ADD COLUMN credit_note_amount REAL NOT NULL DEFAULT 0;
ALTER TABLE patient_bills ADD COLUMN credit_note_reason TEXT NOT NULL DEFAULT '';

-- 8. Treatment plan presentation options (Option A / B, recommended, warranty, timeline)
ALTER TABLE patient_estimates ADD COLUMN option_group TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_estimates ADD COLUMN option_label TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_estimates ADD COLUMN is_recommended INTEGER NOT NULL DEFAULT 0;
ALTER TABLE patient_estimates ADD COLUMN warranty_text TEXT NOT NULL DEFAULT '';
ALTER TABLE patient_estimates ADD COLUMN timeline_text TEXT NOT NULL DEFAULT '';

-- 9. Calendar appointment type & chair column support
ALTER TABLE appointments ADD COLUMN appointment_type TEXT NOT NULL DEFAULT '';
ALTER TABLE appointments ADD COLUMN chair_label TEXT NOT NULL DEFAULT '';

-- 10. Append-only medico-legal clinical note addendums
CREATE TABLE IF NOT EXISTS clinical_note_addendums (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  exam_id TEXT NOT NULL DEFAULT '',
  patient_id TEXT NOT NULL,
  note_text TEXT NOT NULL DEFAULT '',
  author_id TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_clinical_note_addendums_patient_exam
  ON clinical_note_addendums (tenant_id, patient_id, exam_id);

-- 11. Periodontal charting snapshots
CREATE TABLE IF NOT EXISTS perio_charts (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  chart_date TEXT NOT NULL DEFAULT '',
  data_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_perio_charts_tenant_patient
  ON perio_charts (tenant_id, patient_id, chart_date);

-- 12. Doctor signature / clinic seal image blobs (separate from clinic_logos)
CREATE TABLE IF NOT EXISTS clinic_signatures (
  tenant_id TEXT NOT NULL,
  doctor_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data BLOB NOT NULL,
  etag TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, doctor_key)
);

-- 13. Procedure-to-inventory consumable deduction links
CREATE TABLE IF NOT EXISTS procedure_inventory_links (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  procedure_name TEXT NOT NULL,
  inventory_id TEXT NOT NULL,
  qty_per_use REAL NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_proc_inv_links_tenant_proc
  ON procedure_inventory_links (tenant_id, procedure_name);

-- 14. Sterilization / autoclave daily cycle log
CREATE TABLE IF NOT EXISTS sterilization_logs (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  log_date TEXT NOT NULL DEFAULT '',
  cycle_no TEXT NOT NULL DEFAULT '',
  temp_c TEXT NOT NULL DEFAULT '',
  duration_min TEXT NOT NULL DEFAULT '',
  pressure_psi TEXT NOT NULL DEFAULT '',
  indicator_status TEXT NOT NULL DEFAULT 'Pass',
  operator_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_sterilization_logs_tenant_date
  ON sterilization_logs (tenant_id, log_date);

-- 15. Biomedical waste daily color-bag log
CREATE TABLE IF NOT EXISTS biomedical_waste_logs (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  log_date TEXT NOT NULL DEFAULT '',
  yellow_kg REAL NOT NULL DEFAULT 0,
  red_kg REAL NOT NULL DEFAULT 0,
  white_kg REAL NOT NULL DEFAULT 0,
  blue_kg REAL NOT NULL DEFAULT 0,
  agency_name TEXT NOT NULL DEFAULT '',
  receipt_no TEXT NOT NULL DEFAULT '',
  staff_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_biomedical_waste_logs_tenant_date
  ON biomedical_waste_logs (tenant_id, log_date);

-- 16. Per-patient advance / wallet ledger
CREATE TABLE IF NOT EXISTS patient_wallet_tx (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  tx_type TEXT NOT NULL DEFAULT 'credit',
  amount REAL NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'Cash',
  reference TEXT NOT NULL DEFAULT '',
  bill_id TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_patient_wallet_tx_tenant_patient
  ON patient_wallet_tx (tenant_id, patient_id, created_at);

-- 17. Installment / EMI payment schedules
CREATE TABLE IF NOT EXISTS payment_schedules (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  estimate_id TEXT NOT NULL DEFAULT '',
  bill_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  total_amount REAL NOT NULL DEFAULT 0,
  installments_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_payment_schedules_tenant_patient
  ON payment_schedules (tenant_id, patient_id, status);

-- 18. End-of-day cash drawer closing snapshots
CREATE TABLE IF NOT EXISTS cash_drawer_closings (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  closing_date TEXT NOT NULL DEFAULT '',
  opening_cash REAL NOT NULL DEFAULT 0,
  cash_in REAL NOT NULL DEFAULT 0,
  upi_in REAL NOT NULL DEFAULT 0,
  card_in REAL NOT NULL DEFAULT 0,
  bank_in REAL NOT NULL DEFAULT 0,
  cash_expenses REAL NOT NULL DEFAULT 0,
  expected_cash REAL NOT NULL DEFAULT 0,
  counted_cash REAL NOT NULL DEFAULT 0,
  variance REAL NOT NULL DEFAULT 0,
  denominations_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT NOT NULL DEFAULT '',
  closed_by TEXT NOT NULL DEFAULT '',
  closed_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_cash_drawer_closings_tenant_date
  ON cash_drawer_closings (tenant_id, closing_date);

-- 19. Separate tenant-scoped staff logins (receptionist / associate / admin)
CREATE TABLE IF NOT EXISTS staff_accounts (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'receptionist',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL DEFAULT '',
  commission_pct REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  token_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_accounts_tenant_email
  ON staff_accounts (tenant_id, lower(email));

-- 20. Helpful lookup indexes for new linkage columns
CREATE INDEX IF NOT EXISTS idx_patients_tenant_household
  ON patients (tenant_id, household_id);
CREATE INDEX IF NOT EXISTS idx_dental_procedures_tenant_source_cond
  ON dental_procedures (tenant_id, source_condition_id);
CREATE INDEX IF NOT EXISTS idx_lab_orders_tenant_procedure
  ON lab_orders (tenant_id, procedure_id);
