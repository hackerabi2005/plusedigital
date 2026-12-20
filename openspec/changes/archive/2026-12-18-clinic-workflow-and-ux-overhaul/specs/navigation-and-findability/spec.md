# Spec Delta

## MODIFIED Requirements

### Requirement: Grouped expanded sidebar with zero-FOUC persistence and subroute active parity
The desktop sidebar (`>=1200px`) SHALL default to an expanded `220px` labeled rail organized into *Clinical*, *Operations*, *Engagement*, and *Account* sections with compact `36px` desktop item height (`44px` on touch), independent vertical scrolling, a sticky `Collapse` footer, zero-FOUC collapse persistence, and active highlighting across every child subroute.

#### Scenario: Doctor opens any subroute and sees active navigation feedback
- **WHEN** a doctor navigates to `/home/profile`, `/home/faq`, `/home/support`, `/home/drugs`, `/home/clinicalnotes`, `/inventory/index`, or `/patient/addpatientfile`
- **THEN** the corresponding parent navigation item remains visibly active without being cleared after client-side load or HTMX swap

#### Scenario: Sidebar Account and Collapse controls stay reachable on 1280x720 laptops
- **WHEN** a doctor loads any authenticated route at `1440×900` or `1280×720`
- **THEN** the `Collapse` footer remains pinned inside the viewport and all `ACCOUNT` links (`Settings`, `Account & Backup`, `Sign Out`) are visible or cleanly scrollable without clipping

### Requirement: Single-row mobile topbar and universal Ctrl+K Command + Patient jump bar
The topbar SHALL occupy a single `56px` bar on mobile (`<992px`) and provide a unified `Ctrl+K` Command + Patient finder (without a redundant inline `Advanced Search` link inside the input) alongside top-level `+ New Patient` and `+ Book` quick triggers and the account menu, while clinic currency configuration lives in Settings / Clinic Profile rather than the global topbar.

#### Scenario: Doctor jumps directly to a module or action via Ctrl+K
- **WHEN** a doctor focuses the top search bar (`Ctrl+K`) and types `"bill"`, `"rx"`, `"lab"`, `"fees"`, or `"add patient"`
- **THEN** the dropdown surfaces matching Quick Jump Actions alongside matching patient records so the doctor can navigate in one click

#### Scenario: Mobile topbar preserves vertical viewport space
- **WHEN** a user opens any clinic route on a `390x844` mobile screen
- **THEN** the menu toggle, search trigger, quick action, and account menu fit inside a unified `56px` top bar without a second stacked `48px` search header or topbar currency switcher

### Requirement: Single-viewport Dashboard triage layout
The Dashboard (`/home/index`) SHALL default `Appointment Slots` to the active IST time period tab, avoid duplicating Add Patient buttons when `+ New Patient` is in the topbar, fit all 7 day tiles cleanly at `1280×720`, show live counters on both `Appointments` and `Check Ins` tabs with an inline `+` Doctor trigger, and place Today's Schedule Queue above slots on mobile.

#### Scenario: Doctor sees Today's Schedule and adds a patient above the fold
- **WHEN** a doctor lands on `/home/index` on desktop (`1440x900`), laptop (`1280x720`), or mobile (`390x844`)
- **THEN** Today's Schedule Queue (with live `Appointments` and `Check Ins` counts), active IST time-period slot chips, all 7 unclipped date tiles, and the `+ New Patient` trigger are immediately accessible without scrolling past 43 full-width slot buttons

## ADDED Requirements

### Requirement: Single unified Add Patient modal across all entry points
All patient registration entry points (Topbar `+ New Patient`, Dashboard, Patients Directory `/home/search`, Book Appointment `New Patient`, and Laboratory quick-add) SHALL open a single unified patient registration modal containing `First Name *`, `Mobile *`, `Gender` (`Male` / `Female` / `Other`), `Allergies / Medical Alerts`, a collapsible `More` section (`Last Name`, `DOB`, `Age`, `Email`, `File #`, `Branch`), and consistent `Cancel`, `Save & Book`, and `Save Patient` actions.

#### Scenario: Adding a patient from Patients Directory offers the same fields and Save & Book flow as Dashboard
- **WHEN** a user clicks `+ Add Patient` on `/home/search` or `+ New Patient` in the topbar
- **THEN** the same unified modal opens with `Allergies / Medical Alerts`, `Gender` options including `Other`, and both `Save & Book` and `Save Patient` actions
