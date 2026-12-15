# Dentagram — QA, Real-Time Sync & Clinical Safety Handoff Add-On

> **Companion to:** `HANDOFF.md` (and git-ignored local credentials in `HANDOFF_CREDENTIALS.local.md`)  
> **Session Date:** `2026-12-10` (IST)  
> **Starting Live Version:** `3c4ec8e3-3e1c-4576-bdb3-b3eec12a6774`  
> **Final Live Version:** `e0cea37b-5fcc-43f9-a1e9-d5061dcb1399` (intermediate Pass 1 deploy: `75c14601-3c98-4b17-9569-05883c18edbf`)  
> **New D1 Migration Applied (Local & Remote):** `migrations/0005_bill_payments.sql`

---

## 1. Executive Summary of What Happened

The user reported two critical production issues on `https://pulse-digital-clinic.pulse-clinic-in.workers.dev`:
1. **Wrong values** displayed across KPIs, money totals, appointment counts, dates, and statuses.
2. **Stale UI** — values did not update in real time after actions (requiring manual reloads or staying wrong after Back navigation).

We executed a full 4-phase engineering & QA cycle (Recon -> Live Browser Reproduction -> Root-Cause Fixes -> Local/Remote Migration, Deploy & Live Re-Verification), followed by a second deep-recheck pass covering 10 additional clinical safety and clinic-day workflow gaps. **All 22 confirmed issues are fixed, covered by automated regression tests (`16/16` security+E2E + `7/7` WASM), deployed live, and verified on production with 0 console errors and 0 unexpected failed requests.**

---

## 2. Complete Bug Ledger (22 Confirmed Fixes)

### Pass 1 — Real-Time Sync, IST Timezone, Payment CRUD & Caching (`75c14601-3c98-4b17-9569-05883c18edbf`)

| ID | Severity | Area | Root Cause | Fix (Files + Functions) |
|---|---|---|---|---|
| **BUG-01** | Critical | Dashboard KPIs (`/home/index`) | KPI strip was SSR-only with zero client refetch or sync mechanism | `src/db.js` (`loadDashboardKpisOnly`), `src/worker.js` (`GET /api/dashboard/kpis`, `GET /home/kpis`), `ui/ui-flows.js` (`dentagramSync`, `refreshDashboardKpis`), `cleaned-pages/home_index.html` |
| **BUG-02** | Critical | Timezone (UTC vs IST) | Cloudflare Workers run UTC; `getClinicTodayDDMMYYYY` used UTC `new Date()`, causing 5.5h lag after midnight IST | `lib/store.js` (`CLINIC_TIMEZONE = 'Asia/Kolkata'`, `getClinicDateParts`, `getClinicTodayDDMMYYYY`, `getClinicTime12h`, `getClinicDateTimeDisplay`), `src/worker.js`, `cleaned-pages/home_index.html` |
| **BUG-03** | Critical | Today's Appointments vs `.todaysSchedule` | `/home/getnotificationcount` and `buildTodayAppointmentsHtml` counted/rendered all dates instead of today IST | `src/worker.js` (`/home/getnotificationcount`, `/home/todayappointments`), `lib/views.js` (`buildTodayAppointmentsHtml`) |
| **BUG-04** | Critical | Payment Ledger & CRUD | Only aggregate `patient_bills.paid` existed; paying old bills didn't credit `Today's collected`; no edit/delete payment or delete invoice UI | `migrations/0005_bill_payments.sql`, `src/db.js` (`buildFinancialSummaryStmt`, `attachPaymentsToBills`), `src/mutations.js` (`addBillPayment`, `editBillPayment`, `deleteBillPayment`, `deleteBill`, `recomputeBillFromPayments`), `src/worker.js`, `lib/views.js` (`buildBillPanelHtml`), `cleaned-pages/patient_detail.html` |
| **BUG-05** | Critical | Decimal Currency (`₹12,34,567.50`) | Bill inputs lacked `step="0.01"`; `formatINR` & `pulseWasm.pendingBalance` truncated paise via integer rounding | `lib/store.js` (`roundCurrency`, `formatINR`), `ui/pulse-wasm.js` (`pendingBalance`, `batchInvoiceTotals` in paise with i32 overflow fallback), `lib/views.js` |
| **BUG-06** | High | Auth Caching, bfcache & Multi-Tenant LocalStorage | Partials returned `Cache-Control: no-cache` without `no-store, private`; `localStorage` snapshot wasn't tenant-scoped or cleared on logout; no `pageshow` refetch | `src/worker.js` (`sendStaticPartial`, `sendPartialHtml`, `sendPlain`, `sendRawJson`, `finish`), `ui/ui-flows.js` (`clearStaleTenantSnapshots`, `dentagramSync`), `lib/shell.js` |
| **BUG-07** | High | Patient Overview Crash | `cleaned-pages/patient_detail.html` referenced undefined `btnBoard`/`btnTable` instead of `boardBtn`/`tableBtn` | `cleaned-pages/patient_detail.html` |
| **BUG-08** | High | Patient Detail Stale Refresh & Delete | Refresh reused cached `currentPatient`; Edit Info lacked branch/full fields; no `Delete Patient` route | `src/db.js` (`deletePatient`), `src/worker.js` (`POST /patient/delete`), `cleaned-pages/patient_detail.html` (`openFullEditPatientModal`, `deleteCurrentPatient`) |
| **BUG-09** | High | Branch Filtering (Dashboard & Reports) | Dashboard and Appointment/Billing reports lacked `locationId` filtering | `src/db.js` (`normalizeBranchFilter`, `loadDashboardHomeState`, `loadDashboardKpisOnly`), `src/worker.js`, `cleaned-pages/home_index.html`, `cleaned-pages/reports.html` |
| **BUG-10** | High | Recent Activity Counter | `GetRecentActivity()` counted rendered `<tr>` rows (capped at 12, stuck on empty placeholder row) | `src/worker.js` (`X-Active-Patients-Count`), `lib/views.js` (`data-active-count`), `cleaned-pages/home_index.html` |
| **BUG-11** | Med | Double-Submit Duplicates | Rapid double-clicks could submit duplicate POST mutations | `ui/ui-flows.js` (global HTMX `POST` lock), `lib/views.js` (`renderClinicalPanelHtml`, `hx-disabled-elt`) |
| **BUG-12** | Med | Profile/Branch Rename, Expenses & Timeline ID | Profile edits didn't propagate to appointments/patients; 3+ branches truncated; `#expenseTotalBadge` stale; timeline showed raw `INV-1796...` | `src/db.js` (`updateDoctorProfile`), `src/worker.js` (`buildBranchesFromProfileBody`, `/expense/add` OOB), `lib/views.js`, `cleaned-pages/social.html` |

