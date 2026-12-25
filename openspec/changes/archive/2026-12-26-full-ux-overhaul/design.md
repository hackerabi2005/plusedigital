# Design

## Context

Dentagram (`v50`) runs on Cloudflare Workers + D1 SQLite with SSR HTML pages (`cleaned-pages/`, `cleaned-partials/`, `lib/views/`), vanilla ES module client bundles (`ui/flows/*.js` compiled via `esbuild` into `ui-flows.js`), per-page scripts (`ui/pages/*.js`), HTMX partial swaps, and modular stylesheets (`ui/css/*.css`) under strict CSP (`script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`). See `proposal.md` for motivation and the 6 delta specs under `specs/` for the exact behavioral requirements.

## Goals / Non-Goals

**Goals:**
- Deliver all 4 UX overhaul pillars without breaking strict CSP (zero inline `style=`, `<style>`, `on*=`), multi-tenant isolation, or existing API/deep-link contracts.
- Eliminate visual/interaction friction discovered in live Chromium audits across `1440×900`, `1280×800`, `862×722`, and `390×844` viewports.
- Keep all changes surgical and backwards-compatible with `verify.js` (`37/37`) and `test_multi_tenant_security.js` (`19/19`).

**Non-Goals:**
- No D1 database schema migrations (`0001`–`0010` stay unchanged).
- No Cloudflare R2 or SMS/WhatsApp API provider integration (copy is made clinic-friendly while fail-closed `503` / disabled states remain).
- No Bootstrap 4 removal or CSS `@layer` migration in this change (targeted overrides in `ui/css/20-components.css` eliminate the `#007bff`/`#0d6efd` clash safely).

## Decisions

### 1. Visit Cart Stacked Line-Item Cards & Single-Open Accordions (`lib/views/dental.js`, `ui/pages/dental_consultation.js`, `ui/css/30-consultation.css`)
- **Decision:** Render `#section2` (Procedures) and `#section3` (Rx) inside `#dcVisitRail` as compact vertical item cards (via responsive CSS transformation of `.ui-responsive-cards` scoped to `#dcVisitRail`, or dedicated compact card markup on consultation partials) while keeping tabular layout on full-width Patient Detail views. Enforce single-open accordion behavior on `#dcVisitRail details.ui-rail-card` (`toggle` listener closes sibling `<details>` when one opens; initial SSR leaves only `#dcRailCard2` `open`).
- **Rationale:** CSS-driven stacked item cards inside `#dcVisitRail` reuse existing HTMX swap targets (`#section2`, `#section3`, `#section4`) and `js-proc-edit`/`js-proc-delete` hooks with zero API changes and zero risk of breaking `verify.js` DOM checks.
- **Alternative Considered:** Building a separate JSON-rendered Visit Cart SPA component — rejected because it duplicates server rendering logic and breaks HTMX partial parity.

### 2. Odontogram Condition Bar Placement & Duplicate FDI Removal (`cleaned-partials/dc_section1.html`, `ui/pages/dc_section1.js`)
- **Decision:** Move the interactive color-coded `Apply Condition` chip strip directly beneath `#dcChartFocusWrap` (above `#detailConditionsWrap`), merging legend swatches into the clickable chips themselves so doctors never click a dead legend. Hide duplicate embedded `<text>` labels inside tooth SVGs (or clip via container / keep single HTML `.ui-dc-tooth-num`) and add a clear visual toggle state + scroll-into-view when clicking `Upper Notes`.
- **Rationale:** Combines two redundant UI bands into one high-affordance control immediately below the teeth.

### 3. Edit Appointment Modal Fix & Self-Conflict Exclusion (`ui/flows/40-quick-book.js`, `ui/css/20-components.css`)
- **Decision:** Diagnose and fix why `openQuickBookModal({ eventId })` renders a blank body on `/calendar/index` (ensure `#uiQuickBookModalBody` is never collapsed/occluded by `ui-modal-origin-open` transform/opacity or missing scroll-body flex height). Ensure ALL conflict-check code paths (slot chips, time `<select>` change, and submit validation) filter out entries where `String(b.id) === String(currentEventId)`. Rename the dismiss button in Edit mode to `Close` while keeping `Cancel Appointment` on the left.
- **Rationale:** Fixes a real user-facing bug where editing any booked appointment warned against itself and showed confusing dual `Cancel` buttons.

### 4. Deduplicated Branch Selectors (`ui/flows/60-clinical.js`, `src/data/settings.js`)
- **Decision:** Deduplicate `doc.locations` by normalized `id` and `name.toLowerCase().trim()` inside `hydrateDoctorContext()` (and prevent duplicate branch persistence when `locationsList` updates `doctor_accounts.branches_json`).
- **Rationale:** Guarantees no branch dropdown ever shows repeated branch names even if historical settings rows had duplicate entries.

