# Spec Delta: Clinical Charting and Rx

## Purpose

Deliver parity-complete Prescription management with allergy safety and non-prefilled quick chips alongside reliable, mobile-friendly Odontogram charting and clinical examination capture.

## ADDED Requirements

### Requirement: Unified Prescription workspace with allergy safety and Print Rx
Patient Detail `Prescriptions (Rx)` and Consultation Tab 3 SHALL provide identical capabilities: catalog autocomplete, `Edit` and `Delete` per medicine row, `Package Remedies` quick-apply, `Print Rx` slip, unified `Drug Allergy Warning` confirmation, neutral medicine placeholders, and 1-tap dosage/duration chips instead of prefilled dummy values.

#### Scenario: Prescribing with an active Penicillin allergy triggers safety confirmation without misleading hints
- **WHEN** a doctor opens Rx for a patient with a Penicillin allergy
- **THEN** the medicine field displays a neutral placeholder (`"Search or type medicine name"`), dosage/duration inputs remain unprefilled until clicked via quick-fill chips or typed, and submitting a conflicting medicine triggers the confirmation dialog across both Patient Detail and Consultation

#### Scenario: Doctor edits or prints a prescribed medicine in Consultation
- **WHEN** a doctor adds medicines in Consultation Tab 3
- **THEN** each row provides `Edit` and `Delete` controls and the workspace provides a `Print Rx` action and `Package Remedies` quick-apply

### Requirement: Reliable Odontogram artwork, Tab 1 exam capture, and mobile Quadrant Grid
The Dental Consultation Odontogram (`dc_section1`) SHALL render all 32 permanent/20 primary tooth illustrations reliably on initial load, include a collapsible `Chief Complaint, Diagnosis & Treatment Plan` card feeding `Preview & Print`, apply distinct condition colors with per-row condition deletion, provide `Edit`/`Delete` on Consultation Tab 2 Procedures, and offer a `2x8` Quadrant Grid toggle on mobile.

#### Scenario: Initial load renders every tooth illustration without blank cards
- **WHEN** a doctor opens `/dental/consultation`
- **THEN** all visible tooth cards render complete tooth SVG artwork immediately with no blank white cards

#### Scenario: Mobile charting fits all four quadrants without horizontal panning
- **WHEN** a doctor opens `/dental/consultation` on a `390x844` viewport
- **THEN** the Odontogram displays a toggleable `2x8` Quadrant Grid and sticky `Apply Condition` pill bar with zero horizontal overflow
