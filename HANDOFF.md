# Dentagram — Complete Engineering & QA Handoff

> **Repository:** `c:\Users\Abish\Desktop\REA`  
> **Platform:** **Dentagram** — Multi-tenant Dental Clinic Management System on **Cloudflare Workers + Normalized Cloudflare D1 SQLite** (with Cloudflare R2 `CLINIC_FILES` ready to enable), featuring per-doctor `tenant_id` partitioning, PBKDF2-SHA256 (`100,000` iterations) auth, strict `script-src 'self' 'wasm-unsafe-eval'` CSP, fail-closed CSRF + central `src/router.js`, 6-item primary rail, action-enabled `Ctrl+K` with WhatsApp pill, stacked Consultation Visit Cart (`>= 1200px` pinned + `768–1199px` tablet drawer), 4-group HTMX inline-edit Master Settings, zero legacy 2013 vendor JS, automatic `UI_ASSET_HASH` rewriting + safe CSS minification, static-only PWA (`ui/manifest.webmanifest` + `ui/sw.js`), GitHub Actions CI (`.github/workflows/ci.yml`), HTMX, and Rust WASM (`wasm/pulse-compute`).  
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
| **Doctor Sign-In / Admin Portal** | `/account/login` (`200`) · `/admin/login` (`200`) |
| **Active Remote Worker (`100%`)** | Deployed via `wrangler deploy` (internal Worker version IDs intentionally omitted from repo docs; inspect via `npx wrangler deployments list`) |
| **Remote Cloudflare D1** | `pulse-clinic-db` (migrations `0001`–`0009` applied remotely; `0010` pending deploy) |
| **Remote Cloudflare R2 (`CLINIC_FILES`)** | **Deferred** until R2 is enabled in Cloudflare Dashboard (`code: 10042`). `r2_buckets` commented out in `wrangler.jsonc:26–32`; Lab Add Order modal fails closed with an honest R2-disabled notice and disabled upload controls (`503` on binary upload endpoints). |
| **Worker Secrets & Vars** | `AUTH_SECRET`, `ADMIN_PASSWORD`, `CLINIC_PASSWORD` (`REQUIRE_AUTH` dead var removed) |
| **Previous Remote Versions** | Managed via Cloudflare dashboard / `npx wrangler rollback` (internal UUIDs omitted per C2 hygiene) |
| **Git `main` (`origin`: `plusedigital`)** | **`95af4bb`** baseline prior to `v46` (`https://github.com/hackerabi2005/plusedigital.git`) |
| **Git Mirror (`bhu`: `hackerabi2005/bhu`)** | Default branch **`maini`** at **`5e1a580`** (exact `95af4bb^{tree}` prior to `v46`) |
| **Asset Version Lockstep** | **Automatic `UI_ASSET_HASH`** computed by `scripts/build-assets.js` across `ui/` and automatically rewritten onto `/ui/*`, `/ui/pages/*.js`, `/Content/images/dental/*`, compiled templates, and `sw.js`. |

---

## 2. Recent Releases Shipped (`v41` → `v46`)

### `v46` — Wave 1 Build Pipeline, Security/Seed Hygiene, CI & Static-Only PWA (In Progress)
- **Build Pipeline (`scripts/build-assets.js`):** Auto-rewrites all `/ui/*`, `/ui/pages/*`, and `/Content/images/dental/*` `?v=` params (including dynamic dental JS concatenations) to `?v=${UI_ASSET_HASH}` across built `public/` assets and compiled `PAGES`/`PARTIALS` templates; adds safe zero-dependency CSS minification (preserving strings, `url()`, and `calc/min/max/clamp`; JS minification waits for `esbuild`); prints exact built raw/gzip asset sizes; copies `ui/manifest.webmanifest` and stamped `ui/sw.js` to both `public/ui/` and `public/` with non-immutable `_headers` rules.
- **Hygiene (`C1`, `C2`, `C3`, `C5`):** Replaced real doctor name / personal `@gmail.com` in `migrations/0002_seed.sql`, `verify.js`, `test_local_storage.js`, `API_MAP.md`, and `audit/KNOWLEDGE.md` with synthetic RFC 2606 `@example.com` data; removed literal legacy name regexes in `test_multi_tenant_security.js`; replaced hardcoded test auth secrets across test suites with `process.env.TEST_AUTH_SECRET || 'local-dev-only-test-secret-do-not-use-in-prod'`; updated `package.json` description; omitted internal Worker version IDs from `HANDOFF.md`.
- **Stability, CI & PWA (`D5`, `P7`):** Anchored `qa/glass-redesign.js` seeded appointment to next clinic morning (`10:00 AM IST`, skipping Sunday); added `.github/workflows/ci.yml` (`build:assets`, `node --check`, asset size budgets, `npm run verify`, `npm run test:security`); added minimal static-only `ui/manifest.webmanifest` + `ui/sw.js` (never caches HTML, API responses, auth routes, or patient data).

