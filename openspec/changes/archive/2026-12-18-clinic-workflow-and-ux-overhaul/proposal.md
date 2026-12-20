# Proposal

## Why

Two independent live QA/UX audits of Dentagram `?v=35` across Desktop (`1440×900`), Laptop (`1280×720`), and Tablet (`768×1024`) — verified against the codebase — uncovered **7 structural root-cause clusters** that cause visible layout breakage, silent clinical data loss, and high workflow friction compared to a paper diary (e.g., Lower Arch Odontogram overlaps, unstyled Patient Profile tabs, clipped `Book Appointment` controls at `720p`, detached `<select>` carets, hardcoded 47 slots ignoring `Appointment Timings`, 4 divergent Add Patient modals, and read-only Billing/Patient Connect dead-ends). Resolving these root causes now turns Dentagram from a feature-complete v35 build into a fast, calm, defect-free daily clinical tool.

## What Changes

- **Global Shell, Chrome & Design System**:
  - Compact desktop sidebar item height (`36px` on `>=1200px`, keeping `44px` on touch) with a sticky bottom footer so `ACCOUNT` and `Collapse` never clip below `720px` or `900px`.
  - Remove the topbar `₹ INR` currency switcher (and Settings Quick Money Converter hero), consolidating currency configuration to Clinic Profile/Settings (**spec delta** to `navigation-and-findability`). Remove the redundant `Advanced Search` link jammed inside `Ctrl+K`.
  - Fix `enhanceSelectCarets()` so `<select>` carets never detach from `width: auto` or flex-row selects (Rx Package Remedies, Lab Filters), fix Bootstrap 4 `(0,4,1)` specificity overriding teal radios/checkboxes, fix inclusive `768px` tablet pill overflow on Guides/Posters, standardize modal `Cancel` labels & ARIA attributes, and disable slashed-zero numeric glyphs on KPIs/badges/currency.
- **Unified Patient Registration & Streamlined Directory**:
  - Consolidate all **4** divergent Add Patient modals (Dashboard `#quickAddPatientModal`, Search `#searchAddPatientModal`, QuickBook `#uiQbNewFields`, and Lab `#labQuickAddPatientModal`) into **one shared patient modal** (`First Name *`, `Mobile *`, `Gender` pills including `Other`, `Allergies / Medical Alerts`, collapsible `More`, and `Cancel | Save & Book | Save Patient`).
  - Replace the redundant 5-field `Find Patient` sidebar on `/home/search` with a single live search bar + compact filters and inline row actions, and eliminate duplicate Add Patient CTAs across Dashboard, Search, Calendar, and Appointments.
- **5-Second Booking & Unified Scheduling Engine**:
  - Wire `Settings -> Appointment Timings` (`appointmentTimingsList`) into a single shared slot generator used by Dashboard, Book Appointment, and FullCalendar — fixing the `12:00 PM–12:45 PM` Morning misgrouping (`< 12:00` Morning, `12:00–16:59` Afternoon, `>= 17:00` Evening) and respecting clinic breaks, Sunday half-day, and slot duration.
  - Standardize global time (`hh:mm AM/PM` 12-hour) and date (`DD MMM YYYY` display / `DD/MM/YYYY` inputs) formatting across all modules.
  - Replace the bloated triple time-picker in the Book Appointment modal (which clips the wheel and hides slots/`Treatment` behind the sticky footer at `720p`/`900p`) with a compact single-picker (`Date` + `Time Slots/Dropdown` + `Duration`) that fits cleanly above the fold.
  - Add Doctor & Date filters to Calendar and Appointments, collapse 8 zero-count appointment status pills into 5 stages with live counts, fix Dashboard 7-day strip clipping at `1280×720`, unify Clinic Schedule counters + inline `+` Add Doctor, and fix misleading empty-state copy.
- **Clinical Charting, Patient Profile & Rx Fixes**:
  - Fix Patient Profile tabs by aligning `patient_detail.html` with `.ui-pd-tab` styles, removing double-wrapped `.card` headers on Billing & Rx, and consolidating the 21+ above-the-fold buttons into focused primary actions (`Start Consultation`, `+ Book`, `Print`).
  - Fix Odontogram Lower Arch (`48`–`38`) checkbox/number collision and duplicate FDI labels by making the full tooth tile clickable and showing a single clean FDI number per tooth.
  - Upgrade Consultation Exam inputs to auto-growing, auto-saving `<textarea>` fields and fix `#dcSaveAndContinue` / `#completeConsultation` so unsaved exam notes are never silently dropped.
  - Add a neutral `"Select condition..."` placeholder to Medical Conditions so `Diabetes Mellitus (Type 2)` is never accidentally pre-selected.
