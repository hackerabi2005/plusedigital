# Cycle-2 Multi-Agent Handoff & Contract Registry — Pulse Clinic

> **Protocol**: Append-only registry per `agents/PLAN.md` Section 3. All Cycle-1 entries (`HO-001`–`HO-301`) were completed/superseded prior to Cycle-2 branch `ui-c2-integration`. Agents log new cross-lane contracts and interface freezes below using IDs `C2-HO-001+`.

---

## Wave 1 Contracts (Published by Agent 1 & Agent 2 before Wave 2)

### C2-HO-001 | From: Agent 1 -> To: Agents 3, 4, 5 | Status: RESOLVED
- **Contract Scope**: Canonical Shell Chrome (`lib/shell.js`) + Zero-Patient-Seed Endpoints (`server.js`, `lib/views.js`, `lib/seed.js`, `lib/store.js`)
- **Resolution Details (Wave 1 Complete)**:
  1. **Canonical Shell Chrome & Placeholders (`lib/shell.js`)**:
     - Exported API: `UI_HEAD`, `SIDEBAR_ITEMS`, `resolveActiveKeyFromPath(pathname)`, `renderTopbarHtml()`, `renderSidebarHtml(activeKey)`, `renderClinicChrome(activeKey)`, `normalizeHtml(html, activeKey)`, `renderNotFoundHtml(pathname)`.
     - Supports **both** marker replacement (`<!-- UI_CLINIC_CHROME:active=<key> -->` or `<!-- UI_SHELL_HEADER:active=<key> -->`) **and** automatic normalization of existing `<aside id="dekstopmenu">` + `<nav class="navbar fixed-top">` markup (excluding unauthenticated `/account/login`), stamping `data-shell-chrome="v1"`.
     - Canonical Topbar (56px): `#DesktopNavbarMenuSerachCol` (`#desktopSearch` -> `#dashboardGlobalSearch` + Advanced Search, `#alertsDropdown` + `#newnotificationdata`, `#top-book-appointment`, `#UserdropdownMenuButton` NR monogram badge + `#UserdropdownMenuCard`) + `#MobileNavbarMenuSearchCol` (`#mobilealertsDropdown` + `#newmobilenotificationdata`, `#mobile-book-appointment`, `#UserdropdownMenuButtonMobile` NR monogram + `#UserdropdownMenuCardMobile`) + `#mobSearch` (`#dekstopMenuIcon` hamburger + `#srch-term-mobile` search input).
     - Note for Agent 3 (`Wave 2`): `lib/shell.js` emits an inert hidden `<div id="ipadSearch" aria-hidden="true" style="display:none;"><input type="text" class="searchfield2" id="srch-term-ipad" name="dental" aria-label="Search patients" tabindex="-1"></div>` compatibility shim so legacy `.searchfield2` jQuery autocomplete scripts in the 6 legacy pages do not throw `TypeError: Cannot set properties of null (setting '_renderItem')`. Once `.searchfield2` init JS is stripped by Agent 3, that shim can be removed safely.
     - Uniform 12-item Sidebar (`#dekstopmenu`): `dashboard` (`#menuDashboard`), `calendar` (`#menuCalendar`), `appointments` (`#menuAppointmentList`), `patients` (`#menuSearch`), `lab` (`#menuLab`), `patientconnect` (`#menuPatientConnect`), `reports` (`#menuReports`), `videos` (`#menuVideos`), `social` (`#menuSocial`), `settings` (`#menuSettings`), `profile` (`#menuProfile`), `signout` (`#menuSignOut`). Active route automatically gets `class="active"` and `aria-current="page"`.
  2. **Zero-Patient Seed & Empty States (`lib/seed.js`, `lib/store.js`, `lib/views.js`)**:
     - `createSeedData()` initializes all patient/clinical/transactional collections empty (`patients: []`, `appointments: []`, `checkins: []`, `dentalConditions: []`, `dentalProcedures: []`, `prescriptions: []`, `notes: []`, `clinicalExams: []`, `consultations: []`, `labOrders: []`, `paymentRequests: []`, `communicationsList: []`, `walletTransactions: []`, `supportTickets: []`, `expensesList: []`, `inventoryList: []`, `patientBills: {}`, `patientConditions: {}`, `patientLabs: {}`, `patientFiles: {}`, `patientConsents: {}`, `patientEstimates: {}`, `patientVitals: {}`, `blockedSlots: []`, `walletBalance: 0`) while keeping static clinic config (`doctors`, `locationsList` 1395/1396, `SETTINGS_SCHEMAS`, 18 `videos[]` with `embedUrl: ""`, `SOCIAL_POSTERS`).
     - `resolvePatientId(rawId, defaultFallback = '')` no longer substitutes `'2223997'` or `state.patients[0]`.
     - `POST /api/local-store/clear-patients` wipes patient/clinical/transactional state on demand while preserving clinic configuration catalogs and videos.
     - Empty State Markup: `buildNoPatientSelectedHtml(context)` renders `.ui-empty-state` (`role="status"`) with links to `/home/search` and `/home/index#quickAdd`. `buildTodayAppointmentsHtml` renders `.ui-empty-state` ("No appointments scheduled") when empty, and renders `"Checked In"` status pill + `"Check Out"` action (no duplicate enabled `"Check In"`) when checked in.
     - Dashboard Slots (`buildAppointmentTimingsHtml`): 4 `.ui-slot-filter` buttons now carry `role="tab"`, `id="slotTabAll|Morning|Afternoon|Evening"`, `aria-controls="slotBandsPanel"` controlling `<div id="slotBandsPanel" class="ui-slots-bands" role="tabpanel" aria-labelledby="slotTabAll">` (unclipped flex bands — `.ui-slots-scroll` removed) across `Morning 09:00–12:45`, `Afternoon 13:00–16:45`, `Evening 17:00–20:30` with `.ui-slot-dot` circular legend indicators and live open/booked counts.
     - All `<td>` elements rendered by `lib/views.js` & `server.js` include `data-label="<Header>"` inside `table.ui-responsive-cards` for Agent 2 `< 640px` stacked cards.
     - Zero raw `#RRGGBB` hex literals remain in `server.js` or `lib/*.js` (`ui/tokens.css` variables used everywhere; standalone SVGs resolve tokens dynamically via `views.getTokenColor()`).
  3. **Local Clinical, Consultation & Patient Connect API Contract (`server.js`)**:
     - Patient Detail & Billing (`GET` HTML form/table or JSON when `Accept: application/json`/`?format=json`; `POST` persists via `saveState()` with `esc()`, `400` if invalid/missing `patientId`):
       - `/patient/getclinicalexamination` (`chiefComplaint`, `oralExam`, `diagnosis`, `treatmentPlan`, `notes`)
       - `/patient/getaddprocedure` (`name`, `teeth`, `cost`, `discount`)
       - `/patient/getaddprescription` (`medicine`/`drugName`, `dosage`, `duration`, `instruction`)
       - `/patient/getaddbill`, `/patient/getaddindoorbill`, `/dermatology/getaddbill` (`description`, `total`/`amount`, `paid`, `mode`, returns `{ ok, bill, pending, bills }`)
       - `/home/updatebill` (`billID`/`billId`, `otherAmount`, `deduct`, `amount`, `paid`, `status`, returns `{ ok, patientId, bill, pending }`)
       - `/patient/getpatientnotes` (`note`, `arch`, `title`)
       - `/patient/addpatientlaborder` & `/patient/savepatientlaborder` (writes `state.labOrders` + `state.patientLabs[patientId]`; `/lab/laborders` renders strictly from `state.labOrders`)
       - `/patient/addpatientvitals1` (`bp`, `pulse`, `temp`, `spo2`, `weight`, `height`)
       - `/patient/addpatientfile` & `/patient/addpatientreport` (`title`, `fileName`, `notes`, `mimeType`)
       - `/patient/addpatienttoqueue`, `/home/patientcheckin`, `/home/patientcheckout`, `/home/deletepatientqueue` (check-in/out queue sync via `patientCheckInID` or `patientID`)
       - `/patient/sendmessage` & `/patient/emailconsent` (logs to `communicationsList` & `patientConsents`; `/patient/emailconsent` returns `'true'` plain text for legacy AJAX or `{ ok: true, consent }` for JSON)
       - `/patient/editconsentlist` & `/patient/editotherinformation` & `/patient/updatepatientactive` (`{ ok: true, patientId, active }`)
       - `/patient/getestimate`, `/patient/saveestimate`, `/patient/activateestimate`, `/dental/deleteestimate`
       - `/patient/getpaymentrequests`, `/home/getappointmentdetail`, `/home/quickconsultationpatientdetails`, plus benign 200 HTML for `/patient/getheaingcentreclinicalexamination`, `/patient/gethomeopathyclinicalexamination`
     - Consultation & Arch Notes:
       - `GET/POST /dental/completeconsultation` (`consultationID`, `patientID`, `followupDate` -> updates consultation & linked appointment `status: 'Completed'`, removes from waiting queue, returns `{ ok: true, consultationId, patientId, status: 'Completed', followupDate }`)
       - `GET/POST /dental/patientdentalnotesupper` & `/dental/patientdentalnoteslower` (`patientID`, `consultationID`, `teeth`, `note` -> persists arch-specific notes & findings)
     - Patient Connect (`patientconnect.html`):
       - `GET /api/patientconnect/audience?gender=&locationId=&dateWindow=&ageMin=&ageMax=&patientGroup=&medicalCondition=&lang=` returns `{ ok, count, patients, filters, presets }` (`lang=ta` returns UTF-8 Tamil presets with `fontFamily: 'var(--ui-font-tamil)'`).
       - `GET /patientconnect/templates` returns HTML preset buttons or JSON `{ ok, presets }`.
       - `POST/GET /patientconnect/getbulkpatientcount` returns bare numeric count using the same filter engine across all 7 controls.
       - `POST /patientconnect/sendbulkpatientmessage` filters recipients via the same engine and logs `{ ok: true, sent, audienceCount, audienceIds, lang, filters, message }` into `state.communicationsList`.

