# Agent 1 — Backend Data Integrity, Patient Scoping, API Parity & Shell Engine

> **Paste-Ready Role Directive**: You are **Agent 1 (Wave 1 — Run in parallel with Agent 2)** of a 5-agent UI/UX overhaul for `c:\Users\Abish\Desktop\REA`. Work ONLY in worktree `..\REA-worktrees\agent-1` on branch `fix/agent-1-backend`, test on isolated port `3101` with `$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_1.json"`, and edit ONLY your owned files below.
> **Confirmed Owner Decisions**: (1) **No brand logo** anywhere in the app; (2) **Light-first clinical mode only**; (3) **Local-first now, hosting-ready later** — keep `api/index.js` and `vercel.json` untouched and compatible (preserve read-only FS graceful fallback in `lib/store.js`, zero hardcoded `localhost` URLs), and expose a clean data-driven `state.videos` catalog + local CRUD API so the owner can paste video embed links later after hosting.

## Mission
Eliminate the highest-impact clinical safety and data-rendering defects in Pulse Clinic's Node.js backend (`server.js`, `lib/seed.js`, `lib/store.js`, `lib/views.js`): stop cross-patient charting leaks where every patient shares Ms. Yalini's dental conditions, procedures, prescriptions, notes, and timeline (`UX-01`); fix the 5.5-hour UTC timezone shift dropping morning appointments off the FullCalendar grid (`UX-02`); fix blank Today's Schedule and unhighlighted Dashboard appointment slots (`UX-04`); make Social posters and Reports return real local data instead of 1×1 blank PNGs and broken HTML catch-alls (`UX-07`); implement all 18 unhandled AJAX endpoints plus real HTTP 404 handling and local Settings CRUD (`UX-11`, `UX-14`); and escape all interpolated HTML to prevent stored XSS.

