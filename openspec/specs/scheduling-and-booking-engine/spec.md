# Scheduling and Booking Engine Specification

## Purpose

Provide a single clinic-timings-driven scheduling and booking engine with consistent date-time formatting, a compact single-picker booking modal, and Doctor/Date-filtered Calendar and Appointments workflows.

## Requirements

### Requirement: Clinic-timings-driven slot generation and canonical time buckets
The system SHALL generate appointment slots on the Dashboard, Book Appointment modal, and Calendar from the clinic's configured `Appointment Timings` (respecting working hours, midday breaks, Sunday half-day/closed rules, and slot duration) and group slots into canonical periods: `Morning` (`< 12:00 PM`), `Afternoon` (`12:00 PM` to `4:59 PM`), and `Evening` (`>= 5:00 PM`).

#### Scenario: Noon slots group under Afternoon and midday breaks are respected
- **WHEN** a clinic configures Mon–Sat timings as `09:00 AM–01:00 PM` and `04:00 PM–08:30 PM` with `15 Mins` slots
- **THEN** `12:00 PM` through `12:45 PM` appear under `Afternoon` (not `Morning`), bookable slots between `01:00 PM` and `03:59 PM` are omitted, and Sunday reflects its configured half-day hours and interval

#### Scenario: Blocked slots and clinic timings govern next-available rollover
- **WHEN** a clinic blocks a slot window or configures custom branch timings and searches for the next open slot
- **THEN** the system excludes blocked slots from bookable results and rolls over using the configured clinic timings instead of falling back to default hours

### Requirement: Canonical global time and date formatting
The system SHALL format times consistently in 12-hour `hh:mm AM/PM` format (uppercase `AM`/`PM`) across Dashboard headers, slot chips, Calendar axis labels, modals, and Account timestamps, and format dates consistently as `DD MMM YYYY` for display and `DD/MM/YYYY` for canonical date entry across all modules, while normalizing flexible user-entered date formats before validation.

#### Scenario: Time and date formats match across Dashboard, Calendar, Reports, and Account
- **WHEN** a doctor navigates between Dashboard, Calendar, Reports (`Patient` and `Billing & Financial`), and Account & Backup
- **THEN** every time display uses `hh:mm AM/PM` (no mixed `13:00–16:45`, `8am`, or `02:40 pm IST`) and every date input displays canonical `DD/MM/YYYY` formatting without US `mm/dd/yyyy` mismatches

#### Scenario: Flexible date entry normalizes cleanly
- **WHEN** a user enters `23 dec`, `2026-12-23`, or `today` into a booking or date-jump field
- **THEN** the system normalizes it to canonical `DD/MM/YYYY` display and validates strictly server-side before saving, echoing the parsed date when input is ambiguous

### Requirement: Compact single-picker Book Appointment modal
The Book Appointment modal SHALL present a single clean Date + Time Slot/Dropdown + Duration selector (without simultaneous redundant text input, scroll wheel, and full slot wall) with smart defaults (next open slot, most recent branch, default `Consultation` duration) and optional secondary fields collapsed behind a `More` section so the entire form—including Patient selection and Treatment—fits cleanly above the modal footer at `1440×900` and `1280×720` with zero clipped controls.

#### Scenario: Booking an appointment at 1280x720 shows all controls cleanly
- **WHEN** a doctor opens `Book Appointment` from Dashboard, Calendar, or Appointments on a `1280×720` laptop viewport
- **THEN** Date, Time, Duration, Patient, and Treatment fields are all fully visible and accessible without overlapping behind the `Cancel` / `Save Appointment` footer

### Requirement: Doctor and Date filtering across Calendar and Appointments queue
Calendar (`/calendar/index`) SHALL provide Doctor and Branch filters plus an inline date-jump control in one compact toolbar without wrapped `+ Book` orphans, and Appointments (`/home/appointmentlist`) SHALL provide Date/Doctor filters, 5 live queue status stages, and a direct progressive next-stage action on each active row.

#### Scenario: Receptionist filters tomorrow's queue for a specific doctor
- **WHEN** a user opens `/home/appointmentlist` and selects Tomorrow and a specific doctor
- **THEN** the queue updates to that date and doctor, status pills display live counts for the filtered set, and no duplicate `+ Book Appointment` CTA appears in the empty state

#### Scenario: Inline Calendar date jump avoids modal friction
- **WHEN** a user jumps to another date from `/calendar/index`
- **THEN** an inline date-jump pill navigates directly to that date without opening a separate `Go to Date` modal dialog

#### Scenario: Front desk progresses an appointment through stages in single taps
- **WHEN** a receptionist views a `Confirmed` or `In Chair` appointment in `/home/appointmentlist`
- **THEN** the row displays the next direct stage button (`Check In` or `Mark Completed`) upfront while secondary actions (`Reschedule`, `No-Show`, `Cancel`) stay inside the `More` menu

