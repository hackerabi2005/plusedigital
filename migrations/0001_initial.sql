-- Pulse Digital Clinic — Initial Normalized D1 SQLite Schema

CREATE TABLE IF NOT EXISTS clinic_meta (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS id_sequences (
  name TEXT PRIMARY KEY,
  next_val INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings_items (
  catalog TEXT NOT NULL,
  id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL,
  PRIMARY KEY (catalog, id)
);
CREATE INDEX IF NOT EXISTS idx_settings_catalog ON settings_items (catalog, sort_order);

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '3:00',
  embed_url TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  file_number TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '1',
  mobile TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  location_id TEXT NOT NULL DEFAULT '1395',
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
  state TEXT NOT NULL DEFAULT 'Tamil Nadu',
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
  last_visit_date TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_patients_active ON patients (active);
CREATE INDEX IF NOT EXISTS idx_patients_mobile ON patients (mobile);
CREATE INDEX IF NOT EXISTS idx_patients_file_number ON patients (file_number);
CREATE INDEX IF NOT EXISTS idx_patients_location ON patients (location_id);

CREATE TABLE IF NOT EXISTS legacy_patient_id_map (
  legacy_id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  title TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  doctor_id TEXT NOT NULL DEFAULT '17472',
  doctor_name TEXT NOT NULL DEFAULT '',
  location_id TEXT NOT NULL DEFAULT '1395',
  location_name TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  duration INTEGER NOT NULL DEFAULT 15,
  status TEXT NOT NULL DEFAULT 'Confirmed',
  treatment TEXT NOT NULL DEFAULT 'Consultation',
  consultation_code TEXT NOT NULL DEFAULT 'dental'
);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments (date);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments (patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_location ON appointments (location_id);

CREATE TABLE IF NOT EXISTS checkins (
  check_in_id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL UNIQUE,
  patient_name TEXT NOT NULL,
  mobile TEXT NOT NULL DEFAULT '',
  doctor_id TEXT NOT NULL DEFAULT '17472',
  doctor_name TEXT NOT NULL DEFAULT '',
  time TEXT NOT NULL,
  consultation_code TEXT NOT NULL DEFAULT 'dental'
);
CREATE INDEX IF NOT EXISTS idx_checkins_patient ON checkins (patient_id);

CREATE TABLE IF NOT EXISTS blocked_slots (
  id TEXT PRIMARY KEY,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  user_id TEXT NOT NULL DEFAULT '17472',
  title TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dental_conditions (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  consultation_id TEXT NOT NULL DEFAULT '',
  arch TEXT NOT NULL DEFAULT '',
  teeth TEXT NOT NULL DEFAULT '',
  condition_id TEXT NOT NULL DEFAULT '',
  condition_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_dental_conditions_patient ON dental_conditions (patient_id);

CREATE TABLE IF NOT EXISTS dental_procedures (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  teeth TEXT NOT NULL DEFAULT '16',
  name TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  discount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_dental_procedures_patient ON dental_procedures (patient_id);

CREATE TABLE IF NOT EXISTS prescriptions (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  medicine TEXT NOT NULL,
  dosage TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  instruction TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON prescriptions (patient_id);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  consultation_id TEXT NOT NULL DEFAULT '',
  arch TEXT NOT NULL DEFAULT 'General',
  teeth TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_notes_patient ON notes (patient_id);

CREATE TABLE IF NOT EXISTS clinical_exams (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  chief_complaint TEXT NOT NULL DEFAULT '',
  oral_exam TEXT NOT NULL DEFAULT '',
  diagnosis TEXT NOT NULL DEFAULT '',
  treatment_plan TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  bp TEXT NOT NULL DEFAULT '',
  pulse TEXT NOT NULL DEFAULT '',
  temp TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_clinical_exams_patient ON clinical_exams (patient_id);

CREATE TABLE IF NOT EXISTS consultations (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL DEFAULT '',
  patient_name TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  followup_date TEXT NOT NULL DEFAULT '',
  select_chart TEXT NOT NULL DEFAULT 'adult',
  status TEXT NOT NULL DEFAULT 'Completed',
  completed_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_consultations_patient ON consultations (patient_id);

CREATE TABLE IF NOT EXISTS lab_orders (
  id TEXT PRIMARY KEY,
  lab_id TEXT NOT NULL DEFAULT '3422',
  lab_name TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  patient_id TEXT NOT NULL DEFAULT '',
  patient_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  tooth TEXT NOT NULL DEFAULT '',
  cost REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'New',
  message TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_lab_orders_patient ON lab_orders (patient_id);

CREATE TABLE IF NOT EXISTS communications (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'SMS',
  lang TEXT NOT NULL DEFAULT '',
  recipient TEXT NOT NULL DEFAULT '',
  recipient_ids_json TEXT NOT NULL DEFAULT '[]',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Delivered'
);
CREATE INDEX IF NOT EXISTS idx_communications_patient ON communications (patient_id);

CREATE TABLE IF NOT EXISTS payment_requests (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_payment_requests_patient ON payment_requests (patient_id);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  product TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT 'Credit',
  status TEXT NOT NULL DEFAULT 'Completed'
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  category TEXT NOT NULL,
  vendor TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  mode TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'Units',
  reorder_level INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'In Stock'
);

CREATE TABLE IF NOT EXISTS patient_bills (
  id TEXT PRIMARY KEY,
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
  status TEXT NOT NULL DEFAULT 'Pending'
);
CREATE INDEX IF NOT EXISTS idx_patient_bills_patient ON patient_bills (patient_id);

CREATE TABLE IF NOT EXISTS patient_conditions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id TEXT NOT NULL,
  condition_id TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  alert_level TEXT NOT NULL DEFAULT 'Medium',
  flag TEXT NOT NULL DEFAULT '',
  UNIQUE (patient_id, name)
);
CREATE INDEX IF NOT EXISTS idx_patient_conditions_patient ON patient_conditions (patient_id);

CREATE TABLE IF NOT EXISTS patient_files (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'file',
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  uploaded_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_patient_files_patient ON patient_files (patient_id);

CREATE TABLE IF NOT EXISTS patient_consents (
  patient_id TEXT PRIMARY KEY,
  treatment_consent INTEGER,
  photo_consent INTEGER,
  sms_consent INTEGER,
  email_consent INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  email_sent_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS patient_estimates (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  name TEXT NOT NULL,
  total REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  items_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_patient_estimates_patient ON patient_estimates (patient_id);

CREATE TABLE IF NOT EXISTS patient_vitals (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL,
  bp TEXT NOT NULL DEFAULT '',
  pulse TEXT NOT NULL DEFAULT '',
  temp TEXT NOT NULL DEFAULT '',
  spo2 TEXT NOT NULL DEFAULT '',
  weight TEXT NOT NULL DEFAULT '',
  height TEXT NOT NULL DEFAULT '',
  recorded_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_patient_vitals_patient ON patient_vitals (patient_id);
