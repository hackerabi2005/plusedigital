# Pulse Digital Clinic — UI/UX & Codebase Knowledge Base

> **Repository**: `c:\Users\Abish\Desktop\REA`  
> **Audit Mode**: Read-only analysis + local headless browser verification (zero application code modified, zero outbound network calls).  
> **Baseline Screenshots**: `audit/screens/before/` (24 routes × 3 viewports: `360px`, `768px`, `1440px` = 72 PNGs + `metrics.json`, captured via `audit/tools/capture.js`).

---

## 1. Product Summary

### What the App Is For
**Pulse Digital Clinic** (reconstructed locally from Pulse PMS / `mydigitalclinic.net`; referred to across templates under three conflicting names: *Pulse*, *Pulse Digital*, and *DentalCare Clinical Management*) is a **local-first Dental Practice Management System (PMS)** (`STACK.md:4`, `HANDOFF.md:4`, `lib/seed.js:1-129`). It runs on-device via Node.js with atomic JSON disk storage (`local_clinic_store.json`) and browser `localStorage` snapshot sync.

### Who Uses It
Evidence from `lib/seed.js:51-55` (`state.users`):
1. **Lead Dentist / Clinic Admin** — `Dr. Naveena Ramnath` (`id: 17472`, primary user across two branches: *Vaiyapuri Nagar, Kurumbpalayam (Coimbatore)* and *Band lane, ooty*).
2. **Visiting Specialist / Consultant** — `Dr. K. Ramadas (Consultant)` (Endodontist).
3. **Dental Assistant / Receptionist** — `Mrs. Priya Suresh` (front-desk intake, scheduling, check-in/out, billing, lab order tracking, reminders).

### Main Jobs to Be Done (JTBD)
1. **Front-Desk Intake & Scheduling**: Search existing patients (`Ctrl+K` / `/home/search`), quick-add new patients (`#quickAdd`), check open morning/evening slots, book/reschedule/cancel appointments (`/home/index`, `/calendar/index`, `/home/appointmentlist`), and check patients into/out of the waiting room.
2. **Chairside Dental Consultation & Charting**: Open a patient's dental consultation (`/dental/consultation?patientid=...`), review medical alerts/allergies (e.g., Penicillin Allergy, Bleeding Disorders — `lib/seed.js:90-96`), chart findings on the 32-tooth permanent / 20-tooth deciduous SVG odontogram, add procedures with INR pricing, write prescriptions, generate invoices, and print case summaries.
3. **Longitudinal Patient EMR Review**: Inspect a patient's full record (`/patient/detail?patientid=...`) — timeline of visits, billing & pending balance, medical conditions, demographics, notes, consents, and SMS logs.
4. **Laboratory & Patient Operations**: Track dental lab partners and crown/denture/bridge orders (`/lab/laboratory`), send single or bulk SMS reminders (`/patient/patientcommunication`, `/patientconnect/index`), and generate clinic patient/financial reports (`/report/reports`).
5. **Practice Master Configuration**: Maintain staff, clinic locations, fee schedules, doctor timings, consent templates, procedures catalog, medical alert flags, and prescription formulary (`/home/settings` + 12 sub-pages).

### What "Success" Looks Like for Users
- Front desk can find or register a patient and book/check in within **<15 seconds** on desktop, tablet, or phone without clipped buttons, broken drawers, or page reloads.
- Clinician always sees the **correct patient's** medical alerts, odontogram findings, procedures, prescriptions, and billing — never another patient's data.
- Calendar and dashboard slot matrix accurately show the **true appointment times** and clearly distinguish booked vs. open slots.
- Everything works **100% offline/local-first** with zero broken 1×1 images, zero dead third-party links, zero missing glyph boxes (`□`), and clear empty/loading/error feedback.

---

## 2. Architecture Map

### Stack
- **Runtime**: Node.js `v26.2.0`, zero npm runtime dependencies (`package.json:1-15`; only `devDependencies: { playwright: "^1.64.1" }`, plus transitive `axe-core` / `pixelmatch` / `pngjs` in `node_modules`).
- **Backend**: Native `http` server in `server.js` (518 lines), modularized with `lib/store.js` (123 lines), `lib/seed.js` (129 lines), and `lib/views.js` (233 lines). Serverless wrapper in `api/index.js` + `vercel.json` (not needed for local-first operation).
- **Frontend**: Server-rendered legacy ASP.NET MVC HTML snapshots (`cleaned-pages/*.html`, 16 files, 3.85 MB total) + HTML partials (`cleaned-partials/*.html`, 16 HTML + 1 JSON, 1.07 MB total), injected by `server.js:65-67` with `UI_HEAD`:
  - `ui/tokens.css` (60 lines) + `ui/ui.css` (518 lines) + local WOFF2 `Atkinson Hyperlegible Next` (`ui/fonts/*.woff2`)
  - `ui/htmx.min.js` (vendored HTMX 2.0.4)
  - `ui/pulse-compute.wasm` (357 bytes) + `ui/pulse-wasm.js` (71 lines — `netAmount`, `pendingBalance`, `scoreMatch`)
  - `ui/ui-a11y.js` (101 lines) + `ui/ui-flows.js` (180 lines)
