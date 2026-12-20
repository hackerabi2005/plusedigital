# Design

## Context

See `proposal.md` — Why for full motivation. Dentagram `?v=35` runs on Cloudflare Workers + normalized Cloudflare D1 SQLite (`0001`–`0008`), server-rendered templates compiled via `scripts/build-assets.js` (`cleaned-pages/*.html`, `cleaned-partials/*.html` → `src/generated/templates.js` + `./public`), and client-side enhancers in `ui/tokens.css`, `ui/ui.css`, `ui/ui-a11y.js`, and `ui/ui-flows.js`.

Key engineering constraints that shape this design:
- **Zero-framework SSR + vanilla JS/HTMX**: All shared UI components must live cleanly in `lib/shell.js`, `lib/views.js`, and `ui/ui-flows.js` without introducing build-time frontend frameworks.
- **Asset immutability**: Any edit under `ui/` requires bumping `UI_ASSET_VER` (`35 -> 36`) in lockstep across `lib/shell.js` and `cleaned-pages/{account_login,admin_login,admin_doctors,doctor_onboarding}.html` and running `npm run build:assets`.
- **Preserved invariants**: Preserve the `15000ms` Dashboard poll (`window.dentagramSync`), multi-tenant D1 isolation (`requireTenantId`), `bill_payments` atomic ledger checks, and R2 upload validation.

## Goals / Non-Goals

**Goals:**
- Fix all 7 verified root-cause clusters at their shared source (`enhanceSelectCarets`, `.ui-pd-tab`, sidebar desktop density, shared timings engine, unified Add Patient modal, single-picker Book Appointment modal, Odontogram SVG/HTML collision) rather than patching per-page symptoms.
- Guarantee zero clipped controls or horizontal overflow across `1440×900`, `1280×720`, `768×1024`, and `390×844`.
- Eliminate silent clinical data loss in Consultation Exam notes.
- Deliver immediate clinic value in `Billing & Ledger`, `Patient Connect` (`wa.me`), and `Clinic Posters` (PNG export) with zero new paid external dependencies.

**Non-Goals:**
- No paid SMS/WhatsApp Gateway API integration (remains deferred; `wa.me` deep links bridge the gap cleanly).
- No D1 schema refactor of core clinical/billing tables (at most a single optional additive column `due_date` on `lab_orders` via `migrations/0009_*.sql` if persisted as a column).
- No changes to `/admin/doctors` KPI logic (verified accurate in code).

## Decisions

### 1. Fix Shared CSS/JS Decorators at the Source
- **Decision**:
  - In `ui/ui-flows.js` (`enhanceSelectCarets`), inspect computed `width` / parent flex context (not only inline `sel.style.width === 'auto'`) and when transferring `flex` to `.ui-select-wrap`, force the inner `<select>` to `width: 100%` so `.ui-select-caret` (`right: 4px`) always aligns to the rendered `<select>` edge.
  - In `ui/ui.css`, raise checked radio/checkbox selector specificity (`.custom-checkbox .custom-control-input:checked ~ .custom-control-label::before` and `.custom-radio ...`) above Bootstrap 4's `(0,4,1)` rule and set `accent-color: var(--ui-primary)` for native controls.
  - Change pill-rail overflow rules in `cleaned-pages/videos.html` and `cleaned-pages/social.html` so `.vid-pills` / `.social-pills` always use `overflow-x: auto; max-width: 100%;` (or clean `flex-wrap: wrap` at `<=768px` with bounded container width) so `768×1024` has `0px` horizontal overflow.
  - Replace slashed-zero numeric rendering on KPIs, badges, currency, and tabular figures by setting a clean sans-serif numeric font stack (`--ui-font-num: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif`) with `font-variant-numeric: tabular-nums` on `.ui-kpi-val`, `.badge`, numeric table cells, and slot chips, while keeping `Atkinson Hyperlegible Next` for body text.
- **Alternative considered**: Replacing `Atkinson Hyperlegible Next` globally. Rejected because Atkinson is excellent for clinical prose legibility; scoping `--ui-font-num` cleanly removes slashed zeros from numbers without losing typography identity.

