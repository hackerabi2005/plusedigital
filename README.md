# Dentagram

Multi-tenant Dental Clinic Management System built on **Cloudflare Workers**, **Cloudflare D1 (SQLite)**, **HTMX**, **server-rendered HTML**, and **Rust WASM** (`wasm/pulse-compute`).

- **Live production:** `https://pulse-digital-clinic.pulse-clinic-in.workers.dev`
- **Doctor sign-in:** `/account/login`
- **Admin doctor provisioning portal:** `/admin/login` → `/admin/doctors`

## Quick Start

```bash
npm install
npm run build:assets   # builds public/ and src/generated/templates.js
npm run dev            # runs Wrangler locally on http://localhost:8787
```

## Build, Test & Deploy Commands

| Command | Purpose |
| :--- | :--- |
| `npm run build:assets` | Copies `captured-public-assets/` + `ui/` → `public/`, compiles `cleaned-pages/` + `cleaned-partials/` → `src/generated/templates.js` |
| `npm run db:migrate:local` | Applies D1 migrations (`migrations/0001`–`0009`) locally |
| `npm run db:migrate:remote` | Applies D1 migrations to remote `pulse-clinic-db` |
| `npm run verify` | Runs isolated Wrangler D1 + `ASSETS.json` + Rust WASM offline checks |
| `npm run test:security` | Runs multi-tenant isolation, auth, CSRF, CSP, billing, and UI Playwright suites |
| `node qa/glass-redesign.js` | Runs visual/contrast/overflow/accessibility verification across desktop & mobile |
| `npm run wasm:test` | Runs `cargo test --offline` for `wasm/pulse-compute` |
| `npm run wasm:build` | Cross-platform Node wrapper (`scripts/build-wasm.js`) rebuilding `ui/pulse-compute.wasm` |
| `npm run deploy` | Builds assets and deploys Worker + static assets to Cloudflare |

## Architecture Overview

- `src/worker.js` — Cloudflare Worker entry point, routing, SSR/HTMX partial responses, REST JSON APIs
- `src/auth.js` — PBKDF2-SHA256 (`100,000` iterations) auth, HMAC-SHA256 doctor/admin/flash cookies, `token_version` & `admin_token_version` revocation, D1 login rate limiting
- `src/security.js` — Strict CSP (`script-src 'self' 'wasm-unsafe-eval'`), fail-closed CSRF (`isSameOriginMutation`), magic-byte upload checks, CSV formula-injection neutralization (`safeCsvCell`)
- `src/db.js` — Tenant-scoped D1 queries, `id_sequences` atomic counters, pre-aggregated KPI & admin stats CTEs
- `src/mutations.js` — Atomic SQL inventory deltas, billing payment reconciliation, settings/expense/clinical mutations
- `lib/shell.js` — Shared 6-item primary navigation rail, topbar, mobile speed-dial FAB, unified Add Patient modal, `UI_ASSET_VER` cache-busting lockstep
- `lib/views.js` — Server-side HTML partial renderers (Appointments queue, Odontogram/Procedures/Rx/Billing, Settings tables, Reports)
- `ui/` — Design tokens (`tokens.css`), styles (`ui.css`), HTMX (`htmx.min.js`), WASM loader (`pulse-wasm.js`), shell/flow logic (`ui-flows.js`), accessibility (`ui-a11y.js`), motion (`ui-motion.js`), synchronous pre-paint (`prepaint.js`, `doctor-init.js`), and externalized page scripts (`ui/pages/*.js`)
- `cleaned-pages/` & `cleaned-partials/` — HTML templates compiled into `src/generated/templates.js`

*(Legacy `server.js`, `api/index.js`, and `vercel.json` were retired in `v44`; Cloudflare Workers + D1 is the single runtime.)*

## Navigation & Low-Click UX (`v44`)

- **6-item primary rail:** `Dashboard`, `Schedule` (`Calendar Diary | Appointments List`), `Patients`, `Billing` (`Billing & Ledger | Expenses`), `Lab & Stock` (`Lab Orders | Inventory Stock`), `Settings` (tabbed HTMX workspace + `Clinic Tools & Engagement` strip).
- **Action-enabled `Ctrl+K`:** Instant WASM-ranked patient rows with live pending due badges and inline `Check In`, `Book`, `Pay`, `EMR`, and `Consult` buttons (`Enter` → Consult, `Shift+Enter` → EMR).
- **Persistent Chairside Consultation (`>= 1200px`):** Odontogram pinned left alongside a sticky right Visit Rail (Procedures, Rx, Billing), plus `+1w`/`+1m`/`+6m` recall chips and `Book 1w Recall` in `#dcPeakEndBar`.
- **Zero legacy 2013 vendors:** `zingchart.min.js`, `jquery-1.9.1.min.js`, `moment.min.js`, and `fullcalendar.js` were replaced by a native inline SVG 15-day chart and a vanilla CSS-Grid calendar.

## Operational Invariants

1. Always run `npm run build:assets` before Playwright tests or deploys.
2. Bump `UI_ASSET_VER` in lockstep across `lib/shell.js`, `cleaned-pages/{account_login,admin_login,admin_doctors,doctor_onboarding}.html`, `cleaned-partials/dc_section1.html`, `ui/pages/*.js` script query params, and `qa/glass-redesign.js` whenever editing `/ui/*` (`public/_headers` serves `/ui/*` as `immutable`).
3. Never edit applied migrations (`migrations/0001`–`0009`); add `0010_*.sql` for schema changes.
4. Keep credentials, `HANDOFF_CREDENTIALS.local.md`, `local_clinic_store.json`, and local video binaries out of git.
5. `CLINIC_FILES` R2 bucket binding is currently deferred in `wrangler.jsonc` until enabled in the Cloudflare Dashboard (binary upload endpoints fail closed with `503`).

See `HANDOFF.md` for live Worker version IDs, D1 IDs, and release history, and `ROUTES.md` / `API_MAP.md` for endpoint details.
