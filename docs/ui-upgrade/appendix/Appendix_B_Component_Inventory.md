# Appendix B: UI Component Inventory & Taxonomy
**Pulse Dental Practice Management System (`mydigitalclinic.net` Reconstructed Baseline)**
**Project Scope**: UI Upgrade Planning & Modernization Documentation
**Status**: Authoritative Verified Baseline

---

## 1. Component Architecture & System Overview

This inventory presents an exhaustive taxonomy of all user interface components identified across the 16 full-page views (`cleaned-pages/`) and 24 modular partial views (`cleaned-partials/`). Components are classified across **14 distinct design system categories**.

Every variant lists observed class names, instance counts, sample source file citations with exact line numbers, architectural severity tags (S0–S3), certainty ratings, and target `--ui-*` design tokens.

---

## 2. Category-by-Category Component Inventory

### 2.1 Category 1: Buttons
The legacy application relies on an inconsistent combination of Bootstrap 3/4 button classes, custom clinic classes (`.CustomButton`, `.btnAdvace-search`, `.btnMaxHeight`), and vendor social buttons.

| Component Variant | Selectors / Class Names | Instance Count | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---:|---|:---:|:---:|---|
| **Primary Small Button** | `.btn.btn-primary.btn-sm` | 160 | `cleaned-pages/appointment_list.html:974`<br>`cleaned-pages/calendar.html:974` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-sm` (`padding: var(--ui-space-1) var(--ui-space-3); font-size: var(--ui-font-size-sm); background: var(--ui-color-teal-600);`) |
| **Custom Primary Small** | `.CustomButton.btn.btn-primary.btn-sm` | 38 | `cleaned-pages/appointment_list.html:954`<br>`cleaned-pages/calendar.html:954` | S2 | Verified | Standardize into `--ui-btn-primary`, `--ui-btn-sm` |
| **Plain / Unclassed Button** | `<button class="btn">` | 141 | `cleaned-pages/account_login.html:526`<br>`cleaned-pages/appointment_list.html:786` | S2 | Verified | `--ui-btn-secondary` (`background: var(--ui-color-neutral-100); border: 1px solid var(--ui-color-neutral-300);`) |
| **Primary Medium Button** | `.btn.btn-md.btn-primary` | 7 | `cleaned-pages/home_index.html:3684`<br>`cleaned-pages/lab.html:1262` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-md` (`font-size: var(--ui-font-size-base);`) |
| **Primary Large Button** | `.btn.btn-lg.btn-primary`, `.btn-block` | 4 | `cleaned-pages/calendar.html:2606`<br>`cleaned-pages/support.html:1238` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-lg` (`padding: var(--ui-space-3) var(--ui-space-6);`) |
| **Info / Action Button** | `.btn.btn-info.btn-sm` | 6 | `cleaned-pages/account_login.html:636`<br>`cleaned-pages/dental_consultation.html:2122` | S2 | Verified | `--ui-btn-accent` (`background: var(--ui-color-teal-400); color: white;`) |
| **Success Button** | `.btn.btn-sm.btn-success` | 2 | `cleaned-pages/home_index.html:3712`<br>`cleaned-pages/search.html:1432` | S2 | Verified | `--ui-btn-success` (`background: var(--ui-color-success-600); color: white;`) |
| **Secondary Button** | `.btn.btn-secondary` | 10 | `cleaned-pages/patient_detail.html:1612, 1616, 1650` | S2 | Verified | `--ui-btn-secondary` |
| **Danger / Delete Button** | `.btn.btn-danger` | 1 | `cleaned-pages/reports.html:1579` | S1 | Verified | `--ui-btn-danger` (`background: var(--ui-color-error-600); color: white;`) |
| **Login Submit Button** | `.btn-login` | 1 | `cleaned-pages/account_login.html:561` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-lg`, full-width container |
| **Header Search Trigger** | `.btn.btn-link.btnAdvace-search` | 30 | `cleaned-pages/appointment_list.html:822`<br>`cleaned-pages/home_index.html:822` | S2 | Verified | `--ui-header-action-btn` (`color: var(--ui-color-text-on-brand);`) |
| **Social Share Buttons** | `.btn.btn-social-fb`, `.btn-social-mail` | 1,148 | `cleaned-pages/social.html:1353, 1365` | S3 | Verified | `--ui-btn-social` with embedded Tabler SVG icon |
| **Fixed Height Action** | `.btn.btn-primary.btn-sm.btnMaxHeight` | 5 | `cleaned-pages/dental_consultation.html:2025` | S2 | Verified | `--ui-btn-compact` (`min-height: var(--ui-target-min-size);`) |
| **Reverse Primary Pill** | `.btn.btn-primary-reverse.btn-sm` | 1 | `cleaned-pages/patientconnect.html:3620` | S2 | Verified | `--ui-btn-outline` (`border: 2px solid var(--ui-color-teal-600);`) |

