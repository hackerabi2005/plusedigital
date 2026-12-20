# Design

## Context

See proposal.md - Why. Relevant current state:

- **Styling pipeline**: `ui/tokens.css` (Ceramic Enamel / Clinical Teal tokens) and `ui/ui.css` (~6.5k lines) are the sources of truth. `npm run build:assets` copies `ui/` to `public/ui/` and bundles `cleaned-pages/` into `src/generated/templates.js`. `lib/shell.js` injects tokens/ui.css and the UI scripts with `?v=${UI_ASSET_VER}` (currently `36`) into every page, including the Login page.
- **Glass today**: `ui.css` uses `backdrop-filter` once (header) and has one `prefers-reduced-motion` block. Surfaces are opaque white.
- **Login** (`cleaned-pages/account_login.html`) has its own inline `<style>` and an inline Show/Hide password script (`#togglePasswordBtn`, text label).
- **Dashboard** (`cleaned-pages/home_index.html`) uses Bootstrap `.card` panels; the worker replaces skeletons server-side for initial render, so client skeletons appear only on later in-place loads (tab switches, htmx swaps, modal bodies).
- **Modals**: `ui/ui-a11y.js` exposes `window.uiOpenModal(backdrop, prevFocus)` / `uiCloseModal`, focus trap, and `enhanceTablists()` (re-run by a MutationObserver and on `htmx:afterSwap`).
- **Confirmations**: `ui/ui-flows.js` (~L1140-1265) builds one shared confirm dialog from a config with `danger: true|false` and intercepts delete/cancel/void actions.
- **Recently Added Patients**: rendered by `buildRecentActivityHtml()` in `lib/views.js` as table rows.

## Goals / Non-Goals

**Goals:**
- One token-driven glass layer that every page inherits through existing class names, with zero markup changes needed for most pages.
- One small, dependency-free motion module (target < 12 KB unminified) attached by data attributes / existing selectors, safe to load on every page.
- No regression of existing specs (control heights, Cancel/Escape modals, single-viewport dashboard, Ctrl+K).

**Non-Goals:**
- Re-laying out pages other than Login and Dashboard.
- Dark theme, theme switcher, animation libraries (GSAP, Framer Motion), canvas/WebGL effects.
- Server-side persistence for pinned patients.

## Decisions

### D1. Glass as tokens + surface tiers, not per-component styles
Add tokens to `tokens.css`: `--ui-glass-bg-1/2/3` (white at ~0.62 / 0.74 / 0.88 alpha), `--ui-glass-border` (white 0.55), `--ui-glass-highlight` (inset top 1px white 0.7), `--ui-glass-blur-1/2` (14px / 22px), `--ui-glass-shadow-1/2`, `--ui-bg-gradient`, orb colors (teal, mint, soft saffron at low alpha). In `ui.css` define three tiers and map existing selectors onto them:

| Tier | Opacity | Used by |
|------|---------|---------|
| 1 base | ~0.62, blur 14px | header, sidebar, `.card`, dashboard panels |
| 2 overlay | ~0.88, blur 22px | `.ui-confirm-dialog`, modals, popovers, dropdowns, toasts |
| 3 dense | ~0.94, no blur | tables, form groups, odontogram, invoices inside cards |

*Why*: retrofits ~20 pages at once through `.card` / `.ui-confirm-dialog` / `.ui-sidebar` without touching their markup. *Alternative*: new `.glass` utility class added page by page - rejected, too many templates and easy to miss.

### D2. Background via a fixed pseudo-layer
`body::before` holds the gradient, `body::after` holds 2-3 radial-gradient orbs (blurred, `position: fixed; z-index: -1; pointer-events: none`). Orb drift is a 40-60 s `transform` keyframe, disabled under reduced motion. *Why*: no extra DOM, GPU-friendly transforms only. *Alternative*: inline SVG/canvas blobs - more DOM and paint cost.

### D3. Progressive enhancement order
Base CSS = opaque surfaces (current look, slightly refined). Glass applies inside `@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))`, and is reverted under `@media (prefers-reduced-transparency: reduce)`. `@media (max-width: 768px)` drops blur from tier 1 cards and lowers blur on header/drawer. *Why*: safe default if anything fails; matches the fallback requirements.

