# Proposal

## Why

A hands-on human clinical inspection surfaced high-friction regressions across core daily workflows: walk-in and existing-patient bookings fail due to orphaned selectors and hardcoded clinic hours, checked-in patients drop below unarrived bookings, the Consultation Odontogram is cramped with tiny teeth and duplicated numbers, Billing is trapped inside a narrow right-hand Visit Cart rail, Print Rx overlaps the sticky patient header and lacks clinic logo branding, and dental-condition charting does not flow cleanly into procedures and costs. Fixing these in one cohesive, feature-flagged pass resolves both spec drift and structural UX conflicts without introducing architectural bloat.

## What Changes

- **BREAKING** **Retire the narrow right-side Visit Cart rail in Consultation**: Replace the `380–520px` right-hand rail with full-width tabs (`Odontogram`, `Procedures`, `Rx`, `Billing`, `Preview`, `History`, `X-Rays`) and a compact sticky bottom bar (`count · total/due · Collect & Complete`) featuring a tap-to-peek procedure/total summary, mobile bottom-nav collision fix, and reliable full-width Billing jump.
- **Condition → Procedure pop-up workflow**: Add an explicit, non-intrusive pop-up (never auto-opening on every routine click or non-treatable `Missing` observation, which records directly at ₹0/Nil) offering three actions (`Add to Procedures`, `Add to treatment plan`, `Record Condition Only (Nil Cost)`), explicit per-tooth pricing (`unitPrice × toothCount = total`), read-only cost enforcement for users without price-override permission, and removal of the hidden ₹1,000 default price.
- **Odontogram clarity & three-section clinical taxonomy**: Crop baked-in SVG tooth numbers via CSS so one crisp FDI number shows and tooth art renders ~1.8× larger, add descriptive screen-reader labels per tooth (`Tooth 16 — Upper Right First Molar`), separate clinical sections into `Tooth Conditions`, `Clinical Exam & Patient Notes`, and `Medical History & Allergies` (removing `"Click to toggle"`, `"Save Information"`, and empty Vitals boxes), and use a two-column chart+notes layout only on `>=1200px`.
- **Clinic Logo storage, cached route & unified print letterhead**: Add a dedicated tenant-scoped D1 table (`clinic_logos` in `migrations/0011_clinic_logos_and_audit.sql`) accepting PNG/JPG only (validated by magic bytes + MIME), serve it via cached `GET /api/clinic-logo` (`Cache-Control` + `ETag`) with multi-tenant isolation tests, reuse the onboarding letterhead across `Print Rx`, `Invoice/Receipt`, and `Case Paper`, hide sticky Consultation chrome in `@media print` to eliminate patient-name overlap, and expose direct `View Invoice` and `Print Receipt` actions on invoice cards.
- **Booking, Walk-in, Clinic Hours & Check-in Queue reliability**: Fix Walk-in selector/normalization bugs, auto-resolve unique existing-patient matches, rebuild time options on date change, clamp popover fallback times, align Create Patient & Book Appointment modal styling, enforce configured Settings `Appointment Timings` server-side (removing hardcoded `09:00 AM–08:30 PM`) with non-blocking after-hours warning and audit logging, and sort active queues with `In Chair → Checked In → Confirmed/Scheduled → Completed/No-Show/Cancelled` (then chronological) so checked-in patients stay pinned at the top with 1-click `Consult`.
- **Feature-flagged Patients & Consultation UX rewrite**: Deliver the full-width, low-scroll rewrite across Patients Directory (`/home/search`), Patient Chart (`/patient/detail`), Consultation (`/dental/consultation`), and unified Create/Book modals incrementally behind a toggleable feature flag (`consultationUxV2` / `patientsUxV2`, default on).

## Capabilities

### New Capabilities
<!-- None — all requirements map cleanly to existing capabilities. -->

### Modified Capabilities
- `clinical-charting-and-rx`: Remove narrow right-rail Visit Cart requirement; add full-width Consultation tabs with sticky tap-to-peek bottom bar; enlarge Odontogram teeth with single FDI labels and descriptive ARIA names; separate `Tooth Conditions`, `Clinical Exam & Patient Notes`, and `Medical History & Allergies`; add 3-choice Condition → Procedure pop-up with per-tooth pricing, permission-gated cost editing, and no hidden ₹1,000 default; fix Print Rx overlap and render unified clinic letterhead with logo.
- `patient-workspace-and-billing`: Mandate full-width Consultation Billing (never in a narrow rail), direct `View Invoice` and `Print Receipt` actions on invoice cards, streamlined Patients Directory desktop `+ New Patient` visibility, and feature-flagged Patients/Consultation UX continuity.
- `scheduling-and-booking-engine`: Validate booking hours against tenant-configured `Appointment Timings` server-side with non-blocking after-hours warning and audit logging; fix Walk-in & existing-patient autocomplete/mobile normalization/date-change slot refresh; enforce status-priority Check-in queue ordering (`In Chair → Checked In → Confirmed/Scheduled → Completed/No-Show/Cancelled`).
- `navigation-and-findability`: Pin checked-in patients at the top of Dashboard Today's Schedule Queue with 1-click `Consult` and surface newly checked-in walk-ins clearly.
- `operations-and-clinic-polish`: Add tenant-scoped PNG/JPG clinic logo upload/storage (`clinic_logos`) served from cached `GET /api/clinic-logo` and shared across onboarding letterhead and all clinic printouts.
- `design-system-and-buttons`: Update z-index elevation hierarchy wording to replace retired Visit Cart drawer with the sticky Consultation bottom bar and peek sheet, and align Book Appointment modal error/field styling with Add Patient.

## Impact

- **Database / Migrations**: `migrations/0011_clinic_logos_and_audit.sql` (new `clinic_logos` table keyed by `tenant_id`, plus after-hours override audit event support).
- **Backend Routes & Views**: `src/routes/schedule.js`, `src/routes/patients.js`, `src/routes/dental.js`, `src/routes/profile.js` (or `src/routes/admin.js` / new logo route handler), `lib/shell.js`, `lib/views/home.js`, `lib/views/dental.js`, `lib/views/billing.js`.
- **Frontend JS & Templates**: `cleaned-pages/dental_consultation.html`, `cleaned-partials/dc_section1.html`, `cleaned-pages/search.html`, `cleaned-pages/patient_detail.html`, `cleaned-pages/appointment_list.html`, `ui/pages/dental_consultation.js`, `ui/pages/dc_section1.js`, `ui/pages/home_index.js`, `ui/flows/40-quick-book.js`, `ui/flows/60-clinical.js`, `ui/flows/80-shell.js`.
- **Stylesheets**: `ui/css/30-consultation.css`, `ui/css/90-pages-inline.css`, `ui/css/80-mobile.css`, `captured-public-assets/Content/ui/print.css`.
- **Tests**: Multi-tenant logo isolation test in `test_multi_tenant_security.js`, plus unit/E2E tests for booking, queue ordering, Condition → Procedure pricing/permissions, full-width Billing, and printouts.
