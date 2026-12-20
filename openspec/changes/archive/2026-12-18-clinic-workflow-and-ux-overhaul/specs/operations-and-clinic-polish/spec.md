# Spec Delta

## MODIFIED Requirements

### Requirement: Tab-only Reports with universal CSV export
The Reports page (`/report/reports`) SHALL use module tabs without a duplicate `Module:` dropdown, present one consistent horizontal filter bar (`Date Range`, quick presets, `Print`, and a single `Export CSV` button) with `DD/MM/YYYY` date inputs across all 8 tabs, and export formula-safe UTF-8 CSVs.

#### Scenario: Doctor exports any report module cleanly
- **WHEN** a doctor selects any of the 8 report tabs (Patient, Appointments, Billing & Financial, Lab Orders, Clinical Procedures, Clinic Expenses, Inventory Stock, Follow-ups)
- **THEN** only the tab navigation and one consistent horizontal filter bar (`DD/MM/YYYY` dates) are shown and clicking the single `Export CSV` button downloads a formula-safe UTF-8 CSV matching the active module

### Requirement: Reliable Patient Guides thumbnails and live Support diagnostics
Patient Guides (`/home/videos`) SHALL display clean category SVG posters with wrapped non-truncated titles printed once per card and show duration badges only when a video URL is attached, and Support (`/home/support`) SHALL resolve its live clinic store summary with accurate Cloud-Synced status.

#### Scenario: Guides and Support pages show zero broken visual placeholders
- **WHEN** a user opens `/home/videos` or `/home/support`
- **THEN** every guide card shows crisp category artwork with full wrapped titles, no duplicate card titles, no fake video durations when no video URL is attached, and Support displays live Cloud-Synced clinic record counts

### Requirement: Placeholder-driven Ops forms and accurate Cloud-Synced copy
Expenses (`/home/expenses`) and Inventory (`/inventory/index`) SHALL remove `Back to Account`, align form fields with displayed columns (`SKU`/`Reorder Level`/`-1`/`+1` on Inventory; `Date`/`Notes` on Expenses) with preset categories and `placeholder=` hints, and all Account, Support, and FAQ copy SHALL accurately reflect isolated cloud D1/R2 persistence.

#### Scenario: Ops forms prevent accidental dummy submissions and reflect cloud storage
- **WHEN** a doctor opens Expenses, Inventory, or Profile & Backup
- **THEN** no `Back to Account` button appears on Operations pages, forms show `placeholder=` hints and match displayed table columns (`SKU`/`Reorder Level`, `Date`/`Notes`), and status/reset/FAQ copy accurately describes isolated cloud persistence with zero stale `"Local Patient Data"` or `"workstation"` text

## ADDED Requirements

### Requirement: Horizontal Laboratory filter bar and Expected Delivery Date
Laboratory (`/lab/laboratory`) SHALL align `All Lab Partners`, `All Statuses`, and `Search` in a single horizontal filter bar, separate `Lab Orders` and `Lab Partners` cleanly, and support an `Expected Delivery Date` field on lab orders with overdue highlighting.

#### Scenario: Creating and filtering lab orders with due dates
- **WHEN** a user opens `/lab/laboratory` and creates a lab order
- **THEN** the filter bar renders horizontally with bounded select chevrons and the order form captures an optional `Expected Delivery Date` displayed in the orders table

### Requirement: Actionable WhatsApp Web recall in Patient Connect
Patient Connect (`/patientconnect/index`) SHALL interpolate a realistic sample name (e.g., `Ravi Kumar`) in the Live Preview when the clinic has 0 patients (never rendering literal `{Patient Name}`), remove contradictory wallet instructions while automated SMS gateways remain disabled, and provide a 1-click `Send via WhatsApp Web` (`wa.me`) action for due recall/follow-up messages.

#### Scenario: Live preview interpolates sample patient name and supports WhatsApp Web send
- **WHEN** a doctor opens `/patientconnect/index` in an empty or populated clinic
- **THEN** the preview interpolates both `{Patient Name}` and `{Clinic Name}` cleanly and offers a working `Send via WhatsApp Web` action

### Requirement: High-resolution PNG export and simplified categories on Clinic Posters
Clinic Posters (`/social/index`) SHALL group posters into 4 clean category tabs (`All`, `Festivals`, `Health Days`, `Dental Tips`) alongside search, eliminate 3×–4× title repetition on cards, and export `1080×1080` PNG images (via HTML Canvas) in addition to SVG so posters upload directly to WhatsApp Status and Instagram.

#### Scenario: Doctor downloads a WhatsApp-ready PNG poster
- **WHEN** a doctor clicks `Download PNG` on any poster in `/social/index`
- **THEN** the browser downloads a crisp `1080×1080` `.png` file branded with the clinic details

### Requirement: Streamlined Onboarding and readable Settings controls
Doctor Onboarding (`/onboarding/profile`) SHALL surface only the 4 essential required fields upfront (`Doctor Name`, `Clinic Name`, `Phone`, `Primary Branch`) with optional registration/address/branch details collapsed behind a secondary section, Master Settings (`/home/settings`) SHALL remove the oversized Quick Money Converter hero, and Settings → Users (`/home/users`) SHALL size the `Role` `<select>` so `"Doctor / Clinic Admin"` renders without truncation.

#### Scenario: New doctor completes onboarding in 4 fields and sees untruncated Role select
- **WHEN** a newly provisioned doctor opens `/onboarding/profile` or an admin opens `/home/users`
- **THEN** onboarding shows 4 primary fields above the fold with optional fields collapsed, and the `Role` dropdown displays `"Doctor / Clinic Admin"` cleanly
