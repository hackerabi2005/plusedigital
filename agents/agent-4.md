# Agent 4 — Operational 10 Pages Header Unification, Audience Filters, Dead Partials & Asset Pruning

> **Branch**: `fix/c2-agent-4-ops` | **Worktree**: `..\REA-worktrees-c2\agent-4` | **Wave**: 2 (Phase A) + Wave 3A (Phase B) | **Test Port**: `3114`

---

## 1. Mission

Unify mobile/tablet navigation across all 9 clean operational pages + login (`lab.html`, `videos.html`, `patientconnect.html`, `reports.html`, `profileview.html`, `settings.html`, `social.html`, `support.html`, `faq.html`, `account_login.html`) so mobile (`360px`) & tablet (`768px`) users keep `#mobSearch`, notifications bell, Quick-Book, and `NR` account menu (`P0-04`) instead of a blank bar with only `≡`, strip duplicated ~120-line header/drawer/dropdown scripts (`P0-05`), move bespoke modals onto Agent 5's `.ui-modal-backdrop[data-ui-modal="open"]` focus-trapped wrapper (`P1-11`), wire all 4 ignored `Patient Connect` audience filters (`Date Window`, `Age Range`, `Patient Group`, `Medical Condition`) + `Tamil` templates (`P0-09`), add `[data-label]` stacked mobile table cards (`P0-07`), wire Rust WASM search/filtering (`P1-13`), ensure zero sample patient data or Demo Data buttons exist (`P0-02`), and—in **Wave 3A after Agent 3 merges**—delete the `8` orphaned `cleaned-partials/` files (`138.3 KB`), prune all truly unreferenced `captured-public-assets/` files (`6.27–9.9 MB`), and regenerate `ASSETS.json` (`P2-14`, `[D4]`).

---

## 2. Required Reading (Read Before Editing)