- **Actionable Billing, Operations, Engagement & Cloud-Copy Hygiene**:
  - Add `+ New Invoice`, `+ Record Payment`, and `Pending Dues` filtering directly on `Billing & Ledger` (`/report/reports?module=billing`), remove duplicate `Export CSV` buttons, and unify the Reports filter bar across all 8 tabs.
  - Fix Lab vertical filter stacking + add `Expected Delivery Date`; remove wrong `Back to Account` links from Inventory and Expenses; add missing form fields (`SKU`/`Reorder Level` on Inventory, `Date`/`Notes` on Expenses) and preset category dropdowns + `-1`/`+1` quick stock adjust.
  - Fix Patient Connect `{Patient Name}` empty-clinic fallback and add 1-click `wa.me` WhatsApp Web recall so the module delivers immediate value while automated SMS APIs remain Coming Soon.
  - Fix Patient Guides SVG title truncation (`Dental Emergencies...`) and hide duration badges when no video URL is attached; add high-res Canvas PNG download (`1080×1080`) and simplified category tabs on Clinic Posters.
  - Streamline Onboarding to 4 required fields upfront (progressive disclosure for optional details), widen `Users` Role `<select>` so `"Doctor / Clinic Admin"` does not truncate, and scrub all remaining stale `"local"` / `"workstation"` / `"Send Now"` copy across Account & Backup, Support, and FAQ.

### Explicitly Out of Scope (Disputed / Non-Bugs)
- Admin Portal `/admin/doctors` KPI counter (`2 -> 4` was not reproducible in code; `kpiDoctors = String(list.length)` is accurate).
- Clinic Posters `Christmas` filter pill (already present at `cleaned-pages/social.html:130`).
- Live paid SMS/WhatsApp Gateway API integration (remains deferred per `HANDOFF.md` §6.3; replaced in UI with immediate `wa.me` deep links).

## Capabilities

### New Capabilities
- `scheduling-and-booking-engine`: Unified clinic-timings-driven slot generation, canonical 12-hour/DD-MMM-YYYY date-time formatting, 5-second single-picker Book Appointment modal, and Doctor/Date-filtered Calendar & Appointments queue workflows.

### Modified Capabilities
- `design-system-and-buttons`: Fix `<select>` caret decorator detachment, Bootstrap 4 radio/checkbox specificity, clean non-slashed-zero numeric typography, `768px` tablet scrollable pill rails, and modal ARIA/footer consistency.
- `navigation-and-findability`: Desktop sidebar viewport fit with sticky footer, single unified Add Patient modal across all entry points, removal of topbar currency switcher & redundant `Advanced Search` link, and deduplicated Dashboard/Directory CTAs.
- `patient-workspace-and-billing`: Styled `.ui-pd-tab` Patient Profile tabs without double-wrapped cards, streamlined Patient Directory search, and actionable `Billing & Ledger` cashbook (`+ New Invoice`, `+ Record Payment`, `Pending Dues`).
- `clinical-charting-and-rx`: Collision-free Odontogram tooth selection with single FDI labels, auto-saving `<textarea>` Consultation exam capture without silent data loss, and neutral Medical Conditions placeholder.
- `operations-and-clinic-polish`: Horizontal Lab filters + Due Date, Operations-scoped Inventory/Expenses forms & quick stock adjust, unified Reports filter bar & single `Export CSV`, functional `wa.me` Patient Connect recall, fixed Guides/Posters SVG/PNG export, streamlined 4-field Onboarding, widened Users Role select, and complete Cloud-Synced copy hygiene.

## Impact

- **UI & Styling**: `ui/tokens.css`, `ui/ui.css`, `ui/ui-a11y.js`, `ui/ui-flows.js` (requires `UI_ASSET_VER` bump `35 -> 36` across `lib/shell.js` and 4 auth/admin/onboarding templates + `npm run build:assets`).
- **SSR Shell & Views**: `lib/shell.js`, `lib/views.js`, `lib/seed.js` (no breaking D1 schema changes required; optional `due_date` on lab orders uses existing metadata/additive migration `0009` only if persisted as a dedicated column).
- **Worker & Templates**: `src/worker.js`, `src/mutations.js`, `cleaned-pages/*.html`, `cleaned-partials/dc_section1.html`.
- **Verification**: `npm run build:assets`, `npm run wasm:test`, `npm run test:security`, and Playwright viewport checks at `1440×900`, `1280×720`, `768×1024`, and `390×844`.
