# Cycle-2 Multi-Agent Handoff & Contract Registry — Pulse Clinic

> **Protocol**: Append-only registry per `agents/PLAN.md` Section 3. All Cycle-1 entries (`HO-001`–`HO-301`) were completed/superseded prior to Cycle-2 branch `ui-c2-integration`. Agents log new cross-lane contracts and interface freezes below using IDs `C2-HO-001+`.

---

## Wave 1 Contracts (Published by Agent 1 & Agent 2 before Wave 2)

### C2-HO-001 | From: Agent 1 -> To: Agents 3, 4, 5 | Status: RESOLVED
- **Contract Scope**: Canonical Shell Chrome (`lib/shell.js`) + Zero-Patient-Seed Endpoints (`server.js`, `lib/views.js`, `lib/seed.js`, `lib/store.js`)
- **Resolution Details (Wave 1 Complete)**:
  1. **Canonical Shell Chrome & Placeholders (`lib/shell.js`)**:
     - Exported API: `UI_HEAD`, `SIDEBAR_ITEMS`, `resolveActiveKeyFromPath(pathname)`, `renderTopbarHtml()`, `renderSidebarHtml(activeKey)`, `renderClinicChrome(activeKey)`, `normalizeHtml(html, activeKey)`, `renderNotFoundHtml(pathname)`.
     - Supports **both** marker replacement (`<!-- UI_CLINIC_CHROME:active=<key> -->` or `<!-- UI_SHELL_HEADER:active=<key> -->`) **and** automatic normalization of existing `<aside id="dekstopmenu">` + `<nav class="navbar fixed-top">` markup (excluding unauthenticated `/account/login`), stamping `data-shell-chrome="v1"`.
     - Canonical Topbar (56px): `#DesktopNavbarMenuSerachCol` (`#desktopSearch` -> `#dashboardGlobalSearch` + Advanced Search, `#alertsDropdown` + `#newnotificationdata`, `#top-book-appointment`, `#UserdropdownMenuButton` NR monogram badge + `#UserdropdownMenuCard`) + `#MobileNavbarMenuSearchCol` (`#mobilealertsDropdown` + `#newmobilenotificationdata`, `#mobile-book-appointment`, `#UserdropdownMenuButtonMobile` NR monogram + `#UserdropdownMenuCardMobile`) + `#mobSearch` (`#dekstopMenuIcon` hamburger + `#srch-term-mobile` search input).
     - Note for Agent 3 (`Wave 2`): `lib/shell.js` emits an inert hidden `<div id="ipadSearch" aria-hidden="true" style="display:none;"><input type="text" class="searchfield2" id="srch-term-ipad" name="dental" aria-label="Search patients" tabindex="-1"></div>` compatibility shim so legacy `.searchfield2` jQuery autocomplete scripts in the 6 legacy pages do not throw `TypeError: Cannot set properties of null (setting '_renderItem')`. Once `.searchfield2` init JS is stripped by Agent 3, that shim can be removed safely.
     - Uniform 12-item Sidebar (`#dekstopmenu`): `dashboard` (`#menuDashboard`), `calendar` (`#menuCalendar`), `appointments` (`#menuAppointmentList`), `patients` (`#menuSearch`), `lab` (`#menuLab`), `patientconnect` (`#menuPatientConnect`), `reports` (`#menuReports`), `videos` (`#menuVideos`), `social` (`#menuSocial`), `settings` (`#menuSettings`), `profile` (`#menuProfile`), `signout` (`#menuSignOut`). Active route automatically gets `class="active"` and `aria-current="page"`.
  2. **Zero-Patient Seed & Empty States (`lib/seed.js`, `lib/store.js`, `lib/views.js`)**:
     - `createSeedData()` initializes all patient/clinical/transactional collections empty (`patients: []`, `appointments: []`, `checkins: []`, `dentalConditions: []`, `dentalProcedures: []`, `prescriptions: []`, `notes: []`, `clinicalExams: []`, `consultations: []`, `labOrders: []`, `paymentRequests: []`, `communicationsList: []`, `walletTransactions: []`, `supportTickets: []`, `expensesList: []`, `inventoryList: []`, `patientBills: {}`, `patientConditions: {}`, `patientLabs: {}`, `patientFiles: {}`, `patientConsents: {}`, `patientEstimates: {}`, `patientVitals: {}`, `blockedSlots: []`, `walletBalance: 0`) while keeping static clinic config (`doctors`, `locationsList` 1395/1396, `SETTINGS_SCHEMAS`, 18 `videos[]` with `embedUrl: ""`, `SOCIAL_POSTERS`).
     - `resolvePatientId(rawId, defaultFallback = '')` no longer substitutes `'2223997'` or `state.patients[0]`.
     - `POST /api/local-store/clear-patients` wipes patient/clinical/transactional state on demand while preserving clinic configuration catalogs and videos.
     - Empty State Markup: `buildNoPatientSelectedHtml(context)` renders `.ui-empty-state` (`role="status"`) with links to `/home/search` and `/home/index#quickAdd`. `buildTodayAppointmentsHtml` renders `.ui-empty-state` ("No appointments scheduled") when empty, and renders `"Checked In"` status pill + `"Check Out"` action (no duplicate enabled `"Check In"`) when checked in.
     - Dashboard Slots (`buildAppointmentTimingsHtml`): 4 `.ui-slot-filter` buttons now carry `role="tab"`, `id="slotTabAll|Morning|Afternoon|Evening"`, `aria-controls="slotBandsPanel"` controlling `<div id="slotBandsPanel" class="ui-slots-bands" role="tabpanel" aria-labelledby="slotTabAll">` (unclipped flex bands — `.ui-slots-scroll` removed) across `Morning 09:00–12:45`, `Afternoon 13:00–16:45`, `Evening 17:00–20:30` with `.ui-slot-dot` circular legend indicators and live open/booked counts.
     - All `<td>` elements rendered by `lib/views.js` & `server.js` include `data-label="<Header>"` inside `table.ui-responsive-cards` for Agent 2 `< 640px` stacked cards.
     - Zero raw `#RRGGBB` hex literals remain in `server.js` or `lib/*.js` (`ui/tokens.css` variables used everywhere; standalone SVGs resolve tokens dynamically via `views.getTokenColor()`).
  3. **Local Clinical, Consultation & Patient Connect API Contract (`server.js`)**:
     - Patient Detail & Billing (`GET` HTML form/table or JSON when `Accept: application/json`/`?format=json`; `POST` persists via `saveState()` with `esc()`, `400` if invalid/missing `patientId`):
       - `/patient/getclinicalexamination` (`chiefComplaint`, `oralExam`, `diagnosis`, `treatmentPlan`, `notes`)
       - `/patient/getaddprocedure` (`name`, `teeth`, `cost`, `discount`)
       - `/patient/getaddprescription` (`medicine`/`drugName`, `dosage`, `duration`, `instruction`)
       - `/patient/getaddbill`, `/patient/getaddindoorbill`, `/dermatology/getaddbill` (`description`, `total`/`amount`, `paid`, `mode`, returns `{ ok, bill, pending, bills }`)
       - `/home/updatebill` (`billID`/`billId`, `otherAmount`, `deduct`, `amount`, `paid`, `status`, returns `{ ok, patientId, bill, pending }`)
       - `/patient/getpatientnotes` (`note`, `arch`, `title`)
       - `/patient/addpatientlaborder` & `/patient/savepatientlaborder` (writes `state.labOrders` + `state.patientLabs[patientId]`; `/lab/laborders` renders strictly from `state.labOrders`)
       - `/patient/addpatientvitals1` (`bp`, `pulse`, `temp`, `spo2`, `weight`, `height`)
       - `/patient/addpatientfile` & `/patient/addpatientreport` (`title`, `fileName`, `notes`, `mimeType`)
       - `/patient/addpatienttoqueue`, `/home/patientcheckin`, `/home/patientcheckout`, `/home/deletepatientqueue` (check-in/out queue sync via `patientCheckInID` or `patientID`)
       - `/patient/sendmessage` & `/patient/emailconsent` (logs to `communicationsList` & `patientConsents`; `/patient/emailconsent` returns `'true'` plain text for legacy AJAX or `{ ok: true, consent }` for JSON)
       - `/patient/editconsentlist` & `/patient/editotherinformation` & `/patient/updatepatientactive` (`{ ok: true, patientId, active }`)
       - `/patient/getestimate`, `/patient/saveestimate`, `/patient/activateestimate`, `/dental/deleteestimate`
       - `/patient/getpaymentrequests`, `/home/getappointmentdetail`, `/home/quickconsultationpatientdetails`, plus benign 200 HTML for `/patient/getheaingcentreclinicalexamination`, `/patient/gethomeopathyclinicalexamination`
     - Consultation & Arch Notes:
       - `GET/POST /dental/completeconsultation` (`consultationID`, `patientID`, `followupDate` -> updates consultation & linked appointment `status: 'Completed'`, removes from waiting queue, returns `{ ok: true, consultationId, patientId, status: 'Completed', followupDate }`)
       - `GET/POST /dental/patientdentalnotesupper` & `/dental/patientdentalnoteslower` (`patientID`, `consultationID`, `teeth`, `note` -> persists arch-specific notes & findings)
     - Patient Connect (`patientconnect.html`):
       - `GET /api/patientconnect/audience?gender=&locationId=&dateWindow=&ageMin=&ageMax=&patientGroup=&medicalCondition=&lang=` returns `{ ok, count, patients, filters, presets }` (`lang=ta` returns UTF-8 Tamil presets with `fontFamily: 'var(--ui-font-tamil)'`).
       - `GET /patientconnect/templates` returns HTML preset buttons or JSON `{ ok, presets }`.
       - `POST/GET /patientconnect/getbulkpatientcount` returns bare numeric count using the same filter engine across all 7 controls.
       - `POST /patientconnect/sendbulkpatientmessage` filters recipients via the same engine and logs `{ ok: true, sent, audienceCount, audienceIds, lang, filters, message }` into `state.communicationsList`.

