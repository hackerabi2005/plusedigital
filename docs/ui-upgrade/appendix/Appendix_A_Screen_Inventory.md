# Appendix A: Complete Screen Inventory & Topology
**Pulse Dental Practice Management System (`mydigitalclinic.net` Reconstructed Baseline)**
**Project Scope**: UI Upgrade Planning & Modernization Documentation
**Status**: Authoritative Verified Baseline

---

## 1. Overview of Application Screens

The Pulse Dental Practice Management System comprises exactly **16 primary full-page views** located in `cleaned-pages/` (totaling 68,172 lines of reconstructed production HTML) and **24 modular partial views** located in `cleaned-partials/` (totaling 21,462 lines of HTML). Together, they form an 89,634-line production application surface serving dentists, clinical assistants, receptionists, accountants, and clinic administrators.

Every screen has been inspected in local source code and audited live via Node.js (`server.js`) on `http://localhost:3000` across 3 viewport widths (390px mobile, 768px tablet, 1440px desktop).

---

## 2. Master Screen Inventory Table

The following master table details each of the 16 primary screens, including exact file paths, line counts, bytes, route mappings, primary user persona, clinical role, and complexity score.

| # | Screen Identifier | Route URL in `server.js` | Source File Path | Line Count | Size (Bytes) | Complexity (1–10) | Primary Clinical / Administrative Role | Layout Architecture |
|---|---|---|---|---:|---:|:---:|---|---|
| 1 | **Login Gateway** | `/account/login` (`server.js:1241-1252`) | `cleaned-pages/account_login.html` | 1,076 | 37,009 | 2/10 | Authentication gateway for all clinic staff and dentists. Credential validation, Remember Me toggle, password visibility toggle, session cookie issuance. | Standalone card layout; isolated from main app shell; no sidebar; 2 embedded modals (`#myModal`, `#privacyModal`). |
| 2 | **Clinic Dashboard** | `/` or `/home/index` (`server.js:1260-1262`) | `cleaned-pages/home_index.html` | 6,253 | 337,471 | 9/10 | Executive operational cockpit. 7-day appointment day-scroll carousel, time slot availability matrix, today's appointments table, patient check-in/checkout queue, doctor selector, alert warnings, quick-add patient, and weekly production ZingChart. | Full App Shell; fixed header + collapsible sidebar; dynamic partial injection for today's appointments, check-ins, recent activity. |
| 3 | **Interactive Diary Calendar** | `/calendar/index` (`server.js:1264-1266`) | `cleaned-pages/calendar.html` | 4,799 | 260,928 | 8/10 | Appointment scheduling and doctor time allocation. FullCalendar 2.3.2 grid with month, week, and day views; drag-and-drop rescheduling; doctor filtering; slot-click booking dialog; appointment cancellation reasons modal. | Full App Shell; heavy FullCalendar viewport container; 6 embedded modal definitions; extensive inline scheduling scripts. |
| 4 | **Appointment List Register** | `/home/appointmentlist` (`server.js:1434-1437`) | `cleaned-pages/appointment_list.html` | 2,895 | 177,696 | 7/10 | Operational patient roster and receptionist workflow. Tabular register of booked appointments, filterable by date, doctor, and clinic location; check-in trigger; payment collection modal; row expand/collapse drawer for patient details. | Full App Shell; dynamic table row compilation (`renderAppointmentListRows()`); 4 embedded modals (`#dialogDoctor`, `#dialogAppointmentLayout`, `#paymentFormLayout`, `#deleteAppointment`). |
| 5 | **Dental Consultation & Odontogram** | `/dental/consultation?patientid={id}` (`server.js:1398-1432`) | `cleaned-pages/dental_consultation.html` | 3,930 | 206,099 | 10/10 | Core clinical examination workspace. Patient EMR header banner, interactive 32-tooth graphical odontogram (SVG condition filters), and 6 dynamic clinical tabs: (1) Condition matrix, (2) Procedures, (3) Prescriptions, (4) Invoicing, (5) Print case sheet, (6) Historical sessions. | Full App Shell; heavy tabbed clinical workspace; multi-quadrant tooth layout; 6 dynamic section partials. |
| 6 | **Comprehensive Patient EMR & Detail** | `/patient/detail?patientid={id}` (`server.js:1386-1396`) | `cleaned-pages/patient_detail.html` | 6,045 | 294,270 | 9/10 | Longitudinal electronic medical record. Patient demographic profile card, quick-action clinical toolbar, clinical timeline, billing ledger, and 5 nested EMR accordions (personal info, contact details, other info, consents, medical conditions). | Full App Shell; tabbed EMR layout with nested expandable accordions; 8 partial inclusions; extensive X-Editable inline spans. |
| 7 | **Dental Laboratory Tracking** | `/lab/laboratory` (`server.js:1272-1277`) | `cleaned-pages/lab.html` | 2,859 | 160,270 | 6/10 | Laboratory case manager. Lab catalog menu (`lab_menulab.html`), active work orders tracking table (`lab_divlaborder.html`), external supplier directory (`lab_divlab.html`), add lab case order form, shade selection, due date alerts, delivery confirmations. | Full App Shell; sub-navigation tabs; dynamic partial injection into `#divlab` and `#divlaborder`. |
| 8 | **Patient Connect & Bulk Campaigns** | `/patientconnect/index` (`server.js:1279-1281`) | `cleaned-pages/patientconnect.html` | 6,028 | 437,638 | 7/10 | Practice outreach and automated communication hub. Dynamic recipient filtering (group, balance, visit range), real-time recipient count calculation (`/patientconnect/getbulkpatientcount`), message composer with tag variables, bulk SMS/WhatsApp dispatch, delivery audit logs. | Full App Shell; split-pane filter and message composition layout; DataTables recipient grid; delivery history modal. |
| 9 | **Clinical & Financial Reports** | `/report/reports` (`server.js:1283-1285`) | `cleaned-pages/reports.html` | 2,938 | 171,995 | 7/10 | Practice analytics and financial audit suite. Patient demographic register, clinical consultation report, financial revenue register, DataTables 1.10 server-side pagination (`/report/patientreportresult`), date range filters, column sorting, Excel/PDF export triggers. | Full App Shell; report category selector tabs; DataTables container with server-side AJAX processing; export toolbar. |
| 10 | **Social Media Marketing Hub** | `/social/index` (`server.js:1287-1289`) | `cleaned-pages/social.html` | 3,530 | 199,936 | 5/10 | Dental marketing and greeting poster repository. Categorized promotional creatives (Diwali, Christmas, Dental Hygiene, Implants), live clinic branding overlay (doctor name, phone, address), one-click sharing hooks to WhatsApp, Facebook, LinkedIn, Twitter, Email. | Full App Shell; category filtering tabs; masonry card column layout (`.card-columns`); social share action buttons. |
| 11 | **Practice Configuration Master** | `/home/settings` (`server.js:1291-1350`) | `cleaned-pages/settings.html` | 2,935 | 161,254 | 8/10 | Central administration control center. Card grid navigating to 12 dedicated practice submodules: Users & Roles, Clinic Locations, Consultation Fees, Working Timings, Informed Consents, Patient Groups, Procedures Master, Medical Conditions, Suppliers/Labs, Prescription Formulary, Package Remedies, Specialist Referrals. | Full App Shell; 12 administrative navigation cards; bidirectional subpage routing in `server.js:1296-1350`. |
| 12 | **Global Patient & File Search** | `/home/search` (`server.js:1370-1372`) | `cleaned-pages/search.html` | 3,708 | 210,886 | 5/10 | Clinic-wide registry search. Multi-field filtering by Patient Name, File Number, or Mobile Phone, active vs deactivated patient toggling (`#btnActive`), paginated results table, instant navigation links to EMR, Appointment, or Odontogram. | Full App Shell; search input card; filter chips; DataTables client-side result grid (`#searchTable`). |
| 13 | **Doctor Profile & Clinic Info** | `/home/profileview` (`server.js:1374-1376`) | `cleaned-pages/profileview.html` | 2,649 | 151,770 | 4/10 | Professional bio and clinic credentials display. Doctor degree, dental council registration number, consultation specialties, clinic branch timings, practice photos, contact information management. | Full App Shell; profile card; clinic timings table; doctor photo avatar upload. |
| 14 | **Support & Ticketing Portal** | `/home/support` (`server.js:1378-1380`) | `cleaned-pages/support.html` | 2,521 | 150,814 | 3/10 | Customer technical assistance portal. Ticket creation form (`#btnsupport`), issue classification dropdown (Billing, Software Bug, Feature Request, Hardware), message description textarea, emergency technical helpline numbers. | Full App Shell; two-column layout: ticket submission form on left, hotline contact info card on right. |
| 15 | **Knowledge Base & FAQ** | `/home/faq` (`server.js:1382-1384`) | `cleaned-pages/faq.html` | 2,654 | 163,542 | 4/10 | Practice management knowledge base. Collapsible accordion categories covering appointment workflows, EMR navigation, billing/tax compliance, odontogram charting tips, keyboard navigation shortcuts. | Full App Shell; categorized accordion container (`#accordion`); collapsible panels with search filter. |
| 16 | **Patient Education Videos Library** | `/home/videos` (`server.js:1268-1270`) | `cleaned-pages/videos.html` | 16,456 | 822,165 | 7/10 | Comprehensive clinical video library (810 action buttons). Procedure search (`#SearchButton`, autocomplete), procedural category filters (Orthodontics, Endodontics, Implants, Periodontics), educational video playback modal, SMS video link dispatch modal. | Full App Shell; procedure category tab bar; heavy video thumbnail card grid (`videos_list.html`); 2 video modals. |