### `v45` — Post-Remediation Audit Fixes, Stacked Visit Cart, Inline Settings & Auto Asset Hashing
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

## 3. Core Workflow Click Counts (`v46`)

| Workflow | Clicks | Path |
| :--- | :---: | :--- |
| Check in / In Chair / Complete | **1** | Inline progressive queue button (`Check In` → `In Chair` → `Complete`, HTMX OOB) |
| Check in & open Consultation | **1** | Split `Check In & Consult` button on Dashboard queue row |
| Update slot status from popover | **1** | 4-step `.ui-status-stepper` (`Confirmed`, `Checked In`, `In Chair`, `Completed`) |
| Quick action from anywhere (`Ctrl+K`) | **1–2** | Inline `Check In`, `Book`, `Pay`, `WA`, `EMR`, `Consult` pills (`Enter` → Consult, `Shift+Enter` → EMR) |
| Add critical allergy / follow-up date | **1** | Quick chips (`+ Penicillin Allergy`, `+1w` / `+1m` / `+6m`) |
| Edit Master Settings row | **2** | Inline `Edit` (`GET /settings/:key/row/:id/edit`) → edit cell → `Enter` / `Save` (`Escape` cancels) |
| Consultation chart → Rx → billing | **Single screen** | Pinned Odontogram + stacked Visit Cart (`>= 1200px`) or `Visit Cart` tablet drawer (`768–1199px`) |
| Hand off to next waiting patient | **1** | `Next Patient: <Name> →` link in `#dcPeakEndBar` after completing visit |
| Overdue dues / lab orders / WA recall | **1** | `Collect overdue dues →` (`?pendingOnly=1`) / `Overdue (N)` pill / `WhatsApp Ready` |
| Collect full payment (Ledger) | **2** | Inline `Pay` → `Record Payment` (pre-filled balance, `UPI / GPay` default) |
| New patient → open chart | **2** | `New Patient` (or mobile FAB speed dial) → `Save & Open Chart` |

---

## 4. Verification Status (`v48`)

- **Cloudflare Workers + D1 (`pulse-digital-clinic`):** Live with remote migrations `0001..0010` applied.
- **Strict CSP:** `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'` live (`0` inline `style=`, `0` `<style>`, `0` runtime `cssText`).
- **Build (`scripts/build-assets.js`):** Explicit `esbuild` devDependency, `0` warnings, CSS + JS minified, legacy non-`woff2` FA webfonts pruned (`-1.58 MiB`).
- **Suites:** `npm run verify` `37/37` PASS; `npm run test:security` Sections 1–6c + Section 7 Chromium Playwright E2E PASS (`0` page errors). Section 7b awaits R2 activation in Cloudflare Dashboard (`code: 10042`).
- **Architecture:** `src/worker.js` (`214L`) + `13` `src/routes/*.js`, `src/db.js`/`src/mutations.js` barrels + `10` `src/data/*.js`, `lib/views.js` barrel + `9` `lib/views/*.js`, `ui/flows/` (`10` ES modules), `ui/css/` (`13` modules, `0` hex, `236` `!important`).
- **Note:** `lib/seed.js` is actively imported by `lib/store.js:1` (keep intact). `cleaned-partials/dc_section1.html` has `0` duplicate `id=` attributes. All `0001`/`0003` pre-tenant D1 indexes were already replaced by `0004_multi_tenant.sql`.