## Required Reading
Read these files in full before writing any code:
1. `audit/KNOWLEDGE.md` (especially Sections 2, 3, 5: `UX-01`, `UX-02`, `UX-04`, `UX-07`, `UX-11`, `UX-14`)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` (execution order, handoff protocol, worktree rules)
4. `server.js`
5. `lib/seed.js`, `lib/store.js`, `lib/views.js`
6. `verify.js` and `test_local_storage.js` (to preserve all 42 parity checks and persistence assertions)
7. Baseline screenshots for your defects: `audit/screens/before/patient-detail-other-1440.png`, `audit/screens/before/consultation-other-1440.png`, `audit/screens/before/calendar-1440.png`, `audit/screens/before/dashboard-1440.png`, `audit/screens/before/reports-1440.png`, `audit/screens/before/social-1440.png`, `audit/screens/before/unknown-top-1440.png`.

## Owned Files
You may ONLY create or edit:
- `server.js`
- `lib/seed.js`
- `lib/store.js`
- `lib/views.js`
- `lib/shell.js` *(new helper module for canonical HTML head injection, 404 page rendering, and stripping duplicate/dead stylesheet tags)*
- `audit/agent-1-findings.md`
- `audit/agent-1-verification.md`
- `agents/HANDOFF.md` *(append-only contract notes & handoff requests)*

Do NOT edit `ui/*`, `cleaned-pages/*`, `cleaned-partials/*`, `captured-public-assets/*`, `verify.js`, or `test_local_storage.js`. If another lane needs a matching change, log it in `agents/HANDOFF.md`.

## Concrete Tasks
1. **Fix Patient Scoping Across All Clinical Records (`UX-01`)**:
   - In `lib/seed.js`, clean malformed seed fields: trim leading space in `" Vaiyapuri Nagar,Kurumbpalayam"`, normalize `"Band lane, ooty"` → `"Band Lane, Ooty"`, remove double space in `"Ms.  Yalini"`, fix `Mr. Revathi` (`gender: '2'` → `title: 'Ms.'`), align appointment `900102`/`900103` `locationId` (`1396` for Ooty) and mobile numbers with `state.patients`.
   - Add `patientId` to every item in `state.dentalConditions`, `state.dentalProcedures`, `state.prescriptions`, `state.notes` (keeping top-level arrays so `test_local_storage.js` and existing `local_clinic_store.json` files stay backward-compatible! Default legacy items without `patientId` to `'2223997'` on load in `lib/store.js`). Seed at least one sample bill in `state.patientBills['2223997']` and one medical condition in `state.patientConditions['2223997']` so Patient Detail is consistent.
   - Update `server.js` endpoints (`/dental/getdentalconditions`, `/dental/patientdentaldetailconditions`, `/dental/getteethimage`, `/dental/addprocedure`, `/dental/addprescription`, `/dental/procedures`, `/dental/prescriptionremedies`, `/dental/billing`, `/dental/previewandprint`, `/patient/savepatientnote`, `/patient/gettimelineview`, `/patient/gettimelinesmsview`, `/patient/gettableview`, `/patient/getbillinginformation`, `/patient/getpatientinformation`, `/patient/getpersonalinformation`, `/patient/getcontactdetail`, `/patient/getotherinformation`) to read `patientid`/`patientId` from query/body and filter/store strictly per patient.
   - Replace fragile regex replacement in `lib/views.js:customizePatientPage` so `/patient/detail?patientid=2223851` renders **`Mr. Abrahamthomas`**, file `#7240`, avatar **`A`**, mobile **`9842210451`**, and **only** Mr. Abrahamthomas's timeline, billing, medical conditions, and demographics (never Ms. Yalini's SMS or `223997`).
2. **Fix FullCalendar Timezone Shift (`UX-02`)**:
   - In `server.js:372-383` (`/calendar/getdiaryevents` and `/calendar/getdiarysummary`), format `start` and `end` as timezone-free local ISO strings (`YYYY-MM-DDTHH:mm:ss`) instead of `.toISOString()` UTC so `11:30 AM`, `02:15 PM`, and `04:00 PM` render at exact clinic wall-clock times in FullCalendar and Ms. Yalini's `11:30 AM` appointment is no longer pushed off-grid to `06:00`.
3. **Fix Dashboard Today's Schedule, Check-Ins & Appointment Slot Matrix (`UX-04`)**:
   - In `lib/views.js:buildTodayAppointmentsHtml`, stop relying on a non-existent `<div class="card-header...</table>` regex match in `todayappointments.html`. Render a complete, escaped Scheduled Appointments table (with time, patient link, treatment, mobile, status chip, Check-In button, Consult link) and inject it cleanly alongside the cancellation/message modals, plus an empty state when 0 appointments exist.
   - In `lib/views.js:buildAppointmentTimingsHtml`, normalize all slot links so unbooked slots have `NoAppointment` (not `bookedAppointment`) and booked slots for the selected `date` have `HasAppointment` + `data-booked="true"` + patient tooltip hint, with `tabular-nums` alignment.
   - Update `/home/todaycheckins` (`server.js:261-264`) to use escaped HTML, HTMX partial swap (`hx-target="#todayCheckin"` instead of `location.reload()`), and a clean empty state.
   - Render dynamic live `state.patients` into `/home/getrecentactivity` and `/home/search` (or expose `/api/patients` JSON for live search hydration) so newly added patients appear immediately without stale static rows.
4. **Fix Social Posters & Reports Engine (`UX-07`)**:
   - In `server.js:180-183`, extend local SVG poster interception to cover `/uploads/imagecategories/` (matching `social.html`'s 23 poster URLs) so every social card renders a crisp, category-themed local clinic SVG poster instead of falling through to the 68-byte 1×1 PNG placeholder.
   - Add `/report/patientreportresult` and `/report/patientreportresult1` in `server.js` BEFORE the `/report/*` fallback (`server.js:505`), returning real DataTables-compatible JSON (`{ draw, recordsTotal, recordsFiltered, data }`) filtered from `state.patients` by `Gender`, `FileLocation`, `patient` status, date range, and search query, plus `/report/export.csv` for local CSV download.
   - Add support for `Appointment`, `Billing`, and `Lab` report modules on `/report/*` instead of returning `report_patient.html` for everything.
   - Add a lean, data-driven `state.videos` collection in `lib/seed.js` (16–20 core dental education topics with `{ id, title, category, summary, duration, embedUrl: '' }` — `embedUrl` empty by default so zero external requests happen locally, ready for the owner to add embed links when hosted) plus `GET /api/videos`, `POST /home/videos/save`, and `POST /home/videos/delete` endpoints (and update `/home/getvideos` to render from `state.videos` instead of the 725 KB static partial).
5. **Implement All 18 Unhandled AJAX Endpoints, Settings CRUD, Profile Views & Real HTTP 404 (`UX-11`, `UX-14`)**:
   - Explicitly implement handlers (with disk persistence via `saveState()`) for all 18 unhandled routes found in `audit/KNOWLEDGE.md`:
     - `/calendar/blockevent` (persist blocked slots in `state.blockedSlots` and return them in `getdiaryevents`)
     - `/calendar/getappointmenttimingscalendar`, `/calendar/patientnameautocomplete`
     - `/home/checkduplicatefilenumber`, `/home/getappointmentnotification`, `/home/getdeativatepatients` (and `/patient/deactivate` + `/patient/activate` toggling `patient.active`)
     - `/home/getinstafees`, `/home/getpatientpendingbill`, `/home/getusernameandpassword`, `/home/enablepayment` (return clean local JSON/status instead of falling into `settings.html`)
     - `/lab/checkduplicatelab` + `/lab/updatelaborderstatus` + actual persistence in `/lab/addlab` (`state.suppliersList` / `state.labs`)
     - `/patient/addpatientmedicalconditionspk`, `/patient/editpersonalinformationpk`, `/patient/editcontactdetailpk`, `/patient/editotherinformationpk` (persist edits onto `state.patients` and `state.patientConditions[pid]`)
     - `/patientconnect/addcredit` (persist local SMS wallet credit & transaction log in `state.walletBalance` & `state.walletTransactions`, and append bulk sends in `/patientconnect/sendbulkpatientmessage` to `state.communicationsList`)
     - `/social/showimages` (return filtered local poster list JSON/HTML)
     - `/home/submitsupport` (persist local clinic support/issue log in `state.supportTickets`)
   - Add `POST /settings/:key/add` and `POST /settings/:key/delete` endpoints and render clean inline Add + Delete controls on `lib/views.js:renderSettingsSubPage` (using HTMX swap instead of `location.reload()`), fixing the duplicate `<h1>` bug (`UX-12` — replace the page's outer `<h1>` or emit `<h2>` cleanly).
   - Add real local sub-views for Profile tiles (`/home/usage`, `/home/expenses`, `/inventory/index`, `/home/profile`) showing live local clinic metrics, local backup/export/import/reset controls, and inventory/expense lists instead of silently dumping users onto `settings.html`.
   - Replace `server.js:506-508` silent catch-alls with a proper **HTTP 404 HTML page** (valid `<html lang="en">`, `<title>`, single `<h1>`, `<main>`, link back to Dashboard) for unknown page routes and HTTP 404 JSON `{ error: 'Not found' }` for unknown `/api/*` routes.
6. **XSS Escaping, Dynamic Date Helper & Shell Normalization (`UX-10`, `UX-14`)**:
   - Audit every template string in `server.js` and `lib/views.js` and wrap all dynamic user/record fields with `esc()` (`store.escapeHtml`).
   - Add a `lib/store.js` helper `getClinicTodayDDMMYYYY()` (returning local today or configurable `CLINIC_DEMO_DATE` while keeping `24/10/2026` seed compatibility for `verify.js`).
   - Create `lib/shell.js` to normalize HTML sent by `sendHtml`: strip dead `http://html5shim.googlecode.com/...` conditional tags and legacy `/Content/ui/(shell|components|page-.*).css` duplicate links at serve time if still present, and ensure `UI_HEAD` loads cleanly on every HTML response.
   - Replace every `hx-on::after-request="location.reload()"` in `server.js` and `lib/views.js` with targeted HTMX partial refreshes + `window.uiNotify(...)`.

## Method
1. Work strictly in your dedicated worktree (`..\REA-worktrees\agent-1`, branch `fix/agent-1-backend`).
2. Before modifying any code, write `audit/agent-1-findings.md` listing every backend finding you verified using the Finding Format below.
3. Make **one atomic commit per logical fix** (e.g., `fix(patient): scope clinical records and timeline by patientId`, `fix(calendar): emit local ISO timestamps without UTC shift`, `fix(dashboard): render live Today's Schedule and booked slot matrix`, etc.).
4. After coding, start your local server on isolated port `3101` with an isolated store:
   ```powershell
   $env:PORT='3101'; $env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_1.json"; node server.js
   ```
5. Run `BASE_URL=http://localhost:3101 node verify.js`, `node test_local_storage.js`, and `node audit/tools/capture.js http://localhost:3101 audit/screens/after-agent-1`. Inspect your screenshots and `metrics.json` to prove every fix visually and programmatically.
6. Document all new/updated endpoints and payload contracts in `agents/HANDOFF.md` for Agents 3, 4, and 5.

## Finding Format
Use this exact pipe-delimited table format in `audit/agent-1-findings.md`:
`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

## Definition of Done
- `npm run verify` (`BASE_URL=http://localhost:3101 node verify.js`) passes **42/42**.
- `node test_local_storage.js` passes with exit code 0.
- Opening `/patient/detail?patientid=2223851` and `/dental/consultation?patientid=2223851` shows **0** occurrences of `"Yalini"`, `"7548801024"`, or `"223997"`, and shows Mr. Abrahamthomas's own records.
- `/calendar/getdiaryevents` returns `11:30`, `14:15`, and `16:00` local ISO timestamps, and all 3 seed appointments render at those exact times on `calendar-1440.png`.
- `/home/todayappointments` renders all scheduled appointments (non-empty table); `/home/getappointmenttimings?date=24/10/2026` marks `11:30 AM` and `04:00 PM` with `HasAppointment` and open slots with `NoAppointment`.
- All 23 Social poster image URLs return `image/svg+xml` (>500 bytes, 0 1×1 PNG placeholders).
- `/report/patientreportresult` returns valid DataTables JSON with filtered rows from `state.patients`.
- All 18 previously unhandled AJAX endpoints return intentional, persisted responses; `/nope` and `/home/doesnotexist` return **HTTP 404** with accessible HTML (0 Axe violations).
- Zero unescaped user input interpolations in `server.js` and `lib/views.js`; zero `location.reload()` in server-rendered partials.
- `api/index.js` and `vercel.json` remain untouched and `node -e "require('./api/index.js')"` loads with zero errors; `lib/store.js` still handles read-only filesystem gracefully.

## Deliverables
- `audit/agent-1-findings.md` (written before coding)
- `audit/agent-1-verification.md` (written after coding, with before/after API outputs, test logs, and screenshot paths from `audit/screens/before/` vs `audit/screens/after-agent-1/`)
- Contract summary appended to `agents/HANDOFF.md`

## Local-First Rule
Make zero external network calls, CDN links, font downloads, telemetry beacons, or file uploads. All persistence stays in `local_clinic_store.json` (or `CLINIC_STORE_PATH`) on this machine.
