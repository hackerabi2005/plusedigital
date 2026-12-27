# Patient Workspace and Billing Specification

## Purpose

Replace fragmented Patient Detail modals and disconnected Consultation billing forms with an inline tabbed Patient Workspace and a unified, duplicate-safe Billing Ledger.

## Requirements

### Requirement: Inline tabbed Patient Detail workspace
The Patient Detail route (`/patient/detail`) SHALL expose `Timeline`, `Billing & Estimates`, `Prescriptions (Rx)`, `Radiographs & Files`, `Lab Orders`, and `Profile & Consents` as visibly styled inline tabs with an active indicator, render Billing and Rx without nested double card headers, and present a streamlined sticky header (`Start Consultation`, `+ Book`, `Print`, clickable Pending Balance pill).

#### Scenario: Doctor switches directly between Billing, Rx, and Files without modal loops
- **WHEN** a doctor opens a patient chart and clicks `Billing & Estimates`, `Prescriptions (Rx)`, or `Radiographs & Files`
- **THEN** the full workspace renders inline inside the main chart pane without trapping the user in a narrow modal

#### Scenario: Doctor sees clearly styled active tab and single card headers on Patient Detail
- **WHEN** a doctor opens `/patient/detail` and switches between `Timeline`, `Billing & Estimates`, and `Prescriptions (Rx)`
- **THEN** the active tab shows clear themed highlight/underline styling (never raw browser-default grey button borders), no duplicate `Quick Profile Updates` card appears, and Billing/Rx render with a single card header

### Requirement: Unified duplicate-safe Billing Ledger across Patient Detail and Consultation
Patient Detail Billing and Consultation `Billing` (Tab 4) SHALL render at full workspace width (never in a narrow rail), share a duplicate-safe Billing Ledger for unbilled procedures, keep Billing open after invoice creation, expose direct `View Invoice`, `Record Payment`, and `Print Receipt` actions per invoice, render the shared clinic letterhead on printouts, and use neutral payment placeholders.

#### Scenario: Creating an invoice keeps Billing open for payment or receipt printing
- **WHEN** a doctor creates an invoice from Patient Billing or Consultation Billing
- **THEN** the invoice form uses neutral `placeholder` prompts (no hardcoded `1500` or prefilled `0`), sets Payment Mode to `Pending` while paid is empty with a clear disabled-reason hint, keeps the full-width Billing view open, and renders the new invoice card with direct `View Invoice`, `Record Payment`, and `Print Receipt` controls

#### Scenario: Consultation Billing selects unbilled procedures without duplicating invoices
- **WHEN** a doctor opens Consultation Tab 4 (`Billing`) with unbilled procedures from Tab 2
- **THEN** the Billing pane renders at full workspace width showing selectable unbilled procedures, generates one invoice marking those items as billed, and allows immediate `View Invoice`, payment capture, or `Print Receipt` (with shared clinic letterhead) without overflowing on `390px` mobile

### Requirement: Estimate-to-Invoice conversion and responsive invoice editing
Active Treatment Estimates SHALL support one-click conversion into an invoice, and inline invoice/payment edits SHALL stack cleanly at two columns on desktop and single column on mobile.

#### Scenario: Doctor converts an active Estimate into an invoice
- **WHEN** a doctor clicks `Convert to Invoice` on an active Estimate
- **THEN** a new invoice is created with the estimate's description and amount and appears immediately in the patient's invoice ledger

### Requirement: Streamlined single-bar Patient Directory
Patients Directory (`/home/search`) SHALL provide a single full-width live search bar (`Name, mobile, or file #`), compact `Branch` and `Active | Deactivated | All` filters, a visible `+ New Patient` CTA on both desktop and mobile, hidden pagination when empty, `>=36px` desktop / `>=44px` mobile row actions (`Consult`, `Book`, `Bill`), and search-query prefill into Add Patient.

#### Scenario: Directory search and empty state stay clutter-free
- **WHEN** a clinic opens `/home/search` on desktop (`1440×900`) or mobile (`390×844`)
- **THEN** the single live search bar, segmented status pills, and a visible `+ New Patient` button are shown on both desktop and mobile, and a 0-patient clinic omits fake sample patients and `Show 10 entries` pagination controls

#### Scenario: Searching an unregistered patient prefills Add Patient modal
- **WHEN** a receptionist types a phone number (e.g., `9876543210`) or full name (e.g., `Ananya Rao`) into `/home/search` and clicks `+ New Patient`
- **THEN** the unified Add Patient modal opens with `Mobile` prefilled for phone queries or `First Name` / `Last Name` prefilled for name queries

