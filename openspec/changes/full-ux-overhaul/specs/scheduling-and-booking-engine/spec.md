# Spec Delta: Scheduling and Booking Engine

## ADDED Requirements

### Requirement: Self-conflict-free Edit Appointment modal and deduplicated branch filters
Clicking an existing appointment SHALL open `Edit Appointment` with a fully visible populated form body, exclude the edited `eventId` from slot conflict checks, label the dismiss action `Close`, dim the backdrop behind floating Quick Book overlays, and deduplicate branch options across all branch `<select>` filters.

#### Scenario: Doctor edits a booked appointment on Calendar without self-conflict
- **WHEN** a doctor clicks an existing `09:00 AM` appointment on `/calendar/index`
- **THEN** the `Edit Appointment` modal renders all populated fields visibly, does not warn `"09:00 AM is already booked"` against itself, and labels footer actions clearly (`Cancel Appointment`, `Close`, `Update Appointment`)

#### Scenario: Branch filter dropdowns never show duplicate branch names
- **WHEN** a clinic configures multiple branches and opens Dashboard, Calendar, Reports, or Patient Directory
- **THEN** each branch appears strictly once in every branch `<select>` dropdown

## MODIFIED Requirements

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
