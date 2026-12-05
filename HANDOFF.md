# Pulse Digital Clinic — Project Handoff Document

> **Repository**: `c:\Users\Abish\Desktop\REA`  
> **Target Reconstructed**: Pulse PMS (`mydigitalclinic.net`) — 100% local offline clone with upgraded UI/UX, durable local storage, HTMX, and WebAssembly  
> **Live Site Safety**: Zero requests or writes were made to live `mydigitalclinic.net`.

---

## 1. Quick Start

```bash
# Start local server (default port 3000)
npm start

# Run end-to-end persistence, HTMX, WASM & scroll-motion tests
node test_local_storage.js

# Run full 42-check route, API, asset & workflow parity suite
npm run verify
```

### Key Local URLs
| Page | URL |
| :--- | :--- |
| Dashboard | `http://localhost:3000/home/index` |
| Login | `http://localhost:3000/account/login` |
| Calendar | `http://localhost:3000/calendar/index` |
| Appointment List | `http://localhost:3000/home/appointmentlist` |
| Patient Detail | `http://localhost:3000/patient/detail?patientid=2223997` |
| Dental Consultation (Odontogram) | `http://localhost:3000/dental/consultation?patientid=2223997` |
| Laboratory | `http://localhost:3000/lab/laboratory` |
| Reports | `http://localhost:3000/report/reports` |
| Patient Connect | `http://localhost:3000/patientconnect/index` |
| Search | `http://localhost:3000/home/search` |
| Settings | `http://localhost:3000/home/settings` |
| Local Store Snapshot API | `http://localhost:3000/api/local-store` |

---

## 2. Architecture & Directory Map

### Backend (`server.js` + `lib/`)
Refactored from a 2,755-line monolith into a modular, 65% smaller backend:
- `server.js` (491 lines) — HTTP router, static/asset & `.wasm` (`application/wasm`) server, extension-guarded static file resolver, and HTML head injector (`UI_HEAD`).
- `lib/seed.js` (129 lines) — Default clinic seed dataset (`patients`, `appointments`, `checkins`, `dentalConditions`, `dentalProcedures`, `prescriptions`, `notes`, `labOrders`, `communicationsList`, and settings catalogs).
- `lib/store.js` (116 lines) — Atomic JSON disk persistence (`local_clinic_store.json`, overrideable via `CLINIC_STORE_PATH`), seed merge/reset helpers, and phone/date/INR formatters.
- `lib/views.js` (232 lines) — Schema-driven `SETTINGS_SCHEMAS` table renderer (collapsed 13 repetitive table builders into one) and HTMX-enhanced HTML partial builders.

### Frontend (`ui/`)
- `ui/tokens.css` (90 lines) — Single source of truth for design tokens (ceramic enamel `#F6F8F8`, clinical teal `#0B6466`, spacing, radii, shadows, z-index scale) + `@font-face` rules for local `Atkinson Hyperlegible Next` (`ui/fonts/*.woff2`).
- `ui/ui.css` (~320 lines, reduced 94% from 4,676 lines) — Upgraded clinical teal theme, frosted-glass sticky header, high-contrast active tabs and day-scroller, responsive 390px mobile layout (0px horizontal overflow), smooth scroll motion, and `.ui-scroll-top` control.
- `ui/htmx.min.js` — Vendored offline HTMX v2.0.4 powering declarative partial swaps (`hx-get`, `hx-post`, `hx-target`, `hx-swap`).
- `ui/pulse-compute.wasm` (357 bytes) + `ui/pulse-wasm.js` (71 lines) — Zero-dependency compiled WebAssembly binary and JS wrapper (`window.pulseWasm`) exporting:
  - `netAmount(cost, discount)` — net billing calculation
  - `pendingBalance(bills)` — linear-memory pending balance aggregation
  - `scoreMatch(query, text)` — case-insensitive prefix (`100`) / substring (`60`) / miss (`0`) search scorer
- `ui/ui-flows.js` (197 lines) — Patient search WASM ranking, `localStorage` snapshot sync on load and after HTMX/jQuery mutations, keyboard shortcuts (`Ctrl+K`, `/`), horizontal wheel scrolling on the day strip, and scroll-state classes (`ui-scrolled`, `ui-scrolled-deep`).
- `ui/ui-a11y.js` (35 lines) — Landmark roles, icon `aria-hidden`, auto `aria-label` on icon-only controls, `Escape` modal dismissal, and `htmx:afterSwap` re-enhancement.