1. `audit/KNOWLEDGE.md` (`P0-02`, `P0-04`, `P0-07`, `P0-09`, `P1-08`, `P1-11`, `P1-13`, `P2-14`, `P2-15`)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` & `agents/HANDOFF.md` (`C2-HO-001`, `C2-HO-002`, `C2-HO-003`)
4. Owned operational pages: `cleaned-pages/{lab,patientconnect,reports,videos,social,settings,profileview,support,faq,account_login}.html`
5. Owned partials: `cleaned-partials/{report_patient,lab_divlaborder,lab_menulab}.html` + list of 8 dead partials
6. Screenshots in `audit/screens/before/`: `lab-360.png`, `reports-360.png`, `settings-360.png`, `videos-360.png`, `social-360.png`, `patientconnect-360.png`, `profile-360.png`
7. `ASSETS.json` (inspect format before Wave 3A regeneration)

---

## 3. Owned Files (Exclusive Write Set)

### Phase A (Wave 2)
- `cleaned-pages/lab.html`
- `cleaned-pages/patientconnect.html`
- `cleaned-pages/reports.html`
- `cleaned-pages/videos.html`
- `cleaned-pages/social.html`
- `cleaned-pages/settings.html`
- `cleaned-pages/profileview.html`
- `cleaned-pages/support.html`
- `cleaned-pages/faq.html`
- `cleaned-pages/account_login.html`
- `cleaned-partials/report_patient.html`
- `cleaned-partials/lab_divlaborder.html`
- `cleaned-partials/lab_menulab.html`

### Phase B (Wave 3A — Strictly After Agent 3 Merges!)
- Delete ONLY these `8` orphaned `cleaned-partials/*.html` files:
  - `cleaned-partials/appointment_timings.html` (`47.6 KB`)
  - `cleaned-partials/dc_section6.html` (`4.8 KB`)
  - `cleaned-partials/home_recentactivity.html` (`4.4 KB`)
  - `cleaned-partials/lab_divlab.html` (`0.8 KB`)
  - `cleaned-partials/pd_billingDetail.html` (`4.1 KB`)
  - `cleaned-partials/pd_divid.html` (`6.4 KB`)
  - `cleaned-partials/pd_PatientDetailsAccordions.html` (`69.9 KB`)
  - `cleaned-partials/videos_list.html` (`0.3 KB`)
- Prune truly unreferenced files in `captured-public-assets/` (deleting stale `Content/ui/{a11y,components,shell,typography,tokens,page-*}.css`, unused `AtkinsonHyperlegible-*.ttf`, unused `Content/ui/icons/`, unused stock banners/libraries dropped by Wave 2 — **NEVER deleting `captured-public-assets/Content/ui/print.css` or `captured-public-assets/Content/ui/fonts/NotoSansTamil*`**!)
- Regenerate `ASSETS.json`
- `audit/agent-4-findings.md` (before coding)
- `audit/agent-4-verification.md` (after Wave 3A completion)
- `agents/HANDOFF.md` (append ONLY under Agent 4)

> **Strictly DO NOT touch**: `server.js`, `lib/*`, `ui/*`, `wasm/*`, `cleaned-pages/{home_index,calendar,appointment_list,search,patient_detail,dental_consultation}.html`, `captured-public-assets/Content/ui/print.css`, `verify.js`, `test_local_storage.js`, `api/index.js`.

---

## 4. Concrete Tasks — Phase A (Wave 2)

1. **Unify Top Header Chrome & Remove 9-Page Boilerplate (`P0-04`, `P0-05`)**:
   - Adopt Agent 1's shared chrome (`C2-HO-001`) across all 9 authenticated operational pages so `360px` & `768px` render `#dekstopMenuIcon`, mobile search `#mobSearch`, bell `#alertsDropdown`, Quick-Book `#top-book-appointment`, and `NR` avatar `#UserdropdownMenuButton` (fixing the empty white header bar in `settings-360.png`, `lab-360.png`, `videos-360.png`, `social-360.png`, `reports-360.png`).
   - Delete the duplicated ~120-line inline drawer/account-dropdown/Escape JS blocks across all 9 pages in favor of Agent 5's shared listeners in `ui/ui-flows.js` & `ui/ui-a11y.js` (`C2-HO-003`).
   - Confirm `account_login.html` remains logo-free, external-link-free, and indicates zero preloaded sample patients.

2. **Standardize All Custom Modals onto `.ui-modal-backdrop` (`P1-11`)**:
   - Replace bespoke modal classes (`.lab-modal-backdrop`, `.vid-modal-backdrop`, `.profile-modal-backdrop`, `.local-modal-backdrop`) on `lab.html`, `videos.html`, `profileview.html`, `settings.html`, and `patientconnect.html` with `.ui-modal-backdrop[data-ui-modal="open"]` opened/closed via `window.uiOpenModal` / `window.uiCloseModal` (`C2-HO-003`) so focus trap, `Tab` cycling, focus restoration, and `Escape` work consistently.

3. **Mobile Stacked Card Tables & `< 24px` Target Fixes (`P0-07`, `P1-08`)**:
   - Add `.ui-responsive-cards` class + accurate `td[data-label="..."]` attributes on all tables in `lab.html` (`Lab Order List`, `Dental Lab Partners`), `reports.html` + `report_patient.html`, `patientconnect.html` (`SMS History`), and `settings.html` dynamic catalog tables (also check `Agent 1` emitted `data-label` on `lib/views.js` tables).
   - Ensure table link hit areas & `profileview.html` file upload trigger (`#importBackupInput` label/button instead of bare exposed `1px` focusable input) produce **`0` `targetsUnder24` across all 10 owned routes at 360px/768px/1440px**.

4. **Wire All 4 Patient Connect Filters, Tamil Templates & WASM Acceleration (`P0-09`, `P1-13`)**:
   - In `patientconnect.html`: wire `Date Window` (`All`, `1m`, `3m`, `12m`), `Age Range` (`min/max`), `Patient Group`, and `Medical Condition` alongside `Gender` & `Location` to Agent 1's `/api/patientconnect/audience` / `/patientconnect/sendbulkpatientmessage` (`C2-HO-001`) AND run local WASM filtering (`window.pulseWasm.filterRecords`) for instant recipient count updates; ensure selecting `Tamil` switches templates cleanly into Tamil copy rendered with `Noto Sans Tamil`.
   - In `reports.html`, `lab.html`, `videos.html`, and `social.html`: wire `window.pulseWasm.filterRecords` / `scoreMatch` + crisp `<select>` controls (inheriting Agent 2's fixed chevrons!) + polished `.ui-empty-state` views when `0` patients/lab orders/reports exist on clean start (`[D3]`).
   - In `profileview.html`: remove any Demo Data seed action completely (`[D3]`); keep `Export Clinic Backup (JSON)`, `Import Clinic Backup (JSON)`, and `Clear All Local Patient Data` (using `uiConfirm` + `/api/local-store/clear-patients`).

---

## 5. Concrete Tasks — Phase B (Wave 3A: Dead Code & Asset Pruning)

> **Wait until Wave 2 (`Agent 3` + `Agent 4A` + `Agent 5A`) has merged into `ui-c2-integration`!**

1. Delete the `8` orphaned `cleaned-partials/*.html` files listed in Section 3 (`138.3 KB`).
2. Write and run a strict repo-wide verification script scanning `server.js`, `lib/*.js`, `ui/*.{js,css,html}`, `cleaned-pages/*.html`, `cleaned-partials/*.html`, and `wasm/**` for every asset path in `captured-public-assets/`. Protect explicit CSS dependencies (`captured-public-assets/Content/ui/print.css`, `captured-public-assets/Content/ui/fonts/NotoSansTamil*`, `/Content/images/favicon.ico`, kept FullCalendar/ZingChart/DataTables/odontogram teeth assets) and delete **100% of remaining zero-reference files** (including `Content/ui/{a11y,components,shell,typography,tokens,page-*}.css`, unused `AtkinsonHyperlegible-*.ttf`, unused `Content/ui/icons/`, and dropped bloated vendor scripts/themes).
3. Regenerate `ASSETS.json` programmatically from surviving files in `captured-public-assets/` (updating byte sizes & paths accurately).
4. Run a smoke crawl (`capture.js` / server static check) confirming zero `404` requests for any referenced asset on any of the 16 HTML pages!

---

## 6. Method & Verification

1. Wave 2 branch:
   ```powershell
   git worktree add -b fix/c2-agent-4-ops ..\REA-worktrees-c2\agent-4 ui-c2-integration
   ```
2. Audit first -> write `audit/agent-4-findings.md`.
3. Make atomic commits (Phase A per logical group; Phase B after Wave 2 merge).
4. Verify against isolated server on port `3114` (`$env:CLINIC_STORE_PATH = "$env:TEMP\pulse_c2_agent4.json"`):
   - Empty clinic boot + seeded CRUD test on Reports (Export CSV), Lab (Add Lab + Add Order + inline status change), Patient Connect (all 4 new filters + Tamil message), Videos (search + Add/Edit link + click guide), Social (filter + SVG poster render), Settings, Profile (Backup Export/Import/Clear).
   - After Wave 3A: `capture.js http://127.0.0.1:3114 audit/screens/after-agent-4` confirms `0` empty assets, `0` console/page/404 asset errors, `0` Axe violations, **`0` `targetsUnder24`**, `0px` horizontal overflow across all 10 routes at `360px`, `768px`, and `1440px`, plus clean `#mobSearch`/bell/quickbook/`NR` header bar visible at `360px` & `768px`!
5. Write `audit/agent-4-verification.md` reporting exact asset disk reduction (before `347` files / `10.53 MB` -> after count & MB), deleted partials, and screenshot proofs.

---

## 7. Finding Format (`audit/agent-4-findings.md`)

`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

---

## 8. Deliverables

1. `audit/agent-4-findings.md` (before coding)
2. Atomic Phase A commits on `fix/c2-agent-4-ops` (Wave 2)
3. Atomic Phase B dead-partial / asset-prune / `ASSETS.json` commits (Wave 3A)
4. `audit/agent-4-verification.md`

---

## 9. Local-First Rule

Zero external links, CDN embeds, iframe auto-loads, or cloud telemetry. All image posters, guides, fonts, and exports remain 100% on-device.
