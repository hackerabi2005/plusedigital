# Navigation and Findability Specification

## Purpose

Enable doctors to locate any patient, clinical module, quick action, or setting within one to two interactions across desktop and mobile without hidden navigation or below-the-fold slot walls.

## Requirements

### Requirement: Grouped expanded sidebar with zero-FOUC persistence and subroute active parity
The desktop sidebar (`>=1200px`) SHALL default to an expanded `220px` labeled rail organized into *Clinical*, *Operations*, *Engagement*, and *Account* sections with compact `36px` desktop item height (`44px` on touch), independent vertical scrolling, a sticky `Collapse` footer, zero-FOUC collapse persistence, a clear visual separator isolating `Sign Out` from `Account & Backup`, a `Compact / Expanded` density toggle, and active highlighting across every child subroute.

#### Scenario: Doctor opens any subroute and sees active navigation feedback
- **WHEN** a doctor navigates to `/home/profile`, `/home/faq`, `/home/support`, `/home/drugs`, `/home/clinicalnotes`, `/inventory/index`, or `/patient/addpatientfile`
- **THEN** the corresponding parent navigation item remains visibly active without being cleared after client-side load or HTMX swap

#### Scenario: Sidebar Account and Collapse controls stay reachable on 1280x720 laptops
- **WHEN** a doctor loads any authenticated route at `1440×900` or `1280×720`
- **THEN** the `Collapse` footer remains pinned inside the viewport, `Sign Out` is visually separated from `Account & Backup`, and all `ACCOUNT` links (`Settings`, `Account & Backup`, `Sign Out`) are visible or cleanly scrollable without clipping

### Requirement: Single-row mobile topbar and universal Ctrl+K Command + Patient jump bar
The topbar SHALL occupy a single `56px` bar on mobile (`<992px`) and provide a unified `Ctrl+K` Command + Patient finder (with a concise placeholder that fits cleanly inside the collapsed desktop pill, without a redundant inline `Advanced Search` link) alongside top-level `+ New Patient` and `+ Book` quick triggers and the account menu, while clinic currency configuration lives in Settings / Clinic Profile rather than the global topbar.

#### Scenario: Doctor jumps directly to a module or action via Ctrl+K
- **WHEN** a doctor focuses the top search bar (`Ctrl+K`) and types `"bill"`, `"rx"`, `"lab"`, `"fees"`, `"expense"`, `"payment"`, `"recall"`, or `"add patient"`
- **THEN** the dropdown surfaces matching Quick Jump Actions (including `+ New Lab Order`, `+ Record Payment`, `+ Log Expense`, `WhatsApp Recall`, `Last Opened Patient`, and `Toggle Sidebar`) with descriptive subtitles alongside matching patient records in one click

#### Scenario: Collapsed desktop search placeholder fits without clipping
- **WHEN** a doctor views the topbar on `>=992px` while search is unfocused and empty
- **THEN** the search placeholder text fits cleanly inside the collapsed pill width with zero mid-word truncation

#### Scenario: Mobile topbar preserves vertical viewport space
- **WHEN** a user opens any clinic route on a `390x844` mobile screen
- **THEN** the menu toggle, search trigger, quick action, and account menu fit inside a unified `56px` top bar without a second stacked `48px` search header or topbar currency switcher

### Requirement: Single-viewport Dashboard triage layout
The Dashboard (`/home/index`) SHALL server-render `Appointment Slots` directly on the active IST time period tab so exactly one tab appears active at load and after swaps, avoid duplicating Add Patient buttons when `+ New Patient` is in the topbar, fit all 7 day tiles cleanly at `1280×720`, show live counters on both `Appointments` and `Check Ins` tabs with an inline `+` Doctor trigger, and place Today's Schedule Queue above slots on mobile.

#### Scenario: Doctor sees Today's Schedule and adds a patient above the fold
- **WHEN** a doctor lands on `/home/index` on desktop (`1440x900`), laptop (`1280x720`), or mobile (`390x844`)
- **THEN** Today's Schedule Queue (with live `Appointments` and `Check Ins` counts), active IST time-period slot chips with a single unambiguous active tab, all 7 unclipped date tiles, and the `+ New Patient` trigger are immediately accessible without scrolling past 43 full-width slot buttons

