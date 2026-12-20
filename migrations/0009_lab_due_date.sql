-- Additive migration 0009: Add expected delivery date (due_date) to lab_orders
ALTER TABLE lab_orders ADD COLUMN due_date TEXT DEFAULT '';
