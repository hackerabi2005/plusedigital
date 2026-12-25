# Dentagram — Complete Engineering, Architecture & QA Handoff (`v50`)

> **Repository:** `c:\Users\Abish\Desktop\REA`  
> **Platform:** **Dentagram** — Multi-tenant Dental Clinic Management System (PMS/EMR) on **Cloudflare Workers + Normalized Cloudflare D1 SQLite** (with Cloudflare R2 `CLINIC_FILES` ready to enable), featuring per-doctor `tenant_id` isolation, PBKDF2-SHA256 (`100,000` iterations) auth with atomic DB rate-limiting, strict **`script-src 'self' 'wasm-unsafe-eval'`** and **`style-src 'self'`** CSP, fail-closed CSRF + centralized `src/router.js`, modular domain architecture (`src/routes/`, `src/data/`, `lib/views/`, `ui/flows/`, `ui/css/`), `esbuild` bundling/minification, automatic `UI_ASSET_HASH` rewriting, static-only PWA (`ui/manifest.webmanifest` + `ui/sw.js`), GitHub Actions CI (`.github/workflows/ci.yml`), HTMX, and Rust WASM (`wasm/pulse-compute`).  
> **Last Updated:** `2026-12-25 IST`  
> **Companion Files:**
> - Git-ignored local credentials & account identifiers (**never commit**): `HANDOFF_CREDENTIALS.local.md`
> - OpenSpec permanent specs (`8` capabilities, `71` requirements, `0` active changes): `openspec/specs/`
> - Archived OpenSpec changes (`5`): `openspec/changes/archive/*`
> - Marketing video (untracked binary — **keep out of git**): `Dentagram-Doctor-Launch-Demo.mp4`
> - QA & security suites: `verify.js`, `test_multi_tenant_security.js`, `qa/glass-redesign.js`

---

## 1. Live Production vs Local `main` (`v50`) State

| Resource | Current Verified State |
| :--- | :--- |
| **Live Production URL** | `https://pulse-digital-clinic.pulse-clinic-in.workers.dev` (currently serving **`v49`**, `UI_ASSET_HASH=ec7498e0`; **`v50` is ready on local `main` and pending `npm run deploy` + git push**) |
| **Doctor Sign-In / Admin Portal** | `/account/login` (`HTTP 200`) · `/admin/login` (`HTTP 200`) |
| **Active Remote Worker** | Deployed via `npm run deploy` (`wrangler deploy`); inspect live versions/rollbacks via `npx wrangler deployments list` (internal Worker UUIDs omitted from tracked repo docs) |
| **Remote Cloudflare D1** | `pulse-clinic-db` — migrations **`0001`–`0010` applied** locally and remotely |
| **Remote Cloudflare R2 (`CLINIC_FILES`)** | **Deferred** until R2 is enabled in Cloudflare Dashboard (`code: 10042`). `r2_buckets` stays commented out in `wrangler.jsonc:26–32`; app exposes `hasFileStorage` / `<meta name="r2-enabled">` and fails closed (`HTTP 503`) on binary upload endpoints |
| **Worker Secrets & Vars** | `AUTH_SECRET`, `ADMIN_PASSWORD`, `CLINIC_PASSWORD` |
| **Local Git `main`** | **`11bd3cc`** (`v50`, `9` commits ahead of `origin/main` `650ab0e` — not yet pushed/deployed) |
| **Git `origin` (`hackerabi2005/plusedigital`, `main`)** | **`650ab0e`** (`v49`) |
| **Git Mirror (`bhu`: `hackerabi2005/bhu`, `maini`)** | **`0b602a2`** (`v49`, exact `650ab0e^{tree}`) |
| **Built Asset Lockstep (`v50`)** | `UI_ASSET_HASH=93367a2d` computed recursively across `ui/` by `scripts/build-assets.js` (`esbuild 0.28.2`, `0` warnings) |
| **Built Payload Summary (`v50`)** | `ui.css` `232.05 KiB` · `ui-flows.js` `248.84 KiB` · `tokens.css` `5.42 KiB` · `src/generated/templates.js` `218.53 KiB` |

---

## 2. Complete Release History (`Cycle 1` → `v50`)

