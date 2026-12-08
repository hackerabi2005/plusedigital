# Agent 5 — Rust `wasm32` Clinical Compute Kernel, Unified Client Flows, Accessibility & Full E2E QA Gate

> **Branch**: `fix/c2-agent-5-wasm-qa` | **Worktree**: `..\REA-worktrees-c2\agent-5` | **Wave**: 2 (Phase A) + Wave 3B (Phase B) | **Test Port**: `3115`

---

## 1. Mission

Replace the tiny 357-byte manual `ui/pulse-compute.wasm` stub with a real, offline-compiled **Rust `wasm32-unknown-unknown` clinical compute kernel (`wasm/pulse-compute/`)** built with zero crates.io dependencies (`cargo 1.97.0` already installed) (`[D5]`, `P1-13`), expose high-speed WASM functions in `ui/pulse-wasm.js` for multi-field patient/report/lab/video/poster filtering & ranking, batch invoice/ledger math, clinic slot bitmask filtering, and 32-tooth FDI odontogram condition summaries; fix `ui/ui-a11y.js:161-166` wrong `settingsPaths`, unify modal focus trapping (`uiOpenModal`/`uiCloseModal`) and drawer/account listeners in `ui/ui-flows.js` (`P1-11`); and—in **Wave 3B after Wave 2 & Agent 4B asset pruning merge**—rewrite `verify.js`, `test_local_storage.js`, and `audit/tools/capture.js` to prove **zero-patient-seed clean startup (`[D3]`) -> full local CRUD E2E parity**, verify pruned `ASSETS.json`, purge stale Cycle-1 audit docs, and produce the final 72-screenshot `audit/screens/after/` gate with **`0` Axe violations and `0` `< 24px` touch targets**.

---

## 2. Required Reading (Read Before Editing)

1. `audit/KNOWLEDGE.md` (Sections 2, 5–7; `P0-01`..`P2-15`)
2. `audit/DIRECTION.md` & `agents/PLAN.md`
3. `agents/HANDOFF.md` (`C2-HO-001`, `C2-HO-002`, `C2-HO-003`)
4. `package.json`
5. `ui/pulse-wasm.js`, `ui/pulse-compute.wasm`, `ui/ui-flows.js`, `ui/ui-a11y.js`
6. `verify.js`, `test_local_storage.js`, `audit/tools/capture.js`
7. Read-only reference: `api/index.js`, `vercel.json`

---

## 3. Owned Files (Exclusive Write Set)

### Phase A (Wave 2 — Parallel)
- `package.json` (add `wasm:build` and `wasm:test` offline Rust scripts; keep `start` & `verify`)
- `wasm/pulse-compute/Cargo.toml` (zero external dependencies; `[lib] crate-type = ["cdylib"]`, `opt-level = "z"`, `lto = true`)
- `wasm/pulse-compute/src/lib.rs` (pure `no_std`/core Rust kernel + `#[cfg(test)]` Rust unit tests!)
- `wasm/pulse-compute/build.ps1` (runs `cargo test --offline`, `cargo build --target wasm32-unknown-unknown --release --offline`, copies `.wasm` -> `ui/pulse-compute.wasm`)
- `ui/pulse-compute.wasm` (rebuilt binary committed directly for Vercel/Node zero-build runtime!)
- `ui/pulse-wasm.js`
- `ui/ui-flows.js`
- `ui/ui-a11y.js`

### Phase B (Wave 3B — Strictly After Wave 2 & Agent 4B `ASSETS.json` Pruning Merge!)
- `verify.js`
- `test_local_storage.js`
- `audit/tools/capture.js`
- `audit/screens/after/*` (regenerated final 72 PNGs + `metrics.json` on merged `ui-c2-integration`)
- `audit/agent-5-findings.md` (before coding)
- `audit/agent-5-verification.md` (final Wave 3B proof)
- `agents/HANDOFF.md` (publish `C2-HO-003` at start of Wave 2)

> **Strictly DO NOT touch**: `server.js`, `lib/*`, `ui/tokens.css`, `ui/ui.css`, `cleaned-pages/*`, `cleaned-partials/*`, `captured-public-assets/*`, `ASSETS.json`, `api/index.js`, `vercel.json`.

---

## 4. Concrete Tasks — Phase A (Wave 2: Rust WASM + Shared Client Runtime)

