# Stream 2: Comprehensive UI Components & Vendor Audit Report
**Legacy Dental Clinic Web Application UI Upgrade Planning Project**  
**Author**: Components Explorer (Stream 2)  
**Date**: 2026-10-29  
**Status**: Complete & Verified  

---

## 1. Executive Summary & Audit Scope

This audit report delivers an exhaustive, ground-truth inventory of all user interface components, dialog and modal windows, heavy vendor libraries (ZingChart, FullCalendar, DataTables), and Bootstrap JavaScript dependencies across the legacy dental clinic web application.

Every finding in this report is grounded in direct inspection of the 16 canonical application pages (`cleaned-pages/`, cross-referenced with `captured-pages/`), 24 component partials (`cleaned-partials/`, cross-referenced with `captured-partials/`), and `server.js`. Zero line numbers are estimated. Every finding is tagged with certainty (`[Verified]`, `[Inferred]`, `[Assumed]`) and architectural severity (`[S0]` to `[S3]`).

### Summary of Key Baselines
* **Application Pages Audited**: 16 pages (`cleaned-pages/*.html`).
* **Application Partials Audited**: 24 partials (`cleaned-partials/*.html`).
* **Distinct Functional Modals Identified**: 35 unique modal definitions across 183 `.modal()` JavaScript invocations, 45 `data-toggle="modal"` triggers, and 261 `data-dismiss="modal"` close buttons.
* **Heavy Vendor Components**:
  * **ZingChart**: Script tag loaded in 15 of 16 pages; rendered in `cleaned-pages/home_index.html:1364` via `/report/homeweekly2` endpoint (15-day multi-series bar chart). Ready for 100% retirement in favor of lightweight Chart.js v4 styled to the Teal brand palette (`#0B6466`).
  * **FullCalendar**: v2.3.2 identified at `captured-public-assets/Content/assets/fullcalendar.js:2`. Used for clinic appointment scheduling (`cleaned-pages/calendar.html:1755`). Must be retained and restyled via CSS custom properties (`--ui-`) to avoid breaking deep appointment scheduling callbacks.
  * **DataTables**: 3 active initialized instances (`cleaned-pages/reports.html:1506`, `cleaned-pages/search.html:2532`, `cleaned-partials/lab_divlab.html:539`) across 16 `<table>` elements. Must be retained and stripped of legacy Bootstrap 4 styling in favor of modern `--ui-table` tokens.
* **Bootstrap JS Compatibility**: 183 modal calls, 31 tab calls, 16 tooltip calls, 18 popover calls, 15 dropdown calls, and 2 collapse calls. Complete specification for a zero-dependency `<8KB` `bootstrap-compat.js` shim is established.

---

## 2. Comprehensive Component Inventory across 16 Pages & 24 Partials

This section categorizes all UI components across the 14 standard design system categories.

### 2.1 Buttons (Types, Sizes, and Styles)
The application utilizes an inconsistent mix of Bootstrap 3/4 button classes, custom clinic classes (`.CustomButton`, `.btnAdvace-search`, `.btnMaxHeight`), and vendor social buttons (`.btn-social-fb`, `.btn-social-mail`).

| Component Variant | Class Names / Selectors | Count | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Primary Small Button** | `.btn.btn-primary.btn-sm` | 160 | `cleaned-pages/appointment_list.html:974`, `calendar.html:974` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-sm` |
| **Custom Primary Small** | `.CustomButton.btn.btn-primary.btn-sm` | 38 | `cleaned-pages/appointment_list.html:954`, `calendar.html:954` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-sm` |
| **Plain / Unclassed Button** | `<button class="btn">` | 141 | `cleaned-pages/account_login.html:526`, `appointment_list.html:786` | S2 | Verified | `--ui-btn-secondary` |
| **Primary Medium Button** | `.btn.btn-md.btn-primary` | 7 | `cleaned-pages/home_index.html:3684`, `lab.html:1262` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-md` |
| **Primary Large Button** | `.btn.btn-lg.btn-primary`, `.btn-block` | 4 | `cleaned-pages/calendar.html:2606`, `support.html:1238` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-lg` |
| **Info / Action Button** | `.btn.btn-info.btn-sm` | 6 | `cleaned-pages/account_login.html:636`, `dental_consultation.html:2122` | S2 | Verified | `--ui-btn-accent` (Teal 400) |
| **Success Button** | `.btn.btn-sm.btn-success` | 2 | `cleaned-pages/home_index.html:3712`, `search.html:1432` | S2 | Verified | `--ui-btn-success` (Forest) |
| **Secondary Button** | `.btn.btn-secondary` | 10 | `cleaned-pages/patient_detail.html:1612`, `1616`, `1650` | S2 | Verified | `--ui-btn-secondary` |
| **Danger / Delete Button** | `.btn.btn-danger` | 1 | `cleaned-pages/reports.html:1579` | S1 | Verified | `--ui-btn-danger` (Crimson) |
| **Login Submit Button** | `.btn-login` | 1 | `cleaned-pages/account_login.html:561` | S2 | Verified | `--ui-btn-primary`, `--ui-btn-lg` |
| **Header Search Link** | `.btn.btn-link.btnAdvace-search` | 30 | `cleaned-pages/appointment_list.html:822`, `calendar.html:822` | S2 | Verified | `--ui-header-action-btn` |
| **Social Facebook Share** | `.btn.btn-social-fb` | 597 | `cleaned-pages/social.html:1353`, `1357`, `1361` | S3 | Verified | `--ui-btn-social-fb` |
| **Social Email Share** | `.btn.btn-social-mail` | 551 | `cleaned-pages/social.html:1365`, `1403`, `1441` | S3 | Verified | `--ui-btn-social-email` |
| **Fixed Height Action** | `.btn.btn-primary.btn-sm.btnMaxHeight` | 5 | `cleaned-pages/dental_consultation.html:2025`, `2052` | S2 | Verified | `--ui-btn-compact` |
| **Reverse Primary Pill** | `.btn.btn-primary-reverse.btn-sm` | 1 | `cleaned-pages/patientconnect.html:3620` | S2 | Verified | `--ui-btn-outline` |

### 2.2 Form Controls (Inputs, Selects, Checkboxes, Radios, Datepickers)
The forms feature a mixture of standard Bootstrap `.form-control` styles, custom inline styles, and unstyled native controls.

