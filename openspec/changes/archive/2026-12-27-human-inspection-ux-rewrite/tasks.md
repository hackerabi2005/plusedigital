# Tasks

## 1. Database Migration & Feature Flag Foundation

- [x] 1.1 Create `migrations/0011_clinic_logos_and_audit.sql` defining `clinic_logos (tenant_id PRIMARY KEY, mime_type, data, etag, updated_at)` and an index on `ui_events (tenant_id, event_type, created_at)`, and verify the migration applies cleanly against local D1 with zero errors.
- [x] 1.2 Add the `consultationUxV2` / `patientsUxV2` feature-flag helper (default `true`, overridable via `?uxv2=0|1`, `localStorage`, or server `data-ux-v2`) in `lib/shell.js` and `ui/flows/80-shell.js`, and verify toggling `?uxv2=0` vs default switches `body.ui-ux-v2` cleanly.

## 2. Booking, Walk-in, Clinic Hours & Check-in Queue Fixes

- [x] 2.1 Fix Walk-in submit selectors and phone normalization in `ui/flows/40-quick-book.js` (fallback `fnEl || titleEl` and `newMobEl || mobileEl`, split full name on whitespace, use `normalizePhoneDigits`), and pass `doctorMeta.dialCode` to `store.normalizePhone` in `src/routes/schedule.js` and `src/routes/patients.js`; verify Walk-in booking succeeds with `1111111111` and `1234567890` without false validation errors.
- [x] 2.2 Fix Existing Patient booking, date-change slot rebuild, popover fallback clamping, and modal parity in `ui/flows/40-quick-book.js` (auto-resolve unique `patientsCache` match on submit, rebuild `#eventTime` `<option>`s from `/api/booked-times` on `#eventDate` change, clamp popover fallback slot to `computeNextOpenSlots(...)[0]`, align field/inline-error styling with `#quickAddPatientModal`); verify typing a unique name (e.g. `"JJ"`) and switching dates books cleanly.
- [x] 2.3 Replace hardcoded `09:00 AM–08:30 PM` server bounds in `src/routes/schedule.js`: expose `minMins`/`maxMins`/`windows` from `buildClinicSlotsForDate` (`lib/views/home.js`), validate against tenant `timingsList`, attach `data-clinic-timings` on `#uiQuickBookForm` to hydrate `window.__CLINIC_TIMINGS__` on every page, show a calm non-blocking after-hours warning, and log after-hours overrides to `ui_events`; verify custom early/late clinic hours save cleanly and after-hours overrides create an audit row.
- [x] 2.4 Add local status-priority queue sorting (`In Chair → Checked In → Confirmed/Scheduled → Completed/No-Show/Cancelled`, then `store.compareAppointmentsChronological`) in `lib/views/home.js` (`buildTodayAppointmentsHtml` & `buildAppointmentListPage`) and surface walk-in check-ins immediately in `ui/pages/home_index.js`; add unit/integration assertions verifying checked-in patients stay pinned at the top with 1-click `Consult` while report chronological sorting remains unchanged.

## 3. Clinic Logo Storage, Cached Route & Unified Print Letterhead

- [x] 3.1 Implement `POST /api/clinic-logo`, `DELETE /api/clinic-logo`, and `GET /api/clinic-logo` (strictly tenant-scoped, validating PNG/JPG magic bytes + MIME type and rejecting SVG/HTML with `400`, returning `Cache-Control: private, max-age=3600, must-revalidate`, `Vary: Cookie`, and `ETag` / `304`), and wire logo upload/preview controls in Profile/Settings and `dentagram-doctor-ctx` (`lib/shell.js`).
- [x] 3.2 Add a multi-tenant logo isolation test to `test_multi_tenant_security.js` (plus PNG/JPG-only validation test) proving Clinic A cannot read Clinic B's logo or `ETag`, and run `node test_multi_tenant_security.js` to verify all security tests pass.
- [x] 3.3 Reuse the onboarding clinic letterhead (logo + clinic name + doctor credentials + address/phone, with clean text fallback when unset) across `Print Rx` (`ui/flows/60-clinical.js`, `dc_section5`), `Invoice/Receipt` (`lib/views/billing.js`), and `Case Paper`, and hide `#dcHeaderCard`, `#dcPeakEndBar`, `#dcStickySummaryBar`, and nav chrome in `@media print` (`captured-public-assets/Content/ui/print.css` and `ui/css/80-mobile.css`); verify `Print Rx` has zero patient-name overlap and renders the clinic logo cleanly.

