---
name: clinical-ui-ux
description: Clinical SaaS UI/UX craft and accessibility rules tailored to Dentagram's Ceramic Enamel & Clinical Teal token system (`ui/tokens.css`). Use when designing, reviewing, or polishing Dentagram screens, forms, modals, topbars, profile menus, status pipelines, invoices/print layouts, and responsive/mobile UI.
---

# Dentagram Clinical UI/UX Craft Guide

Use this skill for every Dentagram UI, CSS, markup, or copy change. Optimize for fast chairside comprehension, calm clinical authority, zero cognitive clutter, and strict security/CSP compliance.

## 1. Ceramic Enamel & Clinical Teal Token System (`ui/tokens.css`)

Never introduce raw hex colors in `ui/css/*.css`, `lib/`, `src/`, or `ui/`. Reference semantic tokens only:

| Role | Tokens | Guidance |
| :--- | :--- | :--- |
| Canvas & Surfaces | `--ui-enamel`, `--ui-surface`, `--ui-surface-subtle`, `--ui-line`, `--ui-line-strong`, `--ui-border-control` | Light-first clinical surfaces; near-opaque Tier 3 for dense tables/odontograms (`backdrop-filter: none`). |
| Ink & Hierarchy | `--ui-ink`, `--ui-ink-secondary`, `--ui-muted`, `--ui-print-ink` | Dark charcoal ink for UI; pure `--ui-print-ink` on monochrome print views. |
| Brand Accent | `--ui-teal`, `--ui-teal-dark`, `--ui-mint`, `--ui-mint-soft`, `--ui-teal-border`, `--ui-teal-ring` | Filled `--ui-teal` strictly for 1 primary CTA per zone, active nav rail, and selected state. Use `--ui-teal-dark` for text on `--ui-mint` / `--ui-mint-soft` (`>= 7.5:1`). |
| Semantics | `--ui-ok-*`, `--ui-saffron-*`, `--ui-wa-*`, `--ui-danger-*` | Pair soft fill + crisp dark ink (`--ui-ok-dark`, `--ui-saffron-ink`, `--ui-danger-dark`) + dot/icon/text. |
| Controls & Touch | `--ui-ctrl-xs` (`28px`), `--ui-ctrl-sm` (`36px`), `--ui-ctrl-md` (`42px`), `--ui-row-action-min`, `--ui-tap` (`44px`) | Align adjacent topbar/toolbar controls to one height; enforce `>= 44×44px` at `<= 768px` or `(pointer: coarse)`. |
| Focus & Motion | `--ui-focus`, `--ui-focus-danger`, `--ui-fast` (`140ms`), `--ui-med` (`200ms`), `--ui-ease`, `--ui-ease-out-expo` | Consistent `2px` outline + `2px` offset + halo ring; honor `prefers-reduced-motion` and `prefers-reduced-transparency`. |
| Z-Index Scale | `--ui-z-sticky` (20) < `--ui-z-fab` (30) < `--ui-z-backdrop` (1040) < `--ui-z-drawer` (1045) < `--ui-z-popover` (1055) < `--ui-z-modal` (1060) < `--ui-z-toast` (1080) | Monotonic layers only; never invent arbitrary `z-index: 9999`. |

## 2. Core Dental PMS / EHR Principles

- **3-Click Max Rule:** Core chairside flows (book slot, register patient, check in, chart condition, add procedure, prescribe, record payment, print bill) must finish in `<= 3` interactions using contextual actions, keyboard shortcuts (`Ctrl+K`, `N`, `B`, `Esc`), and smart defaults.
- **Persistent Patient Anchor Header:** Inside patient detail and consultation views, keep patient name, age/gender, file #, mobile, and critical medical flags anchored visibly so clinicians never chart or prescribe on the wrong patient.
- **Tiered Alerting (Management by Exception — Zero Alert Fatigue):**
  1. **Critical / Interruptive (Hard Stop):** Life-threatening drug allergies (Penicillin, Latex, Warfarin) or irreversible data loss only. Use `.ui-alert-pill-critical` with high salience (`1.5px` `--ui-danger` border, `3px` inset left bar, `--ui-danger-dark` bold ink, warning icon) — visually distinct from ordinary status chips.
  2. **Non-Interruptive Inline:** Moderate flags, missing optional data, after-hours booking notes — render as calm inline badges/banners without blocking modals.
  3. **All-Clear / Quiet:** Keep "No known allergies" or routine notes quiet (`.ui-alert-pill-clear` / muted text) so exceptions jump off the screen.
  - Never repeat the same dismissed alert twice in one workflow; reserve `1.2s` hold-to-confirm strictly for irreversible full-data deletion, not normal row deletes.