---

## 3. Detailed Topology of Screen Submodules & Workflows

### 3.1 Screen 1: Login Gateway (`cleaned-pages/account_login.html`)
- **Route**: `GET /account/login`, `POST /account/login` (`server.js:1241-1252`)
- **Key Elements**:
  - Logo branding: `Pulse-logo-resize-1.png`
  - Input: `#UserName` (`input[type="text"]`, line 550)
  - Input: `#Password` (`input[type="password"]`, line 553)
  - Checkbox: `#RememberMe` (line 556)
  - Button: `.btn-login` (line 561)
  - Modals: `#myModal` (Terms of Use, line 621), `#privacyModal` (Privacy Policy, line 643)
- **Clinical Role**: Secure user authentication; establishes doctor identity and branch access scope.

### 3.2 Screen 2: Clinic Dashboard (`cleaned-pages/home_index.html`)
- **Route**: `GET /` or `GET /home/index` (`server.js:1260-1262`)
- **Key Modules**:
  1. **Top Appointment Carousel**: `home_dayscroll.html` injected via `GET /home/getappointmentdays?start=0` (line 1378).
  2. **Time Slot Matrix**: `appointment_timings.html` injected via `GET /home/getappointmenttimings` (line 1382).
  3. **Today's Appointments Roster**: `todayappointments.html` loaded into `#todayAppointmentsTable` via `GET /home/todayappointments` (line 1388).
  4. **Waiting Room Check-in Queue**: `todaycheckins.html` loaded into `#todayCheckinsTable` via `GET /home/todaycheckins` (line 1392).
  5. **15-Day Production Tracker**: ZingChart rendered in `#chartDiv3` (line 1364) via `GET /report/homeweekly2`.
  6. **Recent Activity Feed**: `home_recentactivity.html` loaded via `GET /home/getrecentactivity` (line 1400).
