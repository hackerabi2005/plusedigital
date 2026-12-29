# Dentagram — Complete Engineering, Architecture & QA Handoff (`v55`)

> **Repository:** `c:\Users\Abish\Desktop\REA`  
> **Platform:** **Dentagram** — Multi-tenant Dental Clinic Management System (PMS/EMR) on **Cloudflare Workers + Normalized Cloudflare D1 SQLite** (live X-ray/file uploads via D1 `patient_file_blobs` fallback; Cloudflare R2 `CLINIC_FILES` ready to enable), featuring per-doctor `tenant_id` isolation, PBKDF2-SHA256 (`100,000` iterations) auth with atomic DB rate-limiting, strict **`script-src 'self' 'wasm-unsafe-eval'`** and **`style-src 'self'`** CSP, fail-closed CSRF + centralized `src/router.js`, modular domain architecture (`src/routes/`, `src/data/`, `lib/views/`, `ui/flows/`, `ui/css/`), `esbuild` bundling/minification, automatic `UI_ASSET_HASH` rewriting, static-only PWA (`ui/manifest.webmanifest` + `ui/sw.js`), GitHub Actions CI (`.github/workflows/ci.yml`), workspace UI/UX skill (`.agents/skills/clinical-ui-ux/SKILL.md`), HTMX, and Rust WASM (`wasm/pulse-compute`).  
> **Last Updated:** `2026-12-29 IST`  
> **Companion Files:**
> - Git-ignored local credentials & account identifiers (**never commit**): `HANDOFF_CREDENTIALS.local.md`
> - Workspace UI/UX skill: `.agents/skills/clinical-ui-ux/SKILL.md` (plus installed plugins **Mobbin** & **Stitch Design**)
> - OpenSpec permanent specs (`8` capabilities, `84` requirements, `0` active changes): `openspec/specs/`
> - Archived OpenSpec changes (`9`): `openspec/changes/archive/*`
> - Marketing video (untracked binary — **keep out of git**): `Dentagram-Doctor-Launch-Demo.mp4`
> - QA & security suites: `verify.js`, `test_multi_tenant_security.js`, `qa/glass-redesign.js`

---

## 1. Live Production & Git State (`v55`)

| Resource | Current Verified State |
| :--- | :--- |
| **Live Production URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev` (**`v55` live**, `UI_ASSET_HASH=207d11b5`, `2026-12-29 IST`) |
| **Doctor Sign-In / Admin Portal** | `/account/login` (`HTTP 200`, `207d11b5`) · `/admin/login` (`HTTP 200`) · `/sw.js` (`207d11b5`) |
| **GitHub Remotes** | `origin/main` (`hackerabi2005/plusedigital`): **`5171144`** · `bhu/maini` (`hackerabi2005/bhu`): **`1ede837`** (matching tree) |
| **Active Remote Worker** | Deployed via `npm run deploy` (`wrangler deploy`); inspect live versions/rollbacks via `npx wrangler deployments list` (internal Worker UUIDs omitted from tracked repo docs) |
| **Remote Cloudflare D1** | `pulse-clinic-db` — migrations **`0001`–`0013`** applied both locally and remotely (`0012_doctor_rx_kits.sql`, `0013_patient_file_blobs.sql`) |
| **File & X-Ray Storage** | **LIVE via D1 fallback** (`hasFileStorage = true`, `fileStorageBackend = 'd1'` using `patient_file_blobs`, PNG/JPEG/WebP/PDF magic-byte check, 1 MB raw / 200 KB thumb cap, client-side Canvas resize for >950 KB). **Cloudflare R2 (`CLINIC_FILES`)** remains deferred (`code: 10042` — enable R2 in Cloudflare Dashboard to raise per-file cap; `r2_buckets` commented in `wrangler.jsonc:26–32`) |
| **Worker Secrets & Vars** | `AUTH_SECRET`, `ADMIN_PASSWORD`, `CLINIC_PASSWORD` |
| **Built Asset Lockstep (`v55`)** | `UI_ASSET_HASH=207d11b5` computed recursively across `ui/` by `scripts/build-assets.js` (`esbuild 0.28.2`, `0` warnings, `104` assets, `19` pages, `9` partials) |
| **Verification (`v55`)** | `npm run verify` **37/37** · `npm run test:security` **20/20** (incl. Suite 7 Chromium E2E & Suite 7b D1 X-ray uploads/IDOR) · `node qa/glass-redesign.js` **41/41** · `0` CSP/hex/banned-copy violations |

---

## 2. Complete Release History (`Cycle 1` → `v55`)

### `v55` (`5171144` / `bhu@1ede837`, `UI_ASSET_HASH=207d11b5` — live in prod) — UX Overhaul, Centered Booking, Doctor Rx Kits, Clinic Invoice, Live D1 X-Ray Uploads & `clinical-ui-ux` Skill
- **Shell, Profile Menu, Centered Quick-Book, Patient Delete & Queue (`lib/shell.js`, `src/routes/{dashboard,schedule,patients}.js`, `lib/views/{home,settings}.js`, `ui/flows/{30-patients,40-quick-book,80-shell}.js`, `ui/pages/{home_index,search,calendar,appointment_list,patient_detail}.js`, `cleaned-pages/settings.html`, `ui/css/{10-layout,20-components,60-pages,65-glass-motion}.css`):**
  - Uniform `36px` top-right controls (`+ New Patient`, pill `Book`, Bell, Avatar), fixed `dashboard.js` SSR branch select (keeps `ui-branch-select`, dedupes, hides `.ui-branch-group` when `<=1` branch, no double border), and made profile dropdown solid opaque `var(--ui-surface)` (zero bleed-through) with grouped `Clinic & Team` (`My Profile`, `Doctors & Staff` → `/home/settings?tab=users`, `Settings`), `Account` (`Backup & Data`, `Help & FAQ`), and isolated `Sign Out`. Renamed Settings `Users` tab to `Doctors & Staff`.
  - Wrapped `#uiQuickBookPopover` in centered `.ui-modal-backdrop` (routed Calendar empty-slot clicks to it), unified Walk-in/New Patient fields (`First Name *`, `Last Name`, `Mobile *`, `Gender` pills, `Allergies`) with server persistence, fixed `pid` extraction bug in `30-patients.js` for `/home/quickaddpatient` JSON string IDs, and added `"Also schedule an appointment now"` inline toggle inside `#quickAddPatientModal`.
  - Added confirmation-gated `Delete` (`uiConfirm` → `POST /patient/delete`) on Dashboard `Recently Added Patients`, `/home/search`, and `Edit Patient Information` modal footer (attached KPI headers on delete).
  - Removed `In Chair`, `Consult`, and redundant 4-pill stepper clutter from Waiting (`Checked In`) cards in Today's Queue & Appointments List; added `.ui-cancel-btn-compact`.
