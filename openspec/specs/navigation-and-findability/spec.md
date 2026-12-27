# Navigation and Findability Specification

## Purpose

Enable doctors to locate any patient, clinical module, quick action, or setting within one to two interactions across desktop and mobile without hidden navigation or below-the-fold slot walls.

## Requirements

### Requirement: Grouped expanded sidebar with zero-FOUC persistence and subroute active parity
The desktop sidebar (`>=1200px`) SHALL default to an expanded `220px` grouped rail with `36px` items (`44px` touch), independent scrolling, sticky `Collapse` footer, zero-FOUC persistence, separated `Sign Out`, density toggle, and accurate active highlighting across subroutes (`Patients` for `/patientconnect/index`). On `<=991px`, a closed off-canvas sidebar drawer SHALL be non-interactive and excluded from keyboard focus order.

#### Scenario: Doctor opens any subroute and sees active navigation feedback
- **WHEN** a doctor navigates to `/home/profile`, `/home/faq`, `/home/support`, `/home/drugs`, `/home/clinicalnotes`, `/inventory/index`, `/patientconnect/index`, or `/patient/addpatientfile`
- **THEN** the corresponding parent navigation item remains visibly active (`Patients` for `/patientconnect/index`, never `Settings`) without clearing after client-side load or HTMX swap

#### Scenario: Sidebar Account and Collapse controls stay reachable on 1280x720 laptops
- **WHEN** a doctor loads any authenticated route at `1440×900` or `1280×720`
- **THEN** the `Collapse` footer remains pinned inside the viewport, `Sign Out` is visually separated from `Account & Backup`, and all `ACCOUNT` links (`Settings`, `Account & Backup`, `Sign Out`) are visible or cleanly scrollable without clipping

#### Scenario: Closed offscreen sidebar drawer is unreachable via keyboard Tab on tablet and mobile
- **WHEN** a user presses `Tab` on any authenticated route at `900×800`, `768×1024`, or `390×844` while the sidebar drawer is closed
- **THEN** focus never lands on the drawer close button or offscreen sidebar navigation links, and opening the drawer restores visibility and keyboard focusability cleanly

### Requirement: Single-row mobile topbar and universal Ctrl+K Command + Patient jump bar
The topbar SHALL occupy a single `56px` mobile bar and open the `Ctrl+K` Command + Patient finder as a centered `640px` keyboard-navigable modal (zero horizontal scroll, unclipped descriptions, `<=2` inline actions per patient row), alongside restrained `+ New Patient` and `+ Book` triggers without currency controls. On `<=991px` viewports where desktop search is hidden, `Ctrl+K` (or `Cmd+K`) SHALL open and focus mobile search.

#### Scenario: Doctor jumps directly to a module or action via Ctrl+K
- **WHEN** a doctor presses `Ctrl+K` or clicks the top search bar and types `"bill"`, `"rx"`, `"lab"`, `"fees"`, `"expense"`, `"payment"`, `"recall"`, or a patient name
- **THEN** a centered `640px` modal surfaces matching Quick Jump Actions and patient rows with zero horizontal scrolling, unclipped subtitles, and `Enter` (Consultation/Action) / `Shift+Enter` (Patient Detail) keyboard navigation

#### Scenario: Collapsed desktop search placeholder fits without clipping
- **WHEN** a doctor views the topbar on `>=992px` while search is unfocused and empty
- **THEN** the search placeholder text fits cleanly inside the collapsed pill width with zero mid-word truncation

#### Scenario: Mobile topbar preserves vertical viewport space
- **WHEN** a user opens any clinic route on a `768×1024` tablet or `390×844` mobile screen
- **THEN** the menu toggle, search trigger, quick action, and account menu fit inside a unified `56px` top bar without a second stacked search header or 3 competing Add/Book trigger clusters

#### Scenario: Ctrl+K opens and focuses mobile search on tablet and mobile viewports
- **WHEN** a user presses `Ctrl+K` (or `Cmd+K`) on an authenticated route at `900×800`, `768×1024`, or `390×844`
- **THEN** the mobile search bar opens, its search input receives keyboard focus, and typing a patient name displays live results

### Requirement: Single-viewport Dashboard triage layout
Dashboard (`/home/index`) SHALL server-render `Appointment Slots` on the active IST tab, fit all 7 day tiles at `1280×720`, show live `Appointments`/`Check Ins` counts, place Today's Schedule Queue above slots on mobile, and sort Today's Queue by clinical priority (`In Chair` → `Checked In` → `Confirmed`/`Scheduled` → `Completed`/`No-Show`/`Cancelled`, then chronological) with 1-click `Consult`.

#### Scenario: Doctor sees Today's Schedule and adds a patient above the fold
- **WHEN** a doctor lands on `/home/index` on desktop (`1440x900`), laptop (`1280x720`), or mobile (`390x844`)
- **THEN** Today's Schedule Queue (with live `Appointments` and `Check Ins` counts), active IST time-period slot chips with a single unambiguous active tab, all 7 unclipped date tiles, and the `+ New Patient` trigger are immediately accessible without scrolling past 43 full-width slot buttons

#### Scenario: Checking in a patient pins them at the top of Today's Schedule Queue
- **WHEN** a doctor checks in a patient from Today's Schedule Queue or `Recently Added Patients` on `/home/index`
- **THEN** the checked-in patient surfaces at the top above unarrived booked appointments (or reveals the `Check Ins` tab / clickable toast for walk-in check-ins) with a direct 1-click `Consult` action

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

### Requirement: Keyboard-first search clearing and directory jump
All search inputs (`input[type="search"]`) across authenticated modules SHALL clear their query and refresh results on `Escape` when non-empty. On desktop (`>=992px`), Patients Directory (`/home/search`) SHALL auto-focus its search input on load and open the top matching patient's Consultation on `Enter` (or Patient Detail on `Shift+Enter`).

#### Scenario: Pressing Escape clears active search filter across modules
- **WHEN** a user types a query into any module search input (Directory, Appointments, Lab, Reports, Posters, Guides, FAQ) and presses `Escape`
- **THEN** the search input clears immediately and the filtered list refreshes without requiring mouse clicks

#### Scenario: Doctor opens top matching patient chart from Directory via keyboard
- **WHEN** a doctor opens `/home/search` on desktop (`>=992px`), types a patient name or mobile number, and presses `Enter` (or `Shift+Enter`)
- **THEN** the search input is already focused on load and pressing `Enter` navigates to the top matching patient's Consultation (`Shift+Enter` opens Patient Detail)