- **Clinical Role**: Primary real-time command center for day-to-day dental operations.

### 3.3 Screen 3: Interactive Diary Calendar (`cleaned-pages/calendar.html`)
- **Route**: `GET /calendar/index` (`server.js:1264-1266`)
- **Key Modules**:
  1. **FullCalendar Container**: `#calendar` (line 1755), initialized with `agendaWeek`, `slotDuration: '00:15:00'`.
  2. **Doctor Filter Pills**: `#doctorFilter` displaying doctor color codes.
  3. **Event Booking Modal**: `#dialogAppointmentLayout` (line 961) triggered on slot click.
  4. **Appointment Card Modal**: `#popupEventForm` (line 2676) displaying clicked appointment details.
  5. **Time Blocking Modal**: `#appointmentblock` (line 3184) to block practitioner time.
  6. **Date Jumper Modal**: `#modalGotodate` (line 3245) with datepicker input.
- **Clinical Role**: Multi-operatory chair scheduling, doctor utilization management, patient appointment booking.

### 3.4 Screen 4: Appointment List Register (`cleaned-pages/appointment_list.html`)
- **Route**: `GET /home/appointmentlist` (`server.js:1434-1437`)
- **Key Modules**:
  1. **Filters Toolbar**: Date range, Doctor dropdown (`#doctorName`), Location selector (`#locationSelect`).
  2. **Appointment Register Table**: `#AppointmentListTable` (line 1242) populated via `server.js:429-504`.
  3. **Row Expansion Drawer**: `.CollapseIcon` (line 1289) revealing patient contact and action buttons.
  4. **Payment Modal Trigger**: `.apptPay` invoking `#paymentFormLayout` (line 991).
  5. **Cancellation Trigger**: `.btnAppointment` invoking `.bs-example-modal-sm` (line 1417).