### Pass 2 — Clinical Safety, Slot Intelligence & Clinic QA Polish (`e0cea37b-5fcc-43f9-a1e9-d5061dcb1399`)

| ID | Severity | Area | Root Cause | Fix (Files + Functions) |
|---|---|---|---|---|
| **BUG-13** | High | Completed/Cancelled Row Buttons | Completed/Cancelled rows still rendered `Check In` / `Cancel` buttons | `lib/views.js` (`buildTodayAppointmentsHtml`), `cleaned-pages/appointment_list.html` |
| **BUG-14** | High | Prescription Allergy Safety | No warning when prescribing cross-reactive drugs (e.g. Amoxicillin for Penicillin allergy); Rx routes didn't load `patient_conditions` | `lib/views.js` (`getPatientAllergyAlertList`, `buildRxAllergyHelperHtml`), `src/worker.js` (added `'patient_conditions'` to `/patient/getaddprescription` & `/dental/prescriptionremedies`), `ui/ui-flows.js` (`wireRxAllergyCheck`) |
| **BUG-15** | High | Patient Connect Wallet & First-Paint | `#pcAddCreditBtn` stayed enabled while `Coming soon`; initial render flashed `0` / `"Sample Patient"` | `cleaned-pages/patientconnect.html` |
| **BUG-16** | High | Deactivated Patients in Active Queue | `appointments` & `checkins` KPI queries did not exclude `patients.active = 0` | `src/db.js` (`loadDashboardKpisOnly`, `loadDashboardHomeState`), `src/worker.js` (`/home/todayappointments`, `/home/todaycheckins`, `/home/getnotificationcount`, `/home/getpatientcheckincount`) |
| **BUG-17** | High | Patient Files Metadata Disclosure | Only metadata was stored in `patient_files` without a persistent notice banner | `lib/views.js` (`buildFileReportPanelHtml` — `Reference Log Only` banner) |
| **BUG-18** | Med | Deactivated Patient Button Flip | `patient_detail.html` hardcoded `Deactivate Patient` in SSR, flipping after JS loaded | `lib/views.js` (`hydratePatientDetail` SSR label + button class) |
| **BUG-19** | Med | IST Past Slots & `Book Next Slot` | Past today slots stayed clickable; `Book Next Slot` didn't select next free IST slot | `lib/store.js` (`getClinicNowMinutes`), `lib/views.js` (`buildAppointmentTimingsHtml` `.is-past` + `data-next-open-slot`), `cleaned-pages/home_index.html`, `ui/ui.css` |
| **BUG-20** | Med | Leftover Demo Names in Settings | `SETTINGS_NAME_PLACEHOLDERS` contained `'e.g. Dr. Priya Nair'` and `'e.g. Apex Dental Craft Lab'` | `lib/views.js` (`SETTINGS_NAME_PLACEHOLDERS`) |
| **BUG-21** | Med | Print Summary & A4 Print CSS | Missing IST date, clinic address, and `@media print` chrome hiding | `lib/views.js` (`buildPreviewAndPrintHtml`), `ui/ui.css` (`@media print`) |
| **BUG-22** | Med | Ambiguous `DD/MM/YYYY` Clinical Dates | Clinical exam, notes, vitals, files, comms, and `dcHeaderAdded` showed `10/12/2026` | `lib/views.js`, `cleaned-pages/dental_consultation.html` (`formatDisplayDate` -> `10 Dec 2026`) |

