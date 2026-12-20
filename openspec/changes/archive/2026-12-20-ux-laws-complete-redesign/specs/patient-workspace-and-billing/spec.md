# Spec Delta: Patient Workspace and Billing

## MODIFIED Requirements

### Requirement: Inline tabbed Patient Detail workspace
The Patient Detail route (`/patient/detail`) SHALL expose `Timeline`, `Billing & Estimates`, `Prescriptions (Rx)`, `Radiographs & Files`, `Lab Orders`, and `Profile & Consents` as visibly styled inline tabs with an active indicator, render Billing and Rx without nested double card headers, and present a streamlined sticky header (`Start Consultation`, `+ Book`, `Print`, clickable Pending Balance pill).

#### Scenario: Doctor switches directly between Billing, Rx, and Files without modal loops
- **WHEN** a doctor opens a patient chart and clicks `Billing & Estimates`, `Prescriptions (Rx)`, or `Radiographs & Files`
- **THEN** the full workspace renders inline inside the main chart pane without trapping the user in a narrow modal

#### Scenario: Doctor sees clearly styled active tab and single card headers on Patient Detail
- **WHEN** a doctor opens `/patient/detail` and switches between `Timeline`, `Billing & Estimates`, and `Prescriptions (Rx)`
- **THEN** the active tab shows clear themed highlight/underline styling (never raw browser-default grey button borders), no duplicate `Quick Profile Updates` card appears, and Billing/Rx render with a single card header

### Requirement: Unified duplicate-safe Billing Ledger across Patient Detail and Consultation
Both Patient Detail Billing and Consultation Tab 4 SHALL share a unified Billing Ledger that tracks unbilled consultation procedures, prevents accidental duplicate invoicing, keeps the workspace open after invoice creation for immediate payment capture and receipt printing, and enforces labeled payment inputs without prefilled dummy amounts.

#### Scenario: Creating an invoice keeps Billing open for payment or receipt printing
- **WHEN** a doctor creates an invoice from Patient Billing
- **THEN** the invoice form uses neutral `placeholder` prompts (no hardcoded `1500` or prefilled `0`), sets Payment Mode to `Pending` while paid is empty with a clear disabled-reason hint, and keeps the Billing view open with the new invoice card ready for `Record Payment` or `Print Receipt`

#### Scenario: Consultation Billing selects unbilled procedures without duplicating invoices
- **WHEN** a doctor opens Consultation Tab 4 (`Billing`) with unbilled procedures from Tab 2
- **THEN** the doctor sees selectable unbilled procedures, generates one invoice marking those items as billed, and can immediately record payment or print a receipt without overflowing on `390px` mobile

### Requirement: Streamlined single-bar Patient Directory
The Patients Directory (`/home/search`) SHALL provide a single full-width live search bar (`Name, mobile, or file #`) with compact filter controls (`Branch` and segmented `Active | Deactivated | All` status pills replacing an ambiguous single toggle) instead of a redundant 5-field left sidebar, hide table pagination chrome when zero patients exist, and expose inline row quick actions (`Consult`, `Book`, `Bill`) at `>=36px` desktop / `>=44px` mobile targets.

#### Scenario: Directory search and empty state stay clutter-free
- **WHEN** a clinic with 0 patients opens `/home/search`
- **THEN** only the single live search bar, segmented status pills, and one clean empty-state `+ Add Patient` CTA are shown without a 5-field sidebar, fake sample patients, or `Show 10 entries` pagination controls

## ADDED Requirements

### Requirement: Quick-pick allergy chips in Medical Alerts
The Patient Profile Medical Alert dialog SHALL provide 1-tap quick-pick chips for common clinical alerts (`Penicillin`, `Diabetes`, `Hypertension`, `Warfarin`, `Latex`, `NSAIDs`, `Pregnancy`) alongside a free-text input for custom conditions, defaulting to neutral unselected state.

#### Scenario: Doctor records Penicillin allergy in one tap
- **WHEN** a doctor opens the Medical Alert dialog on `/patient/detail` and clicks the `Penicillin` chip
- **THEN** the allergy populates cleanly without forcing manual spelling, while free-text entry remains available for uncommon alerts

### Requirement: Quick-amount payment chips and billing click-rate budget
Inline invoice payment forms SHALL offer 1-click quick-amount chips (`Pay Full`, `50%`, `500`, `1,000` denominated in clinic currency) and remember the clinic's last used payment mode. Voided invoice records SHALL preserve an audit trail label and require `1.2s` hold-to-confirm only for irreversible permanent deletion.

#### Scenario: Recording full or partial payment meets click budget
- **WHEN** a receptionist opens a patient invoice with a pending balance and clicks `Pay Full` (or a partial chip) then confirms
- **THEN** full payment completes in at most `2` clicks and partial payment in at most `3` clicks (down from `5`), flashing a subtle confirmation update

### Requirement: Single canonical estimate renderer and persistent patient context bar
Patient Detail SHALL render Treatment Estimates through one unified renderer (eliminating duplicate markup paths) and display a compact persistent context strip (`Name · File # · Allergies · Balance`) across Consultation, Billing, and Lab views without leaking cached patient context across patient switches or tenants.

#### Scenario: Switching patients clears prior context immediately
- **WHEN** a doctor navigates from Patient A to Patient B across Consultation or Billing views
- **THEN** the context strip updates immediately to Patient B's File #, allergies, and balance with zero leftover data from Patient A
