# Design

## Context

Static UI/UX analysis and live Playwright auditing across 20 routes (`1440×900`, `900×800`, `768×1024`, `390×844`) surfaced 8 distinct defects spanning CSS layout/stacking, keyboard accessibility, mobile/tablet touch targets, spec-copy drift, and QA CSRF headers. See `proposal.md` for motivation and scope.

All CSS changes must preserve strict CSP compliance (no inline `style=`, no `<style>`, no `.cssText`, no `on*=`), Font Awesome 5.0.10 icon compatibility, and the existing multi-file CSS bundle (`ui/css/*.css` built via `npm run build:ui`).

## Goals / Non-Goals

**Goals:**
- Make closed off-canvas drawers completely unreachable by keyboard and pointer on `<=991px`.
- Guarantee `>=44×44px` touch targets across all `<=768px` viewports (closing the `767.98px` vs `768px` hole) without inflating raw checkbox/radio controls to `44px` squares.
- Make `Ctrl+K` / `Cmd+K` reliably open and focus search on all viewports (`<=991px` and `>=992px`).
- Establish a single monotonic z-index scale in `ui/tokens.css` so toasts/tooltips always render above modals, drawers, and popovers.
- Eliminate tablet/mobile layout overlaps on Consultation (Visit Cart FAB & Follow-Up date picker) and Mobile Login footer.
- Clear remaining spec-vs-code drift (`"R2"` copy, hardcoded `fa-rupee-sign`) and unblock `qa/glass-redesign.js` CSRF seeding.

**Non-Goals:**
- Redesigning desktop layouts or introducing new UI components/routes.
- Modifying D1 schemas, backend API contracts, or `src/security.js` CSRF rules.

## Decisions

### 1. Offscreen Sidebar Drawer Focus Exclusion (`<=991px`)
- **Decision:** Add `visibility: hidden; pointer-events: none;` to the closed `#dekstopmenu, aside.main-sidebar, .ui-sidebar` rule in `ui/css/10-layout.css` (`@media (max-width: 991px)`), and restore `visibility: visible; pointer-events: auto;` on `.is-open` / `body.sidebar-open` / `body.ui-drawer-open`. In `ui/flows/80-shell.js`, add a `syncDrawerInert()` helper called on init, resize, `openDrawer()`, and `closeDrawer()` that sets `drawer.inert = !open` and `drawer.setAttribute('aria-hidden', open ? 'false' : 'true')` when `window.innerWidth <= 991` (and clears both when `> 991`).
- **Rationale:** Matches the existing pattern used by `.ui-drawer` (`ui/css/20-components.css:2435`) and `#dcVisitRail` (`ui/css/30-consultation.css:629`), while JS `inert`/`aria-hidden` guarantees assistive technologies and browsers without transition-end timing quirks never focus offscreen controls.
- **Alternative considered:** CSS `visibility: hidden` alone — rejected because screen-reader virtual cursors and resize transitions can briefly expose stale ARIA trees without `inert`/`aria-hidden`.

### 2. Closing the `768px` Touch-Target Gap & Compact Checkboxes
- **Decision:** Change `@media (pointer: coarse), (max-width: 767.98px)` to `@media (pointer: coarse), (max-width: 768px)` in `ui/css/80-mobile.css:566` and `ui/css/90-pages-inline.css:1127`. Remove the conflicting `min-height: var(--ui-ctrl-sm)` (`36px`) rule for `.btn-sm`/`.form-control-sm` inside `@media (max-width: 768px)` (`80-mobile.css:295-302`). Replace the `44×44px` raw `input[type="checkbox"]`/`input[type="radio"]` rule (`90-pages-inline.css:1150-1156`) with `24×24px` visual sizing while ensuring enclosing `<label>` / `.form-check-label` wrappers (including Patient Connect recall pickers and Profile View checkboxes) carry `min-height: var(--ui-tap); min-width: var(--ui-tap);`. Explicitly bring remaining `<44×44px` mobile controls (`#togglePasswordBtn`, `.social-pill`, `.vid-pill`, `a.page-link`, `a.ui-srch-name-link`, `a.ui-recent-avatar`, `#LnameC`, `#tab3`, Lab patient links) to `>=44px` on `<=768px`.
- **Rationale:** Matches `design-system-and-buttons` (`<=768px`) and prevents distorted giant 44px checkboxes.

### 3. Universal `Ctrl+K` Fallback on `<=991px`
- **Decision:** In `ui/flows/20-cmd-palette.js:889`, when `(e.ctrlKey || e.metaKey) && key === 'k'` fires and `findVisibleSearchInput()` returns `null`, locate `#uiMobileSearchToggle` (or `#mobSearch`), open `#mobSearch` (reusing the toggle click / `.is-open` state in `80-shell.js`), prevent default browser behavior, and focus the `#mobSearch` input.
- **Rationale:** Zero new UI chrome; reuses the existing mobile search bar and live results dropdown already wired in `80-shell.js`.