### D4. Contrast strategy
Keep ink tokens (`--ui-ink` #12211F, `--ui-ink-secondary`, `--ui-muted`) unchanged; minimum glass alpha chosen so muted text over the brightest orb still clears 4.5:1. Dense areas use tier 3. Verified by an automated axe-core / computed-contrast check in the Playwright QA pass rather than by eye.

### D5. One motion module, declarative hooks
New `ui/ui-motion.js` (IIFE, no deps) loaded after `ui-a11y.js` in `shell.js`. It reads `matchMedia('(prefers-reduced-motion: reduce)')` and `(hover: hover) and (pointer: fine)` once (and on change) and wires behaviors by attribute or existing selector, re-scanning on `htmx:afterSwap` and via a single rAF-throttled MutationObserver (same pattern as `ui-a11y.js`). Public surface: `window.uiMotion = { process(btn, promise), handoff(container, html), pinStore }`.

| Interaction | Hook | Technique |
|---|---|---|
| Toggle slash | `[data-ui-slash-toggle]` (login `#togglePasswordBtn`) | Inline SVG eye + `<line>` animated with `stroke-dashoffset`; JS keeps existing `aria-pressed`/label logic |
| Hold to confirm | confirm dialog button when `cfg.danger` | `pointerdown`/`keydown` start a CSS `--hold` fill (`clip-path` / `scaleX`) over 1.2 s via `transition`; `animationend`-style timer fires the existing confirm callback; `pointerup`/`pointerleave`/`keyup`/`blur` cancel with 180 ms ease-out reset; `aria-describedby` hint |
| Magnetic | `[data-ui-magnetic]` on Sign In, Book Next Slot, New Patient | `pointermove` -> CSS vars `--mx/--my` clamped to 6px, spring-back `cubic-bezier(.34,1.56,.64,1)` |
| Tab pill glide | every `[role="tablist"]` | Insert one `.ui-tab-pill` span; position via `transform: translateX()` + `width` from active tab rect; `ResizeObserver` keeps it aligned; existing `enhanceTablists` untouched |
| Skeleton handoff | containers holding `.ui-loading-skeleton` | `uiMotion.handoff(el, html)` and an `htmx:beforeSwap`/`afterSwap` pair: fade skeleton (150 ms), insert content with `.ui-enter` (opacity/translateY 6px, 220 ms) |
| Button to process | `[data-ui-process]` on Sign In, Add Patient save, Book Appointment save | Lock width -> state classes `is-processing` (circle + spinner) / `is-success` (check) / `is-error` (shake 300 ms) -> idle after 900 ms; sets `aria-busy`, `disabled`; announces via existing polite live region |
| Origin-aware window | inside `openModal`/`closeModal` in `ui-a11y.js` | Use `prevFocus.getBoundingClientRect()` to set `--origin-x/y` as `transform-origin` relative to the dialog; scale .92 -> 1 + opacity; reverse on close, then hide on `transitionend` (with timeout fallback) |
| Search expand | `#dashboardGlobalSearch` wrapper on >= 992px | CSS `:focus-within` drives `width`/`max-width` transition; collapsed state keeps placeholder icon + "Ctrl K" hint; Ctrl+K handler already focuses field |
| Velocity tile | `.DayScrollItem`, slot tiles in `#AppointmentTimingsdiv` (fine pointer only) | Track pointer delta/time per rAF, map velocity to `rotateX/Y` capped 6deg with perspective, decay to 0 with spring; one shared listener on the container (event delegation) |
| Liquid heart | heart button added per row in `buildRecentActivityHtml()` | SVG heart with clipPath containing a wave path; `--fill` animates 0 -> 100% with a wave `translateX` loop for 600 ms; `localStorage['pulse.pins.<doctorId>']` array; JS reorders pinned rows to the top after each render |

*Why declarative hooks*: matches how `ui-flows.js` already decorates server-rendered HTML; keeps server templates nearly unchanged. *Alternative*: rewrite affected widgets as components - out of scope and risky in a 330 KB `ui-flows.js`.

### D6. Hold-to-confirm only replaces the click on destructive confirms
Non-danger confirms keep a normal click. The dialog still has Cancel and Escape (existing modal requirement). Touch: `pointerdown` with `touch-action: none` on the button and `contextmenu` suppressed so long-press does not open the OS menu.

### D7. Pinned-patient scope
Key is per doctor ID taken from the existing shell/session data attribute (doctor ID already rendered into the shell); on logout nothing is cleared (per-doctor keys keep isolation). Pin list is capped at 50 IDs. *Alternative*: D1 table + API - better cross-device, but adds a migration and endpoint; deferred.

### D8. Login page integration
Keep the inline `<style>` but switch `.login-card` and the body background to the glass tokens; replace the text Show/Hide with the slash-toggle SVG button (same id, same script contract); add `data-ui-magnetic` and `data-ui-process` to the Sign In button. Process state on login: form submit is a full-page POST, so it shows processing until navigation; on validation error (client-side) it plays the error shake.

### D9. Cache busting
Bump `UI_ASSET_VER` to `37` in `lib/shell.js`, add `ui-motion.js` to the injected asset list, run `npm run build:assets`.

## Risks / Trade-offs

- [Blur cost on big tables and low-end Android] -> tier 3 dense surfaces have no blur; mobile drops card blur; only one blurred layer stacked at a time (no glass-inside-glass blur).
- [Contrast regressions over bright orbs] -> fixed minimum alpha, tier 3 for data, automated contrast check in QA at 1440x900 and 390x844.
- [Hold-to-confirm slows power users] -> 1.2 s (shorter than common 2 s); Cancel unchanged; can be tuned with one CSS variable.
- [Motion fatigue / vestibular issues] -> reduced-motion disables all movement; tilt and magnet capped at 6 deg / 6 px and only on fine pointers.
- [`ui-flows.js` confirm and modal code paths are large and shared] -> hook at the single confirm builder and inside `openModal`/`closeModal` only; run existing `npm run verify` and QA gate after.
- [localStorage pins lost on another device/browser] -> accepted; documented as client-only.
- [Safari needs `-webkit-backdrop-filter`] -> always emit both properties.

## Migration Plan

1. Ship CSS tokens + tiers (visual only) behind no flag; deploy to preview with `wrangler dev`, run QA screenshots.
2. Ship `ui-motion.js` and hooks.
3. Bump `UI_ASSET_VER`, `npm run build:assets`, `npm run deploy`.
Rollback: revert the commit(s) and redeploy; no data or schema changes, pins in localStorage are harmless if the code is gone.

## Open Questions

- Exact orb palette tints (teal/mint only, or a faint saffron accent) - tune visually during implementation without affecting specs.
