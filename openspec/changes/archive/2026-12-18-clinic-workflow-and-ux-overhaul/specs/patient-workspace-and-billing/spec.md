# Spec Delta

## MODIFIED Requirements

### Requirement: Inline tabbed Patient Detail workspace
The Patient Detail route (`/patient/detail`) SHALL expose `Timeline`, `Billing & Estimates`, `Prescriptions (Rx)`, `Radiographs & Files`, `Lab Orders`, and `Profile & Consents` as visibly styled inline tabs with an active indicator, render Billing and Rx without nested double card headers, and present a streamlined sticky header (`Start Consultation`, `+ Book`, `Print`, clickable Pending Balance pill).

#### Scenario: Doctor switches directly between Billing, Rx, and Files without modal loops
- **WHEN** a doctor opens a patient chart and clicks `Billing & Estimates`, `Prescriptions (Rx)`, or `Radiographs & Files`
- **THEN** the full workspace renders inline inside the main chart pane without trapping the user in a narrow modal

#### Scenario: Doctor sees clearly styled active tab and single card headers on Patient Detail
- **WHEN** a doctor opens `/patient/detail` and switches between `Timeline`, `Billing & Estimates`, and `Prescriptions (Rx)`
- **THEN** the active tab shows clear themed highlight/underline styling (never raw browser-default grey button borders) and Billing/Rx render with a single card header instead of nested duplicate titles

## ADDED Requirements

### Requirement: Streamlined single-bar Patient Directory
The Patients Directory (`/home/search`) SHALL provide a single full-width live search bar (`Name, mobile, or file #`) with compact filter controls (`Branch`, `Active / Deactivated`) instead of a redundant 5-field left sidebar, hide table pagination chrome when zero patients exist, and expose inline row quick actions (`Consult`, `Book`, `Bill`).

#### Scenario: Directory search and empty state stay clutter-free
- **WHEN** a clinic with 0 patients opens `/home/search`
- **THEN** only the single live search bar and one clean empty-state `+ Add Patient` CTA are shown without a 5-field sidebar or `Show 10 entries` pagination controls

### Requirement: Actionable Billing and Ledger cashbook
The `Billing & Ledger` workspace (`/report/reports?module=billing`) SHALL act as an actionable clinic cashbook providing primary `+ New Invoice` and `+ Record Payment` actions (with quick patient lookup), a `Pending Dues` filter, and summary KPIs (`Billed`, `Collected`, `Pending`) alongside CSV export.

#### Scenario: Receptionist creates an invoice or collects a pending balance directly from Billing & Ledger
- **WHEN** a receptionist opens `Billing & Ledger` from the Operations sidebar
- **THEN** `+ New Invoice`, `+ Record Payment`, and a `Pending Dues` filter are directly available without navigating into an individual patient chart first
