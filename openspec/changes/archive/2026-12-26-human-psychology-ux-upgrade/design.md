# Design

## Context

Round 1 (`2026-12-26-ui-ux-accessibility-and-layout-fixes`) established a clean responsive, keyboard-accessible, and z-index-consistent baseline. Round 2 delivers 8 surgical, low-bloat ("Ponytail-clean") human-psychology UX upgrades across Dentagram's high-frequency clinical and reception workflows. See `proposal.md` for motivation and scope.

## Goals / Non-Goals

**Goals:**
- Reduce click-rate on high-frequency search, patient registration, filtering, and batch-entry workflows.
- Provide universal `<16ms` Doherty-threshold pending feedback and double-submit protection.
- Eliminate dead-end empty states and legacy Lab status filter mismatches.
- Keep diffs minimal, CSP-compliant (`style-src 'self'; script-src 'self'`), and strictly partitioned across Track A (CSS/HTML) and Track B (JS/Views/QA).

**Non-Goals:**
- Adding external libraries, new backend routes, or D1 schema changes.
- Redesigning page layouts or altering existing visual tokens.

## Decisions

### 1. Delegated `Escape`-to-Clear & Directory Keyboard Flow
- **Decision:** Add a single document-level `keydown` listener in `ui/flows/80-shell.js` (~10 lines) that intercepts `Escape` on any focused, non-empty `input[type="search"]`, clears its value, and dispatches a bubbling `input` event. In `ui/pages/search.js`, auto-focus `#firstName` on desktop (`window.innerWidth >= 992`) if no modal is open, and bind `Enter` (open top filtered patient's Consultation) / `Shift+Enter` (Patient Detail).
- **Rationale:** One 10-line listener upgrades all 10 searchable pages consistently without per-page boilerplate.

### 2. Zero-Retype Search-to-Create Prefill
- **Decision:** In `ui/pages/search.js`, pass `prefillQuery: (document.getElementById('firstName').value || '').trim()` to `openUnifiedAddPatientModal(...)`. In `ui/flows/30-patients.js`, when `opts.prefillQuery` is present, check digits-only length: if `>=7` digits (and no letters), populate the Mobile field; otherwise split on whitespace into First Name (and Last Name if 2+ words).
- **Rationale:** Eliminates duplicate typing when receptionists search for a walk-in patient and find zero matches.

### 3. Canonical 4-Stage Lab Filter & 1-Click `Clear` Chips
- **Decision:** Update `#labStatusFilter` in `cleaned-pages/lab.html` to `All Statuses`, `Ordered`, `Try-In`, `Ready`, `Fitted`, and normalize legacy aliases (`New`/`Pending` → `Ordered`, `In Progress` → `Try-In`, `Received` → `Ready`, `Delivered` → `Fitted`) inside `ui/pages/lab.js` filter matching so historical rows remain filterable. Add a compact `d-none` `Clear` button to the filter bars in `cleaned-pages/lab.html` and `cleaned-pages/appointment_list.html`, toggled automatically when any filter is non-default.
- **Rationale:** Matches `operations-and-clinic-polish` canonical 4 stages without migrating historical rows.

### 4. Universal `<16ms` Pending Feedback & Double-Submit Guards
- **Decision:** Add `.htmx-request, [aria-busy="true"] { opacity: 0.72; pointer-events: none; cursor: progress; }` in `ui/css/20-components.css`. In `ui/pages/expenses.js`, `ui/pages/inventory.js`, and `ui/pages/appointment_list.js`, disable and set `aria-busy="true"` on the active submit/action button before `fetch()`, restoring in `finally`. Also bind `Escape` to close `#expenseInlineEdit` / `#inventoryInlineEdit` and return focus to the primary add-form input.
- **Rationale:** Covers both HTMX and vanilla `fetch()` flows in ~6 lines of CSS + minimal JS guards.

### 5. Reports Von Restorff Isolation, Auto-Apply & Empty-State Recovery CTAs
- **Decision:** Change `#GenerateReport` in `cleaned-pages/reports.html` from `btn-primary` to `btn-outline-primary`, and bind `change` listeners on `#reportGender`, `#reportLocation`, `#reportStatus` in `ui/pages/reports.js` to auto-trigger report refresh. Add 1-click empty-state CTAs in `ui/pages/lab.js` (`+ Add Lab Partner`), `ui/pages/appointment_list.js` (`Reset Filters`), and `lib/views/reports.js` (links to `/home/expenses`, `/inventory/index`, `/lab/laboratory`, `/calendar/index`).
- **Rationale:** Removes visual competition with active tabs and turns dead-end empty tables into 1-click entry points.

### 6. `qa/glass-redesign.js` Hold-to-Confirm Alignment
- **Decision:** Update the `Motion: Hold Confirm` test in `qa/glass-redesign.js:862-867` to pass the explicit irreversible/hold-to-confirm flag (`holdToConfirm: true` — matching `ui/flows/80-shell.js` `uiConfirm`) so the QA script tests the `1.2s` hold safeguard accurately.

## Risks / Trade-offs

- **[Risk] Auto-focusing `#firstName` on `/home/search` could scroll or open soft keyboards on mobile** → Mitigation: Gate auto-focus strictly on `window.innerWidth >= 992` and skip if another element is already focused or a modal is open.
- **[Risk] `pointer-events: none` on `.htmx-request` form containers** → Mitigation: Scope CSS pending rule to interactive controls (`button.htmx-request, .btn.htmx-request, [aria-busy="true"]`) or lightweight opacity on forms so unrelated controls aren't locked.