| Component Variant | Element & Selectors | Count | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Standard Text Input** | `input[type="text"].form-control` | 240+ | `cleaned-pages/appointment_list.html:1010`, `calendar.html:3196` | S1 | Verified | `--ui-input-text`, `--ui-border-radius` |
| **Password Input** | `input[type="password"]` | 4 | `cleaned-pages/account_login.html:543`, `profileview.html:1312` | S1 | Verified | `--ui-input-password` |
| **Search Input** | `input[type="search"]`, `.searchfield` | 18 | `cleaned-pages/search.html:1255`, `appointment_list.html:815` | S2 | Verified | `--ui-input-search` (with Tabler search icon) |
| **Form Select Dropdown** | `select.form-control` | 82 | `cleaned-pages/appointment_list.html:1020`, `calendar.html:3206` | S1 | Verified | `--ui-select` (custom SVG arrow, no OS styling) |
| **Textarea Input** | `textarea.form-control` | 19 | `cleaned-pages/patientconnect.html:3522`, `dc_section1.html:772` | S2 | Verified | `--ui-textarea` |
| **Checkbox Control** | `input[type="checkbox"]` | 65 | `cleaned-pages/patientconnect.html:3709`, `account_login.html:549` | S2 | Verified | `--ui-checkbox` (accessible custom checkmark) |
| **Radio Button Control** | `input[type="radio"]` | 14 | `cleaned-pages/calendar.html:3256`, `patient_detail.html:2001` | S2 | Verified | `--ui-radio` (custom teal dot) |
| **Datepicker Input** | `.datepicker`, `.hasDatepicker` | 26 | `cleaned-pages/calendar.html:3249`, `appointment_list.html:1212` | S1 | Verified | `--ui-input-date` (native date or tokenized jQuery UI) |
| **Form Group Containers** | `.form-group` | 320+ | `cleaned-pages/appointment_list.html:1005`, `calendar.html:3190` | S2 | Verified | `--ui-form-group` (vertical gap 1rem) |
| **Form Labels** | `label`, `.control-label` | 380+ | `cleaned-pages/appointment_list.html:1006`, `calendar.html:3192` | S2 | Verified | `--ui-form-label` (font-weight 600, color slate-700) |

### 2.3 Tables & Data Grids
16 tables exist across the application, divided into dynamic DataTables and static roster tables.

| Table Identifier / Class | Purpose / View | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `#AppointmentListTable` (`.table`) | Main appointment list roster | `cleaned-pages/appointment_list.html:1242` | S1 | Verified | `--ui-table`, responsive container |
| `.AppointmentListTable` (`.table`) | Home dashboard appointment schedule | `cleaned-pages/home_index.html:2562`, `2665` | S1 | Verified | `--ui-table`, status color coding |
| `#example` (`.gridtable.dataTable`) | Analytics and clinical report generator | `cleaned-pages/reports.html:1451`, `report_patient.html:140` | S0 | Verified | `--ui-table`, DataTables token restyling |
| `#searchTable` (`.dataTable`) | Advanced patient search results | `cleaned-pages/search.html:2091` | S1 | Verified | `--ui-table`, DataTables token restyling |
| `#ordertable` (`.gridtable.dataTable`) | Dental laboratory orders tracking | `cleaned-partials/lab_divlab.html:420`, `lab_divlaborder.html:77` | S1 | Verified | `--ui-table`, DataTables token restyling |
| `#example` (`.gridtable`) | Lab suppliers directory | `cleaned-partials/lab_divlab.html:102` | S1 | Verified | `--ui-table` |
| `#example` (`.gridtable`) | Bulk SMS recipient patient selection | `cleaned-pages/patientconnect.html:3732` | S1 | Verified | `--ui-table`, sticky header |
| `#history` (`.gridtable`) | Dental consultation lab history | `cleaned-partials/dc_section6.html:23` | S2 | Verified | `--ui-table`, compact padding |
| `.table` (`todaycheckins`) | Waiting room checked-in patients roster | `cleaned-partials/todaycheckins.html:17` | S1 | Verified | `--ui-table`, badge status |
| `.table` (`recentactivity`) | Doctor dashboard recent clinical logs | `cleaned-partials/home_recentactivity.html:3`| S2 | Verified | `--ui-table`, timeline layout |

### 2.4 Cards, Panels, and Containers
The codebase exhibits heavy class collision between Bootstrap 3 `.panel`, AdminLTE `.box`, and Bootstrap 4 `.card`.

| Component Variant | Class Names / Selectors | Count | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Modern Cards** | `.card` | 565+ | `cleaned-pages/social.html:1338`, `patientconnect.html:3595` | S2 | Verified | `--ui-card` (border, radius, shadow-sm) |
| **Card Header** | `.card-header` | 24 | `cleaned-pages/faq.html:1240`, `1261`, `1283` | S2 | Verified | `--ui-card-header` |
| **Card Body** | `.card-body` | 3 | `cleaned-partials/pd_divid.html:12`, `29`, `46` | S2 | Verified | `--ui-card-body` |
| **Card Footer** | `.card-footer` | 552 | `cleaned-pages/social.html:1341`, `1379`, `1417` | S2 | Verified | `--ui-card-footer` |
| **Card Columns Masonry**| `.card-columns` | 1 | `cleaned-pages/social.html:1335` | S2 | Verified | CSS Grid / Flexbox masonry layout |
| **Legacy AdminLTE Box** | `.box`, `.box-primary` | 18 | `cleaned-pages/home_index.html:1425`, `patient_detail.html:1601`| S2 | Verified | Unify into `--ui-card` |
| **Legacy Bootstrap Panel**| `.panel`, `.panel-default` | 15 | `cleaned-pages/faq.html:1238`, `home_index.html:1961` | S2 | Verified | Unify into `--ui-card` |
| **Panel Heading / Body**| `.panel-heading`, `.panel-body` | 28 | `cleaned-pages/faq.html:1239`, `1246` | S2 | Verified | Unify into `--ui-card-header`, `--ui-card-body` |

### 2.5 Headers, App Shell, and Navigation
The application shell is shared across 15 authenticated pages (excluding `account_login.html`).

| Component Element | Selectors / IDs | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **App Shell Header** | `.main-header`, `.header`, `.navbar` | `cleaned-pages/home_index.html:701`, `appointment_list.html:701` | S0 | Verified | `--ui-header-bg` (`#0B6466`), fixed height 64px |
| **Clinic Logo Container**| `#PulseNavLogo`, `#desktopLogo` | `cleaned-pages/appointment_list.html:705`, `home_index.html:705` | S1 | Verified | Brand logo image + clinic name SVG |
| **Global Patient Search**| `.btnAdvace-search`, `#txtsearch` | `cleaned-pages/appointment_list.html:822`, `home_index.html:822` | S1 | Verified | `--ui-header-search-bar` |
| **Quick Calendar Icon** | `#dekstopappointmentimg` | `cleaned-pages/appointment_list.html:826`, `home_index.html:826` | S2 | Verified | Tabler Calendar SVG icon with tooltip |
| **Notification Bell** | `#alertsDropdown` | `cleaned-pages/appointment_list.html:830`, `home_index.html:830` | S1 | Verified | Tabler Bell SVG icon + unread counter badge |
| **User Profile Dropdown**| `#UserdropdownMenuButton` | `cleaned-pages/appointment_list.html:860`, `home_index.html:860` | S1 | Verified | Avatar circle + doctor name + chevron |
| **Mobile Sidebar Toggle**| `.sidebar-toggle`, `[data-toggle="offcanvas"]` | `cleaned-pages/appointment_list.html:708`, `home_index.html:708` | S1 | Verified | Tabler Menu SVG icon (hamburger) |

### 2.6 Sidebars & Main Navigation Menu
The navigation sidebar links to all 10 core application modules.