---

### 2.2 Category 2: Form Controls
Form controls feature an inconsistent mix of Bootstrap `.form-control`, ad-hoc inline styles, and unstyled native controls.

| Component Variant | Selectors / Elements | Instance Count | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---:|---|:---:|:---:|---|
| **Standard Text Input** | `input[type="text"].form-control` | 240+ | `cleaned-pages/appointment_list.html:1010`<br>`cleaned-pages/calendar.html:3196` | S1 | Verified | `--ui-input-text` (`border: 1px solid var(--ui-color-border-input); border-radius: var(--ui-radius-sm); height: 2.5rem;`) |
| **Password Input** | `input[type="password"]` | 4 | `cleaned-pages/account_login.html:543`<br>`cleaned-pages/profileview.html:1312` | S1 | Verified | `--ui-input-password` with accessible toggle button |
| **Search Input** | `input[type="search"]`, `.searchfield` | 18 | `cleaned-pages/search.html:1255`<br>`cleaned-pages/appointment_list.html:815` | S2 | Verified | `--ui-input-search` with Tabler search SVG icon |
| **Form Select Dropdown** | `select.form-control` | 82 | `cleaned-pages/appointment_list.html:1020`<br>`cleaned-pages/calendar.html:3206` | S1 | Verified | `--ui-select` (`appearance: none; background-image: url('custom-svg-chevron');`) |
| **Textarea Input** | `textarea.form-control` | 19 | `cleaned-pages/patientconnect.html:3522`<br>`cleaned-partials/dc_section1.html:772` | S2 | Verified | `--ui-textarea` (`line-height: var(--ui-line-height-relaxed); min-height: 5rem;`) |
| **Checkbox Control** | `input[type="checkbox"]` | 65 | `cleaned-pages/patientconnect.html:3709`<br>`cleaned-pages/account_login.html:549` | S2 | Verified | `--ui-checkbox` (`width: 1.25rem; height: 1.25rem; accent-color: var(--ui-color-teal-600);`) |
| **Radio Button Control** | `input[type="radio"]` | 14 | `cleaned-pages/calendar.html:3256`<br>`cleaned-pages/patient_detail.html:2001` | S2 | Verified | `--ui-radio` (`accent-color: var(--ui-color-teal-600);`) |
| **Datepicker Input** | `.datepicker`, `.hasDatepicker` | 26 | `cleaned-pages/calendar.html:3249`<br>`cleaned-pages/appointment_list.html:1212` | S1 | Verified | `--ui-input-date` (tokenized native date or jQuery UI) |
| **Form Group Wrapper** | `.form-group` | 320+ | `cleaned-pages/appointment_list.html:1005` | S2 | Verified | `--ui-form-group` (`display: flex; flex-direction: column; gap: var(--ui-space-2);`) |
| **Form Field Label** | `label`, `.control-label` | 380+ | `cleaned-pages/appointment_list.html:1006` | S2 | Verified | `--ui-form-label` (`font-weight: var(--ui-font-weight-medium); color: var(--ui-color-neutral-700);`) |

