# Spec Delta: Design System and Buttons

## MODIFIED Requirements

### Requirement: Standardized three-tier control height and button hierarchy
The system SHALL render inputs, selects, and buttons at aligned height tiers (`36px` standard form/row desktop, `42px` primary/auth `md`, and `44px` minimum touch target on `<=768px`) and enforce clear visual differentiation between primary solid CTAs, teal outline actions (`.btn-outline-primary`), neutral secondary actions (`.btn-outline-secondary`), and warning/destructive outline actions (`.btn-outline-warning`, `.btn-outline-danger`).

#### Scenario: Inline form controls align vertically
- **WHEN** a user views an inline form row on Expenses, Inventory, Fees, or Consultation Billing/Rx
- **THEN** text inputs, select dropdowns, and action buttons in the same row share the same `36px` height and align cleanly without jagged height offsets

#### Scenario: Table row actions stay compact and properly weighted
- **WHEN** a table renders row actions or pagination (such as Lab Partners, Lab Orders, Appointments, Search, or Invoices)
- **THEN** interactive controls render at `>=36px` desktop (`>=44px` on `<=768px` mobile action clusters) and destructive actions (`Delete`, `Void`) use warning/danger outline styling rather than solid primary fill

### Requirement: Clean tabular numerals and consistent modal accessibility
KPI counters, currency amounts, badges, and clinical numbers SHALL render with clean tabular sans-serif numerals without slashed-zero (`Ø`) glyphs, and every modal/popover dialog SHALL expose `role="dialog"` / `aria-modal="true"`, clean initial hidden state (`aria-hidden="true"` when closed), `Escape` dismissal, and standardized `Cancel` dismiss buttons on form dialogs.

#### Scenario: Financial KPIs and badges render without slashed zeros
- **WHEN** a doctor views Dashboard KPIs, Billing totals, or Patient Profile badges containing `0`
- **THEN** numerals align cleanly (`tabular-nums`) without diagonal slashes through zeros

#### Scenario: Form modals use consistent Cancel dismissal and ARIA state
- **WHEN** a user opens Add Patient, Book Appointment, Block Slot, Quick-Book, or Add Lab Order modals
- **THEN** the dialog exposes `role="dialog"` and `aria-modal="true"`, closes on `Escape`, and labels its dismiss button `Cancel`

## ADDED Requirements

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