### Requirement: Non-bookable break-gap divider in split session windows
When a session period spans non-contiguous clinic operating windows separated by a break or closed interval, the system SHALL render a non-bookable visual divider showing the exact break range between the windows while keeping all break-window slots omitted and reporting accurate per-window headers.

#### Scenario: Afternoon split window shows lunch break divider
- **WHEN** clinic timings are `09:00 AM–01:00 PM` and `04:00 PM–08:30 PM` and the doctor views `Afternoon`
- **THEN** bookable slots between `01:00 PM` and `03:59 PM` remain omitted, a non-clickable dashed divider labeled `Break · 01:00 PM–04:00 PM` separates `12:45 PM` from `04:00 PM`, and the header accurately reflects the split windows

### Requirement: Day-strip availability density indicators and Next Open highlight
Each day tile in the Dashboard 7-day strip SHALL display a compact open/booked count, a proportional fill micro-bar reflecting actual slot utilization, a `Today` anchor indicator for the current date, and a `Closed` badge on closed days. Across the slot grid, ONLY the single earliest open slot SHALL carry the distinct `Next Open` highlight.

#### Scenario: Doctor scans availability across the week at a glance
- **WHEN** a doctor views the Dashboard 7-day strip on `1440×900` or `1280×720`
- **THEN** each day tile displays its open/booked density count, utilization micro-bar, and `Today` or `Closed` indicator without clipping, and on `<=640px` mobile the strip reveals a partial peek of the 4th card

#### Scenario: Single Next Open slot avoids visual noise
- **WHEN** multiple open slots are visible on the selected day
- **THEN** exactly one earliest available slot displays the `Next Open` ring/dot accent while sibling open slots remain visually calm and unaccented

#### Scenario: Closed or empty day provides honest recovery prompt
- **WHEN** the doctor selects a closed day or a day with zero remaining open slots
- **THEN** the empty state states the reason calmly without fake urgency badges and provides a 1-click action to jump to the next open day

### Requirement: Inline Quick-Book popover and booking click-rate budgets
The Dashboard `Book Next` CTA SHALL preview the exact next open day and time before clicking and open an anchored inline Quick-Book popover with pre-focused patient search, an inline `Walk-in` toggle (eliminating modal-on-modal registration), and smart defaults. Core booking flows SHALL satisfy strict click-rate budgets while preserving the `15000ms` visible-tab Dashboard sync poll.

#### Scenario: Booking next open slot for an existing patient meets click budget
- **WHEN** a doctor clicks `Book Next · <Day Time>`, searches/selects an existing patient, and confirms
- **THEN** the appointment is booked in at most `3` clicks (down from `5`) and the `15000ms` background poll remains active without clearing in-progress input

#### Scenario: Booking next open slot for a walk-in avoids modal-on-modal
- **WHEN** a receptionist clicks `Book Next · <Day Time>`, toggles `Walk-in`, enters name and phone, and saves
- **THEN** the walk-in appointment completes inline in at most `3–4` clicks (down from `7–8`) without opening a stacked second modal

### Requirement: Direct booked-slot popover actions and optimistic reschedule Undo
Clicking a booked appointment slot SHALL open a compact popover scoped to the active branch (`locationId`) displaying at most 3 primary visit actions (`Check In`, `Cancel`, `WhatsApp`) plus branch name context. Calendar drag-drop reschedules and reversible appointment cancellations SHALL apply optimistically with a `6–8s` Undo toast (rolling back on server failure).

#### Scenario: Check-in from Dashboard slot grid takes at most 2 clicks
- **WHEN** a doctor clicks a booked slot on the Dashboard and selects `Check In`
- **THEN** the popover displays the appointment's branch context, transitions status in at most `2` clicks (down from `4`), and never exposes another branch's appointment details

#### Scenario: Rescheduling on Calendar supports instant Undo
- **WHEN** a doctor drags an appointment to a new time slot on `/calendar/index`
- **THEN** the move reflects immediately with an Undo toast lasting `6–8s`, clicking `Undo` (or `Ctrl+Z`) restores the original slot in `1` click, and a failed server write rolls back with a calm error message

### Requirement: Self-conflict-free Edit Appointment modal and deduplicated branch filters
Clicking an existing appointment SHALL open `Edit Appointment` with a fully visible populated form body, exclude the edited `eventId` from slot conflict checks, label the dismiss action `Close`, dim the backdrop behind floating Quick Book overlays, and deduplicate branch options across all branch `<select>` filters.

#### Scenario: Doctor edits a booked appointment on Calendar without self-conflict
- **WHEN** a doctor clicks an existing `09:00 AM` appointment on `/calendar/index`
- **THEN** the `Edit Appointment` modal renders all populated fields visibly, does not warn `"09:00 AM is already booked"` against itself, and labels footer actions clearly (`Cancel Appointment`, `Close`, `Update Appointment`)

#### Scenario: Branch filter dropdowns never show duplicate branch names
- **WHEN** a clinic configures multiple branches and opens Dashboard, Calendar, Reports, or Patient Directory
- **THEN** each branch appears strictly once in every branch `<select>` dropdown
