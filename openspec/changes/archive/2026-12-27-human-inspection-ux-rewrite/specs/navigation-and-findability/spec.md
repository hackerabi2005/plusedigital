# Spec Delta

## MODIFIED Requirements

### Requirement: Single-viewport Dashboard triage layout
Dashboard (`/home/index`) SHALL server-render `Appointment Slots` on the active IST tab, fit all 7 day tiles at `1280×720`, show live `Appointments`/`Check Ins` counts, place Today's Schedule Queue above slots on mobile, and sort Today's Queue by clinical priority (`In Chair` → `Checked In` → `Confirmed`/`Scheduled` → `Completed`/`No-Show`/`Cancelled`, then chronological) with 1-click `Consult`.

#### Scenario: Doctor sees Today's Schedule and adds a patient above the fold
- **WHEN** a doctor lands on `/home/index` on desktop (`1440x900`), laptop (`1280x720`), or mobile (`390x844`)
- **THEN** Today's Schedule Queue (with live `Appointments` and `Check Ins` counts), active IST time-period slot chips with a single unambiguous active tab, all 7 unclipped date tiles, and the `+ New Patient` trigger are immediately accessible without scrolling past 43 full-width slot buttons

#### Scenario: Checking in a patient pins them at the top of Today's Schedule Queue
- **WHEN** a doctor checks in a patient from Today's Schedule Queue or `Recently Added Patients` on `/home/index`
- **THEN** the checked-in patient surfaces at the top above unarrived booked appointments (or reveals the `Check Ins` tab / clickable toast for walk-in check-ins) with a direct 1-click `Consult` action
