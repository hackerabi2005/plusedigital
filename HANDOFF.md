# Dentagram — Complete Engineering & QA Handoff

> **Repository:** `c:\Users\Abish\Desktop\REA`  
> **Platform:** **Dentagram** — Multi-tenant Dental Clinic Management System on **Cloudflare Workers + Normalized Cloudflare D1 SQLite** (with Cloudflare R2 `CLINIC_FILES` ready to enable), featuring per-doctor `tenant_id` partitioning, PBKDF2-SHA256 (`100,000` iterations) authentication, streamlined 4-field clinic onboarding, Admin Doctor Provisioning Portal (`/admin/login`, `/admin/doctors`), real-time `Asia/Kolkata` (IST) clinical & financial KPIs, `Appointment Timings`-driven slot engine, unified Add Patient modal, inline Quick-Book popover, actionable `Billing & Ledger` cashbook, unified Patient/Consultation Billing & Rx workspaces, collision-free Odontogram charting with auto-saving exam notes, Lab Due Date tracking, WhatsApp Web recall (`wa.me`), `1080×1080` PNG Clinic Posters, **light frosted-glass UI + micro-interactions + 70-Law UX redesign (`ux-laws-complete-redesign`, local `UI_ASSET_VER = '39'` / tooth SVGs `?v=38`; live prod still `?v=37`)**, HTMX, and Rust WebAssembly helpers (`wasm/pulse-compute`).  
> **Last Updated:** `2026-12-20` (IST)  
> **Companion Files:**  
> - Git-ignored local passwords & IDs (**never commit**): `HANDOFF_CREDENTIALS.local.md`  
> - OpenSpec permanent specs (`8` capabilities, `71` requirements, `0` active changes): `openspec/specs/`  
> - Archived OpenSpec changes (`5`): `openspec/changes/archive/2026-12-18-full-ui-ux-overhaul/`, `2026-12-18-clinic-workflow-and-ux-overhaul/`, `2026-12-20-glassmorphism-redesign/`, `2026-12-20-ui-ux-overhaul-and-wasm-optimization/`, `2026-12-20-ux-laws-complete-redesign/`  
> - Marketing / Doctor walkthrough video (untracked binary, Remotion 4.0.550): `Dentagram-Doctor-Launch-Demo.mp4`  
> - Earlier real-time & clinical safety ledger add-on: `HANDOFF_ADDON_QA_REALTIME.md`  
> - Glass & motion Playwright QA script + screenshots: `qa/glass-redesign.js`, `qa/glass-screenshots/`  
> - Security & Playwright E2E regression suite: `test_multi_tenant_security.js`  
> - Full end-to-end verification suite: `verify.js`

---

## 1. Live Production State vs. Local Workspace State

### 1A. Live Production State (Deployed & Verified)

