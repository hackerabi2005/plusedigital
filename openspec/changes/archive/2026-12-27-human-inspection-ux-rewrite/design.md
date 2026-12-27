# Design

## Context

See `proposal.md` for user-inspection motivation and `specs/*/spec.md` for behavioral contracts. The application is a Cloudflare Workers + D1 + HTMX + vanilla JS/CSS multi-tenant dental clinic app. Prior audits (`#5`, `#6`, `#7`) pinpointed exact root causes:
- **Consultation & Billing**: `#section2`, `#section3`, and `#section4` (Billing) live inside `<aside id="dcVisitRail">` (`380–520px`), `#tabs1 .dc-tab-rail-dup` stays hidden because `is-full-mode` is toggled on `#dcSplitLayout` instead of `.ui-dc-workspace-card`, `#section4` is classified as `isRailTab`, and `#dcRailJumpBillingBtn` never invokes `activateTab(tab4)`.
- **Odontogram**: 52 tooth SVGs (`captured-public-assets/Content/images/dental/normal/*.svg`) have `viewBox="0 0 40 134"` with baked-in grey number circles plus a duplicate `<span class="ui-dc-tooth-num">` underneath; `.ui-dc-tooth-art` shrinks artwork to ~22×48px inside a 16-column grid.
- **Print Rx**: `window.print()` on Consultation does not hide sticky `#dcHeaderCard`, causing patient-name overlap; `openPrintWindow()` prints plain text without clinic logo branding.
- **Booking & Check-in**: Quick-Book submit reads orphaned `#qbFirstName`/`#qbNewMobile` instead of `#eventTitle`/`#mobile`; `/calendar/saveevent` hardcodes `startMins < 540 || startMins > 1230` before loading `timingsList`; `window.__CLINIC_TIMINGS__` is omitted on non-Dashboard/Calendar pages; `buildTodayAppointmentsHtml` and `buildAppointmentListPage` sort purely chronologically.

## Goals / Non-Goals

**Goals:**
- Deliver the smallest complete Ponytail fixes reusing existing HTMX endpoints, `#dcClinicalModal`, `COND_PROC_MAP`, `buildClinicSlotsForDate`, and `ui_events` audit infrastructure.
- Eliminate the narrow Visit Cart rail in favor of full-width tabs + compact sticky tap-to-peek bottom bar.
- Isolate clinic logos in a dedicated tenant-scoped D1 table (`clinic_logos`) with strict PNG/JPG magic-byte validation and cached serving.
- Gate the Patients/Consultation UX rewrite behind a lightweight feature flag (`consultationUxV2` / `patientsUxV2`, default on).

**Non-Goals:**
- Rewriting all 52 tooth SVG files manually (CSS cropping achieves ~1.8× enlargement and single FDI label with zero asset churn).
- Altering `store.compareAppointmentsChronological` (reports and timelines depend on pure chronological order).
- Introducing a new frontend framework or bundler.

## Decisions

### 1. Retire Visit Cart Rail → Full-Width Tabs + Sticky Tap-to-Peek Bottom Bar
- **Choice**: Move `#section2` (Procedures), `#section3` (Rx), and `#section4` (Billing) into the main full-width tab container alongside `#section5`–`#section7`; remove `dc-tab-rail-dup` hiding and fix `isFullTab` so all 7 tabs render full-width. Add a slim sticky bottom bar (`#dcStickySummaryBar`) displaying `<N> procedures · Total · Due` (tap to open a compact peek sheet listing current procedures and totals) and `Collect & Complete` wired directly to `activateTab(document.getElementById('tab4'))`. On `<=767.98px`, offset `bottom` by `var(--ui-mobile-nav-h, 0px)` + `env(safe-area-inset-bottom)` so it never clashes with bottom navigation chrome.
- **Alternative considered**: Widening `#dcVisitRail` to 50%. Rejected because Billing tables, unbilled-procedure selectors, and invoice cards still cramp at 1280px and stack awkwardly on tablets.