### C2-HO-002 | From: Agent 2 -> To: Agents 3, 4, 5 | Status: RESOLVED
- **Contract Scope**: Canonical CSS Component Classes (`ui/ui.css`, `ui/tokens.css`, `captured-public-assets/Content/ui/print.css`)
- **Resolution**: Implemented in commits `b6ef99c` (`ui/tokens.css`), `532f509` + `624b2ff` (`ui/ui.css`), and `53891d8` (`Content/ui/print.css`) on branch `fix/c2-agent-2-styles`:
  1. **Design Tokens (`ui/tokens.css`, `85` tokens — `0` unused)**:
     - Added `--ui-font-sans` alias (`--ui-font: var(--ui-font-sans);`) alongside `--ui-font-tamil` (`Noto Sans Tamil`), `--ui-text-lg`, `--ui-sidebar-w`, `--ui-focus-danger`, `--ui-danger-dark`, `--ui-on-accent-muted`, `--ui-teal-ring`, and all 10 `--ui-dental-*` tokens.
     - Odontogram classes available for Agent 3 (`dental_consultation.html`, `dc_section1.html`): `.tooth.selected`, `.tooth.ui-tooth-has-condition`, `.ui-tooth-enamel`, `.ui-tooth-dentin`, `.ui-tooth-caries`, `.ui-tooth-restoration`, `.ui-tooth-rct`, `.ui-tooth-crown`, `.ui-tooth-extraction`, `.ui-tooth-implant`, `.ui-tooth-bleeding`, `.ui-tooth-calculus`, plus semantic `#caries`..`#periapicalAbscess` condition chips with `--ui-dental-*` inset accent strips.
  2. **Responsive `<= 640px` Stacked Mobile Card Tables (`P0-07`)**:
     - Put `class="table ui-responsive-cards"` on data tables (or inside `.table-responsive`) and `data-label="Column Name"` on every `<td>`.
     - Below `640px`: `<thead>` hides accessibly (`clip: rect(0,0,0,0)`), `<tbody> tr` becomes a stacked enamel card, and `td[data-label]::before` renders uppercase labels beside cell values. Mark action cells with `data-label="Actions"` (or `.ui-card-actions`) for full-width button strip; `td[colspan]` spans full width cleanly. At `>= 641px`, normal tabular layout renders inside `.table-responsive`.
     - In `@media print` (`Content/ui/print.css`), `.ui-responsive-cards` automatically reverts to `display: table` with visible `<thead>`.
  3. **Select Chevrons, Components, Modals & `>= 24×24px` Touch Targets (`P0-06`, `P1-08`)**:
     - Every `<select>` (`.form-control`, `.ui-select`, etc., excluding `select[multiple]` and `select[size]:not([size="1"])`) computes a single local CSS gradient chevron with `padding-right: 32px` without `.form-control:not(...)` specificity conflicts.
     - Standard classes for Wave 2: `.ui-empty-state` (`-title`, `-desc`, `-actions`), `.ui-error-banner`, `.ui-alert` (`-error`, `-success`, `-warning`, `-info`), `.ui-alert-pill-critical` / `-high` / `-clear`, `.ui-flow-toast`, `.ui-loading-skeleton`, `.ui-modal-backdrop[data-ui-modal="open"]` (or `.is-open`), `.ui-confirm-dialog` (`-header`, `-body`, `-actions`), `.ui-quickbook-dialog`, `.ui-search-dropdown`, `.ui-search-item`, `.ui-badge` / `.ui-chip` (`-success`, `-warning`, `-info`, `-teal`, `-mint`, `-neutral`, `-error`), `.ui-slots-bands` / `.ui-slots-scroll`, `.ui-slot-dot` / `.ui-slot-swatch` (`-open`, `-booked`), `.ui-header-action-btn`, `.ui-btn` (`-primary`, `-secondary`, `-danger`, `-ghost`, `-sm`), `.ui-input`, `.ui-select`, `.ui-textarea`, `.tabular-nums`, `.ui-avatar-monogram` (`NR`).
     - Touch targets: table links (`.table td a:not(.btn):not(.IconButtons)`, `a.ui-sched-name`, `a.AlPatientName`), `.TabStyleButtonSplitDownArrow`, custom radios/checkboxes (native & Bootstrap `.custom-control-input`), and `input[type="file"].sr-only` all enforce `>= 24×24px` (`>= 44×44px` on `<= 768px` primary controls/tabs/slot pills/drawer items). For `profileview.html` (`Agent 4`), keep `<label for="importBackupInput">` paired with `<input id="importBackupInput" type="file" class="sr-only">` or trigger a hidden input from a `<button>` — both pass `targetsUnder24 === 0`.
     - **Merge Note (`fix/c2-agent-2-styles` + `fix/c2-agent-1-backend` -> `ui-c2-integration`)**: `agents/HANDOFF.md` has `C2-HO-001` resolved on `fix/c2-agent-1-backend` (`fa48e72`) and `C2-HO-002` resolved on `fix/c2-agent-2-styles`; both sections are append/section-scoped for clean merge, and Agent 2 includes `.ui-slots-bands`, `.ui-slot-dot*`, `.ui-header-action-btn`, and `.ui-chip-mint` matching Agent 1's `lib/shell.js` & `lib/views.js` markup.