| Resource | Live Remote Status |
| :--- | :--- |
| **Live Base URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev` |
| **Doctor Sign-In URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev/account/login` (`HTTP/1.1 200 OK`) |
| **Admin Portal URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev/admin/login` |
| **Active Remote Worker (`100%`)** | **`c5ef8216-8ec7-4504-b9ce-6e3b514d2cf8`** (**`?v=37`**, deployed `2026-12-20T06:22:24Z`) — includes Phase Q (`?v=36`) + Phase R (`glassmorphism-redesign` + 10 micro-interactions + Social SVG route fix) |
| **Worker Name & Config** | `pulse-digital-clinic` (`wrangler.jsonc`, compatibility date `2026-12-09`, `nodejs_compat`, Smart Placement, `REQUIRE_AUTH = "true"`) |
| **Remote Cloudflare D1 (`pulse-clinic-db`)** | `783bb76d-1773-4f28-b344-83ea7619a54d` — **All migrations `0001`–`0009` applied** (including `0009_lab_due_date.sql`) |
| **Remote Cloudflare R2 (`CLINIC_FILES`)** | **Deferred until R2 is enabled in Cloudflare Dashboard** (`code: 10042` / `pulse-clinic-files` not yet created). `r2_buckets` is commented out in `wrangler.jsonc` (`L26–L32`); Worker degrades gracefully via `state.r2Enabled = Boolean(env && env.CLINIC_FILES)` (returns `503` only on binary R2 upload endpoints). |
| **Live `/admin/doctors` & Secrets** | `1` real doctor account (`DG-1001`, `Abishek S` / `rkds`). Doctor password is not stored in repo files — reset or provision doctors anytime from `/admin/doctors`. Configured Worker secrets: `AUTH_SECRET`, `ADMIN_PASSWORD`, `CLINIC_PASSWORD`. |
| **Previous Remote Deploys** | `abe839be-2f28-48a3-a40e-3b4ed3ad9425` (`?v=36`), `7d49b071-53f1-4973-be43-c4f78afd6faa` (`?v=35`), `9ab46094-216c-4f70-9337-d85a67dd29b1` (`?v=30`), `3b63ea8e-942f-4b14-a55d-ad541ee4d412` (`?v=29`), `486a2899-6a7b-434e-bf8e-7f3a4125c7b9` (`?v=28`) |

### 1B. Local Workspace State (`ux-laws-complete-redesign`, Ahead of Live `?v=37` Production)

| Area | Local Workspace Status |
| :--- | :--- |
| **Git `HEAD` & Remote** | `HEAD` at `695cfa4` (`origin`: `https://github.com/hackerabi2005/plusedigital.git` at `c6641c6`). Ready to commit & push after re-verification gate. |
| **Working Tree** | `40` entries (`34` modified tracked files + `6` untracked paths): Phases N–S (`?v=33`–`?v=38` / `UI_ASSET_VER = '39'`), integrated `f948d6b` backend fix, `ui/ui-motion.js`, `migrations/0009_lab_due_date.sql`, `openspec/`, `qa/glass-redesign.js`, `qa/glass-screenshots/`, `ASSETS.json`, `verify.js`, `test_multi_tenant_security.js`, `wrangler.jsonc`, `HANDOFF.md`, plus untracked `Dentagram-Doctor-Launch-Demo.mp4` (**keep out of git**). |
| **Integrated Swarm Branch** | **`f948d6b`** (`swarm-fixer-backend-e5cea5ab`: patient file `fileCount`/`reportCount` + lab CSV/report `allottedFiles` & `Tooth`/`Allotted X-Rays` columns) cleanly integrated into `src/worker.js` while preserving `hydrateLabDueDates()` (`dueDate`). `swarm-fixer-ux-4606db17` and `swarm-fixer-views-2654cc3f` had no commits beyond `695cfa4` and clean working trees. |
| **Asset Version** | `UI_ASSET_VER = '39'` in `lib/shell.js` and `cleaned-pages/{account_login,admin_login,admin_doctors,doctor_onboarding}.html` (minor note: tooth SVGs in `cleaned-partials/dc_section1.html:131` still read `?v=38`). **Live Cloudflare production is still `?v=37` (`c5ef8216-8ec7-4504-b9ce-6e3b514d2cf8`) until redeployed.** |
| **OpenSpec State** | **`0` active changes**; **`8 / 8` main specs valid** (`71` requirements total). `ux-laws-complete-redesign` (`?v=38`) synced and archived at `openspec/changes/archive/2026-12-20-ux-laws-complete-redesign/`. |
| **Dashboard Polling** | `15000` ms visible-tab poll in `ui/ui-flows.js` preserved intact. |

---

## 2. What Was Built & Fixed

### Phases A–P (`?v=1`–`?v=35`) — Foundation, Multi-Tenant D1, R2 Lightbox & UI/UX Overhaul
- **Phases A–L (`?v=1`–`?v=30`):** Normalized Cloudflare D1 SQLite (`0001`–`0007`), composite `tenant_id` partitioning, PBKDF2-SHA256 (`100,000` iter) per-doctor auth, D1 brute-force rate limiting, Admin provisioning portal, first-login onboarding, atomic `bill_payments` ledger CRUD, IST `Asia/Kolkata` KPIs, Rust WASM (`wasm/pulse-compute`), drug-allergy/anticoagulant cross-checks, legal pages (`/privacy`, `/terms`), Tamil asset removal (`5ece6e5`), and 14-currency engine.
- **Phases M–O (`?v=31`–`?v=34`):** `0008_r2_files_and_lab_allotment.sql`, lossless R2 radiograph/PDF endpoints with magic-byte/MIME/extension validation (`detectSafeFileFormat`), SHA-256 digests, 1:1 Darkroom Lightbox, Lab allotment, and `/home/inventory`.
- **Phase P (`?v=35`, archived `full-ui-ux-overhaul`):** 3-tier control heights, grouped 4-section expanded sidebar with zero-FOUC persistence, `Ctrl+K` Command + Patient finder, inline tabbed Patient Detail workspace, unified Billing & Rx partials (`buildUnifiedBillingLedgerHtml`, `buildUnifiedRxHtml`), mobile `2×8` Odontogram Quadrant Grid, and tab-only Reports with universal CSV export.