- **Clinical Role**: Front-desk appointment triage, attendance tracking, payment collection upon departure.

### 3.5 Screen 5: Dental Consultation & Odontogram (`cleaned-pages/dental_consultation.html`)
- **Route**: `GET /dental/consultation?patientid={id}` (`server.js:1398-1432`)
- **Key Modules**:
  1. **EMR Patient Header**: Patient name, age, gender, file number, outstanding balance banner.
  2. **Odontogram Vector Chart**: `#section1` (`dc_section1.html`) containing 32 permanent teeth (FDI 18–48) and 20 primary teeth (FDI 55–85) rendered via `/dental/getteethimage`.
  3. **Condition Matrix**: Caries, Missing, Fracture, RCT, Crown, Restored, Mobile condition filters.
  4. **Treatment Procedures**: `#section2` populated via `server.js:1406` (`buildProceduresHtml()`).
  5. **Prescription Formulary**: `#section3` populated via `server.js:1408` (`buildPrescriptionsHtml()`).
  6. **Invoicing & Billing**: `#section4` populated via `server.js:1410` (`buildBillingHtml()`).
  7. **Case Sheet Print Preview**: `#section5` populated via `server.js:1412` (`buildPreviewAndPrintHtml()`).
  8. **Consultation History**: `#section6` (`dc_section6.html`) detailing prior dental treatments.
- **Clinical Role**: Core dental operatory clinical charting, diagnosis, procedure pricing, and prescription generation.

### 3.6 Screen 6: Comprehensive Patient EMR & Detail (`cleaned-pages/patient_detail.html`)
- **Route**: `GET /patient/detail?patientid={id}` (`server.js:1386-1396`)
- **Key Modules**:
  1. **Patient Demographic Card**: Avatar, patient ID, mobile phone, address, group badge.
  2. **Action Bar**: Add Procedure (`#btnAddProcedure`), Add Rx (`#btnAddRx`), Add Invoice (`#btnAddBill`), Clinical Notes (`#btnPatientNotes`), Send SMS (`#btnSendSms`).
  3. **Longitudinal Timeline**: `#divid` populated via `pd_divid.html` (line 1735).
  4. **Billing Ledger**: `#billingDetail` populated via `pd_billingDetail.html` (line 1740).
  5. **5 Expandable Accordions**: Injected via `pd_PatientDetailsAccordions.html`:
     - Personal Information (`pd_personalDetail.html`)
     - Contact Information (`pd_contactDetail.html`)
     - Other Information (`pd_otherInfo.html`)
     - Informed Consents (`pd_consent.html`)
     - Medical Warning Conditions (`pd_MedicalCondition.html`)
