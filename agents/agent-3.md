# Agent 3 — Core 6 Clinical Pages Architecture Unification & Full In-Context Workflows

> **Branch**: `fix/c2-agent-3-clinical` | **Worktree**: `..\REA-worktrees-c2\agent-3` | **Wave**: 2 *(branches from Wave-1 merged `ui-c2-integration`)* | **Test Port**: `3113`

---

## 1. Mission

Dismantle the 6 bloated, legacy-captured clinical monoliths totaling **25,322 lines / 1.33 MB of HTML** (`patient_detail.html`, `calendar.html`, `home_index.html`, `dental_consultation.html`, `appointment_list.html`, `search.html` — currently loading 38–43 stylesheets and 42–50 JS files / 3.60–4.19 MB per page!) (`P0-05`), migrate all 6 onto the unified lean clinical shell (`P0-04`), eradicate all **82 hardcoded sample-patient references (`Ms. Yalini` / `2223997`)**, **41 `debugger` statements**, **55 `console.log` calls**, **19 native `confirm()` dialogs**, duplicate `<a id="main-content" class="sr-only">` anchors, and **1,316+ inline `style=""` attributes** (`P0-02`, `P0-05`), implement first-class empty states across all 6 screens when `0` patients exist (`P2-15`), wire all **8 Patient Detail Clinical Actions** + **`Complete Consultation`** + **`Upper/Lower Notes`** + **WASM search/billing/slot/odontogram acceleration** (`P0-01`, `P1-13`), and add `data-label` responsive card attributes to every clinical table (`P0-07`).

---

## 2. Required Reading (Read Before Editing)

1. `audit/KNOWLEDGE.md` (`P0-01`, `P0-02`, `P0-04`, `P0-05`, `P0-07`, `P0-09`, `P1-10`, `P1-13`, `P2-15`)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` & `agents/HANDOFF.md` (**Wait for & read resolved `C2-HO-001`, `C2-HO-002`, and `C2-HO-003` contracts!**)
4. Target pages: `cleaned-pages/home_index.html` (4,996 lines), `calendar.html` (4,855 lines), `appointment_list.html` (2,857 lines), `search.html` (2,696 lines), `patient_detail.html` (6,005 lines), `dental_consultation.html` (3,913 lines)
5. Target partials: `cleaned-partials/dc_section1.html` (1,389 lines), `alertdetails.html`, `getdoctor.html`, `homeweekly2.json`, `patientqueue.html`, `todayappointments.html`
6. Reference assets kept only where actively used: FullCalendar scripts/CSS (`calendar.html`), ZingChart (`home_index.html`), DataTables or lean JS (`search.html`/`appointment_list.html` — check if Rust WASM table rendering replaces heavy legacy DataTables or keeps `#searchTable`/`#AppointmentListTable` lean!), and odontogram tooth images (`/Content/images/teeth/*.png` / SVG).

---

## 3. Owned Files (Exclusive Write Set)

- `cleaned-pages/home_index.html`
- `cleaned-pages/calendar.html`
- `cleaned-pages/appointment_list.html`
- `cleaned-pages/search.html`
- `cleaned-pages/patient_detail.html`
- `cleaned-pages/dental_consultation.html`
- `cleaned-partials/dc_section1.html`
- `cleaned-partials/alertdetails.html`
- `cleaned-partials/getdoctor.html`
- `cleaned-partials/homeweekly2.json`
- `cleaned-partials/patientqueue.html`
- `cleaned-partials/todayappointments.html`
- `audit/agent-3-findings.md` (created before coding)
- `audit/agent-3-verification.md` (created after verification)
- `agents/HANDOFF.md` (append ONLY under Agent 3)

> **Strictly DO NOT touch**: `server.js`, `lib/*`, `ui/*`, `wasm/*`, the 10 operational/login pages in `cleaned-pages/`, unused `cleaned-partials/*` (owned by Agent 4), `captured-public-assets/*`, `ASSETS.json`, `verify.js`, `test_local_storage.js`.

---

## 4. Concrete Tasks