### `v50` (`11bd3cc` — local `main`, pending deploy/push) — Consolidated 26-Bug Audit Remediation (P0–P3)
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
| **Data & D1 SQL** | `src/db.js`, `src/mutations.js`, `migrations/0001..0010` | `src/data/` (`10` files): `admin`, `billing`, `clinical`, `core`, `inventory`, `mappers`, `patients`, `queries`, `settings`, `state` | Exact CJS/ESM barrel parity (`84/84` & `60/60`); `requireTenantId` enforced on every query |
| **SSR Shell & Views** | `lib/shell.js`, `lib/views.js`, `lib/store.js`, `lib/seed.js` | `lib/views/` (`9` files): `billing`, `dental`, `helpers`, `home`, `lab`, `misc`, `patients`, `reports`, `settings` | `lib/seed.js` is actively imported by `lib/store.js:1` (do **not** delete) |
| **HTML Templates** | Compiled to `src/generated/templates.js` | `cleaned-pages/` (`19` files), `cleaned-partials/` (`9` files) | `0` inline `<script>`, `0` `<style>`, `0` `style=`, `0` `on*=`, `0` duplicate `id=` |
| **Global Client JS** | `ui/flows/index.js` → `public/ui/ui-flows.js` | `ui/flows/` (`10` files): `00-core`, `10-sync`, `20-cmd-palette`, `30-patients`, `40-quick-book`, `50-billing`, `60-clinical`, `70-darkroom`, `80-shell`, `index` | Plus `ui/ui-a11y.js`, `ui/ui-motion.js`, `ui/pulse-wasm.js`, `ui/prepaint.js`, `ui/doctor-init.js`, `ui/htmx.min.js`, `ui/sw.js` |
| **Page Scripts** | Copied & minified via `esbuild` → `public/ui/pages/` | `ui/pages/` (`23` files) | `0` empty `catch`, `0` `location.reload`, `0` `/api/local-store` outside `profileview.js` |
| **Stylesheets** | `ui/tokens.css` + `ui/css/*.css` → `public/ui/ui.css` | `ui/css/` (`13` files): `00-base`, `10-layout`, `20-components`, `30-consultation`, `40-calendar`, `50-settings`, `60-pages`, `65-glass-motion`, `70-utilities`, `80-mobile`, `90-pages-inline`, `91-flows-inline`, `92-worker-inline` | `0` hardcoded hex, `0` readable `<12px`, `44px` mobile/coarse touch targets |
| **Build, WASM & CI** | `scripts/build-assets.js`, `scripts/build-wasm.js`, `.github/workflows/ci.yml` | `wasm/pulse-compute/` (`pulse-compute.wasm`), `ASSETS.json` (`62` entries) | `npm run build:assets` (`esbuild 0.28.2`, `0` warnings); `npm run wasm:test` (`cargo test --offline`) |

---

## 4. Verification Baseline (`v50` — `11bd3cc`)

| Check / Suite | Result | Details |
| :--- | :---: | :--- |
| `npm run build:assets` | **PASS** | `UI_ASSET_HASH=93367a2d`, `0` `esbuild` warnings |
| `node --check` | **PASS** | `0` syntax errors across all edited JS files (`src/`, `lib/`, `ui/`, `verify.js`, `test_multi_tenant_security.js`) |
| Static CSP & Hygiene Audit | **PASS** | `style=`: **`0`** · `<style>`: **`0`** · `.cssText`: **`0`** · `href="javascript:"`: **`0`** · hardcoded hex in `ui/css/`: **`0`** |
| `npm run verify` | **PASS (`37/37`)** | Isolated local Wrangler + D1 (`0001`–`0010`), `62/62` `ASSETS.json`, Rust WASM runtime + `cargo test --offline`, including `currentPassword` reauth on clear-patients |
| `npm run test:security` | **PASS (`19/19`)** | Multi-tenant IDOR, XSS/CSV neutralization, CSRF `403`, mutating GET `405`, strict CSP, reauth rejection + 200 clear-patients isolation, graceful R2 `503` skip, brute-force checks, Playwright E2E |

---

## 5. Engineering Invariants & Gotchas (Do Not Break)

