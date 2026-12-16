# Dentagram — Complete Engineering & QA Handoff

> **Repository:** `c:\Users\Abish\Desktop\REA`  
> **Platform:** **Dentagram** — Multi-tenant Dental Clinic Management System on **Cloudflare Workers + Normalized Cloudflare D1 SQLite**, with per-doctor `tenant_id` partitioning, PBKDF2-SHA256 (`100,000` iterations) per-doctor authentication, first-login clinic onboarding, Admin Doctor Provisioning Portal (`/admin/login`, `/admin/doctors`), real-time `Asia/Kolkata` (IST) clinical & financial KPIs, `bill_payments` ledger CRUD, branch filtering, drug-allergy/anticoagulant safety cross-checks, HTMX, and Rust WebAssembly helpers (`wasm/pulse-compute`).  
> **Last Updated:** `2026-12-16` (IST)  
> **Companion Files:**  
> - Git-ignored local passwords & IDs (**never commit**): `HANDOFF_CREDENTIALS.local.md`  
> - Marketing / Doctor walkthrough video (untracked binary, Remotion 4.0.550): `Dentagram-Doctor-Launch-Demo.mp4`  
> - Earlier real-time & clinical safety ledger add-on: `HANDOFF_ADDON_QA_REALTIME.md`  
> - Security & Playwright E2E regression suite: `test_multi_tenant_security.js`  
> - Full 14-Phase QA Report & 17-Bug Fix Verification: `C:\Users\Abish\Desktop\Dentagram-QA-Full\Dentagram-QA-Full-Report.md` & `Fix-Verification-Report.md`

---

## 1. Current Live Environment State (Verified)