## 4. Odontogram Redesign, Three-Section Taxonomy & Condition → Procedure Pop-up

- [x] 4.1 Redesign Odontogram and Consultation header layout (`ui/css/90-pages-inline.css`, `ui/css/30-consultation.css`, `cleaned-pages/dental_consultation.html`, `cleaned-partials/dc_section1.html`, `ui/pages/dc_section1.js`): crop baked-in SVG number circles via CSS so tooth tiles render ~1.8× larger with strictly one crisp FDI number, add descriptive `aria-label` names (e.g. `Tooth 16 — Upper Right First Molar`) on all 52 permanent/primary teeth, remove double top padding and `"Click to toggle"`, apply the two-column layout (`Tooth Conditions` left, `Clinical Exam & Patient Notes` right) strictly on `>=1200px` stacking cleanly below `1200px`, and verify desktop (`1440×900`, `1280×720`) and mobile (`390×844`) layouts have zero clipping or duplicate numbers.
- [x] 4.2 Enforce the three distinct clinical section labels (`Tooth Conditions`, `Clinical Exam & Patient Notes`, `Medical History & Allergies`), split non-clinical demographics and `"Save Information"` out of Consultation's `buildOtherInfoPanelHtml` (`lib/views/dental.js`), and hide the empty-state table placeholder in `buildVitalsPanelHtml` when no vitals exist; verify zero `"Save Information"` or empty Vitals box appears in Consultation.
- [x] 4.3 Implement the explicit 3-choice Condition → Procedure pop-up (`ui/pages/dc_section1.js`, `#dcClinicalModal`, `src/routes/dental.js`): record `Missing` directly at ₹0/Nil without popping up, avoid auto-opening on every routine tooth click, present `Add to Procedures`, `Add to treatment plan`, and `Record Condition Only (Nil Cost)` when triggered, display explicit `unitPrice × toothCount = total` using the fee catalog (removing any hidden `₹1,000` default), and enforce read-only cost both in UI and server-side `/dental/addprocedure` for users without price-override permission; add tests verifying Missing=₹0, per-tooth math, no hidden ₹1,000 default, and role-gated cost enforcement.

## 5. Full-Width Consultation Tabs, Sticky Bottom Bar, Billing & Patients Rewrite

- [x] 5.1 Retire the narrow right-side Visit Cart rail (`cleaned-pages/dental_consultation.html`, `ui/pages/dental_consultation.js`, `ui/css/30-consultation.css`): move `#section2` (Procedures), `#section3` (Rx), and `#section4` (Billing) to full-width tabs (`Odontogram`, `Procedures`, `Rx`, `Billing`, `Preview`, `History`, `X-Rays`), fix the `is-full-mode` target and `isFullTab` bug, and wire `#dcRailJumpBillingBtn` / `#dcPeakReceipt` / `Collect & Complete` to `activateTab(tab4)`; verify Billing opens full-width on desktop, tablet, and mobile without stalling.
- [x] 5.2 Add the compact sticky Consultation bottom bar (`count · total/due · Collect & Complete`) with a tap-to-peek procedure & total sheet and mobile bottom-nav offset (`var(--ui-mobile-nav-h)` + `env(safe-area-inset-bottom)`), plus direct `View Invoice` and `Print Receipt` actions on invoice cards (`lib/views/billing.js`); verify the peek sheet works and mobile bottom bar never clashes with mobile bottom navigation.
- [x] 5.3 Complete the cohesive Patients section rewrite under `patientsUxV2` (`cleaned-pages/search.html`, `cleaned-pages/patient_detail.html`, `lib/views/patients.js`): remove `d-lg-none` from `#btnOpenAddPatientModal` so desktop `/home/search` shows `+ New Patient`, tighten redundant Patient Detail timeline/toolbar padding, and verify seamless Patients Directory → Patient Chart → Consultation navigation.

## 6. End-to-End Integration Verification

- [x] 6.1 Run full test suite (`node test_multi_tenant_security.js`, `node test_local_storage.js`, and Playwright/E2E checks across `1440×900`, `1280×720`, `768×1024`, and `390×844`) covering Walk-in/Existing booking, after-hours warning+audit, Check-in queue pinning, Odontogram sizing/ARIA, 3-choice Condition → Procedure pop-up, full-width Billing + View/Print Receipt, Print Rx letterhead/logo with zero overlap, and `?uxv2=0` fallback.

## Workflow follow-up

- Run `openspec verify` after implementation is complete.
- Archive `human-inspection-ux-rewrite` with `openspec archive` once verified.
