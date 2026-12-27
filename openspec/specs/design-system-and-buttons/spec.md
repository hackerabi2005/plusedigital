# Design System and Buttons Specification

## Purpose

Establish a consistent visual button hierarchy, aligned form-control sizing, clean calendar/alert styling, and overflow-free responsive tables across desktop and mobile viewports.

## Requirements

### Requirement: Standardized three-tier control height and button hierarchy
The system SHALL render inputs, selects, and buttons at aligned height tiers (`36px` desktop, `42px` primary/auth `md`, and `44px` minimum touch target on all viewports `<=768px`, including `768×1024` tablets) with clear visual hierarchy across primary, teal outline, neutral secondary, and warning/danger actions. Raw checkboxes and radios SHALL stay compact (`<=24px`) inside `>=44px` `<label>` targets on `<=768px`.

#### Scenario: Inline form controls align vertically
- **WHEN** a user views an inline form row on Expenses, Inventory, Fees, or Consultation Billing/Rx
- **THEN** text inputs, select dropdowns, and action buttons in the same row share the same `36px` height and align cleanly without jagged height offsets

#### Scenario: Table row actions stay compact and properly weighted
- **WHEN** a table renders row actions or pagination (such as Lab Partners, Lab Orders, Appointments, Search, or Invoices)
- **THEN** interactive controls render at `>=36px` desktop (`>=44px` on `<=768px` mobile action clusters) and destructive actions (`Delete`, `Void`) use warning/danger outline styling rather than solid primary fill

#### Scenario: Tablet 768x1024 and mobile 390x844 controls meet 44px touch targets without giant checkboxes
- **WHEN** a user opens Patients Directory, Calendar, Settings, Clinic Posters, Patient Guides, Dashboard, Laboratory, or Patient Connect at `768×1024` or `390×844`
- **THEN** every interactive button, select, input, pagination link, filter pill, and primary row link measures `>=44×44px` (or `>=44px` height for full-width inputs/links), and checkboxes/radios render visually compact (`<=24px`) inside `>=44px` clickable label targets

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

### Requirement: Consistent FullCalendar and alert layout styling
The system SHALL style FullCalendar week/day grids and today highlights using Dentagram surface tokens and ensure inline alert banners do not stretch inner emphasized text elements across the full width.

#### Scenario: Consultation billing alert renders natural inline spacing
- **WHEN** an invoice is created in Consultation Billing
- **THEN** the confirmation banner displays natural inline spacing between the invoice code, amounts, and status link without stretching gaps across the container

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
- **WHEN** a user opens Add Patient, Book Appointment, Block Slot, Quick-Book, or Add Lab Order modals
- **THEN** the dialog exposes `role="dialog"` and `aria-modal="true"`, closes on `Escape`, and labels its dismiss button `Cancel`

### Requirement: Proportional 1.25x type and extended spacing scale
Typography tokens SHALL follow a proportional `1.25×` Major Third scale (`11px` eyebrow, `12.8px` small, `16px` body/subhead, `20px`, `25px`, `31px`) while preserving a `>=12px` legibility floor on tables, clinical forms, and printed Rx slips. Spacing tokens SHALL include `48px` and `64px` steps for calm empty states and onboarding layouts.

#### Scenario: Eyebrow and empty-state spacing use standardized tokens
- **WHEN** the UI renders section eyebrows, KPI headings, onboarding headers, or empty states
- **THEN** font sizes follow the proportional `1.25×` hierarchy, clinical/table body text stays `>=12px`, and vertical spacing draws from the shared `4/8/12/16/24/32/48/64px` scale

### Requirement: Anti-boxitis surface hierarchy and single primary CTA isolation
Dense workspaces (Appointment Slots, Billing invoices, Lab pickers) SHALL avoid nested multi-layer bordered boxes by using tonal chips, hairline dividers, and soft elevation instead. Each primary viewport pane SHALL present strictly one filled primary teal CTA (Von Restorff isolation) while secondary controls use outline or ghost styling.

#### Scenario: One primary CTA stands out per view
- **WHEN** a user views Dashboard, Patient Detail, Lab, or Reports
- **THEN** exactly one primary action in the active header/pane carries solid primary teal fill and sibling actions use outline/neutral styling without nested 4-sided card-in-card box clutter

### Requirement: Postel flexible input normalization
Form fields accepting phone numbers, dates, and currency amounts SHALL accept common user input variations (`+91`, spaces, dashes for phones; `DD/MM/YYYY`, `YYYY-MM-DD`, `12 Mar 1990`, `today` for dates; commas and currency symbols for amounts) and normalize them cleanly before strict server-side validation.

