# Architecture & Technical Hook Matrix: 16 Pages & 24 Partials

**Document ID:** ARCH-MATRIX-2026-R2-01  
**Author:** Top-Level Manager 2: Executive Quality & Architecture Director  
**Target:** `cleaned-pages/` (16 screens) and `cleaned-partials/` (24 partials)  
**Authority:** Approved Project Mandate (`NEW_CHAT_IMPLEMENTATION_PROMPT.md § 0, 3, 5, 7`)  
**Status:** AUTHORITATIVE TECHNICAL MATRIX  

---

## 1. Architectural Overview & Hook Preservation Rule
The legacy dental clinic application relies on client-side jQuery scripts that interact directly with the DOM via specific element IDs, CSS classes, form input names, and data attributes. Furthermore, `server.js` performs exact substring replacements to inject dynamic data.

**The Golden Hook Invariant**:
- Builders MUST NOT remove or rename any existing `id` attribute.
- Builders MUST NOT change the `name` attribute of any form element (`<input>`, `<select>`, `<textarea>`).
- Builders MUST NOT change the query parameters or URL structure of AJAX calls.
- Builders MUST preserve exact injection needles required by `server.js`.
- Structural modernization (converting to semantic `<main>`, `<header>`, `<nav>`, `<section>`, `<article>`, `<dialog>`) and visual modernization (styling with `--ui-*` tokens) must be constructed around these preserved hooks.

---

## 2. Complete 16-Page Technical Matrix

