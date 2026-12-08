# Cycle-2 Multi-Agent Handoff & Contract Registry — Pulse Clinic

> **Protocol**: Append-only registry per `agents/PLAN.md` Section 3. All Cycle-1 entries (`HO-001`–`HO-301`) were completed/superseded prior to Cycle-2 branch `ui-c2-integration`. Agents log new cross-lane contracts and interface freezes below using IDs `C2-HO-001+`.

---

## Wave 1 Contracts (Published by Agent 1 & Agent 2 before Wave 2)

### C2-HO-001 | From: Agent 1 -> To: Agents 3, 4, 5 | Status: OPEN
- **Contract Scope**: Canonical Shell Chrome (`lib/shell.js`) + Zero-Patient-Seed Endpoints (`server.js`, `lib/views.js`)
- **Required documentation upon completion**:
  1. Exact HTML placeholder marker / automatic chrome replacement behavior in `lib/shell.js` (`<!-- UI_SHELL_HEADER -->` / `<aside id="dekstopmenu">` injection, `#MobileNavbarMenuSearchCol` + `#mobSearch` mobile bar, 12-item sidebar with `NR` avatar).
  2. Exact request/response schemas for all newly implemented endpoints (`GET/POST /patient/getclinicalexamination`, `/patient/getaddprocedure`, `/patient/getaddprescription`, `/patient/getaddbill`, `/patient/getpatientnotes`, `/patient/addpatientlaborder`, `/patient/savepatientlaborder`, `/patient/addpatientfile`, `/patient/addpatientreport`, `/patient/addpatientvitals1`, `/patient/addpatienttoqueue`, `/patient/sendmessage`, `/patient/updatepatientactive`, `/patient/activateestimate`, `/dental/deleteestimate`, `/home/updatebill`, `/home/getappointmentdetail`, `/home/quickconsultationpatientdetails`, `/patient/editotherinformation`, `/patient/editconsentlist`, `/patient/emailconsent`, `/patient/getpaymentrequests`, `/dental/completeconsultation`, `/dental/patientdentalnotesupper`, `/dental/patientdentalnoteslower`).
  3. Empty-state payloads when `state.patients.length === 0`.

### C2-HO-002 | From: Agent 2 -> To: Agents 3, 4, 5 | Status: OPEN
- **Contract Scope**: Canonical CSS Component Classes (`ui/ui.css`, `ui/tokens.css`)
- **Required documentation upon completion**:
  1. Final token list in `ui/tokens.css` (confirming `--ui-dental-*` odontogram tokens).
  2. Exact selector/attribute convention for responsive `< 640px` stacked card tables (e.g. `table.ui-responsive-cards td[data-label]` / `.table-responsive td[data-label]`), empty-state components (`.ui-empty-state`), modal wrappers (`.ui-modal-backdrop[data-ui-modal="open"]`), and `>= 24×24px` table action links / radio/checkbox tap wrappers.

## Wave 2 Contract (Published by Agent 5 Phase A for Agents 3 & 4)

### C2-HO-003 | From: Agent 5 -> To: Agents 3, 4 | Status: OPEN
- **Contract Scope**: Rust `wasm32` `window.pulseWasm` API & Shared UI Flow Helpers (`ui/pulse-wasm.js`, `ui/ui-flows.js`)
- **Required documentation upon completion**:
  1. Exported methods on `window.pulseWasm` (`netAmount`, `pendingBalance`, `scoreMatch`, `rankPatients`, `filterRecords`, `batchInvoiceTotals`, `filterSlotMask`, `summarizeTeethMask`, `wasmReady()`).
  2. Single shared event handlers in `ui/ui-flows.js` & `ui/ui-a11y.js` (drawer toggle, account dropdown, uniform `.ui-modal-backdrop` focus trap/open/close helper `window.uiOpenModal(el)` / `window.uiCloseModal(el)`).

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


