# Spec Delta

## Purpose

Provide a single clinic-timings-driven scheduling and booking engine with consistent date-time formatting, a compact single-picker booking modal, and Doctor/Date-filtered Calendar and Appointments workflows.

## ADDED Requirements

### Requirement: Clinic-timings-driven slot generation and canonical time buckets
The system SHALL generate appointment slots on the Dashboard, Book Appointment modal, and Calendar from the clinic's configured `Appointment Timings` (respecting working hours, midday breaks, Sunday half-day/closed rules, and slot duration) and group slots into canonical periods: `Morning` (`< 12:00 PM`), `Afternoon` (`12:00 PM` to `4:59 PM`), and `Evening` (`>= 5:00 PM`).

#### Scenario: Noon slots group under Afternoon and midday breaks are respected
- **WHEN** a clinic configures Mon–Sat timings as `09:00 AM–01:00 PM` and `04:00 PM–08:30 PM` with `15 Mins` slots
- **THEN** `12:00 PM` through `12:45 PM` appear under `Afternoon` (not `Morning`), slots between `01:00 PM` and `03:59 PM` are omitted, and Sunday reflects its configured half-day hours and interval

### Requirement: Canonical global time and date formatting
The system SHALL format times consistently in 12-hour `hh:mm AM/PM` format (uppercase `AM`/`PM`) across Dashboard headers, slot chips, Calendar axis labels, modals, and Account timestamps, and format dates consistently as `DD MMM YYYY` for display and `DD/MM/YYYY` for date entry across all modules.

#### Scenario: Time and date formats match across Dashboard, Calendar, Reports, and Account
- **WHEN** a doctor navigates between Dashboard, Calendar, Reports (`Patient` and `Billing & Financial`), and Account & Backup
- **THEN** every time display uses `hh:mm AM/PM` (no mixed `13:00–16:45`, `8am`, or `02:40 pm IST`) and every date input uses consistent `DD/MM/YYYY` formatting without US `mm/dd/yyyy` mismatches

### Requirement: Compact single-picker Book Appointment modal
The Book Appointment modal SHALL present a single clean Date + Time Slot/Dropdown + Duration selector (without simultaneous redundant text input, scroll wheel, and full slot wall) so the entire form—including Patient selection and Treatment—fits cleanly above the modal footer at `1440×900` and `1280×720` with zero clipped controls.

#### Scenario: Booking an appointment at 1280x720 shows all controls cleanly
- **WHEN** a doctor opens `Book Appointment` from Dashboard, Calendar, or Appointments on a `1280×720` laptop viewport
- **THEN** Date, Time, Duration, Patient, and Treatment fields are all fully visible and accessible without overlapping behind the `Cancel` / `Save Appointment` footer

### Requirement: Doctor and Date filtering across Calendar and Appointments queue
The Calendar (`/calendar/index`) SHALL provide a Doctor filter alongside Branch in a single compact toolbar without misleading bottom empty-state copy, and Appointments (`/home/appointmentlist`) SHALL provide a Date switcher (`Yesterday / Today / Tomorrow` + date picker), Doctor filter, and 5 queue status stages (`All`, `Scheduled`, `Waiting`, `In Chair`, `Completed / Cancelled`) displaying live counts.

#### Scenario: Receptionist filters tomorrow's queue for a specific doctor
- **WHEN** a user opens `/home/appointmentlist` and selects Tomorrow and a specific doctor
- **THEN** the queue updates to that date and doctor, status pills display live counts for the filtered set, and no duplicate `+ Book Appointment` CTA appears in the empty state