---

### 2.3 Category 3: Tables & Data Grids
The application contains exactly 16 table elements divided into DataTables and static roster tables.

| Table Identifier | Purpose / View | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---|:---:|:---:|---|
| `#AppointmentListTable` | Main appointment roster | `cleaned-pages/appointment_list.html:1242` | S1 | Verified | `--ui-table` with responsive scroll container and expandable row drawer |
| `.AppointmentListTable` | Home dashboard today's appointments | `cleaned-pages/home_index.html:2562, 2665` | S1 | Verified | `--ui-table` with status badge indicators |
| `#example` (`.dataTable`) | Analytical reporting suite | `cleaned-pages/reports.html:1451` | S0 | Verified | Restyled DataTables container with `--ui-table`, `--ui-table-header` |
| `#searchTable` (`.dataTable`) | Patient registry search results | `cleaned-pages/search.html:2091` | S1 | Verified | Restyled DataTables with clean pagination pills |
| `#ordertable` (`.dataTable`) | Active lab work orders table | `cleaned-partials/lab_divlab.html:420`<br>`lab_divlaborder.html:77` | S1 | Verified | Restyled DataTables with status badge styling |
| `#example` (`.gridtable`) | Lab suppliers directory | `cleaned-partials/lab_divlab.html:102` | S1 | Verified | Clean CSS table with phone/contact actions |
| `#example` (`.gridtable`) | Bulk SMS recipient patient selection | `cleaned-pages/patientconnect.html:3732` | S1 | Verified | Table with sticky header and checkbox column |
| `#history` (`.gridtable`) | Dental consultation lab history | `cleaned-partials/dc_section6.html:23` | S2 | Verified | Compact clinical history table (`--ui-font-size-sm`) |
| `.table` (`todaycheckins`) | Waiting room checked-in patients roster | `cleaned-partials/todaycheckins.html:17` | S1 | Verified | Real-time queue table with waiting timer |
| `.table` (`recentactivity`) | Audit log feed of doctor actions | `cleaned-partials/home_recentactivity.html:3` | S2 | Verified | Chronological activity timeline table |

---

### 2.4 Category 4: Cards, Panels, and Containers
Heavy class collisions exist between Bootstrap 3 `.panel`, AdminLTE `.box`, and Bootstrap 4 `.card`.

| Component Variant | Selectors / Class Names | Instance Count | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---:|---|:---:|:---:|---|
| **Modern Cards** | `.card` | 565+ | `cleaned-pages/social.html:1338`<br>`cleaned-pages/patientconnect.html:3595` | S2 | Verified | `--ui-card` (`background: var(--ui-color-surface); border: 1px solid var(--ui-color-neutral-200); border-radius: var(--ui-radius-lg); box-shadow: var(--ui-shadow-sm);`) |
| **Card Header** | `.card-header` | 24 | `cleaned-pages/faq.html:1240, 1261, 1283` | S2 | Verified | `--ui-card-header` (`padding: var(--ui-space-4) var(--ui-space-6); border-bottom: 1px solid var(--ui-color-neutral-200);`) |
| **Card Body** | `.card-body` | 3 | `cleaned-partials/pd_divid.html:12, 29, 46` | S2 | Verified | `--ui-card-body` (`padding: var(--ui-space-6);`) |
| **Card Footer** | `.card-footer` | 552 | `cleaned-pages/social.html:1341, 1379` | S2 | Verified | `--ui-card-footer` (`padding: var(--ui-space-3) var(--ui-space-6); background: var(--ui-color-neutral-50);`) |
| **Card Columns Masonry** | `.card-columns` | 1 | `cleaned-pages/social.html:1335` | S2 | Verified | CSS Grid (`grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: var(--ui-space-4);`) |
| **AdminLTE Box** | `.box`, `.box-primary` | 18 | `cleaned-pages/home_index.html:1425`<br>`patient_detail.html:1601` | S2 | Verified | Unify completely into `--ui-card` |
| **Bootstrap Panel** | `.panel`, `.panel-default` | 15 | `cleaned-pages/faq.html:1238`<br>`home_index.html:1961` | S2 | Verified | Unify completely into `--ui-card` |