### Requirement: Actionable Billing and Ledger cashbook
The `Billing & Ledger` workspace (`/report/reports?module=billing`) SHALL act as an actionable clinic cashbook providing primary `+ New Invoice` and `+ Record Payment` actions (with quick patient lookup), a `Pending Dues` filter, and summary KPIs (`Billed`, `Collected`, `Pending`) alongside CSV export.

#### Scenario: Receptionist creates an invoice or collects a pending balance directly from Billing & Ledger
- **WHEN** a receptionist opens `Billing & Ledger` from the Operations sidebar
- **THEN** `+ New Invoice`, `+ Record Payment`, and a `Pending Dues` filter are directly available without navigating into an individual patient chart first

### Requirement: Quick-pick allergy chips in Medical Alerts
The Patient Profile Medical Alert dialog SHALL provide 1-tap quick-pick chips for common clinical alerts (`Penicillin`, `Diabetes`, `Hypertension`, `Warfarin`, `Latex`, `NSAIDs`, `Pregnancy`) alongside a free-text input for custom conditions, defaulting to neutral unselected state.

#### Scenario: Doctor records Penicillin allergy in one tap
- **WHEN** a doctor opens the Medical Alert dialog on `/patient/detail` and clicks the `Penicillin` chip
- **THEN** the allergy populates cleanly without forcing manual spelling, while free-text entry remains available for uncommon alerts

### Requirement: Quick-amount payment chips and billing click-rate budget
Inline invoice payment forms SHALL offer 1-click quick-amount chips (`Pay Full`, `50%`, `500`, `1,000`) and remember the last used payment mode. Standard row deletes SHALL confirm on a single click, while irreversible permanent deletions SHALL require an explicitly labeled `1.2s` hold-to-confirm button.

#### Scenario: Recording full or partial payment meets click budget
- **WHEN** a receptionist opens a patient invoice with a pending balance and clicks `Pay Full` (or a partial chip) then confirms
- **THEN** full payment completes in at most `2` clicks and partial payment in at most `3` clicks (down from `5`), flashing a subtle confirmation update

#### Scenario: Standard deletes confirm on click while irreversible permanent actions label hold-to-confirm
- **WHEN** a doctor deletes a charted condition or procedure vs. initiates an irreversible permanent deletion
- **THEN** normal row deletion closes and executes on a single click of `Confirm`, while irreversible permanent deletion displays a `"Hold to permanently delete"` progress button

### Requirement: Single canonical estimate renderer and persistent patient context bar
Patient Detail SHALL render Treatment Estimates through one unified renderer (eliminating duplicate markup paths) and display a compact persistent context strip (`Name · File # · Allergies · Balance`) across Consultation, Billing, and Lab views without leaking cached patient context across patient switches or tenants.

#### Scenario: Switching patients clears prior context immediately
- **WHEN** a doctor navigates from Patient A to Patient B across Consultation or Billing views
- **THEN** the context strip updates immediately to Patient B's File #, allergies, and balance with zero leftover data from Patient A

### Requirement: Visit-grouped Patient Detail Timeline and deduplicated workspace chrome
Patient Detail `Timeline` SHALL group same-day clinical events into a single collapsible visit encounter card, omit redundant right-sidebar accordions that duplicate top workspace tabs, and eliminate duplicate `Allergies / Alerts`, `Edit Info`, and consent summary repetition inside `Profile & Consents`.

#### Scenario: Returning patient visit renders as one unified Timeline encounter card
- **WHEN** a doctor opens `/patient/detail` for a patient with an appointment, charted conditions, procedures, prescription, and invoice on the same date
- **THEN** `Timeline` groups those items under one collapsible encounter card for that date instead of 5 disconnected cards

#### Scenario: Patient Detail avoids duplicate right-hand panels and Profile repetition
- **WHEN** a doctor opens `/patient/detail` and switches to `Profile & Consents`
- **THEN** no redundant Billing/Profile right-sidebar accordion duplicates the top tabs, and `Allergies / Alerts`, `Edit Info`, and consent checkboxes render once without repeated summary tables

### Requirement: Feature-flagged Patients and Consultation UX rollout
The full-width, low-scroll UX rewrite across Patients Directory (`/home/search`), Patient Chart (`/patient/detail`), Consultation (`/dental/consultation`), and unified Create/Book modals SHALL be gated behind a toggleable feature flag (`consultationUxV2` / `patientsUxV2`, default on, overridable via config, query parameter, or local storage).

#### Scenario: Feature flag defaults to V2 and supports safe override
- **WHEN** a doctor opens `/dental/consultation` or `/patient/detail` with default settings vs with the feature flag disabled via query/storage override
- **THEN** default sessions load the full-width V2 workspace while disabling the flag restores legacy layout behavior without breaking data routes
