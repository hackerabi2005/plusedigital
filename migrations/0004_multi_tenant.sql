-- Dentagram — Multi-Tenant Doctor Isolation & Security Migration (v4)
-- Rebuilds all clinic tables with strict `tenant_id` partitioning and composite primary keys,
-- plus `doctor_accounts` (PBKDF2-SHA256 per-doctor auth) and `login_attempts` (brute-force rate limiting).

-- 1. Doctor Accounts & Brute-Force Protection
CREATE TABLE IF NOT EXISTS doctor_accounts (
  id TEXT PRIMARY KEY,
  login_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL DEFAULT 'doctor',
  status TEXT NOT NULL DEFAULT 'Active',
  profile_completed INTEGER NOT NULL DEFAULT 0,
  doctor_name TEXT NOT NULL DEFAULT '',
  clinic_name TEXT NOT NULL DEFAULT '',
  qualification TEXT NOT NULL DEFAULT '',
  registration_no TEXT NOT NULL DEFAULT '',
  specialization TEXT NOT NULL DEFAULT 'General Dentistry',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  branches_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_doctor_accounts_email ON doctor_accounts (email COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_doctor_accounts_status ON doctor_accounts (status);

CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

-- 2. Rebuild Clinic Data Tables with Strict Tenant Partitioning
DROP TABLE IF EXISTS clinic_meta;
DROP TABLE IF EXISTS id_sequences;
DROP TABLE IF EXISTS settings_items;
DROP TABLE IF EXISTS videos;
DROP TABLE IF EXISTS patients;
DROP TABLE IF EXISTS legacy_patient_id_map;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS checkins;
DROP TABLE IF EXISTS blocked_slots;
DROP TABLE IF EXISTS dental_conditions;
DROP TABLE IF EXISTS dental_procedures;
DROP TABLE IF EXISTS prescriptions;
DROP TABLE IF EXISTS notes;
DROP TABLE IF EXISTS clinical_exams;
DROP TABLE IF EXISTS consultations;
DROP TABLE IF EXISTS lab_orders;
DROP TABLE IF EXISTS communications;
DROP TABLE IF EXISTS payment_requests;
DROP TABLE IF EXISTS wallet_transactions;
DROP TABLE IF EXISTS support_tickets;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS inventory;
DROP TABLE IF EXISTS patient_bills;
DROP TABLE IF EXISTS patient_conditions;
DROP TABLE IF EXISTS patient_files;
DROP TABLE IF EXISTS patient_consents;
DROP TABLE IF EXISTS patient_estimates;
DROP TABLE IF EXISTS patient_vitals;

CREATE TABLE clinic_meta (
  tenant_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  PRIMARY KEY (tenant_id, key)
);

CREATE TABLE id_sequences (
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  next_val INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, name)
);

CREATE TABLE settings_items (
  tenant_id TEXT NOT NULL,
  catalog TEXT NOT NULL,
  id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL,
  PRIMARY KEY (tenant_id, catalog, id)
);
CREATE INDEX idx_settings_tenant_catalog ON settings_items (tenant_id, catalog, sort_order);

CREATE TABLE videos (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '3:00',
  embed_url TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE patients (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  file_number TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '1',
  mobile TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  location_id TEXT NOT NULL DEFAULT 'loc-1',
  location_name TEXT NOT NULL DEFAULT '',
  added_date TEXT NOT NULL DEFAULT '',
  avatar TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT 'var(--ui-teal)',
  active INTEGER NOT NULL DEFAULT 1,
  dob TEXT NOT NULL DEFAULT '',
  age INTEGER,
  marital_status TEXT NOT NULL DEFAULT '',
  children INTEGER NOT NULL DEFAULT 0,
  phone TEXT NOT NULL DEFAULT '',
  fax TEXT NOT NULL DEFAULT '',
  address1 TEXT NOT NULL DEFAULT '',
  address2 TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'India',
  state TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  zip TEXT NOT NULL DEFAULT '',
  patient_group TEXT NOT NULL DEFAULT 'Regular Patients',
  note TEXT NOT NULL DEFAULT '',
  referred_by TEXT NOT NULL DEFAULT '',
  allergies TEXT NOT NULL DEFAULT '',
  medical_history TEXT NOT NULL DEFAULT '',
  blood_group TEXT NOT NULL DEFAULT '',
  occupation TEXT NOT NULL DEFAULT '',
  emergency_contact TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  last_visit_date TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_patients_tenant_active ON patients (tenant_id, active);
CREATE INDEX idx_patients_tenant_mobile ON patients (tenant_id, active, mobile);
CREATE INDEX idx_patients_tenant_file_nocase ON patients (tenant_id, file_number COLLATE NOCASE);
CREATE INDEX idx_patients_tenant_location ON patients (tenant_id, location_id);

CREATE TABLE legacy_patient_id_map (
  tenant_id TEXT NOT NULL,
  legacy_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  PRIMARY KEY (tenant_id, legacy_id)
);

CREATE TABLE appointments (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  title TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  doctor_id TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL DEFAULT '',
  location_id TEXT NOT NULL DEFAULT 'loc-1',
  location_name TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  duration INTEGER NOT NULL DEFAULT 15,
  status TEXT NOT NULL DEFAULT 'Confirmed',
  treatment TEXT NOT NULL DEFAULT 'Consultation',
  consultation_code TEXT NOT NULL DEFAULT 'dental',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_appointments_tenant_date_status ON appointments (tenant_id, date, status);
CREATE INDEX idx_appointments_tenant_patient_status ON appointments (tenant_id, patient_id, status);
CREATE INDEX idx_appointments_tenant_location ON appointments (tenant_id, location_id);

CREATE TABLE checkins (
  tenant_id TEXT NOT NULL,
  check_in_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  patient_name TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  doctor_id TEXT NOT NULL DEFAULT '',
  doctor_name TEXT NOT NULL DEFAULT '',
  time TEXT NOT NULL,
  consultation_code TEXT NOT NULL DEFAULT 'dental',
  PRIMARY KEY (tenant_id, check_in_id),
  UNIQUE (tenant_id, patient_id)
);
CREATE INDEX idx_checkins_tenant_patient ON checkins (tenant_id, patient_id);

CREATE TABLE blocked_slots (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE dental_conditions (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  consultation_id TEXT NOT NULL DEFAULT '',
  arch TEXT NOT NULL DEFAULT '',
  teeth TEXT NOT NULL DEFAULT '',
  condition_id TEXT NOT NULL DEFAULT '',
  condition_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_dental_conditions_tenant_patient ON dental_conditions (tenant_id, patient_id);

CREATE TABLE dental_procedures (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  teeth TEXT NOT NULL DEFAULT '16',
  name TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  discount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_dental_procedures_tenant_patient ON dental_procedures (tenant_id, patient_id);

CREATE TABLE prescriptions (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  medicine TEXT NOT NULL,
  dosage TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  instruction TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_prescriptions_tenant_patient ON prescriptions (tenant_id, patient_id);

CREATE TABLE notes (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  consultation_id TEXT NOT NULL DEFAULT '',
  arch TEXT NOT NULL DEFAULT 'General',
  teeth TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_notes_tenant_patient_arch ON notes (tenant_id, patient_id, arch COLLATE NOCASE);

CREATE TABLE clinical_exams (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  chief_complaint TEXT NOT NULL DEFAULT '',
  oral_exam TEXT NOT NULL DEFAULT '',
  diagnosis TEXT NOT NULL DEFAULT '',
  treatment_plan TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  bp TEXT NOT NULL DEFAULT '',
  pulse TEXT NOT NULL DEFAULT '',
  temp TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_clinical_exams_tenant_patient ON clinical_exams (tenant_id, patient_id);

CREATE TABLE consultations (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL DEFAULT '',
  patient_name TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  followup_date TEXT NOT NULL DEFAULT '',
  select_chart TEXT NOT NULL DEFAULT 'adult',
  status TEXT NOT NULL DEFAULT 'Completed',
  completed_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_consultations_tenant_patient ON consultations (tenant_id, patient_id);

CREATE TABLE lab_orders (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  lab_id TEXT NOT NULL DEFAULT '1',
  lab_name TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  patient_id TEXT NOT NULL DEFAULT '',
  patient_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  tooth TEXT NOT NULL DEFAULT '',
  cost REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'New',
  message TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_lab_orders_tenant_patient ON lab_orders (tenant_id, patient_id);

CREATE TABLE communications (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'SMS',
  lang TEXT NOT NULL DEFAULT '',
  recipient TEXT NOT NULL DEFAULT '',
  recipient_ids_json TEXT NOT NULL DEFAULT '[]',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Logged Locally (Coming Soon)',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_communications_tenant_patient ON communications (tenant_id, patient_id);

CREATE TABLE payment_requests (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_payment_requests_tenant_patient ON payment_requests (tenant_id, patient_id);

CREATE TABLE wallet_transactions (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  product TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT 'Credit',
  status TEXT NOT NULL DEFAULT 'Completed',
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE support_tickets (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE expenses (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  date TEXT NOT NULL,
  category TEXT NOT NULL,
  vendor TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  mode TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE inventory (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'Units',
  reorder_level INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'In Stock',
  PRIMARY KEY (tenant_id, id)
);

CREATE TABLE patient_bills (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  bill_no TEXT NOT NULL,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL DEFAULT 0,
  paid REAL NOT NULL DEFAULT 0,
  balance REAL NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  invoice_type TEXT NOT NULL DEFAULT 'op',
  status TEXT NOT NULL DEFAULT 'Pending',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_patient_bills_tenant_patient_balance ON patient_bills (tenant_id, patient_id, balance);
CREATE INDEX idx_patient_bills_tenant_bill_no ON patient_bills (tenant_id, bill_no);

CREATE TABLE patient_conditions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  condition_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  alert_level TEXT NOT NULL DEFAULT 'Medium',
  flag TEXT NOT NULL DEFAULT '',
  UNIQUE (tenant_id, patient_id, name)
);
CREATE INDEX idx_patient_conditions_tenant_patient ON patient_conditions (tenant_id, patient_id);

CREATE TABLE patient_files (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'file',
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  uploaded_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_patient_files_tenant_patient_kind ON patient_files (tenant_id, patient_id, kind);

CREATE TABLE patient_consents (
  tenant_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  treatment_consent INTEGER,
  photo_consent INTEGER,
  sms_consent INTEGER,
  email_consent INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  email_sent_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, patient_id)
);

CREATE TABLE patient_estimates (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  name TEXT NOT NULL,
  total REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  items_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_patient_estimates_tenant_patient ON patient_estimates (tenant_id, patient_id);

CREATE TABLE patient_vitals (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL,
  bp TEXT NOT NULL DEFAULT '',
  pulse TEXT NOT NULL DEFAULT '',
  temp TEXT NOT NULL DEFAULT '',
  spo2 TEXT NOT NULL DEFAULT '',
  weight TEXT NOT NULL DEFAULT '',
  height TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX idx_patient_vitals_tenant_patient ON patient_vitals (tenant_id, patient_id);
