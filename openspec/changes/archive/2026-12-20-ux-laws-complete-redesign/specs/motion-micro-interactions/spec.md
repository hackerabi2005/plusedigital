# Spec Delta: Motion Micro-Interactions

## MODIFIED Requirements

### Requirement: Hold to confirm destructive actions
In the shared confirmation dialog, the destructive confirm button SHALL require a continuous hold of 1.2 seconds (pointer press, or Space/Enter held) with a visible fill showing progress. Releasing early SHALL reset the fill quickly and not perform the action. Cancel and Escape SHALL keep working.

#### Scenario: Completed hold deletes
- **WHEN** a doctor presses and holds "Delete" in an irreversible delete confirmation (such as Patient Delete, Void/Delete Invoice, or Admin Delete Doctor) for 1.2 seconds
- **THEN** the fill completes and the deletion proceeds with exact concrete impact summary stated beforehand, even under `prefers-reduced-motion: reduce`

#### Scenario: Early release cancels
- **WHEN** the doctor releases the button before the fill completes
- **THEN** the fill springs back and nothing is deleted

#### Scenario: Keyboard and screen reader hold
- **WHEN** a keyboard user focuses the destructive button
- **THEN** its accessible description says "Press and hold to confirm", and holding Space or Enter completes the action

#### Scenario: Reversible edits execute with Undo toast instead of hold modal
- **WHEN** a user cancels an appointment, deactivates a patient, removes an Rx/condition row, deletes an expense/inventory entry, or completes a consultation
- **THEN** the system executes immediately with a `6–8s` Undo toast instead of blocking behind a 1.2-second hold modal

### Requirement: Gliding tab pill
Tab groups (`role="tablist"`), including the Dashboard Appointments / Check Ins tabs, Appointment Slots filter, Patient Detail, Lab, Reports, and Consultation tabs, SHALL show a single glass pill behind the active tab that slides and resizes to the newly selected tab. Tab semantics (`aria-selected`, arrow-key navigation) SHALL remain unchanged.

#### Scenario: Switch tab
- **WHEN** a doctor selects "Check Ins" on the Dashboard
- **THEN** the pill glides from "Appointments" to "Check Ins" and matches its width

#### Scenario: Resize keeps pill aligned
- **WHEN** the viewport is resized while a tab is active
- **THEN** the pill stays aligned with the active tab

#### Scenario: Post-swap initialization never shows double-active tabs
- **WHEN** the Dashboard loads or refreshes via partial swap during the `Afternoon` window
- **THEN** the pill mounts synchronously behind `Afternoon` (`aria-selected="true"` taking priority over `.active`/`.is-active`) without lingering on `All` while `Afternoon` displays teal active text

## REMOVED Requirements

### Requirement: Velocity tilt tiles
**Reason**: Pointer-driven rotational wobble on dense Dashboard day tiles and appointment slot chips introduces unnecessary visual distraction and cognitive load during rapid clinical triage.
**Migration**: Day tiles and appointment slot chips remain flat and steady with crisp hover and keyboard focus indicators; no user action changes are required.

## ADDED Requirements

### Requirement: Steady schedule tiles during pointer sweeps
Dashboard 7-day strip tiles and appointment slot chips SHALL remain flat without rotational velocity tilt during pointer sweeps so clinicians can scan dense schedules calmly.

#### Scenario: Sweeping across appointment slots keeps tiles steady
- **WHEN** a mouse pointer sweeps quickly across the Dashboard 7-day strip or appointment slot grid
- **THEN** tiles remain flat and steady without rotational wobble while clear hover and focus rings indicate the target slot

### Requirement: Reversible action Undo toast with Ctrl+Z support
The shared toast notification SHALL support an optional `Undo` action button displayed for `6–8` seconds with a polite live region announcement (`aria-live="polite"`) and `Ctrl+Z` keyboard shortcut support when focus is outside editable fields.

#### Scenario: User undoes a reversible deletion or move
- **WHEN** a user cancels an appointment, removes an expense or inventory record, applies a tooth condition, or drags a Calendar appointment and clicks `Undo` (or presses `Ctrl+Z`) within `6–8` seconds
- **THEN** the previous state is restored cleanly and confirmed via polite screen-reader announcement

#### Scenario: Reduced motion keeps Undo toast instant and clear
- **WHEN** `prefers-reduced-motion: reduce` is enabled and a reversible action triggers an Undo toast
- **THEN** the toast appears and dismisses immediately without sliding transitions while preserving the full `6–8` second undo window

### Requirement: Brief state feedback without artificial delays
Submit feedback transitions (`uiMotion.process` spinner-to-check or error shake) and skeleton-to-content handoffs SHALL complete briskly (`<=260ms`) and SHALL never inject artificial wait delays onto instant local or client-side operations. Per-doctor `localStorage` patient pin isolation SHALL remain intact across motion updates.

#### Scenario: Pinned patients remain isolated per doctor across updates
- **WHEN** Doctor A pins a patient via the liquid heart button and Doctor B signs in on the same browser
- **THEN** Doctor A retains the pin while Doctor B does not see it, and local pin toggles execute immediately without synthetic delay

### Requirement: Strict hold-to-confirm scoping for irreversible deletions
The `1.2s` hold-to-confirm safeguard SHALL remain active under `prefers-reduced-motion: reduce` and SHALL cover every irreversible permanent deletion (Patient Delete, Clear Data, Void/Delete Invoice, and Admin Delete Doctor).

#### Scenario: Admin Delete Doctor cannot happen in a single click
- **WHEN** an admin triggers permanent deletion of a doctor account on `/admin/doctors`
- **THEN** the dialog displays concrete impact counts and requires a continuous `1.2s` hold before deleting
