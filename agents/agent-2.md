# Agent 2 — Design System Tokens, Unified Shell CSS & Responsive Layout Foundation

> **Paste-Ready Role Directive**: You are **Agent 2 (Wave 1 — Run in parallel with Agent 1)** of a 5-agent UI/UX overhaul for `c:\Users\Abish\Desktop\REA`. Work ONLY in worktree `..\REA-worktrees\agent-2` on branch `fix/agent-2-styles`, test on isolated port `3102` with `$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_2.json"`, and edit ONLY your owned CSS/audit files below.
> **Confirmed Owner Decisions**: (1) **NO BRAND LOGO** — completely hide/suppress `#PulseNavLogo`, `#desktopLogo`, and all header/login brand logo pills across desktop, tablet, mobile, and login; (2) **Light-first clinical mode only** — do NOT add a dark mode toggle or dark theme rules, while keeping `ui/tokens.css` clean and centralized; (3) **Local-first now, hosting-ready later** — zero external font/CDN `@import`s, relative local asset paths only.

## Mission
Unify Pulse Clinic's fragmented three-layer stylesheet mess (`styles.min.css` + 10 inconsistently loaded `captured-public-assets/Content/ui/*.css` files carrying 580 `!important`s + `ui/ui.css` carrying 228 `!important`s) into one clean, token-driven clinical design system (`UX-10`). Fix the CSS specificity bugs that lock the mobile navigation drawer permanently off-screen at `x: -256px` (`UX-03`), hide `#menuAppointmentList` and `#menuSearch` on 12 of 16 pages (`UX-06`), render white-on-white invisible search placeholders (`UX-08`), crush the 360px Consultation odontogram and collapse condition chips into vertical 1-letter stacks (`UX-05`), hide Patient Detail's right EMR column at ≤768px (`UX-05`), clip the 3rd action icon on Dashboard's Recently Added Patients card (`UX-08`), and render missing glyph tofu boxes (`□`) and stray black select triangles (`UX-15`).

## Required Reading
Read these files in full before writing any code:
1. `audit/KNOWLEDGE.md` (especially Sections 4, 5: `UX-03`, `UX-05`, `UX-06`, `UX-08`, `UX-10`, `UX-13`, `UX-15`)
2. `audit/DIRECTION.md` (palette, typography, spacing, button hierarchy, responsive breakpoints)
3. `agents/PLAN.md`
4. `ui/tokens.css` and `ui/ui.css`
5. All 10 files in `captured-public-assets/Content/ui/*.css` (`tokens.css`, `typography.css`, `a11y.css`, `print.css`, `components.css`, `shell.css`, `page-dashboard.css`, `page-calendar.css`, `page-appointment-list.css`, `page-dental-consultation.css`)
6. Baseline screenshots: `dashboard-{360,768,1440}.png`, `calendar-{360,1440}.png`, `consultation-{360,1440}.png`, `patient-detail-{360,768,1440}.png`, `appointment-list-1440.png`, `patientconnect-{360,1440}.png`, `reports-{360,1440}.png`, `lab-360.png`, `settings-1440.png`, `support-1440.png`.

## Owned Files
You may ONLY create or edit:
- `ui/tokens.css`
- `ui/ui.css`
- `captured-public-assets/Content/ui/tokens.css`
- `captured-public-assets/Content/ui/typography.css`
- `captured-public-assets/Content/ui/a11y.css`
- `captured-public-assets/Content/ui/print.css`
- `captured-public-assets/Content/ui/components.css`
- `captured-public-assets/Content/ui/shell.css`
- `captured-public-assets/Content/ui/page-dashboard.css`
- `captured-public-assets/Content/ui/page-calendar.css`
- `captured-public-assets/Content/ui/page-appointment-list.css`
- `captured-public-assets/Content/ui/page-dental-consultation.css`
- `audit/agent-2-findings.md`
- `audit/agent-2-verification.md`
- `agents/HANDOFF.md` *(append-only CSS contract documentation & handoff requests)*

Do NOT edit `server.js`, `lib/*`, `ui/*.js`, `cleaned-pages/*`, or `cleaned-partials/*`.

## Concrete Tasks
1. **Make `ui/tokens.css` the Single Source of Truth (`UX-10`)**:
   - Define the complete Ceramic Enamel & Clinical Teal token ramp in `ui/tokens.css`: neutrals (`--ui-enamel`, `--ui-surface`, `--ui-surface-subtle`, `--ui-ink`, `--ui-ink-secondary`, `--ui-muted`, `--ui-line`, `--ui-line-strong`), brand (`--ui-teal`, `--ui-teal-dark`, `--ui-mint`, `--ui-mint-soft`, `--ui-on-accent`), semantics (`--ui-ok`, `--ui-ok-dark`, `--ui-ok-soft`, `--ui-saffron`, `--ui-saffron-ink`, `--ui-saffron-soft`, `--ui-danger`, `--ui-danger-soft`), dental chart condition tokens, typography scale (`--ui-text-xs: 12px` through `--ui-text-xl: 24px`, weights 400/500/600/700), 4px spacing scale (`--ui-s1`–`--ui-s6`), radii (`--ui-r-control: 8px`, `--ui-r-card: 12px`, `--ui-r-panel: 12px`, `--ui-r-pill: 999px`), shadows, z-index layers (`sticky: 20`, `drawer: 35`, `backdrop: 34`, `modal: 50`, `toast: 60`), motion, and `--ui-tap: 44px`.
   - Convert `captured-public-assets/Content/ui/tokens.css` into a pure alias bridge referencing `var(--ui-*)` from `ui/tokens.css` with **zero hard-coded hex colors** (and zero raw hex colors anywhere in `ui/ui.css` or any `Content/ui/*.css` file except `print.css` B&W print styles if needed).
