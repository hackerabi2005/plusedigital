-- Dentagram — Non-Destructive Bill Payments Ledger (v5)
-- Tracks individual payments per invoice so partial/full/edited/deleted payments
-- and IST "Today's collected" totals remain 100% accurate without rebuilding any existing table.

CREATE TABLE IF NOT EXISTS bill_payments (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  bill_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  date TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'UPI / GPay',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_bill_payments_tenant_bill ON bill_payments (tenant_id, bill_id);
CREATE INDEX IF NOT EXISTS idx_bill_payments_tenant_patient ON bill_payments (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS idx_bill_payments_tenant_date ON bill_payments (tenant_id, date);
