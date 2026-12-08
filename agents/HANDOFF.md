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

### C2-HO-004 | From: Agent 3 -> To: Agent 1 | Status: OPEN
- **Contract Scope**: SSR HTML-Placeholder & Vanilla-JS Compatibility for Lean Core 6 Clinical Pages (`server.js`, `lib/views.js`)
- **Required adjustments in Wave 1 before Agent 3 strips legacy bloat / jQuery / inline styles**:
  1. `server.js:457-461` (`/patient/detail`): Match `<div id="divid"[^>]*>\s*<\/div>` (instead of exact `<div id="divid" style="margin-top:15px;"></div>`) alongside `#billingDetail` and `#PatientDetailsAccordions` so Agent 3 can delete inline `style=""` attributes (`P0-05`).
  2. `server.js:507-512` (`/dental/consultation`): Do not wrap `#section1..6` in `style="padding:12px!important;"` and do not inject inline `$(function(){ $('.tsTabs').click(...) })` before `</body>`, because Agent 3 is removing jQuery from `dental_consultation.html` (vanilla tab switching will be owned by `dental_consultation.html` + `dc_section1.html`). Also preserve clean HTML shell hooks `#section1`–`#section6`, `#SearchDeactivate` / `#showDeactivate` (`search.html`), and `#AppointmentList` (`appointment_list.html`).
  3. `lib/views.js` (`customizePatientPage`): When `patient_detail.html` and `dental_consultation.html` ship zero `Ms. Yalini`/`2223997`/`7241`/`7548801024` sample strings (`[D3]`), hydrate active patient details via clean attributes/placeholders/selectors or API hydration, and return empty/selector state when no patient exists (`resolvePatientId` returning `null`).
  4. `cleaned-partials/todayappointments.html` & `homeweekly2.json`: `todayappointments.html` will be rewritten in pure vanilla JS + `.ui-modal-backdrop` / `window.uiConfirm` (zero jQuery/Bootstrap JS) so `home_index.html` needs zero jQuery; `homeweekly2.json` will be zeroed and `home_index.html` will hydrate the 15-day chart live from `/api/local-store` (or dynamic `/report/homeweekly2` if Agent 1 updates it).

### C2-HO-005 | From: Agent 3 -> To: Agent 4 | Status: OPEN
- **Contract Scope**: Active Clinical Assets Retained by Agent 3 (`ASSETS.json` Pruning Whitelist for Wave 3A)
- **Required exclusions from Wave 3A asset pruning**:
  1. `home_index.html` only: `/Content/vendors/zingchart.min.js`.
  2. `calendar.html` only: `/Content/assets/fullcalendar.css`, `/Content/assets/fullcalendar.js`, `/Content/assets/moment.min.js`, `/Content/vendors/jquery-1.9.1.min.js`.
  3. Clinical routes: `/Content/ui/print.css`, `/Content/bootstrap/css/bootstrap.min.css`, `/Content/assets/fontawesome-all.min.css`, `/Content/images/dental/normal/*.svg`, `/Content/images/dental/pediatric/*.svg`.

