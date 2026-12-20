# Spec Delta

## MODIFIED Requirements

### Requirement: Overflow-free mobile tables and restrained row action density
On viewports `<=768px` (including `768×1024` tablets and `390×844` phones), responsive tables, cards, and filter pill rails SHALL keep all rows, headers, category/festival pills, checkboxes/radios (via `44px` label targets), and inline action clusters within the viewport width without horizontal overflow, while crowded desktop table rows collapse secondary actions into a `More` menu.

#### Scenario: Mobile card tables fit without clipping or giant stacked buttons
- **WHEN** a user opens Lab, Reports, Fees, Expenses, Inventory, or Appointments on a `390x844` viewport
- **THEN** zero table rows or headers exceed the viewport width, empty-state rows render cleanly separated from column labels, and card action buttons wrap inline instead of stretching to 100%-width stacked blocks

#### Scenario: Tablet pill rails scroll cleanly without viewport overflow
- **WHEN** a user opens Patient Guides (`/home/videos`) or Clinic Posters (`/social/index`) on a `768x1024` tablet viewport
- **THEN** category and festival pill strips remain contained within `768px` (via horizontal scrolling or wrapping) with zero horizontal page overflow

#### Scenario: Appointment row actions avoid horizontal crowding
- **WHEN** an appointment row is rendered in `/home/appointmentlist`
- **THEN** only primary visit-flow actions (`Check In`/`Check Out`, `Consult`) appear directly while secondary status changes (`Reschedule`, `Complete`, `No-Show`, `Cancel`) open from a `More` action menu

## ADDED Requirements

### Requirement: Bounded select caret alignment and themed form controls
Custom `<select>` caret wrappers SHALL match the rendered box width of both full-width and `width: auto` / flex-item selects (whether styled inline or via stylesheet) so dropdown chevrons never detach from their `<select>` borders, and all checked radios and checkboxes SHALL render in the Dentagram teal accent rather than browser or Bootstrap default blue.

#### Scenario: Auto-width and flex selects keep chevrons inside their borders
- **WHEN** a user opens Laboratory (`/lab/laboratory`) or Patient Profile `Prescriptions (Rx)` on desktop
- **THEN** `All Lab Partners`, `All Statuses`, and `Package Remedies` dropdowns keep their chevron arrows anchored inside the right edge of each `<select>` border

#### Scenario: Radios and checkboxes use Dentagram teal theme
- **WHEN** a user selects radio buttons or checkboxes on Patient Connect or modal forms
- **THEN** checked controls render with Dentagram teal styling rather than `#007bff` Bootstrap blue

### Requirement: Clean tabular numerals and consistent modal accessibility
KPI counters, currency amounts, badges, and clinical numbers SHALL render with clean tabular sans-serif numerals without slashed-zero (`Ø`) glyphs, and every modal/popover dialog SHALL expose `role="dialog"` / `aria-modal="true"`, clean initial hidden state (`aria-hidden="true"` when closed), `Escape` dismissal, and standardized `Cancel` dismiss buttons on form dialogs.

#### Scenario: Financial KPIs and badges render without slashed zeros
- **WHEN** a doctor views Dashboard KPIs, Billing totals, or Patient Profile badges containing `0`
- **THEN** numerals align cleanly (`tabular-nums`) without diagonal slashes through zeros

#### Scenario: Form modals use consistent Cancel dismissal and ARIA state
- **WHEN** a user opens Add Patient, Book Appointment, Block Slot, or Add Lab Order modals
- **THEN** the dialog exposes `role="dialog"` and `aria-modal="true"`, closes on `Escape`, and labels its dismiss button `Cancel`
