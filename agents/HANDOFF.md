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
