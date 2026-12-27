# Clinical Charting and Rx Specification

## Purpose

Deliver parity-complete Prescription management with allergy safety and non-prefilled quick chips alongside reliable, mobile-friendly Odontogram charting and clinical examination capture.

## Requirements

### Requirement: Unified Prescription workspace with allergy safety and Print Rx
Patient Detail `Prescriptions (Rx)` and Consultation Tab 3 SHALL provide parity capabilities (autocomplete, `Edit`/`Delete`, `Package Remedies`, `Print Rx`, `Drug Allergy Warning`, neutral placeholders, and 1-tap dosage/duration chips). `Print Rx` SHALL render the shared clinic letterhead (with logo when configured) and hide sticky consultation chrome in print output so patient names never overlap.

#### Scenario: Prescribing with an active Penicillin allergy triggers safety confirmation without misleading hints
- **WHEN** a doctor opens Rx for a patient with a Penicillin allergy
- **THEN** the medicine field displays a neutral placeholder (`"Search or type medicine name"`), dosage/duration inputs remain unprefilled until clicked via quick-fill chips or typed, and submitting a conflicting medicine triggers a calm, high-contrast (`>=4.5:1`) confirmation dialog across both Patient Detail and Consultation

#### Scenario: Doctor edits or prints a prescribed medicine in Consultation
- **WHEN** a doctor adds medicines in Consultation Tab 3
- **THEN** each row provides `Edit` and `Delete` controls and the workspace provides a `Print Rx` action and `Package Remedies` quick-apply

#### Scenario: Doctor copies previous Rx or uses dental quick chips
- **WHEN** a doctor clicks `Copy Last Visit Rx` or taps a common dental Rx quick chip in Rx
- **THEN** medicine details populate for clinician review without prefilled dummy values, doctor credentials render on `Print Rx`, and reversible row removals provide an `Undo` toast

#### Scenario: Print Rx renders clinic letterhead cleanly with zero patient-name overlap
- **WHEN** a doctor triggers `Print Rx` from Consultation Preview or the Rx workspace
- **THEN** sticky consultation headers, bottom bars, and floating controls are hidden in `@media print`, the patient's name and demographics render without overlapping any header text, and the shared clinic letterhead displays the clinic logo (when configured) alongside clinic and doctor credentials

### Requirement: Reliable Odontogram artwork, Tab 1 exam capture, and mobile Quadrant Grid
The Odontogram (`dc_section1`) SHALL render enlarged (~1.8×) permanent/primary tooth artwork with baked-in SVG numbers cropped out, one crisp FDI label and descriptive accessible name per tooth, balanced margins without left-edge crowding or excessive gaps, auto-saving exam textareas, condition colors with delete, Procedure `Edit`/`Delete`, and a `2x8` mobile Quadrant Grid.

#### Scenario: Initial load renders every tooth illustration without blank cards
- **WHEN** a doctor opens `/dental/consultation`
- **THEN** all visible tooth cards render enlarged, complete tooth SVG artwork immediately using current synchronized SVG asset versions with no blank white cards, left-edge crowding, or excessive vertical gaps

#### Scenario: Lower Arch teeth display a single clean FDI number with zero overlap
- **WHEN** a doctor opens `/dental/consultation` on Desktop (`1440×900`), Laptop (`1280×720`), or Tablet (`768×1024`)
- **THEN** every tooth tile (`18`–`28` and `48`–`38`) displays its FDI number strictly once (zero duplicate number inside the SVG artwork), exposes a descriptive accessible name (e.g., `"Tooth 16 — Upper Right First Molar"`), and toggles selection cleanly on click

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
Both Rx workspaces SHALL offer one `Copy Last Visit Rx` action, dental quick chips, optional allergy override reasons, and doctor credentials on `Print Rx`. Consultation's `Medical History & Allergies` modal SHALL focus on systemic alerts with 1-click chips without non-clinical `"Save Information"` demographics or summary tables, Vitals SHALL hide empty-state boxes, and Odontogram views SHALL include an FDI tooltip.

#### Scenario: Documented override preserves safety transparency
- **WHEN** a doctor overrides a drug-allergy warning in Rx
- **THEN** the confirmation captures an optional documented override reason without hiding the active alert or suppressing warnings on future visits

#### Scenario: Rx shows a single copy-previous button and Consultation Medical Conditions offers quick alert chips
- **WHEN** a doctor opens Consultation Rx or clicks `Medical History & Allergies` or `Vitals` from the consultation header
- **THEN** Rx displays one `Copy Last Visit Rx` control (no duplicate `Repeat Last Rx`), `Medical History & Allergies` provides 1-click alert chips without a generic `"Save Information"` demographic box or duplicate `FIELD / VALUE` table, and an empty `Vitals` modal omits any tall empty-state table box

### Requirement: Above-the-fold Odontogram and numbered Consultation tabs
Consultation SHALL render a compact sticky patient bar and full-width tabs (`Odontogram`, `Procedures`, `Rx`, `Billing`, `Preview`, `History`, `X-Rays`, accessible via `Alt+1..7`) without a `"Click to toggle"` collapse box. On `>=1200px`, `Tooth Conditions` and `Clinical Exam & Patient Notes` SHALL render side-by-side above the fold; below `1200px`, they SHALL stack cleanly.

