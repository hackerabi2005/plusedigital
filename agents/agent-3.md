# Agent 3 — Core Clinical Workspace Pages & Partials

> **Paste-Ready Role Directive**: You are **Agent 3 (Wave 2 — Start AFTER Wave 1 merges into `ui-overhaul-integration`; run in parallel with Agents 4 and 5)** of a 5-agent UI/UX overhaul for `c:\Users\Abish\Desktop\REA`. Work ONLY in worktree `..\REA-worktrees\agent-3` on branch `fix/agent-3-clinical`, test on isolated port `3103` with `$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_3.json"`, and edit ONLY your owned files below.
> **Confirmed Owner Decisions**: (1) **NO BRAND LOGO** — remove `#PulseNavLogo` and `clinic-logo.svg` from all 6 owned pages; (2) **Light-first clinical mode only**; (3) **Local-first now, hosting-ready later** — zero external scripts/links/banners, and use relative paths (never hardcoded `localhost` URLs) so future hosting works cleanly.

## Mission
Overhaul the 6 highest-traffic clinical screens and their 12 HTML/JSON partials — Dashboard, Calendar, Appointment List, Patient Detail, Dental Consultation, and Patient Search — so front-desk and chairside staff can complete every daily job smoothly on desktop, tablet, and mobile. Eliminate the blank Today's Schedule and dead slot highlighting (`UX-04`), restore a usable mobile 32-tooth odontogram and visible Patient Detail EMR/allergy panels at 360px/768px (`UX-05`), upgrade Patient Detail & Consultation headers with unmistakable patient identity + medical alert banners (`UX-01`, `UX-13`), fix 100+ duplicate DOM IDs (`UX-12`), replace broken timeline SVG icons and cryptic icon-only action buttons (`UX-08`, `UX-13`), fix Search's duplicate pagination and static table (`UX-11`), and purge all external third-party banners/scripts from these 6 pages (`UX-09`).

