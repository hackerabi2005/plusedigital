# Design

## Context

Dentagram runs on Cloudflare Workers (`src/worker.js`) with D1 SQLite (`src/db.js`, `src/mutations.js`), R2 (`CLINIC_FILES`), SSR view builders (`lib/shell.js`, `lib/views.js`), static templates (`cleaned-pages/*.html`, `cleaned-partials/dc_section1.html`) compiled into `src/generated/templates.js` via `scripts/build-assets.js`, and frontend assets (`ui/tokens.css`, `ui/ui.css`, `ui/ui-flows.js`, `ui/ui-a11y.js`). Live production is currently at `?v=30` while the local tree holds uncommitted `?v=33`–`?v=34` improvements and pending migration `0008`. See `proposal.md` for problem motivation and `specs/*/spec.md` for observable requirements.

## Goals / Non-Goals

**Goals:**
- Unify CSS token, button, form-control, FullCalendar, and responsive mobile table rules in `ui/tokens.css` and `ui/ui.css` so Bootstrap 4 legacy rules no longer break spacing or button hierarchy.
- Deliver 1-click navigation and findability via a grouped expanded desktop sidebar (`lib/shell.js`, `ui/ui-a11y.js`), unified `56px` mobile header, `Ctrl+K` Command + Patient palette (`ui/ui-flows.js`), and IST-tabbed Dashboard (`home_index.html`, `lib/views.js`).
- Promote Patient Detail Billing, Rx, Files, Lab, and Profile into inline tabs while sharing unified Billing & Rx components across Patient Detail and Dental Consultation (`patient_detail.html`, `dental_consultation.html`, `lib/views.js`, `src/worker.js`).
- Fix Odontogram SVG rendering, Tab 1 Clinical Exam capture, procedure/condition row editing, and mobile `2x8` quadrant layout (`cleaned-partials/dc_section1.html`, `ui/ui-flows.js`).
- Clean up Reports, Patient Guides, Support, Inventory/Expenses, and cloud-synced copy, then verify via `build:assets`, `wasm:test`, `test:security`, and `playwright-cli`.

**Non-Goals:**
- Rewriting the backend away from Cloudflare Workers / D1 / HTMX or removing Bootstrap 4 grid utilities completely in one step (instead, isolate and override Bootstrap cleanly).
- Changing authentication crypto, multi-tenant partitioning rules, R2 lossless upload security invariants, or the 15s Dashboard polling interval.
- Implementing SMS/WhatsApp external gateway delivery (remains gated behind future API keys).

## Decisions

1. **CSS Layering & Control Scale (`ui/tokens.css`, `ui/ui.css`)**:
   - *Decision*: Define explicit `.btn-xs` (`28px` desktop / `36px` mobile action cluster), standardize `.form-control-sm` / `select.form-control-sm` / `.btn-sm` at `36px`, restore teal `.btn-outline-primary`, scope mobile tap targets to `.ui-tap` and `<label>` wrappers around `24px` inputs instead of `* .btn { min-height: 44px !important }`, and remove `#divLab .btn` / `button[onclick*="Order"]` forced-teal rules.
   - *Rationale*: Eliminates height mismatches and broken destructive-button hierarchy without rewriting every Bootstrap grid class in 19 HTML templates.
   - *Alternative*: Full Bootstrap removal; rejected due to high regression surface across 19 templates.

2. **Sidebar & Zero-FOUC State (`lib/shell.js`, `ui/ui-a11y.js`)**:
   - *Decision*: Default desktop (`>=1200px`) sidebar to expanded (`220px`) grouped into 4 labeled sections, apply a tiny synchronous `<head>` pre-paint script reading `localStorage.getItem('pulse.sidebarExpanded')`, and unify `ui/ui-a11y.js` `enhanceSidebarNav()` with `lib/shell.js` prefix matching (`resolveActiveKeyFromPath`). Merge mobile `#mobSearch` trigger into the single `56px` topbar.
   - *Rationale*: Prevents initial layout jump and fixes dropped active states across 13+ subroutes while reclaiming `48px` on mobile.

3. **Shared Billing & Rx Partials/Renderers (`lib/views.js`, `src/worker.js`, `src/mutations.js`, `ui/ui-flows.js`)**:
   - *Decision*: Share one canonical Billing Ledger HTML builder and one canonical Rx Workspace builder across Patient Detail tabs and Consultation Tabs 3–4. Track Consultation procedure billing state (via existing invoice/procedure linkage or `source_proc_ids` / `billed` metadata—preferring existing schema or additive safe migration `0009` only if needed) so Consultation Tab 4 shows unbilled items and prevents duplicate invoicing. Keep Patient Billing open after invoice creation and highlight the new card.
   - *Rationale*: Eliminates feature drift (missing Edit/Print/Allergy confirm in Consultation Rx; dead-end duplicate invoicing in Consultation Billing).

4. **Odontogram SVG & Mobile Quadrant Toggle (`cleaned-partials/dc_section1.html`, `ui/ui-flows.js`, `ui/ui.css`)**:
   - *Decision*: Replace fragile CSS `top:-22px/-36px` SVG crops with viewBox-fitted explicit-dimension SVGs, drive per-tooth condition color classes via `data-cond-cls` attributes, add per-condition `Delete` and Tab 2 Procedure `Edit`/`Delete` endpoints/actions, and provide a `2x8` Quadrant Grid mode on `<=768px` with a sticky condition pill bar.
   - *Rationale*: Directly fixes intermittent blank tooth cards and `972px` horizontal mobile overflow without losing the traditional 16x2 arch view on desktop.

5. **Execution & Asset Versioning**:
   - Bump `UI_ASSET_VER` to `'35'` across `lib/shell.js` and the 4 standalone auth/admin HTML templates, rebuild `./public` and `src/generated/templates.js` via `npm run build:assets`, and organize parallel swarm implementation across strictly non-overlapping file ownership (`Design System & Shell` · `Clinical Workspaces & Flows` · `SSR Views, Ops & Backend` · `Verification`).

## Risks / Trade-offs

- **Risk**: Moving Dashboard `Add Patient` into a modal could surprise habitual users expecting the bottom form -> **Mitigation**: Place prominent `+ New Patient` CTAs in the topbar, Dashboard header, Patients page, and `Ctrl+K` Command bar.
- **Risk**: Promoting Patient Detail panels into inline tabs changes DOM selectors tested by `test_multi_tenant_security.js` or `qa/` scripts -> **Mitigation**: Keep backward-compatible element IDs/routes (`/patient/patientoverview`, `#pdActionModal` for quick-entry actions like Exam/Vitals/Notes) and run `npm run test:security` + `qa/` checks before sign-off.
- **Risk**: Live production is still on `?v=30` without R2 `CLINIC_FILES` or remote migration `0008` -> **Mitigation**: Verify all changes locally (`wrangler dev` + local D1) first, and coordinate Cloudflare R2 enablement + `0008` remote migration before deploying `?v=35`.
