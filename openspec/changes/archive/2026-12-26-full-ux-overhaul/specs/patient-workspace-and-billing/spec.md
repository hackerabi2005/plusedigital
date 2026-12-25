# Spec Delta: Patient Workspace and Billing

## ADDED Requirements

### Requirement: Visit-grouped Patient Detail Timeline and deduplicated workspace chrome
Patient Detail `Timeline` SHALL group same-day clinical events into a single collapsible visit encounter card, omit redundant right-sidebar accordions that duplicate top workspace tabs, and eliminate duplicate `Allergies / Alerts`, `Edit Info`, and consent summary repetition inside `Profile & Consents`.

#### Scenario: Returning patient visit renders as one unified Timeline encounter card
- **WHEN** a doctor opens `/patient/detail` for a patient with an appointment, charted conditions, procedures, prescription, and invoice on the same date
- **THEN** `Timeline` groups those items under one collapsible encounter card for that date instead of 5 disconnected cards

#### Scenario: Patient Detail avoids duplicate right-hand panels and Profile repetition
- **WHEN** a doctor opens `/patient/detail` and switches to `Profile & Consents`
- **THEN** no redundant Billing/Profile right-sidebar accordion duplicates the top tabs, and `Allergies / Alerts`, `Edit Info`, and consent checkboxes render once without repeated summary tables

## MODIFIED Requirements

### Requirement: Quick-amount payment chips and billing click-rate budget
Inline invoice payment forms SHALL offer 1-click quick-amount chips (`Pay Full`, `50%`, `500`, `1,000`) and remember the last used payment mode. Standard row deletes SHALL confirm on a single click, while irreversible permanent deletions SHALL require an explicitly labeled `1.2s` hold-to-confirm button.

#### Scenario: Recording full or partial payment meets click budget
- **WHEN** a receptionist opens a patient invoice with a pending balance and clicks `Pay Full` (or a partial chip) then confirms
- **THEN** full payment completes in at most `2` clicks and partial payment in at most `3` clicks (down from `5`), flashing a subtle confirmation update

#### Scenario: Standard deletes confirm on click while irreversible permanent actions label hold-to-confirm
- **WHEN** a doctor deletes a charted condition or procedure vs. initiates an irreversible permanent deletion
- **THEN** normal row deletion closes and executes on a single click of `Confirm`, while irreversible permanent deletion displays a `"Hold to permanently delete"` progress button
