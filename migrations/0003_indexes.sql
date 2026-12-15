-- Pulse Digital Clinic — Targeted Query Optimization Indexes

CREATE INDEX IF NOT EXISTS idx_patients_file_number_nocase ON patients (file_number COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_patients_active_mobile ON patients (active, mobile);
CREATE INDEX IF NOT EXISTS idx_appointments_date_status ON appointments (date, status);
CREATE INDEX IF NOT EXISTS idx_appointments_patient_status ON appointments (patient_id, status);
CREATE INDEX IF NOT EXISTS idx_patient_bills_bill_no ON patient_bills (bill_no);
CREATE INDEX IF NOT EXISTS idx_patient_bills_patient_balance ON patient_bills (patient_id, balance);
CREATE INDEX IF NOT EXISTS idx_notes_patient_arch ON notes (patient_id, arch COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_patient_files_patient_kind ON patient_files (patient_id, kind);
