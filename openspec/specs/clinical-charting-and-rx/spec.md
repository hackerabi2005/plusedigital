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
Both Rx workspaces SHALL offer one canonical `Copy Last Visit Rx` action, dental quick chips, optional documented allergy override reasons, and doctor credentials on `Print Rx`. Consultation's `Medical Conditions` modal SHALL offer 1-click alert chips without a redundant summary table. Odontogram views SHALL include an FDI reference tooltip.

#### Scenario: Documented override preserves safety transparency
- **WHEN** a doctor overrides a drug-allergy warning in Rx
- **THEN** the confirmation captures an optional documented override reason without hiding the active alert or suppressing warnings on future visits

#### Scenario: Rx shows a single copy-previous button and Consultation Medical Conditions offers quick alert chips
- **WHEN** a doctor opens Consultation Rx or clicks `Medical Conditions` from the consultation header
- **THEN** Rx displays one `Copy Last Visit Rx` control (no duplicate `Repeat Last Rx`), and the Medical Conditions modal provides 1-click alert chips without a duplicate `FIELD / VALUE` table below the form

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

### Requirement: Compact Visit Cart line-item cards and single-open accordion
Inside the Dental Consultation Visit Cart rail, recorded procedures and prescriptions SHALL render as compact stacked line-item cards without horizontal scrolling inside the `380–520px` rail, and Visit Cart accordions SHALL default to one active section expanded at a time. On `<=1199px`, the floating `Visit Cart` trigger SHALL NOT overlap odontogram teeth, and the Follow-Up calendar button SHALL align flush with its input.

#### Scenario: Doctor views recorded procedures and prescriptions inside the narrow Visit Cart
- **WHEN** a doctor adds procedures and prescriptions and opens the Visit Cart at `1280×800` or `862×722`
- **THEN** each item renders as a readable stacked card (tooth/dosage badge, item name, net amount, inline `Edit`/`Delete`) with zero horizontal clipping

#### Scenario: Opening a Visit Cart section keeps vertical scroll calm
- **WHEN** a doctor opens Dental Consultation or expands a Visit Cart section (`Procedures`, `Rx`, or `Billing`)
- **THEN** only one Visit Cart section is expanded at a time (expanding another collapses sibling sections cleanly), keeping totals and action buttons immediately reachable

#### Scenario: Floating Visit Cart trigger never obscures odontogram teeth on tablet or mobile
- **WHEN** a doctor views the Odontogram on `/dental/consultation` at `900×800` or `390×844`
- **THEN** the `Visit Cart` trigger button does not overlap tooth `#28`, `#44`, `#45`, or any interactive tooth card, and all teeth remain unobstructed and tappable

#### Scenario: Follow-Up date calendar button aligns cleanly on tablet consultation
- **WHEN** a doctor views the Follow-Up date input group on `/dental/consultation` at `900×800`
- **THEN** the adjacent calendar picker button matches the height and vertical alignment of the `DD/MM/YYYY` Follow-Up input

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