- **Consultation Flow, Editable Procedures/Conditions, `Prescriptions`, Persistence Fix & Doctor-Specific Quick Apply Kits (`migrations/0012_doctor_rx_kits.sql`, `src/router.js`, `src/data/{clinical,core,state,admin}.js`, `src/{db,mutations}.js`, `src/routes/{dental,settings,shared}.js`, `lib/{seed,views/dental,views/patients}.js`, `cleaned-pages/{dental_consultation,patient_detail}.html`, `cleaned-partials/dc_section1.html`, `ui/pages/{dental_consultation,dc_section1,patient_detail}.js`, `ui/flows/60-clinical.js`, `ui/css/30-consultation.css`):**
  - Fixed `.js-proc-edit` (`data-*`/`data-proc-*` mismatch, `.ui-d-none` toggle, `data-can-edit-price="0"`, `#dcProcCatalog` datalist, `.js-proc-delete` `hx-post` guard), added Edit/Delete to Patient Detail procedures, added `POST /dental/updatecondition` + inline `Edit` right beside `Tooth #XX` in Recorded Tooth Conditions, and highlighted matching rows on tooth click.
  - Rendered `#section2/#section3/#section4` directly inside `#dcSplitLayout` as `.ui-dc-split-full` (keeping `?uxv2=0` fallback), deduped `/dental/billing` fetches, renamed `Rx` → `Prescriptions` across UI/tabs/buttons/Settings (keeping 6 `Quick Rx` chips intact), removed `Procedure Done`, and added step-aware bottom nav (`Continue to Procedures →` → `Continue to Prescriptions →` → `Continue to Billing →` → `Collect & Complete`, hiding `#dcStickySummaryBar`/`#dcPeekSheet` on History & X-Rays).
  - Fixed all 4 missing-prescriptions causes (`/dental/consultationhistory` now loads prescriptions/conditions/exams/notes newest-first, Patient Detail Timeline filters per inner `.ui-visit-entry` newest-first, `dcFlushPendingPrescriptionIfDirty()` auto-saves filled `#rxMedConsult` drafts honoring allergy checks, cleared stale `data-dc-ssr-fresh`).
  - Added `(tenant_id, doctor_id)`-scoped `doctor_rx_kits` table (backfilling legacy `packageRemediesList` to `doctor_id = tenant_id`), `GET /dental/rxkits`, `POST /dental/rxkits/save`, `POST /dental/rxkits/delete` (returning both `kits` and `items`), cleared shared seeded kits in `lib/seed.js`, added inline single-row **Create / Manage My Kits** builder in Prescriptions + per-doctor selector in Settings → `Prescription Kits`, and wired `doctor_rx_kits` into backup/restore & `ALL_TENANT_TABLES`.
- **Billing Fix, Centered Professional Clinic Invoice, Live D1 X-Ray Uploads & Clean Copy (`migrations/0013_patient_file_blobs.sql`, `src/worker.js`, `src/routes/{billing,ops,reports,auth,shared}.js`, `src/data/{core,patients,admin}.js`, `lib/views/{billing,reports,lab}.js`, `ui/flows/{20-cmd-palette,60-clinical,70-darkroom}.js`, `cleaned-pages/{faq,profileview,support,reports}.html`, `cleaned-partials/alertdetails.html`, `ui/pages/{profileview,support}.js`, `ui/css/91-flows-inline.css`, `captured-public-assets/Content/ui/print.css`):**
  - `POST /patient/savebill` returns `HX-Retarget: #consultBillResult` + `HX-Reswap: innerHTML` on HTTP 400/409 and `htmx:beforeSwap` guards `#section4`; invoice money fields switched to `type="text" inputmode="decimal"` with currency/comma stripping (`parseMoneyInputUi` + `80-shell.js` + `.ui-clinical-feedback` class fix in `validateConsultBillingForm`); manual custom charge edits clear `sourceProcIds`; `/report/reports?module=billing` SSR-renders `Billing & Ledger` directly.
  - Built unified centered `.ui-invoice-sheet` (`max-width: 720px; margin: 0 auto`, crisp horizontal rules, right-aligned `tabular-nums`, bold totals, clinic logo/name/address, doctor name/qualification/reg, attending doctor, contact, patient name/mobile, authorized signature) wired to `View Invoice`, `Print Receipt`, `.js-print-procedures-bill`, `Preview & Print`, and Reports Billing Ledger.
  - Added `patient_file_blobs` table (`d1:` / `d1-thumb:` keys, magic-byte validation, 1 MB raw / 200 KB thumb caps, strict `tenant_id` isolation, security headers) + client-side Canvas resize for >950 KB images, set `hasFileStorage = true`, removed `"Reference Log Only"` and `"Allot to Lab"`, simplified active X-ray uploader, and moved `X-Rays & Files` to the **last tab** on both Consultation and Patient Detail.
  - Removed all `Cloud Sync`, `isolated clinic workspace`, `AS Lab`, `JSON`, and `Cloudflare D1` jargon from UI/FAQ/Support/Alerts/Profile/Privacy (`0` hits) and updated FAQ lab workflow to `Ordered → Try-In → Ready → Fitted`.
- **Workspace UI/UX Skill & Web-Researched Polish (`.agents/skills/clinical-ui-ux/SKILL.md`, `ui/css/{10-layout,20-components,60-pages,65-glass-motion,91-flows-inline}.css`, `captured-public-assets/Content/ui/print.css`):**
  - Created `.agents/skills/clinical-ui-ux/SKILL.md` (Ceramic Enamel & Clinical Teal token system, Dental PMS/EHR rules, NN/G progressive disclosure/form/modal hierarchy, Linear/Stripe/Notion menu grouping, invoice typography/alignment, WCAG 2.2 AA, CSP/copy invariants).
  - Applied dual-coded `6×6px` `::before` dots on status pills, `--ui-teal-dark` contrast, `tabular-nums lining-nums`, `:focus-visible` & danger focus rings, baseline-aligned DOB/Age/Guardian inputs in `#pdFullEditForm`, modal padding rhythm, rotating `<details>` chevrons, `prefers-reduced-motion` animation/GPU resets, `44×44px` mobile/coarse touch targets, and undefined token cleanup.
