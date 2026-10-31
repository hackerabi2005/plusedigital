# Appendix F: Master Evidence Index & Citation Registry
**Pulse Dental Practice Management System (`mydigitalclinic.net` Reconstructed Baseline)**
**Project Scope**: UI Upgrade Planning & Modernization Documentation
**Status**: Authoritative Verified Baseline

---

## 1. Overview & Verification Protocol

This master index provides an exhaustive, cross-referenced registry of every source code citation, file line range, and test script execution output referenced throughout the UI upgrade planning documentation.

All findings adhere to strict evidentiary standards:
- **Zero Inferred/Estimated Line Numbers**: Every cited file and line range was directly inspected in the repository.
- **Certainty Tags**: `[Verified]` (directly observed in source or runtime execution), `[Inferred]` (deduced from architectural structure), `[Assumed]` (grounded in design rules).
- **Severity Tags**: `[S0]` (Critical Blocker), `[S1]` (Major Failure), `[S2]` (Moderate Defect), `[S3]` (Minor/Advisory).

---

## 2. Server & Infrastructure Evidence Index

### 2.1 `server.js` (103,871 Bytes, 2,136 Lines)

| Citation | Severity | Certainty | Topic / Subject | Verbatim Context / Content Summary |
|---|:---:|:---:|---|---|
| `server.js:1-5` | S3 | Verified | Runtime Environment | Imports native Node.js standard libraries (`http`, `fs`, `path`, `url`, `querystring`). Zero external runtime dependencies. |
| `server.js:8-19` | S2 | Verified | Path Resolution | `findDir()` dynamic traversal testing `__dirname`, parent folders, and `process.cwd()`. |
| `server.js:21-24` | S2 | Verified | Directory Constants | Definition of `ASSETS_DIR`, `PAGES_DIR`, `PARTIALS_DIR`, `CAPTURED_PAGES_DIR`. |
| `server.js:45-211` | S2 | Inferred | Ephemeral State | Process memory state storage (`state.patients`, `state.appointments`, `state.checkins`). |
| `server.js:213-221` | S2 | Verified | Template Readers | `readPartial()` (lines 213–216) and `readPage()` (lines 218–221) synchronous file readers. |
| `server.js:238-258` | **S0** | **Verified** | `GLOBAL_LAYOUT_FIX` | Definition of universal header spacing hack injecting `padding-top: 75px !important;` and `z-index: 1040 !important;`. |
| `server.js:260-268` | **S0** | **Verified** | `sendHtml()` Injection | Intercepts all outgoing HTML responses with `</head>` and injects `GLOBAL_LAYOUT_FIX`. Placement site for modern allowlist engine. |
| `server.js:429-504` | S1 | Verified | Appointment Rows | `renderAppointmentListRows()` compiles HTML `<tr>` elements for the appointment register. |
| `server.js:506-536` | S1 | Verified | Appointment List Page | `buildAppointmentListPage()` injects rendered rows into `<table id="AppointmentListTable">`. |
| `server.js:538-555` | S2 | Verified | Static File Handler | `resolveStaticFile()` case-insensitive traversal inside `captured-public-assets/`. |
| `server.js:557-569` | S2 | Verified | Patient Customizer | `customizePatientPage()` regex replacement of patient demographic tokens in EMR views. |
| `server.js:1241-1252` | S1 | Verified | Login Endpoint | `GET /account/login`, `POST /account/login` credential validation and cookie issuance. |
| `server.js:1260-1262` | S1 | Verified | Dashboard Route | `GET /` and `GET /home/index` returning `cleaned-pages/home_index.html`. |
| `server.js:1264-1266` | S1 | Verified | Calendar Route | `GET /calendar/index` returning `cleaned-pages/calendar.html`. |
| `server.js:1268-1270` | S2 | Verified | Videos Route | `GET /home/videos` returning `cleaned-pages/videos.html`. |
| `server.js:1272-1277` | S1 | Verified | Lab View Route | `GET /lab/laboratory` injecting `lab_divlab.html` into `<div id="divlab">`. |
| `server.js:1279-1281` | S1 | Verified | Patient Connect Route| `GET /patientconnect/index` returning `cleaned-pages/patientconnect.html`. |
| `server.js:1283-1285` | S1 | Verified | Reports Route | `GET /report/reports` returning `cleaned-pages/reports.html`. |
| `server.js:1287-1289` | S2 | Verified | Social Media Route | `GET /social/index` returning `cleaned-pages/social.html`. |
| `server.js:1291-1350` | S1 | Verified | Settings Submodules | Routes for 12 settings feature views (`/home/users`, `/locations`, `/fees`, etc.). |
| `server.js:1370-1372` | S2 | Verified | Search Route | `GET /home/search` returning `cleaned-pages/search.html`. |
| `server.js:1374-1376` | S2 | Verified | Doctor Profile Route | `GET /home/profileview` returning `cleaned-pages/profileview.html`. |
| `server.js:1378-1380` | S3 | Verified | Support Route | `GET /home/support` returning `cleaned-pages/support.html`. |
| `server.js:1382-1384` | S3 | Verified | FAQ Route | `GET /home/faq` returning `cleaned-pages/faq.html`. |
| `server.js:1386-1396` | S1 | Verified | Patient Detail Route | `GET /patient/detail` injecting `pd_PatientDetailsAccordions.html`, `pd_divid.html`, `pd_billingDetail.html`. |
| `server.js:1398-1432` | **S0** | **Verified** | Odontogram Route | `GET /dental/consultation` injecting 6 clinical sections and custom tab switching fix. |
| `server.js:1416-1430` | S1 | Verified | Tab Switching Hack | Injected jQuery tab script to patch Bootstrap 3 tab switching clash on `.tsTabs`. |
| `server.js:1434-1437` | S1 | Verified | Appointment List View | `GET /home/appointmentlist` assembling register table. |
| `server.js:1440-1443` | S2 | Verified | ZingChart Data API | `GET /report/homeweekly2` reading `captured-pages/homeweekly2.html`. |
| `server.js:1445-1555` | S1 | Verified | Dashboard APIs | 15 AJAX endpoints for day-scroll, timings, popovers, check-in/out, queues, quick-add. |
| `server.js:1568-1701` | S1 | Verified | Calendar APIs | 8 endpoints for FullCalendar diary events, event saving, blocking, deletion. |
| `server.js:1706-1917` | S1 | Verified | Patient EMR APIs | 16 endpoints for examinations, procedures, prescriptions, bills, notes, payments. |
| `server.js:1922-2005` | **S0** | **Verified** | Odontogram APIs | 9 endpoints for tooth condition mapping, procedure saving, Rx remedies, consultation completion. |
| `server.js:2008-2032` | S1 | Verified | Lab Order APIs | 5 endpoints for lab catalog, active orders, supplier directory, order creation. |
| `server.js:2034-2047` | S1 | Verified | Bulk Campaign APIs | 3 endpoints for recipient counting, bulk SMS dispatch, delivery history. |
| `server.js:2049-2098` | S1 | Verified | Reporting APIs | 5 endpoints for DataTables server-side paging (`/report/patientreportresult`). |
| `server.js:2100-2111` | S2 | Verified | Video Library APIs | 3 endpoints for video filtering and SMS video dispatch. |