### Pages, Partials & Assets
- `cleaned-pages/` — All 16 primary HTML views.
- `cleaned-partials/` — 25 HTML/JSON partials (including `homeweekly2.json`).
- `captured-public-assets/` — 288 local static assets (including SVG odontogram teeth `11–48` and `51–85`).
- `api/index.js` & `vercel.json` — Serverless deployment entrypoint packaged with `cleaned-pages`, `cleaned-partials`, `captured-public-assets`, `lib`, and `ui`.
- `STACK.md`, `API_MAP.md`, `ROUTES.md` — Technical teardown, endpoint reference, and route inventory.

---

## 3. Local Storage & Persistence Design

1. **Server JSON Store (`local_clinic_store.json`)**:
   - Every mutating endpoint (`quickaddpatient`, `saveevent`, `deleteevent`, `patientcheckin`, `patientcheckout`, `savepatientnote`, `savebill`, `payment`, `patientdentaldetailconditions`, `addprocedure`, `addprescription`, `addlaborder`, `sendcommunication`) writes atomically (`*.tmp` → `renameSync`).
   - File is git-ignored in `.gitignore`.
   - Tests can isolate state via `CLINIC_STORE_PATH=/path/to/store.json`.
2. **Browser `localStorage` Sync**:
   - Synced automatically to `localStorage['pulse.clinicStateSnapshot']` on page load and after mutating HTMX/jQuery requests.
3. **Management APIs & Console Utilities**:
   - `GET /api/local-store` — Inspect current persisted state and record counts.
   - `POST /api/local-store/import` — Restore state from a JSON snapshot.
   - `POST /api/local-store/reset` — Reset cleanly back to seed data.
   - Browser console: `window.pulseLocalStore.sync()`, `.getSnapshot()`, `.reset()`, `.restoreFromBrowser()`.

---

## 4. Technical Teardown Summary (`mydigitalclinic.net`)

- **Rendering**: ASP.NET MVC 5 hybrid server-rendered HTML + AJAX-injected Razor HTML partials + Bootstrap 4 / AdminLTE / jQuery + ZingChart HTML5 canvas. No WebGL/3D pipeline (`webgl` on `<html>` is Modernizr feature detection).
- **Animation**: CSS3 transitions/keyframes + jQuery DOM transitions + upgraded `prefers-reduced-motion`-safe smooth scroll and sticky header elevation.
- **Textures / Visual Assets**: Vector SVG dental odontogram teeth (`11–48` permanent, `51–85` deciduous) styled via CSS filters (`drop-shadow`, `hue-rotate`, `sepia`) for clinical conditions, plus raster UI icons.

---

## 5. Verification Status

| Suite | Result | Coverage |
| :--- | :--- | :--- |
| `node test_local_storage.js` | **PASSED** | Disk persistence across server kill/restart (9 collections), real browser `WebAssembly.instantiate` (`netAmount`, `pendingBalance`, `scoreMatch`), live HTMX partial swap, `localStorage` sync, scroll motion, reset API, 0 page errors |
| `npm run verify` (`verify.js`) | **42/42 PASSED** | All 16 primary routes, 20 backend/partial APIs, 288-item `ASSETS.json` manifest, 4 clinical workflows |
| Visual & A11y Audit (Desktop 1366px + Tablet 768px + Mobile 390px) | **VERIFIED** | Multi-iteration Playwright + Axe-core loop confirming **0** Axe violations (down from 165), **0** legacy indigo leaks (down from 37), **0** broken images, **0px** horizontal overflow across all 16 routes, crisp secondary button hierarchy, deduplicated DataTables controls, and clean `/account/login` desktop header |

---

## 6. Cleanup & Git Consolidation

- Removed **~59.5 MB** of unused archive/screenshot folders (`docs/`, `captured-pages/`, `captured-partials/`, `screenshots/`, `screenshots_verification_loop/`, `ui-loop/`, `unslop/`, `journeys/`, `captured-api-responses/`) and **105** one-off root debug scripts/PNGs.
- Added in-memory template and static path caching plus security headers (`X-Content-Type-Options`, `Referrer-Policy`) in `server.js`.
- Consolidated all local branches (`journeys`, `unslop`) into `main` with a clean working tree.