- **Test Fixes (`test_multi_tenant_security.js`, `qa/glass-redesign.js`):** Updated line 541 (`'Encrypted clinic file storage'`), lines 848–871 (streamlined Waiting flow + `__PD_CURRENT_PATIENT__` wait), line 1113 (`offHoursDate` skipping Sunday & past times), and `qa/glass-redesign.js:1154` (return to `/home/index` after `#btnSave` redirects to `/patient/detail`).

### `v54` (`54e6dd4`) — iOS 16px Zoom, Focus Rings, Control Borders, Seed Scrub & Local Storage Tests
- Fixed iOS 16px login/admin input zoom, `:focus-visible` rings, control border visibility across `ui/css/{00-base,20-components,30-consultation,60-pages,90-pages-inline}.css`, scrubbed `lib/seed.js`, updated `test_local_storage.js`, and refreshed `qa/glass-screenshots/*.png`.

### `v53` (`cb8a15f`, `UI_ASSET_HASH=d8411837`) — Human Inspection UX Rewrite, Clinic Logo API, Full-Width Consultation & Billing
- **OpenSpec Change Archived:** `openspec/changes/archive/2026-12-27-human-inspection-ux-rewrite/` (`16/16` tasks complete; `+4 added, ~14 modified, -1 removed` synced across `6` permanent specs; `openspec validate --specs` `8/8 passed`, `84` requirements).
- **Database Migration (`migrations/0011_clinic_logos_and_audit.sql`):** Added dedicated tenant-scoped `clinic_logos (tenant_id PRIMARY KEY, mime_type, data, etag, updated_at)` table (wired into `ALL_TENANT_TABLES` cleanup) and `idx_ui_events_tenant_name_date` index on `ui_events (tenant_id, event_name, event_date)` for after-hours booking override auditing.
- **Tenant-Scoped Clinic Logo API & Unified Print Letterhead (`src/routes/settings.js`, `src/data/{admin,core,mappers}.js`, `lib/shell.js`, `cleaned-pages/profileview.html`, `ui/pages/profileview.js`, `ui/flows/60-clinical.js`, `lib/views/billing.js`, `print.css`, `80-mobile.css`):**
  - Added `GET`/`HEAD`/`POST`/`DELETE /api/clinic-logo` and `POST /api/clinic-logo/delete` validating PNG/JPG magic bytes + MIME (250 KB cap, rejecting SVG/HTML with HTTP 400), serving with `Cache-Control: private, max-age=3600, must-revalidate`, `Vary: Cookie`, and `ETag`/`304`, verified by new Suite 6d multi-tenant isolation tests in `test_multi_tenant_security.js`.
  - Reused the unified clinic letterhead across Onboarding, `Print Rx`, `Invoice/Receipt`, and `Case Paper`, hid sticky Consultation chrome (`#dcHeaderCard`, `#dcPeakEndBar`, `#dcStickySummaryBar`, `#dcPeekSheet`, `#tabs1`) in `@media print` to eliminate patient-name overlap, and added direct `View Invoice` + `Print Receipt` actions on invoice cards.
- **Full-Width Consultation Tabs, Odontogram & 3-Choice Condition → Procedure Pop-up (`cleaned-pages/dental_consultation.html`, `cleaned-partials/dc_section1.html`, `ui/pages/{dental_consultation,dc_section1}.js`, `src/routes/dental.js`, `lib/views/dental.js`, `ui/css/{30-consultation,90-pages-inline}.css`):**
  - Retired the narrow Visit Cart rail under feature flag `consultationUxV2`/`patientsUxV2` (`body.ui-ux-v2`, default on, `?uxv2=0` fallback), promoting `Procedures`, `Rx`, and `Billing` to full-width tabs with a compact sticky bottom bar (`#dcStickySummaryBar` + `#dcPeekSheet` tap-to-peek, mobile bottom-nav offset) and fixed full-width Billing jump.
  - CSS-cropped baked-in SVG tooth numbers for ~1.8× larger teeth with one crisp FDI label + 52 anatomical `aria-label`s, enforced three distinct section names (`Tooth Conditions`, `Clinical Exam & Patient Notes`, `Medical History & Allergies`), removed `"Click to toggle"`, `"Save Information"`, and empty Vitals boxes, and applied `>=1200px` 2-column chart+notes layout.
  - Added explicit 3-choice Condition → Procedure pop-up (`Add to Procedures`, `Add to treatment plan`, `Record Condition Only (Nil Cost)`) with `Missing` recording directly at ₹0/Nil, explicit `unitPrice × toothCount = total`, zero hidden `₹1,000` default, and UI + server-side role-gated cost enforcement.
- **Booking, Walk-in, Clinic Hours, Check-in Priority Queue & Patients Rewrite (`ui/flows/40-quick-book.js`, `src/routes/{schedule,patients}.js`, `lib/views/{home,patients}.js`, `ui/pages/home_index.js`, `cleaned-pages/{search,patient_detail}.html`):**
  - Fixed Walk-in orphaned selectors, full-name splitting, `dialCode` phone normalization, unique existing-patient auto-resolution, date-change `#eventTime` slot rebuild, and popover fallback clamping.
  - Replaced hardcoded `09:00 AM–08:30 PM` server bounds with tenant `timingsList` validation (hydrated on all pages), allowing after-hours bookings with a non-blocking warning (`X-Dentagram-After-Hours: 1`) + `ui_events` audit log.
  - Pinned `In Chair → Checked In` patients at the top of Today's Queue and Appointments List with 1-click `Consult`, restored desktop `+ New Patient` on `/home/search`, and tightened Patient Detail spacing.

### `v52` (`UI_ASSET_HASH=d4d5352a` — live in prod) — UI/UX Accessibility Fixes & Human-Psychology UX Upgrades
- **OpenSpec Changes Archived:**
  - `openspec/changes/archive/2026-12-26-ui-ux-accessibility-and-layout-fixes/` (`13/13` tasks complete; `+1 added, ~5 modified`).
  - `openspec/changes/archive/2026-12-26-human-psychology-ux-upgrade/` (`12/12` tasks complete; `+2 added, ~4 modified`; `openspec validate --specs` `8/8 passed`, `81` requirements).
