# Spec Delta

## MODIFIED Requirements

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

### Requirement: Inline Quick-Book popover and booking click-rate budgets
Dashboard `Book Next` SHALL preview the next open slot and open an anchored Quick-Book popover with pre-focused patient search, an inline `Walk-in` toggle accepting valid 10-digit mobiles normalized with the clinic dial code, and fallback times clamped to the next valid clinic slot, while meeting click budgets and preserving the `15000ms` Dashboard sync poll.

#### Scenario: Booking next open slot for an existing patient meets click budget
- **WHEN** a doctor clicks `Book Next · <Day Time>`, searches/selects an existing patient, and confirms
- **THEN** the appointment is booked in at most `3` clicks (down from `5`) and the `15000ms` background poll remains active without clearing in-progress input

#### Scenario: Booking next open slot for a walk-in avoids modal-on-modal
- **WHEN** a receptionist clicks `Book Next · <Day Time>` or `Book Appointment`, toggles `Walk-in`, enters a full name and a valid 10-digit mobile (such as `1111111111` or `1234567890`), and saves
- **THEN** the walk-in appointment completes inline in at most `3–4` clicks (down from `7–8`) without opening a stacked second modal or failing with a false `"First name is required. Enter a valid 10-digit mobile number."` error
