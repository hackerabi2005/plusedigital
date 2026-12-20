# Dentagram — Complete Engineering & QA Handoff

> **Repository:** `c:\Users\Abish\Desktop\REA`  
> **Platform:** **Dentagram** — Multi-tenant Dental Clinic Management System on **Cloudflare Workers + Normalized Cloudflare D1 SQLite** (with Cloudflare R2 `CLINIC_FILES` ready to enable), featuring per-doctor `tenant_id` partitioning, PBKDF2-SHA256 (`100,000` iterations) auth, strict `script-src 'self' 'wasm-unsafe-eval'` CSP, fail-closed CSRF + central `src/router.js` (`76` POST-only routes), 6-item primary rail, action-enabled `Ctrl+K` with WhatsApp pill, stacked Consultation Visit Cart (`>= 1200px` pinned + `768–1199px` tablet drawer), 4-group HTMX inline-edit Master Settings, zero legacy 2013 vendor JS (automatic `UI_ASSET_HASH = '223badbe'`), HTMX, and Rust WASM (`wasm/pulse-compute`).  
> **Last Updated:** `2026-12-21 IST`  
> **Companion Files:**  
> - Git-ignored local passwords & IDs (**never commit**): `HANDOFF_CREDENTIALS.local.md`  
> - OpenSpec permanent specs (`8` capabilities, `71` requirements, `0` active changes): `openspec/specs/`  
> - Archived OpenSpec changes (`5`): `openspec/changes/archive/*`  
> - Marketing video (untracked binary — **keep out of git**): `Dentagram-Doctor-Launch-Demo.mp4`  
> - QA suites: `verify.js`, `test_multi_tenant_security.js`, `qa/glass-redesign.js`

---

## 1. Live Production & Git State