#### Scenario: Charting workflow meets click budget on laptop
- **WHEN** a doctor opens `/dental/consultation` on desktop (`>=1200px`) or smaller viewports (`<1200px`), charts a tooth condition, auto-saves, prescribes via quick chip, and completes
- **THEN** `>=1200px` renders `Tooth Conditions` beside `Clinical Exam & Patient Notes` with the Odontogram above the fold and no `"Click to toggle"` box, `<1200px` stacks cleanly, full-width tabs advance via click or `Alt+1..7`, and the full flow finishes in at most `7` clicks

### Requirement: Calm chairside completion with Undo and Peak-End next-step bar
Applying a tooth condition SHALL provide an immediate `Undo` toast (`6–8s`). Clicking `Complete Consultation` SHALL avoid a blocking confirmation modal by completing calmly and presenting a Peak-End next-step bar (`Print Rx`, `Create Invoice / Receipt`, `WhatsApp Follow-Up`, and `Undo`) while keeping chairside alerts high-contrast and free of flashing distractions.

#### Scenario: Doctor completes consultation without modal interruption
- **WHEN** a doctor clicks `Complete Consultation` in a calm chairside session
- **THEN** consultation finishes without a blocking modal, displays an inline next-step action bar (`Print Rx`, `Receipt`, `WhatsApp`), and offers an Undo option for `6–8` seconds

### Requirement: Interactive Odontogram condition bar, encounter History, and mobile sticky patient bar
Dental Consultation SHALL use three distinct section labels—`Tooth Conditions`, `Clinical Exam & Patient Notes`, and `Medical History & Allergies`—place color-coded condition chips directly beneath the Odontogram, display each FDI number once, provide visible `Upper Notes` feedback, group `History` by encounter date, and collapse the mobile (`<=767.98px`) patient header into a sticky single-row bar.

#### Scenario: Doctor applies a tooth condition immediately beneath the Odontogram
- **WHEN** a doctor clicks a tooth in `/dental/consultation` at `1280×800`
- **THEN** tooth charting is labeled `Tooth Conditions`, exam notes are labeled `Clinical Exam & Patient Notes`, systemic alerts are labeled `Medical History & Allergies`, interactive color-coded condition chips appear directly below the tooth chart, and every tooth displays one clean FDI number

#### Scenario: Doctor reviews encounter-grouped Consultation History
- **WHEN** a doctor opens the `History` tab in `/dental/consultation`
- **THEN** past visits are grouped by encounter date showing Chief Complaint/Diagnosis context alongside charted conditions, procedures, and prescriptions

#### Scenario: Mobile chairside header stays compact above the Odontogram
- **WHEN** a doctor opens `/dental/consultation` on a `390×844` mobile viewport
- **THEN** the patient summary renders as a compact sticky bar (Name, active allergy badge, quick toggle for full details) leaving the Odontogram visible above the fold

### Requirement: Full-width Consultation workspace with sticky tap-to-peek bottom bar
Consultation SHALL render every tab—including `Procedures`, `Rx`, and `Billing`—at full width with no narrow Visit Cart rail. A compact sticky bottom bar SHALL display procedure count, total/balance due, a tap-to-peek procedure summary sheet, and `Collect & Complete` navigating reliably to full-width `Billing` without clashing with mobile bottom navigation.

#### Scenario: Doctor peeks at procedures and jumps directly to full-width Billing
- **WHEN** a doctor charts procedures in Consultation and taps the sticky bottom bar summary or `Collect & Complete`
- **THEN** tapping the summary opens a compact peek sheet listing current procedures and totals, and clicking `Collect & Complete` (or `Billing`) activates the full-width `Billing` tab cleanly without stalling or opening a narrow overlay rail

#### Scenario: Mobile sticky bottom bar never clashes with mobile bottom navigation
- **WHEN** a doctor opens `/dental/consultation` on a `390×844` mobile viewport
- **THEN** the sticky Consultation bottom bar sits cleanly above the mobile bottom navigation menu without overlapping navigation controls or interactive odontogram teeth

### Requirement: Explicit Condition-to-Procedure pop-up with per-tooth pricing and role-gated cost
Charting a tooth condition SHALL NOT auto-open a pop-up on every click or on `Missing` (which records directly at ₹0/Nil). When explicitly triggered, the pop-up SHALL offer `Add to Procedures`, `Add to treatment plan`, and `Record Condition Only (Nil Cost)`, show explicit `unitPrice × toothCount = total` math with zero hidden `₹1,000` default, and keep cost read-only for users without price-override permission.

#### Scenario: Recording a Missing tooth does not interrupt with a pop-up
- **WHEN** a doctor selects teeth `18, 28` and clicks `Missing`
- **THEN** the `Missing` dental condition is recorded immediately at nil/`0` cost without opening the Procedure pop-up

#### Scenario: Doctor links a treatable condition to a Procedure or Treatment Plan with explicit per-tooth pricing
- **WHEN** a doctor selects 2 teeth (`12, 13`) and opens the Condition → Procedure pop-up for `Root Stump`
- **THEN** the modal displays `Add to Procedures`, `Add to treatment plan`, and `Record Condition Only (Nil Cost)`, shows explicit per-tooth calculation (`unitPrice × 2 = total`) using the fee catalog price (or an empty required input when unpriced, never a hidden `₹1,000` fallback), and saves the condition plus chosen procedure or treatment-plan entry

#### Scenario: Non-privileged staff see read-only procedure cost
- **WHEN** a user without price-override permission opens the Condition → Procedure pop-up
- **THEN** the unit cost and calculated total render read-only from the clinic fee catalog and cannot be edited by that user
