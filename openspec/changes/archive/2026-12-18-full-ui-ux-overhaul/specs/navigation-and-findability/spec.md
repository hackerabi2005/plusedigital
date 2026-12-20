# Spec Delta: Navigation and Findability

## Purpose

Enable doctors to locate any patient, clinical module, quick action, or setting within one to two interactions across desktop and mobile without hidden navigation or below-the-fold slot walls.

## ADDED Requirements

### Requirement: Grouped expanded sidebar with zero-FOUC persistence and subroute active parity
The desktop sidebar (`>=1200px`) SHALL default to an expanded `220px` labeled rail organized into *Clinical*, *Operations*, *Engagement*, and *Account* sections, preserve user collapse state before initial paint without layout flash, and maintain active highlighting across every child subroute.

#### Scenario: Doctor opens any subroute and sees active navigation feedback
- **WHEN** a doctor navigates to `/home/profile`, `/home/faq`, `/home/support`, `/home/drugs`, `/home/clinicalnotes`, `/inventory/index`, or `/patient/addpatientfile`
- **THEN** the corresponding parent navigation item remains visibly active without being cleared after client-side load or HTMX swap

### Requirement: Single-row mobile topbar and universal Ctrl+K Command + Patient jump bar
The topbar SHALL occupy a single `56px` bar on mobile (`<992px`) and provide a unified `Ctrl+K` Command + Patient finder alongside top-level `+ New Patient` and `+ Book` quick triggers.

#### Scenario: Doctor jumps directly to a module or action via Ctrl+K
- **WHEN** a doctor focuses the top search bar (`Ctrl+K`) and types `"bill"`, `"rx"`, `"lab"`, `"fees"`, or `"add patient"`
- **THEN** the dropdown surfaces matching Quick Jump Actions alongside matching patient records so the doctor can navigate in one click

#### Scenario: Mobile topbar preserves vertical viewport space
- **WHEN** a user opens any clinic route on a `390x844` mobile screen
- **THEN** the menu toggle, search trigger, currency pill, and account menu fit inside a unified `56px` top bar without a second stacked `48px` search header

### Requirement: Single-viewport Dashboard triage layout
The Dashboard (`/home/index`) SHALL default `Appointment Slots` to the active IST time period tab (*Morning*, *Afternoon*, or *Evening*), provide a `+ New Patient` modal trigger from the top strip and schedule card, and display Today's Schedule Queue above slots on mobile.

#### Scenario: Doctor sees Today's Schedule and adds a patient above the fold
- **WHEN** a doctor lands on `/home/index` on desktop (`1440x900`) or mobile (`390x844`)
- **THEN** Today's Schedule Queue, active IST time-period slot chips, and the `+ New Patient` trigger are immediately accessible without scrolling past 43 full-width slot buttons