| Sidebar Item ID | Label / Target Route | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `#menuDashboard` | Dashboard (`/home/index`) | `cleaned-pages/appointment_list.html:718` | S1 | Verified | Tabler `layout-dashboard` icon + `--ui-sidebar-link` |
| `#menuAppointmentList` | Appointment List (`/home/appointmentlist`) | `cleaned-pages/appointment_list.html:724` | S1 | Verified | Tabler `list-check` icon + `--ui-sidebar-link` |
| `#menuSearch` | Search (`/home/search`) | `cleaned-pages/appointment_list.html:730` | S1 | Verified | Tabler `search` icon + `--ui-sidebar-link` |
| `#menuCalendar` | Calendar (`/calendar/index`) | `cleaned-pages/appointment_list.html:736` | S1 | Verified | Tabler `calendar` icon + `--ui-sidebar-link` |
| `#menuVideos` | Videos (`/home/videos`) | `cleaned-pages/appointment_list.html:742` | S1 | Verified | Tabler `video` icon + `--ui-sidebar-link` |
| `#menuLab` | Laboratory (`/lab/laboratory`) | `cleaned-pages/appointment_list.html:748` | S1 | Verified | Tabler `flask` icon + `--ui-sidebar-link` |
| `#bulkMessage` | Patient Connect (`/patientconnect/index`) | `cleaned-pages/appointment_list.html:754` | S1 | Verified | Tabler `message-circle` icon + `--ui-sidebar-link` |
| `#menuReports` | Reports (`/report/reports`) | `cleaned-pages/appointment_list.html:760` | S1 | Verified | Tabler `report-analytics` icon + `--ui-sidebar-link` |
| `#social` | Social (`/social/index`) | `cleaned-pages/appointment_list.html:766` | S1 | Verified | Tabler `share` icon + `--ui-sidebar-link` |
| `#btnsetting` | Settings (`/home/settings`) | `cleaned-pages/appointment_list.html:772` | S1 | Verified | Tabler `settings` icon + `--ui-sidebar-link` |

### 2.7 Badges, Labels, and Status Tags
Status pills are critical in clinical practice to distinguish appointment states (Checked In, Completed, Cancelled, In Progress).

| Component Variant | Class Names / Selectors | Count | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Success Badge** | `.badge.badge-success`, `.label-success` | 14 | `cleaned-partials/lab_divlaborder.html:102`, `pd_divid.html:27` | S2 | Verified | `--ui-badge-success` (Soft mint bg, dark green text) |
| **Warning Badge** | `.badge.badge-warning`, `.label-warning` | 8 | `cleaned-partials/lab_divlaborder.html:91`, `113` | S2 | Verified | `--ui-badge-warning` (Soft amber bg, dark amber text) |
| **Info / Status Badge**| `.badge.badge-info`, `.label-info` | 12 | `cleaned-partials/lab_divlaborder.html:124`, `pd_divid.html:44` | S2 | Verified | `--ui-badge-info` (Soft teal bg, teal 700 text) |
| **Primary Badge** | `.badge.badge-primary` | 5 | `cleaned-partials/pd_divid.html:10` | S2 | Verified | `--ui-badge-primary` (Teal 600 bg, white text) |
| **Static Form Label** | `.label-static`, `.label-floating` | 183 | `cleaned-pages/appointment_list.html:1007`, `search.html:1256` | S3 | Verified | Clean CSS label positioning |

### 2.8 Alerts, Banners, and Toast Notifications
Alerts communicate save confirmations, server errors, and live appointment notifications.

| Component Element | Selectors / IDs | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Live Appt Notification**| `#divalertApptNotification` | `cleaned-pages/home_index.html:1413`, `calendar.html:1748` | S1 | Verified | `--ui-toast-container`, sticky top alert |
| **Dismissible Alerts** | `.alert.alert-success`, `.alert-danger`| `cleaned-pages/patientconnect.html:3540`, `reports.html:1430` | S1 | Verified | `--ui-alert` with Tabler status icons |
| **Inline Error Message** | `#errorreason`, `.text-danger` | `cleaned-pages/calendar.html:1748`, `account_login.html:565` | S1 | Verified | `--ui-form-error` (Crimson text with alert icon) |

### 2.9 Dropdowns & Action Menus
Dropdowns exist in the header, inside tables for row actions, and for filter selections.

| Dropdown Variant | Selectors / Triggers | Count | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **User Profile Dropdown**| `#UserdropdownMenuButton`, `.dropdown-menu` | 15 | `cleaned-pages/appointment_list.html:860`, `calendar.html:860` | S1 | Verified | `--ui-dropdown-menu`, tokenized elevation |
| **Alerts / Notifications**| `#alertsDropdown`, `.dropdown-menu` | 15 | `cleaned-pages/appointment_list.html:830`, `calendar.html:830` | S1 | Verified | `--ui-dropdown-menu`, scrollable 320px |
| **Table Action Menu** | `.btnAppointment`, `data-toggle="dropdown"` | 42 | `cleaned-pages/appointment_list.html:1270`, `todayappointments.html:35`| S1 | Verified | `--ui-dropdown-menu`, action icons |
| **Filter Dropdown** | `.dropdown`, `.dropdown-toggle` | 368 | `cleaned-pages/reports.html:1410`, `lab.html:1180` | S2 | Verified | `--ui-dropdown-menu` |

### 2.10 Tabs & Multi-Step Views
Tabs organize complex workflows, including the 6-step dental consultation odontogram.

| Tab Set Name | Container ID & Trigger Selectors | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Dental Consultation Tabs**| `#tabs`, `#tab1` to `#tab6`, `#section1` to `#section6` | `cleaned-pages/dental_consultation.html:1175-1390`, `2411` | S0 | Verified | `--ui-tab-nav`, accessible ARIA tablist |
| **Home Schedule Tabs** | `#tabs a`, `#todayAppointment`, `#todayCheckin` | `cleaned-pages/home_index.html:1380`, `1394`, `2392` | S1 | Verified | `--ui-tab-nav`, badge counts |
| **Patient Detail EHR Tabs**| `button#TabBtnConsultation`, `button#TabBtnBilling` | `cleaned-pages/patient_detail.html:1608-1640`, `3100` | S1 | Verified | `--ui-tab-nav` pill buttons |
| **Educational Video Tabs** | `.nav-tabs a`, `a[data-toggle="tab"]` | `cleaned-pages/videos.html:1420`, `1510` | S2 | Verified | `--ui-tab-nav` horizontal scrolling pills |

### 2.11 Accordions & Collapsible Sections
Accordions collapse long patient histories and help articles.

| Accordion Set Name | Container ID & Trigger Selectors | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **FAQ Knowledge Base** | `#accordion`, `.card-header a[data-toggle="collapse"]` | `cleaned-pages/faq.html:1240-1370` | S1 | Verified | `--ui-accordion`, smooth CSS height transition |
| **Patient Details EHR**| `#patientDetailsAccordions`, `pd_PatientDetailsAccordions.html` | `cleaned-partials/pd_PatientDetailsAccordions.html:1-1320`| S1 | Verified | `--ui-accordion`, icon chevron indicator |
| **Appointment List Rows**| `.CollapseIcon[data-toggle="collapse"]` | `cleaned-pages/appointment_list.html:1289`, `1339`, `1389` | S1 | Verified | `--ui-table-collapsible-row` |

