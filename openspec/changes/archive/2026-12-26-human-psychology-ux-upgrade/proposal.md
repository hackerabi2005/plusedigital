# Proposal

## Why

Following Round 1's accessibility and responsive baseline fixes, a read-only human-psychology UX friction audit identified 8 high-leverage, low-bloat ("Ponytail-clean") improvements rooted in Fitts's Law, Hick's Law, Postel's Law, Gestalt/Von Restorff isolation, and the Doherty Threshold. Implementing these removes redundant clicks, prevents silent double-submits, eliminates re-typing on patient creation, aligns the Laboratory status filter with the canonical 4-stage pipeline, and ensures zero dead-end empty states across Dentagram.

## What Changes

- **Global `Escape`-to-clear search & Directory `Enter`-to-open**: Add a single delegated `Escape`-to-clear handler for all `input[type="search"]` inputs across all 10 searchable pages, and auto-focus `#firstName` on desktop Patients Directory (`/home/search`) with `Enter` (open top match Consultation) / `Shift+Enter` (Patient Detail).
- **Zero-retype Search-to-Create prefill**: When clicking `+ New Patient` on `/home/search` with text or a phone number in `#firstName`, prefill the unified Add Patient modal (`Mobile` if `>=7` digits, otherwise `First Name` / `Last Name`).
- **Lab 4-stage status filter alignment**: Align `#labStatusFilter` in `cleaned-pages/lab.html` and `ui/pages/lab.js` to the canonical 4 stages (`Ordered`, `Try-In`, `Ready`, `Fitted`).
- **Universal `<16ms` async pending feedback & double-submit guards**: Add lightweight CSS pending feedback for `.htmx-request, [aria-busy="true"]` in `ui/css/20-components.css` and guard in-flight `fetch()` submits/status transitions in `expenses.js`, `inventory.js`, and `appointment_list.js`.
- **1-click empty-state recovery CTAs**: Add 1-click action CTAs to empty Lab Partners (`+ Add Lab Partner`), filtered Appointments (`Reset Filters`), and empty Reports modules (Expenses, Inventory, Lab Orders, Billing, Appointments).
- **Reports Von Restorff isolation & auto-apply filters**: Demote `#GenerateReport` (`Apply`) to `.btn-outline-primary` (preventing visual competition with active report tabs) and auto-apply when Gender, Branch, or Status selects change.
- **1-click `Clear` filter chips on Appointments & Lab**: Surface a compact `Clear` button whenever any search/status/doctor/partner filter is non-default.
- **Rapid batch-entry focus loop on Expenses & Inventory**: Support `Escape` dismissal on inline edit panels and return focus cleanly to the primary entry field after save or cancel.
- **QA suite alignment**: Update `qa/glass-redesign.js` `Motion: Hold Confirm` test call to pass the explicit irreversible/hold-to-confirm option so `node qa/glass-redesign.js` passes end-to-end.

## Capabilities

### New Capabilities
<!-- None — all changes refine existing permanent UI/UX capabilities. -->

### Modified Capabilities
- `navigation-and-findability`: Add global `Escape`-to-clear on search inputs and Patient Directory desktop auto-focus with `Enter`/`Shift+Enter` top-match open.
- `patient-workspace-and-billing`: Prefill unified Add Patient modal from active Patient Directory search query to eliminate re-typing.
- `operations-and-clinic-polish`: Align Laboratory status filter to the 4-stage pipeline, add 1-click `Clear` filter chips and empty-state recovery CTAs, isolate Reports primary CTA with auto-applying select filters, and add keyboard-first batch-entry focus & `Escape` dismissal on Expenses/Inventory.
- `motion-micro-interactions`: Provide instant `<16ms` visual pending feedback and double-submit protection across `.htmx-request` and `[aria-busy="true"]` async controls.

## Impact

- **Track A (CSS & HTML Templates)**: `ui/css/20-components.css`, `cleaned-pages/lab.html`, `cleaned-pages/reports.html`, `cleaned-pages/appointment_list.html`.
- **Track B (Client JS, Views & QA)**: `ui/flows/80-shell.js`, `ui/flows/30-patients.js`, `ui/pages/search.js`, `ui/pages/lab.js`, `ui/pages/reports.js`, `ui/pages/appointment_list.js`, `ui/pages/expenses.js`, `ui/pages/inventory.js`, `lib/views/reports.js`, `qa/glass-redesign.js`.
- **Zero new dependencies, strict CSP preserved, no D1 schema or API contract changes.**