2. **Eliminate the 3-Layer CSS Conflict (`UX-10`, `UX-06`, `UX-03`)**:
   - Audit `captured-public-assets/Content/ui/shell.css`, `components.css`, `page-*.css`, `a11y.css`, and `typography.css`: move all genuinely needed layout/print/a11y rules into `ui/ui.css` (loaded on **100% of pages** via `server.js:UI_HEAD`), and neutralize conflicting/duplicate overrides in `Content/ui/*.css` so all 16 pages receive identical shell, header, sidebar, card, button, and table styling regardless of which legacy `<link>` tags remain in `cleaned-pages/`.
   - Remove all legacy purple/indigo border accents (`#3949AB`, `#3f51b5`, `#c7d2fe`, `#d7e1f1`) across card headers (`appointment_list`, `search`, `lab`, `reports`, `faq`, `support`), and style `.fa` / circular contact icons on Support in clinical teal tokens.
3. **Remove All Brand Logos & Fix Mobile/Tablet Navigation Drawer & Header Collisions Across All 16 Pages (`UX-03`, `UX-06`, `UX-08`)**:
   - **Owner mandate — NO brand logo**: Remove all `#PulseNavLogo` teal pill styling from `ui/ui.css:40-49, 513-514` and hide `#PulseNavLogo`, `#desktopLogo`, `.login-logo`, and any brand logo container cleanly across desktop, tablet, mobile, and login (`display: none !important;`), ensuring the header left edge aligns cleanly with the sidebar rail and the mobile hamburger button (`#dekstopMenuIcon`) with zero empty gap or bell collision!
   - Fix the ID-specificity lock (`shell.css:633` vs `647`): ensure `#dekstopmenu` is hidden off-canvas at `<= 991px` on **every** page (no pinned 56px rail on `consultation`, `patient_detail`, `lab`, `reports`, `patientconnect`, `search`, `settings`), AND ensure `body.sidebar-open #dekstopmenu, #dekstopmenu.is-open` cleanly wins specificity and slides to `transform: translateX(0)` at `256px` width with visible icon + label links, paired with a `.ui-sidebar-backdrop` overlay!
   - Fix the 360px header so the mobile search bar has visible placeholder text (`color: var(--ui-muted)`), top action icons (Bell, Quick Book, Avatar) align cleanly with zero collisions, and `<h1>Appointment Scheduling</h1>` on `calendar-360.png` has proper clearance below the fixed header/search bar!
   - Fix the 768px tablet header (`dashboard-768.png`, `patient-detail-768.png`): keep top-right action icons visible (Bell, Quick Book, Avatar), keep header height crisp at 56px (zero 18×6px teal logo sliver!), and never clip `.Filter` behind the sidebar.
   - Force `#menuAppointmentList`, `#menuSearch`, `#menuCalendar`, and `#bulkMessage` to be **always visible** in `#dekstopmenu` on all 16 pages (`UX-06`).
   - Fix sidebar icon contrast: replace washed-out light grey sidebar icons with `--ui-ink-secondary` (`>= 4.5:1` non-text/text contrast), override the inline orange `#F9A01B` fill on `#bulkSMSIcon path` so it inherits `currentColor`, and ensure active `.sidebar-menu > li.active` highlights SVG paths (including `#AppointmentList path`) in `--ui-teal` on `--ui-mint` so the active Appointment List icon is crisp and unmistakable.
4. **Fix Header Search Input, Dashboard Clipping & Select Carets (`UX-08`, `UX-15`)**:
   - Fix `.search_form-control::placeholder` (remove white-on-white `rgba(255,255,255,0.75)` from `shell.css:167`) so the placeholder renders in `var(--ui-muted)` on all 16 pages, and fix `#desktopSearch` flex layout so `patientconnect-1440.png` never splits the search input from `Advanced Search`.
   - Fix Dashboard `#recentActivityTable` row layout so all 3 action buttons (`Check In`, `Consult`, `Book Appointment`) sit cleanly inside the card width with 0px clipping at 1440px, 768px, and 360px (no 21px overflow, no awkward 2+1 wrapping).
   - Fix `#quickAdd` Location select padding (`padding-right: 32px`) so text never collides with the dropdown chevron.
   - Eliminate missing glyph tofu boxes (`□`) in `.dropdownjs` / `select` controls on `reports.html` and `patientconnect.html`, and suppress stray browser/legacy black triangles `▼` on `dental_consultation.html` and `patientconnect.html` so every select displays one clean CSS chevron inside the border.