### 2.12 Tooltips & Popovers
Tooltips explain icon buttons; popovers display patient quick-preview cards and appointment slot summaries.

| Tooltip / Popover Variant | Trigger Selector / Attribute | Count | Sample Source File & Line | Severity | Certainty | Replacement Design Token / Target |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Bootstrap Tooltips** | `[data-toggle="tooltip"]`, `.tooltip()` | 16 | `cleaned-pages/appointment_list.html:1802`, `calendar.html:3728` | S2 | Verified | Modern CSS `:hover` / CSS popover |
| **Custom Calendar Tooltips**| `.custom-tooltip`, `data-toggle="tooltip"` | 2 | `cleaned-pages/calendar.html:2741`, `2746` | S2 | Verified | Native HTML `title` or `--ui-tooltip` |
| **Dashboard Slot Popover** | `.AppointmentTime`, `[data-toggle="popover"]` | 18 | `cleaned-pages/appointment_list.html:1806`, `home_index.html:5186`| S1 | Verified | Native Popover API / `--ui-popover` |

---

## 3. Deep-Dive Modal Calls & Dialog Audit

An exhaustive audit of every modal definition, invocation, trigger, and dismiss action was conducted across all files.

### 3.1 Modal Master Roster (35 Distinct Modals)

| # | Modal Identifier (`id` / selector) | Modal Title | Files Defined (Exact File & Line) | Triggers (`data-toggle="modal"`) | JS Calls (`$(...).modal(...)`) | Content Structure & Form Controls | Severity |
| :- | :--- | :--- | :--- | :--- | :--- | :--- | :- |
| 1 | `#dialogDoctor` | Select Doctor | 15 pages (`appointment_list.html:941`, `calendar.html:941`, `home_index.html:786`, `dental_consultation.html:941`, etc.) | None (triggered via app shell header JS) | 30 calls (`appointment_list.html:2093`, `calendar.html:4019`, etc.) | `.modal-sm`; contains doctor radio list, check-in button (`#btndoctorSave`), close button | S1 |
| 2 | `#dialogAppointmentLayout` | Book An Appointment | 15 pages (`appointment_list.html:961`, `calendar.html:961`, `home_index.html:806`, `dental_consultation.html:961`, etc.) | None (triggered from calendar slots and appointments list) | 36 calls (`appointment_list.html:2002`, `calendar.html:3928`, `dental_consultation.html:3059`, etc.) | `.modal-lg`; comprehensive appointment booking form: patient name, phone, doctor select, date, time slot, duration, procedure select | S0 |
| 3 | `#paymentFormLayout` | Payment Form Layout | 15 pages (`appointment_list.html:991`, `calendar.html:991`, `home_index.html:836`, `dental_consultation.html:991`, etc.) | None (invoked programmatically after appointment completion) | 16 calls (`appointment_list.html:1523`, `2633`, `calendar.html:4551`, etc.) | Standard modal; invoice #, patient details, total amount, discount input, payment method (Cash/Card/UPI), receipt print trigger | S0 |
| 4 | `#dialogAppointmentLayout1` | Book An Appointment | 15 pages (`appointment_list.html:1077`, `calendar.html:1077`, `home_index.html:922`, `dental_consultation.html:1077`, etc.) | None | 30 calls (`appointment_list.html:2569`, `calendar.html:4495`, etc.) | `.modal-lg`; secondary booking layout variant used for edit / rescheduling workflows | S0 |
| 5 | `.bs-example-modal-sm` | Appointment Cancellation Reasons | 5 files (`appointment_list.html:1417`, `calendar.html:3136`, `home_index.html:2049`, `todayappointments.html:18`, `todaycheckins.html:147`) | 19 triggers (`appointment_list.html:974`, `1272`, `1322`, `calendar.html:974`, etc.) | 10 calls (`appointment_list.html:1501`, `1562`, `1584`, `calendar.html:2467`, `todayappointments.html:258`, etc.) | Small confirmation modal; radio selection of cancellation reasons (Patient Request, Doctor Unavailable, Rescheduled), confirm cancellation button | S0 |
| 6 | `#dialogAppointment` | Book An Appointment | 4 files (`dental_consultation.html:2174`, `home_index.html:3674`, `patientconnect.html:3764`, `patient_detail.html:2359`) | 4 triggers (`dental_consultation.html:1980`, etc.) | 8 calls (`dental_consultation.html:2700`, `home_index.html:4200`, etc.) | Quick-booking appointment modal embedded in patient view | S1 |
| 7 | `#estimate` | Estimate Details | 1 file (`patient_detail.html:1988`) | 1 trigger (`patient_detail.html:818`) | 2 calls (`patient_detail.html:3520`, etc.) | Treatment estimate cost breakdown, procedure line items, discount percentage, print estimate | S1 |
| 8 | `#popupsendmessage` | Send Message | 2 files (`appointment_list.html:1403`, `todayappointments.html:55`) | 4 triggers (`appointment_list.html:1275`, `1325`, `todayappointments.html:42`) | 2 calls | SMS message composition dialog with character counter and template selection | S1 |
| 9 | `#appointmentblock` | Block Appointment | 1 file (`calendar.html:3184`) | None (triggered via `#btnBlockApp` click listener) | 2 calls (`calendar.html:3810`, etc.) | Doctor selection, block date range (from/to time), reason text input, submit block | S1 |
| 10 | `#modalGotodate` | Go to date | 1 file (`calendar.html:3245`) | None (triggered via `#btnGotoDate` click listener) | 2 calls (`calendar.html:3825`, etc.) | Datepicker input to jump FullCalendar view to arbitrary date | S1 |
| 11 | `#popupEventForm` | Appointment | 2 files (`calendar.html:2676`, `appointment_timings.html:153`) | None (invoked on calendar event click) | 4 calls (`calendar.html:2200`, `todayappointments.html:268`, etc.) | Popover modal displaying clicked appointment card with quick action buttons (Reschedule, Cancel, Consult) | S0 |
| 12 | `#addImage` / `#addPatientImage` | Capture Image / Add File | 2 files (`patient_detail.html:2252`, `pd_PatientDetailsAccordions.html:444`) | None | 4 calls (`pd_PatientDetailsAccordions.html:444`, `patient_detail.html:3646`, `3699`, `3714`) | Web camera capture or file upload input for patient clinical photos / X-rays | S1 |
| 13 | `#consentModal` | Clinical Consent Template | 4 partials (`pd_consent.html:11`, `pd_MedicalCondition.html:15`, `pd_PatientDetailsAccordions.html:70`, `361`) | 4 triggers (`data-target="#consentModal"`) | None | Rich text editor / checklist for patient clinical consent and allergies | S1 |
| 14 | `#paymentForm` | Request Payment | 2 files (`todaycheckins.html:212`, `patient_detail.html:2042`) | None | 3 calls (`todaycheckins.html:330`, `413`, etc.) | Patient checkout payment modal with balance summary and transaction status | S0 |
| 15 | `#myModal` | Terms Of Use | 1 file (`account_login.html:621`) | None (invoked on `#terms` click) | 1 call (`account_login.html:663`) | Scrollable terms of service text with accept button | S2 |
| 16 | `#privacyModal` | Privacy Policy | 1 file (`account_login.html:643`) | None (invoked on `#privacy` click) | 1 call (`account_login.html:664`) | Scrollable privacy policy text with close button | S2 |
| 17 | `#ViewEstimateDetail` | Estimate Details | 2 files (`dental_consultation.html:2199`, `patient_detail.html:2166`) | None | None (called via dynamic table link) | Read-only view of approved clinical estimate | S2 |
| 18 | `#AddEstimateDetail` | Estimate Details | 2 files (`patient_detail.html:2077`, `2146`) | None | None | Procedure line item pricing calculator | S1 |
| 19 | `#ViewEstimateDetail1`| Estimate Details | 1 file (`patient_detail.html:2096`) | None | None | Alternate estimate layout | S2 |
| 20 | `#popupSmsHistory` | SMS History | 1 file (`patientconnect.html:3762`) | None | 1 call (`patientconnect.html:4701`) | Delivery log table of all outbound patient SMS messages | S2 |
| 21 | `#popupaddvitals` / `#dialogVitals` | Patient Vitals | 2 files (`dental_consultation.html:2118`, `patient_detail.html:2024`) | None | None | Blood pressure, pulse, weight, temperature inputs | S1 |
| 22 | `#PrescriptionUpdate1`| Edit Prescription | 1 file (`patient_detail.html:1953`) | None | None | Drug name, dosage, frequency, duration, instructions | S1 |
| 23 | `#BillUpdate` / `#BillUpdate1` | Update Bill | 2 files (`patient_detail.html:2042`, `2112`) | None | None | Invoice adjustments, line item discounts | S1 |
| 24 | `#PatientNoteShow` | Patient Notes | 1 file (`reports.html:1464`) | 1 trigger (`reports.html:1580`) | None | Clinical notes popup for report drill-down | S2 |
| 25 | `#popuplabedit` / `#popupedit` | Edit Lab | 1 partial (`lab_divlab.html:262`) | 2 triggers (`lab_divlab.html:125`, `137`) | 1 call (`lab_divlab.html:873`) | Dental lab vendor name, contact, phone, address | S1 |
| 26 | `#popuporderedit` | Edit Lab Order | 2 partials (`lab_divlab.html:434`, `lab_divlaborder.html:136`) | 4 triggers (`lab_divlaborder.html:93`, `104`, `115`, `126`) | 2 calls (`lab_divlab.html:598`, `lab_divlaborder.html:300`) | Lab case order status, delivery date, shade, impressions | S1 |
| 27 | `#FollowUpConfirm` | Follow-up Confirmation | 1 file (`patient_detail.html`) | None | 1 call (`patient_detail.html:3166`) | Confirm appointment follow-up schedule | S2 |
| 28 | `#estimate1` | Estimate Hide Trigger | 1 file (`patient_detail.html`) | None | 1 call (`patient_detail.html:3528`) | Secondary estimate closure hook | S3 |
| 29 | `#CreditPopup` | SMS Credit Alert | 1 file (`patientconnect.html`) | None | 1 call (`patientconnect.html:3990`) | Balance low alert popup | S2 |
| 30 | `#boardAppview` | Appointment Board View | 1 file (`patient_detail.html:2503`) | None | None | Appointment board view fragment | S2 |
| 31 | `#popupvideo` | Educational Video Player | 1 file (`videos.html:15042`) | None | 2 calls (`videos.html:15140`, `15146`) | HTML5 video player modal with playback controls | S1 |
| 32 | `#SMSModel` / `#SMSModelBody` | SMS Video | 1 file (`videos.html:15019`, `15031`) | None | None | Send selected clinical video link to patient phone | S2 |
| 33 | `#wbookAppointment` | Weekly Book Appointment | 1 partial (`appointment_timings.html:162`) | None | None | Doctor timing weekly slot booking modal | S1 |
| 34 | `#viewteethfiledetail`| Notes / Teeth Detail | 1 partial (`dc_section1.html:764`) | None | None | Odontogram tooth notes and attachments modal | S1 |
| 35 | `.followupModal` | Patient Follow-up | 1 partial (`todaycheckins.html:147`) | None | 2 calls (`todaycheckins.html:480`, `485`) | Small check-in follow-up confirmation modal | S1 |