### C2-HO-002 | From: Agent 2 -> To: Agents 3, 4, 5 | Status: OPEN
- **Contract Scope**: Canonical CSS Component Classes (`ui/ui.css`, `ui/tokens.css`)
- **Required documentation upon completion**:
  1. Final token list in `ui/tokens.css` (confirming `--ui-dental-*` odontogram tokens).
  2. Exact selector/attribute convention for responsive `< 640px` stacked card tables (e.g. `table.ui-responsive-cards td[data-label]` / `.table-responsive td[data-label]`), empty-state components (`.ui-empty-state`), modal wrappers (`.ui-modal-backdrop[data-ui-modal="open"]`), and `>= 24×24px` table action links / radio/checkbox tap wrappers.

## Wave 2 Contract (Published by Agent 5 Phase A for Agents 3 & 4)

### C2-HO-003 | From: Agent 5 -> To: Agents 3, 4 | Status: OPEN
- **Contract Scope**: Rust `wasm32` `window.pulseWasm` API & Shared UI Flow Helpers (`ui/pulse-wasm.js`, `ui/ui-flows.js`)
- **Required documentation upon completion**:
  1. Exported methods on `window.pulseWasm` (`netAmount`, `pendingBalance`, `scoreMatch`, `rankPatients`, `filterRecords`, `batchInvoiceTotals`, `filterSlotMask`, `summarizeTeethMask`, `wasmReady()`).
  2. Single shared event handlers in `ui/ui-flows.js` & `ui/ui-a11y.js` (drawer toggle, account dropdown, uniform `.ui-modal-backdrop` focus trap/open/close helper `window.uiOpenModal(el)` / `window.uiCloseModal(el)`).