#### Scenario: Doctor pastes formatted phone or natural date
- **WHEN** a user enters `+91 98765-43210` in a mobile field or `12 Mar 1990` in a DOB field
- **THEN** the client normalizes the value smoothly without rejecting valid input, validates strictly on the server before saving, and asks for clarification on ambiguous dates (such as `03/04`)

### Requirement: Inline validation errors, disabled-reason hints, and calm error framing
Form validation errors SHALL render inline adjacent to the failing field linked via `aria-describedby` rather than only in a distant top banner. Disabled controls whose prerequisites are unmet SHALL expose a readable reason hint. Error messages SHALL use calm, constructive phrasing without blaming the user.

#### Scenario: Invalid field shows local inline guidance and calm tone
- **WHEN** a user submits a form with an invalid mobile number or amount
- **THEN** the error message appears directly beneath the offending input linked with `aria-describedby` using constructive phrasing (e.g., `"Enter 10 digits — we'll strip spaces/+91"`) and no server stack trace leaks

#### Scenario: Disabled control explains why it is inactive
- **WHEN** a control such as `Payment Mode` is disabled while `Initial Paid` is `0`
- **THEN** an adjacent or accessible hint explains the exact condition to enable it

### Requirement: Dynamic multi-currency icons and native link modifiers
All currency symbols, KPI icons, command palette icons, and formatted totals SHALL dynamically reflect the clinic's configured currency (across all 14 supported currencies) without hardcoded INR symbols. Navigation links on patient rows, KPIs, and reports SHALL preserve native `<a href>` modifier-click behavior (`Ctrl+Click`, middle-click).

#### Scenario: Non-INR clinic renders matching currency cues
- **WHEN** a clinic configures a currency other than INR (such as USD or AED)
- **THEN** Patient Detail, `Ctrl+K` commands, KPI cards, and Admin summary totals display the configured currency icon and formatting rather than a hardcoded rupee glyph

#### Scenario: Modifier-clicking opens link in a new tab
- **WHEN** a user `Ctrl+Click`s or middle-clicks a patient link or KPI destination link
- **THEN** the browser opens the target URL natively without JavaScript intercepting the modifier click

### Requirement: Consistent Clinic Teal active states and centered modal backdrops
All active segmented buttons, tab pills, button-group toggles, and pagination indicators SHALL render in Dentagram Clinic Teal (`var(--ui-teal)`) with `>=4.5:1` badge contrast (zero Bootstrap blue `#007bff`/`#0d6efd`). Modal backdrops SHALL span `100vw` with centered dialogs, and `Register New Patient` SHALL visually separate `Cancel` from `Save` CTAs.

#### Scenario: Active filter pills and pagination use Clinic Teal with high-contrast badges
- **WHEN** a user views active filters or tabs on Calendar (`Week`), Appointments (`All Dates` / `All`), Laboratory (`Lab Orders` / `Lab Partners` with count badge), Patient Directory (`Active` + pagination `1`), Patient Detail (`All`), or Reports (`Patient`)
- **THEN** every active state renders in Dentagram Clinic Teal (`var(--ui-teal)`) with zero Bootstrap blue `#007bff`/`#0d6efd` fills and `>=4.5:1` readable contrast on nested count badges

#### Scenario: Form modals center cleanly and distinguish Cancel from Save actions
- **WHEN** a user opens `Add Lab Order` on `/lab/laboratory` or `Register New Patient` at `1280×800` or `862×722`
- **THEN** the backdrop covers 100% of the viewport, the dialog is horizontally centered (never docked to the left edge), and `Register New Patient` separates `Cancel` (ghost) from `Save & Close` (outline) and `Save & Book` (primary teal)

### Requirement: Consistent z-index elevation hierarchy
The system SHALL enforce a single non-overlapping z-index elevation hierarchy across all sticky headers, drawers, sticky Consultation bottom bars and peek sheets, floating action buttons, popovers, modals, tooltips, and toasts so higher-priority overlays never render behind lower-priority layers and the mobile Consultation bottom bar never collides with bottom navigation chrome.

#### Scenario: Undo toasts and tooltips remain visible above open modals and drawers
- **WHEN** a notification or Undo toast or tooltip triggers while a modal dialog, Consultation peek sheet, or Calendar quick popover is open
- **THEN** the toast and tooltip render visually above the modal backdrop, modal dialog, peek sheet, and popover without clipping or occlusion

#### Scenario: Sidebar drawer and modal backdrops outrank page-level floating triggers
- **WHEN** a user opens the off-canvas navigation drawer on Consultation or opens an Edit Appointment modal from a Calendar quick popover
- **THEN** the navigation drawer renders above the sticky Consultation bottom bar and page-level floating triggers, and the modal backdrop renders strictly above the Calendar quick popover