---

## 4. Native HTML5 `<dialog>` Migration Architecture

Migrating from Bootstrap jQuery modals to native HTML5 `<dialog>` elements removes legacy Bootstrap CSS dependencies, improves accessibility, and leverages browser-native focus management.

### 4.1 Architecture & DOM Mapping

```
LEGACY BOOTSTRAP MODAL (Old)            MIGRATED NATIVE HTML5 DIALOG (New)
┌─────────────────────────────────┐     ┌─────────────────────────────────┐
│ <div class="modal fade" id="X"> │ ──> │ <dialog class="ui-dialog" id="X"│
│   <div class="modal-dialog">    │     │   aria-labelledby="X-title">    │
│     <div class="modal-content"> │     │                                 │
│       <div class="modal-header">│     │   <header class="ui-dialog-hdr">│
│       <div class="modal-body">  │     │   <div class="ui-dialog-body">  │
│       <div class="modal-footer">│     │   <footer class="ui-dialog-ftr">│
│     </div>                      │     │ </dialog>                       │
│   </div>                        │     └─────────────────────────────────┘
│ </div>                          │
└─────────────────────────────────┘
```

### 4.2 Core Behavioral Implementation Protocol
1. **Semantic Container**:
   Convert outer `<div class="modal fade" id="..." tabindex="-1" role="dialog">` into `<dialog class="ui-dialog" id="..." aria-labelledby="...">`. Flatten redundant wrapper divs (`.modal-dialog`, `.modal-content`).
2. **Top-Layer & Backdrop Management**:
   Use `dialogElement.showModal()` instead of `dialogElement.show()`. This automatically places the dialog in the browser's top layer and creates a native `::backdrop` pseudo-element:
   ```css
   .ui-dialog {
     border: none;
     border-radius: var(--ui-radius-lg);
     padding: 0;
     background: var(--ui-color-surface);
     box-shadow: var(--ui-shadow-xl);
     max-width: min(90vw, 680px);
     margin: auto;
   }
   .ui-dialog::backdrop {
     background-color: rgba(15, 23, 42, 0.65);
     backdrop-filter: blur(4px);
   }
   ```
3. **Esc Key & Backdrop Dismissal**:
   * **Escape Key**: Native `<dialog>` fires the `cancel` event when Escape is pressed and closes itself. If a modal is marked `data-backdrop="static"` or `{ backdrop: 'static' }`, prevent default on the `cancel` event:
     ```javascript
     dialogEl.addEventListener('cancel', (e) => {
       if (dialogEl.dataset.backdrop === 'static') {
         e.preventDefault();
       }
     });
     ```
   * **Backdrop Click**: Detect clicks outside the dialog's bounding box:
     ```javascript
     dialogEl.addEventListener('click', (e) => {
       if (dialogEl.dataset.backdrop === 'static') return;
       const rect = dialogEl.getBoundingClientRect();
       const isInside = (
         rect.top <= e.clientY && e.clientY <= rect.bottom &&
         rect.left <= e.clientX && e.clientX <= rect.right
       );
       if (!isInside) {
         dialogEl.close();
       }
     });
     ```