### Requirement: Single unified Add Patient modal across all entry points
All patient registration entry points (Topbar `+ New Patient`, Dashboard, Patients Directory `/home/search`, Book Appointment `New Patient`, and Laboratory quick-add) SHALL open a single unified patient registration modal containing `First Name *`, `Mobile *`, `Gender` (`Male` / `Female` / `Other`), `Allergies / Medical Alerts`, a collapsible `More` section (`Last Name`, `DOB`, `Age`, `Email`, `File #`, `Branch`), and consistent `Cancel`, `Save & Book`, and `Save Patient` actions.

#### Scenario: Adding a patient from Patients Directory offers the same fields and Save & Book flow as Dashboard
- **WHEN** a user clicks `+ Add Patient` on `/home/search` or `+ New Patient` in the topbar
- **THEN** the same unified modal opens with `Allergies / Medical Alerts`, neutral unselected `Gender` including `Other`, live next `File #` preview, and `Cancel`, `Save & Open Chart`, `Save & Book`, and `Save Patient` actions

#### Scenario: New patient registration and chart jump meets click budget
- **WHEN** a doctor presses `N` (outside text inputs), fills required fields, and clicks `Save & Open Chart`
- **THEN** the patient is created and the chart opens in at most `2` clicks (down from `5`)

### Requirement: Unambiguous single-active Dashboard slot tabs and scoped legend
The Dashboard Appointment Slots segmented filter (`All`, `Morning`, `Afternoon`, `Evening`) SHALL highlight strictly one active tab at all times across initial SSR render, manual switching, and HTMX swaps. Its legend (`Open`, `Booked`, `Blocked`, `Past`) SHALL display dual-coded swatches with counts scoped to the currently active tab.

#### Scenario: Exactly one session tab displays active styling on load and swap
- **WHEN** `/home/index` loads during the `Afternoon` IST window or refreshes via partial swap
- **THEN** the `Afternoon` tab alone carries both the active glass pill and active teal text color, while `All`, `Morning`, and `Evening` remain unambiguously inactive

#### Scenario: Slot legend matches the active period filter
- **WHEN** a doctor switches the slot filter between `All` and `Afternoon`
- **THEN** the `Open`, `Booked`, `Blocked`, and `Past` legend counts update immediately to match the visible filtered period rather than stale all-day totals

### Requirement: Actionable unclipped Dashboard KPI strip with hierarchy
The Dashboard KPI strip SHALL render all 4 summary cards (`Active patients`, `Today's appointments`, `Total collected`, `Pending balance`) without clipping long figures or keyboard focus rings across `1440px`, `1280px`, and `390px`. Every KPI card SHALL be clickable with a clear destination, elevating actionable metrics visually (`Pending balance` / `Today's appointments`) when non-zero.

#### Scenario: Doctor jumps to billing cashbook or overdue dues in 2 clicks
- **WHEN** a doctor clicks `Total collected` or `Pending balance` on the Dashboard KPI strip
- **THEN** `Total collected` opens `/report/reports?module=billing`, `Pending balance` opens overdue/unpaid billing dues (`/report/reports?module=billing&filter=overdue`), and no focus ring or currency digit clips on `1280px` or `390px`

### Requirement: Global keyboard accelerators and shortcut cheat-sheet
Authenticated clinic pages SHALL support keyboard shortcuts (`N` new patient, `B` book appointment, `G+D/P/C/L/R` go-to modules, `Alt+1..7` consultation tabs, `Ctrl+Z` undo, `?` cheat-sheet dialog) while suppressing single-key shortcuts whenever focus resides inside an `input`, `textarea`, `select`, or editable element.

#### Scenario: Pressing single-key shortcuts never interrupts clinical typing
- **WHEN** a doctor types `n`, `b`, or `?` inside a chief complaint textarea or patient search input
- **THEN** the characters enter normally without triggering navigation or modals

#### Scenario: Pressing question mark outside inputs opens shortcut guide
- **WHEN** a doctor presses `?` while focus is outside form inputs
- **THEN** a dismissible (`Esc` / `Cancel`) keyboard shortcut cheat-sheet modal opens listing active clinic shortcuts

### Requirement: Autonomy guardrails and layout stability across updates
Navigation and modal workflows SHALL preserve familiar spatial order across all pages, guarantee an explicit `Cancel` or `Escape` exit on every modal/popover, keep existing deep links and `?module=billing` URLs intact, and provide a reversible sidebar density preference (`Compact / Expanded`) without resetting per-doctor pinned patients or clinic preferences across asset updates.

#### Scenario: Existing routes and preferences survive version upgrades
- **WHEN** a returning doctor opens the app after an asset version bump
- **THEN** primary sidebar section order remains consistent, existing deep links resolve, per-doctor pinned patients remain intact, and the doctor can toggle sidebar density freely