| Check / Suite | Result | Notes |
| :--- | :---: | :--- |
| `npm run build:assets` | **PASS** | `112` static assets, `19` pages + `9` partials, deterministic `UI_ASSET_HASH=223badbe` |
| `node --check` (43 JS files) | **PASS** | `0` syntax errors across `src/`, `lib/`, `scripts/`, `ui/`, `ui/pages/` |
| `npm run verify` | **PASS (`37/37`)** | Isolated Wrangler D1, `74/74` `ASSETS.json`, Rust WASM `cargo test --offline` |
| `npm run test:security` | **Suites 1–6c + 7 PASS** | `0` page errors, `403` CSRF, `405` mutating GETs, strict `script-src` CSP; Suite 7b expected `503` while R2 is disabled |
| `v45` Targeted API & UI Suite | **PASS (`22/22` + double-submit)** | All `76/76` `MUTATING_POST_ONLY_PATHS` `GET` → `405`, `addcredit(500)` → `501`, `sendcommunication` query-ignore, `inventory/update` empty `name` → `400`, `expense/update` category clear + empty `vendor`/`date` → `400`, inline Settings edit + `Escape`, `[catalog:4500]` audit tag, `billingSource`, `nextPatient`, `#uiAddProcedureForm` unlock/double-submit, `Ctrl+K` `WA` pill, 4-step popover stepper |
| Visual / Responsive / CSP Checks | **PASS** | `1440×900` stacked Visit Cart (no mid-word condition wrap, accurate unbilled count), `1024×768` unclipped tablet drawer, `1440×900` Settings grouped tabs + inline edit, `390×844` `0px` overflow, `0` legacy vendor JS, `0` CSP/page/console errors |
| Live Prod Smoke Check (`v45`) | **PASS** | `/account/login` `200` (`hasHash=True`, `cspStrict=True`), `/admin/login` `200`, `/home/index` `302`, `/api/patients` `401`, `/account/logoff` & `/admin/logout` `405`, `/patient/sendcommunication` & `/dental/patientdentaldetailconditions` `302`, `/ui/*.js?v=223badbe` `200`, `/robots.txt` `200`, `/nonexistent-v45-check` `404` |

*(No runtime JS/console/HTTP errors, no horizontal overflow across `1440×900`, `1024×768`, `390×844`, and `0` legacy 2013 vendor scripts remain.)*

---

## 5. Key Architecture & Engineering Invariants

- **Worker & D1:** `src/worker.js`, `src/router.js` (`MUTATING_POST_ONLY_PATHS`), `src/db.js`, `src/mutations.js`, `src/auth.js`, `src/security.js`, `src/messaging.js`, `migrations/0001`–`0010` (never edit already-deployed remote migrations; add `0011_*.sql` for future schema changes).
- **UI & Shell:** `lib/shell.js` (auto `UI_ASSET_HASH`), `lib/views.js`, `lib/store.js`, `ui/tokens.css`, `ui/ui.css`, `ui/ui-motion.js`, `ui/ui-a11y.js`, `ui/ui-flows.js`, `ui/pulse-wasm.js`, `ui/prepaint.js`, `ui/doctor-init.js`, `ui/manifest.webmanifest`, `ui/sw.js` (static-only cache), `ui/pages/*.js` (`23` files, `dental_consultation.js` merged).
- **Templates, Build & CI:** `cleaned-pages/` (`19`), `cleaned-partials/` (`9`), compiled via `scripts/build-assets.js` into `./public` and `src/generated/templates.js` (auto `?v=${UI_ASSET_HASH}` rewriting + safe CSS minification + root PWA copies); cross-platform Rust WASM build via `npm run wasm:build` (`scripts/build-wasm.js`, runs `cargo test --offline`); GitHub Actions workflow in `.github/workflows/ci.yml`. Legacy `server.js`, `api/index.js`, `vercel.json`, and `wasm/pulse-compute/build.ps1` are deleted.
- **Must Preserve:**
  1. Run `npm run build:assets` before Playwright tests or deploys (`wrangler deploy` runs it automatically via `[build]`).
  2. Never add inline `on*=` attributes or inline `<script>` blocks (breaks strict `script-src 'self' 'wasm-unsafe-eval'`).
  3. Add any new strictly-mutating endpoint to `MUTATING_POST_ONLY_PATHS` in `src/router.js` (never add dual GET-panel/POST-save routes there).
  4. Preserve `<!--new design start-->` / `<!--new Design End-->` markers in `cleaned-pages/settings.html` (used by `injectIntoSettingsShell`).
  5. Preserve the `15000` ms Dashboard poll in `ui/ui-flows.js` alongside `window.dentagramSync`, multi-tenant `tenant_id` scoping, PBKDF2/HMAC auth, `safeCsvCell`, XSS escaping, `1.2s` hold-to-confirm deletes, Undo toasts (`Ctrl+Z`), glass fallbacks (`prefers-reduced-motion` / `prefers-reduced-transparency` / mobile `backdrop-filter: none`), and per-doctor `pulse.pins.<doctorId>`.
  6. Keep `HANDOFF_CREDENTIALS.local.md`, `local_clinic_store.json`, and `Dentagram-Doctor-Launch-Demo.mp4` out of git.
  7. On Windows, avoid inline `node -e` scripts importing `child_process` (`spawn`/`execSync`) — Windows Defender heuristically flags those command lines as Trojans; use `.js` files on disk instead.