- **Round 1 — Accessibility, Responsive Touch Targets, Z-Index & Spec Hygiene (`ui/tokens.css`, `ui/css/*.css`, `ui/flows/20-cmd-palette.js`, `ui/flows/70-darkroom.js`, `ui/flows/80-shell.js`, `lib/views/dental.js`, `lib/views/settings.js`, `qa/glass-redesign.js`):**
  - Hid closed off-canvas sidebar drawer (`<=991px`) via `visibility: hidden; pointer-events: none` + `syncDrawerInert()` (`inert`/`aria-hidden`) eliminating all offscreen Tab stops (`.ui-modal-close` at `left=-59` and sidebar links).
  - Closed the `767.98px` → `768px` tablet touch-target breakpoint hole, raised all remaining `<=768px` controls (`#togglePasswordBtn`, `#toggleAdminPw`, `.social-pill`, `.vid-pill`, `#searchPageSize`, `.page-link`, `a.AlPatientName.ui-srch-name-link`, `a.ui-recent-avatar`, `select#LnameC`, `a#tab3`) to `>=44×44px`, and kept raw checkboxes/radios compact (`24×24px`) inside `>=44px` labels.
  - Wired `Ctrl+K` / `Cmd+K` on `<=991px` to open and focus `#mobSearch`.
  - Normalized monotonic z-index tokens (`fab: 30 < backdrop: 1040 < drawer: 1045 < popover: 1055 < modal: 1060 < toast: 1080`).
  - Cleared Consultation `Visit Cart` FAB overlap over odontogram teeth (`#28`, `#44`, `#45`), aligned Follow-Up calendar button flush with `#followDate`, fixed Mobile Login `.login-legal` orphaned separator wrap, removed remaining `"R2"` UI copy, replaced hardcoded `fas fa-rupee-sign` with `fas fa-money-bill-alt`, and fixed `qa/glass-redesign.js` CSRF `Origin` + `bypassCSP` + `holdToConfirm: true`.
- **Round 2 — Human-Psychology UX Upgrades (`ui/css/20-components.css`, `cleaned-pages/{lab,reports,appointment_list}.html`, `ui/flows/{30-patients,80-shell}.js`, `ui/pages/{search,lab,reports,appointment_list,expenses,inventory}.js`, `lib/views/reports.js`):**
  - Added delegated `Escape`-to-clear on all `input[type="search"]` bars and desktop `/home/search` auto-focus with `Enter` (Consultation) / `Shift+Enter` (Patient Detail).
  - Added zero-retype search-to-create prefill from `/home/search` into `openUnifiedAddPatientModal` (Mobile if `>=7` digits, else First/Last Name).
  - Aligned `#labStatusFilter` to canonical 4 stages (`Ordered`, `Try-In`, `Ready`, `Fitted`), added 1-click `Clear` filter chips on Lab & Appointments, added 1-click empty-state recovery CTAs (Lab Partners, Appointments, Reports), isolated Reports `#GenerateReport` (`btn-outline-primary`) with auto-apply selects, added `<16ms` pending CSS (`.htmx-request`, `[aria-busy="true"]`), and added double-submit guards + `Escape` dismissal + batch-entry focus return on Expenses & Inventory.

### `v51` (`24b9800` / `76d613a` / `bhu@3d8efe9`) — Full UX Overhaul & Live Browser QA Fixes
- **OpenSpec Change Archived:** `openspec/changes/archive/2026-12-26-full-ux-overhaul/` (`16/16` tasks complete; `+7 added, ~6 modified` synced into `6` permanent specs under `openspec/specs/`; `openspec validate --specs` `8/8 passed`).
- **Master Settings & Data Entry Fixes (`src/routes/settings.js`, `lib/views/settings.js`, `lib/views/dental.js`, `ui/css/50-settings.css`):**
  - Made `code` optional with auto-generation (`BRN-###`, `FEE-###`, `PROC-###`, `CON-###`) and `Auto` placeholders across all 4 coded catalogs so users can add entries without typing codes manually.
  - Formatted `procedures` currency on save/update, in Settings tables, and in Consultation's `#dcProcCatalog` datalist (`₹6,800`, `₹8,500`).
  - Removed sticky quick-add header clipping and added right padding on Settings `<select>` controls to stop text/chevron overlap.
- **Chairside Consultation Overhaul (`cleaned-pages/dental_consultation.html`, `cleaned-partials/dc_section1.html`, `lib/views/dental.js`, `ui/pages/dental_consultation.js`, `ui/pages/dc_section1.js`, `ui/css/30-consultation.css`, `ui/css/60-pages.css`, `ui/css/90-pages-inline.css`):**
  - Converted Visit Cart `#section2` (Procedures) and `#section3` (Rx) tables into compact stacked line-item cards with zero horizontal clipping inside `#dcVisitRail`, and enabled single-open accordion behavior (`Procedures` open by default; expanding another collapses siblings).
  - Moved clickable color-coded `Apply Condition` chips directly beneath the Odontogram (merging legend swatches + action buttons) above `Recorded Dental Conditions`, fixed `"CCaries"` toast prefix duplication, synced odontogram tooth badges on HTMX condition delete (`htmx:afterSwap`), raised `.ui-flow-toast` above `.ui-rail-toggle-btn` (`bottom: 132px`), and fixed `<1200px` odontogram horizontal overflow.
  - Removed duplicate `"Repeat Last Rx"` button (keeping canonical `"Copy Last Visit Rx"`), added 1-click alert chips to `Medical History & Allergies` modal (removing redundant `FIELD / VALUE` and 4-row consent summary tables), grouped `History` by visit encounter date, and added a compact mobile sticky patient bar (`Details` toggle).
- **Scheduling, Edit Modal & Queue Polish (`ui/flows/40-quick-book.js`, `ui/flows/60-clinical.js`, `ui/pages/appointment_list.js`, `cleaned-pages/home_index.html`, `ui/pages/home_index.js`):**
  - Fixed blank `Edit Appointment` modal body on `/calendar/index`, excluded the edited `eventId` from `isBookedFallback` self-conflict warnings, and renamed the Edit dismiss button to `Close` (distinct from `Cancel Appointment`).
  - Deduplicated branch options by name in `hydrateDoctorContext()`, hid `.ui-select-wrap` cleanly when single-branch selects are hidden (`:has(> select.d-none)`), surfaced direct `Complete` stage actions on `/home/appointmentlist`, fixed Getting Started `"Add Patient"` first-click attribute (`data-ui-action="new-patient"`), and added live `hydrateSummaryCards()` + `loadDayStrip(dayOffset)` updates on Dashboard mutations.