- **Legacy Asset Layer (`captured-public-assets/`, 347 tracked files)**:
  - Bootstrap 4 + Bootstrap Material Design + AdminLTE (`skin-black.css`) + jQuery `1.9.1` + jQuery UI `1.10.3` + DataTables + FullCalendar + ZingChart + X-Editable + `jquery.dropdown.js` + 7 device-width CSS files (`min1920px.min.css` ... `smallMobilePortrait.min.css`).
  - **Conflicting Second Design Layer**: `captured-public-assets/Content/ui/` (10 CSS files: `tokens.css`, `typography.css`, `a11y.css`, `print.css`, `components.css`, `shell.css`, `page-dashboard.css`, `page-calendar.css`, `page-appointment-list.css`, `page-dental-consultation.css`), inconsistently linked across only 5–8 of the 16 pages.

### Entry Points, Routing & State Management
- **Entry point**: `server.js` (`PORT = process.env.PORT || 3000`).
- **Routing (`server.js:113-509`)**:
  - Static asset resolution (`resolveStaticFile`) with a silent fallback (`server.js:190-196`) returning a **1×1 transparent PNG (68 bytes)** for missing `.png/.jpg/.gif`, empty `200 OK` for missing `.js/.css`, and a teal circle for missing `.svg`.
  - `STATIC_PAGES` (12 page routes), `SETTINGS_ROUTES` (12 schemas across 26 aliases), `PARTIAL_ROUTES` (17 raw static HTML partials), `JSON_LIST_ROUTES` (9 lookup endpoints), plus custom handlers for `/patient/detail`, `/dental/consultation`, `/home/appointmentlist`, check-ins, quick-add, calendar, dental, lab, connect, and `/api/local-store*`.
  - Catch-alls: `server.js:505` returns `report_patient.html` for ALL `/report/*` routes; `server.js:506` returns `settings.html` for ALL unknown `/home/*`, `/inventory/*`, `/expense/*` routes; `server.js:508` returns HTTP 200 `{"ok":true}` for every other unknown path.
- **Data Storage & State**:
  - **Disk**: `local_clinic_store.json` (git-ignored, overrideable via `CLINIC_STORE_PATH`), written atomically via `.tmp` + `fs.renameSync` (`lib/store.js:33-43`).
  - **Browser**: `localStorage['pulse.clinicStateSnapshot']` synced on page load and after POST/mutating AJAX via `ui/ui-flows.js:22-39,138-150`.
  - **In-memory cache**: `fileCache` and `staticPathCache` in `server.js:35-45` (never invalidated without server restart).

### Commands & Recorded Local Verification Output
- `npm start` (`node server.js`): Started cleanly on `http://localhost:3123` with isolated `CLINIC_STORE_PATH`.
- `npm run verify` (`node verify.js`): **42/42 Passed (0 Failures)** (checks HTTP 200 + payload on 16 routes, 20 APIs, 30/30 assets, 4 replay workflows; does NOT check visual rendering, layout, timezone correctness, or cross-patient isolation).
- `node test_local_storage.js`: **PASSED** (`ALL LOCAL STORAGE, HTMX, WASM & SCROLL MOTION TESTS PASSED`, exit 0).
- **Build / Lint**: No build step and no linter configured in `package.json`.
- **Headless Browser Audit (`node audit/tools/capture.js http://localhost:3123 audit/screens/before`)**:
  - 72/72 screenshots captured across 360px, 768px, 1440px.
  - **0** uncaught `pageerror` / console errors, **0px** horizontal overflow reported by `scrollWidth - vw`, **0** live external requests allowed (blocked & logged).
  - **Axe violations found**: `dashboard@360` & `dashboard@1440` (`region`: `#chartDiv3-text-ruler`), `reports@360` + `settings-users@360` + `settings-procedures@360` + `settings-medical@360` (**serious** `scrollable-region-focusable`: `.table-responsive`), `unknown-top` (5 violations).
  - **Asset bloat**: Every authenticated page transfers **3.66–4.57 MB** across **39–52 stylesheets** and **40–50 JS files**; `patientconnect.html` renders **7,704 DOM nodes**; `videos.html` renders **5,716 DOM nodes** (841 KB HTML + 725 KB `videos_list.html`).
  - **Dark mode**: Not supported (`0` occurrences of `prefers-color-scheme: dark` across all CSS files).

### Git History & Churn Analysis (60 Commits)
- **Most-changed files**: `ui/ui.css` (42 commits), `server.js` (23), `cleaned-pages/patientconnect.html` (15), `dental_consultation.html` (15), `home_index.html` (14), `lab.html` (14), `account_login.html` (14), `patient_detail.html` (13), `appointment_list.html` (13).
- **Critical Historical Regression — Commit `6eed116`** (*"Modularize backend, add persistence/HTMX/WASM, polish UI/UX to 0 Axe violations, and optimize server caching"*):
  - Prior to `6eed116`, commits `90eddaf` through `39bcb27` ran 16+ iterative UI/UX & accessibility passes (`a273d60` modal focus traps, `f5ae1a8` mobile offcanvas Escape/focus trap, `58260ed` quick-book modal & patient flows, `8b9da8c` consultation/connect responsive grids, `39bcb27` tablet form stacking), growing `ui/ui.css` to **4,127 lines**, `ui/ui-flows.js` to **797 lines**, and `ui/ui-a11y.js` to **300 lines**.
  - Commit `6eed116` replaced them in one sweep (`-147,965 lines`), slashing `ui/ui.css` to **436 lines**, `ui/ui-flows.js` to **180 lines**, and `ui/ui-a11y.js` to **35 lines**, while leaving the older `/Content/ui/*.css` stylesheets linked in only 5–8 of the 16 HTML pages. That wipeout directly caused the broken mobile drawer, broken consultation mobile layout, missing focus traps, blank Today's Schedule, broken quick-book modal, and inconsistent sidebars visible today.
  - Only 1 rollback-related commit existed earlier (`751c7a6`: route rollback allowlist).