---

## 6. External Actions & Remaining Backlog

### Requires External Owner Action
1. **Enable Cloudflare R2 (`CLINIC_FILES`):** Activate R2 in Cloudflare Dashboard → `npx wrangler r2 bucket create pulse-clinic-files` → uncomment `r2_buckets` in `wrangler.jsonc:26–32` → `$env:CI='true'; npm run deploy` → re-run `npm run test:security` (Suite 7b).
2. **Live SMS / WhatsApp Business API Credentials:** Wire real provider keys (`SMS_API_KEY`, `WHATSAPP_API_KEY`) in `src/messaging.js` with server-computed recipient counts/costs (1:1 `wa.me` recalls are already live across `Ctrl+K`, Patient Connect, Billing, Follow-Ups, and Lab).
3. **Git History Scrub (`C1`):** Current `migrations/0002_seed.sql`, tests, and docs are scrubbed, but older git commits still contain the removed doctor name and personal `@gmail.com` address; run `git filter-repo` (coordinated with force-push to both remotes) if repository history must be purged. Note: existing remote D1 already executed `0002_seed.sql`; update live `clinic_meta`/`settings_items` manually only if synthetic rows exist in production.
4. **Custom SVG Tooth Artwork (`C3`):** `captured-public-assets/Content/images/dental/` still supplies the 52 odontogram tooth images until custom SVG tooth artwork replaces them. Do not delete `captured-public-assets/` before replacements land.
5. **Repository Branch Rename (`bhu` mirror):** Rename `bhu` default branch `maini` → `main` (and remove legacy `codex/replicate-igloo.inc-website-using-react` branch if unused).
6. **Optional `ADMIN_PASSWORD` Rotation:** Run `npx wrangler secret put ADMIN_PASSWORD`, then update `HANDOFF_CREDENTIALS.local.md`.
7. **PWA Square App Icons (`P7`):** `ui/manifest.webmanifest` currently references the honest `894x253` logo and `favicon.ico`. Add `192x192` and `512x512` square PNG icons to unlock full Android install prompts.

### Future Engineering Backlog
1. **Wave 2 Inline-Style & CSS Burn-Down:** Decompose `src/worker.js`, `lib/views.js`, `ui/ui-flows.js`, and `ui/ui.css`; retire `bootstrap.min.css` and inline `style="..."` to drop `'unsafe-inline'` from `style-src`.
2. **JS Bundling / Minification:** Add `esbuild` as an approved `devDependency` to minify `ui/*.js` and `ui/pages/*.js` in `scripts/build-assets.js` (currently safe CSS-only minification runs zero-dep).
3. **Remaining C1 Artifacts Outside Wave 1 Scope:** Historical audit JSON/MD snapshots (`audit/DIRECTION.md`, `agents/agent-1.md`, `audit/screens/{before,after}/*metrics.json`) and `qa/m12_source_check.js` still contain historical strings or negative-check regexes.
4. **Note on `POST /home/patientcheckin`:** Intentionally keeps `query.*` fallback for existing UI/test callers until all callers send JSON/form bodies. (`qa/glass-redesign.js` was anchored to next clinic morning `10:00 AM IST` in `v46` so late-night runs no longer fail.)
