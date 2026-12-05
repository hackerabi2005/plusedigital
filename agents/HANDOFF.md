# Agent Handoff Ledger & Contracts

---

## Agent 2 — Design System Token & CSS Class Contract (Wave 1 Complete)

> **Owner**: Agent 2 (`fix/agent-2-styles`)  
> **Single Source of Truth**: `ui/tokens.css` + `ui/ui.css` (injected on 100% of pages via `server.js:UI_HEAD`)  
> **Alias Bridge**: `captured-public-assets/Content/ui/tokens.css` (100% `var(--ui-*)`, zero raw hex colors)  
> **Neutralized Legacy Files**: `captured-public-assets/Content/ui/{typography,a11y,components,shell,page-dashboard,page-calendar,page-appointment-list,page-dental-consultation}.css` (comment stubs only; `print.css` preserved for `@media print`).

### 1. Canonical CSS Tokens (`ui/tokens.css`)
- **Neutrals**: `--ui-enamel`, `--ui-surface`, `--ui-surface-subtle`, `--ui-ink`, `--ui-ink-secondary`, `--ui-muted`, `--ui-line`, `--ui-line-strong`, `--ui-header-bg`, `--ui-backdrop`, `--ui-media-bg`
- **Brand**: `--ui-teal`, `--ui-teal-dark`, `--ui-mint`, `--ui-mint-soft`, `--ui-on-accent`, `--ui-on-accent-muted`, `--ui-teal-border`, `--ui-teal-ring`, `--ui-teal-shadow`
- **Semantics (≥6.5:1 contrast on soft pills)**: `--ui-ok`, `--ui-ok-dark`, `--ui-ok-soft`, `--ui-ok-border`, `--ui-saffron`, `--ui-saffron-ink`, `--ui-saffron-soft`, `--ui-saffron-border`, `--ui-danger`, `--ui-danger-dark`, `--ui-danger-soft`, `--ui-danger-border`
- **Dental Chart**: `--ui-dental-enamel`, `--ui-dental-dentin`, `--ui-dental-caries`, `--ui-dental-restoration`, `--ui-dental-rct`, `--ui-dental-crown`, `--ui-dental-extraction`, `--ui-dental-implant`, `--ui-dental-bleeding`, `--ui-dental-calculus`
- **Typography**: `--ui-font` (local `Atkinson Hyperlegible Next` 400–700 + `Nirmala UI` + local `Noto Sans Tamil`), `--ui-font-tamil`, `--ui-text-xs` (12px), `--ui-text-sm` (14px), `--ui-text-md` (16px), `--ui-text-lg` (20px), `--ui-text-xl` (24px), `--ui-weight-{regular,medium,semibold,bold}`, `--ui-leading`, `--ui-leading-tight`, `--ui-leading-tamil`
- **Spacing (4px grid)**: `--ui-s1` (4px), `--ui-s2` (8px), `--ui-s3` (12px), `--ui-s4` (16px), `--ui-s5` (24px), `--ui-s6` (32px)
- **Geometry & Radii**: `--ui-header-h` (56px), `--ui-sidebar-rail` (64px), `--ui-sidebar-w` (220px), `--ui-drawer-w` (256px), `--ui-tap` (44px), `--ui-r-control` (8px), `--ui-r-card` (12px), `--ui-r-panel` (12px), `--ui-r-pill` (999px)
- **Elevation, Layers & Motion**: `--ui-shadow-1`, `--ui-shadow-2`, `--ui-shadow-rail`, `--ui-focus`, `--ui-focus-danger`, `--ui-z-sticky` (20), `--ui-z-backdrop` (34), `--ui-z-drawer` (35), `--ui-z-modal` (50), `--ui-z-toast` (60), `--ui-fast` (140ms), `--ui-med` (200ms), `--ui-ease`