- **Clinical Role**: Longitudinal electronic health record (EHR/EMR), patient history, medical contraindication alerts.

### 3.7 Screen 7: Dental Laboratory Tracking (`cleaned-pages/lab.html`)
- **Route**: `GET /lab/laboratory` (`server.js:1272-1277`)
- **Key Modules**:
  1. **Sub-Navigation Tabs**: Lab Orders tab vs Lab Directory tab (`lab_menulab.html`).
  2. **Active Orders Table**: `#divlaborder` (`lab_divlaborder.html`) with order date, tooth #, shade, and due date.
  3. **Lab Partners Directory**: `#divlab` (`lab_divlab.html`) with lab contact cards.
  4. **Add Order Modal**: `#popuporderedit` with tooth shade selector (VITA classical shade guide A1–D4), lab partner selection, impression pickup date.
- **Clinical Role**: Management of external dental prosthesis fabrication (crowns, bridges, dentures, orthodontic aligners).

### 3.8 Screen 8: Patient Connect & Bulk Campaigns (`cleaned-pages/patientconnect.html`)
- **Route**: `GET /patientconnect/index` (`server.js:1279-1281`)
- **Key Modules**:
  1. **Campaign Filter Bar**: Filter by patient group, last visit date, outstanding balance.
  2. **Recipient Counter**: Dynamic AJAX call to `POST /patientconnect/getbulkpatientcount` (line 3680).
  3. **Message Composer**: Textarea with character counter and dynamic placeholder tags (`{PatientName}`, `{ClinicPhone}`).
  4. **Dispatch Channels**: SMS broadcast and WhatsApp messaging triggers.
  5. **Delivery Audit History**: `#popupSmsHistory` displaying recipient delivery timestamps and status.
- **Clinical Role**: Patient retention, recall marketing, checkup reminders, seasonal clinic greetings.

### 3.9 Screen 9: Clinical & Financial Reports (`cleaned-pages/reports.html`)
- **Route**: `GET /report/reports` (`server.js:1283-1285`)
- **Key Modules**:
  1. **Report Category Selector**: Demographic Report, Consultation Report, Billing/Collection Report.
  2. **Date Range Filters**: Start date and end date inputs with quick-select presets (Today, This Week, This Month).
  3. **DataTables Grid**: `#example` initialized with server-side pagination (`/report/patientreportresult`, line 1506).
  4. **Export Toolbar**: Export to Excel, PDF, CSV, Print.
  5. **Patient Notes Modal**: `#PatientNoteShow` (line 1464) displaying drill-down clinical documentation.
- **Clinical Role**: Practice revenue analysis, clinician production metrics, tax and audit reconciliation.

### 3.10 Screen 10: Social Media Marketing Hub (`cleaned-pages/social.html`)
- **Route**: `GET /social/index` (`server.js:1287-1289`)
- **Key Modules**:
  1. **Promotional Category Tabs**: Diwali, Christmas, Dental Hygiene, Implants, Orthodontics, New Year (line 1304).
  2. **Card Grid**: Masonry column layout (`.card-columns`, line 1335) with promotional dental graphics.
  3. **Branding Overlay**: Automatically renders clinic phone, doctor name, and clinic address over banner images.
  4. **One-Click Share Buttons**: Direct share hooks to WhatsApp, Facebook, LinkedIn, Twitter, Email.
- **Clinical Role**: Community outreach, dental health promotion, social media content distribution.