- **Patient Timeline, Lab, Reports, Copy & Global Chrome (`lib/views/patients.js`, `cleaned-pages/patient_detail.html`, `ui/pages/lab.js`, `cleaned-pages/lab.html`, `cleaned-pages/reports.html`, `cleaned-pages/patientconnect.html`, `lib/shell.js`, `ui/flows/80-shell.js`, `ui/css/10-layout.css`, `ui/css/20-components.css`):**
  - Grouped same-day Patient Detail `Timeline` entries into collapsible encounter cards and hid the redundant `Billing Details` right-sidebar accordion (keeping `Medical Conditions & Alerts` accessible).
  - Collapsed `/lab/laboratory` row status controls into one canonical 4-stage pipeline (`Ordered | Try-In | Ready | Fitted`), removed left-docking `.ui-drawer` class so Lab modals center cleanly inside a `100vw` backdrop, fixed the 2-row inline upload grid, and replaced raw `"R2"` / `"CLINIC_FILES"` UI copy with plain clinic wording.
  - Removed duplicate `Expenses Log` button on `/report/reports`, fixed `/patientconnect/index` sidebar active key (`patients` instead of `settings`), upgraded `Ctrl+K` Command Palette (`.ui-search-dropdown`) to a centered `640px` overflow-free modal, replaced remaining Bootstrap blue (`#007bff`/`#0d6efd`) active states with Clinic Teal (`var(--ui-teal)`) + high-contrast active badges, separated `Register New Patient` footer buttons (`Cancel` / `Save & Close` / `Save & Book` / `Save & Open Chart`), and scoped `1.2s` hold-to-confirm (`"Hold to permanently clear all data"`) strictly to irreversible permanent deletions while keeping normal row deletes single-click.

### `v50` (`11bd3cc`) — Consolidated 26-Bug Audit Remediation (P0–P3)
- **P0 Data & Backup Integrity (`src/data/admin.js`, `src/data/core.js`, `src/routes/ops.js`, `src/routes/shared.js`):**
  - Added `validateBackupPayload()` (structure, types, finite numbers, unique IDs per table) before any deletion, and `runAtomicBatch()` (single `db.batch(stmts)` with 5,000-statement cap failing cleanly before touching DB) for `replaceFullState`, `clearPatientsData`, `deleteDoctorAccount`, and `createDoctorAccount`.
  - Restored full schema (`bill_payments`, `lab_order_files`, `dental_procedures` price-override columns `catalog_cost`/`price_override_reason`/`price_override_by`, `lab_orders.due_date`, `patient_bills` void columns), exported `bill_payments` in `GET /api/local-store`, preserved server R2 keys (`r2_key`/`thumb_r2_key`/`size_bytes`/`sha256`) for matching file IDs without trusting uploaded keys, and deleted only unreferenced R2 objects post-commit.
  - Raised `MAX_IMPORT_BYTES` to `25 MB` (keeping `MAX_BODY_BYTES` at `512 KB`) and added `ui_events` to `ALL_TENANT_TABLES`.
- **P0 Settings & Consultation CSP (`cleaned-pages/settings.html`, `src/routes/settings.js`, `ui/pages/settings.js`, `lib/shell.js`):**
  - Removed `hx-get`/`hx-swap` from `#settingsWorkspacePanel` and gated `htmx.ajax` on `data-loaded-url !== url` so inner clicks no longer wipe inline edits.
  - Fixed `ReferenceError: entry is not defined` (HTTP 500) in `POST /settings/procedures/update` using `body.code`/`body.name`.
  - Added `"attributesToSettle":["class","width","height"]` to `<meta name="htmx-config">` in `lib/shell.js` eliminating HTMX `style-src-attr` CSP violations.