### 2. Compact Desktop Sidebar + Sticky Footer & Decluttered Topbar
- **Decision**:
  - Keep `min-height: 44px` (`--ui-tap`) on touch/mobile (`<1200px`), and set desktop sidebar link `min-height: 34px`–`36px` (`>=1200px`) with tighter section padding and `position: sticky; bottom: 0; background: var(--ui-surface);` on `.ui-sidebar-foot`. Total nav height drops from `~893px` to `~620px`, keeping all 4 sections + `Collapse` visible at `1440×900` and cleanly reachable with a sticky footer at `1280×720`.
  - Remove `#uiCurrencyMenuBtn` / `#uiCurrencyPopover` from `lib/shell.js` topbar and remove the Quick Money Converter hero from `cleaned-pages/settings.html`, keeping Clinic Currency strictly inside `Settings -> Clinic Profile` (`/home/profile`). Remove the inline `Advanced Search` link inside `#dashboardGlobalSearch` (since `Ctrl+K` already searches patients and jumps to `/home/search`).
- **Alternative considered**: Keeping currency in the topbar as an icon. Rejected because currency is a one-time clinic setup setting duplicated in 5 places; removing it frees prime topbar space on both desktop and mobile (explicitly documented as a spec delta on `navigation-and-findability`).

### 3. Single Unified Add Patient Modal Component
- **Decision**:
  - Render **one** shared `#quickAddPatientModal` in `lib/shell.js` (or lazily mounted once by `ui/ui-flows.js`) so every entry point — Topbar `+ New Patient`, Dashboard, Patients Directory (`/home/search`), Book Appointment (`New Patient` tab), and Lab (`+ Quick Add Patient`) — invokes the exact same modal with optional callback hooks (`onSaved: 'book' | 'select-lab' | 'select-appt' | 'refresh'`).
  - Schema: `First Name *`, `Mobile *`, inline `Gender` pills (`Male`, `Female`, `Other`), `Allergies / Medical Alerts`, collapsible `<details>` (`Last Name`, `DOB` with `DD/MM/YYYY` mask/validation, `Age`, `Email`, `File #`, `Branch`), and footer `Cancel | Save & Book | Save Patient` (with `role="dialog"`, `aria-modal="true"`, `Escape` close).
  - Delete `#searchAddPatientModal` from `cleaned-pages/search.html` and `#labQuickAddPatientModal` from `cleaned-pages/lab.html`.
- **Alternative considered**: Keeping 4 separate modals in sync manually. Rejected — that directly caused the schema drift (`Allergies`, `Other`, `Save & Book` missing in 3 of 4 forms).

### 4. Unified Schedule / Timings Engine & 5-Second Booking Modal
- **Decision**:
  - Create one shared helper module (`buildClinicSlotsForDate(timingsList, dateStr)` in `lib/views.js` and mirrored/served to `ui/ui-flows.js` via hydrated clinic timings JSON) that parses `appointmentTimingsList` (morning/evening windows, midday break exclusion, Sunday half-day/closed flag, slot duration) and buckets slots strictly as `Morning (< 12:00)`, `Afternoon (12:00–16:59)`, and `Evening (>= 17:00)`.
  - Centralize time/date formatting into two helpers: `formatTime12h(hhmm)` (`hh:mm AM/PM`, uppercase) and `formatDateDisplay(iso)` (`DD MMM YYYY`) / `DD/MM/YYYY` inputs. Configure FullCalendar `axisFormat: 'h:mm A'` / `slotLabelFormat: 'h:mm A'`, `slotDuration`, `minTime`, and `maxTime` directly from `appointmentTimingsList`.
  - Rebuild the Book Appointment modal (`src/worker.js` partial + `ui/ui-flows.js`) to remove the 3-column scroll wheel and nested 47-slot wall: use a single compact row (`Date`, `Time Slot` dropdown/chips filtered by period + optional `Custom time` toggle, `Duration: 15m/30m/45m/60m`), `Patient` lookup (or inline link to unified Add Patient modal), `Doctor`, `Treatment`, and `Cancel | Save Appointment` footer — total height `<= 580px`, fitting cleanly inside `1280×720` with zero scroll clipping.
  - Add Doctor filter to Calendar toolbar (collapsing the double toolbar + `48px` reserved notice slot into one compact header and removing the bottom empty-state banner) and Date switcher (`Yesterday / Today / Tomorrow` + date input) + Doctor filter + 5 counted status pills to Appointments (`/home/appointmentlist`).
  - Fix Dashboard 7-day strip min-width (`flex: 1 1 0; min-width: 0;` in `ui/ui.css` so all 7 tiles fit cleanly at `1280×720`), unify Clinic Schedule counters (`Appointments (N)` / `Check Ins (N)`), and add an inline `+` Add Doctor link/modal trigger in the Doctors panel.