### Phase Q (`?v=36`, archived `clinic-workflow-and-ux-overhaul`)
- **Design System & Chrome:** Fixed `enhanceSelectCarets()`, raised checked radio/checkbox specificity above Bootstrap 4, added `--ui-font-num` (`tabular-nums`, non-slashed zeros), compacted desktop sidebar items to `36px` with sticky `.ui-sidebar-foot`, removed topbar currency popover and inline `Advanced Search`, standardized modal `aria-hidden="true"` and `Cancel` labels.
- **Scheduling & Booking:** Added `buildClinicSlotsForDate()` and `formatTime12h()` hydrated via `window.__CLINIC_TIMINGS__`, standardized 12-hour `hh:mm AM/PM` formatting, rebuilt Book Appointment into a compact single-picker (`344px` tall, `<select id="eventTime">` with conflict/past-slot logic), fixed 7-day strip clipping at `1280×720`, unified Calendar toolbar, and added Doctor/Date/5-stage filters on Appointments.
- **Add Patient, Directory, Charting & Ops:** Unified `#quickAddPatientModal` (`window.openUnifiedAddPatientModal`), streamlined `/home/search`, fixed Patient Profile tabs & double-wrapped card headers, neutralized Medical Conditions selector default, stripped baked-in grey FDI circles from 52 Odontogram SVGs, added auto-saving Consultation Exam textareas (`window.dcFlushExamIfDirty()`), added `migrations/0009_lab_due_date.sql`, horizontal Lab filters + tabs, Inventory `SKU`/`Reorder Level`/`-1`/`+1`, Expenses `Date`/`Notes`, Patient Connect `wa.me` recall, Patient Guides wrapping, Clinic Posters `1080×1080` PNG export, 4-field Onboarding, and Settings/copy cleanup.

### Phase R (`?v=37`, archived `glassmorphism-redesign` — **Currently Deployed on Cloudflare**)
- **Light Frosted-Glass Visual System (`ui/tokens.css`, `ui/ui.css`, `cleaned-pages/account_login.html`, `cleaned-pages/home_index.html`):**
  - Added glass tokens (`--ui-glass-bg-1/2/3`, `--ui-glass-border`, `--ui-glass-highlight`, `--ui-glass-blur-1/2`, `--ui-glass-shadow-1/2`, `--ui-bg-gradient`, `--ui-orb-1/2/3`, `--ui-hold-ms: 1200ms`, `--ui-spring`, `--ui-ease-out-expo`).
  - Added fixed ambient gradient (`body::before`) and 3 slow-drifting blurred radial-gradient orbs (`body::after`, `z-index: -1`, `pointer-events: none`, `48s` transform-only `@keyframes ui-orb-drift`, paused under `prefers-reduced-motion: reduce`, hidden in print).
  - Mapped 3 frosted surface tiers inside `@supports` (always emitting both `-webkit-backdrop-filter` and `backdrop-filter`):
    - **Tier 1 (`0.68`, `blur(14px)`):** header, sidebar/drawer, `.card`, dashboard panels (`#todayPatients`, `#recentActivityPanel`, `#dailyCount`).
    - **Tier 2 (`0.88`, `blur(22px)`):** `.ui-confirm-dialog`, `.local-modal`, `.ui-quickbook-dialog`, popovers, dropdowns, toasts, dimmed blurred modal backdrop.
    - **Tier 3 (`0.94`, no blur):** dense data tables, forms, odontogram, invoices (prevents double-blur and preserves WCAG AA contrast).
  - Safe fallbacks: opaque surfaces when `backdrop-filter` is unsupported or under `prefers-reduced-transparency: reduce`; on `<= 768px`, card blur is dropped (`none`) and header/drawer blur drops to `8px`.
  - Fixed active Dashboard tab specificity (`a.tsTabs.active` previously beat `.ui-tablist-glide > .tsTabs`, causing `1.31:1` contrast) -> now **`5.37:1`** min contrast over the crisp white gliding pill.
  - Fixed mobile Login `#togglePasswordBtn` specificity (`cleaned-pages/account_login.html`) so it tucks cleanly inside the rounded Password input border (`36×32px`, `6px` right gap) instead of stretching flush to `44px`.