---

### 2.5 Category 5: Headers, App Shell, and Navigation
Shared across all 15 authenticated application pages.

| Component Element | Selectors / IDs | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---|:---:|:---:|---|
| **App Shell Header** | `.main-header`, `.header`, `.navbar` | `cleaned-pages/home_index.html:701`<br>`appointment_list.html:701` | S0 | Verified | Semantic `<header class="ui-header" role="banner">` (`background: var(--ui-color-teal-600); height: var(--ui-header-height, 4rem); z-index: var(--ui-z-header);`) |
| **Clinic Logo** | `#PulseNavLogo`, `#desktopLogo` | `cleaned-pages/appointment_list.html:705`<br>`home_index.html:705` | S1 | Verified | Brand container with accessible `alt="Pulse Dental PMS"` |
| **Global Patient Search** | `.btnAdvace-search`, `#txtsearch` | `cleaned-pages/appointment_list.html:822`<br>`home_index.html:822` | S1 | Verified | Accessible search bar with Tabler search icon |
| **Quick Calendar Shortcut** | `#dekstopappointmentimg` | `cleaned-pages/appointment_list.html:826` | S2 | Verified | Tabler calendar SVG icon button with tooltip |
| **Notification Bell** | `#alertsDropdown` | `cleaned-pages/appointment_list.html:830` | S1 | Verified | Accessible notification button with badge count |
| **User Profile Dropdown** | `#UserdropdownMenuButton` | `cleaned-pages/appointment_list.html:860` | S1 | Verified | Doctor avatar circle + name + chevron |
| **Mobile Sidebar Toggle** | `.sidebar-toggle`, `[data-toggle="offcanvas"]` | `cleaned-pages/appointment_list.html:708` | S1 | Verified | Accessible button toggling `--ui-sidebar` drawer |

---

### 2.6 Category 6: Sidebars & Main Navigation Menu
Navigates across the 10 core application modules.

| Sidebar Item ID | Target Route / Module | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---|:---:|:---:|---|
| `#menuDashboard` | Clinic Dashboard (`/home/index`) | `cleaned-pages/appointment_list.html:718` | S1 | Verified | Tabler `#icon-dashboard` + `--ui-sidebar-link` |
| `#menuAppointmentList` | Appointment List (`/home/appointmentlist`) | `cleaned-pages/appointment_list.html:724` | S1 | Verified | Tabler `#icon-list-check` + `--ui-sidebar-link` (remove `display:none`) |
| `#menuSearch` | Global Search (`/home/search`) | `cleaned-pages/appointment_list.html:730` | S1 | Verified | Tabler `#icon-search` + `--ui-sidebar-link` (remove `display:none`) |
| `#menuCalendar` | Diary Calendar (`/calendar/index`) | `cleaned-pages/appointment_list.html:736` | S1 | Verified | Tabler `#icon-calendar-event` + `--ui-sidebar-link` |
| `#menuVideos` | Video Library (`/home/videos`) | `cleaned-pages/appointment_list.html:742` | S1 | Verified | Tabler `#icon-video` + `--ui-sidebar-link` |
| `#menuLab` | Laboratory (`/lab/laboratory`) | `cleaned-pages/appointment_list.html:748` | S1 | Verified | Tabler `#icon-flask` + `--ui-sidebar-link` |
| `#bulkMessage` | Patient Connect (`/patientconnect/index`) | `cleaned-pages/appointment_list.html:754` | S1 | Verified | Tabler `#icon-message-dots` + `--ui-sidebar-link` (remove `d-none`) |
| `#menuReports` | Reports Suite (`/report/reports`) | `cleaned-pages/appointment_list.html:760` | S1 | Verified | Tabler `#icon-chart-line` + `--ui-sidebar-link` |
| `#social` | Social Hub (`/social/index`) | `cleaned-pages/appointment_list.html:766` | S1 | Verified | Tabler `#icon-share` + `--ui-sidebar-link` |
| `#btnsetting` | Settings (`/home/settings`) | `cleaned-pages/appointment_list.html:772` | S1 | Verified | Tabler `#icon-settings` + `--ui-sidebar-link` |

