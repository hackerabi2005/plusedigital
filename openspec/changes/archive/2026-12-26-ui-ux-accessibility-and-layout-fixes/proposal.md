# Proposal

## Why

A combined static codebase audit and live Playwright audit across 20 routes and 4 viewports (`1440×900`, `900×800`, `768×1024`, `390×844`) identified high-impact accessibility, keyboard navigation, responsive touch-target, z-index layering, and spec-compliance defects. Fixing these ensures keyboard users are never trapped in invisible offscreen drawers, tablet (`768×1024`) and mobile (`390×844`) clinicians get reliable `>=44×44px` touch targets and working `Ctrl+K` search, overlays layer predictably, and the UI matches all 8 permanent OpenSpec capabilities.

## What Changes

- **Offscreen drawer accessibility (`<=991px`)**: Hide closed `#dekstopmenu` / `.ui-sidebar` with `visibility: hidden; pointer-events: none` and synchronize `inert` / `aria-hidden` in `ui/flows/80-shell.js` so `.ui-modal-close` (`left=-59`) and sidebar links are removed from keyboard Tab order when closed.
- **Tablet `768px` breakpoint hole & mobile `<44×44px` touch targets**: Align all `44px` (`--ui-tap`) touch-target media queries from `max-width: 767.98px` to `max-width: 768px`, raise undersized mobile controls (Login password toggle, Search `All` filter / page-size select / pagination / patient links, Social & Video filter pills, Calendar branch select, Consultation `Rx` tab, Dashboard recent avatar, Lab patient links) to `>=44×44px`, and keep raw checkboxes/radios compact (`24px`) inside `>=44px` `<label>` hit targets.
- **Universal `Ctrl+K` on Tablet & Mobile (`<=991px`)**: Update the `Ctrl+K` / `Cmd+K` handler to open and focus `#mobSearch` (or the mobile search overlay) when `#dashboardGlobalSearch` is hidden on `<=991px`.
- **Unified z-index elevation hierarchy**: Align `ui/tokens.css` z-index layers and hardcoded `1030–1060` selectors so toasts (`.ui-flow-toast`) and tooltips (`.ui-tooltip`) always sit above modals, popovers, and drawers; `.ui-sidebar` and `.ui-drawer` sit above page FABs; and `.ui-cal-quick-popover` never ties `.ui-modal-backdrop`.
- **Consultation tablet/mobile polish**: Add clearance (or dock trigger cleanly) so `#dcRailToggleBtn` (`Visit Cart` FAB) never overlaps odontogram teeth (`#28`, `#44`, `#45`) on `900×800` and `390×844`, and align the Follow-Up date calendar picker button flush with `#followDate`.
- **Mobile Login footer wrap**: Prevent `.login-legal` from leaving an orphaned separator dot (`·`) when wrapping on `390×844`.
- **Spec-vs-code drift & QA tooling**: Remove internal `"R2"` copy from `lib/views/dental.js` and `ui/flows/70-darkroom.js`, replace hardcoded `fas fa-rupee-sign` in `lib/views/settings.js` with currency-neutral FA 5.0.10 `fas fa-money-bill-alt`, and send `Origin: this.baseUrl` in `qa/glass-redesign.js` `CookieClient` POST helpers so isolated QA seeding passes `src/security.js` CSRF checks.

## Capabilities

### New Capabilities
<!-- None — all changes refine existing permanent UI/UX capabilities. -->

### Modified Capabilities
- `design-system-and-buttons`: Close the `768px` touch-target breakpoint gap, cover remaining `<44×44px` mobile controls with compact checkboxes inside `44px` label targets, and enforce a collision-free z-index elevation hierarchy.
- `navigation-and-findability`: Exclude closed off-canvas sidebar drawers (`<=991px`) from keyboard focus and pointer events, and make `Ctrl+K` / `Cmd+K` open mobile/tablet search when desktop search is hidden.
- `clinical-charting-and-rx`: Prevent the floating `Visit Cart` FAB from overlapping odontogram teeth on tablet/mobile and align the Follow-Up date picker trigger with its input.
- `glass-visual-system`: Ensure the mobile Login footer wraps without orphaned separator dots and the Login password toggle meets `>=44×44px` touch target sizing.

## Impact

- **CSS & Tokens (Track A)**: `ui/tokens.css`, `ui/css/10-layout.css`, `ui/css/20-components.css`, `ui/css/30-consultation.css`, `ui/css/40-calendar.css`, `ui/css/60-pages.css`, `ui/css/80-mobile.css`, `ui/css/90-pages-inline.css` (plus `npm run build:ui` / asset bundle regeneration).
- **Client JS, Views & QA (Track B)**: `ui/flows/20-cmd-palette.js`, `ui/flows/70-darkroom.js`, `ui/flows/80-shell.js`, `lib/views/dental.js`, `lib/views/settings.js`, `cleaned-pages/account_login.html` (if needed beyond CSS), `qa/glass-redesign.js`.
- **No breaking API or D1 schema changes.**