### 2. Explicit 3-Choice Condition → Procedure Pop-up with Role-Gated Pricing
- **Choice**: Reuse `#dcClinicalModal` and `COND_PROC_MAP` in `ui/pages/dc_section1.js`. Clicking `Missing` records directly at ₹0/Nil with zero pop-up. Routine observation clicks record cleanly unless the user activates the explicit `"Link Procedure / Plan"` toggle or clicks the action button on a treatable condition (`Root Stump`, `Impacted`, `Mobility`, `Caries`, etc.). The pop-up presents 3 actions:
  1. `Add to Procedures` (POST `/dental/patientdentaldetailconditions` + POST `/dental/addprocedure`)
  2. `Add to treatment plan` (POST `/dental/patientdentaldetailconditions` + POST existing treatment estimate/plan endpoint)
  3. `Record Condition Only (Nil Cost)` (POST `/dental/patientdentaldetailconditions` only)
  Pricing displays `unitPrice × toothCount = total` using the clinic's fee catalog (`fee_items` lookup). Remove any hardcoded/hidden `1000` default—if no catalog fee exists, leave `unitPrice` empty and required for `Add to Procedures`. Check user role/permission (`canEditPrice`, e.g., `doctor`/`admin` vs non-privileged staff) both in UI (`readonly` input) and server-side (`/dental/addprocedure` enforces catalog price when `canEditPrice` is false).
- **Alternative considered**: Auto-opening modal on every tooth click. Rejected because multi-tooth charting becomes tedious and interrupts clinical flow.

### 3. Odontogram CSS Crop, ARIA Names, and Three-Section Taxonomy
- **Choice**: Keep the 52 existing SVGs untouched; crop the baked-in number circle via `.ui-dc-tooth-art img { object-fit: cover; }` with arch-specific `object-position` (`top` vs `bottom`) and enlarged container height so tooth art renders ~1.8× larger with only `.ui-dc-tooth-num` visible. Attach a static FDI-to-anatomical map (`FDI_TOOTH_NAMES`, 32 permanent + 20 primary) to set `aria-label="Tooth 16 — Upper Right First Molar"` on every tooth button. Rename sections cleanly to `Tooth Conditions`, `Clinical Exam & Patient Notes`, and `Medical History & Allergies`; remove `"Click to toggle"`, split demographics out of Consultation's `buildOtherInfoPanelHtml` (removing `"Save Information"`), and omit the empty-state box in `buildVitalsPanelHtml` when empty. Apply CSS grid two-column layout (`Tooth Conditions` left, `Clinical Exam & Patient Notes` right) strictly inside `@media (min-width: 1200px)`.
- **Alternative considered**: Editing 52 SVG files. Rejected as unnecessary asset churn with higher cache-busting risk.

### 4. Dedicated `clinic_logos` D1 Table + Cached `GET /api/clinic-logo` + Unified Letterhead
- **Choice**: Add `migrations/0011_clinic_logos_and_audit.sql` creating:
  ```sql
  CREATE TABLE IF NOT EXISTS clinic_logos (
    tenant_id TEXT PRIMARY KEY,
    mime_type TEXT NOT NULL,
    data BLOB NOT NULL,
    etag TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  ```
  Upload handler (`POST /api/clinic-logo`, `DELETE /api/clinic-logo`) validates magic bytes (`89 50 4E 47 0D 0A 1A 0A` for PNG; `FF D8 FF` for JPEG) AND `Content-Type` (`image/png` or `image/jpeg`) with a size cap (e.g., `512 KB`), rejecting SVG/HTML/other types with `400`. `GET /api/clinic-logo` resolves `tenantId` strictly from the authenticated session, returns `304` on matching `If-None-Match`, and serves bytes with `Cache-Control: private, max-age=3600, must-revalidate` and `ETag`. Reuse one shared letterhead helper (logo `<img src="/api/clinic-logo?v=<etag>">` + clinic name + Dr. name/qualification/reg + address/phone) across Onboarding preview, `Print Rx` (`openPrintWindow` + `dc_section5`), `Invoice/Receipt` (`lib/views/billing.js`), and `Case Paper`. Hide `#dcHeaderCard`, `#dcPeakEndBar`, `#dcStickySummaryBar`, and nav chrome in `@media print` (`print.css` + `80-mobile.css`).