---

### 2.7 Category 7: Badges, Labels, and Status Tags
Critical for clinical status distinction (Checked In, Completed, Cancelled).

| Component Variant | Selectors / Class Names | Instance Count | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---:|---|:---:|:---:|---|
| **Success Badge** | `.badge.badge-success`, `.label-success` | 14 | `cleaned-partials/lab_divlaborder.html:102` | S2 | Verified | `--ui-badge-success` (`background: var(--ui-color-success-50); color: var(--ui-color-success-700); border: 1px solid var(--ui-color-success-border);`) |
| **Warning Badge** | `.badge.badge-warning`, `.label-warning` | 8 | `cleaned-partials/lab_divlaborder.html:91` | S2 | Verified | `--ui-badge-warning` (`background: var(--ui-color-warning-50); color: var(--ui-color-warning-700); border: 1px solid var(--ui-color-warning-border);`) |
| **Info / Status Badge** | `.badge.badge-info`, `.label-info` | 12 | `cleaned-partials/lab_divlaborder.html:124` | S2 | Verified | `--ui-badge-info` (`background: var(--ui-color-info-50); color: var(--ui-color-info-700);`) |
| **Primary Badge** | `.badge.badge-primary` | 5 | `cleaned-partials/pd_divid.html:10` | S2 | Verified | `--ui-badge-primary` (`background: var(--ui-color-teal-50); color: var(--ui-color-teal-700);`) |
| **Static Form Label** | `.label-static`, `.label-floating` | 183 | `cleaned-pages/appointment_list.html:1007` | S3 | Verified | Clean CSS label positioning without Material script dependency |

---

### 2.8 Category 8: Alerts, Banners, and Toast Notifications
Communicates save confirmations, clinical alerts, and runtime errors.

| Component Element | Selectors / IDs | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---|:---:|:---:|---|
| **Live Appt Notification** | `#divalertApptNotification` | `cleaned-pages/home_index.html:1413`<br>`calendar.html:1748` | S1 | Verified | Accessible toast container with `role="status"` and `aria-live="polite"` |
| **Dismissible Alerts** | `.alert.alert-success`, `.alert-danger` | `cleaned-pages/patientconnect.html:3540`<br>`reports.html:1430` | S1 | Verified | `--ui-alert` with Tabler icon and dismiss button |
| **Inline Error Message** | `#errorreason`, `.text-danger` | `cleaned-pages/calendar.html:1748`<br>`account_login.html:565` | S1 | Verified | `--ui-form-error` (`color: var(--ui-color-error-600); font-size: var(--ui-font-size-xs);`) |

---

### 2.9 Category 9: Dropdowns & Action Menus

| Dropdown Variant | Selectors / Triggers | Instance Count | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---:|---|:---:|:---:|---|
| **User Profile Dropdown** | `#UserdropdownMenuButton` | 15 | `cleaned-pages/appointment_list.html:860` | S1 | Verified | `--ui-dropdown-menu` (`box-shadow: var(--ui-shadow-lg); border-radius: var(--ui-radius-lg);`) |
| **Alerts / Notifications** | `#alertsDropdown` | 15 | `cleaned-pages/appointment_list.html:830` | S1 | Verified | `--ui-dropdown-menu` (scrollable height max 360px) |
| **Table Action Menu** | `.btnAppointment`, `data-toggle="dropdown"` | 42 | `cleaned-pages/appointment_list.html:1270` | S1 | Verified | Compact row action dropdown with Tabler icons |
| **Filter Dropdown** | `.dropdown`, `.dropdown-toggle` | 368 | `cleaned-pages/reports.html:1410` | S2 | Verified | Modern select menu or popover filter |