### 5. Single Canonical 4-Stage Lab Pipeline & Centered Lab Modals (`ui/pages/lab.js`, `cleaned-pages/lab.html`, `ui/css/90-pages-inline.css`)
- **Decision:** Replace the 3 overlapping status controls per row in `ui/pages/lab.js` with one canonical 4-stage interactive stepper (`Ordered` → `Try-In` → `Ready` → `Fitted`, mapped to existing backend status strings `Ordered`, `In Progress`, `Received`, `Delivered` for 100% API/report compatibility). Keep `Add Lab Order` and `Add Lab Partner` backdrops as direct children of `<body>` (outside `<main class="content-wrapper">` if `content-wrapper` has a transform/margin containing block that trapped `position: fixed` to the left side!) so `position: fixed; inset: 0` centers across the full `100vw` viewport. Add a shared `Lab Orders | Lab Partners | Inventory Stock` pill bar on both `/lab/laboratory` and `/home/inventory`.
- **Rationale:** Moving modals outside any transformed/offset ancestor (or ensuring no ancestor creates a `fixed` containing block) cleanly fixes the far-left `x: 16.8px` docking bug without JS positioning hacks.
- **Alternative Considered:** Adding a new DB status enum — rejected because mapping the 4 UI stages to existing `Ordered` / `In Progress` / `Received` / `Delivered` values preserves 100% compatibility with existing data and reports.

### 6. Visit-Grouped Patient Detail Timeline & Hold-to-Confirm Scope (`lib/views/patients.js`, `cleaned-pages/patient_detail.html`, `ui/flows/80-shell.js`)
- **Decision:** Group same-day timeline events in `buildTimelineHtml()` by normalized `DD/MM/YYYY` visit date into a single collapsible `<details class="ui-visit-card" open>` encounter card (with summary badges for Appointments, Conditions, Procedures, Rx, Invoice). Remove the redundant right-column `Billing Details` / `PatientDetailsAccordions` block on `patient_detail.html` (giving the tabbed workspace full width) and deduplicate the `Profile & Consents` header/summary table. In `openConfirmModal()` (`ui/flows/80-shell.js`), keep instant single-click confirmation by default (`cfg.holdToConfirm` false/omitted) and opt-in `holdToConfirm: true` with explicit `"Hold to permanently delete"` label ONLY on irreversible permanent deletions (voided invoice permanent purge, clear all patient data).
- **Rationale:** Satisfies the durable `patient-workspace-and-billing` spec while keeping everyday row deletes crisp and predictable.

### 7. Centered `640px` `Ctrl+K` Command Modal & Clinic Teal System Override (`ui/flows/20-cmd-palette.js`, `ui/css/20-components.css`, `cleaned-pages/patientconnect.html`)
- **Decision:** Refactor `#uiCmdPalette` from an inline header dropdown (`360px`) into a centered `640px` modal dialog (`max-width: min(640px, calc(100vw - 32px))`) with backdrop, keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Shift+Enter`/`Escape`), unclipped subtitles, and at most 2 compact row actions (`Consult`, `Chart`). Override Bootstrap's `.btn-primary.active`, `.btn-group > .btn-primary`, `.nav-pills .nav-link.active`, and `.pagination .page-item.active .page-link` in `ui/css/20-components.css` using `var(--ui-teal)` and `var(--ui-on-accent)` (with light badge contrast overrides inside active tabs). Update `cleaned-pages/patientconnect.html` chrome marker from `active=settings` to `active=patients`, and move the template composer card above the recall queue.

## Risks / Trade-offs

- **[HTMX / Playwright Selector Breakage]** → Preserve existing element IDs (`#section1..#section6`, `#dcVisitRail`, `#addOrderModal`, `#labTabOrders`, `#labTabPartners`, `#uiQuickBookBackdrop`) and data attributes (`data-ui-sync`, `data-pd-tab`, `data-status-mode`) so `verify.js` and `test_multi_tenant_security.js` keep passing without regressions.
- **[Strict CSP Violations]** → Ban inline `style="..."` or `el.style.cssText`; put every layout/card/modal/teal rule into `ui/css/*.css` and verify zero CSP console errors in Chromium.
- **[CSS Specificity vs. Bootstrap 4]** → Place Clinic Teal active overrides in `ui/css/20-components.css` loaded after `bootstrap.min.css`, matching Bootstrap's exact selector specificity without overusing `!important`.
- **[Transformed Ancestor Breaking `position: fixed` Modals]** → Audit `<main>` / `.content-wrapper` for `transform`/`backdrop-filter` rules in `ui/css/65-glass-motion.css` so `.ui-modal-backdrop` is never trapped inside a sub-viewport containing block.