---

## 3. Content Model

### Core Entities (`lib/seed.js` & `local_clinic_store.json`)
| Entity | Key Fields | Seed Count | Relationships & Scope Bugs |
| :--- | :--- | :---: | :--- |
| `doctor` | `userId`, `name`, `email`, `locations[{id, name}]` | 1 (2 branches) | Location `1395` has a leading space (`" Vaiyapuri Nagar,Kurumbpalayam"`) and inconsistent casing (`"Band lane, ooty"`). |
| `patients` | `id`, `title`, `firstName`, `lastName`, `fullName`, `gender`, `mobile`, `email`, `fileNumber`, `locationId`, `locationName`, `addedDate`, `avatar`, `color` | 10 | `Ms.  Yalini` has double space (`lib/seed.js:12`); `Mr. Revathi` has `gender: '2'` with `title: 'Mr.'` (`lib/seed.js:18`); `legacyPatientIdMap` maps 9 legacy IDs in static HTML to seed IDs. |
| `appointments` | `id`, `patientId`, `title`, `mobile`, `doctorId`, `locationId`, `locationName`, `date` (`DD/MM/YYYY`), `time` (`hh:mm AM/PM`), `duration`, `status`, `treatment` | 3 | Seed appointments `900102`/`900103` have `locationId: '1395'` paired with `locationName: 'Band Lane, Ooty'` (mismatch with `1396`!) and mobile numbers that don't match `state.patients` (`lib/seed.js:33-34`). |
| `checkins` | `checkInId`, `patientId`, `patientName`, `mobile`, `doctorId`, `time`, `consultationCode` | 1 | Dashboard badge hardcodes `2` in HTML while seed has `1`. |
| `dentalConditions` | `id`, `teeth`, `conditionId`, `conditionName`, `date` | 1 | **NOT SCOPED BY `patientId`** — global array shared by all patients! |
| `dentalProcedures` | `id`, `teeth`, `name`, `cost`, `discount`, `total`, `notes` | 2 | **NOT SCOPED BY `patientId`** — global array shared by all patients! |
| `prescriptions` | `id`, `medicine`, `dosage`, `duration`, `instruction` | 3 | **NOT SCOPED BY `patientId`** — global array shared by all patients! |
| `notes` | `id`, `date`, `note` | 1 | **NOT SCOPED BY `patientId`** — global array shared by all patients! |
| `patientBills` | `{ [patientId]: [{ id, date, title, amount, paid, balance, mode }] }` | 0 (`{}`) | Scoped by `patientId`, but `pd_billingDetail.html` ignores it and `pd_divid.html` hardcodes a ₹1,500 paid invoice! |
| `patientConditions` | `{ [patientId]: [...] }` | 0 (`{}`) | Scoped by `patientId`, but no working save endpoint (`/patient/addpatientmedicalconditionspk` is unhandled). |
| `labOrders` | `id`, `labId`, `labName`, `date`, `patientName`, `title`, `status`, `message` | 4 | Hardcoded first 4 rows live in `lab_divlaborder.html`; `server.js:487` only appends `state.labOrders.slice(4)`. |
| `communicationsList` | `id`, `date`, `type`, `recipient`, `message`, `status` | 3 | Not shown in `patientconnect.html` SMS History (shows "No SMS messages sent yet"). |
| Settings Catalogs (12) | `users`(3), `locationsList`(2), `feesList`(4), `appointmentTimingsList`(2), `consentsList`(4), `groupsList`(4), `proceduresMasterList`(6), `medicalConditionsMaster`(5), `remediesMasterList`(4), `suppliersList`(3), `referralsList`(2), `packageRemediesList`(2) | 41 rows total | Strictly read-only tables; no add/edit/delete endpoints or UI. |

### Data & Edge-Case Vulnerabilities
- **Empty state**: `patientBills: {}`, `patientConditions: {}`, empty reports table, empty consultation history (`dc_section6.html`), empty search matches — most either show nothing, show a decapitated table header, or contradict hardcoded partial HTML.
- **Scale / Volume**: `videos.html` embeds 264 video cards inline (841 KB HTML + 725 KB partial = 5,716 DOM nodes); `patientconnect.html` renders 7,704 DOM nodes. Large patient/appointment lists have no virtual scrolling, and `search.html` renders static HTML instead of `state.patients`.
- **Messy / Hardcoded data**: Dates hardcoded to `'24/10/2026'` in 10+ places (`server.js:297,326,398,417,458,495`, `lib/views.js:17,38,48`, `lib/store.js:76,109`); patient page templating uses `.replace(/Yalini/g, ...)` (`lib/views.js:118-127`) which breaks on other patients and XSS-escapes inconsistently (`server.js:262,396,450,487` and `lib/views.js:80-108,160-174` do not call `esc()`!).

