# Agent 5 — Interactive Clinical Flows, Accessibility Runtime, Keyboard/Touch UX & QA Gate

> **Paste-Ready Role Directive**: You are **Agent 5 (Wave 2 — Start AFTER Wave 1 merges into `ui-overhaul-integration`; run in parallel with Agents 3 and 4, then run the final Wave 3 verification after Wave 2 merges)** of a 5-agent UI/UX overhaul for `c:\Users\Abish\Desktop\REA`. Work ONLY in worktree `..\REA-worktrees\agent-5` on branch `fix/agent-5-flows-qa`, test on isolated port `3105` with `$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_5.json"`, and edit ONLY your owned JS/test files below.
> **Confirmed Owner Decisions**: (1) **NO BRAND LOGO** anywhere in headers or login — verify 0 visible brand logos in your QA suite; (2) **Light-first clinical mode only**; (3) **Local-first now, hosting-ready later** — verify 0 external network requests on page load, relative URLs only, and `require('./api/index.js')` loads cleanly without breaking `vercel.json`.

## Mission
Restore and elevate Pulse Clinic's client-side interaction and accessibility runtime (`ui/ui-flows.js`, `ui/ui-a11y.js`, `ui/pulse-wasm.js`) — recovering the critical keyboard/modal/drawer safeguards wiped out in commit `6eed116` — and build an automated verification gate (`verify.js`, `test_local_storage.js`, `audit/tools/capture.js`) that proves every single one of `UX-01` through `UX-15` stays fixed across 360px, 768px, and 1440px. Wire a working mobile off-canvas navigation drawer with backdrop + `Escape` + focus trap (`UX-03`), replace the broken `uiOpenQuickBook` redirect with a true in-page Quick-Book Appointment modal (`UX-11`), upgrade `Ctrl+K` global search into a live WASM-ranked keyboard-navigable patient picker (`UX-11`), add explicit confirmation dialogs for all destructive actions and inline loading/error/toast feedback (`UX-11`, `UX-13`), restore modal focus trapping + focus restoration + `scrollable-region-focusable` fixes (`UX-12`), and execute the final cross-repo verification after Wave 2 merges.

