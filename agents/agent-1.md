# Agent 1 — Zero-Patient Seed, Full Local Clinical APIs & Shared Shell Chrome

> **Branch**: `fix/c2-agent-1-backend` | **Worktree**: `..\REA-worktrees-c2\agent-1` | **Wave**: 1 | **Test Port**: `3111`

---

## 1. Mission

Eliminate all preloaded sample patient data (`Ms. Yalini` / `2223997`, appointments, bills, labs, and communications) from the store and backend views (`P0-02`, `P2-15`), close all 26+ real clinical HTTP-404 endpoints so every Patient Detail action, Consultation action (`Complete Consultation`, `Upper/Lower Notes`), and Patient Connect demographic filter persists cleanly on-device (`P0-01`, `P0-09`), fix the critical `role="tablist"` Axe regression in `lib/views.js:152-156` (`P0-03`), eradicate all `70` raw hex colors across `lib/` and `server.js` (`P1-12`), and publish one canonical SSR shell header/sidebar injector in `lib/shell.js` (`P0-04`, `P0-05`) so downstream Waves 2–3 unify all 15 authenticated pages onto a single lean, local-first workstation.

---

## 2. Required Reading (Read Before Editing)

1. `audit/KNOWLEDGE.md` (especially `P0-01`, `P0-02`, `P0-03`, `P0-04`, `P0-09`, `P1-12`, `P2-15`, Sections 2–3)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` & `agents/HANDOFF.md` (`C2-HO-001`)
4. `server.js` (1,381 lines)
5. `lib/seed.js`, `lib/store.js`, `lib/shell.js`, `lib/views.js`
6. `local_clinic_store.json`
7. Read-only reference: `api/index.js`, `vercel.json`, `ROUTES.md`, `API_MAP.md`, `cleaned-pages/patient_detail.html` (lines 2450–4440), `cleaned-partials/dc_section1.html` (lines 975–1060), `cleaned-pages/patientconnect.html` (filters section)

---

## 3. Owned Files (Exclusive Write Set)

- `server.js`
- `lib/seed.js`
- `lib/store.js`
- `lib/shell.js`
- `lib/views.js`
- `local_clinic_store.json`
- `audit/agent-1-findings.md` (created before coding)
- `audit/agent-1-verification.md` (created after verification)
- `agents/HANDOFF.md` (append ONLY under Agent 1 / `C2-HO-001` resolution)

> **Strictly DO NOT touch**: `ui/*`, `cleaned-pages/*`, `cleaned-partials/*`, `captured-public-assets/*`, `ASSETS.json`, `verify.js`, `test_local_storage.js`, `api/index.js`, `vercel.json`.

---

## 4. Concrete Tasks

1. **Purge All Sample Patient Data (`P0-02`, `P2-15`)**:
   - In `lib/seed.js`, clear `patients: []`, `appointments: []`, `checkins: []`, `dentalConditions: []`, `dentalProcedures: []`, `prescriptions: []`, `notes: []`, `patientBills: {}`, `patientConditions: {}`, `patientLabs: {}`, `labOrders: []`, `patientFiles: {}`, `patientConsents: {}`, `patientEstimates: {}`, `patientVitals: {}`, `blockedSlots: []`, `communicationsList: []`, `walletTransactions: []`, `supportTickets: []`, `expensesList: []`, `inventoryList: []`.
   - **Retain ONLY static clinic configuration metadata**: `doctors` (`Dr. Naveena Ramnath`), `locations` (`1395` Vaiyapuri Nagar, Kurumbpalayam & `1396` Band Lane, Ooty), master settings catalogs (`SETTINGS_SCHEMAS` / reference clinical lists), `videos[]` (18 educational topics with empty `embedUrl`), and `SOCIAL_POSTERS` templates.
   - Regenerate committed `local_clinic_store.json` from the empty seed (**0 patients, 0 appointments, 0 bills**; **DO NOT** add any "Load Demo Data" button or demo seed endpoint).
   - Remove legacy ID fallback `'2223997'` in `lib/store.js`, `lib/views.js`, and `server.js`: when `?patientid=` is missing or unknown, `customizePatientPage()` / clinical helpers must never substitute a phantom patient — render an explicit guided Empty State (e.g., `"No patient selected"` + link to `/home/search` or Quick Add).
   - Add a `POST /api/local-store/clear-patients` (or extend `/api/local-store/reset`) that wipes all patient/clinical/transactional collections while keeping doctors, locations, settings catalogs, videos, and clinic preferences intact.

2. **Fix Dashboard Slot ARIA Regression & Enhance Slot Bands (`P0-03`, `P0-09`)**:
   - In `lib/views.js:152-156` (`buildAppointmentTimingsHtml`), add `role="tab"` + `id` + `aria-controls` on all 4 `.ui-slot-filter` buttons inside `<div class="ui-slots-filters" role="tablist">`, fixing all 5 critical Axe errors (`aria-allowed-attr` ×4, `aria-required-children` ×1) across `dashboard@360/768/1440`.
   - Ensure slot status rendering distinguishes open vs booked slots with explicit `.ui-slot-legend` text labels (never checkbox-styled squares) and emits visible Morning (`09:00–12:45`), Afternoon (`13:00–16:45`), and Evening (`17:00–20:30`) slot section counts cleanly without relying on a clipped nested scrollbox (`P0-09`).
   - In `buildTodayAppointmentsHtml`, render `"Checked In"` badge & action `Consult` / `Check Out` cleanly for checked-in/in-chair appointments instead of showing a duplicate enabled `"Check In"` button (`P0-09`); when `0` appointments exist for the day, render a clean `.ui-empty-state` card (`"No appointments scheduled"` + Quick-Book trigger).

3. **Implement All Unhandled Local Clinical & Operations Endpoints (`P0-01`, `P0-09`)**:
   Implement real local-store handlers (persisting via `store.save()` + HTML-escaped via `esc()`) for every genuine endpoint discovered in `check_all_buttons.js`:
   - **Patient Detail In-Context Actions (`patient_detail.html`)**:
     - `GET/POST /patient/getclinicalexamination` (read/save exam findings, chief complaint, vitals snapshot for `patientId`)
     - `GET/POST /patient/getaddprocedure` (list catalog procedures & save `state.dentalProcedures[]`)
     - `GET/POST /patient/getaddprescription` (list medicine catalog & save `state.prescriptions[]`)
     - `GET/POST /patient/getaddbill` & `GET/POST /patient/getaddindoorbill` & `POST /home/updatebill` (add/adjust bills into `state.patientBills[patientId]`, live pending recomputation)
     - `GET/POST /patient/getpatientnotes` (add clinical notes into `state.notes[]`)
     - `GET/POST /patient/addpatientlaborder` & `POST /patient/savepatientlaborder` (create lab order linked to `patientId` & `state.labOrders`)
     - `POST /patient/addpatientvitals1` (`state.patientVitals[patientId]`)
     - `POST /patient/addpatientfile` & `POST /patient/addpatientreport` (`state.patientFiles[patientId]` local metadata)
     - `POST /patient/addpatienttoqueue` (`state.checkins[]` check-in queue)
     - `POST /patient/sendmessage` & `POST /patient/emailconsent` (log local SMS/email message into `state.communicationsList` & consent timestamp into `state.patientConsents[patientId]`)
     - `POST /patient/editconsentlist` & `POST /patient/editotherinformation` (update patient consent flags / clinical metadata)
     - `POST /patient/updatepatientactive` (toggle `active` boolean)
     - `GET/POST /patient/activateestimate` & `POST /dental/deleteestimate` (manage `state.patientEstimates[patientId]`)
     - `GET /patient/getpaymentrequests` & `GET /home/getappointmentdetail` & `GET /home/quickconsultationpatientdetails` (return real local data or clean empty HTML — zero 404s!)
     - *(Note: treat non-dental legacy stubs `getheaingcentreclinicalexamination` / `gethomeopathyclinicalexamination` by either removing them in Agent 3 or returning benign empty HTML if probed.)*
   - **Dental Consultation (`dental_consultation.html` & `dc_section1.html`)**:
     - `GET/POST /dental/completeconsultation` (mark active consultation status `"Completed"`, update linked appointment if any, return `{ ok: true, consultationId, status: 'Completed' }`)
     - `GET/POST /dental/patientdentalnotesupper` & `GET/POST /dental/patientdentalnoteslower` (persist arch-specific upper/lower notes by `patientId` + `consultationId` into `state.dentalConditions[]` / `state.notes[]`)
   - **Patient Connect Demographic Filters & Tamil Templates (`P0-09`)**:
     - Update `/patientconnect/sendbulkpatientmessage` and add `GET /api/patientconnect/audience` filtering across ALL visible UI controls: `gender`, `locationId`, `dateWindow` (`all`, `30d`, `90d`, `365d`), `ageMin`/`ageMax`, `patientGroup`, `medicalCondition`, and localized `Tamil` (`lang=ta`) clinic message presets rendered cleanly in `Noto Sans Tamil`.

4. **Shared Canonical Shell Chrome Injector (`P0-04`, `P0-05`)**:
   - Extend `lib/shell.js` to provide a canonical server-side shell marker/injector (e.g., replacing `<!-- UI_CLINIC_CHROME:active=<key> -->` OR normalizing `#headerIcons` + `#dekstopmenu` across HTML responses) emitting:
     - Single accessible top bar (`56px`): `#dekstopMenuIcon` button, unified `#desktopSearch` (`Ctrl+K` live WASM search) + `#mobSearch` mobile search bar (visible on `< 768px` across **ALL 15 authenticated pages**, fixing the blank header bar on the 9 clean pages!), `#alertsDropdown` bell, `#top-book-appointment` quick-book button, and `#UserdropdownMenuButton` **`NR` monogram badge** (never a cartoon doctor PNG or brand logo!).
     - Uniform 12-item sidebar (`#dekstopmenu`): Dashboard, Calendar, Appointments, Patients (`#menuSearch`), Laboratory, Patient Connect, Reports, Patient Guides, Clinic Posters, Settings, Account & Backup (`#menuProfile`), Sign Out (`#menuSignOut`).
   - Replace `renderNotFoundHtml` & `lib/views.js` & `server.js` raw hexes (**70 occurrences**: `lib/views.js` 49, `lib/shell.js` 17, `server.js` 4) with `var(--ui-*)` CSS custom properties or `.ui-*` classes (`0` hexes outside SVG artwork fills if tokenized cleanly via CSS variables!). Note: in `generateSocialImageSvg()`, use parameterized palette objects or SVG CSS variables / document cleanly why standalone SVG export files embed resolved hex colors on download! (Browser-rendered inline HTML/CSS in `lib/` MUST have `0` raw hexes!)
   - Add `data-label="..."` attributes to every `<td>` emitted by `lib/views.js` (`buildTodayAppointmentsHtml`, `buildReportModuleHtml`, `renderSettingsSubPage`, timeline/table views, etc.) so Agent 2's `< 640px` stacked card CSS styles server-rendered tables seamlessly.

---

## 5. Method & Verification

1. Create isolated worktree:
   ```powershell
   git worktree add -b fix/c2-agent-1-backend ..\REA-worktrees-c2\agent-1 ui-c2-integration
   ```
2. Audit files first and write `audit/agent-1-findings.md` using the Finding Format below.
3. Make one atomic commit per logical change (e.g. seed purge, slot ARIA + empty states, patient/consultation endpoints, Patient Connect filters, shell chrome + hex cleanup).
4. Update `agents/HANDOFF.md` `C2-HO-001` with exact routes, payload shapes, and shell chrome marker contract for Agents 3, 4, and 5.
5. Run verification against an isolated port `3111` & `$env:CLINIC_STORE_PATH = "$env:TEMP\pulse_c2_agent1.json"`:
   - Boot with missing store file -> confirm `GET /api/local-store` has `patients.length === 0`, `appointments.length === 0`, `0` sample names (`Yalini`, `2223997`, etc.).
   - Write & run an automated Agent 1 API contract script checking all 26+ new endpoints (`POST`/`GET` roundtrip, cross-patient isolation across two created test patients, XSS escaping on `<script>alert(1)</script>`, CSV RFC-4180 export, Patient Connect filters + Tamil template, empty-state HTML responses).
   - Confirm `git grep` shows `0` raw hex literals in `lib/shell.js`, non-SVG HTML in `lib/views.js`, and `server.js`.
   - Confirm `node -e "const h=require('./api/index.js'); console.log(typeof h)"` outputs `function`.
   - Capture screenshots via `audit/tools/capture.js http://127.0.0.1:3111 audit/screens/after-agent-1` and confirm `dashboard@360/768/1440` Axe violations drop from `5` to `0` (`role="tab"` fix) and `0` console/page/external errors.
6. Write `audit/agent-1-verification.md` with before vs. after proof.

---

## 6. Finding Format (`audit/agent-1-findings.md`)

Use a Markdown table with exact columns:
`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

---

## 7. Definition of Done

- `local_clinic_store.json` and fresh `seed.createSeedData()` contain **0 patients, 0 appointments, 0 bills, 0 clinical records** (`0` hits for `2223997` or `Yalini`). No Demo Data button exists anywhere.
- All 26+ active clinical/API endpoints return HTTP 200 with atomic disk persistence and escaped HTML (`esc()`); `/api/doesnotexist` and `/doesnotexist` still return HTTP 404.
- `dashboard@360`, `dashboard@768`, `dashboard@1440` report **`0` Axe violations** (`aria-allowed-attr` / `aria-required-children` cleared in `lib/views.js`).
- Zero raw hex colors in HTML emitted by `server.js`, `lib/shell.js`, and `lib/views.js`.
- `lib/shell.js` provides a single canonical topbar (`#dekstopMenuIcon`, `#desktopSearch`, `#mobSearch`, bell, quickbook, `NR` avatar) + 12-item sidebar marker documented in `agents/HANDOFF.md`.
- `api/index.js` loads cleanly (`typeof === 'function'`) with zero external requests.

---

## 8. Deliverables

1. `audit/agent-1-findings.md` (written before coding)
2. Atomic commits on branch `fix/c2-agent-1-backend`
3. Resolved `C2-HO-001` contract in `agents/HANDOFF.md`
4. `audit/agent-1-verification.md` (with before/after screenshots & API test transcript)

---

## 9. Local-First Rule

Zero external HTTP requests, CDNs, remote fonts, third-party APIs, or telemetry uploads in server responses or seed data. All persistence uses local disk JSON (`lib/store.js`) with read-only FS `/tmp` fallback preserved.
