# Agent 2 — Design System Tokens, Unified Lean CSS, Mobile Stacked Cards & Touch Targets

> **Branch**: `fix/c2-agent-2-styles` | **Worktree**: `..\REA-worktrees-c2\agent-2` | **Wave**: 1 | **Test Port**: `3112`

---

## 1. Mission

Eliminate the CSS specificity wars and layout defects caused by layered legacy Bootstrap/AdminLTE overrides inside `ui/ui.css` (`P0-06`, `P0-07`, `P1-12`): fix the `.form-control:not(...)` vs `select.form-control` specificity collision (`ui/ui.css:997` vs `2142`) that strips dropdown chevrons sitewide, slash the `1,077` `!important` overrides, deduplicate `8` repeated selector blocks, purge `88` unused CSS classes, wire the unused `--ui-dental-*` odontogram tokens in `ui/tokens.css`, fix all visual layout flaws (`dashboard` `310px` slot scroll trap, `Open/Booked` checkbox-like legend, `#firstName2` field artifact, `patient_detail` `.timeline-badge` overlap/border clipping & left-rail icon misalignment, `consultation` mobile stacked tabs & curved split chip borders), implement responsive `[data-label]` stacked mobile table cards (`<= 640px`, `P0-07`), and drive WCAG 2.2 `< 24×24px` interactive targets down from `61` instances to **`0`** (`P1-08`).

---

## 2. Required Reading (Read Before Editing)

