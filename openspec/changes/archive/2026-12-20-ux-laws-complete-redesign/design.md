# Design: Complete 70-Law UX Redesign (`ux-laws-complete-redesign`)

## Context

See [proposal.md](file:///c:/Users/Abish/Desktop/REA/openspec/changes/ux-laws-complete-redesign/proposal.md) for motivation, the 12-workflow click-rate reduction targets, and the complete 70-law UX matrix. Current production runs **`?v=37`** on Cloudflare Workers + normalized D1 SQLite (`0001`–`0009`), with light frosted-glass surfaces (`ui/tokens.css`, `ui/ui.css`), 10 zero-dependency micro-interactions (`ui/ui-motion.js`, `20.3 KB` raw / `5.8 KB` gzip), HTMX partials, and Rust WASM helpers (`wasm/pulse-compute`). All changes must remain zero-new-dependency, pure CSS/vanilla JS/HTMX, and preserve every `HANDOFF.md` engineering invariant.

## Goals / Non-Goals

**Goals:**
- Resolve every defect visible in the Clinic Dashboard screenshot (`media_1797753739305_4e7d1da2.jpg`): double-active `All`/`Afternoon` tabs, missing `12:45 PM → 04:00 PM` break divider, KPI right-edge focus/currency clipping & missing click destination on `Total collected`, missing per-day availability counts/density/`Today` anchor, sparse uniform slot buttons, and missing `Next Open` highlight.
- Fix underlying scheduling correctness bugs: missing `timingsList` in `findNextAvailableDateAndSlot` (`src/worker.js:566,574`), missing `blocked_slots` query in `/home/getappointmenttimings` (`src/worker.js:2552-2565`), missing `locationId` in `/home/getappointmentdetailspopover` (`ui/ui-flows.js:2684`), and unguarded deletions in Expense/Inventory/Admin Doctors.
- Cut click counts **33–60%** across all 12 core clinic workflows via inline Quick-Book, `"Save & Open Chart"`, inline `Pay Full`/chips, above-fold Odontogram, 1-click `Mark Received`, `This Month` auto-apply reports, `1-click wa.me` recall, and expanded keyboard shortcuts.
- Establish a calm, proportional **1.25× Major Third** typographic scale, extended spacing tokens (`--ui-s7`/`--ui-s8`), anti-boxitis styling, per-field inline errors, and a clear safeguard split (`1.2s` hold for irreversible deletes vs `6–8s` Undo toast for reversible edits).
- Bump `UI_ASSET_VER` in lockstep to **`38`** (including fixing static `?v=36` logos and `dc_section1.html:131` tooth SVGs).

**Non-Goals:**
- No new runtime npm/JS frameworks or charting libraries.
- No edits to applied D1 migrations `0001`–`0009` and no breaking D1 schema changes (zero new tables required).
- No removal or weakening of `15000ms` visible-tab Dashboard polling (`window.dentagramSync`), R2 graceful `503` fallback (`state.r2Enabled`), PBKDF2-SHA256 auth, strict `REQUIRE_AUTH`, `tenant_id` isolation, `safeCsvCell`, WCAG AA `>=4.5:1` contrast, `-webkit-backdrop-filter` + reduced-motion/transparency fallbacks, mobile card `backdrop-filter: none`, `1.2s` hold-to-confirm on irreversible deletes, or per-doctor `localStorage['pulse.pins.<doctorId>']` scoping.
- No automatic sending of WhatsApp messages, fake progress bars, fake urgency/scarcity badges, or synthetic sample patients in production tenants.

## Architecture & Concrete Wireframes

### (a) Clinic Dashboard, Appointment Slots & Today's Queue

#### Desktop (`1440px` / `1280px`)
```text
+---------------------------------------------------------------------------------+
| Clinic Dashboard                        [Branch: Main Clinic v] [+ New Patient] |
+---------------------------------------------------------------------------------+
| +------------------+------------------+-------------------+-------------------+ |
| | Active patients  | Today's appts    | Total collected   | Pending balance   | |
| | 142              | 8  (2 waiting)   | ₹42,500           | ┃ ₹6,200          | |
| | Patient dir ->   | View calendar -> | Cashbook ->       | ┃ Overdue (3) ->  | |
| +------------------+------------------+-------------------+-------------------+ |
|  (overflow: visible for focus rings; tabular-nums; action-only left accent bar) |
+---------------------------------------------------------------------------------+
| +---------------------------------------------------------+ +-----------------+ |
| | Appointment Slots         [Book Next · Wed 12:00 PM]    | | Today's Queue   | |
| |                                                         | | 2/8 done [==--] | |
| |  <  [Sun 20] [Mon 21] [Tue 22] [Wed 23*] [Thu 24]  >    | |                 | |
| |     [Today]   8 open   6 open  [8 open]  10 open        | | • 12:00 Ravi K  | |
| |     CLOSED    ══──     ═══─    ══────    ═─────         | |   [Check In]    | |
| |                                                         | | • 12:15 Meera S | |
| |  [ All ] [ Morning ] [■ Afternoon ] [ Evening ]         | |   Waiting · 4m  | |
| |  ^ single active gliding pill (SSR-matched, zero jump)  | |   [Consult]     | |
| |  Afternoon: ○ Open (8)  ● Booked (0)  ⊘ Blocked (1)     | |                 | |
| |                                                         | | Empty state:    | |
| |  Afternoon I · 12:00 PM–12:45 PM          4 open        | | "Clear schedule"| |
| |  [12:00 PM ·Next] [12:15 PM] [12:30 PM] [12:45 PM]      | | [+ Book Slot]   | |
| |                                                         | |                 | |
| |  ········· Break / Closed · 01:00 PM–04:00 PM ········· | |                 | |
| |                                                         | |                 | |
| |  Afternoon II · 04:00 PM–04:45 PM         3 open        | |                 | |
| |  [04:00 PM] [04:15 PM] [⊘ 04:30 PM] [04:45 PM]          | |                 | |
| +---------------------------------------------------------+ +-----------------+ |
+---------------------------------------------------------------------------------+
```
- **Unambiguous single-active tab:** Server (`lib/views.js:919-922`) computes the active IST period (`morning` / `afternoon` / `evening` / `all`) before emitting HTML, sets `aria-selected="true"` and `.is-active` on **one** button only. `ui/ui-motion.js:149` resolves active tab by strict priority (`[aria-selected="true"]` → `.active` → `.is-active`) instead of DOM order, and `pos(true)` snaps `.ui-tab-pill` synchronously on initial mount and `htmx:afterSwap` before paint. Remove conflicting solid-teal rule at `ui/ui.css:2198-2201`.
- **Break/Closed gap divider:** `buildClinicSlotsForDate()` keeps break-window slots strictly omitted (zero bookable buttons between `01:00 PM` and `03:59 PM`), and returns grouped continuous `segments[]` per period (`Afternoon I: 12:00 PM–12:45 PM`, non-bookable gap `{ type: 'break', start: '01:00 PM', end: '04:00 PM', label: 'Break · 01:00 PM–04:00 PM' }`, `Afternoon II: 04:00 PM–04:45 PM`). Period header prints exact active segments instead of `12:00 PM–04:45 PM`.
- **Compact tonal slot chips & anti-boxitis:** Replace 4-column full-width bordered boxes (`ui/ui.css:2290-2308`) with auto-fit compact tonal chips (`min-width: 96px`, `min-height: 36px` desktop / `44px` touch). Eliminate 5-layer nested borders by using soft Tier 3 tonal surfaces + single subtle hairlines. Apply Von Restorff accent **exclusively** to the single `data-next-open-slot` chip (`· Next` dot + crisp teal ring).
- **Disabled tilt on schedules:** Remove `±6°` velocity tilt (`ui/ui-motion.js:284-319`) from `.DayScrollItem` and `.AppointmentTime` so dense grids stay steady during rapid scanning; retain subtle hover/focus ring and `tabular-nums`.
- **Inline 1-click Quick-Book Popover (Anchored Tier 2 Glass):**
```text
+--------------------------------------------------+
| Quick Book · Wed, 23 Dec · 12:00 PM        [Esc] |
| [ Existing Patient ] [ Walk-in / New ]           |
| Patient  [🔍 Type name or 10-digit phone...   ]  |  <- auto-focused
| Visit    [Consultation (15m) v]                  |  <- smart default
| > More (Doctor, Branch, Date/Time, Notes)        |  <- collapsed
|                                                  |
| [Cancel]                        [Book Slot (⏎)]  |
+--------------------------------------------------+
```
  - Switching to `Walk-in / New` swaps two inline inputs (`Full Name`, `Mobile — +91/spaces auto-stripped`) in place, eliminating the nested `#uiQbNewPatientBtn` modal-on-modal (`src/worker.js:3360`).
  - Booked slot popover (`lib/views.js:955-959`) adds `locationId` scoping (`ui/ui-flows.js:2684`) and surfaces 3 concise actions: `[Check In]`, `[Consult]`, `[More: Edit / WhatsApp / Cancel]`.

#### Mobile (`390px`)
```text
+-------------------------------------+
| [≡] Dentagram      [🔍] [+] [Dr.A]  |  <- 56px single-row topbar
+-------------------------------------+
| Clinic Dashboard    [Main Clinic v] |
| +----------------+----------------+ |
| | Active  142    | Today  8 (2 w) | |  <- 2×2 compact KPI grid,
| | Collected ₹42k | ┃ Due  ₹6.2k   | |     tabular-nums, 0px overflow
| +----------------+----------------+ |
| +---------------------------------+ |
| | Today's Queue (chairside first) | |  <- keeps mobile reorder priority
| | • 12:00 Ravi K    [Check In]    | |     >=44px touch target
| +---------------------------------+ |
| +---------------------------------+ |
| | Appointment Slots               | |
| | [Book Next · Wed 12:00 PM]      | |
| | [Sun][Mon][Tue][Wed*][Th.. (20%)| |  <- 20% 4th-card peek signifier
| | [All][Morn][■ Aft][Eve]         | |
| | Afternoon I · 12:00–12:45 PM    | |
| | [12:00 ·Next] [12:15]           | |  <- 2-col, >=44px tall, no blur
| | [12:30]       [12:45]           | |     on cards (mobile blur cap)
| | ·· Break 01:00 PM–04:00 PM ···  | |
| | Afternoon II · 04:00–04:45 PM   | |
| | [04:00]       [04:15]           | |
| +---------------------------------+ |
+-------------------------------------+
```

### (b) Global Shell, Command Palette & Navigation

- **Fixed Spatial Memory (`lib/shell.js:16-32`):** Keep 4 grouped sidebar sections in fixed order (`Core` → `Clinical` → `Operations` → `Account`). Visually isolate `Sign Out` with a top hairline divider and muted danger-on-hover styling separate from `Account & Backup`.
- **Jakob's Law Transition Toggle:** Add a non-intrusive `Compact / Expanded` sidebar density preference in `localStorage` (`pulse.nav.density.<doctorId>`) preserving existing `?v=37` collapsed-rail muscle memory.
- **Topbar Search Pill (`ui/ui.css:7104-7110`):** Shorten placeholder to `"Search or Ctrl+K"` so it never truncates inside the `220px` collapsed pill; expands smoothly to `360px` on focus.
- **Expanded `Ctrl+K` & Global Shortcuts (`ui/ui-flows.js:2709-2722,3400-3410`):**
  - Add commands: `+ New Lab Order`, `+ Record Payment`, `+ Log Expense`, `Patient Connect / WhatsApp Recall`, `Last Opened Patient`, `Toggle Sidebar`, using dynamic clinic currency icon (replacing hardcoded `fa-rupee-sign`).
  - Global keys (strictly suppressed inside `input/textarea/select/contenteditable`): `N` (New Patient), `B` (Book Next Slot), `G+D/P/C/L/R` (Go to Dashboard/Patients/Calendar/Lab/Reports), `Alt+1..7` (Consultation tabs), `Ctrl+Z` (trigger active Undo toast), `?` (keyboard cheat-sheet modal).
- **Unified Add Patient Modal (`lib/shell.js:347-432`):**
  - Pre-display actual next File # (`#fileNumber` preview).
  - Default `Gender` to neutral unselected (`Male | Female | Other`).
  - Postel normalization for DOB (`DD/MM/YYYY`, `YYYY-MM-DD`, `DD-MM-YY`, `12 Mar 1990`) and Mobile (`+91`, spaces, dashes) with inline echo for ambiguous dates (`03/04`).
  - Right-most primary CTA: `[Save & Open Chart]` beside secondary `[Save & Close]` and `[Cancel]`.

### (c) Cross-App Workflows, Safeguards & Progressive Disclosure

- **Safeguard Split (Poka-Yoke + Undo Toast):**
  - Extend `showToast(msg, opts)` (`ui/ui-flows.js:318-346`) with `{ undoLabel: 'Undo', onUndo, duration: 6000|8000 }`, `aria-live="polite"`, pause-on-hover/focus, and `Ctrl+Z` binding.
  - **1.2s Hold-to-Confirm (`uiMotion.bindHoldConfirm`, preserved even under `prefers-reduced-motion`):** Strictly for **irreversible** deletes — Permanent Patient Delete, Clear Data, Void/Delete Invoice (hard delete), and **Admin Delete Doctor** (`admin_doctors.html:152-167,402-440`, closing the 1-click delete vulnerability!). Show concrete impact counts (e.g., `"Deletes 42 patients & 19 invoices"`).
  - **Instant Action + 6–8s Undo Toast:** Reversible actions — Calendar drag-drop reschedule (`calendar.html:509-516`), Cancel/No-Show Appointment, Deactivate Patient, Tooth Condition apply (`dc_section1.html:505`), Rx/Condition line removal, `Complete Consultation`, Expense delete (`lib/views.js:2475`), and Inventory delete (`lib/views.js:2499`) — implemented via soft-delete or delayed commit so Undo restores cleanly without data loss.
- **Patient Directory & Chart (`search.html`, `patient_detail.html`):**
  - Segmented `Active | Deactivated | All` pills replacing `#btnActive` toggle (`search.html:54`); native `<a href>` rows preserving `Ctrl+Click`/middle-click.
  - Compact single-row sticky header on `patient_detail.html:14` (keeping Name, File #, Allergy Pill, Balance, and single primary CTA `Start Consultation` above the fold); remove duplicate `Quick Profile Updates` card (`L102-108`) and duplicate estimate renderer (`L1049-1187`).
  - Quick-pick allergy chips (`Penicillin`, `Diabetes`, `Hypertension`, `Warfarin`, `Latex`, `NSAIDs`, `Pregnancy`) alongside free-text input in Medical Alert modal (`L1409-1414`).
- **Consultation, Odontogram & Rx (`dental_consultation.html`, `dc_section1.html`, `lib/views.js`):**
  - Auto-collapse `#dcExamCard` (`dc_section1.html:5`) on revisiting patients or viewports `<900px` height so the 32-tooth Odontogram renders immediately above the fold (Yerkes-Dodson calm chairside focus).
  - Numbered Goal-Gradient tabs (`1. Exam & Chart → 2. Procedures → 3. Rx → 4. Billing → 5. Preview`) with `Alt+1..5` shortcuts and persistent mini-context bar (`Name · File # · Allergies · Balance`).
  - Applying a tooth condition shows busy feedback + instant `Undo` toast (no blocking error-prone reset).
  - `Complete Consultation` (`dental_consultation.html:701-707`) executes without a blocking modal, showing a crisp Peak-End action bar (`[Print Rx] [Receipt] [Send on WhatsApp] [Undo 8s]`).
  - Add 4–6 common dental Rx quick chips + `"Copy Last Visit Rx"` button in `buildUnifiedRxHtml` (`lib/views.js:1871-1972`).
- **Billing & Ledger (`lib/views.js:2048-2173`, `reports.html`):**
  - Replace triple-nested invoice boxes with a thin **left accent rail** connecting invoice header, nested payments, and inline `Record Payment` row (Uniform Connectedness + anti-boxitis).
  - Inline `[Pay Full]` and quick-amount chips (`50%`, `500`, `1,000` formatted in clinic currency) + remembered payment mode; remove literal default `value="0"` (`lib/views.js:2173`, `lab.html:979`).
  - Dynamic 14-currency formatter/icon everywhere (fixing `fa-rupee-sign` at `patient_detail.html:52`, `ui/ui-flows.js:2712`, and `fmtINR` at `admin_doctors.html:176-178`).
- **Lab, Reports, Patient Connect & Ops:**
  - **Lab (`lab.html`):** Switch header primary CTA contextually on `Lab Partners` tab; replace dual patient search/select (`L317-325`) with 1 combobox; add `+3d`/`+7d` due-date chips and 1-click `Mark Received`; hide disabled R2 uploader inside modal when `r2Enabled === false` (`L373-403`) with a single honest status note; surface `Overdue` badge in Lab reports (`lib/views.js:3076-3087`).
  - **Reports (`reports.html`):** Add `Today | This Week | This Month` auto-apply presets to Patient tab (`L50-95`); clarify `Added Date` labels (keeping API params backward-compatible); fix `syncExportCsvLink` (`L453-473`) to preserve `Gender`, `Status`, `fileLocation`, `search`, and `Pending Only` in both totals and exported CSV; add 1-click `wa.me` icon on Follow-ups (`lib/views.js:2983-3014`).
  - **Patient Connect (`patientconnect.html`):** Collapse 5 stacked `"Coming soon"` cards (`L53-73,150-168,220`) into one footer `"Optional Future Add-ons"` card; replace blind `matchingPatients[0]` targeting (`L402-411`) with an explicit overdue recall recipient queue showing `"N skipped: no phone"`.
  - **Settings, Onboarding, Login, Admin, FAQ, Social:** Group `settings.html` (12 tiles → 4 categories with completion dots); add real `4/4` progress bar + live letterhead preview + password eye toggle to `doctor_onboarding.html`; add `[data-ui-slash-toggle]` to `admin_login.html:80`; add live search filter to `faq.html`; fix `social.html:248-261` broken-image fallback; add currency-conversion impact preview (`profileview.html:98-100`).
  - **Honest Copy & Validation:** Per-field inline errors with `aria-describedby` and explicit disabled-button reason hints; replace stale `"local"`/`"offline"` copy (`alertdetails.html:4,7,18`, `dental_consultation.html:704`, `patient_detail.html:1474`, `videos.html:483`) with `"Cloud Synced (Isolated Clinic)"`.

## Decisions

### 1. Proportional 1.25× Major Third Type & Spacing Scale (`ui/tokens.css`)
- **Choice:** Lock typography to `11px` (`--ui-fs-eyebrow`), `12.8px` (`--ui-fs-xs`, rounded cleanly to `13px` where subpixel blurs table borders while preserving `>=12px` floor), `16px` (`--ui-fs-base`), `20px` (`--ui-fs-lg`), `25px` (`--ui-fs-xl`), `31px` (`--ui-fs-2xl`), and extend spacing with `--ui-s7: 48px`, `--ui-s8: 64px`.
- **Rationale:** Applies Weber's Law for unmistakable visual hierarchy across KPI figures, section titles, and table metadata without adding custom web fonts.
- **Alternative Considered:** Keeping ad-hoc `12/14/16/20/24px` — rejected because `20px` vs `24px` KPIs/headings lacked perceptual separation.

### 2. SSR-Computed Active IST Slot Period + Synchronous Pill Snap
- **Choice:** Compute active IST period on the Worker (`lib/views.js:919-922`) using clinic timezone (`Asia/Kolkata`) and pass `segments[]` (splitting continuous windows around break gaps) directly in SSR HTML and `/home/getappointmenttimings`. Fix `ui-motion.js:149` priority check and snap `.ui-tab-pill` synchronously on mount/swap.
- **Rationale:** Eliminates the double-active `All` + `Afternoon` flash completely on both initial load and `15000ms` HTMX polls (Doherty `<400ms`, zero layout jump).
- **Alternative Considered:** Client-only JS hiding the pill until `DOMContentLoaded` — rejected because it causes visible flicker and still leaves the `querySelector` DOM-order bug.

### 3. Delayed-Commit Undo Toast vs Soft Rollback
- **Choice:** For **local/reversible API updates** (Calendar reschedule, Appointment status, Tooth Condition apply, Complete Consultation, Deactivate Patient), perform the inverse mutation on `Undo`. For **irreversible deletes** (`Expense`/`Inventory` delete), add a lightweight `6s` delayed-commit buffer (cancels the `DELETE` fetch if `Undo` is clicked before `6s`, flushes on `pagehide`/`beforeunload`) with zero D1 schema changes!
- **Rationale:** Delivers instant Undo ergonomics across the entire app without introducing new D1 `deleted_at` columns or editing migrations `0001`–`0009`.
- **Alternative Considered:** Adding soft-delete columns via migration `0010` — rejected as unnecessary schema churn for a pure UX redesign.

### 4. Inline Quick-Book Popover Over Modal-on-Modal
- **Choice:** Anchor Quick-Book as a compact Tier 2 glass popover (`<=380px` wide) directly beside the clicked slot chip or `Book Next` button (centered bottom sheet on `<=640px`), featuring an inline `Existing | Walk-in` toggle.
- **Rationale:** Preserves spatial context of surrounding slots, eliminates the nested `#uiQbNewPatientBtn` modal trap, and drops walk-in booking from `7–8` clicks to `3–4`.
- **Alternative Considered:** Resizing the existing full booking modal — rejected because it hides the slot grid and still triggers nested New Patient modal friction.

### 5. Lockstep `?v=38` Asset Bump (Including Static `?v=36` Sources)
- **Choice:** Update `UI_ASSET_VER` in `lib/shell.js` and static tags in `cleaned-pages/{account_login,admin_login,admin_doctors,doctor_onboarding}.html` plus `cleaned-partials/dc_section1.html:131` (52 tooth SVGs) from `36`/`37` → **`38`**, then run `npm run build:assets`.
- **Rationale:** `public/_headers` serves `/ui/*` as `immutable`, so lockstep versioning guarantees zero stale cached JS/CSS/SVG assets.

## Risks / Trade-offs

- **[Risk] Delayed-commit Undo for Expense/Inventory delete if tab crashes before 6s** → Flush pending delete queue inside `visibilitychange`/`pagehide` using `navigator.sendBeacon` or `fetch(..., { keepalive: true })`, and update the UI only after server confirmation for financial records.
- **[Risk] Single-key shortcuts (`N`, `B`, `G+D`) firing while typing** → Central guard checks `e.target.matches('input, textarea, select, [contenteditable="true"]')` plus `!e.ctrlKey && !e.metaKey && !e.altKey` before dispatching.
- **[Risk] Postel's flexible date parser misinterpreting `03/04` (March 4 vs April 3)** → Default numeric `DD/MM/YYYY` to Indian/clinic convention and always echo parsed human-readable date (`03 Apr 2026`) inline before submit.
- **[Risk] Compact slot chips becoming too small on touch devices** → Enforce `min-height: 36px` desktop and `min-height: 44px` inside `@media (pointer: coarse), (max-width: 768px)` while preserving `>=4.5:1` contrast.
- **[Risk] Break-gap divider breaking existing QA assertions checking slot counts** → Render break divider as `<div class="ui-slot-break" role="separator" aria-label="Break 01:00 PM to 04:00 PM">` (not `.AppointmentTime`), so slot counts stay 100% accurate and non-bookable.
- **[Risk] Existing `?v=37` doctors feeling disoriented by layout changes** → Keep route URLs, sidebar order, deep links (`?module=billing`), and `pulse.pins.<doctorId>` intact; provide the `Compact / Expanded` sidebar toggle.

## Rollout / Migration Plan

1. Implement CSS tokens & motion fixes first (`ui/tokens.css`, `ui/ui.css`, `ui/ui-motion.js`), then Dashboard/Scheduling, then Shell/Cross-app flows, then hygiene & `?v=38` lockstep bump.
2. Run `npm run build:assets` after each milestone so `./public` and `src/generated/templates.js` match source.
3. Verify continuously with `npm run verify`, `node qa/glass-redesign.js` (extended with break-divider, single-active-tab, click-count, Undo, and `1280/1440/390` overflow/contrast checks), `npm run test:security`, and `openspec validate ux-laws-complete-redesign --strict`.
4. **Rollback:** Pure asset/template change with zero D1 migrations; reverting to the previous Cloudflare Worker deployment (`c5ef8216-8ec7-4504-b9ce-6e3b514d2cf8`, `?v=37`) restores prior behavior instantly with full data compatibility.
