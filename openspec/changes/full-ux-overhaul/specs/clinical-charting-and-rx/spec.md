# Spec Delta: Clinical Charting and Rx

## ADDED Requirements

### Requirement: Compact Visit Cart line-item cards and single-open accordion
Inside the Dental Consultation Visit Cart rail, recorded procedures and prescriptions SHALL render as compact stacked line-item cards without horizontal scrolling inside the `380–520px` rail, and Visit Cart accordions SHALL default to one active section expanded at a time.

#### Scenario: Doctor views recorded procedures and prescriptions inside the narrow Visit Cart
- **WHEN** a doctor adds procedures and prescriptions and opens the Visit Cart at `1280×800` or `862×722`
- **THEN** each item renders as a readable stacked card (tooth/dosage badge, item name, net amount, inline `Edit`/`Delete`) with zero horizontal clipping

#### Scenario: Opening a Visit Cart section keeps vertical scroll calm
- **WHEN** a doctor opens Dental Consultation or expands a Visit Cart section (`Procedures`, `Rx`, or `Billing`)
- **THEN** only one Visit Cart section is expanded at a time (expanding another collapses sibling sections cleanly), keeping totals and action buttons immediately reachable

### Requirement: Interactive Odontogram condition bar, encounter History, and mobile sticky patient bar
Dental Consultation SHALL place clickable color-coded `Apply Condition` chips directly beneath the Odontogram above `Recorded Dental Conditions`, display each FDI tooth number once, provide visible `Upper Notes` feedback, group `History` by encounter date, and collapse the mobile (`<=767.98px`) patient header into a sticky single-row bar.

#### Scenario: Doctor applies a tooth condition immediately beneath the Odontogram
- **WHEN** a doctor clicks a tooth in `/dental/consultation` at `1280×800`
- **THEN** interactive color-coded condition chips appear directly below the tooth chart (combining legend colors and actions above `Recorded Dental Conditions`) and every tooth displays one clean FDI number

#### Scenario: Doctor reviews encounter-grouped Consultation History
- **WHEN** a doctor opens the `History` tab in `/dental/consultation`
- **THEN** past visits are grouped by encounter date showing Chief Complaint/Diagnosis context alongside charted conditions, procedures, and prescriptions

#### Scenario: Mobile chairside header stays compact above the Odontogram
- **WHEN** a doctor opens `/dental/consultation` on a `390×844` mobile viewport
- **THEN** the patient summary renders as a compact sticky bar (Name, active allergy badge, quick toggle for full details) leaving the Odontogram visible above the fold

## MODIFIED Requirements

### Requirement: Prescription ergonomics, FDI reference, and override transparency
Both Rx workspaces SHALL offer one canonical `Copy Last Visit Rx` action, dental quick chips, optional documented allergy override reasons, and doctor credentials on `Print Rx`. Consultation's `Medical Conditions` modal SHALL offer 1-click alert chips without a redundant summary table. Odontogram views SHALL include an FDI reference tooltip.

#### Scenario: Documented override preserves safety transparency
- **WHEN** a doctor overrides a drug-allergy warning in Rx
- **THEN** the confirmation captures an optional documented override reason without hiding the active alert or suppressing warnings on future visits

#### Scenario: Rx shows a single copy-previous button and Consultation Medical Conditions offers quick alert chips
- **WHEN** a doctor opens Consultation Rx or clicks `Medical Conditions` from the consultation header
- **THEN** Rx displays one `Copy Last Visit Rx` control (no duplicate `Repeat Last Rx`), and the Medical Conditions modal provides 1-click alert chips without a duplicate `FIELD / VALUE` table below the form
