# Motion Micro-Interactions Specification

## Purpose

Defines the modern micro-interactions used across Dentagram - where each one appears, how it behaves, and how it stays usable by keyboard, screen-reader, touch, and reduced-motion users.

## Requirements

### Requirement: Motion preferences and input gating
All micro-interactions SHALL honor `prefers-reduced-motion: reduce` by replacing animation with an immediate state change. Pointer-following effects (magnetic button) SHALL run only on devices with hover and a fine pointer. No interaction SHALL remove or delay the underlying action beyond what its requirement states.

#### Scenario: Reduced motion
- **WHEN** reduced motion is requested and a doctor switches tabs, opens a modal, or submits a form
- **THEN** the new state appears without sliding, scaling, morphing, or tilting

#### Scenario: Touch device
- **WHEN** the app is used on a touch-only device
- **THEN** magnetic effects are not active and buttons and tiles behave normally

### Requirement: Toggle slash for password visibility
Password Show/Hide controls SHALL display an eye icon; when the password is visible the icon SHALL show no slash, and when hidden a diagonal slash SHALL draw across it. The control SHALL keep its accessible name and pressed state in sync.

#### Scenario: Reveal password
- **WHEN** a visitor activates the password toggle on the Login page
- **THEN** the password becomes visible, the slash animates out, and the control's label reads "Hide password" with `aria-pressed="true"`

#### Scenario: Hide password
- **WHEN** the visitor activates the toggle again
- **THEN** the password is masked, the slash draws back in, and the label reads "Show password"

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

### Requirement: Magnetic primary buttons
The Login Sign In button and the Dashboard Book Next Slot and New Patient buttons SHALL shift slightly toward the pointer while it hovers over them (at most 6px) and SHALL spring back when the pointer leaves. The click target and click behavior SHALL not change.

#### Scenario: Pointer pulls the button
- **WHEN** a mouse pointer moves over the Sign In button
- **THEN** the button translates up to 6px toward the pointer and returns to rest on pointer leave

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

### Requirement: Skeleton to content handoff
When content loaded in place replaces a loading skeleton, the skeleton SHALL fade out while the new content fades and rises in, with no layout jump larger than the content's own height change.

#### Scenario: Partial loads smoothly
- **WHEN** a dashboard panel or modal body finishes loading and replaces its skeleton
- **THEN** the skeleton cross-fades into the loaded content rather than disappearing instantly

### Requirement: Button to process feedback
Primary submit buttons (Login Sign In, Add Patient save, Book Appointment save) SHALL morph into a compact processing state with a spinner while the request is pending, then show a success check or an error shake before returning to idle. While processing, the button SHALL be non-repeatable and expose `aria-busy="true"`, and the outcome SHALL be announced to assistive technology.

#### Scenario: Successful submit
- **WHEN** a doctor submits the Add Patient form and the save succeeds
- **THEN** the button shows a spinner, then a check, and screen readers hear a success message

#### Scenario: Failed submit
- **WHEN** the request fails or validation rejects it
- **THEN** the button shakes, returns to its label, and the existing error message is shown

#### Scenario: Double submit blocked
- **WHEN** the doctor clicks the button again while it is processing
- **THEN** no second request is sent

### Requirement: Origin-aware modal windows
Modals SHALL open by scaling up from the position of the control that opened them and SHALL close by shrinking back toward that control; when there is no opener, they SHALL scale from the screen center. Focus handling SHALL stay as it is today.

#### Scenario: Open from button
- **WHEN** a doctor clicks "+ New Patient" in the header
- **THEN** the Add Patient modal grows from that button's position into place

#### Scenario: Close returns to origin
- **WHEN** the doctor presses Cancel or Escape
- **THEN** the modal shrinks back toward "+ New Patient" and focus returns to it

### Requirement: Expanding header search
On desktop, the header patient search SHALL rest as a compact glass pill and expand smoothly to full width when focused or opened with Ctrl+K, collapsing again on blur when empty. Search behavior and results SHALL be unchanged.

#### Scenario: Focus expands
- **WHEN** a doctor clicks the header search or presses Ctrl+K
- **THEN** the search field expands, gains focus, and shows results as typed

#### Scenario: Blur collapses when empty
- **WHEN** the field loses focus with no text
- **THEN** it collapses back to the compact pill

### Requirement: Liquid heart patient pin
Each row in Dashboard Recently Added Patients SHALL include a heart toggle that pins the patient. Pinning SHALL fill the heart with a liquid-rise animation; unpinning SHALL drain it. Pinned patients SHALL appear first in that list, persist across reloads on the same browser, and be scoped to the signed-in doctor.

#### Scenario: Pin a patient
- **WHEN** a doctor activates the heart on a patient row
- **THEN** the heart fills, `aria-pressed` becomes `true`, and the patient moves to the top of the list

#### Scenario: Persistence and isolation
- **WHEN** the doctor reloads the Dashboard, or a different doctor signs in on the same browser
- **THEN** the first doctor still sees the pin, and the other doctor does not see it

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

### Requirement: Instant visual pending feedback on async controls
Interactive controls and forms executing asynchronous requests (`.htmx-request` or `[aria-busy="true"]`) SHALL display immediate (`<16ms`) visual pending feedback and block duplicate pointer activation until the request settles.

#### Scenario: In-flight HTMX or async button shows pending state and blocks double-clicks
- **WHEN** a user triggers an async status update, inline edit save, or HTMX stock adjustment
- **THEN** the control immediately dims with a progress cursor and ignores duplicate clicks until the request completes or fails
