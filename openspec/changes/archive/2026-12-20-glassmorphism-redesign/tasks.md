# Tasks

## 1. Glass tokens and background

- [x] 1.1 Add glass tokens to `ui/tokens.css` (`--ui-glass-bg-1/2/3`, `--ui-glass-border`, `--ui-glass-highlight`, `--ui-glass-blur-1/2`, `--ui-glass-shadow-1/2`, `--ui-bg-gradient`, orb colors, `--ui-hold-ms: 1200ms`, `--ui-spring`); verify `npm run build:assets` succeeds and the tokens appear in `public/ui/tokens.css`
- [x] 1.2 Add the fixed gradient + orb layer (`body::before` / `body::after`) with slow drift and a reduced-motion override in `ui/ui.css`; verify at 1440x900 that orbs show behind content and stay still with emulated `prefers-reduced-motion: reduce`

## 2. Glass surface tiers

- [x] 2.1 Map tier 1 (header, sidebar/drawer, `.card`, dashboard panels) onto glass inside `@supports (backdrop-filter)` with `-webkit-` prefix; verify cards look translucent and the existing card radius/spacing is unchanged
- [x] 2.2 Map tier 2 (`.ui-confirm-dialog`, modals, popovers, dropdowns, toasts, modal backdrop blur) and tier 3 dense surfaces (tables, form groups, odontogram, invoices); verify a modal over the Dashboard is more opaque than the cards and table rows sit on a near-opaque surface
- [x] 2.3 Add fallbacks: opaque surfaces without `backdrop-filter` support, `prefers-reduced-transparency: reduce` reverting to opaque, and `max-width: 768px` removing card blur and lowering header/drawer blur; verify with Playwright media emulation and by disabling `backdrop-filter` via an injected style
- [x] 2.4 Add a Playwright QA script `qa/glass-redesign.js` that screenshots Login and Dashboard at 1440x900 and 390x844 and runs a computed-contrast check (>= 4.5:1 body text) on visible text nodes; verify it passes and saves screenshots under `qa/`

## 3. Login page glass

- [x] 3.1 Restyle `cleaned-pages/account_login.html` card, body background, inputs, and Sign In button with glass tokens, keeping every field, link, id, and validation behavior; verify desktop/mobile screenshots from 2.4 show the glass card and no horizontal scroll at 390x844

## 4. Dashboard glass

- [x] 4.1 Polish `cleaned-pages/home_index.html` header bar and panel headings/spacing for glass (Appointment Slots, Clinic Schedule, Recently Added Patients, 15-Day Clinic Activity) without changing layout order or controls; verify the existing dashboard QA/verify checks still pass (`npm run verify`) and 2.4 screenshots show all panels as glass

## 5. Motion module foundation

- [x] 5.1 Create `ui/ui-motion.js` (IIFE, no deps) with reduced-motion and fine-pointer detection (live on change), an rAF-throttled MutationObserver + `htmx:afterSwap` rescan, and `window.uiMotion`; add it after `ui-a11y.js` in the `lib/shell.js` asset list; verify it loads on Login and Dashboard with no console errors
- [x] 5.2 Add shared motion CSS to `ui/ui.css` (spring easing, `.ui-enter`, shake keyframes) with a global `prefers-reduced-motion` block that zeroes transitions/animations for all `ui-motion` classes; verify with emulated reduced motion that state changes are instant

## 6. Micro-interactions

- [x] 6.1 Toggle slash: replace the Login Show/Hide text with an eye SVG + animated slash line on `#togglePasswordBtn` (`data-ui-slash-toggle`), keeping `aria-pressed` and "Show password"/"Hide password" labels; verify in QA script that toggling switches input type, label, and slash state
- [x] 6.2 Hold to confirm: in the shared confirm dialog (`ui/ui-flows.js`, `cfg.danger`), make the destructive button hold-to-confirm (1.2 s fill, pointer and Space/Enter, early release resets, `aria-describedby` "Press and hold to confirm", no long-press context menu); verify in QA that a short press does not delete and a full hold triggers the original confirm callback, and Cancel/Escape still close
- [x] 6.3 Magnetic button: add `data-ui-magnetic` to Login Sign In, Dashboard Book Next Slot, and header/dashboard New Patient buttons; translate toward pointer (max 6px), spring back on leave, fine pointer only; verify via QA pointer move that transform is <= 6px and resets, and is absent under touch emulation
- [x] 6.4 Tab pill glide: inject one `.ui-tab-pill` per `[role="tablist"]` sized/positioned to the active tab with `ResizeObserver`; verify on the Dashboard that switching to Check Ins moves the pill to that tab's rect and that arrow-key tab navigation still works
- [x] 6.5 Skeleton handoff: implement `uiMotion.handoff()` and htmx swap hooks so `.ui-loading-skeleton` containers cross-fade into new content; use it for dashboard tab panes and modal bodies that load in place; verify by throttled-network QA that the skeleton fades and content enters with `.ui-enter`
- [x] 6.6 Button to process: implement `uiMotion.process(btn, promise)` (`data-ui-process`) with processing/success/error states, `aria-busy`, disabled while pending, and live-region announcement; wire to Login Sign In, Add Patient save, and Book Appointment save; verify a double click sends one request and error shows the shake plus existing message
- [x] 6.7 Origin-aware window: in `openModal`/`closeModal` (`ui/ui-a11y.js`) set transform-origin from the opener's rect (center fallback), scale/fade in and shrink back on close with `transitionend` + timeout fallback; verify Add Patient opens from "+ New Patient", closes toward it, and focus returns to the opener
- [x] 6.8 Search expand: make the desktop header search a compact glass pill that expands on focus / Ctrl+K and collapses on empty blur; verify on >= 992px that width grows on focus, results still appear, and it collapses when empty
- [x] 6.9 Velocity tile: add delegated pointer-velocity tilt (cap 6deg, spring decay) to `.DayScrollItem` and slot tiles in `#AppointmentTimingsdiv`, fine pointer only; verify a fast QA pointer sweep produces a non-zero rotate that returns to 0, and tile clicks still open booking
- [x] 6.10 Liquid heart: add a heart toggle button per row in `buildRecentActivityHtml()` (`lib/views.js`) with liquid-fill SVG, `aria-pressed`, and `localStorage['pulse.pins.<doctorId>']` (cap 50); reorder pinned rows first after render; verify pin survives reload and a different doctor ID does not see it

## 7. Release and integration checks

- [x] 7.1 Bump `UI_ASSET_VER` to `37` in `lib/shell.js` and run `npm run build:assets`; verify pages reference `?v=37` and `public/ui/ui-motion.js` exists
- [x] 7.2 Run `npm run verify`, `npm run test:security`, and `qa/glass-redesign.js` against `npm run dev`; verify all pass with no console errors on Login, Dashboard, Calendar, Patient Detail, and Lab *(note: `npm run verify` 37/37 PASS, `qa/glass-redesign.js` 39/39 PASS, live `/account/login` 13/13 PASS; `test_multi_tenant_security.js` Suites 1–6c + full Playwright Suite 7 PASS — Suite 7b R2 binary upload returns 503 only because `r2_buckets` `CLINIC_FILES` is commented out in `wrangler.jsonc`)*
- [x] 7.3 Spot-check inherited pages (Calendar, Patient Detail, Consultation, Lab, Reports, Settings) at 1440x900 and 390x844 for contrast and overflow regressions; verify no horizontal overflow and tables remain readable

## Workflow follow-up

- Deploy with `npm run deploy` after review and re-run the QA script against the live URL.
- Archive the change after the project's review requirements are satisfied.
