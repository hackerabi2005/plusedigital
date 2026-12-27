# Spec Delta

## MODIFIED Requirements

### Requirement: Unified duplicate-safe Billing Ledger across Patient Detail and Consultation
Patient Detail Billing and Consultation `Billing` (Tab 4) SHALL render at full workspace width (never in a narrow rail), share a duplicate-safe Billing Ledger for unbilled procedures, keep Billing open after invoice creation, expose direct `View Invoice`, `Record Payment`, and `Print Receipt` actions per invoice, render the shared clinic letterhead on printouts, and use neutral payment placeholders.

#### Scenario: Creating an invoice keeps Billing open for payment or receipt printing
- **WHEN** a doctor creates an invoice from Patient Billing or Consultation Billing
- **THEN** the invoice form uses neutral `placeholder` prompts (no hardcoded `1500` or prefilled `0`), sets Payment Mode to `Pending` while paid is empty with a clear disabled-reason hint, keeps the full-width Billing view open, and renders the new invoice card with direct `View Invoice`, `Record Payment`, and `Print Receipt` controls

#### Scenario: Consultation Billing selects unbilled procedures without duplicating invoices
- **WHEN** a doctor opens Consultation Tab 4 (`Billing`) with unbilled procedures from Tab 2
- **THEN** the Billing pane renders at full workspace width showing selectable unbilled procedures, generates one invoice marking those items as billed, and allows immediate `View Invoice`, payment capture, or `Print Receipt` (with shared clinic letterhead) without overflowing on `390px` mobile

### Requirement: Streamlined single-bar Patient Directory
Patients Directory (`/home/search`) SHALL provide a single full-width live search bar (`Name, mobile, or file #`), compact `Branch` and `Active | Deactivated | All` filters, a visible `+ New Patient` CTA on both desktop and mobile, hidden pagination when empty, `>=36px` desktop / `>=44px` mobile row actions (`Consult`, `Book`, `Bill`), and search-query prefill into Add Patient.

#### Scenario: Directory search and empty state stay clutter-free
- **WHEN** a clinic opens `/home/search` on desktop (`1440×900`) or mobile (`390×844`)
- **THEN** the single live search bar, segmented status pills, and a visible `+ New Patient` button are shown on both desktop and mobile, and a 0-patient clinic omits fake sample patients and `Show 10 entries` pagination controls

#### Scenario: Searching an unregistered patient prefills Add Patient modal
- **WHEN** a receptionist types a phone number (e.g., `9876543210`) or full name (e.g., `Ananya Rao`) into `/home/search` and clicks `+ New Patient`
- **THEN** the unified Add Patient modal opens with `Mobile` prefilled for phone queries or `First Name` / `Last Name` prefilled for name queries

## ADDED Requirements

### Requirement: Feature-flagged Patients and Consultation UX rollout
The full-width, low-scroll UX rewrite across Patients Directory (`/home/search`), Patient Chart (`/patient/detail`), Consultation (`/dental/consultation`), and unified Create/Book modals SHALL be gated behind a toggleable feature flag (`consultationUxV2` / `patientsUxV2`, default on, overridable via config, query parameter, or local storage).

#### Scenario: Feature flag defaults to V2 and supports safe override
- **WHEN** a doctor opens `/dental/consultation` or `/patient/detail` with default settings vs with the feature flag disabled via query/storage override
- **THEN** default sessions load the full-width V2 workspace while disabling the flag restores legacy layout behavior without breaking data routes