---

### 2.10 Category 10: Tabs & Multi-Step Views

| Tab Set Name | Container ID & Trigger Selectors | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---|:---:|:---:|---|
| **Dental Consultation Tabs** | `#tabs`, `#tab1` to `#tab6`, `#section1` to `#section6` | `cleaned-pages/dental_consultation.html:1175-1390, 2411` | S0 | Verified | Accessible ARIA tablist (`role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-selected`) with `--ui-tab-nav` styling |
| **Home Schedule Tabs** | `#tabs a`, `#todayAppointment`, `#todayCheckin` | `cleaned-pages/home_index.html:1380, 1394` | S1 | Verified | Modern pill tabs with real-time patient count badges |
| **Patient Detail EHR Tabs** | `button#TabBtnConsultation`, `button#TabBtnBilling` | `cleaned-pages/patient_detail.html:1608-1640` | S1 | Verified | Segmented button group with active teal highlight |
| **Video Specialty Tabs** | `.nav-tabs a`, `a[data-toggle="tab"]` | `cleaned-pages/videos.html:1420` | S2 | Verified | Horizontally scrollable category pill bar |

---

### 2.11 Category 11: Accordions & Collapsible Sections

| Accordion Set Name | Container ID & Triggers | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---|:---:|:---:|---|
| **FAQ Knowledge Base** | `#accordion`, `a[data-toggle="collapse"]` | `cleaned-pages/faq.html:1240-1370` | S1 | Verified | Semantic `<details>` / `<summary>` or accessible `--ui-accordion` |
| **Patient EMR Accordions** | `#patientDetailsAccordions` | `cleaned-partials/pd_PatientDetailsAccordions.html:1-1453` | S1 | Verified | Smooth CSS height animation with Tabler chevron icon |
| **Appointment Row Drawer** | `.CollapseIcon[data-toggle="collapse"]` | `cleaned-pages/appointment_list.html:1289` | S1 | Verified | Accessible collapsible table row (`--ui-table-drawer`) |

---

### 2.12 Category 12: Tooltips & Popovers

| Variant | Trigger Selector / Attribute | Instance Count | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---:|---|:---:|:---:|---|
| **Bootstrap Tooltips** | `[data-toggle="tooltip"]`, `.tooltip()` | 16 | `cleaned-pages/appointment_list.html:1802` | S2 | Verified | CSS `:hover` / `:focus-visible` or modern CSS popover |
| **Custom Calendar Tooltips** | `.custom-tooltip` | 2 | `cleaned-pages/calendar.html:2741` | S2 | Verified | Native HTML `title` or `--ui-tooltip` |
| **Dashboard Slot Popover** | `.AppointmentTime`, `[data-toggle="popover"]` | 18 | `cleaned-pages/home_index.html:5186` | S1 | Verified | Modern CSS popover anchored via Popover API |

---

### 2.13 Category 13: Modals & Dialogs (The 35 Master Modals)