---

## 4. Screen and Component Inventory

All 72 baseline screenshots live in `audit/screens/before/<name>-<360|768|1440>.png` with quantitative telemetry in `audit/screens/before/metrics.json`.

| # | Route | Source File(s) | Key Components & States | Before Screenshots |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `/account/login` | `cleaned-pages/account_login.html` | Split login card, username/password form, Forgot Password modal, external marketing header/footer | `login-{360,768,1440}.png` |
| 2 | `/`, `/home/index` | `cleaned-pages/home_index.html`, `appointment_timings.html`, `todayappointments.html`, `homeweekly2.json`, `home_recentactivity.html`, `alertdetails.html`, `getdoctor.html` | Global shell, Day Scroller, Morning/Evening Slot Matrix, Quick Add Patient, Recently Added Patients (10), 15-Day ZingChart, Today's Schedule (Appointments/Check-Ins tabs — broken/empty) | `dashboard-{360,768,1440}.png` |
| 3 | `/calendar/index` | `cleaned-pages/calendar.html` | Sidebar controls (New Appointment, Block Time, Go to date, Location, Doctors), FullCalendar Month/Week/Day grid (shifted -5.5h) | `calendar-{360,768,1440}.png` |
| 4 | `/home/appointmentlist` | `cleaned-pages/appointment_list.html`, `lib/views.js:95-116` | Appointment cards/rows with status pill, 4 unlabeled icon buttons, Cancel modal | `appointment-list-{360,768,1440}.png` |
| 5 | `/home/search` | `cleaned-pages/search.html`, `ui/ui-flows.js:65-100` | Filter form (First/Last/File#/Mobile/Email), WASM live-filter table, Show Deactivated toggle (unhandled), duplicate DataTables pagination | `search-{360,768,1440}.png` |
| 6 | `/patient/detail?patientid=...` | `cleaned-pages/patient_detail.html`, `pd_divid.html`, `pd_billingDetail.html`, `pd_PatientDetailsAccordions.html` | Patient banner, 12-button action rail, Board/Table toggle, timeline filter pills, longitudinal timeline (broken SVG icons), right accordion (hidden on ≤768px), 24 modals | `patient-detail-{360,768,1440}.png`, `patient-detail-other-{360,768,1440}.png` |
| 7 | `/dental/consultation?patientid=...` | `cleaned-pages/dental_consultation.html`, `dc_section1.html`, `dc_section6.html`, `lib/views.js:129-180` | Patient header, Follow-Up date, Complete Consultation, 6 tabs (Clinical Exam + 32-tooth SVG Odontogram, Procedures, Prescription, Billing, Preview & Print, History) | `consultation-{360,768,1440}.png`, `consultation-other-{360,768,1440}.png` |
| 8 | `/patient/patientcommunication` | `server.js:404-407`, `lib/views.js:211-220` | Inline SMS composer + delivery log table (embedded in `settings.html` shell → duplicate `<h1>`) | `patient-communication-{360,768,1440}.png` |
| 9 | `/lab/laboratory` | `cleaned-pages/lab.html`, `lab_divlab.html`, `lab_divlaborder.html`, `lab_menulab.html` | Lab filter dropdown, Add Lab/Add Order modals, Lab Partners table, Lab Order List DataTable | `lab-{360,768,1440}.png` |
| 10 | `/patientconnect/index` | `cleaned-pages/patientconnect.html` | Audience Filters (dates, gender, age slider, groups, conditions, location), Wallet, SMS Composer (`□` tofu glyph), SMS History, Transactions, stock-photo Support banner | `patientconnect-{360,768,1440}.png` |
| 11 | `/report/reports` | `cleaned-pages/reports.html`, `report_patient.html` | Module selector (`□` tofu glyph), Patient Filter form, Report Results table (broken — 0 rows) | `reports-{360,768,1440}.png` |
| 12 | `/social/index` | `cleaned-pages/social.html` | Category filter pills, 23 poster cards (all blank 1×1 PNGs) with external FB/WhatsApp/LinkedIn icons | `social-{360,768,1440}.png` |
| 13 | `/home/videos` | `cleaned-pages/videos.html`, `videos_list.html` | Search box, 264 video cards with identical black placeholder thumbnails, YouTube embeds, external FB/Twitter share links | `videos-{360,768,1440}.png` |
| 14 | `/home/settings` + 12 sub-pages | `cleaned-pages/settings.html`, `lib/views.js:182-209` | 12 multi-colored clipart setting tiles; 12 read-only schema-rendered sub-page tables (duplicate `<h1>` + `.table-responsive` Axe violation at 360px) | `settings-{360,768,1440}.png`, `settings-{users,procedures,medical}-{360,768,1440}.png` |
| 15 | `/home/profileview` | `cleaned-pages/profileview.html` | 4 clipart tiles (Profile, Usage, Expenses, Inventory — all dead-end to Settings) | `profile-{360,768,1440}.png` |
| 16 | `/home/support` | `cleaned-pages/support.html` | Third-party Vadodara office info (`support@pulsedigital.in`), indigo circular icons, non-persisting ticket form | `support-{360,768,1440}.png` |
| 17 | `/home/faq` | `cleaned-pages/faq.html` | Intro card, 10 collapsible FAQ accordions (flush-left padding bug, grammar typos, external contact footer) | `faq-{360,768,1440}.png` |
| 18 | Unknown routes (`/home/*`, `/nope`) | `server.js:505-508` | Silently serves `settings.html` or HTTP 200 raw JSON `{"ok":true}` (no 404 screen) | `unknown-route-*.png`, `unknown-top-*.png` |

---

## 5. Top 15 UI/UX Problems Ranked by User Impact

### `UX-01` [P0] Wrong-Patient Charting & Unscoped Global Clinical Records (Patient Safety Defect)
- **Location**: `lib/seed.js:36-50`, `lib/views.js:118-180`, `server.js:147-155, 230-248, 414-484`
- **Evidence**: `audit/screens/before/patient-detail-other-1440.png` (`/patient/detail?patientid=2223851`) displays header **`Ms. Abrahamthomas - 223997`** (wrong title `Ms.` + wrong file ID) AND Ms. Yalini's private SMS (`Dear Ms. Yalini ... 7548801024`) in the timeline because AJAX `/patient/gettimelineview` returns uncustomized `pd_divid.html`. `audit/screens/before/consultation-other-1440.png` shows avatar **`Y`** and Ms. Yalini's Tooth `#16, 26` Caries, RCT procedures, and prescriptions because `state.dentalConditions`, `dentalProcedures`, `prescriptions`, and `notes` are global arrays not keyed by `patientId`.
- **User Impact**: Clinician can misread allergies/conditions/prescriptions belonging to a different patient.

### `UX-02` [P0] Calendar 5.5-Hour Timezone Shift Drops Morning Appointments Off-Grid
- **Location**: `server.js:372-383` (`start.toISOString()` converts local clinic time to UTC)
- **Evidence**: `audit/screens/before/calendar-1440.png` and `calendar-360.png`. Seed appointments are `11:30 AM` (Ms. Yalini), `02:15 PM` (Mr. Abrahamthomas), `04:00 PM` (Mr. Ramkumar S). Calendar renders Abrahamthomas at **`8:45`**, Ramkumar at **`10:30`**, and completely drops Ms. Yalini (`06:00 UTC`, above the 8am grid start).
- **User Impact**: Receptionist and doctor see fabricated appointment times and miss morning patients entirely.

### `UX-03` [P0] Mobile Navigation Completely Broken (Locked Drawer on Dashboard/Calendar; Pinned Rail on Other 12 Pages) + Header Collisions
- **Location**: `captured-public-assets/Content/ui/shell.css:631-649` (`#dekstopmenu` ID specificity overrides `body.sidebar-open aside.main-sidebar`), `cleaned-pages/*.html` (12 pages omit `shell.css`), `ui/ui.css:40-50, 510-518`
- **Evidence**: Interactive probe #7 confirms clicking `#dekstopMenuIcon` at 360px adds `sidebar-open` to `<body>`, yet `#dekstopmenu` stays frozen at `x: -256px` (cannot open!). Meanwhile `consultation-360.png`, `patient-detail-360.png`, `lab-360.png`, `reports-360.png`, `patientconnect-360.png` keep the desktop sidebar pinned open on 360px AND collide the `Pulse` logo onto the bell icon. `calendar-360.png` slices the `Appointment Scheduling` title behind the fixed search bar. `dashboard-768.png` collapses the logo to an 18×6px teal sliver and drops all right header icons.
- **User Impact**: Mobile and tablet users are either trapped without navigation or lose 16%+ of horizontal screen width and header controls.

### `UX-04` [P0] Dashboard "Today's Schedule" Panel Is Blank & Appointment Slots Never Show Booked State
- **Location**: `lib/views.js:36-45, 77-93`, `cleaned-partials/todayappointments.html:14-16`, `cleaned-partials/appointment_timings.html:86-116`
- **Evidence**: `audit/screens/before/dashboard-1440.png`, `dashboard-768.png`, `dashboard-360.png`. `todayappointments.html` has no `<div class="card-header` or `<table>`, so `buildTodayAppointmentsHtml`'s regex replacement never matches → `#todayAppointment` renders blank despite header badge `3`. Meanwhile `appointment_timings.html` marks all 76 slots `bookedAppointment` (0 `NoAppointment`), so `buildAppointmentTimingsHtml` highlights 0 booked slots (`booked: [], open: 0`).
- **User Impact**: The clinic's primary command center cannot show today's scheduled patients or which time slots are actually booked vs. free.

### `UX-05` [P0] Consultation & Patient Detail Unusable on Mobile/Tablet (Odontogram Vanishes, Vertical Letter Chips, Missing EMR Sidebar)
- **Location**: `cleaned-pages/dental_consultation.html:1361-1985`, `cleaned-partials/dc_section1.html`, `cleaned-pages/patient_detail.html:1860-1910`
- **Evidence**: `audit/screens/before/consultation-360.png` — all 32 teeth completely vanish; all 8 dental condition chips collapse into single-letter vertical stacks (`C/a/r/i/e/s`, `P/e/r/i/a/p/i/c/a/l/A/b/s/c/e/s/s`); `Complete Consultation` overlaps the `Follow Up` date field. `audit/screens/before/patient-detail-360.png` & `patient-detail-768.png` — the entire right EMR column (Medical Conditions/Allergies, Billing, Personal/Contact Details, Consents) disappears completely.
- **User Impact**: Clinicians on tablets or phones cannot chart teeth, view allergies, or check patient contact/billing details.

### `UX-06` [P1] Sidebar Navigation Hides Appointment List & Search on 12 of 16 Pages + Inconsistent Icons & Active State
- **Location**: `cleaned-pages/*.html` (only 4 pages load `/Content/ui/shell.css:446-447` which overrides `styles.min.css`'s `display:none` on `#menuAppointmentList` and `#menuSearch`), `home_index.html:579,611` (inline SVG `#6a6c6f` and orange `#F9A01B` fills), `ui/ui.css:121-140`
- **Evidence**: Probe #6 proves `#menuAppointmentList` and `#menuSearch` are `display:none` on Search, Lab, Patient Detail, Consultation, Patient Connect, Reports, Settings, Videos, Profile, Support, FAQ. Screenshots show washed-out pale-grey icons on white, bright orange Bulk SMS icon (`#F9A01B`), active Appointment List icon nearly invisible (`appointment-list-1440.png`), wrong active highlight on Patient Detail (`menuDashboard`), and no active highlight on Consultation.
- **User Impact**: Navigation unpredictably mutates from page to page; users lose access to core routes and cannot tell where they are.

### `UX-07` [P1] Broken Social Media Posters (23 Blank Cards), Broken Reports Engine, & Missing Glyph Boxes (`□`)
- **Location**: `server.js:180-196, 505`, `cleaned-pages/social.html`, `cleaned-pages/reports.html`, `cleaned-partials/report_patient.html`, `cleaned-pages/patientconnect.html`, `ui/ui.css:73-87`
- **Evidence**: `audit/screens/before/social-1440.png` — all 23 poster cards are blank white squares (server returns 68-byte 1×1 PNG for `/uploads/ImageCategories/...`). `reports-1440.png` — Report Results has 0 rows, clicking "Generate Report" sends 0 requests (and `/report/patientreportresult` isn't routed, falling into `server.js:505` HTML catch-all). Missing glyph tofu boxes (`□`) render in `reports-1440.png` (`Module: Patient □`) and `patientconnect-1440.png` (`Language: English □`).
- **User Impact**: Entire Reports and Social screens are visually broken or non-functional; missing font glyphs make dropdowns look corrupted.

### `UX-08` [P1] Dashboard Action Clipping, Broken Header Search Placeholder, & Broken Timeline Icons
- **Location**: `cleaned-pages/home_index.html:1613-1643`, `captured-public-assets/Content/ui/shell.css:151-189`, `cleaned-partials/pd_divid.html:40,72`
- **Evidence**: `dashboard-1440.png` & `dashboard-768.png` — "Book Appointment" icon in Recently Added Patients extends to `x=995` past card right edge `x=974` (clipped 21px on every row), and Location dropdown text collides with the chevron; `dashboard-360.png` wraps the 3 icons into an awkward 2+1 row. `shell.css:167` sets `.search_form-control::placeholder { color: rgba(255,255,255,0.75) }` on a white input → invisible placeholder on Dashboard, Calendar, Appointment List, Social; split search box on `patientconnect-1440.png`. `pd_divid.html:40,72` links `/ui/icons.svg#file-invoice` and `#message-circle` (404 / wrong path) → broken `^` artifacts on `patient-detail-1440.png`.
- **User Impact**: Core daily controls look visibly broken, cut off, or unlabeled.

### `UX-09` [P1] Local-First Violations, Dead Third-Party SaaS Links, & Corny Stock Visuals
- **Location**: `cleaned-pages/*.html` (15 pages: `html5shim.googlecode.com`; 14 pages: `rzp.io/i/2mrxUj7kf` Razorpay banner + `deals.mydigitalclinic.net` POST form), `account_login.html:610-635` (18 external links), `videos.html` + `videos_list.html` (528 YouTube embeds + 528 FB/Twitter links), `social.html` (47 FB/LinkedIn links), `patientconnect.html` & `support.html` (`support@pulsedigital.in` + Vadodara address + stock call-center photo)
- **Evidence**: `login-1440.png`, `patientconnect-1440.png`, `support-1440.png`, `videos-1440.png`, `social-1440.png`, and external URL scan.
- **User Impact**: Breaks offline/local-first promise, leaks third-party vendor branding/payment links, and undermines clinical trustworthiness.

### `UX-10` [P1] 3 Conflicting CSS Layers, 41–52 Stylesheets / 4+ MB Per Page, & ~1,000-Line Duplicated HTML Shell
- **Location**: `cleaned-pages/*.html` (all 16 files), `captured-public-assets/Content/ui/*.css` (580 `!important`s, 100+ hex colors), `ui/ui.css` (228 `!important`s, 6 hardcoded hexes), `cleaned-pages/videos.html` (841 KB) + `cleaned-partials/videos_list.html` (725 KB)
- **Evidence**: `metrics.json` — every authenticated page loads 39–52 CSS files and 40–50 JS files (3.66–4.57 MB per navigation), `patientconnect.html` has 7,704 DOM nodes, `videos.html` has 5,716 DOM nodes. Editing a single header or sidebar bug currently requires editing 16 separate HTML files.
- **User Impact**: Slow loads, constant style regressions, and inconsistent layout/colors across screens (e.g., legacy `#3949AB` indigo icons on `support-1440.png`, purple card top borders on `appointment-list-1440.png`, `search-1440.png`, `lab-1440.png`, `reports-1440.png`, garish multi-color clipart on `settings-1440.png` & `profile-1440.png`).

### `UX-11` [P1] 18 Unhandled AJAX Endpoints, Dead-End Pages, & Missing 404 / Empty / Loading / Error States
- **Location**: `server.js:174-509`, `ui/ui-flows.js:161-164`, `lib/views.js:106,164,215`, `cleaned-pages/search.html`, `cleaned-pages/profileview.html`
- **Evidence**: Static audit found **18 AJAX URLs** unrouted in `server.js` (e.g. `/calendar/blockevent`, `/home/getdeativatepatients`, `/patient/editpersonalinformationpk`, `/patient/editcontactdetailpk`, `/patient/editotherinformationpk`, `/patient/addpatientmedicalconditionspk`, `/patientconnect/addcredit`, `/social/showimages`). `unknown-top-1440.png` renders HTTP 200 `{"ok":true}`; `/home/thisdoesnotexist` and Profile tiles (`Usage`/`Expenses`/`Inventory`) silently dump users on `settings.html`. `search.html` renders static HTML (newly added patients never appear!) AND duplicates DataTables pagination twice (`search-1440.png`). `uiOpenQuickBook` ignores `date`/`time` and redirects away instead of opening `/calendar/bookpatientappointment`. Destructive actions (`Cancel`, `Out`) have zero confirmation and trigger full `location.reload()`.
- **User Impact**: Clicking visible controls silently fails, discards context, or sends users to the wrong page.

### `UX-12` [P1] Accessibility Violations, Missing Modal Focus Traps, Duplicate IDs, & Tiny Touch Targets
- **Location**: `ui/ui-a11y.js:1-101`, `cleaned-pages/*.html` (16 files), `lib/views.js:203,214`
- **Evidence**: Axe reports **5 violations** (`dashboard@360/1440`: `region` on `#chartDiv3-text-ruler`; `reports@360` & `settings-*@360`: serious `scrollable-region-focusable` on `.table-responsive`; `unknown-top`: 5 violations). Duplicate `id` attributes exist on every page (`dental_consultation.html`: 66 dup IDs; `patient_detail.html`: 36 dup IDs including two `id=` attributes on `<main>` line 1477; `home_index.html`: 16 dup IDs including two `id=` attributes on `<a>` line 1634). Duplicate `<h1>` on Settings sub-pages and Patient Communication. Zero modal focus trapping or focus restoration (wiped in `6eed116`). Touch targets `<44px`: 16/73 on `dashboard@360`, 23/107 on `social@360`, 57/74 on `dashboard@1440`.
- **User Impact**: Keyboard-only and screen-reader users get trapped or lost in modals/tables; touch users mis-tap tiny 20px icon buttons.

### `UX-13` [P1] Weak Visual Hierarchy, Unlabeled Icon Buttons, & Competing Primary CTAs
- **Location**: `cleaned-pages/appointment_list.html`, `cleaned-pages/patient_detail.html`, `cleaned-pages/dental_consultation.html`, `cleaned-pages/settings.html`, `ui/ui.css:237-288`
- **Evidence**: `appointment-list-1440.png` shows 4 cryptic icon-only square buttons per row + a stray `—` dash + no `+ Book Appointment` CTA or search/filter. `patient-detail-1440.png` gives `Deactivate Patient` (destructive) the exact same visual styling as `Start Consultation` (primary) in a 12-item flat list, and hides patient mobile/age/allergies from the header. `consultation-1440.png` puts 5 solid-teal primary buttons on one viewport (`Complete Consultation`, `Medical Conditions`, `Schedule Appointment`, `Select All`, `Save And Continue`).
- **User Impact**: Higher cognitive load and accidental clicks on destructive or wrong actions in a busy clinic.

### `UX-14` [P2] Hardcoded Static Dates (`24/10/2026`), Read-Only Settings Sub-Pages, & Unescaped Dynamic HTML (Stored XSS)
- **Location**: `server.js:262,297,326,396,398,417,450,458,487,495`, `lib/views.js:17,38,48,80-108,160-179,197-209`, `lib/store.js:76,109`
- **Evidence**: Every new patient/note/bill/order defaults to `24/10/2026`; Settings sub-pages (`settings-users-1440.png`) have zero Add/Edit/Delete controls; user-supplied patient names, notes, treatments, and lab titles are interpolated raw without `esc()` into HTML in `server.js` and `lib/views.js`.
- **User Impact**: Dates feel frozen/fake, clinic staff cannot manage fee schedules or staff lists locally, and special characters in patient names can break or inject DOM markup.

### `UX-15` [P2] Broken Select Dropdown Carets, Inconsistent Typography/Spacing, & Stale Copy
- **Location**: `cleaned-pages/dental_consultation.html`, `cleaned-pages/patientconnect.html`, `cleaned-pages/faq.html`, `ui/ui.css:73-87`
- **Evidence**: `consultation-1440.png` shows stray black triangles `▼` floating outside date/chart selects; `patientconnect-1440.png` has double/misaligned chevrons on Filters + raw `%patientname%` token; `faq-1440.png` has flush-left `Steps to follow` (0px padding) and broken English (*"make user educate"*); `settings.html` and `profileview.html` use rainbow clipart icons that clash with the clinical teal palette.
- **User Impact**: Unpolished, patchwork appearance that makes the software feel fragile rather than clinical-grade.

---

## 6. Constraints and Risks

1. **Test Parity Compatibility**: `verify.js` (42 checks) and `test_local_storage.js` assert exact route paths (`/home/index`, `/calendar/index`, `/dental/consultation`, `/patient/detail`, `/home/appointmentlist`, `/api/local-store*`, etc.), `ASSETS.json` critical paths, HTMX partial swap returning `hx-get="/home/getappointmenttimings"`, `window.pulseWasm` (`netAmount`, `pendingBalance`, `scoreMatch`), `localStorage['pulse.clinicStateSnapshot']`, and `.ui-scrolled` / `.ui-scrolled-deep` / `.ui-scroll-top` scroll behavior. All agents MUST keep `npm run verify` and `node test_local_storage.js` passing.
2. **Legacy jQuery / Plugin Coupling**: `cleaned-pages/*.html` contains inline jQuery 1.9.1 scripts expecting specific IDs (`#AppointmentTimingsdiv`, `#todayAppointment`, `#todayCheckin`, `#quickAdd`, `#searchTable`, `#calendar`, `#divid`, `#billingDetail`, `#PatientDetailsAccordions`, `#section1`..`#section6`, `#divLab`, `#divLabOrder`). Do not rename IDs or form `name` attributes without updating both callers and server handlers.
3. **Local-First Mandate**: Zero external CDNs, zero Google Fonts, zero YouTube/Facebook/Twitter/LinkedIn/Razorpay/mydigitalclinic.net requests, zero telemetry or uploads. Everything must run offline on `localhost`.
4. **Windows PowerShell Environment**: Commands in `PLAN.md` must work on Windows (`git worktree`, Node.js `v26.2.0`, Playwright using local Chrome/Edge fallback as in `audit/tools/capture.js`).
5. **Untracked File Risk**: `local_clinic_store.test.json` is currently untracked in working tree (not in `.gitignore`); `local_clinic_store.json` is git-ignored. Agents must use `CLINIC_STORE_PATH` pointing to a temp path when testing so they never pollute user data.

---

## 7. Confirmed Owner Decisions & Remaining Constraints

### Confirmed Decisions (Owner Approved)
- **[D1] No Brand Logo**: Remove ALL brand logos, tooth emblems, and wordmark pills (`#PulseNavLogo`, `clinic-logo.svg`, login brand mark) across desktop, tablet, mobile, and login headers. Keep a calm, logo-free clinical interface (*Dr. Naveena Ramnath Dental Clinic*).
- **[D2] Light-First Clinical Mode Only**: Keep light-first clinical mode (Ceramic Enamel `#F6F8F8` + Clinical Teal `#0B6466`) tuned for bright dental operatory lighting; do not add a dark theme toggle in this overhaul, while keeping `ui/tokens.css` clean for optional future theming.
- **[D3] Videos & Social Modules (Local-First Now, Hosting-Ready Later)**:
  - Keep everything **100% local-first during development** (zero external network calls, zero auto-loaded YouTube iframes, zero FB/Twitter/LinkedIn scripts or popups).
  - For `/home/videos`, replace the 1.56 MB / 528-link static bloat with a **lean, data-driven local Video Library** (`state.videos` with local Add/Edit/Delete link UI) so the owner can easily attach their own embed/hosted links later when deploying — rendering clean local cards & click-to-preview placeholders now with zero automatic outbound requests.
  - For `/social/index`, render crisp local SVG clinic posters with **Download Poster** and **Copy Caption** (zero 1×1 blank PNGs, zero external social popups).
- **[D4] Hosting Compatibility (`api/index.js` & `vercel.json`)**: Keep `api/index.js` and `vercel.json` untouched and ensure all backend changes remain compatible with both local Node.js (`localhost`) and future serverless hosting (graceful read-only FS handling in `lib/store.js`, relative asset paths, no hardcoded `localhost` URLs in HTML/JS).
- **[D5] 5-Chat Parallel Execution**: Each prompt in `agents/agent-1.md` through `agents/agent-5.md` will be pasted directly into its own separate agent chat (Wave 1: Agents 1 & 2 → merge → Wave 2: Agents 3, 4 & 5 → merge & final verification).

### Remaining Open Item
- **Date Anchor**: Seed data uses `24/10/2026` as the demo anchor for `verify.js` parity (`verify.js` queries `date=24/10/2026`). Keep `24/10/2026` query parity intact while defaulting new entries cleanly via a single date helper in `lib/store.js`.
