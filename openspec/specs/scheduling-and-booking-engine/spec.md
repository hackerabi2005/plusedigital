# Scheduling and Booking Engine Specification

## Purpose

Provide a single clinic-timings-driven scheduling and booking engine with consistent date-time formatting, a compact single-picker booking modal, and Doctor/Date-filtered Calendar and Appointments workflows.

## Requirements

### Requirement: Clinic-timings-driven slot generation and canonical time buckets
The system SHALL generate slots and validate booking times server-side from tenant Settings `Appointment Timings` (zero hardcoded `09:00 AM–08:30 PM` bounds), hydrate timings across all pages, and bucket slots into `Morning` (`<12:00 PM`), `Afternoon` (`12:00–4:59 PM`), and `Evening` (`>=5:00 PM`). After-hours/walk-in bookings SHALL show a non-blocking warning and record an audit log entry.

#### Scenario: Noon slots group under Afternoon and midday breaks are respected
- **WHEN** a clinic configures Mon–Sat timings as `09:00 AM–01:00 PM` and `04:00 PM–08:30 PM` with `15 Mins` slots
- **THEN** `12:00 PM` through `12:45 PM` appear under `Afternoon` (not `Morning`), bookable slots between `01:00 PM` and `03:59 PM` are omitted, and Sunday reflects its configured half-day hours and interval

#### Scenario: Custom early/late clinic hours are accepted server-side from any page
- **WHEN** a clinic configures timings starting at `08:00 AM` or ending at `09:30 PM` and books an `08:00 AM` or `09:00 PM` slot from `/home/search` or `/patient/detail`
- **THEN** the booking modal hydrates the clinic's live timings and server validation accepts the slot without a hardcoded `09:00 AM–08:30 PM` error

#### Scenario: After-hours walk-in warns without blocking and logs an audit event
- **WHEN** a doctor books an after-hours or walk-in appointment outside the configured clinic timings
- **THEN** the UI displays a calm non-blocking after-hours notice, allows saving the override, and records an audit event capturing the tenant, user, date, and overridden slot time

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
The Book Appointment modal SHALL present a single Date + Time + Duration picker with smart defaults and collapsed `More` fields fitting cleanly at `1440×900` and `1280×720`. Changing the Date SHALL rebuild Time `<select>` options from that date's clinic slots, submitting a unique existing-patient query SHALL auto-resolve cleanly, and modal styling SHALL match Add Patient.

#### Scenario: Booking an appointment at 1280x720 shows all controls cleanly
- **WHEN** a doctor opens `Book Appointment` from Dashboard, Calendar, or Appointments on a `1280×720` laptop viewport
- **THEN** Date, Time, Duration, Patient, and Treatment fields are all fully visible and accessible without overlapping behind the `Cancel` / `Save Appointment` footer

#### Scenario: Changing booking date rebuilds available clinic time options
- **WHEN** a receptionist changes the Date inside `Book Appointment` from a Sunday half-day (or closed day) to Monday
- **THEN** the Time dropdown rebuilds its `<option>` list from Monday's configured clinic slots and selects the first open slot when the previous time is unavailable

#### Scenario: Unique existing-patient query resolves cleanly on submit
- **WHEN** a receptionist types an existing patient's name (e.g., `"JJ"`) that uniquely matches one clinic patient and clicks `Save Appointment` without clicking the autocomplete row
- **THEN** the booking resolves that patient cleanly instead of rejecting with a missing-patient error

### Requirement: Doctor and Date filtering across Calendar and Appointments queue
Calendar (`/calendar/index`) SHALL provide Doctor/Branch filters and an inline date jump in one compact toolbar. Appointments (`/home/appointmentlist`) SHALL provide Date/Doctor filters, 5 queue stages, direct next-stage actions, and priority ordering (`In Chair` → `Checked In` → `Confirmed`/`Scheduled` → `Completed`/`No-Show`/`Cancelled`, then chronological) pinning checked-in patients at the top with 1-click `Consult`.

#### Scenario: Receptionist filters tomorrow's queue for a specific doctor
- **WHEN** a user opens `/home/appointmentlist` and selects Tomorrow and a specific doctor
- **THEN** the queue updates to that date and doctor, status pills display live counts for the filtered set, and no duplicate `+ Book Appointment` CTA appears in the empty state

#### Scenario: Checking in a patient keeps them pinned at the top of the queue
- **WHEN** a receptionist checks in a later-slot appointment on `/home/appointmentlist`
- **THEN** the `Checked In` (or `In Chair`) patient stays pinned above unarrived `Confirmed`/`Scheduled` appointments with a direct 1-click `Consult` action instead of dropping below booked entries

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
Dashboard `Book Next` SHALL preview the next open slot and open an anchored Quick-Book popover with pre-focused patient search, an inline `Walk-in` toggle accepting valid 10-digit mobiles normalized with the clinic dial code, and fallback times clamped to the next valid clinic slot, while meeting click budgets and preserving the `15000ms` Dashboard sync poll.

#### Scenario: Booking next open slot for an existing patient meets click budget
- **WHEN** a doctor clicks `Book Next · <Day Time>`, searches/selects an existing patient, and confirms
- **THEN** the appointment is booked in at most `3` clicks (down from `5`) and the `15000ms` background poll remains active without clearing in-progress input

#### Scenario: Booking next open slot for a walk-in avoids modal-on-modal
- **WHEN** a receptionist clicks `Book Next · <Day Time>` or `Book Appointment`, toggles `Walk-in`, enters a full name and a valid 10-digit mobile (such as `1111111111` or `1234567890`), and saves
- **THEN** the walk-in appointment completes inline in at most `3–4` clicks (down from `7–8`) without opening a stacked second modal or failing with a false `"First name is required. Enter a valid 10-digit mobile number."` error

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