1. **Always run `npm run build:assets`** before local Playwright tests or deploys (`wrangler deploy` runs it automatically via `[build]`). Never edit `public/` or `src/generated/templates.js` by hand (both are gitignored).
2. **Preserve strict CSP (`script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`):** Never add inline `style="..."`, `<style>`, `el.style.cssText`, `on*=` attributes, inline `<script>`, or `href="javascript:..."`. Keep `<meta name="htmx-config" content='{"includeIndicatorStyles":false,"attributesToSettle":["class","width","height"]}'>` in `lib/shell.js`.
3. **Destructive ops require reauth (`v50`):** `POST /api/local-store/import`, `/reset`, and `/clear-patients` require `{ currentPassword }` verified against `doctor_accounts.password_hash`.
4. **Backup restore atomicity & R2 safety (`v50`):** Always validate full backup payload + unique IDs before deletion, execute via `runAtomicBatch` (single `db.batch(stmts)`), never trust client-supplied `r2_key` values, and delete only unreferenced R2 objects after DB commit succeeds.
5. **Auth fail-closed & rate limits (`v50`):** Keep `getAdminTokenVersion` fail-closed (`null` on DB error), keep `consumeRateLimit` atomic before password check, and keep HMAC-SHA256 `adminPasswordFingerprint` keyed by `AUTH_SECRET`. Note: deploying `v50` invalidates pre-`v50` admin cookies.
6. **Use `window.uiSwapHtml(el, html)`** whenever injecting HTML strings that may contain `hx-*` attributes so HTMX hydrates new elements immediately.
7. **Add every new strictly-mutating route to `src/router.js`** (`MUTATING_POST_ONLY_PATHS` / `MUTATING_POST_ONLY_PATTERNS`). Never merge `{ ...query, ...body }` on writes.
8. **Never edit deployed D1 migrations (`0001`–`0010`).** Add `migrations/0011_*.sql` for future schema changes. Avoid `>10`-branch `UNION ALL` in D1 — use `db.batch([...])`.
9. **Keep `<!--new design start-->` / `<!--new Design End-->`** markers in `cleaned-pages/settings.html` and keep `lib/seed.js` intact.
10. **Keep `HANDOFF_CREDENTIALS.local.md`, `local_clinic_store.json`, and `Dentagram-Doctor-Launch-Demo.mp4` out of git.**
11. **Windows Defender note:** Avoid inline `node -e` one-liners that import `child_process` (`spawn`/`execSync`) — put scripts in `.js` files on disk instead.

---

## 6. Operational Runbook (Commands)

```powershell
# Build & verify locally
npm run build:assets
npm run db:migrate:local
npm run verify
npm run test:security

# Deploy to Cloudflare Workers + remote D1
npm run db:migrate:remote
npm run deploy

# Push both GitHub remotes (origin = plusedigital/main, bhu = bhu/maini)
git push origin main
$bhuCommit = git commit-tree "HEAD^{tree}" -p "bhu/maini" -m "feat(v50): <summary>"
git push bhu "${bhuCommit}:refs/heads/maini"

# Rotate Admin password (update gitignored HANDOFF_CREDENTIALS.local.md afterwards)
npx wrangler secret put ADMIN_PASSWORD
```

---

## 7. Remaining External Actions & Future Backlog

### Immediate Release Action (`v50`)
- Commit `HANDOFF.md`, run `npm run deploy` to ship `v50` (`11bd3cc`) to Cloudflare Workers, and push `origin/main` + `bhu/maini` (note: pre-`v50` admin cookies will need fresh sign-in after deploy).

### Requires External Owner Action
1. **Enable Cloudflare R2 (`CLINIC_FILES`):** Enable R2 in Cloudflare Dashboard → `npx wrangler r2 bucket create pulse-clinic-files` → uncomment `r2_buckets` in `wrangler.jsonc:26–32` → `npm run deploy` → re-run `npm run test:security` to exercise Section 7b live R2 checks.
2. **Live SMS / WhatsApp Business API Credentials:** Configure `SMS_API_KEY` / `WHATSAPP_API_KEY` and wire a provider adapter in `src/messaging.js` before flipping `live: true`.
3. **Git History Scrub (`C1`):** Tracked files at `v50` are clean; run `git filter-repo` only if historical commits must be purged before making repositories public.
4. **Custom SVG Tooth Artwork (`C3`) & PWA Square Icons (`P7`):** Replace `captured-public-assets/Content/images/dental/` PNGs/SVGs and add `192×192` + `512×512` PNGs to `ui/manifest.webmanifest`.
5. **Repo / Worker Naming Cleanup:** Optionally rename `bhu` branch `maini` → `main`, rename Worker `pulse-digital-clinic` → `dentagram`, and move historical `audit/` PNG screenshots (`25.57 MB`) out of git.

### Deferred Multi-PR Engineering Enhancements
1. **Display-Only Multi-Currency Conversion:** Store original currency on each bill (`currency_code`) and convert for display only (replacing the `ponytail:` disabled conversion in `src/data/settings.js`).
2. **Retire Bootstrap 4 + FontAwesome CSS + `@layer` CSS Refactor:** Migrate remaining Bootstrap classes to `ui/css/70-utilities.css`, swap FA icons to inline SVG `<symbol>` sprite, and wrap CSS in `@layer`.
3. **Frontend Route Code-Splitting:** Lazy-load `ui/flows/70-darkroom.js`, `ui/flows/40-quick-book.js`, and split `ui/css/60-pages.css` per route in `scripts/build-assets.js`.
