# Tasks

## 1. Track A — CSS & Tokens (`ui/tokens.css`, `ui/css/*.css`)

*File ownership: `ui/tokens.css`, `ui/css/10-layout.css`, `ui/css/20-components.css`, `ui/css/30-consultation.css`, `ui/css/40-calendar.css`, `ui/css/60-pages.css`, `ui/css/80-mobile.css`, `ui/css/90-pages-inline.css`.*

- [x] 1.1 Hide closed off-canvas sidebar drawer (`#dekstopmenu`, `aside.main-sidebar`, `.ui-sidebar`) at `@media (max-width: 991px)` in `ui/css/10-layout.css` with `visibility: hidden; pointer-events: none;` and restore `visibility: visible; pointer-events: auto;` on `.is-open` / `body.sidebar-open` / `body.ui-drawer-open`; verify `.ui-drawer-head .ui-modal-close` and sidebar links are non-focusable while closed.
- [x] 1.2 Align z-index tokens in `ui/tokens.css` (`--ui-z-sticky: 20`, `--ui-z-fab: 30`, `--ui-z-backdrop: 1040`, `--ui-z-drawer: 1045`, `--ui-z-popover: 1055`, `--ui-z-modal: 1060`, `--ui-z-toast: 1080`) and update `ui/css/10-layout.css`, `ui/css/20-components.css`, `ui/css/30-consultation.css`, `ui/css/40-calendar.css`, `ui/css/60-pages.css`, and `ui/css/90-pages-inline.css` so toasts/tooltips outrank modals, modals outrank Calendar quick popovers, and drawers outrank page FABs; verify via computed `z-index` checks.
- [x] 1.3 Close the `768px` tablet touch-target breakpoint hole by changing `(max-width: 767.98px)` to `(max-width: 768px)` in `ui/css/80-mobile.css` and `ui/css/90-pages-inline.css`, removing the conflicting `36px` `.btn-sm`/`.form-control-sm` rule at `max-width: 768px` in `ui/css/80-mobile.css`, and replacing the `44×44px` raw checkbox/radio override in `ui/css/90-pages-inline.css` with `24×24px` inputs inside `>=44px` `<label>` hit targets; verify `768×1024` controls on `/home/search`, `/calendar/index`, and `/home/settings` measure `>=44px`.
- [x] 1.4 Raise remaining `<44×44px` mobile controls on `<=768px` in `ui/css/60-pages.css`, `ui/css/80-mobile.css`, and `ui/css/90-pages-inline.css`: Login `#togglePasswordBtn`, Search `All` filter / `#searchPageSize` / `a.page-link` / `a.AlPatientName.ui-srch-name-link`, Social `.social-pill` & Videos `.vid-pill` (with clean horizontal scroll containment), Calendar `select#LnameC`, Consultation `a#tab3` (`Rx`), Dashboard `a.ui-recent-avatar`, Lab patient links, and Patient Connect / Profile View checkbox labels; verify `>=44×44px` (or `>=44px` height) at `390×844` with zero horizontal overflow.
- [x] 1.5 Fix Consultation tablet/mobile layout in `ui/css/30-consultation.css` and `ui/css/90-pages-inline.css`: ensure `#dcRailToggleBtn` (`Visit Cart` FAB) has clean bottom clearance below the odontogram (no overlap over teeth `#28`, `#44`, `#45` at `900×800` and `390×844`) and align the Follow-Up date picker button flush with `#followDate` height/border at `900×800`; verify visually in Playwright screenshots.
- [x] 1.6 Fix Mobile Login footer wrap in `ui/css/90-pages-inline.css` (`@media (max-width: 480px)`) so `.login-legal` wraps cleanly with balanced spacing and hides `.login-legal > span[aria-hidden="true"]` separators when wrapped; verify zero orphaned trailing `·` on `390×844`.

## 2. Track B — Client JS, Views & QA (`ui/flows/*.js`, `lib/views/*.js`, `qa/glass-redesign.js`)

*File ownership: `ui/flows/20-cmd-palette.js`, `ui/flows/70-darkroom.js`, `ui/flows/80-shell.js`, `lib/views/dental.js`, `lib/views/settings.js`, `qa/glass-redesign.js`.*

- [x] 2.1 Add `syncDrawerInert()` in `ui/flows/80-shell.js` to toggle `inert` and `aria-hidden` on `#dekstopmenu` / `aside.main-sidebar` whenever the drawer opens, closes, initializes, or resizes across `991px`; verify `Tab` on `900×800` and `390×844` never lands inside the closed drawer and restores focusability when opened.
- [x] 2.2 Update the `Ctrl+K` / `Cmd+K` handler in `ui/flows/20-cmd-palette.js` so when `findVisibleSearchInput()` returns `null` (tablet/mobile `<=991px`), it opens `#mobSearch` (via `#uiMobileSearchToggle` or `.is-open` + `aria-hidden="false"`), calls `e.preventDefault()`, and focuses the mobile search input; verify `Ctrl+K` focuses `#mobSearch` input and returns live patient results on `900×800` and `390×844`.
- [x] 2.3 Remove internal `"R2"` infrastructure wording from `lib/views/dental.js` (`Encrypted Cloudflare R2 storage`, `Binary upload disabled (R2 not configured)`) and `ui/flows/70-darkroom.js` (`Cloud file storage (R2) is temporarily unavailable...`), replacing with plain clinical wording; verify zero user-visible `"R2"`/`"CLINIC_FILES"` strings remain in rendered UI.
- [x] 2.4 Replace hardcoded `icon: 'fas fa-rupee-sign'` in `lib/views/settings.js` (`fees` module) with currency-neutral FA 5.0.10 `icon: 'fas fa-money-bill-alt'`; verify Fees settings icon renders cleanly under non-INR currencies.
- [x] 2.5 Fix `qa/glass-redesign.js` `CookieClient` (`req` / `postJson` / `postForm`) to send `Origin: this.baseUrl` on `POST` requests so isolated local D1 seeding passes `src/security.js` CSRF checks without HTTP 403; verify `node qa/glass-redesign.js` seeds and executes without CSRF 403.

## 3. Integration Build & Verification

- [x] 3.1 Run `npm run build:assets` to regenerate bundled CSS/JS/template assets and verify zero build errors and clean CSP/FA 5.0.10 compliance.
- [x] 3.2 Run `node qa/glass-redesign.js` and live Playwright verification across Desktop (`1440×900`), Tablet (`900×800`, `768×1024`), and Mobile (`390×844`) confirming 0 offscreen focusable elements, 0 `<44px` touch targets on `<=768px`, working `Ctrl+K` on all viewports, correct z-index stacking, unobstructed Consultation odontogram & Follow-Up alignment, clean Mobile Login footer, and 0 console/CSP/overflow errors.

## Workflow follow-up

- Archive `ui-ux-accessibility-and-layout-fixes` after verification passes and review requirements are satisfied.