### 4. Monotonic Z-Index Scale
- **Decision:** Normalize `ui/tokens.css:213-218` and remove ad-hoc `1030–1060` overrides so every layer uses token-derived values:
  - `--ui-z-sticky: 20` (headers, sticky subheaders)
  - `--ui-z-fab: 30` (page floating triggers like `#dcRailToggleBtn`, `.ui-scroll-top`, `.ui-mobile-bottom-nav`)
  - `--ui-z-backdrop: 1040` / `--ui-z-drawer: 1045` (`.ui-sidebar`, `.ui-drawer`, `#dcVisitRail`, `.ui-fab-sheet`)
  - `--ui-z-popover: 1055` (`.ui-cal-quick-popover`, `.ui-slot-popover`, `.ui-qb-popover`, `.ui-alerts-menu`, `.ui-currency-popover`, `.ui-search-dropdown`)
  - `--ui-z-modal: 1060` (`.ui-modal-backdrop`, `.loadingImage`)
  - `--ui-z-toast: 1080` (`.ui-flow-toast`, `.ui-tooltip`, `.skip-link`)
- **Rationale:** Guarantees toasts/tooltips (`1080`) always outrank modals (`1060`), modals always outrank Calendar quick popovers (`1055`), and navigation drawers (`1045`) always outrank page FABs (`30`).

### 5. Consultation Visit Cart FAB Clearance & Follow-Up Date Alignment
- **Decision:** On `<=1199px` (`ui/css/30-consultation.css`), add bottom clearance (`padding-bottom: 84px`) to the Consultation workspace / odontogram scroll area (and/or position `#dcRailToggleBtn` cleanly below/clear of the arch viewport) so `#28`, `#44`, `#45` can always be scrolled completely clear of the FAB and are unobstructed at default viewport scroll. For the Follow-Up date group (`#DesktopCompleteConsultationDiv > .ui-dc-follow-group`), ensure the adjacent calendar button (`#dcFollowPickBtn` / `.input-group-append .btn`) uses `align-self: stretch` and matching `min-height` with `#followDate` so borders align flush on `900×800`.
- **Rationale:** Preserves single-tap Visit Cart access without hiding teeth or requiring a full header redesign.

### 6. Mobile Login Footer Wrapping
- **Decision:** Style `.login-legal` in `ui/css/90-pages-inline.css` on `<=480px` using `display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 14px;` and hide `.login-legal > span[aria-hidden="true"]` on `<=480px` (where wrapping occurs) so links wrap cleanly into balanced rows with zero orphaned trailing `·` separators.
- **Rationale:** Pure CSS fix, zero HTML churn, preserves desktop `·` separators.

### 7. Spec-Drift & QA CSRF Hygiene
- **Decision:**
  - Replace `"Encrypted Cloudflare R2 storage"` (`lib/views/dental.js:603`), `"Binary upload disabled (R2 not configured)"` (`lib/views/dental.js:629`), and `"Cloud file storage (R2) is temporarily unavailable..."` (`ui/flows/70-darkroom.js:272`) with plain clinical wording (`"Encrypted clinic file storage"`, `"File upload is not enabled for this clinic"`, `"Clinic file storage is temporarily unavailable. Please try again shortly."`).
  - Replace `icon: 'fas fa-rupee-sign'` in `lib/views/settings.js:6` with currency-neutral FA 5.0.10 `icon: 'fas fa-money-bill-alt'`.
  - Add `headers.set('Origin', this.baseUrl)` in `qa/glass-redesign.js` `CookieClient.postJson()` and `CookieClient.postForm()` (or `req()` when method is non-GET).

## Risks / Trade-offs

- **[Risk] Changing `--ui-z-drawer`/`--ui-z-modal`/`--ui-z-toast` values could expose an unexpected stacking context** → Mitigation: Audit all `z-index` declarations across `ui/css/*.css` during Track A and verify modal, popover, toast, and drawer layering live in Playwright across Desktop/Tablet/Mobile.
- **[Risk] Raising `.btn-sm`/`.form-control-sm` to `44px` on `768×1024` could cause horizontal wrapping in tight toolbars** → Mitigation: Verify zero horizontal overflow (`scrollWidth <= innerWidth`) across all 20 routes at `768×1024` and `390×844` in Playwright.
- **CSS & Tokens (Track A)** and **Client JS, Views & QA (Track B)** changes must run `npm run build:assets` to regenerate bundled CSS/JS/template hashes.
- **Risks:** Forgetting to rebuild bundled UI CSS/JS assets after editing `ui/css/*.css` or `ui/flows/*.js` → Mitigation: Include `npm run build:assets` as an explicit verification step in `tasks.md`.