1. **Build Pure Offline Rust `wasm32` Crate (`wasm/pulse-compute/`, `[D5]`, `P1-13`)**:
   - Create `wasm/pulse-compute/Cargo.toml` with **ZERO entries under `[dependencies]`** so `cargo build --target wasm32-unknown-unknown --release --offline` and `cargo test --offline` execute 100% locally with zero network access (`rustc 1.97.0` / `wasm32-unknown-unknown` pre-installed).
   - Implement core clinical compute exports in `wasm/pulse-compute/src/lib.rs` (using fixed linear-memory scratch buffers cleanly exported for zero-dependency JS interop without `wasm-bindgen`):
     - `net_amount(gross_cents: i32, discount_cents: i32) -> i32`
     - `sum_pending(ptr: *const i32, len: usize) -> i32` (batch bill/payment difference aggregator)
     - `batch_invoice_totals(costs_ptr, discounts_ptr, count, out_gross_ptr, out_discount_ptr, out_net_ptr)` (computes subtotal, total discount, net payable in one pass)
     - `score_match(q_ptr, q_len, text_ptr, text_len) -> i32` (case-insensitive prefix/token/subsequence clinical fuzzy scorer + phone/file# exact boost)
     - `filter_score_records(q_ptr, q_len, meta_flags_ptr, packed_strings_ptr, count, facet_mask, out_indices_ptr, out_scores_ptr) -> i32` (filters & ranks up to thousands of Patient, Lab Order, Report, Video, or Poster records in single WASM call)
     - `filter_slots_mask(slot_periods_ptr, slot_booked_ptr, count, target_period, include_booked) -> i32` (instant slot visibility & open/booked tally bitmask)
     - `summarize_teeth_mask(teeth_bitmask_u32: u32) -> u32` (returns packed total selected teeth count, upper arch count `[11..28]`, and lower arch count `[31..48]`)
   - Add thorough `#[cfg(test)]` Rust unit tests covering edge cases (0 records, overflow bounds, 100% discounts, negative balances, case folding, 32-bit FDI bitmasks) and run `cargo test --manifest-path wasm/pulse-compute/Cargo.toml --offline`.
   - Upgrade `ui/pulse-wasm.js` to load `/ui/pulse-compute.wasm` and expose clean JS wrappers: `netAmount`, `pendingBalance`, `scoreMatch`, `rankPatients`, `filterRecords`, `batchInvoiceTotals`, `filterSlotMask`, `summarizeTeethMask`, `wasmReady()`. Document the exact API immediately in `agents/HANDOFF.md` (`C2-HO-003`) for Agents 3 & 4!

2. **Fix Accessibility Runtime Bugs (`ui/ui-a11y.js`, `P1-11`)**:
   - Fix wrong `settingsPaths` at `ui/ui-a11y.js:161-166`: change `'/home/suppliers'` -> `'/inventory/supplier'`, `'/home/referrals'` -> `'/home/referral'`, `'/home/appointmenttimings'` -> `'/home/appointmenttiming'`, and `'/home/consent'` -> `'/home/consents'` so active sidebar `aria-current="page"` works across all 12 Settings sub-pages!
   - Expose unified modal controller `window.uiOpenModal(el, openerEl)` and `window.uiCloseModal(el)` working cleanly on `.ui-modal-backdrop[data-ui-modal="open"]`, trapping `Tab`/`Shift+Tab`, blocking background scroll, closing on `Escape`/backdrop click, and restoring focus to `openerEl` (covering modals on Lab, Videos, Profile, Patient Detail, Quick-Book, `uiConfirm`, Settings).
   - Keep ZingChart `[id$="-text-ruler"]` `aria-hidden="true"`, `.table-responsive` unique `aria-label` + `tabindex="0"`, and add roving `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation on `[role="tablist"]` (`Appointment Slots` filters `All/Morning/Afternoon/Evening` fixed by Agent 1 in `P0-03`).

3. **Unify Global Navigation, Search, Quick-Book & HTMX Flows (`ui/ui-flows.js`)**:
   - Own the canonical `#dekstopMenuIcon` drawer toggle, `#UserdropdownMenuButton` account dropdown, `#mobSearch` mobile search bar toggle/submit, `#desktopSearch` `Ctrl+K` live WASM dropdown (handling `0` patients cleanly with `"No patients yet — Register Patient"` button!), `uiOpenQuickBook` (gracefully prompting `"Add a patient first"` or inline patient select when `state.patients.length === 0`), `uiConfirm`, and unified HTMX error/loading banners (`aria-busy`).
   - Expose `window.pulseLocalStore` backup/clear sync utilities reflecting the zero-preloaded-patient model (`[D3]`).

---

## 5. Concrete Tasks — Phase B (Wave 3B: Empty-to-CRUD E2E QA Gate)

> **Wait until Wave 2 AND Agent 4 Phase B (`ASSETS.json` pruning) have merged into `ui-c2-integration`!**

1. **Update `verify.js` & `test_local_storage.js` for Zero-Patient Start + Rust WASM (`[D3]`, `[D4]`, `[D5]`)**:
   - Replace hardcoded `2223997` / `"Ms. Yalini"` assertions in `verify.js` and `test_local_storage.js`:
     - **Assertion Stage 1 (Fresh Empty Store)**: Boot against empty isolated store -> verify `/api/local-store` has **0 patients, 0 appointments, 0 bills**, and verify Dashboard / Search / Calendar / Appointment List / Patient Detail / Consultation render clean empty states with `0` errors.
     - **Assertion Stage 2 (Full Local CRUD E2E)**: Programmatically create two ephemeral patients (`POST /home/addnewpatient`), test `Ctrl+K` WASM search, book an appointment via Quick-Book custom time picker, Check In -> Consult -> Patient Detail Clinical Actions (Exam, Procedure, Rx, Bill, Notes, Lab, Estimate, Vitals, Deactivate/Reactivate) -> Dental Consultation (`Upper/Lower Notes`, teeth charting, `Complete Consultation`) -> Patient Connect (4 demographic filters + Tamil template) -> Reports CSV export -> Settings CRUD -> JSON Backup & Clear All Patient Data!
     - **Assertion Stage 3 (Assets & WASM & Hosting)**: Verify every surviving asset URL in Agent 4's updated `ASSETS.json` returns non-empty HTTP 200 (0 missing references), verify `ui/pulse-compute.wasm` executes all Rust WASM exports in Chromium, run `cargo test --manifest-path wasm/pulse-compute/Cargo.toml --offline`, and confirm `node -e "require('./api/index.js')"` returns `function`.

2. **Audit Tooling Tightening (`audit/tools/capture.js`)**:
   - Confirm `capture.js` checks Axe violations across all 3 widths (`360px`, `768px`, `1440px`), fails non-zero if `axeTotalNodes > 0`, `targetsUnder24 > 0`, `overflowX > 0`, `external.length > 0`, `consoleErrors.length > 0`, `pageErrors.length > 0`, `visibleBrandLogos.length > 0`, or `emptyAssets.length > 0`.
   - Ensure `audit/tools/capture.js` captures BOTH a populated interactive demo flow screenshot set AND clean empty-state checks cleanly under `audit/screens/after/` (regenerated cleanly, overwriting any pre-Cycle-2 `after/` images!).

---

## 6. Method & Verification

1. Wave 2 branch:
   ```powershell
   git worktree add -b fix/c2-agent-5-wasm-qa ..\REA-worktrees-c2\agent-5 ui-c2-integration
   ```
2. Audit first -> write `audit/agent-5-findings.md` before coding.
3. Publish `C2-HO-003` in `agents/HANDOFF.md` immediately upon finishing Phase A (`ui/pulse-wasm.js`, `ui-flows.js`, `ui-a11y.js`).
4. In Wave 3B against integrated `ui-c2-integration` on port `3115` (`$env:CLINIC_STORE_PATH = "$env:TEMP\pulse_c2_agent5.json"`):
   - `cargo test --manifest-path wasm/pulse-compute/Cargo.toml --offline` -> ALL Rust tests PASS.
   - `npm run wasm:build` -> rebuilds `ui/pulse-compute.wasm` offline with zero external fetches.
   - `$env:BASE_URL="http://127.0.0.1:3115"; node verify.js` -> ALL checks PASS.
   - `node test_local_storage.js` -> PASSES (exit 0).
   - `node audit/tools/capture.js http://127.0.0.1:3115 audit/screens/after` -> **72/72 captures**, **`0` Axe violations**, **`0` `targetsUnder24`**, **`0px` overflow**, **`0` external requests**, **`0` console/page errors**, **`0` brand logos**.
   - Visually inspect key `audit/screens/after/*-{360,1440}.png` screenshots to verify real visual polish (`select` chevrons present, `360px` topbar search/icons present, stacked mobile table cards readable, zero `timeline-badge` overlap, empty states clean).
5. Write `audit/agent-5-verification.md` with full metrics comparison (`audit/screens/before/metrics.json` -> `audit/screens/after/metrics.json`).

---

## 7. Finding Format (`audit/agent-5-findings.md`)

`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

---

## 8. Deliverables

1. `audit/agent-5-findings.md` (before coding)
2. Atomic Phase A commits (Rust crate + WASM + `ui-wasm`/`ui-flows`/`ui-a11y`) & `C2-HO-003`
3. Atomic Phase B QA commits (`verify.js`, `test_local_storage.js`, `capture.js`, `audit/screens/after/*`, `audit/agent-5-verification.md`)

---

## 9. Local-First Rule

Rust crate MUST compile with `--offline` and **zero external crates**; zero CDN/telemetry requests at build or runtime; compiled `ui/pulse-compute.wasm` committed in repo for instant serverless execution.