1. **Migrate All 6 Core Clinical Pages to One Lean Unified Shell (`P0-04`, `P0-05`)**:
   - Strip the 30+ legacy AdminLTE / Bootstrap-Material / SweetAlert2 / Apple-launch-image / inline `<style>` (24–74 KB) bloat from all 6 HTML files so each page shrinks from `160–290 KB` (`2,696–6,005` lines) down to **`~20–55 KB` (`< 800` lines)**, loading **<= 6 stylesheets** and **<= 8 scripts** (only Bootstrap 4 + FontAwesome + page-required plugins: FullCalendar on `calendar.html`, ZingChart on `home_index.html` inside `<main>` with `#chartDiv3-text-ruler` aria-hidden, and `Content/ui/print.css` where printable!).
   - Adopt Agent 1's shared chrome contract (`C2-HO-001`): single `#dekstopMenuIcon`, unified `#desktopSearch` (`Ctrl+K`) + `#mobSearch` mobile bar, notification bell, Quick-Book calendar button, **`NR` avatar** (eliminating cartoon doctor PNGs), 12-item sidebar including `#menuProfile`, `<main id="main-content">` without duplicate `<a id="main-content" class="sr-only">` (`P1-08`), and **0 inline `style=""` styling hacks / 0 brand logos**.
   - Purge ALL **41 `debugger` statements**, **55 `console.log` debug lines**, and **19 native `window.confirm()` calls** (routing confirmations cleanly through `window.uiConfirm` via Agent 5's `C2-HO-003`).

2. **Purge Hardcoded Patient Data & Add Day-1 Empty States (`P0-02`, `P2-15`)**:
   - Delete every hardcoded occurrence of `Ms. Yalini`, `Abrahamthomas`, `7548801024`, `9842210451`, `2223997`, and `223997` across the 6 pages (originally `71` in `patient_detail.html`, `9` in `dental_consultation.html`, `2` in `home_index.html`, `4` in `appointment_list.html`, `1` in `search.html`).
   - Specifically fix `GetTimelineView`, `GetTableView`, and `GetTimelineSMSView` in `patient_detail.html` (`lines 3123, 3667, 3687`) and `#ListItemStartConsultation` / `Patient Communication` / `Back to Patient Chart` links to use dynamic `patientID` from URL/DOM.
   - Implement clean `.ui-empty-state` views when `0` patients or `0` appointments exist:
     - **Dashboard**: Shows friendly `"No patients registered yet"` / `"No appointments today"` CTA focusing Quick-Add or Quick-Book.
     - **Patient Detail** (when opened with no/unknown `patientid` in empty store): Renders interactive patient selector / `"No patients in local store yet — Register a patient or search directory"` instead of broken placeholders or phantom records.
     - **Dental Consultation** (when no `patientid` is present): Shows clean `"Select a patient before starting chairside charting"` card with link to `/home/search`.

3. **Dashboard (`home_index.html`) Fixes (`P0-09`, `P1-13`)**:
   - Wire Quick-Add patient (`#btnSave`) with clean validation (duplicate check against `/home/checkduplicatepatient`), immediate WASM index refresh, HTMX/JS update of `#recentActivity` & Today's Schedule, and toast feedback — ensure `#firstName2` has clean border/focus state.
   - Ensure `Appointment Slots` filters (`All`, `Morning`, `Afternoon`, `Evening`) work with Agent 1's `role="tab"` markup + keyboard Left/Right arrow navigation + Rust WASM `filterSlotMask` (`C2-HO-003`), clear legend pills (`Open` vs `Booked`), and prefilled click-to-Quick-Book (`uiOpenQuickBook({ date, time })`).
   - Keep ZingChart `#chartDiv3` lightweight & inside `<main>` (zero `region` Axe violations).

4. **Calendar (`calendar.html`) & Appointment List (`appointment_list.html`) + Mobile Card Tables (`P0-07`, `P0-09`)**:
   - On `calendar.html`: configure FullCalendar clean local-ISO rendering (`08:00`–`21:00` clearly scannable, clickable open slots launch `uiOpenQuickBook({ date, time })`, Block Slot modal backed by `/calendar/blockevent`, empty schedule hint banner when 0 events exist, accessible `<select>` location filter with crisp chevron).
   - On `appointment_list.html`: use `.table.ui-responsive-cards` with `td[data-label]` on every cell (`Time`, `Patient`, `Purpose`, `Status`, `Actions`), wire WASM `filterRecords` for instant client search/status filtering alongside HTMX Check-In / Check-Out / Cancel (`uiConfirm`) / Consult / Profile buttons.

5. **Patient Search (`search.html`) WASM Directory & Mobile Cards (`P0-07`, `P1-13`)**:
   - Replace slow jQuery DOM filtering with Rust WASM `window.pulseWasm.filterRecords` / `rankPatients` (`C2-HO-003`) over live `/api/patients` data (instant search-as-you-type across First Name, Last Name, File #, Mobile, Email + Active/Deactivated toggle), `.ui-responsive-cards` + `td[data-label]` for clean `360px` card stacks (showing full phone numbers and >=28px/44px action buttons), and empty state with `+ Add Patient` modal (uniform `.ui-modal-backdrop[data-ui-modal="open"]`).

6. **Patient Detail (`patient_detail.html`) — Wire All 8 Left-Rail Clinical Actions In-Context (`P0-01`, `P1-10`, `[D6]`)**:
   - Clean up the header summary (use patient initials avatar badge instead of `profile-pic-big.png` camera icon, allergy status chip, live pending balance formatted with `window.pulseWasm.pendingBalance`).
   - Normalize left-rail `.fixedColumnSize-15` action buttons (`Patient Overview`, `Clinical Examination`, `Procedures`, `Add Prescription`, `Add Bill`, `Check In`, `Add Notes`, `Add Lab Order`, `Schedule Appointment`, `Patient Communication`, `Estimate`, `Deactivate Patient`) and wire ALL of them to crisp `.ui-modal-backdrop[data-ui-modal="open"]` dialogs or inline panels backed by Agent 1's new endpoints (`/patient/getclinicalexamination`, `/patient/getaddprocedure`, `/patient/getaddprescription`, `/patient/getaddbill`, `/patient/getpatientnotes`, `/patient/addpatientlaborder` + `/patient/savepatientlaborder`, `/patient/addpatientvitals1`, `/patient/addpatientfile`, `/dental/deleteestimate`, `/patient/activateestimate`, `/patient/updatepatientactive`). Remove hearing/homeopathy dead stubs cleanly.
   - Wrap right-column EMR accordions (`Billing Details`, `Medical Conditions`, `Personal Details`, `Contact Details`, `Other Information`, `Consents`) cleanly for X-Editable / native inline save persistence and add `data-label` mobile cards to Table View (`#tableView`).

7. **Dental Consultation (`dental_consultation.html` & `dc_section1.html`) (`P0-01`, `P0-09`, `P1-13`)**:
   - Convert section navigation (`Clinical Examination`, `Procedures`, `Prescription`, `Billing`, `Preview`, `Consultation History`) into responsive horizontal tabs at `<= 768px`, keeping the 32-tooth FDI odontogram immediately above the fold on mobile (`360px`) & desktop (`1440px`).
   - Require >= 1 selected tooth before applying a condition (inline validation toast + focus highlight instead of silently posting `teethNumbers=""`), wire `window.pulseWasm.summarizeTeethMask` & `batchInvoiceTotals` for instant live tooth summary badges and Consultation Billing totals, and wire **`Upper Notes`** (`/dental/patientdentalnotesupper`), **`Lower Notes`** (`/dental/patientdentalnoteslower`), **`Save And Continue`**, **`Complete Consultation`** (`/dental/completeconsultation`), and **`Back to Patient Chart`** cleanly with dynamic `patientID`.

---

## 5. Method & Verification

1. Branch from **Wave-1 merged `ui-c2-integration`**:
   ```powershell
   git worktree add -b fix/c2-agent-3-clinical ..\REA-worktrees-c2\agent-3 ui-c2-integration
   ```
2. Audit first -> write `audit/agent-3-findings.md`.
3. One atomic commit per page/partial group (`home_index`, `calendar`+`appointment_list`, `search`, `patient_detail`, `dental_consultation`+`dc_section1`).
4. Run isolated server on port `3113` with `$env:CLINIC_STORE_PATH = "$env:TEMP\pulse_c2_agent3.json"` (**empty store!**):
   - Test Page Weights & Assets: inspect `<link>` (`<= 6`) and `<script>` (`<= 8`) counts and transfer size across all 6 clinical routes (**target `< 0.9 MB`** vs before `3.60–4.19 MB`!).
   - Test Empty First-Run + Full End-to-End Clinical Flow via Playwright script: create patient -> book appointment -> check in -> open Patient Detail -> record Clinical Exam + Procedure + Prescription + Bill + Notes + Lab Order + Estimate -> open Consultation -> select teeth + save condition + Upper/Lower Notes + Complete Consultation -> verify persistence across reload and **0 HTTP 404/500 responses**.
   - Run `node audit/tools/capture.js http://127.0.0.1:3113 audit/screens/after-agent-3` and verify `0` Axe violations, `0` console/page errors, `0` external requests, `0px` horizontal overflow, `0` `targetsUnder24`, and `0` occurrences of `2223997`/`Yalini`/`debugger`.
5. Write `audit/agent-3-verification.md` with before vs. after page-weight, 404, and screenshot comparisons.

---

## 6. Finding Format (`audit/agent-3-findings.md`)

`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

---

## 7. Definition of Done

- All 6 pages share exact canonical top header (`#mobSearch`, `#desktopSearch`, bell, Quick-Book, `NR` avatar) and 12-item sidebar (`#menuProfile` included); `<= 6` CSS & `<= 8` JS per route; page payloads `< 1.0 MB` (down from `3.60–4.19 MB`).
- **0** occurrences of `2223997`, `223997`, `Yalini`, `Abrahamthomas`, `7548801024`, `9842210451`, `debugger`, raw `window.confirm(`, or duplicate `<a id="main-content">` across owned files.
- All 8 Patient Detail Clinical Actions + Consultation Complete/Upper/Lower Notes execute end-to-end with **0 HTTP 404 responses**.
- Every data table carries `.ui-responsive-cards` + `td[data-label]`, rendering clean readable stacked cards at `360px`.
- Empty-store first-run renders actionable `.ui-empty-state` cards on all 6 routes with zero JS errors.

---

## 8. Deliverables

1. `audit/agent-3-findings.md` (before coding)
2. Atomic commits on `fix/c2-agent-3-clinical`
3. `audit/agent-3-verification.md` (with before/after size, DOM, 404, and screenshot proof)

---

## 9. Local-First Rule

Zero external scripts, fonts, CDNs, or network calls. Only local assets & WASM.