- **10 Dependency-Free Micro-Interactions (`ui/ui-motion.js`, `ui/ui-a11y.js`, `ui/ui-flows.js`, `lib/shell.js`, `lib/views.js`):**
  1. **Toggle slash** (`[data-ui-slash-toggle]` on Login `#togglePasswordBtn`): eye SVG with animated diagonal slash line synced to `aria-pressed` and `"Show password"` / `"Hide password"`.
  2. **Hold to confirm delete** (`uiMotion.bindHoldConfirm` in `openConfirmModal` when `cfg.danger !== false`): `1.2s` linear fill on pointer press or held `Space`/`Enter`, `180ms` spring-back on early release, `aria-describedby` `"Press and hold to confirm"`, `contextmenu` suppressed, short click blocked; `Cancel`/`Escape` unchanged.
  3. **Magnetic primary buttons** (`[data-ui-magnetic]` on Login Sign In, `#homeBookNextSlotBtn`, `#topNewPatientBtn`, `#homeNewPatientBtn`): up to `±6px` cursor pull on fine pointers only, disabled on touch and reduced motion.
  4. **Tab pill glide** (`[role="tablist"]`): single `.ui-tab-pill` sliding/resizing with `ResizeObserver` + `MutationObserver`, preserving `aria-selected` and arrow-key navigation.
  5. **Skeleton to content handoff** (`uiMotion.handoff` + HTMX swap hooks): fades `.ui-loading-skeleton` (`150ms`) and brings new content in with `.ui-enter` (`220ms`).
  6. **Button to process feedback** (`[data-ui-process]`, `uiMotion.process` / `uiMotion.error` on Login Sign In, `#btnSave`, `#uiQuickBookSubmitBtn`): spinner -> check or `.ui-shake`, `aria-busy="true"`, double-submit blocked, polite `#uiMotionLive` sr-only announcement.
  7. **Origin-aware modal windows** (`openModal` / `closeModal` in `ui/ui-a11y.js`): computes `--origin-x`/`--origin-y` from opener rect (center fallback), scales open from `0.92` and shrinks back on close with `transitionend` + `240ms` fallback.
  8. **Expanding header search** (`#desktopSearch.ui-search-expand`, `>= 992px`): compact `220px` pill expanding to `360px` on `:focus-within` / `Ctrl+K`, stays expanded with text, collapses on empty blur.
  9. **Velocity tilt tiles** (delegated on `#appointmentDayScroll .DayScrollItem` and `#AppointmentTimingsdiv .AppointmentTime:not(.is-past)`): speed-based `±6°` tilt on fine pointers only, decays back to `0°`.
  10. **Liquid heart patient pin** (`.ui-heart-btn` per row in `buildRecentActivityHtml()`): unique sanitized `<clipPath>`, animated wave fill on `.is-pinned`, persisted in `localStorage['pulse.pins.<doctorId>']` (cap `50`, isolated per doctor), pinned rows sorted to top.
- **Additional Bug Fixes & Test Hygiene:**
  - **`src/worker.js:1104-1111`:** Added `/content/images/social/` and `/uploads/imagecategories/` exclusions in `handleStaticAssets()` so poster URLs reach the authenticated branded SVG handler (`:1721`) instead of returning a 68-byte blank PNG.
  - **`ASSETS.json`:** Removed the 2 dead Tamil font entries (`NotoSansTamil-OFL.txt`, `NotoSansTamil-Variable.ttf`) skipped after commit `5ece6e5`.
  - **`test_multi_tenant_security.js`:** Dynamically selects an open upcoming `#eventTime` slot (fixes Sunday-schedule timeout on hardcoded `08:15 PM` / `08:00 PM`) and adds `confirmModal(page)` helper to hold `.ui-hold-btn` for `1350ms`.
  - **`verify.js`:** Preserves strict Worker auth (boots isolated local Wrangler D1 with synthetic `DG-VERIFY-1` doctor, supports `CLINIC_PASSWORD` or strict `302`/`401` mode against remote `BASE_URL`), updates stale flash-cookie login / calendar / future-weekday / procedure-isolation / English preset assertions.

