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

### C2-HO-003 | From: Agent 5 -> To: Agents 3, 4 | Status: OPEN
- **Contract Scope**: Rust `wasm32` `window.pulseWasm` API & Shared UI Flow Helpers (`ui/pulse-wasm.js`, `ui/ui-flows.js`)
- **Required documentation upon completion**:
  1. Exported methods on `window.pulseWasm` (`netAmount`, `pendingBalance`, `scoreMatch`, `rankPatients`, `filterRecords`, `batchInvoiceTotals`, `filterSlotMask`, `summarizeTeethMask`, `wasmReady()`).
  2. Single shared event handlers in `ui/ui-flows.js` & `ui/ui-a11y.js` (drawer toggle, account dropdown, uniform `.ui-modal-backdrop` focus trap/open/close helper `window.uiOpenModal(el)` / `window.uiCloseModal(el)`).