| Resource | Status |
| :--- | :--- |
| **Live Production URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev` |
| **Doctor Sign-In / Admin Portal** | `/account/login` (`200`, `?v=223badbe`) · `/admin/login` (`200`, `?v=223badbe`) |
| **Active Remote Worker (`100%`)** | **`7f04a103-68de-4b36-92ac-03f5fc028e22`** (**`?v=223badbe`**, `24 ms` startup, `1212.41 KiB` / gzip `235.80 KiB`) |
| **Remote Cloudflare D1** | `pulse-clinic-db` (`783bb76d-1773-4f28-b344-83ea7619a54d`), migrations `0001`–`0009` applied |
| **Remote Cloudflare R2 (`CLINIC_FILES`)** | **Deferred** until R2 is enabled in Cloudflare Dashboard (`code: 10042`). `r2_buckets` commented out in `wrangler.jsonc:26–32`; Lab Add Order modal fails closed with an honest R2-disabled notice and disabled upload controls (`503` on binary upload endpoints). |
| **Worker Secrets & Vars** | `AUTH_SECRET`, `ADMIN_PASSWORD`, `CLINIC_PASSWORD` (`REQUIRE_AUTH` dead var removed) |
| **Previous Remote Versions** | `3bda0aba-d35f-4d6a-96af-65fefc028e22` (`?v=44`), `34b664a4-e023-47f8-b010-9a39de80a8ee` (`?v=43`), `18cf6bf2-e6f2-43f3-a0cd-69a0ee79582c` (`?v=42`) |
| **Asset Version Lockstep** | **Automatic `UI_ASSET_HASH = '223badbe'`** computed by `scripts/build-assets.js` across `ui/` (and auto-applied by `lib/shell.js` to `/ui/*` & `/ui/pages/*.js`; fallback `'45'`). |

---

## 2. Recent Releases Shipped (`v41` → `v45`)

### `v45` — Post-Remediation Audit Fixes, Stacked Visit Cart, Inline Settings & Auto Asset Hashing
- **Worker Version ID:** **`7f04a103-68de-4b36-92ac-03f5fc028e22`** (`24 ms` startup, `1212.41 KiB` / gzip `235.80 KiB`, `UI_ASSET_HASH = '223badbe'`)
- **Scope:** Central `src/router.js` (`MUTATING_POST_ONLY_PATHS`, `76` routes returning `405` on `GET`), `POST /patientconnect/addcredit` `501` no-mint guard, strict `body`-only `POST /patient/sendcommunication`, `POST /dental/addprocedure` non-destructive `[catalog:<cost>]` override audit, `billingSource` (`procedures`/`manual`) in bill JSON, `completeconsultation` `nextPatient` handoff, `GET /settings/:key/row/:id/edit` inline catalog editing + 4 grouped Settings category tabs with `hx-push-url`, booked-slot popover 4-step `.ui-status-stepper`, stacked Consultation Visit Cart (`>= 1200px` pinned + `768–1199px` tablet drawer + fixed unbilled count + condition pill wrapping + header scroll hysteresis), `Ctrl+K` `WA` recall pill, `data-ui-clinical-submit` `.finally()` unlock fix, merged `dental_consultation.js`, removed remaining `.onclick=`/`.onsubmit=` assignments, `LEFT JOIN` active-patient D1 queries, BOM-free `scripts/build-wasm.js` (`cargo test --offline`, `build.ps1` deleted), automatic `UI_ASSET_HASH` auto-rewriting `/ui/pages/*.js`, `lib/views.js` `resolveProcedureDisplayDate` `state` crash fix, `src/worker.js` SSR `section1..4` class preservation, and `package.json` renamed to `dentagram`.

### `v44` — Independent Audit Remediation: Security, Strict CSP, Click-Reduction UX & Zero Legacy Vendors
- **Security & Auth (`src/security.js`, `src/auth.js`, `src/worker.js`, `lib/shell.js`, `cleaned-pages/admin_doctors.html`):**
  - Enforced `POST`-only (`405 Method Not Allowed`) on all mutating routes including `/account/logoff`, `/admin/logout`, `/home/patientcheckin`, `/home/patientcheckout`, `/home/patientremovecheckin`, `/home/deletepatientqueue`, `/calendar/saveevent`, `/calendar/deleteevent`, `/patient/savepatientnote`, `/patient/savebill`, `/patient/deleteprescription`, `/dental/deleteprescription`, `/patient/savepatientlaborder`, `/lab/addlaborder`, `/lab/addlab`, `/dental/addprocedure`, `/dental/addprescription`, `/patientconnect/addcredit`, and `/patientconnect/sendbulkpatientmessage`.
  - Tightened `isSameOriginMutation()` to fail closed (`403`) when a session cookie (`PulseAuth`/`DentagramAdmin`) is present without `Origin`, `Referer`, or `Sec-Fetch-Site: same-origin`.
  - Instant server-side revocation on logout: `POST /account/logoff` increments `doctor_accounts.token_version`; `POST /admin/logout` increments `clinic_meta` (`__admin__/admin_token_version`) and admin tokens bind a SHA-256 fingerprint of `ADMIN_PASSWORD`.
  - Signed `DentagramLoginFlash` with HMAC (`signPayload` / `verifySignedPayload`); removed dead `isAuthRequired()` and `REQUIRE_AUTH` var.
  - Dropped `'unsafe-inline'` from `script-src` (`script-src 'self' 'wasm-unsafe-eval'`): removed all inline `on*=` attributes (`data-ui-action`, `data-ui-clinical-submit="1"`), moved pre-paint/context scripts to `/ui/prepaint.js` + `/ui/doctor-init.js` + `<script type="application/json">`, and externalized all 24 inline `<script>` blocks (19 pages, `dc_section1`, `expenses`, `inventory`, `profile`) into `/ui/pages/*.js`.
- **Data Integrity & SQL (`src/mutations.js`, `src/worker.js`, `src/db.js`):**
  - Atomic SQL `SET stock = MAX(0, stock + ?)` in `updateInventory()`; monotonic `id_sequences` SKUs (`INV-001`...) and invoice numbers (`INV-1001`...).
  - Fixed empty-string clearing in `updateSettingsEntry()`, `updateExpense()`, and `updateInventory()`, and removed numeric index fallback in `updateSettingsEntry()`.
  - Server-computed invoice totals in `/patient/savebill` & `/patient/getaddbill` from authoritative `dental_procedures` rows when `sourceProcIds` is provided; server-derived default procedure tariff when `cost` omitted.
  - Rewrote `listDoctorAccountsWithStats()` and `buildFinancialSummaryStmt()` with pre-aggregated `LEFT JOIN` / CTE queries.
- **UX Redesign & Zero Legacy Vendors (`lib/shell.js`, `lib/views.js`, `ui/ui.css`, `ui/ui-flows.js`, `ui/ui-a11y.js`, `cleaned-pages/{home_index,calendar,dental_consultation,settings,appointment_list,lab,reports}.html`):**
  - Trimmed sidebar from **15 → 6** primary items (`Dashboard`, `Schedule`, `Patients`, `Billing`, `Lab & Stock`, `Settings`) with 1-click sub-nav pills (`Calendar | Appointments`, `Lab | Inventory`, `Reports | Expenses`, `Clinic Tools & Engagement`) and synced `ui/ui-a11y.js`.
  - Upgraded `Ctrl+K` with live pending-due badges (`/api/patients`) and inline `Check In`, `Book`, `Pay`, `EMR`, `Consult` buttons (`Enter` → Consult, `Shift+Enter` → EMR).
  - Progressive 1-click Dashboard queue status (`Check In` → `In Chair` → `Complete`) via instant HTMX OOB swaps + `Check In & Consult` split CTA; fixed `getEffectiveAppointmentStatus()` bug that masked `In Chair` behind active check-in rows.
  - Persistent two-pane Consultation workspace (`>= 1200px`): Odontogram pinned left beside sticky Visit Rail (`Procedures`, `Rx`, `Billing`), `ui-dc-quadrant-mode` extended to `1024px`, and `Book 1w Recall` in `#dcPeakEndBar`.
  - Unified tabbed HTMX `/home/settings` workspace powered by `GET /settings/:key/table` (preserved `<!--new design start-->` / `<!--new Design End-->` markers for all sub-pages and fixed `locationsList` dot key).
  - Mobile center FAB converted to 2-option speed dial (`Quick Book Slot` + `New Patient`).
  - Retired **1.31 MB** of 2013 vendor JS/CSS (`zingchart.min.js`, `jquery-1.9.1.min.js`, `moment.min.js`, `fullcalendar.js`, `fullcalendar.css`); replaced with native inline SVG 15-day bar chart and vanilla JS CSS-Grid Calendar (Month/Week/Day, drag-to-reschedule with Undo, closed-day shading, `dentagram:data-changed` sync).
- **Runtime Consolidation & Docs:** Deleted `server.js`, `api/index.js`, `vercel.json`; added cross-platform `scripts/build-wasm.js`; added `README.md`; sanitized `STACK.md` placeholder email; updated `ASSETS.json` (`79` → `74`).

### `v41` (`3ae97bd`, `0167c09`) — Full UX, Visual Pixel & Contrast Audit Fixes (Swarm)
- **Master Settings (`cleaned-pages/settings.html`):** Fixed stray closing brace `}` on `.settings-tile` that broke flex centering on all 12 tiles; fixed mismatched `/api/local-store` keys (`users`, `appointmentTimingsList`, `proceduresMasterList`, `remediesMasterList`) so all 12 configured green dots light up accurately.
- **Admin Doctors (`cleaned-pages/admin_doctors.html`):** Masked `#newPassword` (`type="password"`) with accessible `Show`/`Hide` toggle beside `Auto`; added responsive `<=640px` card layout so `PATIENTS` never clips on mobile.
- **WCAG AA Contrast (`ui/tokens.css`, `ui/ui.css`):** Added `--ui-success-ink: #0A6E3C` and overrode `.text-success` / `.text-danger` (`#B42318`) — min contrast `>= 5.16:1` across all views (previously `3.10:1` / `4.48:1` on Billing).
- **Consultation & Odontogram (`ui/ui.css`, `lib/views.js`, `cleaned-partials/dc_section1.html`):** Fixed `Periapical Abscess` button clipping at `1440×900`; single-line `0 sel:` + scrollable tab bar at `390×844`; Penicillin-allergy red warning badge on `Amoxicillin 500mg` quick-Rx chip; immediate `✓ Completed` state with single `Undo` (removed duplicate toast `Undo`); rebalanced Rx columns (`col-md-4`/`col-md-8`, `col-sm-4 | col-sm-3 | col-sm-5`) so `Dosage`, `Duration`, and `Instruction` (`After Food | Before Food | At Night`) all sit on single rows at `1440×900`; tooth SVG query params locked to `UI_ASSET_VER`.
- **Calendar, Lab, Reports & Copy (`ui/ui.css`, `cleaned-pages/{calendar,lab,patientconnect,profileview,reports,search,faq,account_login}.html`, `ui/ui-flows.js`):** Single-row Calendar toolbar at `1440`/`1280` with unclipped `All Clinic Branches` and `126px` `DD MMM YYYY`; Lab `In Progress` status `<option>`, fail-closed R2-disabled notice + disabled upload controls synced from `/api/patients/:id/files`, stray combobox caret hidden, Cost placeholder `"0"`, balanced mobile action buttons; optimistic `Total Logged Expenses` update & restore during Undo toast; Dashboard day-switch auto-selects period tab containing `Next Open` + mobile `PM` nowrap; `Billing & Ledger` heading when `?module=billing` + scrollable mobile Reports tabs; `Coming Soon` clutter consolidated into `Optional Future Add-ons` on Patient Connect (`Bulk Campaign` remains `disabled`); updated stale `test_multi_tenant_security.js:1187` assertion; centered mobile `Admin Portal →` link; shortened mobile Patient Directory placeholder; raised `Ctrl+K` dropdown opacity to `0.97`; updated FAQ copy to match dynamic `WhatsApp <Patient>` button.

### `v42` (`890f6a6`) — Fewer-Click Doctor Workflows & P1 Weekday Slot Fix
- **P1 Scheduling Bug Fix (`ui/ui-flows.js:1906–1928`):** `buildClinicSlotsForDateClient` previously only matched `Sunday` vs `non-Sunday`, causing custom weekday schedules (e.g., Tuesday closed, Saturday half-day) to fall back to Monday's hours client-side. Replaced with full `sun..sat`, range, and comma-list matching (`timingMatchesDow`) matching the server.
- **1-Click Dashboard → Pending Dues (`cleaned-pages/reports.html`):** `?pendingOnly=1` now auto-activates `Pending Dues (N)` on initial load so `Collect overdue dues →` lands directly on unpaid rows.
- **Billing 1-Click WhatsApp Due Reminder (`src/worker.js:5597–5601`, `lib/views.js`):** Added `mobile` to billing report patient SQL and rendered a 1-click `wa.me` due reminder icon next to `Pay` on unpaid rows.
- **Appointments Inline Actions (`cleaned-pages/appointment_list.html`):** Promoted state-aware inline `Reschedule` (Confirmed) and `Complete` (Checked In) on desktop (`50%` fewer clicks).
- **Consultation Speedups (`cleaned-pages/dental_consultation.html`, `lib/views.js`):** Added `+1w`, `+1m`, `+6m` IST follow-up recall chips and 7 1-click Procedure quick chips (auto-filling name, clinic tariff cost, and selected Odontogram tooth).
- **Patient Detail 1-Click Allergy Chips (`lib/views.js`):** Added `+ Penicillin Allergy`, `+ Diabetes`, `+ Hypertension`, `+ Anticoagulant`, `+ Pregnant`, `+ Latex Allergy` right above the Medical Conditions select (deduped in D1).
- **Lab `Overdue (N)` Pill & `WhatsApp Ready` (`cleaned-pages/lab.html`):** Added 1-click `Overdue (N)` toggle pill; fixed `lp.phone || lp.mobile` mismatch; triggered `renderOrders()` after status change so `WhatsApp Ready` appears instantly on `Received` and vanishes on `Delivered`.
- **Calendar Closed-Day Shading (`cleaned-pages/calendar.html`, `ui/ui.css`):** Shaded closed columns with `CLOSED` badge derived from `view.intervalStart` (works with FullCalendar v3 `agendaWeek`/`agendaDay`/`month`).

### `v43` (`6479f06`) — Adversarial P0 Fix & Closed-Day Booking Guard
- **P0 Broken Inline Payment Fix (`cleaned-pages/reports.html:887`):** `Pay` → `Record Payment` on `Billing & Ledger` posted to nonexistent **`/patient/addbillpayment`** (`HTTP 404`). Fixed to **`/patient/addpayment`**. Full route scan across `cleaned-pages/`, `cleaned-partials/`, `ui/`, and `lib/` confirmed it was the **only** dead endpoint in the repository.
- **Server Closed-Day Guard (`src/worker.js:3135–3148`):** `POST /calendar/saveevent` now returns `HTTP 409` (`"Clinic is closed on <date>..."`) on closed clinic weekdays unless explicitly overridden (`ForceDoubleBook`).

---

## 3. Core Workflow Click Counts (`v43`)

| Workflow | Clicks | Path |
| :--- | :---: | :--- |
| Check in / Complete appointment | **1** | Inline `Check In` / `Complete` |
| Reschedule appointment (desktop) | **1** | Inline `Reschedule` (or drag on Calendar + `Undo`/`Ctrl+Z`) |
| Add critical allergy alert | **1** | Quick chip (`+ Penicillin Allergy`, etc.) |
| Set Consultation follow-up date | **1** | `+1w` / `+1m` / `+6m` chip |
| Overdue dues from Dashboard | **1** | `Collect overdue dues →` (auto-filters `?pendingOnly=1`) |
| Overdue lab orders / Ready WA | **1** | `Overdue (N)` pill / `WhatsApp Ready` on `Received` |
| Collect full payment (Ledger) | **2** | Inline `Pay` → `Record Payment` (pre-filled full balance, `UPI / GPay` default) |
| Add common procedure | **2** | Quick chip → `Add` (auto-fills tooth + tariff) |
| New patient → open chart | **2** | `New Patient` → `Save & Open Chart` |
| Book existing / walk-in | **3–4 / 3** | Open slot → search or `Walk-in / New` → `Book Slot` |
| Report CSV export / WA recall | **1** | `Export CSV` / `wa.me` button |

---

## 4. Verification Status (`v43`)

| Check / Suite | Result | Notes |
| :--- | :---: | :--- |
| `npm run build:assets` | **PASS** | `92` static assets, `19` pages + `9` partials, `?v=43` |
| `npm run verify` | **PASS (`37/37`)** | Isolated Wrangler D1, `79/79` `ASSETS.json`, Rust WASM `cargo test --offline` |
| `adversarial_full_check.js` | **PASS (`10/10`)** | Allergy dedupe, no-tooth proc→billing, `+1m` follow-up CSV, 2-click inline payment → Dashboard `₹0`, Lab `Overdue→Received→Delivered`, closed Tuesday `409`, mobile `390` checked-in row (`0px` overflow), `Mon` switch at `22:00 IST`, `0` errors/bad responses, live prod login `1440`/`390` |
| `npm run test:security` (`v42`) | **Suites 1–6c + 7 PASS** | `0` page errors; Suite 7b expected `503` while R2 is disabled |
| `qa/glass-redesign.js` (`v42`) | **PASS (`41/41` daytime)** | Min contrast `>= 5.16:1`, `0px` overflow, reduced-motion/transparency, touch gating, pin isolation (`40/41` after `21:49 IST` due to past-hours test booking) |
| Live Prod Smoke Check (`v43`) | **PASS** | `/account/login` `200 ?v=43`, `/admin/login` `200 ?v=43`, `/home/index` `302`, `/api/patients/1/files` `401`, strict `HSTS`/`CSP`/`DENY`/`nosniff`/`no-store`/branded `404`/`robots.txt` |

*(No runtime JS/console/HTTP errors, no horizontal overflow across `1440×900`, `1280×720`, `390×844`, and `0` hardcoded `₹`/`INR` leaks when switched to `USD`.)*

---

## 5. Key Architecture & Engineering Invariants

- **Worker & D1:** `src/worker.js`, `src/db.js`, `src/mutations.js`, `src/auth.js`, `src/security.js`, `migrations/0001`–`0009` (never edit applied migrations; add `0010_*.sql`).
- **UI & Shell:** `lib/shell.js` (`UI_ASSET_VER = '43'`), `lib/views.js`, `lib/store.js`, `ui/tokens.css`, `ui/ui.css`, `ui/ui-motion.js`, `ui/ui-a11y.js`, `ui/ui-flows.js`, `ui/pulse-wasm.js`.
- **Templates:** `cleaned-pages/` (`19`), `cleaned-partials/` (`9`), compiled via `scripts/build-assets.js` into `./public` and `src/generated/templates.js`.
- **Must Preserve:**
  1. Run `npm run build:assets` before Playwright tests or deploys (`npm run deploy` runs it automatically).
  2. Bump `UI_ASSET_VER` in lockstep across all 7 files on any `/ui/*` edit (`public/_headers` sets `immutable`).
  3. Preserve the `15000` ms Dashboard poll in `ui/ui-flows.js` alongside `window.dentagramSync`.
  4. Preserve multi-tenant `tenant_id` scoping, PBKDF2/HMAC auth, `safeCsvCell`, XSS escaping, `1.2s` hold-to-confirm on irreversible deletes, Undo toasts (`Ctrl+Z`), glass fallbacks (`prefers-reduced-motion` / `prefers-reduced-transparency` / mobile `backdrop-filter: none`), and per-doctor `pulse.pins.<doctorId>`.
  5. Keep `HANDOFF_CREDENTIALS.local.md`, `local_clinic_store.json`, and `Dentagram-Doctor-Launch-Demo.mp4` out of git.

---

## 6. Remaining Operational Tasks (Optional / External Only)

1. **Commit `HANDOFF.md`** (and optionally push to `origin/main` and `bhu/maini`).
2. **Rotate `ADMIN_PASSWORD`** (recommended hygiene from earlier local inspection): `npx wrangler secret put ADMIN_PASSWORD`, then update git-ignored `HANDOFF_CREDENTIALS.local.md`.
3. **Enable Cloudflare R2 (`CLINIC_FILES`)** when ready for binary radiograph/PDF uploads: activate R2 in Cloudflare Dashboard → `npx wrangler r2 bucket create pulse-clinic-files` → uncomment `r2_buckets` in `wrangler.jsonc:26–32` → `$env:CI='true'; npm run deploy` → re-run `npm run test:security` (Suite 7b).
4. **Optional SMS / WhatsApp Business API** keys (`SMS_API_KEY`, `WHATSAPP_API_KEY`) in `src/messaging.js` to activate automated bulk dispatch (1:1 `wa.me` recalls are already live across Patient Connect, Billing, Follow-Ups, and Lab).
5. **Optional cleanup on `bhu`:** Remove legacy non-default branch `codex/replicate-igloo.inc-website-using-react` if no longer needed.
6. **Note on `qa/glass-redesign.js`:** Late-night runs (`>= 20:30 IST`) can hit expected `400` on past-hours Sunday bookings; consider selecting a weekday open slot when re-running after clinic close.