### 5. Collision-Free Odontogram, Styled Profile Tabs & Auto-Saving Clinical Notes
- **Decision**:
  - **Odontogram**: Remove `.ui-dc-tooth-check` corner checkboxes and make the entire `.ui-dc-tooth` button card toggle selection (`aria-pressed`, teal border + subtle check badge in top-right corner clear of the tooth art). Hide or clip the legacy SVG baked-in grey FDI circle (via CSS/viewBox crop or clean wrapper mask) OR omit `.ui-dc-tooth-num` where SVG renders it — **recommended**: mask/crop the legacy SVG number circle via clean CSS (`object-fit`/SVG viewBox adjustment) and render **one** crisp HTML `.ui-dc-tooth-num` label consistently below every upper and lower tooth so all 32 numbers share identical typography and zero overlap.
  - **Patient Profile Tabs**: Update `cleaned-pages/patient_detail.html:78-85` to apply `.ui-pd-tab` (matching `ui/ui.css:6045-6075`) and sync `.is-active` / `aria-selected="true"` on tab switches. Remove the outer `.card` wrappers around `/patient/getaddbill` and `/patient/getprescription` in `patient_detail.html` so unified `views.js` partials own their single card header. Consolidate the 6 redundant quick pills (`+ Exam`, `+ Procedure`, `+ Vitals`, `+ Note`) into the primary header (`Start Consultation`, `+ Book`, `Print`, `Pending Balance`).
  - **Auto-Saving Consultation Exam**: Replace single-line `<input>` fields in `cleaned-partials/dc_section1.html` with auto-growing `<textarea>` controls. Add debounced auto-save (`800ms` after typing/blur) with a subtle `"Saved"` status indicator, AND wire both `#dcSaveAndContinue` and `#completeConsultation` to `await saveExamIfDirty()` before switching tabs or completing.
  - **Medical Conditions**: Prepend `<option value="">Select condition...</option>` to `lib/views.js:1347-1362`.

### 6. Actionable Billing Cashbook, Operations Forms, Engagement & Copy Hygiene
- **Decision**:
  - **Billing & Ledger (`/report/reports?module=billing`)**: Render a dedicated action bar above the billing ledger (`+ New Invoice`, `+ Record Payment` reusing the existing billing modal/endpoints with a quick patient autocomplete, plus a `Pending Dues Only` toggle) and remove the duplicate `csvBtn` from `buildReportModuleHtml` in `lib/views.js` so `reports.html`'s single header `Export CSV` serves all 8 tabs. Unify the Patient report tab onto the same horizontal top filter bar as the other 7 tabs using consistent `DD/MM/YYYY` date inputs.
  - **Inventory & Expenses**: Remove the hardcoded `Back to Account` button from `renderProfileSubPage()` when rendering `inventory` or `expenses` (and remove duplicate Inventory/Expenses tiles from `/home/profileview` & `/home/profile`). Add `SKU`, `Reorder Level`, preset Category/Unit datalists, and inline `-1`/`+1` stock buttons to Inventory; add `Date` (default Today), `Notes`, and preset Category datalist to Expenses.
  - **Laboratory**: Fix horizontal `.ui-lab-filters`, add `Expected Delivery Date` (`dueDate`) to the Add Lab Order modal & table (persisted via additive migration `0009_lab_due_date.sql` or existing notes/metadata — additive `0009_lab_due_date.sql` with `ALTER TABLE lab_orders ADD COLUMN due_date TEXT DEFAULT ''` is clean and queryable), and separate `Orders` and `Lab Partners` into tabs.
  - **Patient Connect**: Change `getExamplePatientName()` fallback from `'{Patient Name}'` to `'Ravi Kumar'` when 0 patients exist, remove the contradictory wallet-credit empty state text, and add a `Send via WhatsApp Web` button generating `https://wa.me/<phone>?text=<encoded>` links for patients due for recall.
  - **Patient Guides & Clinic Posters**: Wrap SVG titles across 2 `<tspan>` lines in `videos.html` (no 44-char hard clip), print each title once, and render `.vid-duration` only when `embedUrl` is non-empty. In `social.html`, group the 21 pills into 4 broad tabs (`All`, `Festivals`, `Health Days`, `Dental Tips`), remove duplicate title lines below the graphic, and add a client-side `Download PNG` action that rasterizes the poster SVG onto a `1080×1080` HTML `<canvas>` and triggers `.png` download.
  - **Onboarding, Settings & Cloud Copy**: Collapse the 11 optional fields in `doctor_onboarding.html` inside a `<details>` ("Add registration, address & second branch — optional, editable later in Settings"), widen `Users` Role column (`col-md-4 col-lg-3` in `lib/views.js`), and scrub all remaining `"Local Patient Data"`, `"workstation"`, `"Logged Locally"`, and `"Send Now"` strings across `profileview.html`, `support.html`, `faq.html`, and `ui-flows.js`.

