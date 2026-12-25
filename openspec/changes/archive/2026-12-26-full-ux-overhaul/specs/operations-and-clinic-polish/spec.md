# Spec Delta: Operations and Clinic Polish

## ADDED Requirements

### Requirement: Single canonical 4-stage Lab Order pipeline and shared Lab & Stock subnav
Each Lab Order row on `/lab/laboratory` SHALL expose strictly one canonical 4-stage status control (`Ordered → Try-In → Ready → Fitted`), Lab modals SHALL center cleanly within the viewport, and `/lab/laboratory` and `/home/inventory` SHALL share one `Lab Orders | Lab Partners | Inventory Stock` navigation strip.

#### Scenario: Assistant updates a lab order stage through one unified control
- **WHEN** a user views the `Lab Orders` table on `/lab/laboratory`
- **THEN** each row displays one 4-stage pipeline control (`Ordered`, `Try-In`, `Ready`, `Fitted`) with zero competing `<select>` dropdown or redundant `Mark Received` button, and clicking a stage persists immediately

#### Scenario: Add Lab Order modal centers cleanly and Lab/Inventory share navigation
- **WHEN** a user clicks `+ Add Lab Order` at `1280×800` or switches from Lab to `Inventory Stock`
- **THEN** the modal renders horizontally centered within a full-viewport backdrop with its footer accessible, and `/home/inventory` provides direct tabs back to `Lab Orders` and `Lab Partners`

### Requirement: Plain-language clinic storage copy and template-first Patient Connect layout
Disabled file upload notices across Patient Detail, Consultation, and Laboratory SHALL use plain clinical language without internal infrastructure identifiers (`"R2"`, `"CLINIC_FILES"`). Patient Connect (`/patientconnect/index`) SHALL place message template selection above the 1:1 WhatsApp recall queue.

#### Scenario: Disabled file upload notice uses plain clinic wording
- **WHEN** a doctor views file upload areas while binary storage is not enabled
- **THEN** the UI displays a calm plain-English clinic notice with zero references to `"R2"` or `"CLINIC_FILES"`

#### Scenario: Patient Connect follows template-then-send flow
- **WHEN** a doctor opens `/patientconnect/index`
- **THEN** the message template selector and editable draft appear above the 1:1 WhatsApp recall queue so selecting a template immediately updates the row `WhatsApp` links below

## MODIFIED Requirements

### Requirement: Tab-only Reports with universal CSV export
Reports (`/report/reports`) SHALL use 8 deduplicated module tabs (omitting duplicate `Module:` dropdown and duplicate `Expenses Log` tabs), present one horizontal filter bar (`DD/MM/YYYY` dates, presets, `Print`, unclipped `Search Keyword`, single `Export CSV`), and export formula-safe UTF-8 CSVs matching active filters.

#### Scenario: Doctor exports any report module cleanly
- **WHEN** a doctor selects any of the 8 report tabs (Patient, Appointments, Billing & Financial, Lab Orders, Clinical Procedures, Clinic Expenses, Inventory Stock, Follow-ups)
- **THEN** only the 8 deduplicated tab buttons and one consistent horizontal filter bar (`DD/MM/YYYY` dates, unclipped search placeholder) are shown and clicking `Export CSV` downloads a formula-safe UTF-8 CSV matching all active filters

#### Scenario: Patient report presets meet click budget and Follow-ups offer WhatsApp recall
- **WHEN** a user picks `This Month` on the Patient report tab or views due rows on Follow-ups
- **THEN** Patient report presets (`Today | This Week | This Month`) apply and export CSV in at most `4` clicks (down from `8`), and Follow-ups rows with valid phones offer a 1-click `wa.me` recall icon
