# Proposal

## Why

Live desktop (`1440x900`) and mobile (`390x844`) exploration of Dentagram (alongside codebase inspection through `?v=34`) revealed severe usability and visual defects across the clinic workstation: doctors struggle to locate core workflows behind an ungrouped, collapsed `64px` icon rail and a 43-slot Dashboard wall; inconsistent Bootstrap 4 overrides and missing `.btn-xs` styles break button hierarchy and form alignment; Patient Detail Billing and Prescription live inside cramped modals with conflicting behaviors vs. Consultation tabs; and clinical charting suffers from intermittent blank Odontogram teeth and mobile table/arch overflows. A cohesive UI/UX overhaul is needed so practitioners can reach any patient, billing, prescription, or charting task in 1–2 predictable clicks across desktop and mobile.

## What Changes

- **Design System, Button Hierarchy & Responsive Tables (`ui/tokens.css`, `ui/ui.css`)**:
  - Introduce a strict 3-tier control height scale (`28px` compact/`.btn-xs`, `36px` form `sm`, `42px` primary `md`) matched across inputs, selects, and buttons.
  - Restore clear 6-variant button hierarchy (single `.btn-primary` per card/modal, distinct teal `.btn-outline-primary`, neutral `.btn-outline-secondary`, semantic `.btn-outline-warning`/`.btn-outline-danger`), eliminate `#divLab .btn` forced-teal overrides, remove global `<=768px` `* .btn` `!important` tap bloat, and style FullCalendar `.fc-unthemed` + `.ui-alert` spacing cleanly.
  - Fix `<=768px` `table.ui-responsive-cards` container overflows (`>390px`), inline card action clusters, empty-state cell formatting, and `More ▾` row action overflow menus on crowded tables.
- **Navigation, Findability & Dashboard Triage (`lib/shell.js`, `ui/ui-a11y.js`, `ui/ui-flows.js`, `cleaned-pages/home_index.html`)**:
  - Group the sidebar into *Clinical*, *Operations*, *Engagement*, and *Account*, default desktop (`>=1200px`) to expanded `220px` with a zero-FOUC pre-paint state script, fix `enhanceSidebarNav()` active-route matching across all subroutes, consolidate mobile navigation into a single `56px` topbar, and add `Ctrl+K` Command + Patient quick-jump search.
  - Reorganize the Dashboard into IST-period slot tabs (*Morning / Afternoon / Evening*) + a `+ New Patient` modal, placing Today's Queue first on mobile (`order-first order-lg-last`).
- **Tabbed Patient Workspace & Unified Billing (`cleaned-pages/patient_detail.html`, `lib/views.js`, `src/worker.js`, `src/mutations.js`)**:
  - Promote Patient Detail `Billing & Estimates`, `Prescriptions (Rx)`, `Radiographs & Files`, `Lab Orders`, and `Profile & Consents` from rail modals into primary inline workspace tabs alongside `Timeline`.
  - Unify Patient Detail and Consultation Tab 4 onto a shared Billing Ledger supporting unbilled procedure selection, duplicate-invoice prevention, staying open after invoice creation with immediate `Record Payment` + `Print Receipt` actions, labeled inline payment fields, responsive 2-column edit forms, and `Convert Estimate -> Invoice`.
- **Clinical Charting & Unified Prescriptions (`cleaned-partials/dc_section1.html`, `cleaned-pages/dental_consultation.html`, `lib/views.js`, `ui/ui-flows.js`)**:
  - Unify Consultation Tab 3 Rx with Patient Detail Rx: add `Edit`, `#uiRxMaster` catalog autocomplete, `Package Remedies` quick-apply, `Print Rx`, unified `Drug Allergy Warning` confirmation, neutral medicine placeholders (no `"Amoxicillin"` under Penicillin alerts), and 1-tap dosage/duration chips replacing prefilled dummy values.
  - Fix intermittent blank Odontogram tooth SVGs, add a Tab 1 `Chief Complaint, Diagnosis & Plan` card feeding `Preview & Print`, add per-condition color classes and individual condition `Delete`, add `Edit`/`Delete` on Tab 2 Procedures, and provide a mobile `2x8` Quadrant Grid with a sticky condition bar.
- **Operations, Reports, Media & Copy Polish (`cleaned-pages/{lab,reports,videos,support,profileview,settings}.html`, `lib/views.js`)**:
  - Remove the redundant `Module:` dropdown on Reports and add `Export CSV` to all 8 report tabs; add inline SVG category poster fallbacks on Patient Guides (`/home/videos`); fix the stuck store summary loader on `/home/support`; unify Fees/Expenses/Inventory edit patterns without prefilled dummy values; replace misleading `"Saved On-Device"` / `"Local Workstation"` copy with `"Cloud Synced (Isolated Clinic)"`.

## Capabilities

### New Capabilities
- `design-system-and-buttons`: Standardized 3-tier button/input/select sizing (`.btn-xs`–`md`), 6-variant semantic button hierarchy, FullCalendar theming, and overflow-free mobile table/card action layouts.
- `navigation-and-findability`: Grouped expanded desktop sidebar with zero-FOUC toggle, full active-route parity, unified `56px` mobile header, `Ctrl+K` Command + Patient jump palette, and IST-tabbed Dashboard triage with `+ New Patient` modal.
- `patient-workspace-and-billing`: Tabbed Patient Detail chart and unified Patient/Consultation Billing Ledger with unbilled procedure tracking, duplicate guard, stay-open invoice creation, labeled payment capture, receipt print, and Estimate-to-Invoice conversion.
- `clinical-charting-and-rx`: Parity-aligned Prescription workspace (edit, catalog, package remedies, print, unified allergy safety, non-prefilled chips) and Dental Consultation / Odontogram fixes (eager SVGs, Tab 1 exam card, color-coded conditions, row delete, mobile `2x8` quadrant grid).
- `operations-and-clinic-polish`: Tab-only Reports with 8-module CSV exports, Patient Guides SVG fallback thumbnails, working Support diagnostics, clean non-dummy Ops forms, and cloud-synced clinic copy.

### Modified Capabilities
- *(None — repository had no pre-existing OpenSpec specs prior to initialization.)*

## Impact

- **Styles & Shell**: `ui/tokens.css`, `ui/ui.css`, `lib/shell.js`, `ui/ui-a11y.js`, `cleaned-pages/{account_login,admin_login,admin_doctors,doctor_onboarding}.html`.
- **Client Workflows & Pages**: `ui/ui-flows.js`, `cleaned-pages/{home_index,patient_detail,dental_consultation,appointment_list,calendar,search,lab,reports,patientconnect,profileview,videos,support,faq,settings,social}.html`, `cleaned-partials/dc_section1.html`.
- **SSR & Backend Endpoints**: `lib/views.js`, `src/worker.js`, `src/db.js`, `src/mutations.js` (including `?v=35` `UI_ASSET_VER` bump and `npm run build:assets` regeneration of `./public` and `src/generated/templates.js`).
- **Verification**: `npm run build:assets`, `npm run wasm:test`, `npm run test:security`, and `playwright-cli` Desktop (`1440x900`) & Mobile (`390x844`) end-to-end verification (plus promoting pending `?v=34` + R2/migration `0008` alongside or prior to release).