## Required Reading
Read these files in full before writing any code:
1. `audit/KNOWLEDGE.md` (all sections, especially `UX-03`, `UX-11`, `UX-12`, `UX-13`, and the `6eed116` regression history)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` and `agents/HANDOFF.md` (read Agent 1's API contracts and Agent 2's CSS utility/drawer classes!)
4. `ui/ui-flows.js`, `ui/ui-a11y.js`, `ui/pulse-wasm.js`
5. `verify.js`, `test_local_storage.js`, `audit/tools/capture.js`
6. *(Optional reference via `git show`)* Inspect prior commit `f5ae1a8:ui/ui-a11y.js` and `39bcb27:ui/ui-flows.js` to see which accessibility/modal patterns previously existed before `6eed116` deleted them (do not blindly copy bloated code — keep it clean, surgical, and lean).

## Owned Files
You may ONLY edit:
- `ui/ui-flows.js`
- `ui/ui-a11y.js`
- `ui/pulse-wasm.js`
- `verify.js`
- `test_local_storage.js`
- `audit/tools/capture.js`
- `audit/agent-5-findings.md`
- `audit/agent-5-verification.md`
- `agents/HANDOFF.md` *(append-only)*

Do NOT edit `server.js`, `lib/*`, `ui/*.css`, `cleaned-pages/*`, `cleaned-partials/*`, or `captured-public-assets/*`.

## Concrete Tasks
1. **Working Mobile/Tablet Off-Canvas Navigation Drawer (`ui/ui-flows.js`, `ui/ui-a11y.js`) — `UX-03`, `UX-12`**:
   - Wire `#dekstopMenuIcon` (and any `[data-toggle="offcanvas"]`) so clicking it on `<= 991px` toggles `body.sidebar-open` AND `#dekstopmenu.is-open`, inserts/shows a `.ui-sidebar-backdrop`, sets `aria-expanded="true"`, traps focus inside `#dekstopmenu`, and closes cleanly on backdrop click, `Escape` key, or nav link activation — restoring focus back to `#dekstopMenuIcon`.
   - Ensure the drawer works identically across all 16 pages without interfering with desktop `>= 992px` layout.
2. **True In-Page Quick-Book Appointment Modal (`ui/ui-flows.js`) — `UX-11`**:
   - Replace `window.uiOpenQuickBook` (`ui/ui-flows.js:161-164`, which currently ignores `date`/`time` and navigates away to `/calendar/index`) with a clean accessible in-page modal that fetches `/calendar/bookpatientappointment` (passing `patientid`, `date`, `time`), pre-fills date/time/patient, fetches patient safety/allergy summary from `/patient/getmedicalconditionlist` into `#uiQuickBookSafety` (removing the stuck `"Loading patient safety summary..."` text!), validates fields inline inside `#uiQuickBookError`, submits to `POST /calendar/saveevent`, refreshes active Dashboard/Calendar/Appointment views via HTMX/fetch, syncs `localStorage`, and shows `.ui-flow-toast` confirmation.
3. **Live WASM-Ranked Global Patient Search Dropdown (`ui/ui-flows.js`, `ui/pulse-wasm.js`) — `UX-11`, `UX-12`**:
   - Upgrade `#dashboardGlobalSearch` / `.searchfield` / `.searchfield1` (`Ctrl+K` and `/` shortcut): as the user types, query `/home/patientsearch` (cached/debounced locally), rank matches via `window.pulseWasm.scoreMatch`, and render a keyboard-navigable `.ui-search-dropdown` (`ArrowDown` / `ArrowUp` / `Enter` / `Escape`, `role="listbox"` / `role="option"`) with direct actions to open **Patient Detail** or **Start Consultation**, plus a clean *"No patients found — Quick Add"* empty state.
4. **Destructive Action Confirmation Dialog & HTMX/Fetch Feedback (`ui/ui-flows.js`) — `UX-11`, `UX-13`**:
   - Implement a reusable accessible confirmation modal (`window.uiConfirm({ title, message, confirmLabel, danger })`) automatically intercepting any control with `[data-ui-confirm]` as well as destructive controls (`Cancel` appointment, `Out` check-out, `Deactivate Patient`, `Remove All Conditions`, `Reset Demo Data`), replacing unguarded clicks and native `window.confirm`.
   - Add unified HTMX/fetch loading indicators (`htmx:beforeRequest` / `htmx:afterRequest`), error banners (`htmx:responseError` / `htmx:sendError`), and accessible `role="status"` toast notifications (`.ui-flow-toast`), preserving `window.pulseLocalStore` sync and `.ui-scrolled` / `.ui-scrolled-deep` / `.ui-scroll-top`.
5. **Restore Modal Focus Trapping, Keyboard Operability & Zero-Violation A11y Runtime (`ui/ui-a11y.js`) — `UX-12`**:
   - Implement full **focus trap (`Tab` / `Shift+Tab`) and focus restoration** on all Bootstrap modals (`.modal.show`, `.modal.in`), custom modals (Quick-Book, Confirm), and the mobile off-canvas drawer; `Escape` closes the topmost open modal/drawer cleanly.
   - Automatically add `tabindex="0"`, `role="region"`, and descriptive `aria-label` to every `.table-responsive` container (including dynamically swapped HTMX/AJAX tables) to eliminate all serious Axe `scrollable-region-focusable` violations (`reports@360`, `settings-*@360`).
   - Automatically mark ZingChart hidden helper nodes (`#chartDiv3-text-ruler`, `[id$="-text-ruler"]`) with `aria-hidden="true"` (or move inside `<main>`) to eliminate the remaining Axe `region` violation on Dashboard (`dashboard@360/1440`).
   - Add accessible tooltips/focus labels for desktop icon-rail links, ensure `aria-current="page"` on active sidebar nav links, and verify **every one of the 5 main clinical jobs can be completed by keyboard alone** (search patient → open patient detail → open consultation → switch tabs/chart condition → book appointment).
6. **Upgrade Automated Verification Suites & Run Final Cross-Repo QA Gate (`verify.js`, `test_local_storage.js`, `audit/tools/capture.js`)**:
   - Keep all 42 original parity checks in `verify.js` intact and passing, and add a new **Suite 5: UI/UX & Clinical Safety Regression Checks** (multi-patient isolation on `2223851` vs `2223997`, Calendar local time check for `11:30`/`14:15`/`16:00`, Dashboard Today's Schedule non-empty + booked slot highlighting, Social SVG non-1×1 posters, Reports JSON results, Video Library `/api/videos` JSON, HTTP 404 on unknown route, and `api/index.js` module load sanity check).
   - Expand `test_local_storage.js` (while preserving all existing persistence, HTMX, WASM, and scroll-motion checks) to assert: 360px mobile drawer opens to `x === 0` and closes on `Escape`; Quick-Book modal opens in-page and saves an appointment; `Ctrl+K` search dropdown navigates by keyboard; **0 visible brand logos** (`#PulseNavLogo` / `clinic-logo.svg` not visible); 0 external network requests across all core flows.
   - Enhance `audit/tools/capture.js` to also verify contrast/Axe on **all 3 widths** (360, 768, 1440) and output a summary diff table comparing `audit/screens/before/metrics.json` vs `audit/screens/after/metrics.json`.
   - **Wave 3 Final Gate**: Once Agents 3, 4, and 5 are merged into `ui-overhaul-integration`, run the full suite and capture `audit/screens/after/` across all 24 routes × 3 viewports.

## Method
1. Branch from merged Wave 1 (`ui-overhaul-integration`) in worktree `..\REA-worktrees\agent-5` (`fix/agent-5-flows-qa`).
2. Write `audit/agent-5-findings.md` before coding.
3. Make **one atomic commit per feature** (`drawer JS + focus trap`, `in-page QuickBook modal`, `WASM global search dropdown`, `confirmation modal + HTMX loading/error toasts`, `a11y runtime + scrollable-region/ZingChart fixes`, `expanded verify.js / test_local_storage.js / capture.js`).
4. Start server on port `3105` (`$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_5.json"`), run `BASE_URL=http://localhost:3105 node verify.js`, `node test_local_storage.js`, and `node audit/tools/capture.js http://localhost:3105 audit/screens/after-agent-5`.
5. After Wave 2 merge, run final full-repo capture into `audit/screens/after/` and write `audit/agent-5-verification.md` with before/after proof for every `UX-01`–`UX-15` finding.

## Finding Format
Use this exact pipe-delimited table format in `audit/agent-5-findings.md`:
`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

## Definition of Done
- **0 Axe violations** across all 24 routes at 360px, 768px, and 1440px (down from 10 violations across `dashboard`, `reports`, `settings-*`, and `unknown-top`).
- **Keyboard can complete all 5 main jobs** (verified in `test_local_storage.js` via Playwright keyboard events): `Ctrl+K` patient lookup, Quick-Book modal save + Escape close, mobile drawer open + Tab trap + Escape close, Consultation tab navigation, and destructive confirmation cancel/confirm.
- **0 external network requests** recorded by `capture.js` across all 24 routes × 3 viewports.
- **0 visible brand logos**, **0 broken 1×1 placeholder images**, **0px horizontal overflow**, **0 pageerrors/console errors**, and **0 sub-12px text nodes** across all 24 routes × 3 viewports.
- `api/index.js` and `vercel.json` untouched and compatible; `npm run verify` (all original 42 + new Suite 5 checks) and `node test_local_storage.js` pass 100%.

## Deliverables
- `audit/agent-5-findings.md` (before coding)
- `audit/agent-5-verification.md` (after coding + final post-merge gate, including before/after `metrics.json` comparison table and screenshot links from `audit/screens/before/` vs `audit/screens/after/`)

## Local-First Rule
Zero external requests, CDN scripts, or telemetry. `capture.js` MUST abort and fail verification if any non-`localhost`/`127.0.0.1` request is attempted by the app.