- **P1 Security, Integrity & Core UX (`src/auth.js`, `src/routes/auth.js`, `src/routes/ops.js`, `src/data/settings.js`, `src/routes/schedule.js`, `ui/flows/40-quick-book.js`, `ui/pages/dental_consultation.js`, `ui/css/30-consultation.css`):**
  - Required & verified `currentPassword` on `POST /onboarding/profile` once `profileCompleted` is true, and on destructive ops (`/api/local-store/import`, `/reset`, `/clear-patients`) with CSP-safe password confirmation modal in `ui/pages/profileview.js`.
  - Added atomic `consumeRateLimit` (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`) before password verification + `releaseRateLimitAttempt` on valid login; split doctor limits into `ip:<ip>` (8), `acct:<id>|<ip>` (8, cleared on success), and `acct_wide:<id>` (30, with `console.warn` alert).
  - Added `sanitizeReturnUrl` rejecting control chars/backslashes (`[\u0000-\u001f\u007f\\]`), `//`, invalid URI sequences, and `/account/` or `/admin/` on raw and decoded values.
  - Required `patient_id` for existing patients in Quick Book; server returns HTTP 400 listing matches on ambiguous duplicate names.
  - Disabled destructive stored-bill currency conversion and client-supplied exchange-rate persistence (`ponytail:` comment for future display-only conversion).
  - Unified mobile/tablet Visit Cart drawer lifecycle (`<= 1199px`), removing `.d-none` and calling `showAllRailCards()` when opening; replaced 3 missing FA 5.0.10 icons (`fa-tooth` → `fa-notes-medical`, `fa-prescription` → `fa-prescription-bottle-alt`, `fa-file-invoice-dollar` → `fa-money-bill-alt`).
- **P2/P3 Hardening, A11y & Polish:**
  - Replaced unsalted SHA-256 admin cookie `pwfp` with `AUTH_SECRET`-keyed HMAC-SHA256 (invalidates old admin cookies on deploy); made `getAdminTokenVersion` fail closed (`null`) on DB error; confirmed `/account/logoff` `token_version` bump is intentional global logout.
  - Moved `pulse.lastPatient` to `sessionStorage` and cleared both storages on sign-out (`ui/flows/00-core.js`, `ui/flows/20-cmd-palette.js`).
  - Gracefully skipped R2-only binary assertions in `test_multi_tenant_security.js` on HTTP 503; updated `verify.js` and `test_multi_tenant_security.js` for `currentPassword` reauth.
  - Scrubbed prod URL/local path/IDs from `HANDOFF_ADDON_QA_REALTIME.md` (verified `audit/` contains only synthetic fixtures).
  - Made procedure `code` optional (`placeholder="Auto"`) with inline `.ui-alert-error` + `aria-invalid="true"`; raised all mobile/coarse touch targets to `>= 44×44px` including horizontally scrollable odontogram `.tooth` strip; anchored closed tablet drawer with `pointer-events: none; right: 0; transform: translate3d(100%, 0, 0)`.
  - Completed all 8 minor UI polish items (`patientconnect.html`, `dental_consultation.html`, `lib/shell.js`, `ui/pages/reports.js`, `ui/css/80-mobile.css`, `ui/pages/dental_consultation.js`, `lib/views/dental.js`, `ui/flows/40-quick-book.js`, `src/routes/schedule.js`).

### `v49` (`650ab0e` / `bhu@0b602a2` — currently live in prod) — Live Chromium QA Fixes
- Fixed Master Settings HTMX 400 validation swaps & SSR double-fetch (`data-loaded-url`, `syncTabFromUrl(false)`), auto-generated `PROC-XXX` codes.
- Replaced 5 missing FA 5.1+ classes (`fa-receipt`, `fa-pen`, `fa-user-check`, `fa-user-slash`, `fa-wallet`) with FA 5.0.x equivalents.
- Eliminated remaining `href="javascript:void(0)"` pills and `/home/index#quickAdd` links; aligned desktop dup-tab hiding to `>= 1200px`; expanded `>= 44×44px` touch floor to `(pointer: coarse), (max-width: 767.98px)`; accepted `?id=` alongside `?patientid=` on patient routes.

### `v48` (`c674473` / `bhu@82f482b`) — FontAwesome Webfont Diet (`-1.59 MiB`)
- Pruned 12 legacy non-`woff2` font files (`.eot`, `.svg`, `.ttf`, `.woff`) from `captured-public-assets/Content/webfonts/`, keeping only 3 `.woff2` files (`108.8 KiB` total) with `font-display:swap`; pruned `ASSETS.json` (`74` → `62`), cutting `public/` by `-50.5%`.

### `v47` (`52df836` / `bhu@8615269`) — Zero Runtime `cssText`, Explicit `esbuild`, D1 `LEFT JOIN` & Keyboard UX
- Removed last runtime `el.style.cssText` (`ui/ui-motion.js`); declared `"esbuild": "^0.28.2"` in `package.json`; rewrote `24` active-patient `NOT EXISTS` filters to tenant-scoped `LEFT JOIN patients`; routed raw `.innerHTML` writes through `window.uiSwapHtml`; added 1-click **Repeat Last Rx** and `j`/`k` keyboard navigation in `lab.js`, `appointment_list.js`, `patientconnect.js`.

### `v46` (`293d0c5` / `bhu@590bed3`) — Full Audit Remediation, Strict `style-src 'self'` & 6-Monolith Split
- Burned down `451+` inline `style=` and `21` `<style>` blocks to `0`/`0` under strict `style-src 'self'` CSP (`includeIndicatorStyles: false`).
- Decomposed 6 monoliths into modular domains: `src/worker.js` → `13` `src/routes/*.js`, `src/db.js`+`src/mutations.js` → `10` `src/data/*.js` (exact barrel parity `84/84` & `60/60`), `lib/views.js` → `9` `lib/views/*.js` (`58/58`), `ui/ui-flows.js` → `10` `ui/flows/*.js` (`esbuild`), `ui/ui.css` → `13` `ui/css/*.css`.
- Added migration `0010_v46_audit_and_indexes.sql` (procedure price-override audit columns, `ui_events`, `bill_payments` backfill, index cleanup), scoped APIs (restricting `/api/local-store` to backup/export), `window.uiSwapHtml()`/`window.uiFetch()`, `POST /dental/reopenconsultation`, `db.batch()` counts, GitHub Actions CI (`.github/workflows/ci.yml`), and static-only PWA (`ui/manifest.webmanifest`, `ui/sw.js`).
- Deleted `184` empty `catch {}` blocks, all `location.reload()` calls in `ui/`, and dead jQuery/FullCalendar/DataTables hooks.

### `v45` (`95af4bb`) — Chairside Visit Cart, Inline Settings Edit & Asset Hashing
- Shipped stacked Consultation Visit Cart (`>= 1200px` pinned + `768–1199px` tablet drawer), `Ctrl+K` WhatsApp pill, Next Patient workflow, 4-group HTMX inline-edit Master Settings, popover status stepper, automatic `UI_ASSET_HASH` rewriting, and package rename to `dentagram`.

### `v44` (`b01fb95`) — Security Lockdown & Zero Legacy 2013 Vendors
- Retired **1.31 MB** of 2013 vendors (`jQuery 1.9`, `moment.js`, `FullCalendar`, `ZingChart`) in favor of native SVG 15-day chart + vanilla CSS-Grid Calendar; trimmed sidebar `15` → `6`; deleted legacy Express/Vercel runtimes (`server.js`, `api/index.js`, `vercel.json`); locked down `script-src 'self' 'wasm-unsafe-eval'`, PBKDF2-100k auth, fail-closed CSRF + `src/router.js` POST-only guards, `token_version` session revocation, and atomic inventory/payment SQL.

### `v40`–`v43` (`d635da0` → `6479f06`) — Scheduling, Calendar, Billing & R2 Fail-Closed Polish
- **`v43` (`6479f06`):** Fixed inline payment 404 (`/patient/addpayment`) and blocked closed-day bookings.
- **`v42` (`890f6a6`):** Fewer-click booking workflows, full weekday slot engine fix, and closed-day calendar shading.
- **`v41` (`0167c09`):** Fail-closed R2 upload availability, single-row desktop calendar toolbar, Rx chips, 2×2 mobile lab actions, WCAG AA contrast fixes.
- **`v40` (`d635da0`):** Day strip, Next chip, Calendar events/toolbar, Quick-Book, Posters, Search, FAQ, and Admin table/password toggle polish.

### `v30`–`v39` (`5ece6e5` → `fc08f3f`) — Darkroom, R2 X-Rays, Legal Pages & Glass Redesign
- **`v33`–`v39` (`fc08f3f`, `695cfa4`, `76a2488`):** Glass/UX redesigns, true 1:1 native pixel Darkroom X-ray viewer, R2 binary upload & Lab patient/allotment APIs + multi-tenant IDOR tests.
- **`v30` (`5ece6e5`, `9e2fd7c`):** Removed Tamil assets, added 14-currency settings engine, and added `/privacy` (DPDP) and `/terms` legal pages.

### `Cycle 1`–`v29` (`5473ab5` → `081376b`) — Foundation, Multi-Tenant D1 & Rust WASM Kernel
- **`v29` / Cycle 2 (`258d424`, `081376b`):** Zero-patient empty seed, offline zero-dependency Rust `wasm32` clinical compute kernel (`wasm/pulse-compute`: packed filtering, batch billing, slot masks, FDI odontogram summaries), canonical shell chrome (`lib/shell.js`), `.ui-responsive-cards` mobile tables, pruned 266 unreferenced assets & 8 dead partials, and closed 14 live browser QA bugs.
- **Cycle 1 (`64756e6`, `9145c0a`):** Initial Cloudflare Workers + D1 multi-tenant architecture, unified booking modal, odontogram/EMR clinical workspace, and 0-Axe accessibility baseline.

---

## 3. Architecture Map (Current File Layout)

| Layer | Entry / Barrel | Domain Modules | Notes |
| :--- | :--- | :--- | :--- |
| **Worker & Routing** | `src/worker.js`, `src/router.js`, `src/security.js`, `src/auth.js`, `src/messaging.js` | `src/routes/` (`13` files): `admin`, `auth`, `billing`, `connect`, `dashboard`, `dental`, `lab`, `ops`, `patients`, `reports`, `schedule`, `settings`, `shared` | `78` POST-only paths + `/settings/[a-z]+/(?:update|delete)`; strict `script-src` + `style-src 'self'` |
| **Data & D1 SQL** | `src/db.js`, `src/mutations.js`, `migrations/0001..0013` | `src/data/` (`10` files): `admin`, `billing`, `clinical`, `core`, `inventory`, `mappers`, `patients`, `queries`, `settings`, `state` | Exact CJS/ESM barrel parity; `requireTenantId` enforced on every query; `0012` (`doctor_rx_kits`) & `0013` (`patient_file_blobs`) live |
| **SSR Shell & Views** | `lib/shell.js`, `lib/views.js`, `lib/store.js`, `lib/seed.js` | `lib/views/` (`9` files): `billing`, `dental`, `helpers`, `home`, `lab`, `misc`, `patients`, `reports`, `settings` | `lib/seed.js` is actively imported by `lib/store.js:1` (do **not** delete) |
| **HTML Templates** | Compiled to `src/generated/templates.js` | `cleaned-pages/` (`19` files), `cleaned-partials/` (`9` files) | `0` inline `<script>`, `0` `<style>`, `0` `style=`, `0` `on*=`, `0` duplicate `id=` |
| **Global Client JS** | `ui/flows/index.js` → `public/ui/ui-flows.js` | `ui/flows/` (`10` files): `00-core`, `10-sync`, `20-cmd-palette`, `30-patients`, `40-quick-book`, `50-billing`, `60-clinical`, `70-darkroom`, `80-shell`, `index` | Plus `ui/ui-a11y.js`, `ui/ui-motion.js`, `ui/pulse-wasm.js`, `ui/prepaint.js`, `ui/doctor-init.js`, `ui/htmx.min.js`, `ui/sw.js` |
| **Page Scripts** | Copied & minified via `esbuild` → `public/ui/pages/` | `ui/pages/` (`23` files) | `0` empty `catch`, `0` `location.reload`, `0` `/api/local-store` outside `profileview.js` |
| **Stylesheets** | `ui/tokens.css` + `ui/css/*.css` → `public/ui/ui.css` | `ui/css/` (`13` files): `00-base`, `10-layout`, `20-components`, `30-consultation`, `40-calendar`, `50-settings`, `60-pages`, `65-glass-motion`, `70-utilities`, `80-mobile`, `90-pages-inline`, `91-flows-inline`, `92-worker-inline` | `0` hardcoded hex, `0` readable `<12px`, `44px` mobile/coarse touch targets |
| **Build, WASM & CI** | `scripts/build-assets.js`, `scripts/build-wasm.js`, `.github/workflows/ci.yml` | `wasm/pulse-compute/` (`pulse-compute.wasm`), `ASSETS.json` (`62` entries) | `npm run build:assets` (`esbuild 0.28.2`, `0` warnings); `npm run wasm:test` (`cargo test --offline`) |

---

## 4. Verification Baseline (`v55`)

| Check / Suite | Result | Details |
| :--- | :---: | :--- |
| `npm run build:assets` | **PASS** | `UI_ASSET_HASH=207d11b5`, `0` `esbuild` warnings (`104` assets, `19` pages, `9` partials) |
| `npm run db:migrate:local` & `remote` | **PASS** | `0012_doctor_rx_kits.sql` & `0013_patient_file_blobs.sql` applied locally & remotely |
| `npm run verify` | **PASS (`37/37`)** | Isolated local Wrangler + D1 (`0001`–`0013`), `62/62` `ASSETS.json`, Rust WASM runtime + `cargo test --offline` |
| `npm run test:security` | **PASS (`20/20`)** | Multi-tenant IDOR, XSS/CSV neutralization, CSRF `403`, mutating GET `405`, strict CSP, reauth isolation, Suite 7 Chromium E2E, **Suite 7b D1 X-ray blob upload/magic-byte/headers/IDOR & Rx kit isolation (executed natively, not skipped)**, Suite 8 rate limiting |
| `node qa/glass-redesign.js` | **PASS (`41/41`)** | Login glass/motion, Dashboard glass/tabs/handoff/hold-to-confirm/origin-modal/pin-isolation, CSP & 6 inherited pages |
| Static Hygiene & Copy Audit (`v55`) | **PASS** | `0` inline `style=`/`on*=`/`<style>`/`cssText`, `0` hardcoded hex in `ui/css/*.css`, `0` new undefined `--ui-*` tokens, `0` banned UI copy hits (`Cloud Sync`, `isolated clinic workspace`, `AS Lab`, `Reference Log Only`, `Procedure Done`, `Cloudflare D1`) |
| Live Browser E2E (`1440×900`, `v55`) | **PASS** | All 13 screenshots verified (`0` page errors, `0` CSP violations): Dashboard, opaque Profile Dropdown, centered Quick-Book/Walk-in, New Patient w/ inline schedule, Odontogram inline Edit, Procedure Edit + Print Bill, inline doctor Rx Kit builder + Apply Kit, full-width Billing w/ formatted currency, centered Clinic Invoice, History w/ saved Rx, active X-Ray uploader + D1 thumb, Patient Detail w/ aligned DOB/Age/Guardian & Delete Patient, clean FAQ |
| Live Production Smoke Check (`v55`) | **PASS** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev` (`/account/login` `HTTP 200`, `/sw.js` & assets serving `207d11b5`) |

---

## 5. Engineering Invariants & Gotchas (Do Not Break)

1. **Always run `npm run build:assets`** before local Playwright tests or deploys (`wrangler deploy` runs it automatically via `[build]`). Never edit `public/` or `src/generated/templates.js` by hand (both are gitignored).
2. **Preserve strict CSP (`script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`):** Never add inline `style="..."`, `<style>`, `el.style.cssText`, `on*=` attributes, inline `<script>`, or `href="javascript:..."`. Keep `<meta name="htmx-config" content='{"includeIndicatorStyles":false,"attributesToSettle":["class","width","height"]}'>` in `lib/shell.js`.
3. **Destructive ops require reauth (`v50`):** `POST /api/local-store/import`, `/reset`, and `/clear-patients` require `{ currentPassword }` verified against `doctor_accounts.password_hash`.
4. **Backup restore atomicity & R2 safety (`v50`):** Always validate full backup payload + unique IDs before deletion, execute via `runAtomicBatch` (single `db.batch(stmts)`), never trust client-supplied `r2_key` values, and delete only unreferenced R2 objects after DB commit succeeds.
5. **Auth fail-closed & rate limits (`v50`):** Keep `getAdminTokenVersion` fail-closed (`null` on DB error), keep `consumeRateLimit` atomic before password check, and keep HMAC-SHA256 `adminPasswordFingerprint` keyed by `AUTH_SECRET`. Note: deploying `v50` invalidates pre-`v50` admin cookies.
6. **Use `window.uiSwapHtml(el, html)`** whenever injecting HTML strings that may contain `hx-*` attributes so HTMX hydrates new elements immediately.
7. **Add every new strictly-mutating route to `src/router.js`** (`MUTATING_POST_ONLY_PATHS` / `MUTATING_POST_ONLY_PATTERNS`). Never merge `{ ...query, ...body }` on writes.
8. **Never edit deployed D1 migrations (`0001`–`0013`).** Add `migrations/0014_*.sql` for future schema changes. Avoid `>10`-branch `UNION ALL` in D1 — use `db.batch([...])`.
9. **Keep `<!--new design start-->` / `<!--new Design End-->`** markers in `cleaned-pages/settings.html` and keep `lib/seed.js` intact.
10. **Keep `HANDOFF_CREDENTIALS.local.md`, `local_clinic_store.json`, and `Dentagram-Doctor-Launch-Demo.mp4` out of git.**
11. **Windows Defender note:** Avoid inline `node -e` one-liners that import `child_process` (`spawn`/`execSync`) — put scripts in `.js` files on disk instead.
12. **D1 file uploads (`v55`):** `hasFileStorage = true` uses `patient_file_blobs` (`d1:` / `d1-thumb:` keys, 1 MB raw cap) whenever `env.CLINIC_FILES` (R2) is unbound; keep magic-byte checks and `tenant_id` scoping on both paths, and remember unauthenticated `/account/login` renders `<meta name="r2-enabled" content="false">` solely because R2 itself isn't bound.
13. **Follow `.agents/skills/clinical-ui-ux/SKILL.md`** on UI/UX changes (Ceramic Enamel & Clinical Teal tokens, zero hardcoded hex, `tabular-nums`, dual-coded status pills, plain clinic copy, `>=44×44px` mobile/coarse targets).

---

## 6. Operational Runbook (Commands)

```powershell
# Build & verify locally
npm run build:assets
npm run db:migrate:local
npm run verify
npm run test:security
node qa/glass-redesign.js

# Deploy to Cloudflare Workers + remote D1
npm run db:migrate:remote
npm run deploy

# Push both GitHub remotes (origin = plusedigital/main, bhu = bhu/maini)
git push origin main
$bhuCommit = git commit-tree "HEAD^{tree}" -p "bhu/maini" -m "feat(v52): <summary>"
git push bhu "${bhuCommit}:refs/heads/maini"

# Rotate Admin password (update gitignored HANDOFF_CREDENTIALS.local.md afterwards)
npx wrangler secret put ADMIN_PASSWORD
```

---

## 7. Remaining External Actions & Future Backlog

### Release State (`v55`)
- **Live & Synced:** `v55` (`UI_ASSET_HASH=207d11b5`) is deployed live on Cloudflare Workers (`pulse-digital-clinic.pulse-clinic-in.workers.dev`), remote D1 migrations `0001`–`0013` are applied, and code is pushed to both GitHub remotes (`origin/main` `5171144`, `bhu/maini` `1ede837`). Note: `HANDOFF.md` update itself may be uncommitted if edited post-push. Installed Antigravity design plugins: **Mobbin** & **Stitch Design** (plus `.agents/skills/clinical-ui-ux/SKILL.md`). Hard-refresh (`Ctrl+Shift+R`) once if a browser holds an older service worker cache.

### Requires External Owner Action
1. **Enable Cloudflare R2 (`CLINIC_FILES`) — optional upgrade from D1 1 MB X-ray fallback:** Enable R2 in Cloudflare Dashboard (currently blocked by `code: 10042`) → `npx wrangler r2 bucket create pulse-clinic-files` → uncomment `r2_buckets` in `wrangler.jsonc:26–32` → `npm run deploy` → re-run `npm run test:security`.
2. **Live SMS / WhatsApp Business API Credentials:** Configure `SMS_API_KEY` / `WHATSAPP_API_KEY` and wire a provider adapter in `src/messaging.js` before flipping `live: true`.
3. **Git History Scrub (`C1`):** Tracked files at `v50` are clean; run `git filter-repo` only if historical commits must be purged before making repositories public.
4. **Custom SVG Tooth Artwork (`C3`) & PWA Square Icons (`P7`):** Replace `captured-public-assets/Content/images/dental/` PNGs/SVGs and add `192×192` + `512×512` PNGs to `ui/manifest.webmanifest`.
5. **Repo / Worker Naming Cleanup:** Optionally rename `bhu` branch `maini` → `main`, rename Worker `pulse-digital-clinic` → `dentagram`, and move historical `audit/` PNG screenshots (`25.57 MB`) out of git.

### Deferred Multi-PR Engineering Enhancements
1. **Display-Only Multi-Currency Conversion:** Store original currency on each bill (`currency_code`) and convert for display only (replacing the `ponytail:` disabled conversion in `src/data/settings.js`).
2. **Retire Bootstrap 4 + FontAwesome CSS + `@layer` CSS Refactor:** Migrate remaining Bootstrap classes to `ui/css/70-utilities.css`, swap FA icons to inline SVG `<symbol>` sprite, and wrap CSS in `@layer`.
3. **Frontend Route Code-Splitting:** Lazy-load `ui/flows/70-darkroom.js`, `ui/flows/40-quick-book.js`, and split `ui/css/60-pages.css` per route in `scripts/build-assets.js`.