### Page 1: Login (`cleaned-pages/account_login.html`)
- **Route**: `/account/login` (Lines: 1,076 | Size: 37,009 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - `#UserName`: Username text input (`name="UserName"`).
  - `#Password`: Password input (`name="Password"`).
  - `#RememberMe`: Checkbox input (`name="RememberMe"`).
  - Form submit button targeting POST `/account/login`.
- **Server Injection**: None (direct static file read).
- **A11y & Redesign Requirements**: Single `<h1>` "Clinic Sign In", `<main>` wrapper, visible focus rings, brand teal CTA, zoom permitted.

### Page 2: Dashboard (`cleaned-pages/home_index.html`)
- **Route**: `/` or `/home/index` (Lines: 6,253 | Size: 337,471 B)
- **Subagent Owner**: Subagent 4 (Dashboard + Appointment List Builder)
- **Rollout Loop**: Loop 3
- **Critical DOM Hooks**:
  - `.todaysSchedule`: Header schedule counter (updated dynamically).
  - `#DayScrollContainer`: 7-day horizontal appointment scroller container.
  - `#todayAppointmentsTable`: Scheduled appointments table.
  - `#todayCheckinsTable`: Checked-in patients table.
  - `#doctorDropdown`: Doctor switcher dropdown.
  - `#recentActivityList`: Recent clinic activity list.
  - `#btnSave`: Quick add patient save button.
- **Server Injection Needles**:
  - Line 424: `<div class="">\n\n</div>` (replaces with appointment table HTML).
  - Line 425: `$(".todaysSchedule").html('0');` (replaces schedule count).
- **A11y & Redesign Requirements**: Single `<h1>` "Practice Operational Dashboard", `<main>` landmark, skip link, accessible time slot buttons, 44px mobile touch targets.

### Page 3: Calendar (`cleaned-pages/calendar.html`)
- **Route**: `/calendar/index` (Lines: 4,799 | Size: 260,928 B)
- **Subagent Owner**: Subagent 5 (Calendar Builder)
- **Rollout Loop**: Loop 4
- **Critical DOM Hooks**:
  - `#calendar`: FullCalendar 2.x mount element.
  - `#btnBlockApp`: Block appointment action button.
  - `#btnGotoDate`: Quick date jump trigger.
  - `#doctorLi`: Doctor filter list.
  - `#bookAppointmentModal`: Modal dialog container hook.
  - `#procedureAutocomplete`: Autocomplete search input for procedures.
- **Server Injection**: None (calendar events retrieved via GET `/calendar/getdiaryevents`).
- **A11y & Redesign Requirements**: Single `<h1>` "Appointment Diary Calendar", `<main>` landmark, keyboard operable calendar navigation, accessible modal dialog.

### Page 4: Appointment List (`cleaned-pages/appointment_list.html`)
- **Route**: `/home/appointmentlist` (Lines: 2,895 | Size: 177,696 B)
- **Subagent Owner**: Subagent 4 (Dashboard + Appointment List Builder)
- **Rollout Loop**: Loop 3
- **Critical DOM Hooks**:
  - `.btncheckin`: Check-in action button triggering `/home/patientcheckin`.
  - `.apptPay`: Payment modal trigger.
  - `.btnAppointment`: Cancel/reschedule appointment trigger.
  - `.CollapseIcon`: Row accordion toggle for appointment metadata.
- **Server Injection**: Handled via `buildAppointmentListPage` in `server.js:452-510`.
- **A11y & Redesign Requirements**: Single `<h1>` "Patient Appointment Register", `<main>` landmark, table header `scope="col"`, responsive mobile card fallback.

### Page 5: Dental Consultation & Odontogram (`cleaned-pages/dental_consultation.html`)
- **Route**: `/dental/consultation?patientid={id}` (Lines: 3,930 | Size: 206,099 B)
- **Subagent Owner**: Subagent 6 (Dental Consultation Builder)
- **Rollout Loop**: Loop 5
- **Critical DOM Hooks**:
  - `#section1` to `#section6`: 6 clinical workflow tabs:
    - `#section1`: Odontogram & conditions matrix (`dc_section1.html`).
    - `#section2`: Treatment procedures catalog.
    - `#section3`: Prescription formulary.
    - `#section4`: Invoicing & billing summary.
    - `#section5`: Case sheet preview & print.
    - `#section6`: Historical consultations feed (`dc_section6.html`).
  - Tooth condition toggle buttons sending POST `/dental/patientdentaldetailconditions`.
- **Server Injection Needles**:
  - Lines 1408-1413: Exact section div replacements (`<div id="section1" class="tab-pane active " style="padding: 10px !important;"></div>`, etc.).
  - Line 1430: Tab switching script before `</body>`.
  - `customizePatientPage`: Replaces `2223997`, `Ms.  Yalini`, `Yalini`, `7548801024`, `7241`.
- **A11y & Redesign Requirements**: Single `<h1>` "Clinical Dental Consultation", `<main>` landmark, keyboard operable tooth buttons with accessible FDI labels, abrasion/attrition hidden.

### Page 6: Patient Detail & EMR (`cleaned-pages/patient_detail.html`)
- **Route**: `/patient/detail?patientid={id}` (Lines: 6,045 | Size: 294,270 B)
- **Subagent Owner**: Subagent 7 (Patient Detail + Lab Builder)
- **Rollout Loop**: Loop 4
- **Critical DOM Hooks**:
  - `#divid`: Patient clinical header banner (`pd_divid.html`).
  - `#billingDetail`: Billing overview container (`pd_billingDetail.html`).
  - `#PatientDetailsAccordions`: Master accordion wrapper (`pd_PatientDetailsAccordions.html`).
  - `#TabBtnPatientCommunication`: Communication drawer button (duplicate ID at lines 1696 and 1809; jQuery handler at line 4207).
- **Server Injection Needles**:
  - Line 1392: `<div id="divid" style="margin-top:15px;"></div>`
  - Line 1393: `<div id="billingDetail"></div>`
  - Line 1394: `<div id="PatientDetailsAccordions"></div>`
  - `customizePatientPage` placeholder replacements.
- **A11y & Redesign Requirements**: Single `<h1>` "Patient Electronic Medical Record", `<main>` landmark, accessible accordion disclosure widgets (`aria-expanded`), skip link.

### Page 7: Laboratory (`cleaned-pages/lab.html`)
- **Route**: `/lab/laboratory` (Lines: 2,859 | Size: 160,270 B)
- **Subagent Owner**: Subagent 7 (Patient Detail + Lab Builder)
- **Rollout Loop**: Loop 4
- **Critical DOM Hooks**:
  - `#divlab`: Main laboratory orders & suppliers container.
  - `#labMenu`: Sub-navigation between orders and directory (`lab_menulab.html`).
  - `#divlaborder`: New lab case creation modal (`lab_divlaborder.html`).
- **Server Injection Needle**:
  - Line 1275: `<div id="divlab" style=""></div>` (replaces with `lab_divlab`).
- **A11y & Redesign Requirements**: Single `<h1>` "Dental Laboratory Tracking", `<main>` landmark, accessible data table, form field labels.

### Page 8: Patient Connect (`cleaned-pages/patientconnect.html`)
- **Route**: `/patientconnect/index` (Lines: 6,028 | Size: 437,638 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - `#btnGetCount`: Calculate recipient count button.
  - `#btnSendMessage`: Dispatch bulk SMS/WhatsApp message.
  - `#messageContent`: Campaign message textarea.
  - Filter criteria dropdowns (group, due balance, last visit date).
- **Server Injection**: None.
- **A11y & Redesign Requirements**: Single `<h1>` "Patient Outreach & Connect", `<main>` landmark, live region for calculated recipient count (`aria-live="polite"`).

### Page 9: Reports (`cleaned-pages/reports.html`)
- **Route**: `/report/reports` (Lines: 2,938 | Size: 171,995 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - `#GenerateReport`: Report generation trigger button.
  - `#reportContainer`: DataTables target container (`report_patient.html`).
  - Date range inputs and report type selector pills.
- **Server Injection**: None (DataTables populates via AJAX `/report/patientreportresult`).
- **A11y & Redesign Requirements**: Single `<h1>` "Practice Analytical Reports", `<main>` landmark, accessible tabular controls.

### Page 10: Social Marketing (`cleaned-pages/social.html`)
- **Route**: `/social/index` (Lines: 3,530 | Size: 199,936 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - `#ScrollRight`: Horizontal poster scroller control.
  - 71 promotional social sharing triggers (WhatsApp, Facebook, LinkedIn, Twitter, Email).
- **Server Injection**: None.
- **A11y & Redesign Requirements**: Single `<h1>` "Dental Marketing & Social Creatives", `<main>` landmark, accessible button text (no empty icons without `aria-label`).

### Page 11: Settings (`cleaned-pages/settings.html`)
- **Route**: `/home/settings` (Lines: 2,935 | Size: 161,254 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - Navigation cards to 14 practice sub-pages (Users, Locations, Fees, Timings, Consents, Groups, Procedures, Medical Conditions, Suppliers, Remedies, Packages, Referrals, Grades, Shortcuts).
- **Server Injection**: Sub-pages rendered via `renderSettingsSubPage` (Line 772).
- **A11y & Redesign Requirements**: Single `<h1>` "Practice Configuration Center", `<main>` landmark, card grid with accessible links and clear focus states.

### Page 12: Search (`cleaned-pages/search.html`)
- **Route**: `/home/search` (Lines: 3,708 | Size: 210,886 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - `#btnSearch`: Search trigger button.
  - `#btnActive`: Active vs deactivated patient toggle button.
  - `#searchTerm`: Multi-field search input (name, phone, file #).
- **Server Injection**: None.
- **A11y & Redesign Requirements**: Single `<h1>` "Patient Registry Search", `<main>` landmark, search input with explicit `<label>`.

### Page 13: Profile View (`cleaned-pages/profileview.html`)
- **Route**: `/home/profileview` (Lines: 2,649 | Size: 151,770 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - Doctor bio credentials, registration details, clinic branch timings.
- **Server Injection**: None.
- **A11y & Redesign Requirements**: Single `<h1>` "Doctor Professional Profile", `<main>` landmark.

### Page 14: Support (`cleaned-pages/support.html`)
- **Route**: `/home/support` (Lines: 2,521 | Size: 150,814 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - `#btnsupport`: Ticket submission button.
  - Ticket category dropdown and description textarea.
- **Server Injection**: None.
- **A11y & Redesign Requirements**: Single `<h1>` "Technical Support & Helpdesk", `<main>` landmark, explicit form labels.

### Page 15: FAQ (`cleaned-pages/faq.html`)
- **Route**: `/home/faq` (Lines: 2,654 | Size: 163,542 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - Collapsible FAQ question headers.
- **Server Injection**: None.
- **A11y & Redesign Requirements**: Single `<h1>` "Knowledge Base & FAQs", `<main>` landmark, accessible disclosure buttons.

### Page 16: Videos (`cleaned-pages/videos.html`)
- **Route**: `/home/videos` (Lines: 16,456 | Size: 822,165 B)
- **Subagent Owner**: Subagent 8 (Remaining Pages Builder)
- **Rollout Loop**: Loop 6
- **Critical DOM Hooks**:
  - `#SearchButton`: Video search button.
  - Video cards container (`videos_list.html`, 13,758 lines | 668,653 B).
  - Video playback modal and SMS dispatch modal.
- **Server Injection**: None.
- **A11y & Redesign Requirements**: Single `<h1>` "Patient Education Video Library", `<main>` landmark, accessible modal dialogs.

---

## 3. The 24 Partials Integration & Governance Map

| # | Partial Template | Target Screen | Injection Mechanism | Hook Preservation Requirements |
|---|---|---|---|---|
| 1 | `alertdetails.html` | Global Shell | Header popover | Alert dismissal and warning pills |
| 2 | `appointment_timings.html` | Calendar | Dynamic slot render | `#appointmentTimings` container |
| 3 | `bookappointment.html` | Calendar | FullCalendar modal | `#bookAppointmentModal` |
| 4 | `dc_section1.html` | Dental Consultation | `server.js:1408` string replace | Teeth 11-85 IDs, condition tags, abrasion/attrition hidden |
| 5 | `dc_section6.html` | Dental Consultation | `server.js:1413` string replace | Historical consultation timeline |
| 6 | `getdoctor.html` | Calendar/Dashboard | Partial inclusion | Doctor avatar and ID select |
| 7 | `home_dayscroll.html` | Dashboard | Dynamic scroller | Active day classes (`.activeDay`) |
| 8 | `home_recentactivity.html` | Dashboard | Feed container | `#recentActivityList` |
| 9 | `lab_divlab.html` | Laboratory | `server.js:1275` string replace | `#divlab` container, supplier cards |
| 10 | `lab_divlaborder.html` | Laboratory | Lab order modal | Order form inputs, shade dropdown |
| 11 | `lab_menulab.html` | Laboratory | Lab tabs | Tab switching buttons |
| 12 | `patientqueue.html` | Dashboard | Waiting room widget | Queue items, delete action |
| 13 | `pd_MedicalCondition.html` | Patient Detail | EMR Accordion | Medical alert badges |
| 14 | `pd_PatientDetailsAccordions.html`| Patient Detail | `server.js:1394` string replace | `#PatientDetailsAccordions` master wrapper |
| 15 | `pd_billingDetail.html` | Patient Detail | `server.js:1393` string replace | `#billingDetail` ledger container |
| 16 | `pd_consent.html` | Patient Detail | EMR Accordion | Signed consent triggers |
| 17 | `pd_contactDetail.html` | Patient Detail | EMR Accordion | Contact inputs (`name="Mobile"`, etc.) |
| 18 | `pd_divid.html` | Patient Detail | `server.js:1392` string replace | `#divid` clinical header banner |
| 19 | `pd_otherInfo.html` | Patient Detail | EMR Accordion | Demographic notes |
| 20 | `pd_personalDetail.html` | Patient Detail | EMR Accordion | Patient name, gender, DOB inputs |
| 21 | `report_patient.html` | Reports | DataTables container | Filter inputs, `#reportContainer` |
| 22 | `todayappointments.html` | Dashboard | Modal dialog | Check-in buttons (`.btncheckin`) |
| 23 | `todaycheckins.html` | Dashboard | Modal dialog | Checked-in patient rows |
| 24 | `videos_list.html` | Videos | Video library partial | Video thumbnail cards, SMS buttons |

---
**Approved by:**  
*Executive Quality & Architecture Director (Top-Level Manager 2)*  
*Teamwork Conversation ID: 0854381c-a1eb-4de7-8aef-3d06b47961cf*