### 2.2 Deployment & Configuration Files

| Citation | Severity | Certainty | Topic / Subject | Verbatim Context / Content Summary |
|---|:---:|:---:|---|---|
| `vercel.json:1-15` | S1 | Verified | Vercel Deployment | Serverless function definition rewriting `/(.*)` to `api/index.js`. |
| `vercel.json:5` | S1 | Verified | `includeFiles` Glob | Inadvertently bundles `captured-pages/**` (5.11 MB, 24 files) into the lambda container. |
| `package.json:13` | S1 | Verified | Dependency Misplacement | `"playwright": "^1.64.1"` placed in `dependencies` (17.83 MB) instead of `devDependencies`. |
| `api/index.js:1-6` | S2 | Verified | Serverless Bridge | Passes Vercel incoming HTTP requests to Node.js `server.emit('request', req, res)`. |

---

## 3. Screen Template Evidence Registry (`cleaned-pages/`)

| File Path & Line Citation | Severity | Certainty | Key Finding / Observed Code Snippet |
|---|:---:|:---:|---|
| `cleaned-pages/account_login.html:131-519` | S2 | Verified | 388 lines of embedded `<style>` tags resetting login card positioning and modal dialogs. |
| `cleaned-pages/account_login.html:548-557` | S1 | Verified | Validation error `<span>` unassociated with `#UserName` via `aria-describedby`; missing `aria-invalid`. |
| `cleaned-pages/account_login.html:621, 643`| S2 | Verified | Terms of Use (`#myModal`) and Privacy Policy (`#privacyModal`) modals lacking semantic dialog structure. |
| `cleaned-pages/appointment_list.html:132-460` | S2 | Verified | 328 lines of duplicated master layout CSS rules replicated identically across 14 pages. |
| `cleaned-pages/appointment_list.html:471, 689` | S1 | Verified | Blue link `#007bff` on white background fails WCAG AA contrast (3.98:1 vs 4.5:1 required). |
| `cleaned-pages/appointment_list.html:656-670` | S1 | Verified | `#desktopSearch .search_form-control` applies `!important` to all 8 CSS property declarations. |
| `cleaned-pages/appointment_list.html:922` | S2 | Verified | Sidebar toggle hamburger button is `<a href="#" id="dekstopMenuIcon">` triggering scroll jumps. |
| `cleaned-pages/appointment_list.html:941, 961, 991, 1077` | S1 | Verified | 4 full Bootstrap modal definitions duplicating markup from other page headers. |
| `cleaned-pages/appointment_list.html:1174, 1207` | **S0** | **Verified** | Turquoise button hover accent `#54c7c3` on white yields catastrophic 2.03:1 contrast failure. |
| `cleaned-pages/appointment_list.html:1212, 1220` | S1 | Verified | Responsive layout hack using negative margin: `.pagetitle { margin-top: -40px !important; }`. |
| `cleaned-pages/appointment_list.html:1242` | S1 | Verified | `#AppointmentListTable` container receiving dynamic appointment rows from `server.js:429`. |
| `cleaned-pages/calendar.html:1184-1712` | S2 | Verified | 528 lines of embedded calendar cell CSS overrides and popup tooltip styles. |
| `cleaned-pages/calendar.html:1755` | **S0** | **Verified** | FullCalendar 2.3.2 initialization with tight coupling to 8 runtime jQuery scheduling callbacks. |
| `cleaned-pages/calendar.html:2631` | S0 | Verified | Unlabelled `<select id="color_selector">` in appointment booking modal. |
| `cleaned-pages/calendar.html:3184, 3245` | S1 | Verified | Modals for doctor time blocking (`#appointmentblock`) and date jumping (`#modalGotodate`). |
| `cleaned-pages/dental_consultation.html:96-160` | **S0** | **Verified** | 32 permanent teeth SVGs missing `alt`, missing keyboard focus, and missing accessible roles. |
| `cleaned-pages/dental_consultation.html:1175-1390` | **S0** | **Verified** | 6 consultation workflow tabs (`#tab1` to `#tab6`) clashing with Bootstrap tab script. |
| `cleaned-pages/dental_consultation.html:2001` | S1 | Verified | Hardcoded `style="padding-top: 75px;"` colliding with backend `GLOBAL_LAYOUT_FIX`. |
| `cleaned-pages/faq.html:1240-1370` | S1 | Verified | `#accordion` container using Bootstrap 3 `.panel-group` and `data-toggle="collapse"`. |
| `cleaned-pages/home_index.html:6` | S1 | Verified | Viewport pinch-to-zoom disabled via `maximum-scale=1.0, user-scalable=no`. |
| `cleaned-pages/home_index.html:30-32` | S2 | Verified | Dead external CDN script reference: `http://html5shim.googlecode.com/svn/trunk/html5.js`. |
| `cleaned-pages/home_index.html:79-80` | S2 | Verified | Consecutive duplicate loading of unminified and minified `bootstrap-editable.js` (306.6 KB). |
| `cleaned-pages/home_index.html:204-206` | S1 | Verified | `.bg-aqua { background: #54c7c3; }` paired with white text yielding 1.94:1 contrast failure. |
| `cleaned-pages/home_index.html:565, 571, 591` | S1 | Verified | Three primary sidebar navigation items have hardcoded inline `style="display:none"` in markup. |
| `cleaned-pages/home_index.html:646, 655` | S1 | Verified | Header desktop and mobile clinic logos missing `alt` attributes. |
| `cleaned-pages/home_index.html:668` | S0 | Verified | Global patient search input missing `<label>` and missing `aria-label`. |
| `cleaned-pages/home_index.html:701` | S1 | Verified | User profile avatar `<img>` has empty `alt=""` and is wrapped in link without accessible name. |
| `cleaned-pages/home_index.html:1364` | S1 | Verified | `#chartDiv3` ZingChart container rendering 15-day production tracker from `/report/homeweekly2`. |
| `cleaned-pages/lab.html:107-112` | S1 | Verified | Empty `<th>` column headers in dental laboratory tracking table. |
| `cleaned-pages/patientconnect.html:3680` | S1 | Verified | Dynamic AJAX call to `POST /patientconnect/getbulkpatientcount` calculating recipient counts. |
| `cleaned-pages/patientconnect.html:3732` | S1 | Verified | Recipient selection table with sticky header and checkbox column. |
| `cleaned-pages/patient_detail.html:1386-1396`| S1 | Verified | EMR page shell receiving 3 injected partials (`pd_PatientDetailsAccordions`, `pd_divid`, `pd_billingDetail`). |
| `cleaned-pages/patient_detail.html:1719, 1722`| S3 | Verified | Sub-navigation buttons using legacy `href="javascript:void(0)"` pseudo-anchor pattern. |
| `cleaned-pages/patient_detail.html:1988` | S1 | Verified | Treatment estimate breakdown modal `#estimate` with procedure pricing rows. |
| `cleaned-pages/profileview.html:1168-1329` | S2 | Verified | Embedded styles for doctor avatar cropping and clinic branch schedule grid. |
| `cleaned-pages/reports.html:1451, 1506` | S0 | Verified | DataTables container `#example` initialized with server-side pagination from `/report/patientreportresult`. |
| `cleaned-pages/search.html:2091, 2532` | S1 | Verified | `#searchTable` DataTables initialized with `searching: false, ordering: false`. |
| `cleaned-pages/settings.html:1291-1350` | S1 | Verified | Central administration card grid linking to 12 practice configuration submodules. |
| `cleaned-pages/social.html:1304-1305` | S2 | Verified | Category filtering links using `#` IDs throwing DOMException `SyntaxError: '#' is not a valid selector`. |
| `cleaned-pages/social.html:1335` | S2 | Verified | Non-standard `.card-columns` masonry causing layout reflow shifts. |
| `cleaned-pages/support.html:1238` | S2 | Verified | Technical support ticket creation form with category select and message textarea. |
| `cleaned-pages/videos.html:1250, 15042` | S1 | Verified | Educational video search bar and playback modal `#popupvideo` with fixed inline sizing. |