### Phase S (`?v=38` / `UI_ASSET_VER = '39'`, archived `ux-laws-complete-redesign` + `f948d6b` — **Local Workspace Only, Pending Redeploy**)
- **Design Tokens, Motion & Undo:** Major Third `1.25×` type scale & `--ui-s7/s8` spacing in `ui/tokens.css`, single-active Dashboard tab pill fix (`bindPills` priority + removed conflicting active CSS), removed `±6°` velocity tilt from `.DayScrollItem`/`.AppointmentTime`, `showToast()` Undo action (`6–8s` timer, `Ctrl+Z`, hover/focus pause, `visibilitychange`/`pagehide` flush), `1.2s` hold-to-confirm reserved for irreversible deletes (including Admin Delete Doctor with impact count) while Expense/Inventory deletes use Undo toast, inline validation helper, and dynamic 14-currency formatting (removed hardcoded INR glyphs/`fmtINR`).
- **Dashboard, Slots & Calendar:** `timingsList` passed into `getBookedTimesForDate` inside `findNextAvailableDateAndSlot`, `blocked_slots` hydrated into `/home/getappointmenttimings` and SSR `/`, SSR single-active IST period tab, non-bookable `ui-slot-break` separators between split shifts, active-tab-scoped legend counts, 7-day strip with open/booked counts + fill micro-bar + `Today`/`CLOSED` badges, single `data-next-open-slot` highlight, clickable KPI links, anchored inline Quick-Book popover (`Existing` / `Walk-in / New` toggle, booked popover `Check In` / `Cancel` / `WhatsApp`), Calendar inline Postel date jump + drag-drop Undo toast, and inline `Reschedule`/`Complete` actions on Appointments.
- **Shell, Patient Workspace, Charting & Ops:** Isolated `Sign Out`, shortened `#desktopSearch` placeholder, `Compact / Expanded` sidebar density toggle, deleted orphaned `buildCurrencyPopoverHtml()`, expanded `QUICK_COMMANDS` + global keyboard shortcuts (`N`, `B`, `G+...`, `Alt+1..7`, `Ctrl+Z`, `?`), upgraded `#quickAddPatientModal` (`Save & Open Chart`, neutral Gender, Postel DOB/phone), segmented directory status pills, compact sticky Patient header + allergy chips + left-rail invoices with `Pay Full`/quick chips, auto-collapsed `#dcExamCard` + numbered `1→5` Consult tabs + Peak-End action bar + Rx quick chips + `Copy Last Visit Rx`, Lab single combobox + `+3d`/`+7d` due chips + `Mark Received` + `Overdue` badge, Reports auto-apply presets + full CSV filter propagation + inline pay + `wa.me` recall, consolidated Patient Connect add-ons + explicit WhatsApp Recall Queue, grouped Settings, `4/4` Onboarding progress + letterhead preview, FAQ search, Social broken-image fallback, Profile currency-conversion preview, and honest `"Cloud Synced (Isolated Clinic)"` copy (`401` draft notices).
- **Integrated Branch Fix (`f948d6b` from `swarm-fixer-backend-e5cea5ab`):** Added `fileCount` & `reportCount` to `GET /api/patients/:pid/files`, switched `/report/export.csv?module=lab` to `db.listLabOrdersWithFiles()` with `Tooth` and `Allotted X-Rays` columns (`sec.safeCsvCell`), and switched the `mod === 'lab'` report loader to `db.listLabOrdersWithFiles()` + `hydrateLabDueDates()` so both `allottedFiles` and `dueDate` are populated.

---

## 3. Architecture & Key File Map