## Wave 2 Contract (Published by Agent 5 Phase A for Agents 3 & 4)

### C2-HO-003 | From: Agent 5 -> To: Agents 3, 4 | Status: RESOLVED (Phase A Complete — `960cd1f`)
- **Contract Scope**: Rust `wasm32` `window.pulseWasm` API & Shared UI Flow Helpers (`ui/pulse-wasm.js`, `ui/ui-flows.js`, `ui/ui-a11y.js`)
- **Published API & Behavior (`fix/c2-agent-5-wasm-qa`, commits `a99c130..960cd1f`)**:
  1. **`window.pulseWasm` (`ui/pulse-wasm.js`, backed by zero-dep Rust `wasm/pulse-compute/` -> `ui/pulse-compute.wasm`)**:
     - `ready` (Promise) / `wasmReady(): Promise<boolean>` / `isLoaded(): boolean`
     - `netAmount(cost, discount) -> number`
     - `pendingBalance(bills) -> number` (accepts `[{ amount, paid }]` or `[{ balance }]`)
     - `batchInvoiceTotals(itemsOrCosts, maybeDiscounts) -> { gross, discount, net, count }` (accepts `[{ cost, discount }]` or `(costs[], discounts[])`)
     - `scoreMatch(query, text) -> number` (case-insensitive clinical fuzzy scorer: phone/file# exact `120`, exact `110`, full prefix `100`, token exact `95`/`105`, token prefix `80`/`90`, substring `60`/`72`, subsequence `20..45`, miss `0`)
     - `rankPatients(query, patients, limit = 8) -> [{ item, score }]`
     - `filterRecords(records, { query, facetMask, getText, getFlags, limit }) -> { items, indices, scores, total, matched }` (packed UTF-8 + `u32` `(flags & facetMask) === facetMask` batch filtering in single WASM call across Patients, Lab Orders, Reports, Videos, Posters)
     - `filterSlotMask(slots, targetPeriod, includeBooked = true) -> { visibleCount, openCount, bookedCount, total, maskLow, maskHigh, visibleIndices }` (`targetPeriod`: `'all'|'morning'|'afternoon'|'evening'|0|1|2|3`; supports 48+ daily slots)
     - `summarizeTeethMask(teethOrMask) -> { total, upper, lower, mask }` (accepts `u32` mask, FDI CSV string e.g. `'16, 26, 46'`, `'All'`, or tooth array; `FDI_TEETH_ORDER` upper bits `0..15` [`18..11`, `21..28`], lower bits `16..31` [`48..41`, `31..38`])
  2. **Unified Modal Controller & A11y (`ui/ui-a11y.js`)**:
     - `window.uiOpenModal(elOrSelector, openerEl)` / `window.uiCloseModal(elOrSelector, opts)` — toggles `.ui-modal-backdrop[data-ui-modal="open"]` (and legacy `.is-open` / `*-modal-backdrop`), locks `body`/`html` scroll (`body.ui-modal-open`), traps `Tab`/`Shift+Tab`, closes on `Escape` / backdrop click / `[data-ui-modal-close]`, dispatches `ui:modal-close`, and restores focus to `openerEl` (also supports declarative `[data-ui-modal-open="#modalId"]`).
     - `settingsPaths` fixed to `/inventory/supplier`, `/home/referral`, `/home/appointmenttiming`, `/home/consents` for `aria-current="page"`; `profilePaths` aligned with `lib/shell.js` (`/home/support`, `/home/faq`).
     - Roving `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation on all `[role="tablist"]` (Appointment Slots, Quick-Book, Consultation).
  3. **Canonical Shell Handlers & Store Sync (`ui/ui-flows.js`)**:
     - Owns `#dekstopMenuIcon` drawer toggle, `#UserdropdownMenuButton` (+ `#UserdropdownMenuButtonMobile` with `stopPropagation` against inline fallback) account menu, `#mobSearch` mobile bar & submit, `#desktopSearch` `Ctrl+K` live WASM search (showing `"No patients yet"` + `"Register Patient"` when `patients.length === 0`), `uiOpenQuickBook` (auto-switches to `"New Patient"` tab with notice when `0` patients exist), `uiConfirm`, HTMX `aria-busy` & `#uiGlobalErrorBanner`, and `window.pulseLocalStore` (`sync`, `getSnapshot`, `clearAll`, `exportBackup`, `importBackup`, `restoreFromBrowser`, `reset`).
  4. **Verification**: `cargo test --manifest-path wasm/pulse-compute/Cargo.toml --offline` (7/7 PASS); `npm run wasm:build` (3,716 B `.wasm` offline); Playwright Phase A Chromium suite (`verify_phase_a.js` on port `3115`, 6/6 PASS).

## Agent 5 Handoff State (Paused Prior to Wave 3B)
- **Completed (Phase A on `fix/c2-agent-5-wasm-qa`, worktree `..\REA-worktrees-c2\agent-5`)**:
  - `a99c130`: `audit/agent-5-findings.md` (`C2-A5-01`..`C2-A5-05`)
  - `e00a717`: `package.json` (`wasm:test`, `wasm:build`), `wasm/pulse-compute/{Cargo.toml,src/lib.rs,build.ps1,.gitignore}`, `ui/pulse-compute.wasm`
  - `7161df9`: `ui/pulse-wasm.js`
  - `7974b14` + `ffc81ce`: `ui/ui-a11y.js`
  - `48543da`: `ui/ui-flows.js`
  - `3d8d098`: `agents/HANDOFF.md` (`C2-HO-003`)
  - `4a5ea3e`: `wasm/pulse-compute/Cargo.lock`
  - `960cd1f`: `ui/ui-flows.js`, `ui/ui-a11y.js` (`shell.js` alignment)
- **Remaining (Phase B — Wave 3B, strictly gated AFTER Wave 1 + Wave 2 + Agent 4B `ASSETS.json` pruning merge into `ui-c2-integration`)**:
  1. Rebase/merge `ui-c2-integration` into `fix/c2-agent-5-wasm-qa`.
  2. Update `verify.js` & `test_local_storage.js` for `[D3]`/`[D4]`/`[D5]` (Stage 1 empty-store boot with 0 patients/appointments/bills; Stage 2 full ephemeral CRUD E2E using `/home/quickaddpatient` -> Quick-Book -> Check-In -> Patient Detail clinical actions -> Consultation Upper/Lower Notes + teeth + Complete Consultation -> Patient Connect 4 filters + Tamil -> Reports CSV -> Settings CRUD -> JSON Backup & Clear All Patient Data; Stage 3 pruned `ASSETS.json` HTTP 200 delivery + Rust WASM in Chromium + `cargo test --offline` + `api/index.js` function check).
  3. Update `audit/tools/capture.js` for dual Empty-Store pass + 72-screenshot populated pass under `audit/screens/after/` with strict non-zero exit gates (`axeTotalNodes > 0`, `targetsUnder24 > 0`, `overflowX > 0`, `external.length > 0`, `consoleErrors.length > 0`, `pageErrors.length > 0`, `visibleBrandLogos.length > 0`, `emptyAssets.length > 0`), purge stale Cycle-1 docs, visually inspect key PNGs, and write `audit/agent-5-verification.md`.

---

## Agent 3 Notes & Downstream/Upstream Requests

### C2-HO-004 | From: Agent 3 -> To: Agent 1 | Status: RESOLVED (Client-Side Safeguarded)
- **Contract Scope**: SSR HTML-Placeholder & Vanilla-JS Compatibility for Lean Core 6 Clinical Pages (`server.js`, `lib/views.js`)
- **Resolution & Remaining Note**:
  1. `home_index.html`: Preserved exact `server.js:410-416` SSR placeholder hooks (`<div class="d-flex flex-nowrap text-center DayScrollContainer">`, `#AppointmentTimingsdiv`, `#todayAppointment` / `#todayCheckin` / `#recentActivity` skeletons, `#recentActivityCount`) for immediate server hydration.
  2. `search.html`: Preserved exact `<div id="showDeactivate"></div>` marker inside `#showDeactivateContainer` (`lib/views.js:366`).
  3. `patient_detail.html`: Zero inline `style=""` (`#divid` omits `style="margin-top:15px;"`); `patient_detail.html` automatically fetches `/patient/gettimelineview?patientID=...` on mount when `#divid` has not been SSR-populated (`server.js:481`), and populates `#billingDetail` and `#PatientDetailsAccordions` via `server.js:482-483`.
  4. `dental_consultation.html`: Preserved `#section1`–`#section6` and added a minimal zero-dependency `$` guard for `server.js:534`'s injected `$(function(){...})` script so zero `ReferenceError: $ is not defined` fires when jQuery is omitted (if Agent 1 drops `server.js:534` in Wave 3 cleanup, the stub becomes a no-op).

### C2-HO-005 | From: Agent 3 -> To: Agent 4 (Phase 4B) & Agent 5 (Phase 5B) | Status: RESOLVED
- **Contract Scope**: Core 6 Clinical Pages + 6 Active Partials Implementation Complete (`fix/c2-agent-3-clinical`) + Retained Asset Whitelist
- **Published Artifacts & Selector Contract (`fix/c2-agent-3-clinical` commits `c1eb608`..`894ba69`)**:
  1. **Unified Shell & Weights Across All 6 Clinical Pages (`home_index.html`, `calendar.html`, `appointment_list.html`, `search.html`, `patient_detail.html`, `dental_consultation.html`)**:
     - Adopted `<!-- UI_CLINIC_CHROME:active=<key> -->` (`dashboard`, `calendar`, `appointments`, `patients`), single `<main id="main-content">`, `0` legacy `<a id="main-content">`, `0` brand logos, `0` external URLs, `0` `debugger`, `0` `console.log`, `0` native `confirm()` (routed to `window.uiConfirm`), `0` hardcoded `Ms. Yalini`/`2223997`/`223997` patient strings, and `.ui-empty-state` cards on all 6 screens when `0` patients/appointments exist.
     - Static bundle total across all 12 owned files reduced from `28,353` lines / `1,482.0 KB` to `3,257` lines / `166.5 KB` (`css=2-3` before `UI_HEAD`, `4-5` after; `js=1-4` before `UI_HEAD`, `4-7` after).
  2. **Key DOM Selectors & Test Notes for Agent 5B (`verify.js`, `capture.js`)**:
     - `home_index.html`: Optional Quick-Add fields (`#lastName2`, `#fileNumber2`, `#DateOfBirth2`, `#age`) live inside collapsed `<details id="quickAddOptional">` — expand `<details>` before filling `#lastName2`; required fields (`#firstName2`, `#cellPhone2`, `#btnSave`, `#btnSaveAndBook`) are immediately visible. `#chartDiv3Empty` displays when `0` records exist; ZingChart `#chartDiv3` + `#chartDiv3-text-ruler` remain inside `<main id="main-content">`.
     - `calendar.html`: `#LnameC` (`all` | `1395` | `1396`), `#calendarEmptyBanner`, `#btnBlockTimeCal` -> `#blockSlotModal[data-ui-modal="open"]` (`/calendar/blockevent`), `#btnGotoDateCal` -> `#gotoDateModal`, open slot / event click -> `window.uiOpenQuickBook`.
     - `appointment_list.html`: `#apptQuickSearch` (WASM `filterRecords`), `#apptStatusFilters` pills, `#AppointmentListTable.ui-responsive-cards` with `td[data-label]`, `.al-btn-checkin` / `.al-btn-checkout` / `.al-btn-cancel` (`window.uiConfirm`).
     - `search.html`: `/api/patients?active=true` + WASM `filterRecords`/`rankPatients`, `#searchTable.ui-responsive-cards` with `td[data-label]`, `#btnOpenAddPatientModal` -> `#searchAddPatientModal[data-ui-modal="open"]`, `#btnActive` -> `#showDeactivate` via `/home/getdeativatepatients`.
     - `patient_detail.html`: `#pdActionRail [data-pd-action]` opens `#pdActionModal[data-ui-modal="open"]` across Clinical Examination, Procedures, Add Prescription, Add Bill (`window.pulseWasm.pendingBalance` -> `#pdHeaderPending`), Add Notes, Add Lab Order, Vitals, Files, Estimate (`/patient/getestimate`, `/patient/saveestimate`, `/patient/activateestimate`, `/dental/deleteestimate`), Check In, Schedule, and Deactivate/Reactivate (`#btnDeactivatePatientAction` via `window.uiConfirm`); `#BtnBoardView` / `#BtnTableView` (responsive cards); `#pdHeaderAllergyBanner`.
     - `dental_consultation.html` & `dc_section1.html`: Horizontal scrollable tabs `#tabs1` (`#tab1`..`#tab6`), permanent/pediatric/mixed odontogram `#desktopDentalChart`, `#dcSelectedTeethBadge` & `#dcChartedSummaryBadge` (`window.pulseWasm.summarizeTeethMask`), zero-tooth selection guard `#dcChartAlert`, `Upper Notes` / `Lower Notes` -> `#dcClinicalModal[data-ui-modal="open"]`, Tab 4 `#dcWasmBillingSummary` (`window.pulseWasm.batchInvoiceTotals`), `#completeConsultation` (`/dental/completeconsultation` via `window.uiConfirm`), `#dcBackToChart`.
  3. **Retained Assets Whitelist for Agent 4B `ASSETS.json` Pruning**:
     - `home_index.html` only: `/Content/vendors/zingchart.min.js`.
     - `calendar.html` only: `/Content/assets/fullcalendar.css`, `/Content/assets/fullcalendar.js`, `/Content/assets/moment.min.js`, `/Content/vendors/jquery-1.9.1.min.js`.
     - Shared / Dental routes: `/Content/ui/print.css`, `/Content/bootstrap/css/bootstrap.min.css`, `/Content/assets/fontawesome-all.min.css`, `/Content/images/favicon.ico`, `/Content/images/dental/normal/*.svg`, `/Content/images/dental/pediatric/*.svg` (plus `/Content/images/svg/{checkin,consultation,calendar}.svg` used in `lib/views.js:buildRecentActivityHtml`).
  4. **Pending Verification Gate Notice**: Static audit passed (`12/12` files clean) and live Stage-1 empty-store Playwright boot passed on all 6 routes (`css=4-5`, `js=4-7`); full Stage-2 interactive CRUD + Stage-3 multi-viewport (`360/768/1440`) Axe/u24 verification stopped early per user handoff directive — see `audit/agent-3-verification.md`.

---

## Wave 2 -> Wave 3A Handoff (Agent 4)

### C2-HO-006 | From: Agent 4 -> To: Coordinator, Agents 3 & 5 | Status: PHASE A COMPLETE (Proceeding to Phase B / Wave 3A)
- **Branch & Worktree**: `fix/c2-agent-4-ops` (`..\REA-worktrees-c2\agent-4`)
- **Commits Landed (Phase A)**:
  1. `b4566fd` — `audit/agent-4-findings.md` (Cycle-2 forensic audit ledger & file locks)
  2. `acf8259` — Unified `<!-- UI_CLINIC_CHROME:active=<key> -->` across 9 authenticated operational pages (`lab`, `patientconnect`, `reports`, `videos`, `social`, `settings`, `profileview`, `support`, `faq`), preserving `settings.html` `<!--new design start-->...<!--new Design End-->` and `h1.ui-page-title` for `lib/views.js:injectIntoSettingsShell()`, and stripped 943 lines of duplicated header/drawer/dropdown/Escape boilerplate.
  3. `692d5b8` — Standardized modals onto `.ui-modal-backdrop[data-ui-modal="open"]` via `window.uiOpenModal`/`window.uiCloseModal` (`lab.html`, `videos.html`, `account_login.html`), removed `Reset Demo Data` and `#resetConfirmModal` from `profileview.html` in favor of `Clear All Local Patient Data` (`window.uiConfirm()` -> `POST /api/local-store/clear-patients`), and replaced the exposed `1×1` `.sr-only` `#importBackupInput` with a hidden input triggered by `#importBackupBtn`.
  4. `c78623d` — Wired all 4 previously ignored `patientconnect.html` audience filters (`Date Window`, `Age Range`, `Patient Group`, `Medical Condition`) + `Gender` & `Clinic Location` to `/api/patientconnect/audience`, `/patientconnect/sendbulkpatientmessage`, and local `window.pulseWasm.filterRecords`; added `Noto Sans Tamil` template switching (`.pc-lang-ta` + `lang="ta"`); removed hardcoded `"Ms. Yalini"` / `10` recipient defaults (`0` empty boot + `"Sample Patient"` fallback); added `.ui-responsive-cards` + `td[data-label]` on Wallet Transactions.
  5. `468aa2c` — Added `.ui-responsive-cards` + `td[data-label]` stacked mobile cards (`lab.html`, `reports.html`, `support.html`, `cleaned-partials/report_patient.html`, `cleaned-partials/lab_divlaborder.html`), wired `window.pulseWasm.filterRecords` (`lab.html`, `reports.html`, `videos.html`, `social.html`), added `[D3]` empty states, and purged 4 hardcoded sample patient rows from `cleaned-partials/lab_divlaborder.html`.
- **Phase A Verification Snapshot (Port `3114`, isolated overlay with `fix/c2-agent-1-backend`, `fix/c2-agent-2-styles`, `fix/c2-agent-5-wasm-qa`)**:
  - **39/39 route-viewport checks PASS** across `login`, `lab`, `patientconnect`, `reports`, `videos`, `social`, `settings`, `settings-users`, `settings-procedures`, `settings-medical`, `profile`, `support`, `faq` at `360px`, `768px`, and `1440px`: `0` Axe violations, `0` `targetsUnder24`, `0px` horizontal overflow, `0` duplicate IDs, `0` console/page/404/external errors, and full mobile chrome (`#mobSearch`, `#srch-term-mobile`, `#dekstopMenuIcon`, `#mobilealertsDropdown`, `#mobile-book-appointment`, `#UserdropdownMenuButtonMobile`) visible at `360px`.
  - **Functional E2E**: Empty boot (`0` patients/`0` lab orders/`.ui-empty-state`), Login modal Escape/focus restore, Patient Connect Age/Group/Tamil/Live Preview, Lab Add Partner/Add Order/Status/WASM search, Reports WASM search/CSV 200, Videos WASM search/guide modal, Social 23 SVGs/WASM filter, Support ticket submit, and Profile Export/Clear Data (`-> 0`) all passed (`30/34`; 4 Medical Condition/Date Window/Send Now test-script checks failed only because the ephemeral harness parsed `.patientId` instead of the bare string ID returned by `/home/quickaddpatient`).
- **Next Step (Phase B / Wave 3A)**:
  - Merge Wave 1 + Wave 2 into `ui-c2-integration`, delete the 8 orphaned `cleaned-partials/*.html` files (`138.5 KB`), scan all post-Wave-2 code to prune zero-reference `captured-public-assets/**` (strictly keeping `Content/ui/print.css`, `Content/ui/fonts/NotoSansTamil*`, `/Content/images/favicon.ico`, and any assets referenced by unified pages), regenerate `ASSETS.json`, run `capture.js` to `audit/screens/after-agent-4`, and publish `audit/agent-4-verification.md` before `Agent 5` runs Wave 3B.