| # | Modal Identifier | Modal Title / Purpose | File Defined | Trigger Mechanism | Target Element & Behavior |
|---|---|---|---|---|---|
| 1 | `#dialogDoctor` | Select Doctor | 15 pages (`appointment_list.html:941`) | Header JS trigger | `<dialog class="ui-dialog-sm">` |
| 2 | `#dialogAppointmentLayout` | Book An Appointment | 15 pages (`appointment_list.html:961`) | Calendar / List trigger | `<dialog class="ui-dialog-lg">` |
| 3 | `#paymentFormLayout` | Payment Form Layout | 15 pages (`appointment_list.html:991`) | Post-consult trigger | `<dialog class="ui-dialog-md">` |
| 4 | `#dialogAppointmentLayout1` | Book An Appointment (Reschedule) | 15 pages (`appointment_list.html:1077`) | Edit trigger | `<dialog class="ui-dialog-lg">` |
| 5 | `.bs-example-modal-sm` | Cancellation Reasons | 5 files (`appointment_list.html:1417`) | Cancel button trigger | `<dialog class="ui-dialog-sm">` |
| 6 | `#dialogAppointment` | Quick Book Appointment | 4 files (`dental_consultation.html:2174`) | Consultation trigger | `<dialog class="ui-dialog-md">` |
| 7 | `#estimate` | Estimate Details | 1 file (`patient_detail.html:1988`) | EMR trigger | `<dialog class="ui-dialog-lg">` |
| 8 | `#popupsendmessage` | Send Message (SMS) | 2 files (`appointment_list.html:1403`) | SMS icon trigger | `<dialog class="ui-dialog-md">` |
| 9 | `#appointmentblock` | Block Doctor Time | 1 file (`calendar.html:3184`) | Calendar toolbar trigger | `<dialog class="ui-dialog-md">` |
| 10 | `#modalGotodate` | Jump to Date | 1 file (`calendar.html:3245`) | Calendar toolbar trigger | `<dialog class="ui-dialog-sm">` |
| 11 | `#popupEventForm` | Appointment Quick Card | 2 files (`calendar.html:2676`) | Event click trigger | `<dialog class="ui-dialog-md">` |
| 12 | `#addImage` / `#addPatientImage` | Camera / File Upload | 2 files (`patient_detail.html:2252`) | Avatar click trigger | `<dialog class="ui-dialog-md">` |
| 13 | `#consentModal` | Informed Consent Form | 4 partials (`pd_consent.html:11`) | Consent tab trigger | `<dialog class="ui-dialog-lg">` |
| 14 | `#paymentForm` | Checkout Payment | 2 files (`todaycheckins.html:212`) | Queue checkout trigger | `<dialog class="ui-dialog-md">` |
| 15 | `#myModal` | Terms of Use | 1 file (`account_login.html:621`) | Login link trigger | `<dialog class="ui-dialog-md">` |
| 16 | `#privacyModal` | Privacy Policy | 1 file (`account_login.html:643`) | Login link trigger | `<dialog class="ui-dialog-md">` |
| 17 | `#ViewEstimateDetail` | View Approved Estimate | 2 files (`dental_consultation.html:2199`) | Dynamic table trigger | `<dialog class="ui-dialog-lg">` |
| 18 | `#AddEstimateDetail` | Add Treatment Estimate | 2 files (`patient_detail.html:2077`) | EMR estimate trigger | `<dialog class="ui-dialog-lg">` |
| 19 | `#ViewEstimateDetail1` | Alternate Estimate View | 1 file (`patient_detail.html:2096`) | Table trigger | `<dialog class="ui-dialog-lg">` |
| 20 | `#popupSmsHistory` | SMS Broadcast Log | 1 file (`patientconnect.html:3762`) | Campaign trigger | `<dialog class="ui-dialog-lg">` |
| 21 | `#popupaddvitals` / `#dialogVitals` | Record Patient Vitals | 2 files (`dental_consultation.html:2118`) | Consultation trigger | `<dialog class="ui-dialog-md">` |
| 22 | `#PrescriptionUpdate1` | Edit Prescription | 1 file (`patient_detail.html:1953`) | Rx list trigger | `<dialog class="ui-dialog-md">` |
| 23 | `#BillUpdate` / `#BillUpdate1` | Update Invoice | 2 files (`patient_detail.html:2042`) | Billing list trigger | `<dialog class="ui-dialog-md">` |
| 24 | `#PatientNoteShow` | View Clinical Notes | 1 file (`reports.html:1464`) | Reports row trigger | `<dialog class="ui-dialog-md">` |
| 25 | `#popuplabedit` / `#popupedit` | Edit Lab Partner | 1 partial (`lab_divlab.html:262`) | Directory trigger | `<dialog class="ui-dialog-md">` |
| 26 | `#popuporderedit` | Edit Lab Work Order | 2 partials (`lab_divlaborder.html:136`) | Order table trigger | `<dialog class="ui-dialog-lg">` |
| 27 | `#FollowUpConfirm` | Follow-up Confirmation | 1 file (`patient_detail.html:3166`) | Appointment trigger | `<dialog class="ui-dialog-sm">` |
| 28 | `#estimate1` | Estimate Closure Hook | 1 file (`patient_detail.html:3528`) | Secondary hook | `<dialog class="ui-dialog-sm">` |
| 29 | `#CreditPopup` | SMS Balance Low Alert | 1 file (`patientconnect.html:3990`) | Broadcast trigger | `<dialog class="ui-dialog-sm">` |
| 30 | `#boardAppview` | Appointment Board Fragment | 1 file (`patient_detail.html:2503`) | Board view trigger | `<dialog class="ui-dialog-md">` |
| 31 | `#popupvideo` | Patient Video Player | 1 file (`videos.html:15042`) | Video thumb click | `<dialog class="ui-dialog-video">` |
| 32 | `#SMSModel` | SMS Video Dispatch | 1 file (`videos.html:15019`) | Share video trigger | `<dialog class="ui-dialog-sm">` |
| 33 | `#wbookAppointment` | Weekly Slot Booking | 1 partial (`appointment_timings.html:162`) | Slot click trigger | `<dialog class="ui-dialog-lg">` |
| 34 | `#viewteethfiledetail` | Odontogram Tooth Notes | 1 partial (`dc_section1.html:764`) | Tooth click trigger | `<dialog class="ui-dialog-md">` |
| 35 | `.followupModal` | Check-in Follow-up | 1 partial (`todaycheckins.html:147`) | Queue trigger | `<dialog class="ui-dialog-sm">` |