### 3.11 Screen 11: Practice Configuration Master (`cleaned-pages/settings.html`)
- **Route**: `GET /home/settings` (`server.js:1291-1350`)
- **Key Modules**:
  - 12 Configuration Hub Navigation Cards:
    1. Clinic Staff & User Roles (`/home/users`)
    2. Practice Branch Locations (`/home/locations`)
    3. Consultation Fee Schedule (`/home/fees`)
    4. Doctor Shift & Working Hours (`/home/appointmenttiming`)
    5. Informed Consent Templates (`/home/consents`)
    6. Patient Group Categories (`/home/groups`)
    7. Procedures Master Catalog (`/home/procedure`)
    8. Medical Conditions Master (`/home/medicalconditions`)
    9. Suppliers & Labs Directory (`/inventory/supplier`)
    10. Prescription Formulary (`/home/remedies`)
    11. Post-Op Care Package Bundles (`/home/packageremedies`)
    12. Specialist Referral Network (`/home/referral`)
- **Clinical Role**: Practice master data governance, clinical protocol configuration, financial fee schedules.

### 3.12 Screen 12: Global Patient & File Search (`cleaned-pages/search.html`)
- **Route**: `GET /home/search` (`server.js:1370-1372`)
- **Key Modules**:
  1. **Multi-Field Search Bar**: Input `#txtsearch` supporting name, mobile phone, or national ID file number.
  2. **Status Filter**: Toggle button `#btnActive` switching between active and archived patients.
  3. **DataTables Search Results**: `#searchTable` (line 2091) displaying matched patients with direct action links to Book Appointment, Open EMR, and Start Odontogram.
- **Clinical Role**: Rapid patient retrieval across front-desk and operatory terminals.

### 3.13 Screen 13: Doctor Profile & Clinic Info (`cleaned-pages/profileview.html`)
- **Route**: `GET /home/profileview` (`server.js:1374-1376`)
- **Key Modules**:
  1. **Doctor Credentials**: Degree, Dental Council Registration ID, Specialization badges.
  2. **Branch Schedules**: Table displaying consultation timings across branch locations (Band Lane, Kurumbpalayam).
  3. **Avatar Upload**: Doctor photo profile management.
- **Clinical Role**: Clinician credentialing, regulatory compliance, public-facing doctor bio management.

### 3.14 Screen 14: Support & Ticketing Portal (`cleaned-pages/support.html`)
- **Route**: `GET /home/support` (`server.js:1378-1380`)
- **Key Modules**:
  1. **Ticket Form**: Issue category dropdown (Billing, Bug, Feature, Hardware), Subject input, Message description.
  2. **Helpline Directory**: Contact support phone numbers, email address, working hours.
- **Clinical Role**: Operational issue reporting and technical helpdesk escalation.

### 3.15 Screen 15: Knowledge Base & FAQ (`cleaned-pages/faq.html`)
- **Route**: `GET /home/faq` (`server.js:1382-1384`)
- **Key Modules**:
  1. **Accordion Categories**: `#accordion` (line 1240) with topics on Appointments, Charting, Invoicing, Lab, and Patient Connect.
  2. **Quick Search Filter**: Filter input to find relevant documentation articles.
- **Clinical Role**: Staff onboarding, operational SOP reference, self-service software help.

### 3.16 Screen 16: Patient Education Videos Library (`cleaned-pages/videos.html`)
- **Route**: `GET /home/videos` (`server.js:1268-1270`)
- **Key Modules**:
  1. **Video Search**: Autocomplete input `#SearchButton` (line 1250).
  2. **Specialty Filter Tabs**: Scaling, Root Canal Treatment, Dental Implants, Braces, Teeth Whitening, Pediatric Care.
  3. **Video Thumbnail Cards**: Rendered via `videos_list.html` (13,758 lines, 810 interactive buttons).
  4. **Video Playback Modal**: `#popupvideo` (line 15042) for chairside patient education.
  5. **SMS Video Link Modal**: `#SMSModel` (line 15019) sending video links directly to patient mobile phones.
- **Clinical Role**: Chairside patient counseling, procedure education, informed consent support.