| Resource | Current Value |
| :--- | :--- |
| **Live Base URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev` |
| **Doctor Sign-In URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev/account/login` |
| **Admin Portal URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev/admin/login` |
| **Active Worker Version (`100%`)** | **`9ab46094-216c-4f70-9337-d85a67dd29b1`** (`UI_ASSET_VER = '30'`, `Total Upload: 1395.63 KiB / gzip: 277.42 KiB`, `39 ms` startup) |
| **Worker Name & Config** | `pulse-digital-clinic` (`wrangler.jsonc`, compatibility date `2026-12-09`, `nodejs_compat`, Smart Placement, `REQUIRE_AUTH = "true"`) |
| **Cloudflare D1 Database** | `pulse-clinic-db` (`783bb76d-1773-4f28-b344-83ea7619a54d`) — **7 migrations applied** (`0001`–`0007`); no new migration required for `?v=30` (currency persisted in `clinic_meta`) |
| **Static Assets (`ASSETS`)** | `./public` (`91` built source assets -> `107` files incl. `/ui/*?v=30`, `public/_headers` with immutable caching incl. `/Content/ui/fonts/*` & `nosniff`, `0` dangling `sourceMappingURL` directives, NotoSansTamil fonts removed) |
| **Worker Secrets Configured** | `AUTH_SECRET` (rotated `2026-12-15`, HMAC-SHA256 cookie signing), `ADMIN_PASSWORD` (rotated `2026-12-15`, Admin Portal), `CLINIC_PASSWORD` (legacy fallback) |
| **Previous Deploys** | `3b63ea8e-942f-4b14-a55d-ad541ee4d412` (`?v=29` legal), `7cc8fd5c-950e-4779-a7a9-8c58b478805b` (`?v=29`), `57b8d14d-a377-4527-afa8-4905758146bf` (`?v=29` initial), `486a2899-6a7b-434e-bf8e-7f3a4125c7b9` (`?v=28`), `7cc6b23b-5971-4a69-969c-d75b958988e2` (`?v=27`), `2ea220fc-d0ff-44b0-85a8-d172290c74a4` (`?v=26`), `d939cb7d-b2a5-44d3-88b0-fefda39a9fa2` (`?v=25`), `ba66bb43-c0a7-4739-96da-ffbab96fdd7b` (`?v=24`) |

---

## 2. What Was Built & Fixed (Complete History Through `?v=30`)

### Phases A–D — Multi-Tenant Migration, Real-Time KPIs, IST Ledger & CSP Hardening
- Migrated from single-tenant JSON state to normalized Cloudflare D1 SQLite (`migrations/0001_initial.sql` through `0006_appointment_checkin_and_ledger.sql`) with strict composite tenant partitioning (`tenant_id`), `bill_payments` ledger CRUD, invoice voiding with audit reasons, and `checkins.appointment_id` per-visit status transitions.
- Built Admin Doctor Provisioning (`/admin/login`, `/admin/doctors`), isolated PBKDF2-SHA256 doctor auth (`/account/login`), D1 login brute-force rate limiting (8 attempts -> 15 min lock), `token_version` session invalidation, and forced first-login clinic onboarding (`/onboarding/profile`).
- Added `window.dentagramSync` (`BroadcastChannel('dentagram-sync')`, `storage`, `visibilitychange`, `focus`, `pageshow`, `X-Dentagram-Kpis` instant DOM header patching, and 15s visible-tab polling), `Asia/Kolkata` IST date/time anchoring across dashboard/charts/slots, paise-accurate INR grouping (`formatINR`), Rust WASM helpers (`wasm/pulse-compute`, `ui/pulse-wasm.js`), and CSP-safe declarative HTMX (`0` `hx-on::after-request` strings).
- Added clinical drug-allergy/interaction checks (Penicillin/Beta-lactam, NSAID/Aspirin, Sulfa, Local Anaesthetics, Warfarin/Anticoagulants) across Patient Detail & Consultation Rx forms.

### Phases E–F (`?v=23` & `?v=24`, Deployed at `ba66bb43...`)
- **Transport & Auth Privacy:** Enforced `301` `http://` -> `https://` redirects for non-local hosts; moved failed-login `UserName` & error state into an `HttpOnly` `DentagramLoginFlash` cookie with uniform non-enumerating copy (no `?u=` or `?error=` query strings); preserved `?returnUrl=` across signed-out routes incl. `/home/index`; bumped `token_version` on self-service password change (`/api/profile/password`).
- **Financial Concurrency & Validation:** Added atomic SQLite `ROUND(balance, 2) >= ROUND(?, 2)` guards in `addBillPayment` (`src/mutations.js`) and capped per-bill `today_collected` at `MIN(MAX(0, b.paid), SUM(bp.amount))` (`src/db.js`) so concurrent payments/voids never let `Today:` exceed `Total collected`; rejected `paid > total` and invalid totals with HTTP `400`.
- **Admin, Search & Clinical UI:** Added `#adminResetPwModal` & `#adminDeleteModal` confirmation dialogs; excluded `Pending setup` (`!d.profileCompleted`) from `#kpiActive`; added fallback clipboard copy & `'Copied!'` feedback on `#copyCredsBtn`; moved `#allergies2` out of collapsed Quick Add details; added confirmable duplicate-mobile warnings (`/home/index` & `/home/search`), `#searchAddPatientModal` reset on reopen, offline friendly error formatting, strict HTTPS YouTube/Vimeo allowlist on `/home/videos`, CSV formula neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'` in `src/security.js`), and deactivated-patient (`active = 0`) exclusions across slots/calendar/activity.

### Phase G (`?v=25`, Deployed at `d939cb7d-b2a5-44d3-88b0-fefda39a9fa2`) — Deep Live QA Verification Fixes
- **HTMX Detached-Form Self-Swap Fix (`ui/ui-flows.js`):** Forms whose `hx-target` replaces an ancestor container (`#PatientDetailsAccordions`, `#section2`, `#section3`) previously detached before `htmx:afterRequest` bubbled to `document`. Bound `{ once: true }` `handleHtmxAfterRequest` directly on `elt` during `htmx:beforeRequest` when `target.contains(elt)`, fixing `#MedicalCondition` (`Add Condition`) updating `#pdHeaderAllergyBanner`, timeline, and sync events.
- **Billing Form `novalidate` & Panel Error Clearing (`lib/views.js`, `cleaned-pages/patient_detail.html`):** Added `novalidate` + explicit JS validation (`empty description`, `total <= 0`, `paid < 0`, `paid > total`) on `uiAddBillForm_*` so HTML5 `min="0.01"` no longer blocks clearing a prior `"Bill saved."` banner on `-100`; added `setPanelValidationErr` to `.js-bill-add-pay`, `.js-ep-save`, and `.js-eb-save`.
- **`Open (0)` After-Hours Rollover Parity (`src/worker.js`, `ui/ui-flows.js`):** Capped `CANDIDATE_TIME_SLOTS` and `genSlotsFor` at `08:30 PM` to match Dashboard `BASE_SLOTS`, fixing `Book Next Slot` (`autoNext=1`) rolling cleanly to `09:00 AM` tomorrow when today shows `Open (0)`.
- **Synchronous `DD MMM YYYY` Past-Slot Guard & Off-Hours Alert (`ui/ui-flows.js`):** Compared both `todayIstVal` (`11/12/2026`) and `formatDisplayDateShort(todayIstVal)` (`11 Dec 2026`) before submitting past slots today; added an inline `Outside clinic hours` warning banner in `#uiQuickBookConflict` for `< 09:00 AM` or `> 08:30 PM` (such as `06:00 AM`) without blocking emergency/after-hours saves.
- **Medical History Alert Propagation & Consult `#tab3` Refresh (`lib/views.js`, `cleaned-pages/patient_detail.html`, `cleaned-pages/dental_consultation.html`, `ui/ui-flows.js`):** Included `p.medicalHistory` in `#pdHeaderAllergyBanner`, `#dcHeaderAllergyBanner`, and SSR `customizePatientPage`; cleared `data-dc-ssr-fresh` on `#section2`/`#section3`/`#section4` inside `ui:clinical-saved`; added `bleeding disorder` to the Warfarin/NSAID interaction rule in `wireRxAllergyCheck`.
- **Cross-Tenant `404` IDOR Parity (`src/worker.js`):** Returned HTTP `404` (`shell.renderNotFoundHtml(...)`) on foreign/unknown explicit `PatientID` in `/patient/patientcommunication`, matching `/patient/detail` and `/dental/consultation`.
- **Duplicate-Phone Debounce Race & Asset Version Parity (`cleaned-pages/home_index.html`, `cleaned-pages/search.html`, `lib/shell.js`, standalone HTMLs):** Cancelled pending duplicate-check timers and guarded async callbacks when `confirmedQuickDupPhone` / `confirmedSearchDupPhone` is active so `"Click Save again to continue anyway."` cannot be overwritten; aligned `UI_ASSET_VER = '25'` across `lib/shell.js` and `account_login.html`, `admin_login.html`, `admin_doctors.html`, `doctor_onboarding.html`.

### Phase H (`?v=26`, Deployed at `2ea220fc-d0ff-44b0-85a8-d172290c74a4`) — Fresh Independent QA 16-Bug Resolution & Migration `0007`
- **Backup Import Data-Loss Guard (`src/worker.js`, `cleaned-pages/profileview.html` — BUG-001):** Replaced silent `{}` fallback in `POST /api/local-store/import` with strict raw-body JSON & schema validation (`patients`/`appointments` arrays required, HTTP `400` before `replaceFullState`) and added client-side schema guard + `window.uiConfirm` overwrite warning dialog on `#importBackupInput`.
- **Atomic Slot Race, Terminal Check-In & Date/Status Guards (`src/db.js`, `src/worker.js`, `lib/store.js` — BUG-002, BUG-003, BUG-011, BUG-012):** Enforced single-statement atomic `INSERT ... SELECT ... WHERE NOT EXISTS` in `insertAppointment` (`CheckConflict: true` -> HTTP `409`); blocked `POST /home/patientcheckin` on `Completed`/`Cancelled`/`No-Show` appointments (`400`); rejected booking deactivated patients (`400`); added `isValidCalendarDateDDMMYYYY` (`2020–2035`, rejecting `31/02/2026`, `1900`, `2100` while preserving `2030` and `03:00 AM`).
- **Prior-Day Check-In Isolation, Legacy Payment Backfill & Optimistic Concurrency (`migrations/0007_qa_fresh_fixes.sql`, `src/db.js`, `src/worker.js`, `cleaned-pages/patient_detail.html` — BUG-004, BUG-005, BUG-006):** Added `checkins.checkin_date` (filtered to today IST across KPIs/Check Ins tab/badge), backfilled 1 `bill_payments` row per legacy non-voided paid/partial invoice (`legacy-pay-*`) for native Edit/Delete payment controls without inflating `Today:` collected, and added `patients.version` optimistic locking (`expectedVersion` -> HTTP `409` with reload prompt).
- **Sub-Paisa Validation, Onboarding Draft Retention & Mid-Form 401 UX (`src/worker.js`, `cleaned-pages/patient_detail.html`, `ui/ui-flows.js` — BUG-007, BUG-008, BUG-013):** Rounded currency before `<= 0` check in `parseStrictMoney` (`0.001` -> HTTP `400` instead of `500`); merged submitted fields into `draftAccount` on `/onboarding/profile` validation errors (keeping `<details open>` on password mismatch); surfaced clear HTTP `401` session-expired notice with new-tab `/account/login` link while keeping unsaved edits.
- **Patient Connect SSR & Tamil UCS-2, Admin Validation, Billing Report Voided Mode & Font Caching (`src/worker.js`, `cleaned-pages/patientconnect.html`, `cleaned-pages/admin_doctors.html`, `lib/views.js`, `scripts/build-assets.js`, `lib/shell.js` — BUG-009, BUG-010, BUG-014, BUG-015, BUG-016):** Matched Patient Connect SSR `Est. Cost` to `₹Math.ceil(credits * 0.5)` and detected non-ASCII/Tamil chars for 70/67-char UCS-2 SMS segments; rejected invalid Admin Login ID chars with HTTP `400` and cleared stale `#adminAlert` on success; displayed `Voided` in Billing Report & CSV `Mode` column; added `/Content/ui/fonts/*` immutable `Cache-Control`, returned HTTP `404` for foreign `GET /patient/getaddbill`, and bumped `UI_ASSET_VER = '26'`.

### Phase I (`?v=27`, Deployed at `7cc6b23b-5971-4a69-969c-d75b958988e2`) — Full 14-Phase Independent QA Audit & All 17-Bug Resolution
- **Full 14-Phase QA Audit (`RUN_SEED=205663609`, `RUN_TAG=jzj6c`):** Executed serialized live QA (`Phases 0–14`), local security/hostile/lockout (`Phase 13A`), M12 source/link integrity, M14/M15/M9/M10 device/a11y/fault/time-travel, M16 practising-dentist review, Chrome + Edge cross-browser checks, `3×150`-step seeded random walks, 210-patient volume/soak, and M3 backup oracle triangulation with Rule 4 negative self-test across `46/46` screens (`0` blank matrix cells, `0` secret leaks). Confirmed & double-reproduced `17` bugs (`0` Blocker, `7` High, `9` Medium, `1` Low), then fixed and verified all `17/17`.
- **Financial Exclusion, Terminal Check-In & Live Asset Sync (`src/db.js`, `src/worker.js`, `lib/shell.js`, standalone auth HTMLs — BUG-001, BUG-002, BUG-003):** Excluded `patients.active != 1` from `buildFinancialSummaryStmt`, `listDoctorAccountsWithStats`, and `getUsageState` so deactivated balances never inflate Dashboard KPIs; rejected `Cancelled`/`Completed`/`No-Show` check-ins and inactive patient check-ins with HTTP `400` in `/home/patientcheckin` and `/home/appointmentstatus`; bumped `UI_ASSET_VER = '27'` across `lib/shell.js` and the 4 standalone auth/admin HTMLs and deployed fresh `/ui/ui-flows.js?v=27` (`147,558` bytes, restoring `#PatientCasePaper` & Confirm Payment modal on live).
- **Clinical Safety, Reception Alerts, DOB/Guardian, Follow-Ups & Quick Add Reset (`src/db.js`, `src/worker.js`, `lib/seed.js`, `lib/views.js`, `ui/ui-flows.js`, `cleaned-pages/patient_detail.html`, `dental_consultation.html`, `appointment_list.html`, `home_index.html` — BUG-CLIN-01..06):**
  - Parsed `data-rx-allergies` JSON cleanly with deduplication in `#pdHeaderAllergyBanner` / `#dcHeaderAllergyBanner` (`BUG-CLIN-01`).
  - Loaded `patient_conditions` + `medicalAlerts` across Dashboard Schedule, Check Ins, Appointment List, and `GET /api/appointments`, rendering high-contrast alert badges (`BUG-CLIN-02`).
  - Expanded `wireRxAllergyCheck` + `medicalConditionsMaster` for Pregnancy/Lactation contraindications (`Doxycycline`, `Tetracycline`, `Ibuprofen`, `Diclofenac`, `Ketorolac`, `Ciprofloxacin`, `Metronidazole`), Diabetes + systemic steroids, and Hypertension + chronic NSAIDs/epinephrine caution (`BUG-CLIN-03`).
  - Prioritized valid `p.dob` over stale `p.age` in `computePatientAgeYears`, persisted `dob`/`age`/`emergencyContact` (and guardian aliases) in `/patient/editpersonalinformationpk`, and added DOB, Age & Guardian inputs to `Edit Patient Information` (`BUG-CLIN-04`).
  - Normalized & surfaced `consultations.followup_date` in `/report/followupsreport` plus `/report/export.csv?module=followups` (`BUG-CLIN-05`).
  - Reset `#male`/`#female` `Gender2` radio state in `resetQuickAddInputs()` (`BUG-CLIN-06`).
- **Async Race, Error Handling, WCAG AA Contrast, A11y & 320px Reflow (`lib/views.js`, `lib/shell.js`, `cleaned-pages/home_index.html`, `ui/ui-flows.js`, `ui/ui.css`, `ui/ui-a11y.js` — BUG-DA-01..06):**
  - Switched `.DayScrollItem` to `hx-sync="#AppointmentTimingsdiv:replace"` with monotonic sequence/`AbortController` guards so stale day-slot responses never overwrite newer clicks (`BUG-DA-01`).
  - Added `parseJsonResponse()` content-type/`SyntaxError` guards and `#uiGlobalErrorBanner` Retry handling for HTML `200` / HTMX `500` responses (`BUG-DA-02`).
  - Darkened `.btn-outline-warning` (`#7c5100`) and `.btn-outline-success` (`#146c43`) to pass WCAG 2.1 AA `>=4.5:1` contrast (`BUG-DA-03`); included doctor monogram in `#UserdropdownMenuButton` `aria-label` (`BUG-DA-04`); injected skip links, `<main id="main-content">`, and server + client Tamil `lang="ta"` tagging including `<option>` elements (`BUG-DA-05`); fixed `320px` header/tab clipping and bumped mobile header tap targets to `>=44x44px` (`BUG-DA-06`).
- **Crawl & Source Hygiene (`src/worker.js`, `src/security.js`, `lib/shell.js`, `scripts/build-assets.js` — BUG-LOC-01..02):** Added unauthenticated `GET/HEAD /robots.txt` (`200 text/plain`), `X-Robots-Tag: noindex, nofollow`, `<meta name="robots" content="noindex, nofollow">`, and stripped dangling `sourceMappingURL` directives from built vendor CSS/JS.
- **Repeatable QA Harness & `playwright-cli` Tooling (`qa/`):** Built `qa/run.js`, `qa/seeded_rng.js`, `qa/oracle_recompute.js` (with `--self-test` & `--self-test-fail`), `qa/insurance_suite.js`, `qa/phase13a_local.js`, `qa/m12_source_check.js`, `qa/phase10_suite.js`, `qa/edge_check.js`, and `qa/package.json` (`@playwright/cli` `^0.1.26` + `@axe-core/playwright`, leaving root `package.json` untouched). Installed `playwright-cli` skills locally & globally (`~/.agents/skills/playwright-cli`, `~/.claude/skills/playwright-cli`, `~/.gemini/config/skills/playwright-cli`) and added Rule 5 to `~/.gemini/GEMINI.md`.

### Phase J (`?v=28`, Deployed at `486a2899-6a7b-434e-bf8e-7f3a4125c7b9`) — Deep QA Bug Fixes + Adversarial `playwright-cli` & Browser Subagent Bug Hunt (13 Additional Fixes)
- **Billing, Clinical Safety, Scheduling & Shell Fixes (`src/worker.js`, `src/db.js`, `lib/shell.js`, `lib/views.js`, `ui/ui-flows.js`, `ui/ui-a11y.js`, `cleaned-pages/*`):**
  - Enforced active-patient parity (`active = 1`) in Billing/Financial reports & `billing-report.csv` and exported `0` for Voided `Amount`/`Paid`/`Balance`.
  - Added strict client + server clinical Vitals validation (rejects blank & impossible BP/Pulse/Temp/SpO2), Consultation billing overpayment (`paid > total`) validation, `₹0` expense rejection, reversed report date-range HTTP `400` + inline errors, and raised patient age cap to `120` (server `150`).
  - Distinguished true network failures (`status === 0`) from HTTP `4xx`/`5xx` responses across Add Bill, Edit Invoice, Vitals, Lab Partner, Videos, and Fees (never showing `"You are offline"` on server errors); fixed `/patient/detail` Add Prescription allergy/Warfarin warnings (`window.uiCheckRxFormSubmit` capture phase).
  - Enforced IST working hours (`09:00 AM – 08:30 PM`), no past dates/times, `<= 2` years ahead, and interval-overlap conflict detection (`HTTP 409`) by default on both create and reschedule; fixed Cancel on `Checked In` appointments; fixed Escape & stacked modal z-index/backdrop handling, auto-closing Add Bill modal, and non-stale Confirm Void refresh.
  - Fixed stray `!DOCTYPE html>` in `wrapTamilRunsInHtml()` (`lib/shell.js`), eliminated CLS (`0.0000`) on `/calendar/index` & `/home/appointmentlist`, disabled `Save Campaign Log (Coming Soon)`, cleared `localStorage["dentagram.syncPulse"]` on `/account/logoff`, restored instant `#searchPatientBadge` & Dashboard Active Patients freshness, and surfaced clear suspended-account copy on `/account/login`.
- **Adversarial `playwright-cli` + Visual Browser Subagent Hunt (13 Fixes):**
  - Enforced default overlap check on `/calendar/saveevent` (create + reschedule), rejected whitespace-only bill descriptions, out-of-bounds ages, and negative/whitespace Lab/Procedure/Inventory/Note/Rx inputs with HTTP `400`; added `module=inventory`, `module=consultation`, and `module=expenses` CSV exports + UI buttons (returning `400` on unknown modules); added Lab Partner Delete (`POST /lab/deletepartner` + UI button).
  - Fixed HTMX `htmx:beforeSwap` / `htmx:afterRequest` so HTTP `400` on `/home/expenses` Edit never wipes the ledger or fires `"Expense updated"` and `#uiGlobalErrorBanner` clears on next `2xx`; added `#editExpVendor` label, dynamic `Appointments (N)` filtered heading, consistent `₹` fee formatting, Patient Connect default max age `120`, tablet topbar dropdown `z-index` above `#mobSearch`, 10-digit phone validation on `/onboarding/profile` & Lab Partner, Block Slot `<select>` padding, and Edit Appointment past-slot parity.
  - Bumped `UI_ASSET_VER = '28'` across `lib/shell.js` and the 4 standalone auth/admin templates.

### Phase K (`?v=29`, Deployed at `3b63ea8e-942f-4b14-a55d-ad541ee4d412`) — 14-Bug Resolution, Full Live E2E Audit, Legal Pages & Production Launch Hardening
- **Optimistic Concurrency, Blocked Slots & Quick Book Resilience (`src/worker.js`, `src/db.js`, `cleaned-pages/patient_detail.html`, `ui/ui-flows.js`, `ui/ui.css` — BUG-01, BUG-02, BUG-12):**
  - Froze `capturedVersion` on Edit Info modal open so cross-tab `dentagram:refresh` cannot overwrite `expectedVersion`, added Address field (`#edAddress`), preserved modal with Reload prompt on HTTP `409`, and added positive save toast (`BUG-01`).
  - Enforced server-side blocked-slot overlap rejection (`HTTP 409`, `blocked: true`) in `/calendar/saveevent` (create & reschedule), exposed `blockedTimes`/`blockedSlots` in `/api/booked-times` and `/calendar/bookpatientappointment`, greyed out & disabled blocked slots in Quick Book picker, and guaranteed `#uiQuickBookSubmitBtn` reset on any `409`/error (`BUG-02`, `BUG-12`).
- **Clinical Safety, Prescriptions, Arch Notes & Patient Header (`src/worker.js`, `src/mutations.js`, `lib/views.js`, `cleaned-pages/patient_detail.html`, `cleaned-pages/dental_consultation.html`, `ui/ui-flows.js` — BUG-07, BUG-08, BUG-09, BUG-11, BUG-14):**
  - Added tenant-scoped Edit & Delete endpoints (`/patient/editprescription`, `/patient/deleteprescription`, `/dental/*` aliases) and UI controls on saved prescription rows (`BUG-07`).
  - Displayed `#pdHeaderAgeGender` (`Age · Gender`) in Patient Detail header (`BUG-08`); suppressed duplicate toast when `.ui-clinical-feedback` inline alert is visible inside open Vitals/Rx/Bill modals (`BUG-09`).
  - Synced `medicalConditions` and deduped `medicalAlerts` across Medical Alerts, inline Add Condition, and Edit Info, with dynamic 3-way Rx warning titles (`Pregnancy Contraindication`, `Drug Allergy Warning`, `Drug Interaction Warning`) (`BUG-11`).
  - Added tenant-scoped `POST /dental/deletearchnote` and visible Delete controls on both Upper and Lower Arch Notes rows (`BUG-14`).
- **Reports, CSV BOM, Fees Inline Errors, Stacked Modals & Mobile Tap Targets (`src/worker.js`, `lib/views.js`, `lib/shell.js`, `cleaned-pages/reports.html`, `cleaned-pages/admin_doctors.html`, `cleaned-pages/profileview.html`, `ui/ui-flows.js`, `ui/ui-a11y.js`, `ui/ui.css` — BUG-03, BUG-04, BUG-05, BUG-06, BUG-10, BUG-13):**
  - Swapped HTTP `400`/`422` inline error alerts on `/settings/*` forms instead of discarding to `#uiGlobalErrorBanner` (`BUG-03`); layered stacked `.ui-modal-backdrop.is-open` z-index + single-Escape top-modal-only close with focus return (`BUG-04`); enforced `>= 44px` mobile (`<= 480px`) tap targets with `0` overflow across login, admin login, dashboard, search pagination, appointment list, reports, and calendar (`BUG-05`).
  - Added 8th **Follow-ups** tab in Reports with a single visible dynamic `#reportExportCsvLink` across all 8 modules (`BUG-06`, `BUG-13`), prepended UTF-8 BOM (`\uFEFF`) to all `/report/export.csv` exports (`BUG-10`), added Inventory & Expenses sidebar links, refined Admin Doctors & Profile validation UX, added server-side HTTP `400` validation for blank `subject`/`message` on `POST /home/submitsupport`, published unauthenticated `/privacy` (Indian DPDP Act 2023) & `/terms` pages with `44px` mobile footer links on `/account/login` and `/admin/login`, rotated `AUTH_SECRET` & `ADMIN_PASSWORD`, pruned all demo/QA accounts (`0` live doctors), and bumped `UI_ASSET_VER = '29'` across `lib/shell.js` and all 4 standalone templates.

### Phase L (`?v=30`, Deployed at `9ab46094-216c-4f70-9337-d85a67dd29b1`) — Remove Tamil + Full 14-Currency Engine & Live Money Converter
- **Tamil Removal (`lib/shell.js`, `lib/views.js`, `ui/tokens.css`, `ui/ui.css`, `ui/ui-a11y.js`, `scripts/build-assets.js`, `src/worker.js`, `cleaned-pages/*`):** Stripped `NotoSansTamil` font bundling/`@font-face`, `wrapTamilRunsInHtml`, `annotateTamilTextNodes`, and Tamil-specific copy/presets (replaced with neutral `Unicode (Non-ASCII)` SMS detection).
- **Multi-Currency Engine & Atomic Conversion (`lib/store.js`, `src/db.js`, `src/mutations.js`, `src/worker.js`):** Added 14 currencies (`USD`, `EUR`, `GBP`, `INR`, `AED`, `SAR`, `AUD`, `CAD`, `SGD`, `JPY`, `CHF`, `NZD`, `MYR`, `ZAR`) persisted per tenant in `clinic_meta` (zero SQL migration needed), `GET/POST /api/currency` (with atomic `convertExisting: true` across bills, payments, procedures, fees, expenses, lab orders, payment requests, and estimates), `GET /api/currency/convert`, and `X-Dentagram-Currency` header.
- **Settings, Topbar & Onboarding Currency UI (`lib/shell.js`, `lib/views.js`, `ui/ui-flows.js`, `ui/ui.css`, `cleaned-pages/settings.html`, `profileview.html`, `doctor_onboarding.html`):** Added prominent `#settingsCurrencyCard` at top of `/home/settings`, Topbar `#uiCurrencyMenuBtn` / `#uiCurrencyPopover` switcher + zero-lag Quick Money Converter, Onboarding & Profile currency selectors, dynamic `window.dentagramCurrency.formatMoney(...)` across all billing/KPI/report/fee/expense views, and bumped `UI_ASSET_VER = '30'`.

---

## 3. Architecture & File Map

### Backend (`src/` + `migrations/`)
- `src/worker.js` — Main Cloudflare Worker entrypoint: HTTP->HTTPS redirect, Admin Portal (`/admin/*`, `/api/admin/*`), Doctor Auth & Onboarding (`/account/*`, `/onboarding/profile`), KPIs (`/api/dashboard/kpis`, `/home/kpis`), Appointments & Slots (`/calendar/*`, `/api/booked-times`, `/home/today*`), Clinical Panels & Billing CRUD (`/patient/*`, `/dental/*`), Lab/Videos/Reports/CSV (`/lab/*`, `/home/videos/*`, `/report/export.csv`), `/social/image` branded SVGs.
- `src/db.js` — Tenant-scoped (`requireTenantId`) D1 queries, `buildFinancialSummaryStmt`, `loadDashboardKpisOnly`, `loadDashboardActivityOnly`, `loadPatientWithTables`, `attachPaymentsToBills`, `deletePatient`, `listDoctorAccountsWithStats`.
- `src/mutations.js` — Write/readback D1 mutations (`addBillPayment` atomic balance check, `editBillPayment`, `editBill`, `voidBill`, `deleteBillPayment`, `deleteBill`, `recomputeBillFromPayments`, `addPatientMedicalConditions`, etc.).
- `src/auth.js` — PBKDF2-SHA256 (`100,000` iter), HMAC-SHA256 session tokens (`PulseAuth`, `DentagramAdmin`, `DentagramLoginFlash`), D1 login rate limiter, `token_version` enforcement.
- `src/security.js` — CSP (`'wasm-unsafe-eval'`), same-origin CSRF `403`, prototype-pollution stripping, `sanitizeEmbedUrl`, `safeCsvCell`, `sanitizeFilename`, HSTS/XFO/`no-store` headers.
- `src/messaging.js` — SMS & WhatsApp adapter (currently `Coming Soon`).
- `migrations/` — `0001_initial.sql`, `0002_seed.sql`, `0003_indexes.sql`, `0004_multi_tenant.sql`, `0005_bill_payments.sql`, `0006_appointment_checkin_and_ledger.sql`, `0007_qa_fresh_fixes.sql`.

### Shared Views, Frontend & WASM (`lib/`, `ui/`, `cleaned-pages/`, `cleaned-partials/`, `wasm/`)
- `lib/store.js` — IST timezone helpers (`CLINIC_TIMEZONE = 'Asia/Kolkata'`), `roundCurrency`, `formatINR`, `formatDisplayDate`, phone/date normalizers.
- `lib/shell.js` — Chrome & asset versioning (`UI_ASSET_VER = '30'`), `normalizeHtml`, skip-link/`<main>`/noindex helpers, dynamic topbar/sidebar + Currency Switcher & Converter (`#uiCurrencyMenuBtn`), `renderNotFoundHtml`.
- `lib/views.js` — All SSR HTML fragments (`BASE_SLOTS`, Dashboard slots/schedule/check-ins, `customizePatientPage`, `getPatientAllergyAlertList`, `renderClinicalPanelHtml`, `buildBillPanelHtml`, Reports, Settings, Profile subpages).
- `ui/ui-flows.js` — `window.dentagramSync`, `wireRxAllergyCheck` (capture phase), `openQuickBookModal` + `buildCustomScrollableTimePicker`, HTMX double-submit locking + detached-form `handleHtmxAfterRequest`, global search.
- `ui/ui-a11y.js` — Sidebar active highlighting (`profilePaths`, `patientPaths`, `settingsPaths`), focus management, modal Escape/trap handling, tooltips.
- `ui/pulse-wasm.js` & `wasm/pulse-compute/` — Rust WASM helpers (`pendingBalance`, `batchInvoiceTotals`, `rankPatients`, `filterRecords`, `filterSlotMask`, tooth masks) with JS fallbacks.
- `scripts/build-assets.js` — Builds `cleaned-pages/` (19), `cleaned-partials/` (9), `ui/`, and `captured-public-assets/` into `./public` and `src/generated/templates.js`.

---

## 4. Critical Engineering Invariants (Do Not Break)

1. **Always run `npm run build:assets` before `npm run test:security`.** (`npm run deploy` runs `build:assets` automatically via `wrangler.jsonc`, but local test scripts read `src/generated/templates.js` and `public/`.)
2. **Always bump `UI_ASSET_VER`** in `lib/shell.js` **plus** the 4 standalone auth/admin templates (`cleaned-pages/account_login.html`, `admin_login.html`, `admin_doctors.html`, `doctor_onboarding.html`) whenever editing `/ui/*` assets (`public/_headers` sets `max-age=31536000, immutable`).
3. **Never edit applied migrations (`0001`–`0007`).** Add `0008_*.sql` and apply locally first (`npm run db:migrate:local`) before remote (`npm run db:migrate:remote`).
4. **Never trigger > 5 failed logins against the shared live Worker IP** without knowing that `src/auth.js` enforces an 8-attempt, 15-minute `ip:<CF-Connecting-IP>` + `acct:<loginId>` D1 rate limit.
5. **Keep slot ranges & booking guards aligned across all 3 layers:** `09:00 AM – 08:30 PM` in `lib/views.js` (`BASE_SLOTS`), `src/worker.js` (`CANDIDATE_TIME_SLOTS`), and `ui/ui-flows.js` (`quickRanges`/`genSlotsFor`). As of `?v=28`, `/calendar/saveevent` rejects past IST dates/times, off-hours times (`< 09:00 AM` or `> 08:30 PM`), far-future dates (`> 2` years), and duration-overlapping slots (`409` by default on create & reschedule unless `ForceDoubleBook` is truthy), which `test_multi_tenant_security.js` verifies.
6. **Never commit secrets or unused legacy entrypoints:** Keep `HANDOFF_CREDENTIALS.local.md` out of git; Cloudflare Worker deployment does **not** use legacy `server.js` or `api/index.js`.

---

## 5. Verification Status & Current Workspace State

| Check / Suite | Scope | Latest Verified Result |
| :--- | :--- | :--- |
| `npm run build:assets` | `./public` (`91` source -> `107` files) + `src/generated/templates.js` (`19` pages, `9` partials) | **PASS** (`exit 0`, `?v=30`, `0` sourcemaps, `0` Tamil fonts) |
| `npm run wasm:test` | `cargo test --manifest-path wasm/pulse-compute/Cargo.toml --offline` | **7 / 7 PASSED** |
| `npm run test:security` | Local `wrangler dev` + local D1 + Chromium Playwright (`test_multi_tenant_security.js`) | **18 / 18 PASSED** |
| **Targeted Phase L Playwright (`?v=30` Multi-Currency & No-Tamil)** | Local `wrangler dev` + Chromium Playwright verifying 0 Tamil remnants, `/home/settings` Currency card + atomic `INR -> USD` `convertExisting`, Topbar `#uiCurrencyMenuBtn` switch to `EUR (€)` across Fees/Expenses/Reports, live Quick Converters (`$100 -> €92 / £79 / ₹8,400`), `390x844` `0px` overflow | **PASS** (`0` console/page errors, `0px` mobile overflow) |
| **Live Production Deploy & Smoke (`?v=30`)** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev` (`9ab46094-216c-4f70-9337-d85a67dd29b1`) via Playwright + HTTP | **PASS** (`v30Active: true`, `zeroTamilLive: true`, `/privacy` & `/terms` & `/account/login` & `/admin/login` all `200` with `0px` mobile overflow & `44px` legal links, `adminLoginOk: true`, `0` live doctor accounts, `0` console/page errors) |

### Scope Limits & Current State Notes
- **Untested outside Chrome/Edge & midnight window:** Bundled Playwright Firefox/WebKit binaries are not installed on host, and the live server `00:00–05:30 IST` real-clock midnight window was outside the execution hours (`13:43–14:04 IST` / `09:06–11:54 IST`; client/emulated midnight & leap-day checks passed `28/28`).
- **Git working tree:** All `?v=30` fixes (14-currency engine, Settings/Topbar converter, zero Tamil, `/privacy` & `/terms`, all 14+1 QA bugs) are deployed live at `9ab46094-216c-4f70-9337-d85a67dd29b1` and pushed cleanly to `origin/main` (only `Dentagram-Doctor-Launch-Demo.mp4` sits untracked in the repo root).
- **Live `/admin/doctors` & Secrets (Production Ready):**
  - All `17` legacy demo/QA accounts (`DG-1001`–`DG-1004`, `DG-QA*`, `DG-RT*`, `DG-FT*`, `DG-FTA*`) have been **pruned** (`0` accounts remain on `/admin/doctors`).
  - Both `ADMIN_PASSWORD` and `AUTH_SECRET` have been **rotated** on `2026-12-15` via `npx wrangler secret put` (new admin password stored in git-ignored `HANDOFF_CREDENTIALS.local.md`).
  - `/privacy` (Indian DPDP Act 2023) and `/terms` are **live** (HTTP `200`, unauthenticated, linked from `/account/login` and `/admin/login` with `44px` mobile tap targets). Bind a custom domain in Cloudflare Workers when ready.

---

## 6. Next Actions & Operational Commands

1. **Ready for real-clinic onboarding:** Sign into `/admin/login` (using the rotated password in git-ignored `HANDOFF_CREDENTIALS.local.md`) and provision real doctor accounts from `/admin/doctors`.
2. **Optional post-launch roadmap:**
   - Wire live SMS / WhatsApp credentials (`SMS_API_KEY`, `WHATSAPP_API_KEY`) in `src/messaging.js` and re-enable controls in `cleaned-pages/patientconnect.html`.
   - Bind Cloudflare R2 if clinics need binary X-ray/OPG/PDF file storage (currently `patient_files` is explicitly labelled `Reference Log Only`).
   - Add GST / HSN fields and FY sequential invoice numbering for GST-registered clinics.

```powershell
# Rebuild static assets + bundled templates (run before local tests or deploys)
npm run build:assets

# Run Rust WASM unit tests, core security suite, and repeatable QA suites
npm run wasm:test
npm run test:security
node qa/run.js phase13a
node qa/run.js m12
node qa/run.js phase10
node qa/edge_check.js
node qa/oracle_recompute.js --self-test
node qa/oracle_recompute.js --self-test-fail   # Expected exit 1 (Rule 4 negative check)

# Local / remote D1 migrations & status check
npm run db:migrate:local
npm run db:migrate:remote
npx wrangler d1 migrations list pulse-clinic-db --remote

# Deploy & inspect live Worker versions
npx wrangler deploy --dry-run
npm run deploy
npx wrangler deployments list | Select-Object -Last 8

# Rotate Cloudflare Worker secrets
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put AUTH_SECRET
```