---

### 2.14 Category 14: Specialized Clinical Dental Components

| Clinical Component Name | Selectors / Elements | Sample Citation (File & Line) | Severity | Certainty | Replacement Modern Design Token / Target |
|---|---|---|:---:|:---:|---|
| **Odontogram Tooth Graphic** | `<span id="18" class="tooth">`, `<img src="...18.svg">` | `cleaned-partials/dc_section1.html:96-160` | S0 | Verified | Semantic `<button type="button" class="ui-tooth" aria-label="Tooth 18 - Upper Right Third Molar">` with SVG child |
| **FDI Tooth Numbering Label** | `<span class="tooth-fdi">18</span>` | `cleaned-partials/dc_section1.html:100` | S1 | Verified | Monospaced tabular numeral label (`font-variant-numeric: tabular-nums;`) |
| **Clinical Condition Buttons** | `.btn-select-circle`, `#caries`, `#rct` | `cleaned-partials/dc_section1.html:4-28` | S0 | Verified | Segmented condition selector with tactile color indicator and text |
| **Prescription Dosage Selector** | `#frequency`, `select` (1-0-1, 1-1-1) | `cleaned-partials/dc_section6.html:42` | S1 | Verified | Accessible timing grid (Morning, Afternoon, Night) with Tamil translation |
| **VITA Tooth Shade Guide** | `#shadeSelect` (A1, A2, A3, B1, etc.) | `cleaned-partials/lab_divlaborder.html:85` | S1 | Verified | Visual dental shade chip selector with color swatches |
| **Clinical Alert Warning Flag** | `.medical-alert`, `#alertIcon` | `cleaned-partials/pd_MedicalCondition.html:4` | S0 | Verified | High-contrast crimson alert badge with SVG warning icon |