- **Alternative considered**: Storing base64 logo in `doctor_profiles` JSON. Rejected because bloating every profile/shell query with image bytes hurts latency and prevents clean HTTP caching/ETags.

### 5. Clinic-Hours Server Validation, Walk-in Fixes & Priority Queue Ordering
- **Choice**:
  - `lib/views/home.js`: Export `minMins`, `maxMins`, and `windows` from `buildClinicSlotsForDate` (backwards-compatible).
  - `src/routes/schedule.js`: Load `timingsList` before validating `startMins`; allow after-hours/walk-in slots with a non-blocking warning flag and insert an audit row into `ui_events` (`event_type = 'appointment_after_hours_override'`) whenever a slot falls outside configured `dayPlan.windows`. Attach `data-clinic-timings` to `#uiQuickBookForm` so every page hydrates `window.__CLINIC_TIMINGS__`.
  - `ui/flows/40-quick-book.js` & `src/routes/patients.js`: Fall back `fnEl || titleEl`, `newMobEl || mobileEl`; split full name on whitespace; use `normalizePhoneDigits` + pass `doctorMeta.dialCode` server-side; auto-resolve single unique existing-patient match; rebuild `#eventTime` `<option>`s from `/api/booked-times` `d.slots` on date change; clamp popover fallback time to `computeNextOpenSlots(...)[0]`; align field/error styling with `#quickAddPatientModal`.
  - `lib/views/home.js`: Add a local `compareQueuePriority(a, b)` comparator (`In Chair: 0`, `Checked In: 1`, `Confirmed/Scheduled: 2`, `Completed/No-Show/Cancelled: 3`, then `store.compareAppointmentsChronological`) used ONLY in `buildTodayAppointmentsHtml` and `buildAppointmentListPage`. Surface walk-in check-ins immediately in `ui/pages/home_index.js`.

### 6. Feature Flag (`consultationUxV2` / `patientsUxV2`)
- **Choice**: Expose a tiny helper `isUxV2Enabled(flagName)` (default `true`; overridable via `?uxv2=0|1`, `localStorage.getItem('dentagram_ux_v2')`, or server-rendered `data-ux-v2` attribute on `<body>`), applying a `body.ui-ux-v2` class so CSS and JS enhancements roll out step-by-step and can be toggled cleanly during QA.

## Risks / Trade-offs

- **[CSS crop alignment across 52 tooth SVGs]** → Verify upper arch (`18`–`28`, `55`–`65`) and lower arch (`48`–`38`, `85`–`75`) `object-position` values visually across desktop (`1440px`, `1280px`), tablet (`768px`), and mobile (`390px`) so no root tip or crown is clipped.
- **[Permission check for read-only cost]** → Enforce `canEditPrice` server-side in `/dental/addprocedure` in addition to `readonly` input in `#dcClinicalModal` so client tampering cannot bypass price restrictions.
- **[Browser caching of `/api/clinic-logo` across tenant switches on same browser]** → Use `Cache-Control: private, max-age=3600, must-revalidate`, `Vary: Cookie`, and include `?v=<etag>` in the `<img src>` URL so switching accounts or updating logos immediately invalidates stale images.
- **[After-hours audit table schema]** → Ensure `migrations/0011_clinic_logos_and_audit.sql` reuses existing `ui_events` (or adds an index on `(tenant_id, event_type, created_at)`) without breaking existing migrations `0001`–`0010`.

## Migration Plan

1. Apply `migrations/0011_clinic_logos_and_audit.sql` locally and to D1 (additive only — `CREATE TABLE IF NOT EXISTS clinic_logos` + index; zero destructive column drops).
2. Ship Booking/Queue fixes and Clinic Logo route first (independent, immediately testable).
3. Ship Consultation/Patients UX V2 behind `consultationUxV2` / `patientsUxV2` (default on) so any unexpected layout edge case can be toggled off instantly via `?uxv2=0` or `localStorage` without a rollback deploy.