---

## 3. Value Source Map (Single Source of Truth)

| Displayed Metric | D1 Query / Source | Route / Template | Real-Time Update Mechanism |
|---|---|---|---|
| **Active patients** | `COUNT(*)` on `patients` (`tenant_id`, `active = 1`, optional `location_id`) | `GET /home/index`, `GET /api/dashboard/kpis`, `GET /home/getrecentactivity` | `dentagramSync` -> `refreshDashboardKpis()` + `X-Active-Patients-Count` / `data-active-count` |
| **Today's appointments & `.todaysSchedule`** | `COUNT(*)` on `appointments` (`tenant_id`, `date = todayIST`, non-cancelled, active patient, optional `location_id`) | `GET /home/index`, `GET /api/dashboard/kpis`, `GET /home/getnotificationcount`, `GET /home/todayappointments` | `refreshDashboardKpis()` + `refreshActiveScheduleViews()` on every mutation & branch change |
| **Total collected & Today collected** | `SUM(paid)` on `patient_bills` + `SUM(amount)` on `bill_payments` dated `todayIST` (with legacy bill fallback) | `GET /home/index`, `GET /api/dashboard/kpis`, `GET /report/reports` | `recomputeBillFromPayments` -> `dentagramSync.notify` -> live KPI & report refresh |
| **Pending balance** | `SUM(MAX(0, balance))` on `patient_bills` (`tenant_id`, optional `location_id`) | `GET /home/index`, `GET /api/dashboard/kpis`, `GET /patient/detail`, `GET /report/reports` | Server recompute + paise-accurate `pulseWasm.pendingBalance` |
| **Patient Detail (header, invoices, payments, timeline)** | `loadPatientWorkspace` + `attachPaymentsToBills` | `GET /patient/detail`, `GET /api/patient/detail`, `POST /patient/*payment`, `POST /patient/deletebill` | Fresh server HTML swap + `/api/patient/detail` refetch on `dentagram:refresh` / `pageshow` |
| **Available Slots & Next Slot** | `appointments` for selected date + `getClinicNowMinutes()` IST | `GET /home/getappointmenttimings` (`buildAppointmentTimingsHtml`) | Re-fetched with `locationId` after every booking/cancel; exposes `data-next-open-slot` |
| **Doctor & Clinic Branding / Posters** | `doctor_profiles` (`tenant_id`) | `GET/POST /home/profile`, `GET /api/doctor/me`, `GET /social/index`, `GET /social/image` | `updateDoctorProfile` propagates renames in D1 + client refreshes `/api/doctor/me` & cache-busted poster URLs |

---

## 4. Migration & Asset Versioning Notes for Future Agents

- **Always run `npm run build:assets`** after editing anything in `cleaned-pages/`, `cleaned-partials/`, or `ui/`. (`npm run deploy` runs it via `[custom build]`, but `npm run test:security` does NOT automatically rebuild templates first!)
- **Always bump `UI_ASSET_VER` in `lib/shell.js`** (currently `'20'`) whenever editing `ui/ui.css`, `ui/tokens.css`, `ui/ui-flows.js`, or `ui/pulse-wasm.js`, because `public/_headers` serves fingerprinted `/ui/*` assets with immutable caching.
- **Never edit already-applied D1 migrations (`0001`–`0005`).** Always create `0006_*.sql` and apply locally first (`npm run db:migrate:local`) before remotely (`npm run db:migrate:remote`).
- **Keep `HANDOFF_CREDENTIALS.local.md` git-ignored.** Verify with `git status` before committing.

---

## 5. Known Open Polish / Future Work

1. **Same-tab live KPI latency (~2.3s on remote network):** Return fresh `kpis` directly in mutation JSON / HTMX OOB swaps to drop latency under `< 500ms`.
2. **Pre-existing demo supplier seed:** `DG-1002` (provisioned before Pass 2) still has `"Apex Dental Craft Lab"` in its D1 `settings_items` (`suppliersList`), and `lib/seed.js` can be updated so new tenants get a neutral default lab name.
3. **Independent Human QA Protocol (`DG-QA1` / `DG-QA2`):** The user also shared a separate report-only Phases 0–8 QA protocol targeting `C:\Users\Abish\Desktop\Dentagram-QA` (awaiting `DG-QA1` / `DG-QA2` credentials if they ask an agent to run it).
4. **Live QA Data State:** Our own `QA_Alpha Tester` (`2224003`) and `QA_Beta Edited` (`2224007`) were deleted cleanly; `DG-1001` still holds `Mr. Arjun` (`2224001`) plus the human tester's records (`2224004`–`2224006`), and `DG-1002` holds the human tester's QA patients (`2224001`–`2224005`).
