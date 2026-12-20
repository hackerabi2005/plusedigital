# Spec Delta

## MODIFIED Requirements

### Requirement: Reliable Odontogram artwork, Tab 1 exam capture, and mobile Quadrant Grid
The Dental Consultation Odontogram (`dc_section1`) SHALL render all 32 permanent/20 primary tooth illustrations reliably with full-card selection and one non-overlapping FDI label per tooth, capture exam fields in auto-saving multi-line `<textarea>` inputs that persist before `Save & Continue` or `Complete Consultation`, apply condition colors with per-row delete, support Tab 2 Procedure `Edit`/`Delete`, and offer a `2x8` mobile Quadrant Grid.

#### Scenario: Initial load renders every tooth illustration without blank cards
- **WHEN** a doctor opens `/dental/consultation`
- **THEN** all visible tooth cards render complete tooth SVG artwork immediately with no blank white cards

#### Scenario: Lower Arch teeth display a single clean FDI number with zero overlap
- **WHEN** a doctor opens `/dental/consultation` on Desktop (`1440×900`), Laptop (`1280×720`), or Tablet (`768×1024`)
- **THEN** every tooth tile (`18`–`28` and `48`–`38`) displays its FDI number once with no checkbox colliding over the number, and clicking the tooth card toggles selection cleanly

#### Scenario: Consultation exam notes are never lost on Save & Continue or Complete
- **WHEN** a doctor types multi-line findings in `Chief Complaint` or `Diagnosis` and clicks `Save & Continue to Procedures` or `Complete Consultation`
- **THEN** the exam notes are saved automatically before advancing or completing (with a visible saved indicator) so zero clinical text is dropped

#### Scenario: Mobile charting fits all four quadrants without horizontal panning
- **WHEN** a doctor opens `/dental/consultation` on a `390x844` viewport
- **THEN** the Odontogram displays a toggleable `2x8` Quadrant Grid and sticky `Apply Condition` pill bar with zero horizontal overflow

## ADDED Requirements

### Requirement: Neutral Medical Conditions selector default
The Patient Profile Medical Conditions selector SHALL default to an empty `"Select condition..."` placeholder option so no medical condition (such as `Diabetes Mellitus (Type 2)`) is pre-selected by default.

#### Scenario: Healthy patient chart does not pre-select Diabetes
- **WHEN** a doctor opens a patient profile with no recorded medical conditions
- **THEN** the Medical Conditions dropdown shows `"Select condition..."` and requires an explicit selection before adding a condition
