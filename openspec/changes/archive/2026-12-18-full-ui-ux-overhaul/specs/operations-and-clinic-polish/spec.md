# Spec Delta: Operations and Clinic Polish

## Purpose

Eliminate redundant controls, broken media thumbnails, stuck diagnostics, prefilled dummy form values, and misleading local-storage copy across Reports, Patient Guides, Support, Settings, and Profile views.

## ADDED Requirements

### Requirement: Tab-only Reports with universal CSV export
The Reports page (`/report/reports`) SHALL use module tabs without a duplicate `Module:` dropdown and provide `Export CSV` support across all 8 report modules.

#### Scenario: Doctor exports any report module cleanly
- **WHEN** a doctor selects any of the 8 report tabs (Patient, Appointments, Billing & Financial, Lab Orders, Clinical Procedures, Clinic Expenses, Inventory Stock, Follow-ups)
- **THEN** only the tab navigation is shown and clicking `Export CSV` downloads a formula-safe UTF-8 CSV matching the active module

### Requirement: Reliable Patient Guides thumbnails and live Support diagnostics
Patient Guides (`/home/videos`) SHALL display clean category SVG poster graphics whenever a video thumbnail is absent, and Support (`/home/support`) SHALL resolve its clinic store summary instead of hanging on a loading placeholder.

#### Scenario: Guides and Support pages show zero broken visual placeholders
- **WHEN** a user opens `/home/videos` or `/home/support`
- **THEN** every guide card shows crisp category artwork (zero empty grey boxes) and Support displays live clinic record counts

### Requirement: Placeholder-driven Ops forms and accurate Cloud-Synced copy
Expenses, Inventory, Fees, and Profile/Support/FAQ/Reports copy SHALL use `placeholder=` hints instead of prefilled dummy `<input value=...>` defaults, fix the `col-md-1` Inventory Unit width, and reflect isolated cloud D1/R2 persistence (`Cloud Synced (Isolated Clinic)`).

#### Scenario: Ops forms prevent accidental dummy submissions and reflect cloud storage
- **WHEN** a doctor opens Expenses, Inventory, or Profile & Backup
- **THEN** input fields show example placeholders without prefilled values and status copy accurately describes isolated cloud persistence