### 2. Canonical Utility & Component Classes (`ui/ui.css`)
- **3-Tier Buttons**: `.ui-btn` + `.ui-btn-primary` (or `.btn-primary`), `.ui-btn-secondary` (or `.btn-outline-secondary`, `.btn-default`), `.ui-btn-danger` (or `.btn-danger`, `.btn-outline-danger`), `.ui-btn-ghost`; sizes `.ui-btn-sm`, `.ui-btn-md`, `.ui-btn-lg`, `.ui-btn-icon-only`
- **Status Chips & Badges**: `.ui-status` + `.ui-status-confirmed`, `.ui-status-waiting`, `.ui-status-inchair`, `.ui-status-done`, `.ui-status-cancelled`; `.ui-badge` + `.ui-badge-{success,warning,error,info,teal,neutral}`
- **Patient Medical Alert Pills**: `.ui-alert-pill-critical` (red tint), `.ui-alert-pill-high` (amber tint), `.ui-alert-pill-clear` (green tint)
- **States & Feedback**:
  - `.ui-empty-state` (`.ui-empty-state-title`, `.ui-empty-state-desc`, `.ui-empty-state-actions`)
  - `.ui-loading-skeleton` (shimmer honoring `prefers-reduced-motion`)
  - `.ui-error-banner` & `.ui-alert` + `.ui-alert-{success,warning,error,info}`
  - `.ui-flow-toast`
- **Overlays & Interactions (for Agent 5)**:
  - **Mobile Drawer**: Toggle `body.sidebar-open` or `body.ui-drawer-open` (or `#dekstopmenu.is-open`) paired with `.ui-sidebar-backdrop` (automatically displays at `z-index: 34` under `#dekstopmenu` at `z-index: 35`). Link labels inside `#dekstopmenu .sidebar-menu > li > a > span.ui-sr-only` automatically unhide in the `<= 991px` drawer.
  - **Confirm Modal**: `.ui-modal-backdrop` > `.ui-confirm-dialog` (`.ui-confirm-dialog-header`, `.ui-confirm-dialog-body`, `.ui-confirm-dialog-actions`)
  - **Global Search Dropdown**: `.ui-search-dropdown` > `.ui-search-item` (active state `.is-active` or `[aria-selected="true"]`)
  - **Tooltip**: `.ui-tooltip`
- **Layout & Numerals**: `.ui-card`, `.ui-grid` + `.ui-grid-cols-{2,3,4}`, `.ui-breadcrumbs` (`.ui-breadcrumb-item`, `.ui-breadcrumb-link`, `.ui-breadcrumb-current`), `.tabular-nums` (also applied automatically to `.table td`, `.AppointmentTime`, `.dateSpan`, `.AlTime`, `.AlPatientMobile`, `.RecentPatientMobileNumber`, `.billing-amount`).
- **Owner Mandate — No Brand Logos**: `#PulseNavLogo`, `#desktopLogo`, `#mobileLogo`, `nav.top-nav a.brand`, `.login-left .logo`, `.login-logo`, `.ui-header-brand`, and `img[src*="clinic-logo.svg"]` are hidden via CSS across all routes and viewports. Agents 3 and 4 may also safely delete those logo elements from HTML templates.

### 3. Handoff Requests from Agent 2

### HO-201 | From: Agent 2 -> To: Agent 5 | Status: OPEN
- **Target file**: `ui/ui-a11y.js` / `ui/ui-flows.js`
- **Related finding**: `UX-03`, `UX-12`
- **Exact change requested**: Render or toggle a `.ui-sidebar-backdrop` element whenever `body.sidebar-open` / `body.ui-drawer-open` is toggled on `<= 991px`, close the drawer on backdrop click or `Escape`, and trap focus inside `#dekstopmenu` while open.
- **Why needed**: Agent 2 fixed the `#dekstopmenu` specificity lock and styled `.ui-sidebar-backdrop` at `z-index: 34`, so Agent 5 only needs to wire backdrop click + Escape + focus trap behavior.
- **Resolution**: *(pending)*

### HO-202 | From: Agent 2 -> To: Agent 4 | Status: OPEN
- **Target file**: `cleaned-pages/lab.html` (DataTables length select) and `cleaned-pages/reports.html` (`.table-responsive`)
- **Related finding**: `UX-12`, `UX-15`
- **Exact change requested**: Ensure DataTables length `<select>` uses `.form-control` (not nested native+custom select styling) so the single chevron aligns cleanly on `lab-360`, and add `tabindex="0"` to `.table-responsive` wrappers on `reports.html` (and Settings sub-page tables via Agent 1) to clear the remaining `scrollable-region-focusable` Axe violation.
- **Why needed**: Agent 2 does not own `cleaned-pages/*.html` or `lib/views.js`.
- **Resolution**: *(pending)*
