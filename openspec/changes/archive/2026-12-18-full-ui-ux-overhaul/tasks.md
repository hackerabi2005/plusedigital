# Tasks

## 1. Design System, Button Hierarchy & Navigation Shell

- [x] 1.1 Standardize tokens and CSS control scale in `ui/tokens.css` and `ui/ui.css` (`28px` `.btn-xs` / `36px` `.btn-sm` & `.form-control-sm` / `42px` `.md`, distinct teal `.btn-outline-primary`, remove `#divLab .btn` and `button[onclick*="Order"]` forced-teal overrides, replace global `<=768px` `* .btn` `!important` tap hammer with `.ui-tap` + `44px` label targets, theme FullCalendar `.fc-unthemed`, fix `.ui-alert` inline spacing, fix `table.ui-responsive-cards` `<=768px` row/empty-state overflow and inline card actions); verify with `npm run build:assets` and desktop/mobile CSS bounding-box checks showing `0px` table overflow.
- [x] 1.2 Upgrade `lib/shell.js` and `ui/ui-a11y.js` for grouped expanded desktop sidebar (`220px` default `>=1200px` with zero-FOUC `<head>` persistence script), `fa-users` Patients icon, full subroute active-state parity (`/home/profile`, `/home/faq`, `/home/support`, `/home/drugs`, `/inventory/index`, `/patient/addpatientfile`), unified `56px` mobile header, wider Currency popover selects, and `UI_ASSET_VER = '35'` across `lib/shell.js` and `cleaned-pages/{account_login,admin_login,admin_doctors,doctor_onboarding}.html` (plus `account_login.html` semantic heading fix); verify with `npm run build:assets` and Playwright checks confirming `<=56px` mobile header and active nav state on all subroutes.

## 2. Dashboard Triage, Ctrl+K Command Bar & Core Clinical Workspaces

- [x] 2.1 Implement `Ctrl+K` Command + Patient quick-jump palette and `+ New Patient` modal / Dashboard IST-period slot tabs (*Morning / Afternoon / Evening*) with mobile queue-first ordering (`order-first order-lg-last`) and `.DayScrollItem` mobile fix in `cleaned-pages/home_index.html`, `ui/ui-flows.js`, and `lib/views.js`; verify in Playwright (`1440x900` & `390x844`) that Today's Schedule and `+ New Patient` sit above the fold and `Ctrl+K` jumps to Billing/Rx/Lab/Patients.
- [x] 2.2 Promote Patient Detail `Billing & Estimates`, `Prescriptions (Rx)`, `Radiographs & Files`, `Lab Orders`, and `Profile & Consents` into primary inline workspace tabs alongside `Timeline`, add `More ▾` row action collapsing in `cleaned-pages/appointment_list.html` / `lib/views.js`, and fix `cleaned-pages/{calendar,search}.html` spacing; verify via `npm run test:security` and Playwright tab switching without modal loops or crowded 6-button rows.
- [x] 2.3 Fix Odontogram intermittent blank SVGs, add Tab 1 collapsible `Chief Complaint, Diagnosis & Plan` card feeding `Preview & Print`, wire condition color classes (`data-cond-cls`) and per-row condition delete, and add mobile `2x8` Quadrant Grid toggle + sticky condition pill bar in `cleaned-partials/dc_section1.html`, `cleaned-pages/dental_consultation.html`, and `ui/ui-flows.js`; verify in Playwright (`1440x900` & `390x844`) that all 32 tooth SVGs render on initial load with `0px` horizontal overflow.

## 3. Unified Billing, Prescriptions & Operations/Reports Polish

- [x] 3.1 Unify Patient Detail & Consultation Tab 4 Billing Ledger in `lib/views.js`, `src/worker.js`, `src/db.js`, `src/mutations.js`, and `ui/ui-flows.js` (selectable unbilled procedures, duplicate-invoice guard, stay-open after invoice creation with immediate `Record Payment` & `Print Receipt`, empty `placeholder=` amounts, disabled `Pending` mode when `Paid > 0`, 2-column responsive invoice/payment edit, `Convert Estimate -> Invoice`, and `lib/views.js:2778` `<div>` picker fix); verify via API/Playwright tests covering invoice creation, partial payment, duplicate block, and mobile `390px` layout.
- [x] 3.2 Unify Patient Detail & Consultation Tab 3 Prescriptions in `lib/views.js`, `src/worker.js`, and `ui/ui-flows.js` (add `Edit`, `#uiRxMaster` catalog autocomplete, `Package Remedies` quick-apply, `Print Rx`, unified `Drug Allergy Warning` confirmation, neutral medicine placeholders, 1-tap dosage/duration chips replacing prefilled values, and Tab 2 Procedures `Edit`/`Delete`); verify in Playwright across both Patient Detail Rx and Consultation Tab 3 with an allergic patient.
- [x] 3.3 Polish Operations, Reports, Guides, and Support pages in `cleaned-pages/{lab,reports,patientconnect,profileview,videos,support,faq,settings,social}.html` and `lib/views.js` (remove duplicate Reports `#reportModuleSelect` dropdown and enable `Export CSV` on all 8 modules, add inline SVG category posters for `/home/videos`, fix `/home/support` store summary loader, replace prefilled dummy `<input value=...>` values with placeholders, fix Inventory `col-md-1` Unit width and empty-state row formatting, and update `"Saved On-Device"` copy to `"Cloud Synced (Isolated Clinic)"`); verify all 8 report exports and Playwright desktop/mobile rendering.

## 4. Integration Build & End-to-End Verification

- [x] 4.1 Run `npm run build:assets`, `npm run wasm:test`, and `npm run test:security` locally and confirm all suites pass with zero template or security regressions.
- [x] 4.2 Run full `playwright-cli` Desktop (`1440x900`) and Mobile (`390x844`) end-to-end audit across all 17+ routes, Billing, Rx, Odontogram, Lab, Reports, and Support (`0` console/page errors, `0` unexpected 4xx/5xx, `0px` horizontal overflow, clean screenshots); clean up temporary `DG-UX01` only after verification completes.

## Workflow follow-up

- Coordinate remote Cloudflare R2 `pulse-clinic-files` provisioning and remote D1 migration `0008` before deploying `?v=35` to production.
- Archive `full-ui-ux-overhaul` after implementation and verification are complete.