- **`wrangler.jsonc`** — Worker `pulse-digital-clinic`, `DB` D1 binding (`pulse-clinic-db`), `ASSETS` (`./public`), `r2_buckets` (`CLINIC_FILES` commented out pending R2 Dashboard activation).
- **`migrations/0001`–`0009`** — Normalized multi-tenant D1 schema (`0009_lab_due_date.sql` adds `due_date` to `lab_orders`).
- **`src/worker.js`, `src/db.js`, `src/mutations.js`, `src/auth.js`, `src/security.js`** — Worker router (including Social SVG exclusion fix), tenant-scoped D1 queries/mutations, `window.__CLINIC_TIMINGS__` hydration, PBKDF2/HMAC auth, CSP/CSRF/CSV/upload security.
- **`lib/shell.js`, `lib/views.js`, `lib/store.js`** — Shell + `UI_ASSET_VER = '39'` + `/ui/ui-motion.js?v=39`, global `#quickAddPatientModal`, `.ui-search-expand`, sidebar density toggle, liquid-heart rows in `buildRecentActivityHtml()`, scheduling & SSR view builders.
- **`ui/tokens.css`, `ui/ui.css`, `ui/ui-motion.js`, `ui/ui-a11y.js`, `ui/ui-flows.js`, `ui/pulse-wasm.js`** — Major Third scale + glass tokens/tiers/fallbacks, micro-interactions (velocity tilt removed), origin-aware modals, hold-to-confirm, `uiMotion.process`/`handoff`, Undo toasts, inline Quick-Book, Darkroom Lightbox, `15000` ms Dashboard sync poll.
- **`cleaned-pages/*.html` (19), `cleaned-partials/*.html` (9), `scripts/build-assets.js`** — Source templates compiled into `./public` (`92` static assets) and `src/generated/templates.js`.
- **`qa/glass-redesign.js`, `qa/glass-screenshots/`** — Automated glass, contrast, fallback, micro-interaction, UX-laws, and multi-page Playwright QA suite + screenshots (`login-1440.png`, `login-390.png`, `dashboard-1440.png`, `dashboard-modal-1440.png`, `dashboard-390.png`, `live-login-1440.png`, `live-login-390.png`).
- **`openspec/`** — `8` permanent specs (`openspec/specs/*`, `71` requirements) and `5` archived changes (`openspec/changes/archive/*`).

---

## 4. Critical Engineering Invariants (Do Not Break)

1. **Always run `npm run build:assets` before running Playwright QA/security tests or deploying.** (`npm run deploy` runs `build:assets` automatically via `wrangler.jsonc`.)
2. **Always bump `UI_ASSET_VER` in lockstep** across `lib/shell.js` and `cleaned-pages/{account_login,admin_login,admin_doctors,doctor_onboarding}.html` on any `/ui/*` edit (`public/_headers` sets `immutable`).
3. **Never edit applied migrations (`0001`–`0009`).** Add `0010_*.sql` for future schema changes and apply locally (`npm run db:migrate:local`) before remote (`$env:CI='true'; npx wrangler d1 migrations apply pulse-clinic-db --remote`).
4. **Preserve the `15000` ms Dashboard polling interval** in `ui/ui-flows.js` alongside `window.dentagramSync`.
5. **Preserve R2 lossless upload & multi-tenant security invariants** (`detectSafeFileFormat`, SHA-256, `requireTenantId`, atomic `bill_payments` balance checks, `safeCsvCell`, strict `REQUIRE_AUTH`).
6. **Preserve accessibility & fallback invariants:** both `-webkit-backdrop-filter` and `backdrop-filter`, `prefers-reduced-motion: reduce`, `prefers-reduced-transparency: reduce`, mobile card `backdrop-filter: none`, `>= 4.5:1` contrast, `1.2s` hold even under reduced motion, and per-doctor `localStorage` pin scoping.
7. **Never commit secrets or untracked media:** Keep `HANDOFF_CREDENTIALS.local.md` (git-ignored) and `Dentagram-Doctor-Launch-Demo.mp4` out of git.

---

## 5. Verification Status (Local `ux-laws-complete-redesign` + `f948d6b` vs. Live `?v=37`)

