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
