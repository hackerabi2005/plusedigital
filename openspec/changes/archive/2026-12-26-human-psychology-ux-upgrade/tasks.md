# Tasks

## 1. Track A — CSS & HTML Templates (`ui/css/20-components.css`, `cleaned-pages/*.html`)

*File ownership: `ui/css/20-components.css`, `cleaned-pages/lab.html`, `cleaned-pages/reports.html`, `cleaned-pages/appointment_list.html`.*

- [x] 1.1 Add lightweight `<16ms` visual pending feedback rule in `ui/css/20-components.css` for `button.htmx-request, .btn.htmx-request, [aria-busy="true"]` (`opacity: 0.72; pointer-events: none; cursor: progress; transition: opacity var(--ui-fast) var(--ui-ease);`) using existing design tokens; verify zero hardcoded hex colors and CSP compliance.
- [x] 1.2 Update `#labStatusFilter` in `cleaned-pages/lab.html` to the canonical 4-stage pipeline (`All Statuses`, `Ordered`, `Try-In`, `Ready`, `Fitted`) and add a compact hidden-by-default `#labClearFiltersBtn` (`Clear`) button in `.ui-lab-filters`; verify markup validity and clean layout.
- [x] 1.3 Demote `#GenerateReport` (`Apply`) in `cleaned-pages/reports.html` from `btn-primary` to `btn-outline-primary` for Von Restorff primary CTA isolation alongside the active report tab; verify button styling consistency.
- [x] 1.4 Add a compact hidden-by-default `#apptClearFiltersBtn` (`Clear`) button in the filter bar of `cleaned-pages/appointment_list.html`; verify single-row alignment on desktop and clean wrap on mobile.

## 2. Track B — Client JS, Views & QA (`ui/flows/*.js`, `ui/pages/*.js`, `lib/views/reports.js`, `qa/glass-redesign.js`)

*File ownership: `ui/flows/80-shell.js`, `ui/flows/30-patients.js`, `ui/pages/search.js`, `ui/pages/lab.js`, `ui/pages/reports.js`, `ui/pages/appointment_list.js`, `ui/pages/expenses.js`, `ui/pages/inventory.js`, `lib/views/reports.js`, `qa/glass-redesign.js`.*

- [x] 2.1 Add a single delegated `Escape`-to-clear handler in `ui/flows/80-shell.js` for any focused, non-empty `input[type="search"]` (clears value and dispatches bubbling `input` event); verify with `node --check ui/flows/80-shell.js`.
- [x] 2.2 Upgrade Patients Directory (`ui/pages/search.js`) and Unified Add Patient modal (`ui/flows/30-patients.js`): auto-focus `#firstName` on desktop (`>=992px`), bind `Enter` (open top filtered patient Consultation) / `Shift+Enter` (Patient Detail), and pass active `#firstName` query as `prefillQuery` into `openUnifiedAddPatientModal` to auto-fill Mobile (`>=7` digits) or First/Last Name; verify with `node --check`.
- [x] 2.3 Upgrade Laboratory (`ui/pages/lab.js`): align status filter matching with canonical 4-stage pipeline (mapping legacy aliases cleanly), toggle and wire `#labClearFiltersBtn` to reset all filters in 1 click, and add a 1-click `+ Add Lab Partner` CTA inside the empty Lab Partners row; verify with `node --check ui/pages/lab.js`.
- [x] 2.4 Upgrade Appointments (`ui/pages/appointment_list.js`) and Reports (`ui/pages/reports.js`, `lib/views/reports.js`): guard async appointment status actions with `disabled` + `aria-busy="true"`, wire `#apptClearFiltersBtn` and filtered empty-state `Reset Filters` button, auto-apply Patient report selects (`#reportGender`, `#reportLocation`, `#reportStatus`) on `change`, and add 1-click action links in empty report tables (`lib/views/reports.js`); verify with `node --check`.
- [x] 2.5 Upgrade Expenses (`ui/pages/expenses.js`) and Inventory (`ui/pages/inventory.js`): guard inline edit submits with `disabled` + `aria-busy="true"` (`finally` restore), dismiss `#expenseInlineEdit` / `#inventoryInlineEdit` on `Escape`, and return focus cleanly to the primary entry field after save/cancel; verify with `node --check`.
- [x] 2.6 Update `qa/glass-redesign.js` `Motion: Hold Confirm` test (`window.uiConfirm(...)`) to pass the explicit hold-to-confirm flag (`holdToConfirm: true` matching `ui/flows/80-shell.js`) so the 250ms short-press vs 1.2s hold test passes end-to-end; verify with `node --check qa/glass-redesign.js`.

## 3. Track C — Build & Full Verification

- [x] 3.1 Run `npm run build:assets` and verify 0 esbuild warnings and clean asset hash.
- [x] 3.2 Run live Playwright verification of all 8 Round 2 UX upgrades across Desktop (`1440×900`), Tablet (`900×800`, `768×1024`), and Mobile (`390×844`) plus `node qa/glass-redesign.js`, `npm run verify`, and `npm run test:security`, confirming 100% pass with 0 console/CSP/overflow/touch-target regressions.

## Workflow follow-up

- Archive `human-psychology-ux-upgrade` after verification passes and review requirements are satisfied.