## Required Reading
Read these files in full (or targeted structural sections for multi-thousand-line legacy HTML) before editing:
1. `audit/KNOWLEDGE.md` (`UX-01`, `UX-04`, `UX-05`, `UX-06`, `UX-08`, `UX-09`, `UX-11`, `UX-12`, `UX-13`)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` and `agents/HANDOFF.md` (read Agent 1's API contracts and Agent 2's CSS tokens/classes!)
4. Baseline screenshots: `dashboard-{360,768,1440}.png`, `calendar-{360,1440}.png`, `appointment-list-{360,1440}.png`, `search-{360,1440}.png`, `patient-detail-{360,768,1440}.png`, `patient-detail-other-1440.png`, `consultation-{360,1440}.png`, `consultation-other-1440.png`.

## Owned Files
You may ONLY edit these 6 pages + 12 partials (plus your audit docs):
- `cleaned-pages/home_index.html`
- `cleaned-pages/calendar.html`
- `cleaned-pages/appointment_list.html`
- `cleaned-pages/patient_detail.html`
- `cleaned-pages/dental_consultation.html`
- `cleaned-pages/search.html`
- `cleaned-partials/appointment_timings.html`
- `cleaned-partials/todayappointments.html`
- `cleaned-partials/home_recentactivity.html`
- `cleaned-partials/alertdetails.html`
- `cleaned-partials/getdoctor.html`
- `cleaned-partials/patientqueue.html`
- `cleaned-partials/homeweekly2.json`
- `cleaned-partials/pd_divid.html`
- `cleaned-partials/pd_billingDetail.html`
- `cleaned-partials/pd_PatientDetailsAccordions.html`
- `cleaned-partials/dc_section1.html`
- `cleaned-partials/dc_section6.html`
- `audit/agent-3-findings.md`
- `audit/agent-3-verification.md`
- `agents/HANDOFF.md` *(append-only)*

Do NOT edit `server.js`, `lib/*`, `ui/*`, `captured-public-assets/*`, or Agent 4's pages.

## Concrete Tasks
1. **Dashboard Overhaul (`home_index.html`, `appointment_timings.html`, `todayappointments.html`, `home_recentactivity.html`, `homeweekly2.json`) — `UX-04`, `UX-08`, `UX-12`**:
   - Ensure `#todayAppointment` and `#todayCheckin` load live HTMX/AJAX content from `/home/todayappointments` and `/home/todaycheckins` immediately on mount, update the badge counts dynamically (fix hardcoded Check Ins `2` when seed has `1`), and display clear empty states.
   - Fix `cleaned-partials/appointment_timings.html`: replace `bookedAppointment` on all 76 slots with `NoAppointment` as default so Agent 1's `buildAppointmentTimingsHtml` accurately flips booked slots to `HasAppointment`; add clear legend (`Open Slot` vs `Booked`) above the grid.
   - Fix `Recently Added Patients` (`home_index.html:1613-1928` and `home_recentactivity.html`): remove duplicate `id="CalenderIcon" id="2223997"` (two `id` attributes on the same `<a>` tag!), remove duplicate `id="RAPButtons"` and `id="CheckIn"` across rows, use flex layout so all 3 action buttons fit cleanly inside the card without clipping, and hydrate from `/home/getrecentactivity` after Quick Add Patient saves.
   - Rebalance the Dashboard 2-column grid so the right column (Today's Schedule + Recent Activity / Quick Stats) fills sensibly alongside the left column instead of leaving a 1,500px white void (`dashboard-1440.png`).
   - Fix the ZingChart Axe `region` violation (`#chartDiv3-text-ruler` outside `<main>` or inside a proper landmark — ensure `#chartDiv3` stays inside `<main>` and add `aria-label` to chart container).
2. **Patient Detail Overhaul (`patient_detail.html`, `pd_divid.html`, `pd_billingDetail.html`, `pd_PatientDetailsAccordions.html`) — `UX-01`, `UX-05`, `UX-08`, `UX-12`, `UX-13`**:
   - Fix `<main id="main-content" ... id="contentPadding">` (duplicate `id` attribute on line 1477!) and deduplicate all 36 duplicate modal/element IDs (remove duplicate modal blocks like second `#AddEstimateDetail`, `#popupaddvitals`, `#AddReport`, `#Addfile`).
   - Fix sidebar active state: highlight *Patients* (`#menuSearch`) instead of `#menuDashboard`.
   - Upgrade the Patient Identity Banner (`patient_detail.html:1575-1600`) to display: Patient Full Name (with correct title), File #, Mobile, Location, Pending Balance (₹), and a persistent **Medical Conditions / Allergy Pill** loaded from `/patient/getmedicalconditionlist` so critical allergies (e.g., Penicillin Allergy) are visible immediately without scrolling.
   - Fix `cleaned-partials/pd_divid.html:40,72`: replace broken `<use href="/ui/icons.svg#file-invoice">` and `#message-circle` with valid local FontAwesome / `/Content/ui/icons/icons.svg` symbols so the broken `^` artifacts disappear.
   - Restructure the 12-item left Action Rail into clear hierarchy: Primary button (`Start Consultation`), grouped clinical actions (`Procedures`, `Add Prescription`, `Add Bill`, `Schedule Appointment`, `Check In`, `Add Notes`, `Add Lab Order`, `Patient Communication`, `Estimate`), and a visually separated destructive danger action (`Deactivate Patient`) with confirmation hook (`data-ui-confirm`).
   - Ensure the right EMR column (`#billingDetail`, `#PatientDetailsAccordions`) is NEVER hidden at 768px or 360px — stack it cleanly below the patient header/actions or into accessible tabs/accordions on mobile/tablet.
3. **Dental Consultation Overhaul (`dental_consultation.html`, `dc_section1.html`, `dc_section6.html`) — `UX-01`, `UX-05`, `UX-12`, `UX-13`**:
   - Deduplicate all 66 duplicate IDs across `dental_consultation.html` and `dc_section1.html`.
   - Fix patient banner: show dynamic patient initial (not hardcoded `Y`), full name, file #, mobile, and allergy warning pill; fix `Follow Up` + `Complete Consultation` layout so they never collide at 360px (`consultation-360.png`).
   - Enforce **1 primary CTA per viewport**: demote `Medical Conditions`, `Schedule Appointment`, and `Select All` to secondary `.btn-outline-secondary`; keep `Save And Continue` / `Complete Consultation` as primary teal; keep `Remove All Conditions` as danger-outline with `data-ui-confirm`.
   - Fix `dc_section1.html` mobile/tablet structure: ensure the 32-tooth SVG odontogram (`18–28`, `48–38`) stays visible inside a clean horizontally scrollable wrapper with a subtle swipe hint at 360px, render `.ConditionList` as clean horizontal-wrap pill buttons (zero 1-letter vertical stacks!), fetch `/dental/getteethimage` or apply visual highlight classes on load for teeth already in `dentalConditions`, and pass `patientId` on every condition/procedure/Rx/billing/history request.
   - Fix Consultation Date and Dental Chart selects to eliminate stray black triangles `▼`.
   - Highlight *Patients* in the sidebar so the user knows where they are.
4. **Calendar & Appointment List Overhaul (`calendar.html`, `appointment_list.html`) — `UX-03`, `UX-06`, `UX-11`, `UX-13`**:
   - On `calendar.html`: fix top padding/margin so `<h1>Appointment Scheduling</h1>` is never sliced behind the search bar at 360px (`calendar-360.png`); wire `Block Time` modal to Agent 1's `/calendar/blockevent`, wire `Go to date` cleanly, and make `Location` filter actually filter FullCalendar events.
   - On `appointment_list.html`: remove the legacy purple/indigo top border and stray `—` dash; add a `+ Book Appointment` primary CTA + quick search/status filter bar (`All / Confirmed / Waiting / In Chair / Completed`); replace the 4 cryptic icon-only square buttons per row with clearly labeled accessible buttons (`Check In`, `Consult`, `Profile`, `Cancel` with `data-ui-confirm`).
5. **Patient Search Overhaul (`search.html`) — `UX-11`, `UX-12`**:
   - Eliminate the duplicate DataTables pagination footer (`search-1440.png` renders `Showing 1 to 10` + `Previous 1 Next` twice).
   - Wire `#searchTable` to render live `state.patients` (with clickable patient name links to `/patient/detail?patientid=...` and quick `Consult` / `Book` actions) so newly added patients appear immediately, add a crisp empty state when filters match 0 patients, and wire `Show Deactivated Patients` to Agent 1's `/home/getdeativatepatients`.
6. **Shell Cleanup, Logo Removal & Local-First Purge Across All 6 Owned Pages (`UX-09`, `UX-10`)**:
   - **Owner mandate — NO brand logo**: Remove `#PulseNavLogo` / `clinic-logo.svg` from the header of all 6 owned pages.
   - Strip `http://html5shim.googlecode.com/svn/trunk/html5.js`, the Razorpay `rzp.io/i/2mrxUj7kf` payment strip (`#SmalStrip`), the hidden `deals.mydigitalclinic.net` POST form (`#RedirectDeal`), commented `nba.com` refs, and duplicate `/Content/ui/(shell|components|page-.*).css` `<link>` tags from all 6 pages.
   - Standardize the sidebar markup on all 6 pages so all nav items match `audit/DIRECTION.md` with clean `aria-current="page"` on the active item, no orange `#F9A01B` inline SVG fills, and zero duplicate IDs in desktop/mobile nav bars (`#desktopNavMenu`, `#top-book-appointment`, `#UserdropdownMenuCard`, `#srch-term`).

## Method
1. Branch from merged Wave 1 (`ui-overhaul-integration`) in worktree `..\REA-worktrees\agent-3` (`fix/agent-3-clinical`).
2. Write `audit/agent-3-findings.md` before coding.
3. Make **one atomic commit per screen/fix** (Dashboard → Patient Detail → Consultation → Calendar → Appointment List → Search → Shell/local-first cleanup).
4. Start server on port `3103` (`$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_3.json"`), run `BASE_URL=http://localhost:3103 node verify.js`, `node test_local_storage.js`, and `node audit/tools/capture.js http://localhost:3103 audit/screens/after-agent-3`.
5. Visually inspect before vs. after screenshots for all 6 pages across 360px, 768px, and 1440px.

## Finding Format
Use this exact pipe-delimited table format in `audit/agent-3-findings.md`:
`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

## Definition of Done
- **0 duplicate IDs** across all 6 owned pages (`dupIdCount === 0` in `metrics.json` for `dashboard`, `calendar`, `appointment-list`, `search`, `patient-detail`, `consultation`).
- **0 external URLs** (`rzp.io`, `deals.mydigitalclinic.net`, `html5shim.googlecode.com`) in all 6 pages and 12 partials.
- Dashboard Today's Schedule renders live appointments; booked slots (`11:30 AM`, `04:00 PM`) visually stand out from open slots; Recently Added Patients has 0px icon clipping at 360/768/1440px.
- Consultation 32-tooth odontogram and horizontal condition pills are visible and usable at 360px, 768px, and 1440px; `Follow Up` and `Complete Consultation` do not overlap.
- Patient Detail shows Medical Conditions/Allergies and Billing on 360px, 768px, and 1440px, with 0 broken timeline icons and 0 wrong-patient leaks.
- Search displays live newly-added patients, a single pagination bar, and an empty state on 0 matches.
- **0 Axe violations** on all 6 pages at 360px and 1440px; `npm run verify` (42/42) and `node test_local_storage.js` pass.

## Deliverables
- `audit/agent-3-findings.md` (before coding)
- `audit/agent-3-verification.md` (after coding, with before/after screenshots and metric tables)

## Local-First Rule
No external URLs, embeds, payment links, or CDN assets. Every form, filter, and clinical action works 100% offline against `localhost`.
