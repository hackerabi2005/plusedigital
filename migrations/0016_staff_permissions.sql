-- Dentagram — v61 Per-Staff Permission Catalog
-- Strictly additive migration. Never modify migrations 0001..0015.

ALTER TABLE staff_accounts ADD COLUMN permissions_json TEXT NOT NULL DEFAULT '{}';