1. `audit/KNOWLEDGE.md` (`P0-06`, `P0-07`, `P1-08`, `P1-09`, `P1-10`, `P1-12`)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` & `agents/HANDOFF.md` (`C2-HO-002`)
4. `ui/tokens.css` (153 lines)
5. `ui/ui.css` (3,430 lines)
6. `captured-public-assets/Content/ui/print.css`
7. Screenshots in `audit/screens/before/`: `dashboard-{360,1440}.png`, `patient-detail-{360,1440}.png`, `consultation-{360,1440}.png`, `reports-360.png`, `search-360.png`, `lab-360.png`, `appointment-list-360.png`, `settings-360.png`, `calendar-{360,1440}.png`

---

## 3. Owned Files (Exclusive Write Set)

- `ui/tokens.css`
- `ui/ui.css`
- `captured-public-assets/Content/ui/print.css`
- `audit/agent-2-findings.md` (created before coding)
- `audit/agent-2-verification.md` (created after verification)
- `agents/HANDOFF.md` (append ONLY under Agent 2 / `C2-HO-002` resolution)

> **Strictly DO NOT touch**: `server.js`, `lib/*`, `ui/*.js`, `ui/*.wasm`, `cleaned-pages/*`, `cleaned-partials/*`, `ASSETS.json`, `verify.js`, `test_local_storage.js`.

---

## 4. Concrete Tasks

1. **Audit & Finalize `ui/tokens.css` (`P1-12`)**:
   - Inspect all `84` tokens (`15` currently unused: `--ui-on-accent-muted`, `--ui-danger-dark`, `--ui-dental-enamel`, `--ui-dental-dentin`, `--ui-dental-caries`, `--ui-dental-restoration`, `--ui-dental-rct`, `--ui-dental-crown`, `--ui-dental-extraction`, `--ui-dental-implant`, `--ui-dental-bleeding`, `--ui-dental-calculus`, `--ui-text-lg`, `--ui-sidebar-w`, `--ui-focus-danger`).
   - Wire `--ui-dental-*` into odontogram chart chips/teeth condition highlights, wire `--ui-sidebar-w`, `--ui-text-lg`, `--ui-focus-danger`, and `--ui-danger-dark` into real UI states, and delete any genuinely redundant/unused token so **100% of tokens defined in `ui/tokens.css` are actively referenced**.
   - Confirm `--ui-font-sans` (`"Atkinson Hyperlegible Next"`) and `"Noto Sans Tamil"` load cleanly from local paths with `>= 12px` typography enforced everywhere (`tinyTextNodes === 0`) and `tabular-nums` applied to INR amounts, dates, times, file #s, and phone numbers.

2. **Fix Global `<select>` Chevron Specificity Collision (`P0-06`)**:
   - In `ui/ui.css:997`, `.form-control:not(.search_form-control):not(.searchfield):not(.searchfield1)` holds specificity `(0, 4, 0)` and declares `background: var(--ui-surface) !important; background-image: none !important; padding: 8px 12px !important;`. This overrides `ui/ui.css:2142` (`select.form-control` at `(0, 1, 1)`), wiping out dropdown arrows on `#reportModuleSelect`, `#reportGender`, `#reportLocation`, `#reportStatus`, Lab selects, DataTables length selects, and Patient Detail dropdowns.
   - Refactor input vs. select rules cleanly (`input, textarea, .ui-input` separate from `select, select.form-control, .ui-select`) without specificity inflation, ensuring **every `<select>` on every viewport renders a single crisp CSS chevron with `32px` right padding** (`select[multiple]` excluded) and **0 tofu `□` boxes or stray triangles**.

3. **Refactor & Slim `ui/ui.css` (`P1-12`)**:
   - Merge the `8` duplicate selector blocks and delete the `88` unused CSS classes identified in static audits.
   - Replace brute-force `!important` cascades (`1,077` down to `< 120` only where overriding 3rd-party FullCalendar/DataTables runtime inline styles) with clean, layered component classes for the unified single lean shell.
   - Ensure **0 raw hex colors** (`#[0-9a-fA-F]{3,8}`) appear in `ui/ui.css` or non-media `print.css` rules (all colors consume `var(--ui-*)` tokens).
   - Provide unified component styles for: `.ui-empty-state`, `.ui-error-banner`, `.ui-flow-toast`, `.ui-modal-backdrop[data-ui-modal="open"]`, `.ui-confirm-dialog`, `.ui-search-dropdown`, `.ui-quickbook-dialog`, `.ui-badge-*`, and crisp unified mobile/tablet top header bar (`#mobSearch` / `#MobileNavbarMenuSearchCol`, `#dekstopMenuIcon`, `#desktopSearch`, `#desktopNavMenu`, `NR` monogram badge).

4. **Implement Stacked Mobile Card Tables (`<= 640px`) (`P0-07`, `[D6]`)**:
   - Style `table.ui-responsive-cards` (and `.table-responsive table.ui-responsive-cards` at `@media (max-width: 640px)`) so each `<tbody> tr` becomes a crisp enamel card with `var(--ui-line)` border, radius, and padding, hiding `<thead>` accessibly and rendering each `<td data-label="...">` as a clear 2-column label/value row (with action groups aligned in a full-width footer strip).
   - At `@media (min-width: 641px)` (`768px` tablet & `1440px` desktop), keep full dense tabular layout with horizontal scroll wrapper `tabindex="0"` where needed.

5. **Zero Sub-24px Touch Targets (`targetsUnder24 === 0`) & Comfortable Clinical Targets (`P1-08`)**:
   - Audit every `< 24px` element flagged in `probe_targets.js` (`#male`/`#female` 13×13 radio/checkboxes, table row `a.ui-sched-name`, `a.AlPatientName`, Reports/Appointment List patient links 18–22.5px high, icon buttons, DataTables pagination controls).
   - Ensure every interactive control (`a`, `button`, `input`, `select`, `summary`, `[role="tab"]`, `[role="button"]`) meets **`>= 24×24px` (`min-height: 28px` / block hit-padding on table patient links; custom accessible `24×24px` visual wrapper/hit area around checkboxes & radios)** at ALL 3 viewports (`360px`, `768px`, `1440px`), and **`>= 44×44px` (`--ui-tap`)** on primary buttons, slot pills, tabs, and nav drawer links at `<= 768px`.

6. **Fix Component Visual Defects Found in `audit/screens/before/` (`P0-09`, `P1-10`)**:
   - **Dashboard (`home_index`)**: Replace the clipped `310px` `.ui-slots-scroll` trap with clean flow bands or generous toggleable groups showing Morning, Afternoon, and Evening clearly; fix `.ui-slot-legend` Open/Booked swatches (`border-radius: 999px` pills matching slot buttons instead of checkbox squares); clean up Quick-Add `#firstName2` padding/underline spacing.
   - **Patient Detail (`patient_detail`)**: Fix `.timeline-badge` horizontal offset & z-index so it sits cleanly inside the vertical timeline rail without colliding with date headers or top borders; normalize `.fixedColumnSize-15 .list-group-item` Clinical Actions rail buttons so icon and label always align horizontally in one crisp row with consistent icon sizing; stack right-column `#AccordianContainer` below `992px` in clean normal flow.
   - **Consultation (`dental_consultation`, `dc_section1`)**: Convert left vertical Consultation tabs into a compact scrollable pill bar on `<= 768px` (eliminating the 270px vertical push above the odontogram at `360px`), style the 8 condition buttons cleanly (no half-curved/split left borders) using `--ui-dental-*` tokens, align top action bar buttons (`Medical Conditions`, `Schedule Appointment`, `Follow Up`, `Complete Consultation`, `Back to Patient Chart`), and keep all 32 FDI teeth cleanly scannable at every width.
   - **Calendar (`calendar`)**: Style FullCalendar (`fc-toolbar`, `fc-button-active`, `fc-agendaWeek`, `fc-time-grid`) for crisp teal contrast (`>= 4.5:1`) and comfortable vertical row height covering morning through evening hours.
   - **Print Styles (`Content/ui/print.css`)**: Harmonize `@media print` rules for clean monochrome case-paper, consultation preview, prescription, and report printouts using tokenized/print-safe variables.

---

## 5. Method & Verification

1. Create isolated worktree:
   ```powershell
   git worktree add -b fix/c2-agent-2-styles ..\REA-worktrees-c2\agent-2 ui-c2-integration
   ```
2. Audit and write `audit/agent-2-findings.md` before modifying CSS.
3. Make one atomic commit per logical change (tokens, select chevron specificity & CSS dedup, mobile card table system & touch targets, clinical component fixes, print CSS).
4. Publish final CSS class & mobile card conventions in `agents/HANDOFF.md` (`C2-HO-002`).
5. Run verification against port `3112` (`$env:CLINIC_STORE_PATH = "$env:TEMP\pulse_c2_agent2.json"`):
   - CSS checks: `0` raw hexes in `ui/ui.css`, `100%` brace balance, `< 120` `!important` declarations, all tokens in `ui/tokens.css` actively referenced.
   - Playwright CSSOM & geometry checks across `/report/reports`, `/lab/laboratory`, `/home/search`, `/home/index`, `/patient/detail`, `/dental/consultation`, `/calendar/index` confirming `#reportModuleSelect` & all `<select>` elements compute non-`none` chevron `background-image` + `paddingRight === '32px'`.
   - `node audit/tools/capture.js http://127.0.0.1:3112 audit/screens/after-agent-2` confirming `tinyTextNodes === 0`, `overflowX === 0` across 72 captures, dramatic drop in `targetsUnder24`, and `0` console/external errors.
6. Write `audit/agent-2-verification.md` citing `before/` vs `after-agent-2/` screenshots and metrics.

---

## 6. Finding Format (`audit/agent-2-findings.md`)

`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

---

## 7. Definition of Done

- `0` raw hex literals in `ui/ui.css` (`tokens.css` is the single color source of truth); `0` unused tokens in `ui/tokens.css`; `8` duplicate blocks merged & `88` dead CSS classes purged.
- `!important` count in `ui/ui.css` reduced from `1,077` to `< 120`.
- Every `<select>` on every route renders a visible dropdown chevron with `padding-right: 32px` at `360px`, `768px`, and `1440px`.
- `.ui-responsive-cards` renders structured stacked cards cleanly at `<= 640px` and full tables at `>= 768px`.
- `targetsUnder24` fixed at CSS/control level (`min-height >= 28px` links/buttons, `>= 24×24px` custom checkboxes/radios) with `0` horizontal overflow and `tinyTextNodes === 0`.

---

## 8. Deliverables

1. `audit/agent-2-findings.md` (before coding)
2. Atomic commits on branch `fix/c2-agent-2-styles`
3. Resolved `C2-HO-002` CSS contract in `agents/HANDOFF.md`
4. `audit/agent-2-verification.md` (before/after metrics + screenshot links)

---

## 9. Local-First Rule

Zero `@import url(http...)` or external font/icon URLs. Only local bundled `/ui/fonts/*.woff2`, `/Content/ui/fonts/NotoSansTamil-Variable.ttf`, and SVG data URIs / CSS gradients.