| Check / Suite | Scope | Latest Result |
| :--- | :--- | :--- |
| `npm run build:assets` | `./public` (`92` assets) + `src/generated/templates.js` (`19` pages, `9` partials) | **PASS** (rebuilt after `f948d6b` integration; `node --check src/worker.js` exit `0`) |
| `npm run verify` | Isolated local Wrangler D1 (`DG-VERIFY-1`), Stages 0–3 | **PASS (37 / 37)** (re-verified post-`f948d6b`, `0` failures, exit `0`) |
| `node qa/glass-redesign.js` | Isolated local D1: glass tiers, fallbacks, micro-interactions, UX-laws checks, `1280/1440/390` | **PASS (41 / 41)** (re-verified post-`f948d6b`, `0` console/page errors, `0px` overflow, min contrast `5.16:1`) |
| `npm run test:security` | Multi-tenant security + full Chromium Playwright E2E (`test_multi_tenant_security.js`) | **Suites 1–6c + Suite 7 PASS** (re-verified post-`f948d6b`, `0` page errors; Suite 7b expected `503` while R2 is deferred) |
| `openspec validate --specs` | All `8` permanent specs (`71` requirements) | **PASS (8 / 8)** (`0` active changes; `ux-laws-complete-redesign` archived) |
| `npm run deploy` | Cloudflare Workers production (`pulse-digital-clinic`) | **Still live on `?v=37`** (`c5ef8216-8ec7-4504-b9ce-6e3b514d2cf8`, `100%` traffic) — redeploy required to ship `?v=38`/`39` + `f948d6b` |
| Live read-only `/account/login` | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev/account/login` (`1440×900` & `390×844`) | **PASS (13 / 13)** (against live `?v=37`, `HTTP 200`, `0` console/page errors) |

*(Note: `test_multi_tenant_security.js` Playwright E2E should be re-run whenever `wrangler.jsonc` R2 is enabled to verify Suite 7b end-to-end.)*

---

## 6. Remaining Operational Tasks

### 1. Rotate Admin Password (Recommended)
During an earlier local inspection, the admin password in `HANDOFF_CREDENTIALS.local.md` was printed in local tool output (not committed or pushed). Rotate it anytime via:
```powershell
npx wrangler secret put ADMIN_PASSWORD
```
Then update `HANDOFF_CREDENTIALS.local.md` (git-ignored).

### 2. Commit, Push & Redeploy `ux-laws-complete-redesign` + `f948d6b`
Local git (`origin` = `https://github.com/hackerabi2005/plusedigital.git` at `c6641c6`) has `40` uncommitted entries on top of `695cfa4`, and live Cloudflare production is still `?v=37` (`c5ef8216-8ec7-4504-b9ce-6e3b514d2cf8`). After `@verifier` confirms PASS, stage verified files only (do NOT stage `Dentagram-Doctor-Launch-Demo.mp4` or `HANDOFF_CREDENTIALS.local.md`), commit, push `main`, and redeploy when ready:
```powershell
$env:CI='true'; npm run deploy
```

### 3. Minor Follow-Up Hygiene (Optional)
- Align `cleaned-partials/dc_section1.html:131` tooth SVG query string (`?v=38`) with `UI_ASSET_VER` (`'39'`) on the next asset edit.
- If cross-device pinned patients are desired later, migrate `pulse.pins.<doctorId>` from `localStorage` to a D1 table.

### 4. Enable Cloudflare R2 for Binary Radiograph/PDF Uploads (Optional Until Needed)
`r2_buckets` is commented out in `wrangler.jsonc` (`L26–L32`) because R2 is not yet activated on Cloudflare account `4215c7b1b93b98c125b9613600558455` (`code: 10042`). When ready:
1. Open Cloudflare Dashboard -> **R2 Object Storage** -> activate R2.
2. Create the bucket: `npx wrangler r2 bucket create pulse-clinic-files`
3. Uncomment `r2_buckets` in `wrangler.jsonc` and redeploy: `$env:CI='true'; npm run deploy`
4. Re-run `npm run test:security` to confirm Suite 7b passes.

### 5. Optional Post-Launch Roadmap
- Bind a custom clinic domain in Cloudflare Workers.
- Wire live SMS / WhatsApp API keys (`SMS_API_KEY`, `WHATSAPP_API_KEY`) in `src/messaging.js` and enable automated campaign controls in `cleaned-pages/patientconnect.html` (manual `wa.me` recall is already live).
- Add GST / HSN fields and FY sequential invoice numbering if needed for GST-registered clinics.