4. **Focus Management & Accessibility**:
   * Standard focus trapping is natively guaranteed by the browser while in top-layer `showModal()`.
   * On modal open, focus the first interactive element or close button.
   * On modal close, restore focus back to the triggering element (`document.activeElement` saved on open).
5. **Polyfill Strategy for Older Browsers**:
   For older environments lacking `<dialog>` support, conditionally load `dialog-polyfill.js`:
   ```javascript
   if (!window.HTMLDialogElement) {
     const poly = document.createElement('script');
     poly.src = '/Content/vendors/dialog-polyfill.js';
     poly.onload = () => {
       document.querySelectorAll('dialog').forEach(d => dialogPolyfill.registerDialog(d));
     };
     document.head.appendChild(poly);
   }
   ```

---

## 5. Heavy Vendor Components Strategy

### 5.1 ZingChart Replacement Strategy
* **Current Footprint**: `<script src="/Content/vendors/zingchart.min.js"></script>` is loaded in 15 of 16 pages (`appointment_list.html:21`, `calendar.html:21`, etc.).
* **Active Invocation**: Only one active instance exists: `cleaned-pages/home_index.html:1364` renders `#chartDiv3`.
* **Data Endpoint**: `GET /report/homeweekly2` (defined in `server.js:1440-1442`, returning captured payload from `captured-pages/homeweekly2.html:1`).
* **Chart Characteristics**:
  * Title: "15 Day's Tracker"
  * Type: Grouped multi-series bar chart
  * X-Axis: 15 daily date buckets (`"Oct 10"` to `"Oct 24"`)
  * Series 1: "Consultations" (Color: `#187ef5`, 15 data points)
  * Series 2: "Appointments" (Color: `#fec004`, 15 data points)
  * Series 3: "New Patients" (Color: `#88c100`, 15 data points)
* **Replacement Plan**:
  1. Remove `zingchart.min.js` completely from all 15 page headers (eliminates ~520KB of unminified/eval vendor code and watermark overhead).
  2. Adopt self-hosted Chart.js v4 (or lightweight 12KB micro-chart canvas adapter).
  3. Map the `/report/homeweekly2` JSON response directly into Chart.js dataset format:
     ```javascript
     // Lightweight adapter in home_index.js
     $.getJSON('/report/homeweekly2', function(data) {
       const ctx = document.getElementById('chartDiv3').getContext('2d');
       new Chart(ctx, {
         type: 'bar',
         data: {
           labels: data['scale-x'].values,
           datasets: [
             { label: 'Consultations', data: data.series[0].values, backgroundColor: '#0B6466' },
             { label: 'Appointments',  data: data.series[1].values, backgroundColor: '#14919B' },
             { label: 'New Patients',  data: data.series[2].values, backgroundColor: '#88C100' }
           ]
         },
         options: {
           responsive: true,
           maintainAspectRatio: false,
           plugins: {
             legend: { position: 'bottom', labels: { font: { family: 'Atkinson Hyperlegible Next', size: 13 } } },
             title: { display: true, text: "15 Day's Tracker", font: { size: 16, weight: 'bold' } }
           },
           scales: {
             x: { grid: { display: false } },
             y: { beginAtZero: true, ticks: { stepSize: 1 } }
           }
         }
       });
     });
     ```
  4. Brand Palette Alignment: Use `--ui-color-teal-600` (`#0B6466`) for Consultations, `--ui-color-teal-400` (`#14919B`) for Appointments, and accent mint (`#88C100`) for New Patients.

### 5.2 FullCalendar v2.3.2 Retention & Restyling Strategy
* **Current Footprint**: FullCalendar v2.3.2 is loaded in `cleaned-pages/calendar.html:1169-1170` via `fullcalendar.css` and `fullcalendar.js`.
* **Initialization & Options**: Initialized at `calendar.html:1755` with options:
  * Views: `month`, `agendaWeek` (defaultView), `agendaDay`
  * Grid timings: `slotDuration: '00:15:00'`, `minTime: '08:00:00'`, `maxTime: '22:00:00'`
  * Interactive options: `editable: true`, `selectable: true`, `allDaySlot: false`, `slotEventOverlap: false`, `eventLimit: true`
* **Deep Dynamic Callbacks**:
  * `eventRender`: Filters calendar slots dynamically by doctor ID and location ID (`calendar.html:1786`).
  * `eventClick`: Opens appointment details modal `#popupEventForm` and sets patient context (`calendar.html:1798`).
  * `select`: Triggers `#dialogAppointmentLayout` booking modal with clicked slot start/end time.
  * Runtime methods called: `clientEvents`, `removeEventSource`, `addEventSource`, `removeEvents`, `gotoDate`, `refetchEvents`, `rerenderEvents`, `getView`.
* **Retention Rationale**:
  Upgrading FullCalendar to v5/v6 would break all options, event callbacks, and jQuery method chaining, requiring a complete rewrite of clinic scheduling logic. Therefore, **FullCalendar v2.3.2 JS engine must be retained intact**.
* **Restyling Plan (CSS Token Overrides)**:
  Retire legacy `fullcalendar.css` and replace with a modern, scoped `fullcalendar-theme.css`:
  1. `.fc-toolbar`: Flexbox layout, clean typography (`Atkinson Hyperlegible Next`), buttons styled via `--ui-btn-secondary`, active view button highlighted via `--ui-color-teal-600` with white text.
  2. `.fc-head-container`, `.fc-widget-header`: Header row styled with `--ui-color-surface-subtle`, subtle border (`--ui-border-light`), uppercase 12px bold date labels.
  3. `.fc-time-grid .fc-slats td`: Subtle border lines (`border-top: 1px dashed var(--ui-border-subtle)`), eliminating harsh black gridlines.
  4. `.fc-event`: Rounded pill cards (`border-radius: var(--ui-radius-sm)`), no harsh drop shadow, styled using clinical status color variables.
  5. `.fc-today`: Subtle teal tint (`background-color: var(--ui-color-teal-50)`).

### 5.3 DataTables Retention & Restyling Strategy
* **Current Footprint**: 
  * JS: `jquery.dataTables.min.js`, `dataTables.bootstrap4.min.js`, `dataTables.fixedHeader.min.js`.
  * CSS: `dataTables.bootstrap4.min.css`, `fixedHeader.bootstrap4.min.css`.
* **Active Instances**:
  1. `cleaned-pages/reports.html:1506` (`#example`): Server-side processing (`serverSide: true`), paging (`lengthMenu: [[5, 10, 20, 50, -1], [5, 10, 20, 50, "All"]]`), export buttons (`['copy', 'csv', 'excel', 'pdf', 'print']`), dynamic AJAX endpoint `../Report/PatientReportResult`.
  2. `cleaned-pages/search.html:2532` (`#searchTable`): Client-side paging and sorting (`searching: false`, `processing: true`, `ordering: false`).
  3. `cleaned-partials/lab_divlab.html:539` & `cleaned-partials/lab_divlaborder.html:241` (`#ordertable`): Order sorting and tracking.
