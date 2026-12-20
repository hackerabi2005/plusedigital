# Proposal

## Why

The Login page and Clinic Dashboard look flat and dated: a plain white card on an off-white page, and stacked Bootstrap cards with no depth, hierarchy, or feedback. Doctors open these two screens every day, so they set the impression of the whole product. A light frosted-glass visual system with a small set of modern, purposeful micro-interactions will make Dentagram feel premium and responsive while keeping the clinical teal brand and current accessibility guarantees.

## What Changes

- Add a **light glassmorphism design layer** to `ui/tokens.css` + `ui/ui.css`: a soft teal/mint gradient app background with slow, blurred color orbs; frosted translucent surfaces (header, sidebar, cards, modals, popovers, toasts) with hairline light borders, inner highlight, and layered shadows. Applied through existing shell/card/modal classes so every page inherits it; Login and Dashboard get page-level polish first.
- Glass is **progressive**: solid fallbacks when `backdrop-filter` is unsupported, when the user prefers reduced transparency, or on low-power/mobile where blur is reduced; text contrast stays at WCAG AA (>= 4.5:1).
- Add a dependency-free **micro-interaction module** (`ui/ui-motion.js`) and matching CSS providing ten interactions, each wired to a real place in the app:
  1. **Toggle slash** - password Show/Hide becomes an eye icon whose slash line draws in/out.
  2. **Hold to confirm delete** - destructive confirm buttons in the shared confirm dialog fill while held (pointer or Space/Enter) and fire only on completion.
  3. **Magnetic button** - primary CTAs (Sign In, Book Next Slot, + New Patient) lean slightly toward the cursor.
  4. **Tab pill glide** - a glass pill slides and resizes between active tabs (Dashboard Appointments / Check Ins and other `role="tablist"` groups).
  5. **Skeleton handoff** - loading skeletons cross-fade into the content that replaces them instead of popping.
  6. **Button to process** - submit buttons morph idle -> processing (spinner) -> success (check) or error (shake), with `aria-busy` and live-region text.
  7. **Origin-aware window** - modals scale open from, and close back toward, the control that opened them.
  8. **Search expand** - header patient search rests as a compact glass pill and expands smoothly on focus / Ctrl+K.
  9. **Velocity tile** - dashboard day and slot tiles tilt briefly according to pointer speed, then spring back.
  10. **Liquid heart** - a "pin patient" heart on Recently Added Patients that fills with a liquid wave when pinned; pinned patients sort first.
- All motion respects `prefers-reduced-motion` (instant state changes, no tilt/magnet), pointer-only effects run only on `(hover: hover) and (pointer: fine)`, and every interaction keeps a keyboard and screen-reader path.
- Bump `UI_ASSET_VER` and rebuild assets so clients pick up the new CSS/JS.

Out of scope: page-by-page redesign of Calendar, Patient Detail, Consultation, Lab, Reports, etc. (they inherit the glass shell/cards but are not re-laid-out), dark mode, new backend APIs, and any change to data or routing.

## Capabilities

### New Capabilities
- `glass-visual-system`: The frosted-glass visual language - background, surface tiers, fallbacks, contrast and performance limits - and its application to the shell, Login page, and Dashboard.
- `motion-micro-interactions`: The ten interactive behaviors above, their trigger points, keyboard/screen-reader equivalents, and reduced-motion behavior.

### Modified Capabilities
<!-- None. Existing requirements (control heights, button hierarchy, Cancel/Escape modal behavior, dashboard triage layout, Ctrl+K jump bar) stay true; this change layers visuals and motion on top of them. -->

## Impact

- **Code**: `ui/tokens.css`, `ui/ui.css`, new `ui/ui-motion.js`, `lib/shell.js` (asset list + `UI_ASSET_VER`), `cleaned-pages/account_login.html`, `cleaned-pages/home_index.html`, `lib/views.js` (Recently Added Patients row heart), `ui/ui-flows.js` (confirm dialog hold button, modal open origin, process-button hooks), `ui/ui-a11y.js` if `uiOpenModal` lives there. Regenerated `public/ui/*` and `src/generated/templates.js` via `npm run build:assets`.
- **APIs / data**: none. Pinned patients are stored client-side in `localStorage`, scoped per signed-in doctor.
- **Dependencies**: none added (no animation libraries).
- **Risk**: `backdrop-filter` cost on large tables and low-end phones; mitigated by limiting blur to chrome/top-level cards and reducing it on small screens.
- **Assumptions to confirm**: (a) "Liquid heart" means pinning favorite patients client-side, since the app has no favorites feature today; (b) hold duration of 1.2 s for delete is acceptable.