## Risks / Trade-offs

- **[Risk] Removing topbar `₹ INR` currency switcher breaks existing `test_multi_tenant_security.js` or Playwright assertions expecting `#uiCurrencyMenuBtn`** → Mitigation: Update security/E2E assertions in lockstep and verify currency switching still works cleanly from `/home/profile`.
- **[Risk] Odontogram SVG masking could clip tooth crowns on some legacy SVGs with varying `viewBox` coordinates** → Mitigation: Inspect upper (`18–28`) vs lower (`48–38`) SVG `cy` coordinates before choosing between CSS crop vs. stripping the `<circle class="cls-1">` + `<text>` node from the SVG assets (stripping the baked-in circle/text from the 52 static SVG files in `public/Content/images/dental/` is 100% deterministic and eliminates any aspect-ratio risk).
- **[Risk] Replacing 4 Add Patient modals with 1 shared modal could break page-specific post-save hooks (e.g., Lab auto-selecting the new patient or QuickBook auto-filling `#patientId`)** → Mitigation: Support a clean `window.openUnifiedAddPatientModal({ mode, onSuccess })` contract with automated Playwright tests for all 4 entry points.
- **[Risk] Adding `migrations/0009_lab_due_date.sql` requires applying locally and remotely before deploy** → Mitigation: Follow `HANDOFF.md` §4.3 strictly (`npm run db:migrate:local` then `wrangler d1 migrations apply pulse-clinic-db --remote`) and default `due_date` to `''` so older rows remain valid.

## Migration Plan

1. **Baseline Git Commit (Recommended Pre-Step)**: Commit the verified `?v=35` working tree per `HANDOFF.md` §6.1 so this change has a clean diff and instant rollback point.
2. **Additive Migration**: Add `migrations/0009_lab_due_date.sql` (`ALTER TABLE lab_orders ADD COLUMN due_date TEXT DEFAULT '';`) and apply locally.
3. **Phased Implementation**: Implement in 5 clean batches (1. Design System & Shell, 2. Unified Scheduling & Booking Modal, 3. Unified Add Patient & Clinical/Odontogram/Profile, 4. Actionable Billing, Lab & Ops, 5. Engagement, Onboarding & Copy Hygiene).
4. **Asset Bump & Verification Gate**: Bump `UI_ASSET_VER` `35 -> 36` across `lib/shell.js` + 4 auth/admin/onboarding HTML files, run `npm run build:assets`, `npm run wasm:test`, `npm run test:security`, and Playwright viewport regression checks at `1440×900`, `1280×720`, `768×1024`, and `390×844`.
5. **Deploy & Remote Migration**: Apply `0009` to remote D1 (`pulse-clinic-db`) before `npm run deploy`.