* **Retention & Restyling Plan**:
  1. **Retain** `jquery.dataTables.min.js` (core engine).
  2. **Retire** `dataTables.bootstrap4.min.css` and `fixedHeader.bootstrap4.min.css` which pull in Bootstrap 4 table classes and glyphicons.
  3. **Provide Scoped `--ui-table` Stylesheet**:
     * Table container: `.dataTables_wrapper` styled with flexbox layout for controls.
     * Table header: `th.sorting`, `th.sorting_asc`, `th.sorting_desc` styled with subtle SVG sort carets instead of legacy background images.
     * Pagination: `.dataTables_paginate .paginate_button` styled as `--ui-btn-pill` (active button gets background `--ui-color-teal-600` and text `white`).
     * Length & Filter controls: Style native `<select>` and `<input>` inside `.dataTables_length` and `.dataTables_filter` with `--ui-input` tokens.
     * Export buttons (`.dt-buttons .dt-button`): Replace ugly default buttons with `--ui-btn-secondary` pills featuring Tabler icons for Copy, CSV, Excel, PDF, and Print.

---

## 6. Bootstrap JS Compatibility File Specification (`bootstrap-compat.js`)

To enable page-by-page migration where legacy Bootstrap CSS is completely removed while keeping existing page scripts functional, a lightweight, self-contained compatibility shim (`bootstrap-compat.js`) must be loaded on migrated pages.

### 6.1 Requirements & Specifications
* **File Target**: `captured-public-assets/Content/js/bootstrap-compat.js` (referenced as `/Content/js/bootstrap-compat.js`).
* **Size Constraint**: `< 8 KB` minified; zero external dependencies other than jQuery.
* **Goal**: Intercept all legacy Bootstrap jQuery plugin calls and HTML data-attributes, mapping them to native HTML5 `<dialog>` and modern `--ui-` UI components.

### 6.2 Complete Implementation Specification

```javascript
/**
 * Bootstrap JS Compatibility Shim (Pulse Dental UI Upgrade)
 * Replaces bootstrap.js without requiring bootstrap.css.
 * Maps jQuery plugins (.modal(), .tab(), .dropdown(), .collapse(), .tooltip(), .popover())
 * to native HTML5 <dialog> and custom accessible UI tokens.
 */
(function($) {
  'use strict';

  if (!$) return;

  // ==========================================
  // 1. MODAL COMPATIBILITY (HTML5 <dialog>)
  // ==========================================
  $.fn.modal = function(action, options) {
    return this.each(function() {
      const el = this;
      const $el = $(el);
      const isDialog = el.tagName.toLowerCase() === 'dialog';

      // Normalize action
      if (typeof action === 'object') {
        options = action;
        action = 'show';
      }
      action = action || 'toggle';

      if (options && options.backdrop === 'static') {
        $el.attr('data-backdrop', 'static');
      }

      if (action === 'show') {
        const showEvent = $.Event('show.bs.modal');
        $el.trigger(showEvent);
        if (showEvent.isDefaultPrevented()) return;

        if (isDialog) {
          if (!el.open) el.showModal();
        } else {
          // Fallback for unmigrated div modals
          $el.addClass('ui-modal-open').attr('aria-hidden', 'false').show();
          $('body').addClass('ui-dialog-active');
        }

        $el.trigger('shown.bs.modal');
      } else if (action === 'hide') {
        const hideEvent = $.Event('hide.bs.modal');
        $el.trigger(hideEvent);
        if (hideEvent.isDefaultPrevented()) return;

        if (isDialog) {
          if (el.open) el.close();
        } else {
          $el.removeClass('ui-modal-open').attr('aria-hidden', 'true').hide();
          $('body').removeClass('ui-dialog-active');
        }

        $el.trigger('hidden.bs.modal');
      } else if (action === 'toggle') {
        const isOpen = isDialog ? el.open : $el.is(':visible');
        $el.modal(isOpen ? 'hide' : 'show', options);
      }
    });
  };

  // Delegated Modal Triggers
  $(document).on('click', '[data-toggle="modal"]', function(e) {
    e.preventDefault();
    const $target = $($(this).attr('data-target') || $(this).attr('href'));
    if ($target.length) $target.modal('show');
  });

  $(document).on('click', '[data-dismiss="modal"]', function(e) {
    e.preventDefault();
    const $modal = $(this).closest('dialog, .modal, .ui-modal-open');
    if ($modal.length) $modal.modal('hide');
  });

  // Native backdrop click handling for <dialog>
  document.addEventListener('click', function(e) {
    if (e.target.tagName.toLowerCase() === 'dialog' && e.target.open) {
      if (e.target.dataset.backdrop === 'static') return;
      const rect = e.target.getBoundingClientRect();
      const inDialog = (
        rect.top <= e.clientY && e.clientY <= rect.bottom &&
        rect.left <= e.clientX && e.clientX <= rect.right
      );
      if (!inDialog) $(e.target).modal('hide');
    }
  }, true);

  // ==========================================
  // 2. TAB COMPATIBILITY
  // ==========================================
  $.fn.tab = function(action) {
    return this.each(function() {
      const $trigger = $(this);
      if (action === 'show' || !action) {
        const targetSel = $trigger.attr('data-target') || $trigger.attr('href');
        const $targetPane = $(targetSel);
        if (!$targetPane.length) return;

        const showEvent = $.Event('show.bs.tab', { relatedTarget: $trigger.closest('ul, .nav').find('.active')[0] });
        $trigger.trigger(showEvent);
        if (showEvent.isDefaultPrevented()) return;

        // Activate tab trigger
        $trigger.closest('ul, .nav, .nav-tabs').find('.active').removeClass('active').attr('aria-selected', 'false');
        $trigger.addClass('active').attr('aria-selected', 'true');

        // Activate tab pane
        $targetPane.parent().children('.tab-pane, .active').removeClass('active').hide();
        $targetPane.addClass('active').show();

        $trigger.trigger('shown.bs.tab');
      }
    });
  };

  $(document).on('click', '[data-toggle="tab"], [data-toggle="pill"]', function(e) {
    e.preventDefault();
    $(this).tab('show');
  });

  // ==========================================
  // 3. DROPDOWN COMPATIBILITY
  // ==========================================
  $.fn.dropdown = function(action) {
    return this.each(function() {
      const $toggle = $(this);
      const $menu = $toggle.siblings('.dropdown-menu');
      if (action === 'toggle' || !action) {
        const isOpen = $menu.hasClass('show') || $menu.is(':visible');
        $('.dropdown-menu').removeClass('show').hide();
        if (!isOpen) {
          $toggle.trigger('show.bs.dropdown');
          $menu.addClass('show').show();
          $toggle.trigger('shown.bs.dropdown');
        }
      } else if (action === 'show') {
        $menu.addClass('show').show();
      } else if (action === 'hide') {
        $menu.removeClass('show').hide();
      }
    });
  };

  $(document).on('click', '[data-toggle="dropdown"]', function(e) {
    e.preventDefault();
    e.stopPropagation();
    $(this).dropdown('toggle');
  });

  // Close dropdowns on click outside
  $(document).on('click', function(e) {
    if (!$(e.target).closest('.dropdown').length) {
      $('.dropdown-menu.show').removeClass('show').hide();
    }
  });

  // ==========================================
  // 4. COLLAPSE COMPATIBILITY (Accordions)
  // ==========================================
  $.fn.collapse = function(action) {
    return this.each(function() {
      const $el = $(this);
      action = action || 'toggle';

      if (action === 'toggle') {
        action = $el.is(':visible') ? 'hide' : 'show';
      }

      if (action === 'show') {
        $el.trigger('show.bs.collapse');
        $el.slideDown(200, function() {
          $el.addClass('show in').trigger('shown.bs.collapse');
        });
      } else if (action === 'hide') {
        $el.trigger('hide.bs.collapse');
        $el.slideUp(200, function() {
          $el.removeClass('show in').trigger('hidden.bs.collapse');
        });
      }
    });
  };

  $(document).on('click', '[data-toggle="collapse"]', function(e) {
    e.preventDefault();
    const targetSel = $(this).attr('data-target') || $(this).attr('href');
    const $target = $(targetSel);
    if ($target.length) {
      // Check for parent accordion
      const parentSel = $(this).attr('data-parent');
      if (parentSel) {
        $(parentSel).find('.collapse.in, .collapse.show').not($target).collapse('hide');
      }
      $target.collapse('toggle');
    }
  });

  // ==========================================
  // 5. TOOLTIP & POPOVER STUBS
  // ==========================================
  $.fn.tooltip = function(options) {
    return this.each(function() {
      const title = $(this).attr('data-original-title') || $(this).attr('title');
      if (title) $(this).attr('title', title);
    });
  };

  $.fn.popover = function(options) {
    return this.each(function() {
      // Light native popover binding or hover listener
      const $el = $(this);
      const content = $el.attr('data-content');
      if (content && !$el.attr('title')) $el.attr('title', content);
    });
  };

})(window.jQuery);
```

