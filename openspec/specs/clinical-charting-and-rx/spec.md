# Clinical Charting and Rx Specification

## Purpose

Deliver parity-complete Prescription management with allergy safety and non-prefilled quick chips alongside reliable, mobile-friendly Odontogram charting and clinical examination capture.

## Requirements

### Requirement: Unified Prescription workspace with allergy safety and Print Rx
Patient Detail `Prescriptions (Rx)` and Consultation Tab 3 SHALL provide identical capabilities: catalog autocomplete, `Edit` and `Delete` per medicine row, `Package Remedies` quick-apply, `Print Rx` slip, unified `Drug Allergy Warning` confirmation, neutral medicine placeholders, and 1-tap dosage/duration chips instead of prefilled dummy values.

#### Scenario: Prescribing with an active Penicillin allergy triggers safety confirmation without misleading hints
- **WHEN** a doctor opens Rx for a patient with a Penicillin allergy
- **THEN** the medicine field displays a neutral placeholder (`"Search or type medicine name"`), dosage/duration inputs remain unprefilled until clicked via quick-fill chips or typed, and submitting a conflicting medicine triggers a calm, high-contrast (`>=4.5:1`) confirmation dialog across both Patient Detail and Consultation

#### Scenario: Doctor edits or prints a prescribed medicine in Consultation
- **WHEN** a doctor adds medicines in Consultation Tab 3
- **THEN** each row provides `Edit` and `Delete` controls and the workspace provides a `Print Rx` action and `Package Remedies` quick-apply

#### Scenario: Doctor copies previous Rx or uses dental quick chips
- **WHEN** a doctor clicks `Copy Last Visit Rx` or taps a common dental Rx quick chip in Rx
- **THEN** medicine details populate for clinician review without prefilled dummy values, doctor credentials render on `Print Rx`, and reversible row removals provide an `Undo` toast

### Requirement: Reliable Odontogram artwork, Tab 1 exam capture, and mobile Quadrant Grid
The Dental Consultation Odontogram (`dc_section1`) SHALL render all 32 permanent/20 primary tooth illustrations reliably with full-card selection and one non-overlapping FDI label per tooth, capture exam fields in auto-saving multi-line `<textarea>` inputs that persist before `Save & Continue` or `Complete Consultation`, apply condition colors with per-row delete, support Tab 2 Procedure `Edit`/`Delete`, and offer a `2x8` mobile Quadrant Grid.

#### Scenario: Initial load renders every tooth illustration without blank cards
- **WHEN** a doctor opens `/dental/consultation`
- **THEN** all visible tooth cards render complete tooth SVG artwork immediately using current synchronized SVG asset versions with no blank white cards

#### Scenario: Lower Arch teeth display a single clean FDI number with zero overlap
- **WHEN** a doctor opens `/dental/consultation` on Desktop (`1440×900`), Laptop (`1280×720`), or Tablet (`768×1024`)
- **THEN** every tooth tile (`18`–`28` and `48`–`38`) displays its FDI number once with no checkbox colliding over the number, and clicking the tooth card toggles selection cleanly

#### Scenario: Consultation exam notes are never lost on Save & Continue or Complete
- **WHEN** a doctor types multi-line findings in `Chief Complaint` or `Diagnosis` and clicks `Save & Continue to Procedures` or `Complete Consultation`
- **THEN** the exam notes are saved automatically before advancing or completing (with an honest `"Auto-saved"` timestamp indicator) and unsaved drafts persist on `401` session expiry so zero clinical text is dropped

#### Scenario: Mobile charting fits all four quadrants without horizontal panning
- **WHEN** a doctor opens `/dental/consultation` on a `390x844` viewport
- **THEN** the Odontogram displays a toggleable `2x8` Quadrant Grid and sticky `Apply Condition` pill bar (`>=44px` touch targets) with zero horizontal overflow

### Requirement: Neutral Medical Conditions selector default
The Patient Profile Medical Conditions selector SHALL default to an empty `"Select condition..."` placeholder option so no medical condition (such as `Diabetes Mellitus (Type 2)`) is pre-selected by default.

#### Scenario: Healthy patient chart does not pre-select Diabetes
- **WHEN** a doctor opens a patient profile with no recorded medical conditions
- **THEN** the Medical Conditions dropdown shows `"Select condition..."` and requires an explicit selection before adding a condition

### Requirement: Prescription ergonomics, FDI reference, and override transparency
Both Rx workspaces SHALL offer a `Copy Last Visit Rx` action, common dental quick chips alongside free-text entry, an optional documented override reason on drug-allergy warnings, and doctor name/qualification/registration details on `Print Rx`. Odontogram views SHALL include an FDI notation reference tooltip.

#### Scenario: Documented override preserves safety transparency
- **WHEN** a doctor overrides a drug-allergy warning in Rx
- **THEN** the confirmation captures an optional documented override reason without hiding the active alert or suppressing warnings on future visits

### Requirement: Above-the-fold Odontogram and numbered Consultation tabs
On revisiting patients or shorter laptop/mobile viewports, the Consultation Exam summary card SHALL auto-collapse (while keeping active allergy alerts visible and unsaved errors exposed) so the 32-tooth Odontogram renders above the fold. Consultation tabs SHALL display numbered Goal-Gradient step labels (`1. Exam` through `5. Preview`) accessible via `Alt+1..7`.

#### Scenario: Charting workflow meets click budget on laptop
- **WHEN** a doctor starts a consultation for a returning patient, charts a tooth condition, auto-saves, prescribes via quick chip, and completes
- **THEN** the Odontogram appears above the fold, numbered tabs advance cleanly with `Alt+1..7`, and the full flow finishes in at most `7` clicks (down from `11`)

### Requirement: Calm chairside completion with Undo and Peak-End next-step bar
Applying a tooth condition SHALL provide an immediate `Undo` toast (`6–8s`). Clicking `Complete Consultation` SHALL avoid a blocking confirmation modal by completing calmly and presenting a Peak-End next-step bar (`Print Rx`, `Create Invoice / Receipt`, `WhatsApp Follow-Up`, and `Undo`) while keeping chairside alerts high-contrast and free of flashing distractions.

#### Scenario: Doctor completes consultation without modal interruption
- **WHEN** a doctor clicks `Complete Consultation` in a calm chairside session
- **THEN** consultation finishes without a blocking modal, displays an inline next-step action bar (`Print Rx`, `Receipt`, `WhatsApp`), and offers an Undo option for `6–8` seconds
