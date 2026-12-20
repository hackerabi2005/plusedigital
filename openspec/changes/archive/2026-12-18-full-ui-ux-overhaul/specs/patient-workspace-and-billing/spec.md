# Spec Delta: Patient Workspace and Billing

## Purpose

Replace fragmented Patient Detail modals and disconnected Consultation billing forms with an inline tabbed Patient Workspace and a unified, duplicate-safe Billing Ledger.

## ADDED Requirements

### Requirement: Inline tabbed Patient Detail workspace
The Patient Detail route (`/patient/detail`) SHALL expose `Timeline`, `Billing & Estimates`, `Prescriptions (Rx)`, `Radiographs & Files`, `Lab Orders`, and `Profile & Consents` as primary inline workspace tabs alongside a sticky header with `Start Consultation` and a clickable pending-balance indicator.

#### Scenario: Doctor switches directly between Billing, Rx, and Files without modal loops
- **WHEN** a doctor opens a patient chart and clicks `Billing & Estimates`, `Prescriptions (Rx)`, or `Radiographs & Files`
- **THEN** the full workspace renders inline inside the main chart pane without trapping the user in a narrow modal

### Requirement: Unified duplicate-safe Billing Ledger across Patient Detail and Consultation
Both Patient Detail Billing and Consultation Tab 4 SHALL share a unified Billing Ledger that tracks unbilled consultation procedures, prevents accidental duplicate invoicing, keeps the workspace open after invoice creation for immediate payment capture and receipt printing, and enforces labeled payment inputs without prefilled dummy amounts.

#### Scenario: Creating an invoice keeps Billing open for payment or receipt printing
- **WHEN** a doctor creates an invoice from Patient Billing
- **THEN** the invoice form uses empty `placeholder` prompts (no hardcoded `1500`), sets Payment Mode to `Pending` while `Initial Paid` is `0`, and keeps the Billing view open with the new invoice card ready for `Record Payment` or `Print Receipt`

#### Scenario: Consultation Billing selects unbilled procedures without duplicating invoices
- **WHEN** a doctor opens Consultation Tab 4 (`Billing`) with unbilled procedures from Tab 2
- **THEN** the doctor sees selectable unbilled procedures, generates one invoice marking those items as billed, and can immediately record payment or print a receipt without overflowing on `390px` mobile

### Requirement: Estimate-to-Invoice conversion and responsive invoice editing
Active Treatment Estimates SHALL support one-click conversion into an invoice, and inline invoice/payment edits SHALL stack cleanly at two columns on desktop and single column on mobile.

#### Scenario: Doctor converts an active Estimate into an invoice
- **WHEN** a doctor clicks `Convert to Invoice` on an active Estimate
- **THEN** a new invoice is created with the estimate's description and amount and appears immediately in the patient's invoice ledger