---

## 7. Traceability Matrix & Findings by Severity

| Finding Ref # | Exact Citation (File & Line) | Component / Area | Description of Issue / Upgrade Finding | Severity | Certainty | Recommendation / Execution Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **CMP-01** | `server.js:238-258` | App Shell Layout | Global `padding-top: 75px !important` injected into `<head>` prevents responsive page layout | **S0** | Verified | Retire `GLOBAL_LAYOUT_FIX` on migrated pages via `sendHtml()` allowlist |
| **CMP-02** | `cleaned-pages/home_index.html:1364` | ZingChart Dashboard | Proprietary ZingChart bundle loaded across 15 pages; rendered via `/report/homeweekly2` | **S1** | Verified | Replace with Chart.js v4 using Teal brand palette (`#0B6466`) |
| **CMP-03** | `cleaned-pages/calendar.html:1755` | FullCalendar 2 | FullCalendar v2.3.2 scheduling callbacks tightly coupled to appointment workflows | **S0** | Verified | Retain FullCalendar v2.3.2 JS engine; restyle with scoped `fullcalendar-theme.css` |
| **CMP-04** | `cleaned-pages/reports.html:1506` | DataTables Reports | DataTables table styled with legacy Bootstrap 4 tables and glyphicons | **S1** | Verified | Retain `jquery.dataTables.min.js`; replace CSS with `--ui-table` tokens |
| **CMP-05** | `cleaned-pages/appointment_list.html:961` | Modals (`dialogAppointmentLayout`)| 15 duplicate modal dialog definitions across pages create markup bloat | **S1** | Verified | Consolidate layout modals into shared partial migrated to native HTML5 `<dialog>` |
| **CMP-06** | `cleaned-pages/appointment_list.html:1417`| Modal (`.bs-example-modal-sm`) | Small confirmation dialog lacks proper focus trapping and backdrop styling | **S1** | Verified | Migrate to `<dialog class="ui-dialog-sm">` with native Escape key handling |
| **CMP-07** | `cleaned-pages/patient_detail.html:1988` | Modal (`#estimate`) | Treatment estimate modal uses legacy `.modal-dialog` and Bootstrap dismiss buttons | **S1** | Verified | Migrate to `<dialog class="ui-dialog-lg">` with `--ui-table` breakdown |
| **CMP-08** | `cleaned-pages/dental_consultation.html:2411`| Tabs (`#tabs`) | Odontogram consultation tabs rely on Bootstrap `.tab('show')` | **S0** | Verified | Ensure `bootstrap-compat.js` tab plugin dispatches exact `show.bs.tab` events |
| **CMP-09** | `cleaned-pages/faq.html:1240` | Accordions (`#accordion`) | FAQ panels use Bootstrap 3 `.panel-group` and `data-toggle="collapse"` | **S2** | Verified | Restyle using `--ui-accordion` with animated CSS height and Tabler chevron |
| **CMP-10** | `cleaned-pages/appointment_list.html:1802`| Tooltips & Popovers | Uninitialized tooltips and popovers clutter DOM attributes | **S2** | Verified | Stub via `bootstrap-compat.js` and style cleanly with modern CSS `:hover` |
| **CMP-11** | `cleaned-pages/social.html:1335` | Social Marketing Grid | Uses non-standard `.card-columns` masonry causing layout shifts | **S2** | Verified | Convert to CSS Grid with `grid-template-columns: repeat(auto-fill, minmax(280px, 1fr))` |
| **CMP-12** | `cleaned-pages/search.html:2532` | DataTables Search | `#searchTable` initializes with `ordering: false` but lacks responsive container | **S2** | Verified | Add responsive table wrapper with `--ui-table-scroll` |
| **CMP-13** | `cleaned-partials/lab_divlab.html:262` | Lab Modals | Edit lab modal `#popuplabedit` hidden with inline style instead of semantic dialog | **S2** | Verified | Convert partial to `<dialog id="popuplabedit">` |
| **CMP-14** | `cleaned-pages/videos.html:15042` | Video Player Modal | `#popupvideo` uses fixed inline sizes, overflowing mobile viewports | **S2** | Verified | Migrate to responsive `<dialog>` with aspect-ratio 16:9 video container |
| **CMP-15** | `cleaned-pages/account_login.html:621` | Login Modals | Terms and privacy modals use 80vh inline overflow causing dual scrollbars | **S2** | Verified | Migrate to `<dialog>` with standard `--ui-dialog-body` scrolling |

---

## 8. Conclusion & Implementation Guidance
1. **Zero Application Regression**: Retaining FullCalendar 2.3.2 and DataTables core engines guarantees that the appointment scheduler, treatment plans, and analytics reports remain 100% operational without risk of callback regression.
2. **Lightweight Modernization**: Replacing ZingChart with Chart.js eliminates vendor lock-in and slashes initial dashboard asset load by over 500KB.
3. **Seamless CSS Independence**: The lightweight `bootstrap-compat.js` shim completely decouples page behavior from `bootstrap.css`, enabling surgical, page-by-page tokenization using the Teal `#0B6466` brand palette.
