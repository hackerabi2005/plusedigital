# Proposal

## Why

A live doctor-perspective walkthrough of Dentagram (`v50`) revealed recurring UX friction, visual clutter, and broken interaction details across core chairside, scheduling, laboratory, and navigation workflows—even though underlying CRUD APIs and security tests pass. Fixing these systematically now makes the daily clinic experience calmer, faster, and visually cohesive before deploying `v51` to production.

## What Changes

- **Chairside Consultation (`clinical-charting-and-rx`):**
  - Replace cramped 7-column Visit Cart tables (`Procedures` and `Rx`) with compact stacked line-item cards that never clip or horizontally scroll inside the `380–520px` rail, and default Visit Cart accordions to one active section open at a time.
  - Place clickable colored `Apply Condition` chips directly beneath the Odontogram (combining legend colors and actions) above `Recorded Dental Conditions`, eliminate duplicate FDI tooth labels, and fix silent `Upper Notes` feedback.
  - Deduplicate `"Copy Last Visit Rx"` / `"Repeat Last Rx"`, add 1-click medical alert quick-chips to Consultation's `Medical Conditions` modal (removing its redundant `FIELD / VALUE` table), enrich Consultation `History` with visit-grouped encounter context (complaint, diagnosis, teeth, procedures, Rx), and collapse the mobile Consultation patient header into a sticky single-row bar.
- **Scheduling & Queue Integrity (`scheduling-and-booking-engine`):**
  - Fix the blank `Edit Appointment` modal body on `/calendar/index`, exclude the currently edited `eventId` from slot conflict checks so an appointment never warns against itself, and rename the dismiss button to `Close` so it is unambiguous next to `Cancel Appointment`.
  - Deduplicate repeated branch options across branch filter dropdowns, add a dimmed backdrop to Dashboard Quick Book when floating over KPIs, prevent Dashboard `day-strip` count clipping, and surface a clear progressive stage action (`Check In` → `Start Consult` → `Complete`) on `/home/appointmentlist` without hiding primary completion inside `⋯`.
- **Patient Workspace & Confirmations (`patient-workspace-and-billing`):**
  - Group same-day Patient Detail `Timeline` entries (Appointment, Conditions, Procedures, Rx, Invoice) into unified collapsible encounter cards and remove redundant right-column accordions that duplicate the top workspace tabs.
  - Remove duplicate `Allergies / Alerts`, `Edit Info`, and 4-row consent summary repetition in `Profile & Consents`.
  - Enforce the existing spec distinction for destructive confirmations: normal row deletes use immediate single-click confirmation, while irreversible permanent deletions (e.g., permanent voided invoice deletion, clear all patient data) use an explicit, clearly labeled `1.2s` hold-to-confirm button (`"Hold to permanently delete"`).
- **Lab, Reports, Settings & Clinic Copy (`operations-and-clinic-polish`):**
  - Replace the 3 overlapping status controls on `/lab/laboratory` rows (4-pill stepper + 6-value `<select>` + `Mark Received`) with a single canonical 4-stage pipeline (`Ordered → Try-In → Ready → Fitted`), center the `Add Lab Order` modal cleanly at all desktop/tablet widths, and link `Lab Orders`, `Lab Partners`, and `Inventory Stock` via one shared subnav.
  - Remove duplicate `Expenses Log` / `Clinic Expenses` navigation in Reports, replace developer-facing `"Cloud R2 binary storage (CLINIC_FILES)"` copy with plain clinic wording, and place message template selection above the 1:1 WhatsApp queue in Patient Connect.
- **Navigation & Command Speed (`navigation-and-findability`):**
  - Fix `Patient Connect` (`/patientconnect/index`) sidebar highlighting from `Settings` to `Patients`.
  - Upgrade `Ctrl+K` Command Palette from a narrow `360px` horizontally scrolling dropdown to a centered `640px` command modal with keyboard-navigable patient rows (`Enter` = Consultation, `Shift+Enter` = Patient Detail) and unclipped action descriptions.
  - Eliminate duplicate tablet Add/Book triggers and orphan `Getting started` card wrapping on Dashboard.
- **Visual System Cohesion (`design-system-and-buttons`):**
  - Replace all remaining Bootstrap default blue (`#007bff`/`#0d6efd`) active pills, segmented buttons, and pagination states with Dentagram Clinic Teal (`var(--ui-teal)`) and guarantee `>=4.5:1` badge contrast on active tabs (e.g., `Lab Partners` count badge).
  - Clarify `Register New Patient` footer button hierarchy (`Cancel` vs `Save & Close` vs `Save & Book`) and ensure every form modal renders centered inside its viewport backdrop.

## Capabilities

### New Capabilities

### Modified Capabilities
- `clinical-charting-and-rx`: Stacked Visit Cart cards with single-open accordion, interactive Odontogram condition bar above recorded table, deduplicated Rx copy control, 1-click alert chips in Consultation Medical Conditions, encounter-grouped History, and compact sticky mobile patient header.
- `scheduling-and-booking-engine`: Self-conflict-free Edit Appointment modal with visible form body and unambiguous footer labels, deduplicated branch options, and progressive stage action button on Appointments List.
- `patient-workspace-and-billing`: Visit-grouped Patient Detail Timeline, removal of redundant right-hand accordions and Profile/Consents duplicates, and explicitly labeled `1.2s` hold-to-confirm scoped strictly to irreversible permanent deletions.
- `operations-and-clinic-polish`: Single 4-stage Lab Order pipeline replacing triple status controls, centered Lab modals, unified Lab/Stock subnav, deduplicated Reports Expenses tab, plain-language storage availability copy, and template-first Patient Connect flow.
- `navigation-and-findability`: Correct `Patients` sidebar highlighting on Patient Connect, centered `640px` overflow-free `Ctrl+K` command modal, and restrained Dashboard/tablet quick-action density.
- `design-system-and-buttons`: Clinic Teal theming across all active Bootstrap button groups/tabs/pagination (zero `#007bff`/`#0d6efd` clash), `>=4.5:1` active badge contrast, clear modal footer hierarchy, and centered modal backdrops.

## Impact

- **HTML Templates (`cleaned-pages/`, `cleaned-partials/`):** `dental_consultation.html`, `dc_section1.html`, `patient_detail.html`, `lab.html`, `patientconnect.html`, `reports.html`, `home_index.html`, `appointment_list.html`.
- **Server Views & Routes (`lib/views/`, `lib/shell.js`, `src/routes/`):** `dental.js`, `billing.js`, `patients.js`, `lab.js`, `reports.js`, `lib/shell.js` (strict CSP preserved: zero inline `style=`, `<style>`, or `on*=`).
- **Client JS (`ui/flows/`, `ui/pages/`):** `20-cmd-palette.js`, `40-quick-book.js`, `60-clinical.js`, `80-shell.js`, `dental_consultation.js`, `dc_section1.js`, `patient_detail.js`, `lab.js`, `appointment_list.js`, `patientconnect.js`, `home_index.js`.
- **Stylesheets (`ui/css/`):** `20-components.css`, `30-consultation.css`, `50-settings.css`, `60-pages.css`, `80-mobile.css`, `90-pages-inline.css` (zero hardcoded hex, strict `style-src 'self'`).
- **Build & Tests:** `npm run build:assets`, `npm run verify`, `npm run test:security`, and live Playwright/Chromium responsive verification (`1440×900`, `1280×800`, `862×722`, `390×844`). No D1 schema migrations required.