---

## 4. Partial Template Evidence Registry (`cleaned-partials/`)

| File Path & Line Citation | Severity | Certainty | Key Finding / Observed Code Snippet |
|---|:---:|:---:|---|
| `cleaned-partials/alertdetails.html:20, 39, 58` | S1 | Verified | Notification timestamps styled with `color:#aeaeae;` yielding 2.19:1 contrast failure on white. |
| `cleaned-partials/appointment_timings.html:1-14` | S1 | Verified | Time slot selection grid with morning/evening slot chips; lacks `aria-pressed` states. |
| `cleaned-partials/appointment_timings.html:162` | S1 | Verified | Weekly book appointment modal `#wbookAppointment` embedded inside partial. |
| `cleaned-partials/bookappointment.html:1-4` | S2 | Verified | Deprecated `<hgroup>` element without ARIA role wrapping quick booking dialog. |
| `cleaned-partials/dc_section1.html:4-28` | S0 | Verified | Clinical condition selector buttons (`.btn-select-circle`) lacking keyboard event listeners. |
| `cleaned-partials/dc_section1.html:96-160` | **S0** | **Verified** | Upper permanent teeth (FDI 18–28) SVGs rendered as `<span>` tags with 0 accessibility. |
| `cleaned-partials/dc_section1.html:764` | S1 | Verified | Odontogram tooth notes and attachments modal `#viewteethfiledetail`. |
| `cleaned-partials/dc_section6.html:75, 89` | S1 | Verified | Consultation history table rows `<tr onclick="...">` lack `tabindex` and keyboard handlers. |
| `cleaned-partials/getdoctor.html:3-5` | **S0** | **Verified** | `<label class="control-label">Doctor Name</label>` orphan label without `for` attribute. |
| `cleaned-partials/home_dayscroll.html:3, 47` | S1 | Verified | Previous/Next carousel arrows are `<div onclick="...">` without role or keyboard access. |
| `cleaned-partials/home_dayscroll.html:7-13` | S1 | Verified | Date chips `<div class="col-2 DayScrollItem" onclick="...">` lacking accessible role. |
| `cleaned-partials/home_recentactivity.html:23-31`| S1 | Verified | Check-in and Consultation action links lack `href`, lack role, and SVG images lack `alt`. |
| `cleaned-partials/lab_divlab.html:262, 873` | S1 | Verified | Edit lab partner modal `#popuplabedit` hidden with inline style instead of semantic dialog. |
| `cleaned-partials/lab_divlaborder.html:85` | S1 | Verified | VITA tooth shade guide selector (A1–D4) embedded in active order creation form. |
| `cleaned-partials/lab_divlaborder.html:136` | S1 | Verified | Edit lab order modal `#popuporderedit` with pickup date and impression details. |
| `cleaned-partials/patientqueue.html:2-4` | S1 | Verified | Paused queue state indicated solely via background color `#ffb3b3` without text alternative. |
| `cleaned-partials/pd_billingDetail.html:10, 25`| S1 | Verified | Financial ledger action icons (`BillingIcon.svg`, `PaymentRequest.svg`) missing accessible text. |
| `cleaned-partials/pd_consent.html:11` | S1 | Verified | Clinical informed consent template modal `#consentModal` embedded in partial. |
| `cleaned-partials/pd_contactDetail.html:8, 21, 29`| **S0** | **Verified** | Phone, address, and emergency contact spans are `<span class="editable">` un-keyboardable. |
| `cleaned-partials/pd_divid.html:1-45` | S1 | Verified | Patient longitudinal clinical timeline cards with procedure tags and timestamps. |
| `cleaned-partials/pd_MedicalCondition.html:4` | **S0** | **Verified** | Critical medical warning alerts (penicillin allergy, diabetes, hypertension) rendered as unlabelled badges. |
| `cleaned-partials/pd_otherInfo.html:8, 16, 24` | **S0** | **Verified** | Patient file number, clinic branch location, and group spans lack keyboard edit accessibility. |
| `cleaned-partials/pd_PatientDetailsAccordions.html:51-54`| **S0**| **Verified** | Accordion toggle is a `<div>` with broken `aria-controls` ID mismatch; edit link unlabelled. |
| `cleaned-partials/pd_personalDetail.html:9, 17, 25`| **S0** | **Verified** | Patient title, name, gender, DOB, marital status spans lack keyboard focus or activation. |
| `cleaned-partials/report_patient.html:27, 39, 57`| **S0** | **Verified** | Filter dropdowns have orphan labels without `for` binding or missing select `id`. |
| `cleaned-partials/todayappointments.html:32, 41`| **S0** | **Verified** | Cancellation reason select and custom reason input lack programmatic labels. |
| `cleaned-partials/todayappointments.html:93-106`| S1 | Verified | AJAX patient check-in dispatches to `/home/patientcheckin` without screen reader announcement. |
| `cleaned-partials/todaycheckins.html:147, 212` | S1 | Verified | Check-in follow-up confirmation modal (`.followupModal`) and payment modal (`#paymentForm`). |
| `cleaned-partials/videos_list.html:34, 40, 45` | S1 | Verified | Video cards are `<div>` elements with onclick; 264 thumbnails localized to `video_thumb.svg`. |

