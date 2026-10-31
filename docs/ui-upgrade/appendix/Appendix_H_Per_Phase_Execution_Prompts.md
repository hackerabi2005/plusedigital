# Appendix H: Developer Per-Phase Execution Prompts
**Pulse Dental Practice Management System (`mydigitalclinic.net` Reconstructed Baseline)**
**Project Scope**: UI Upgrade Planning & Modernization Documentation
**Status**: Authoritative Verified Baseline

---

## 1. Overview & Execution Governance

This appendix provides ready-to-use, battle-tested execution prompts designed for junior or senior software engineers implementing the modernization roadmap across **Phases 0 through 5**.

Each prompt establishes:
1. Exact scope boundaries and file targets.
2. Mandatory architectural rules (e.g., zero backend changes, strict CSS isolation, exact token usage).
3. Step-by-step implementation procedures.
4. Independent verification and test acceptance criteria.

---

## 2. Phase 0 Prompt: Safety, Server Isolation & Deployment Hardening

```markdown
# TASK: Phase 0 — Safety, Security Baseline & Migration Allowlist Engine

## Role & Context
You are the Lead Implementation Engineer for the Dental Practice Management System UI upgrade.
Your goal is to harden the runtime environment, implement clinical data privacy protections, catalog vendor assets for replacement, and deploy the per-page migration allowlist engine in `server.js` without touching application presentation code or altering backend API business logic.

## Critical Invariants & Rules
1. DO NOT modify any HTML views or stylesheets in this phase.
2. DO NOT modify backend data endpoints or API payload contracts. (Any mock data refactoring like `homeweekly2` is cataloged strictly under Backend Dependencies).
3. Keep runtime code changes strictly surgical within `package.json` and `server.js:260-268` (allowlist engine only).

## Implementation Tasks

### 1. Repository Privacy & Clinical Data Sanitization (Safety First)
- Ensure the repository visibility is set to **Private** in GitHub settings.
- Purge any real doctor, clinic, or patient identifiable information (PHI) from git commit history using `git filter-repo` or a clean branch export.
- Standardize all demonstration data to synthetic test identities:
  - Names: `Test Patient 01`, `Test Patient 02`, `Dr. Lead Clinician`
  - Mobile numbers: `00000 00001`, `00000 00002`
  - Emails: `patient01@example.com`, `clinic@example.com`
- Add captured raw screenshot dumps, debug caches, and local logs to `.gitignore`.

### 2. Vendor Brand & Identity Sweep Audit
- Catalog all proprietary vendor ("Pulse PMS" / "Pulse Digital") assets in preparation for Phase 1 replacement:
  - Product naming: Replace all occurrences of "Pulse PMS" with original clinic application name.
  - Logo & Favicons: Replace vendor SVG/PNG logos (`captured-public-assets/Content/images/logo.png`) with original brand mark.
  - Tooth Drawings: Catalog all 52 proprietary tooth graphics (`captured-public-assets/Content/images/dental/*.svg|png`) to be replaced by custom Tabler-compatible dental SVG glyphs.
  - Vendor stock photos and support banners (`patientconnect.html`, `login_home.css`).
  - Legal copy: Replace "© 2025 Pulse Digital" lines with clinic practice ownership notice.

### 3. Optimize Production Lambda Dependencies (`package.json`)
- In `package.json:12-15`, move `"playwright": "^1.64.1"` from `dependencies` into `devDependencies`.
- Run `npm install` to ensure lockfile synchronization without production bundle bloat.
- Verify: Confirm that `npm list --omit=dev` produces zero external runtime dependencies.

### 4. Deploy Per-Page Migration Allowlist Engine (`server.js:260-268`) [Proposed]
- Directly above `sendHtml()` in `server.js:260`, establish the migration registry and asset injection pipeline:
  ```javascript
  const MIGRATED_PAGES_ALLOWLIST = new Set([]);

  const MODERN_HEAD_ASSETS = `
    <link rel="stylesheet" href="/Content/ui/tokens.css">
    <link rel="stylesheet" href="/Content/ui/layout.css">
    <script src="/Content/js/bootstrap-compat.js" defer></script>
  `;

  const LEGACY_CSS_REGEX = /<link[^>]+href=["'][^"']*(?:bootstrap|AdminLTE|Site_min|skin-black|min1024|ipadPortrait|min1288|min1440|min1920|mobilePortrait|smallMobilePortrait|styles\.min\.css|ns-style|ns-default|animate\.min\.css|jquery-ui\.css)[^"']*["'][^>]*>/gi;
  ```
- Update `sendHtml(res, html, statusCode = 200, pageKey = null)`:
  - If `pageKey` or incoming route matches `MIGRATED_PAGES_ALLOWLIST`:
    1. Strip all legacy stylesheets using `LEGACY_CSS_REGEX`.
    2. Strip dead IE conditional comments (`<!--[if lt IE 9]>...<![endif]-->`).
    3. Inject `${MODERN_HEAD_ASSETS}\n</head>`.
    4. STRICT: DO NOT inject `GLOBAL_LAYOUT_FIX`.
  - If unmigrated: preserve existing legacy behavior 100% identically (including `GLOBAL_LAYOUT_FIX`).

### 5. Serverless Deployment & Backend Dependency Assessment
- Note that `server.js:24` and `server.js:1440` currently read `captured-pages/homeweekly2.html` at runtime.
- DO NOT delete or alter `captured-pages` runtime reading in `server.js` during UI Phase 0 (cataloged in Backend Dependencies).
- Ensure `vercel.json` retains necessary files until the backend API team separates data storage from captured mock files.
  - Else (unmigrated route):
    1. Preserve legacy behavior and inject `GLOBAL_LAYOUT_FIX` if not present.

## Verification & Acceptance Criteria
1. Run `node test_all_apis.js` -> Must pass 69/69 tests green (100% contract parity).
2. Start server (`node server.js`) and test unmigrated page `http://localhost:3000/home/index` -> Verify `id="layout-fix"` is still injected.
3. Add `'/test-migration'` to `MIGRATED_PAGES_ALLOWLIST` and test -> Verify `id="layout-fix"` is completely absent and legacy CSS is stripped.
```

---

## 3. Phase 1 Prompt: Foundations, Design Tokens & Standalone Login Migration

```markdown
# TASK: Phase 1 — Design Tokens, Fonts, Tabler Sprite & Standalone Login Migration

## Role & Context
You are implementing the core visual foundations for the Pulse Dental PMS UI upgrade.
Your goal is to package the `--ui-*` tokens, embed self-hosted Atkinson Hyperlegible Next and Noto Sans Tamil fonts, generate the Tabler SVG sprite, create the `bootstrap-compat.js` shim, and execute a complete migration of the standalone login page (`cleaned-pages/account_login.html`).

## Critical Invariants & Rules
1. Zero Tailwind / Sass: All stylesheets must be vanilla CSS using custom properties prefixed with `--ui-`.
2. Self-Hosted Assets: Zero CDN links or external webfont calls.
3. Exact Brand Color: Primary Brand Teal `#0B6466` (Contrast: 6.93:1 on white).

## Implementation Tasks

### 1. Author Modern Design Tokens (`captured-public-assets/Content/ui/tokens.css`)
- Implement the complete CSS custom properties catalog from `docs/ui-upgrade/appendix/Appendix_C_Token_Audit.md`:
  - 10-shade Brand Teal scale (`--ui-color-teal-50` through `--ui-color-teal-950`).
  - Slate neutral scale (`--ui-color-neutral-0` through `--ui-color-neutral-900`).
  - Semantic feedback colors (Success, Warning, Error, Info $\ge 4.5:1$ contrast).
  - Specialized dental charting tokens (enamel, caries, rct, crown, extraction, implant).
  - Modular spacing grid (`--ui-space-0` through `--ui-space-12`), 6-tier shadows, and 10-tier z-index hierarchy.

### 2. Package Self-Hosted Typography (`captured-public-assets/Content/fonts/`)
- Place Atkinson Hyperlegible Next (`Regular.woff2`, `Medium.woff2`, `Bold.woff2`) and Noto Sans Tamil (`Regular.woff2`, `Bold.woff2`) in `/Content/fonts/`.
- Declare `@font-face` rules in `/Content/ui/tokens.css` with `font-display: swap;`.

### 3. Compile Tabler SVG Sprite (`captured-public-assets/Content/icons/tabler-sprite.svg`)
- Create an optimized SVG sprite symbol catalog containing the 25 core icons specified in `Appendix_B_Component_Inventory.md:2.5-2.6`.

### 4. Deploy Bootstrap JS Compatibility Shim (`captured-public-assets/Content/js/bootstrap-compat.js`)
- Implement the `<8KB` shim from `findings_components.md:6.2` providing jQuery stubs for:
  - `$.fn.modal()` mapping to native HTML5 `<dialog>`.
  - `$.fn.tab()`, `$.fn.dropdown()`, `$.fn.collapse()`.
  - Stubs for `$.fn.tooltip()` and `$.fn.popover()`.

### 5. Migrate Standalone Login Page (`cleaned-pages/account_login.html`)
- Remove legacy `<style>` tags (lines 131–519) and dead `html5shim` Google Code link.
- Re-architect `#loginModal` using modern `--ui-card` flex container centered on viewport.
- Convert terms (`#myModal`) and privacy (`#privacyModal`) to native `<dialog class="ui-dialog">`.
- Add `aria-describedby` linking error spans to `#UserName` and `#Password`.
- Register `/account/login` in `MIGRATED_PAGES_ALLOWLIST` in `server.js`.

## Verification & Acceptance Criteria
1. Test `/account/login` in browser -> Verify clean clinical card styling with Teal `#0B6466` button.
2. Submit empty credentials -> Verify validation error message appears with proper ARIA binding.
3. Inspect Network tab -> Confirm zero CDN requests, zero FA webfont downloads, and zero `GLOBAL_LAYOUT_FIX`.
```

---

## 4. Phase 2 Prompt: Modern Accessible App Shell & Navigation

```markdown
# TASK: Phase 2 — Modern Accessible App Shell, Header & Collapsible Sidebar

## Role & Context
You are modernizing the core application shell (`ui-shell.css`) for the Pulse Dental PMS.
Your goal is to build an accessible, responsive header and sidebar layout that permanently eliminates content occlusion and the need for `GLOBAL_LAYOUT_FIX`.

## Critical Invariants & Rules
1. Eliminate `GLOBAL_LAYOUT_FIX` (`padding-top: 75px !important;`) on all app shell views.
2. Ensure full accessibility: Skip-to-content bypass link, semantic `<header role="banner">`, `<nav role="navigation">`, `<main id="main-content" role="main">`.
3. Unhide all primary navigation items: Remove hardcoded `display:none` and `d-none` on `#menuAppointmentList`, `#menuSearch`, `#bulkMessage`.

## Implementation Tasks

### 1. Build Semantic App Shell Grid (`captured-public-assets/Content/ui/layout.css`)
- Define modern CSS Grid container:
  ```css
  .ui-app-shell {
    display: grid;
    grid-template-rows: var(--ui-header-height, 4rem) 1fr;
    grid-template-columns: var(--ui-sidebar-width, 15rem) 1fr;
    min-height: 100vh;
  }
  .ui-app-shell.sidebar-collapsed {
    grid-template-columns: var(--ui-sidebar-collapsed, 4.5rem) 1fr;
  }
  @media (max-width: 768px) {
    .ui-app-shell { grid-template-columns: 1fr; }
  }
  ```

### 2. Implement Accessible Fixed Header
- Background: Brand Teal `--ui-color-teal-600` (`#0B6466`), height: `4rem`.
- Add skip link: `<a href="#main-content" class="ui-skip-link">Skip to main content</a>`.
- Add desktop logo with descriptive `alt="Pulse Dental PMS - Dashboard Home"`.
- Replace header search input with accessible combobox (`aria-label="Search patients"`).
- Replace Font Awesome icons with Tabler SVG icons (`#icon-calendar-event`, `#icon-bell`, `#icon-user`).

### 3. Implement Collapsible Sidebar Navigation
- Replace empty `<a href="#" id="dekstopMenuIcon">` with `<button type="button" class="ui-sidebar-toggle" aria-expanded="true" aria-controls="clinicSidebar">`.
- Remove inline `style="display:none"` from `#menuAppointmentList` and `#menuSearch`; remove `class="d-none"` from `#bulkMessage`.
- Add high-contrast focus rings (`*:focus-visible`) to all navigation links.

## Verification & Acceptance Criteria
1. Test App Shell across 390px, 768px, and 1440px viewports -> Verify zero header overlap and clean collapsing.
2. Navigate exclusively via keyboard (Tab / Shift-Tab) -> Confirm skip link activates, focus ring is clearly visible, and menu items can be triggered via Enter/Space.
```

---

## 5. Phase 3 Prompt: Core Clinical Screens Migration

```markdown
# TASK: Phase 3 — Core Clinical Screens Migration (Dashboard, Calendar, Odontogram, EMR, Appointments)

## Role & Context
You are migrating the 5 high-traffic, high-clinical-risk screens that form the core of the dental practice.
Your goal is to apply modern design tokens, replace ZingChart with Chart.js, restyle FullCalendar 2, modernize the 32-tooth odontogram, and migrate EMR accordions without altering backend APIs.

## Target Screens
1. Clinic Dashboard (`cleaned-pages/home_index.html` + partials)
2. Interactive Calendar (`cleaned-pages/calendar.html` + `appointment_timings.html`)
3. Appointment List (`cleaned-pages/appointment_list.html`)
4. Dental Consultation & Odontogram (`cleaned-pages/dental_consultation.html` + `dc_section1.html`, `dc_section6.html`)
5. Comprehensive Patient EMR (`cleaned-pages/patient_detail.html` + 5 EMR partials)

## Implementation Tasks

### 1. Dashboard Migration
- Replace ZingChart in `#chartDiv3` with lightweight Chart.js v4 adapter mapping `/report/homeweekly2` data.
- Modernize 7-day carousel (`home_dayscroll.html`) into accessible flex container.
- Convert today's appointments table and waiting room queue into responsive `--ui-table` styling.

### 2. Calendar Migration
- Retain FullCalendar v2.3.2 JS engine intact.
- Replace `fullcalendar.css` with scoped `fullcalendar-theme.css` matching `--ui-*` tokens.
- Migrate appointment booking dialog `#dialogAppointmentLayout` to native `<dialog>`.

### 3. Appointment List Migration
- Remove duplicate master layout `<style>` block (lines 132–460).
- Migrate `#paymentFormLayout` and `.bs-example-modal-sm` to native `<dialog>`.
- Restyle appointment register table with status pills and collapsible row drawer.

### 4. Dental Consultation & Odontogram Migration
- Convert 52 tooth spans in `dc_section1.html` into accessible `<button type="button" class="ui-tooth-button">` elements.
- Apply high-contrast condition overlay tokens (`--ui-color-dental-*`).
- Replace tab switching hack (`server.js:1416`) with accessible ARIA tablist (`ui-tabs.js`).

### 5. Patient EMR Migration
- Replace X-Editable spans (`pd_personalDetail.html`, `pd_contactDetail.html`) with accessible edit controls.
- Restyle longitudinal timeline (`pd_divid.html`) and financial ledger (`pd_billingDetail.html`).
- Register all 5 routes in `MIGRATED_PAGES_ALLOWLIST`.

## Verification & Acceptance Criteria
1. Execute `node test_all_apis.js` -> 69/69 PASS.
2. Run Playwright interactive click audit -> 102/102 clicks pass green.
3. Test tooth selection on `/dental/consultation` -> Verify condition updates reflect on tooth vector.
```

---

## 6. Phase 4 Prompt: Secondary Screens, Settings & Partials Migration

```markdown
# TASK: Phase 4 — Secondary Screens, Settings Hub & Modular Partials Migration

## Role & Context
You are migrating the remaining clinical and administrative modules of Pulse Dental PMS.

## Target Screens
- Dental Laboratory (`cleaned-pages/lab.html` + `lab_divlab.html`, `lab_divlaborder.html`)
- Patient Connect (`cleaned-pages/patientconnect.html`)
- Reports Suite (`cleaned-pages/reports.html` + `report_patient.html`)
- Practice Configuration Master (`cleaned-pages/settings.html` + 12 submodules)
- Global Search (`cleaned-pages/search.html`)
- Patient Videos Library (`cleaned-pages/videos.html` + `videos_list.html`)
- Profile View (`cleaned-pages/profileview.html`)
- Support Portal (`cleaned-pages/support.html`)
- Knowledge Base FAQ (`cleaned-pages/faq.html`)
- Social Media Hub (`cleaned-pages/social.html`)

## Implementation Tasks
1. **Lab Tracking**: Restyle active orders table; migrate `#popuporderedit` to native `<dialog>`.
2. **Patient Connect**: Modernize campaign composer; ensure recipient counter updates via AJAX.
3. **Reports Suite**: Restyle DataTables with `--ui-table` tokens; retain server-side pagination.
4. **Settings Hub**: Implement clean card grid navigating to all 12 submodules with breadcrumbs.
5. **Videos Library**: Convert 810 action buttons to use Tabler icons; migrate `#popupvideo` to responsive dialog.
6. **Social Hub**: Fix broken `#` selector syntax; convert masonry layout to CSS Grid.
7. Register all remaining routes in `MIGRATED_PAGES_ALLOWLIST`.

## Verification & Acceptance Criteria
1. Test all 16 routes in live browser -> Confirm all pages render under modern app shell.
2. Confirm zero legacy CSS stylesheets loaded across any route.
```

---

## 7. Phase 5 Prompt: Release Verification, Quality Audit & Final Sign-Off

```markdown
# TASK: Phase 5 — Quality Assurance, Playwright Protocol & Release Verification

## Role & Context
You are conducting the final quality audit and release verification for the modernized Pulse Dental PMS.

## Verification Protocol
1. **API Regression Verification**: Execute `node test_all_apis.js` -> Confirm 69/69 endpoints PASS.
2. **Interactive Click Audit**: Execute `node interactive_click_audit.js` -> Confirm 102/102 button clicks PASS.
3. **Responsive Collision Audit**: Execute `node scan_all_collisions.js` across 390px, 768px, 1440px -> Confirm 48/48 combinations PASS with zero text collisions.
4. **Vercel Lambda Package Verification**:
   - Run `npm run build` or inspect packaged zip -> Confirm total uncompressed size <15 MB.
5. **Accessibility Audit**:
   - Verify 100% of pages contain `<main>` landmark, skip link, and `<h1>`.
   - Verify color contrast $\ge 4.5:1$ across all text elements.
   - Verify keyboard navigability and focus visibility across all modals and inputs.
6. **Retire Legacy Assets**:
   - Remove legacy `GLOBAL_LAYOUT_FIX` from `server.js`.
   - Delete obsolete legacy stylesheets (`bootstrap-material-design.css`, `Site_min.css`, `AdminLTE.css`).
```