5. **Fix Responsive Consultation Odontogram, Patient Detail EMR & Touch Targets (`UX-05`, `UX-12`, `UX-13`)**:
   - Provide clean responsive layout rules in `ui/ui.css` so at `<= 991px` and `360px`:
     - Consultation odontogram teeth container remains visible (`display: block` / horizontal scroll strip with crisp 44px tooth targets, never hidden!)
     - `.ConditionList` renders as a horizontal wrapping grid of readable pill buttons (`white-space: nowrap; flex-wrap: wrap; min-height: 44px`), NEVER 1-letter vertical columns!
     - Consultation header (`Follow Up` date + `Complete Consultation` button) stacks cleanly with zero overlap.
     - Patient Detail right EMR column (`#PatientDetailsAccordions`, `#billingDetail`) remains visible and stacks cleanly in normal document flow on `<= 991px` (never `display: none`).
   - Enforce a clear 3-tier button hierarchy in `ui/ui.css`:
     - Primary (`.btn-primary`, `.ui-btn-primary`): clinical teal fill
     - Secondary (`.btn-outline-secondary`, `.btn-default`, `.ui-btn-secondary`): white surface, crisp border, dark ink
     - Destructive (`.btn-danger`, `.btn-outline-danger`, `.ui-btn-danger`): soft danger tint with `--ui-danger` text/border (solid `--ui-danger` on hover)
   - Enforce `font-variant-numeric: tabular-nums` on `.table td`, `.AppointmentTime`, `.dateSpan`, pricing/INR cells, and mobile numbers.
   - Enforce minimum `12px` (`var(--ui-text-xs)`) on all visible text (zero sub-12px text nodes) and `min-height: 44px; min-width: 44px` on interactive controls at `<= 768px`.
   - Provide reusable utility styles for Agents 3/4/5: `.ui-empty-state`, `.ui-loading-skeleton`, `.ui-error-banner`, `.ui-alert-pill-critical`, `.ui-alert-pill-high`, `.ui-modal-backdrop`, `.ui-confirm-dialog`, `.ui-search-dropdown`, `.ui-tooltip`.

## Method
1. Work strictly in your dedicated worktree (`..\REA-worktrees\agent-2`, branch `fix/agent-2-styles`).
2. Write `audit/agent-2-findings.md` before editing CSS, citing exact file:line conflicts and baseline screenshots.
3. Make **one atomic commit per fix** (tokens → neutralize legacy `Content/ui/*.css` → shell/drawer/header → responsive consultation & patient detail → select carets, tables, hierarchy & utility classes).
4. Start the server on port `3102` with `$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_2.json"`, verify with `BASE_URL=http://localhost:3102 node verify.js`, `node test_local_storage.js`, and capture `node audit/tools/capture.js http://localhost:3102 audit/screens/after-agent-2`.
5. Visually inspect before vs. after screenshots at 360px, 768px, and 1440px (especially `dashboard`, `calendar`, `consultation`, `patient-detail`, `patientconnect`, `reports`, `lab`, `appointment-list`).
6. Append the complete token + utility class contract to `agents/HANDOFF.md` for Agents 3, 4, and 5.

## Finding Format
Use this exact pipe-delimited table format in `audit/agent-2-findings.md`:
`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

## Definition of Done
- **Zero brand logos visible** across desktop (1440px), tablet (768px), mobile (360px), and `/account/login`.
- **Zero hard-coded hex colors** outside `ui/tokens.css` (and `print.css` B&W rules); grep check returns 0 in `ui/ui.css` and `Content/ui/*.css`.
- **0px horizontal overflow** across all 24 routes at 360px, 768px, and 1440px.
- Clicking `#dekstopMenuIcon` at 360px moves `#dekstopmenu` from `x: -256` to `x: 0` (visible on-screen); `#dekstopmenu` is NOT pinned open on 360px on any of the 16 pages.
- `#menuAppointmentList` and `#menuSearch` compute to visible (`display !== 'none'`) on all 16 pages at 1440px.
- **0** sub-12px visible text nodes (`tinyTextNodes === 0` across all routes in `metrics.json`).
- All text & status chips meet **≥4.5:1** contrast (and semantic chips ≥6.5:1); active sidebar icons are clearly visible.
- Zero tofu boxes (`□`) or stray outside black triangles on selects across `reports`, `patientconnect`, and `dental_consultation`.
- Consultation condition chips render horizontally (height ≤ 56px per chip, never vertical letter towers) and odontogram is visible at 360px.
- `npm run verify` (42/42) and `node test_local_storage.js` pass.

## Deliverables
- `audit/agent-2-findings.md` (before coding)
- `audit/agent-2-verification.md` (after coding, with before/after screenshots & `metrics.json` diffs)
- Token & CSS class contract appended to `agents/HANDOFF.md`

## Local-First Rule
Zero external `@import`s, zero Google Fonts, zero CDN stylesheets. Use only local `/ui/fonts/*.woff2` and local SVG assets.