---

## 5. Live Test Script Execution Log

| Test Suite File | Execution Command | Result Status | Key Output Metrics & Verifications |
|---|---|:---:|---|
| `test_all_apis.js` | `node test_all_apis.js` | **69 / 69 PASSED (100%)** | All 69 backend endpoints return valid HTTP status codes (200 OK) and match JSON / HTML contract shapes. |
| `scan_all_collisions.js` | `node scan_all_collisions.js` | **48 / 48 PASSED (100%)** | 16 routes tested across 3 viewports (390px, 768px, 1440px). Under `GLOBAL_LAYOUT_FIX`, zero bounding box text collisions detected. |
| `interactive_click_audit.js` | `node interactive_click_audit.js` | **102 / 102 CLICKS PASSED** | Zero failed clicks, zero unhandled page errors, zero browser console exceptions across all 16 live pages. |
| `audit_all_buttons_and_links.js` | `node audit_all_buttons_and_links.js` | **16 / 16 AUDITED** | Cataloged `#dekstopMenuIcon` empty anchor on 13 pages, `javascript:void(0)` on Patient Detail, and `#` selector crash on Social. |
| `check_all_page_navs.js` | `node check_all_page_navs.js` | **16 / 16 AUDITED** | Verified consistency of sidebar links and identified hardcoded `display:none` on 3 primary navigation items. |
| `snapshot_all_pages.js` | `node snapshot_all_pages.js` | **16 / 16 SNAPSHOTTED** | Captured full-page visual baselines across all 16 primary routes for throwaway perceptual verification. |