- **Dual-Coded Status Pipelines:** Every status badge/pill (`Confirmed`, `Waiting`, `In Chair`, `Done`, `Cancelled`, `Ordered`, `Try-In`, `Ready`, `Fitted`) MUST communicate via **semantic color + geometric dot/icon + concise text** — never color alone.

## 3. NN/G Form & Modal Hierarchy

- **Progressive Disclosure:** Surface only the minimum fields needed for the primary task (e.g. First Name, Mobile, Gender, Allergies). Tuck secondary metadata (DOB, Email, File #, Branch, extra notes) inside `<details>` with a **visible rotating caret chevron** (`::after`) so expandability is unmistakably clear.
- **Single-Column Scan Clarity:** Prefer single-column vertical flow for quick entry and editing; use 2-column grids only for short tightly paired fields (`First Name` / `Last Name`, `Date` / `Time`).
- **Smart Defaults & Predictive Entry:** Pre-fill today's date, next open slot, default branch, auto-generated file/catalog codes (`Auto`), and offer instant autocomplete / search-to-create prefill (zero retyping).
- **Inline, Non-Destructive Validation:** Render actionable errors directly below the offending input with `aria-invalid="true"` and `aria-describedby`. Never wipe form inputs or reload/clear the workspace on validation errors.
- **Single-Layer Centered Modals:**
  - Use centered `.ui-modal-backdrop` dialogs for blocking or focused tasks (Quick Book, Register Patient, Edit, Payment, Confirm Delete, Print Preview) — **never dock primary booking dialogs to a side edge** and **never nest modal-on-modal**.
  - Dismiss reliably via `Esc`, explicit `Cancel` button, `×` close button (`>= 44×44px` on mobile/coarse), and backdrop click (unless dirty/confirming irreversible action).
  - Consistent header/body/footer rhythm: matching horizontal padding (`var(--ui-s5)` desktop, `var(--ui-s4)` mobile), `flex` header with vertically centered `×`, hairline border separating sticky/calm footer with `Cancel` left and single primary CTA right (`.ui-modal-actions-split`).

## 4. Topbar & Profile Menu (Linear / Stripe / Notion Patterns)

- **Uniform Control Datum:** Keep every desktop top-right control (`+ New Patient`, `Book`, divider, `Bell`, `Avatar`) on one exact height (`var(--ui-ctrl-sm)` = `36px`; `44px` on `<= 991px`) with consistent `8px` gaps and a single hairline vertical divider separating actions from utilities/account.
- **Right-Edge Alignment & Clean Grouping:** Pin dropdowns to `right: 0` with `max-width: calc(100vw - 24px)`, clean shadow `--ui-shadow-2`, and compact density.
- **Profile Menu Structure:**
  - Compact identity header (Doctor Name + Clinic Name, non-interactive).
  - Micro-headers (`Clinic & Team`, `Account`) at `12px` uppercase, `letter-spacing: 0.04em`, `--ui-muted`, `cursor: default`, `user-select: none`, `aria-hidden`/`role="presentation"`.
  - Thin `role="separator"` dividers between groups.
  - Concise labels (`My Profile`, `Doctors & Staff`, `Settings`, `Backup & Data`, `Help & FAQ`).
  - Isolate `Sign Out` at the bottom below a final divider with danger hover/focus tint (`--ui-danger-soft` / `--ui-danger-dark`).
- **WAI-APG Keyboard Navigation:** `Enter`/`Space`/`ArrowDown` opens menu and focuses first `[role="menuitem"]`; `ArrowUp`/`ArrowDown` traverses items skipping headers/separators; `Escape` closes and returns focus to trigger. Every item shows visible `:focus-visible` highlight matching hover.

## 5. Financial & Medical Invoice / Print UX

- **Preview Before Printing:** Show a crisp centered invoice preview modal/view with explicit `Print` and `Close` actions before invoking `window.print()`.
- **Z-Pattern Letterhead Header:** Clinic logo/name, tagline, address, and contact on left (or centered official clinic letterhead); document title (`TAX INVOICE` / `INVOICE` / `RECEIPT`), invoice #, date, and payment status right.
- **Two-Column Metadata Block:** Left: Patient Name, Mobile, File #, Age/Gender. Right: Attending Doctor Name, Qualification/Reg. #, Contact Number, Visit Date / Branch.
- **Clean Itemized Table (No Heavy Grid Cages):** Use `1px` horizontal rules (`border-bottom` only, subtle header rule) — **avoid 4-sided spreadsheet boxes** on itemized bills and receipt popups.
- **Strict Alignment & Tabular Numerals:** Left-align text columns (Service/Procedure, Tooth, Notes); **right-align all numeric/monetary columns** (`Qty`, `Rate`, `Discount`, `Amount`) with `font-variant-numeric: tabular-nums lining-nums`.
- **Totals & Monochrome Print Safety:** Stack `Subtotal` → `Discount` → `Paid` → bold **`Balance Due`** (or `Total Paid`) separated by a crisp `2px` `--ui-print-ink` top rule. Use `--ui-print-ink` (black) on white with zero background fills or shadows, `break-inside: avoid` on rows/signatures, and clean signature line area at bottom. Hide all sticky app chrome (`#dcHeaderCard`, `#dcStickySummaryBar`, `#tabs1`, navbars, buttons) under `@media print`.

## 6. Typography, Spacing & WCAG 2.2 AA

- **Bundled Font Only:** Use `"Atkinson Hyperlegible Next"` (`--ui-font-sans` / `--ui-font-num`) locally bundled in `/ui/fonts/`; zero external Google Fonts `@import`s.
- **Major Third Scale (`1.25×`) & Floor:** `--ui-fs-eyebrow` (`12px`) → `--ui-fs-base` (`16px`) → `--ui-fs-lg` (`20px`) → `--ui-fs-xl` (`25px`) → `--ui-fs-2xl` (`31px`). **Hard floor: `font-size >= 12px`** on every visible text node (exception: visually hidden `.sr-only` or `0px` collapsed rail divider).
- **`tabular-nums` Coverage Checklist:** Apply `font-variant-numeric: tabular-nums lining-nums` on every appointment time, check-in timestamp, slot chip, time-picker wheel, day strip date/count, KPI value/subtext, tab count badge, file/invoice #, radiograph counter/zoom readout, phone number, quantity, rate, discount, subtotal, and total.
- **4px / 8px Spacing Grid:** Use `--ui-s1` (`4px`), `--ui-s2` (`8px`), `--ui-s3` (`12px`), `--ui-s4` (`16px`), `--ui-s5` (`24px`), `--ui-s6` (`32px`), `--ui-s7` (`48px`), `--ui-s8` (`64px`).
- **Contrast & Focus:** Minimum `4.5:1` normal text (`>= 6.0:1` target for clinical status badges/labels), `3:1` UI boundaries. Unified `:focus-visible` ring: `2px solid var(--ui-teal)` + `outline-offset: 2px` + `var(--ui-focus)` (or `--ui-danger` + `--ui-focus-danger` on destructive actions). Never show harsh outlines on plain mouse click (`:focus:not(:focus-visible)`).
- **Touch Targets & Viewport Hygiene:** Every interactive button, chip, link, close `×`, filter pill, and input inside `@media (max-width: 768px), (pointer: coarse)` must be `>= 44×44px` (`var(--ui-tap)`), keeping raw checkboxes/radios `24×24px` inside `>= 44px` labels. Zero horizontal overflow from `360px` through `1440px+`.
- **Reduced Motion & Transparency:** Under `@media (prefers-reduced-motion: reduce)`, disable ambient orb/skeleton animations (`animation: none !important`), reset magnetic/tilt transforms (`transform: none !important; will-change: auto !important;`), and remove smooth scrolling. Under `@media (prefers-reduced-transparency: reduce)`, fall back to opaque `var(--ui-surface)` with `backdrop-filter: none`.

## 7. Dentagram Engineering Invariants Checklist

Before finishing any UI change, verify every box:

- [ ] **Strict CSP:** `script-src 'self' 'wasm-unsafe-eval'`, `style-src 'self'` — zero inline `style="..."`, zero `<style>`, zero `el.style.cssText`, zero `on*=` attributes, zero inline `<script>`, zero `href="javascript:..."`.
- [ ] **Token Hygiene:** Zero raw hex colors (`#...`) in `ui/css/*.css`, `lib/`, `src/`, or `ui/` — colors live exclusively in `ui/tokens.css`.
- [ ] **HTMX Hydration:** Use `window.uiSwapHtml(el, html)` whenever injecting HTML that may carry `hx-*` attributes. Keep `includeIndicatorStyles: false` and `attributesToSettle: ["class","width","height"]` in `htmx-config`.
- [ ] **Plain Clinic Copy:** Zero internal infrastructure or developer jargon visible to clinicians/patients (`Cloud Sync`, `R2`, `CLINIC_FILES`, `D1`, `JSON`, `AS Lab`, `Worker`, `SQLite`). Use plain language (e.g., *Encrypted clinic file storage*, *Backup & Data*, *Prescriptions*).
- [ ] **Icons & Build Lockstep:** Stick to bundled FontAwesome 5.0.10 `.woff2` icon classes only. Run `npm run build:assets` before Playwright verification or deploy; never edit `public/` or `src/generated/templates.js` by hand.
