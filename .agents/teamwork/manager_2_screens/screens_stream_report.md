# Screens Stream Comprehensive Architecture & Implementation Report

**Stream**: Stream Manager 2 — Screens & Templates Redesign Manager  
**Scope**: All 16 Pages (`cleaned-pages/`) & 24 Modular Partials (`cleaned-partials/`)  
**Supervised Subagents**: Subagent 4 (Dashboard/Appt List), Subagent 5 (Calendar), Subagent 6 (Odontogram/Consultation), Subagent 7 (Patient Detail/Lab), Subagent 8 (Remaining Pages)  
**Date**: 2026-10-31  
**Status**: Authoritative Stream Blueprint & Implementation Invariant Matrix  

---

## 1. Executive Summary & Stream Scope

The Screens & Templates Redesign Stream governs the physical presentation, user interaction, accessibility, and template architecture of the entire legacy dental clinic application. The application comprises **16 primary full-page templates** in `cleaned-pages/` (totaling ~68,000 lines of reconstructed production HTML) and **24 modular partial templates** in `cleaned-partials/` (totaling ~21,500 lines of HTML).

Under the 10-loop verification model, Stream Manager 2 oversees the incremental rollout of the "Clean Modern Clinical" design system across all 40 template files, moving each screen through the `server.js` route allowlist without causing visual collisions, broken dynamic injections, or client-side regressions.

---

## 2. Master Screen & Partial Topology

### 2.1 The 16 Primary Pages (`cleaned-pages/`)

| # | Screen Identifier | Source File | Route URL in `server.js` | Lines | Size (Bytes) | Assigned Subagent | Primary Role |
|---|---|---|---|---:|---:|:---:|---|
| 1 | **Login Gateway** | `cleaned-pages/account_login.html` | `/account/login` | 1,076 | 37,009 | Subagent 8 | Clinic auth, session credentials, modals |
| 2 | **Clinic Dashboard** | `cleaned-pages/home_index.html` | `/` or `/home/index` | 6,253 | 337,471 | Subagent 4 | Executive dashboard, day scroll, widgets |
| 3 | **Interactive Calendar** | `cleaned-pages/calendar.html` | `/calendar/index` | 4,799 | 260,928 | Subagent 5 | FullCalendar 2.3.2 grid, booking modal |
| 4 | **Appointment List** | `cleaned-pages/appointment_list.html` | `/home/appointmentlist` | 2,895 | 177,696 | Subagent 4 | Roster, check-in, payment trigger modal |
| 5 | **Dental Consultation** | `cleaned-pages/dental_consultation.html` | `/dental/consultation` | 3,930 | 206,099 | Subagent 6 | 32/20 tooth odontogram, 6 clinical tabs |
| 6 | **Patient Detail EMR** | `cleaned-pages/patient_detail.html` | `/patient/detail` | 6,045 | 294,270 | Subagent 7 | EMR dossier, timeline, accordions |
| 7 | **Dental Lab Tracking** | `cleaned-pages/lab.html` | `/lab/laboratory` | 2,859 | 160,270 | Subagent 7 | Lab orders, supplier catalog, status |
| 8 | **Patient Connect** | `cleaned-pages/patientconnect.html` | `/patientconnect/index` | 6,028 | 437,638 | Subagent 8 | Bulk SMS/WhatsApp outreach, campaigns |
| 9 | **Reports & Analytics** | `cleaned-pages/reports.html` | `/report/reports` | 2,938 | 171,995 | Subagent 8 | DataTables clinical/financial registers |
| 10 | **Social Marketing** | `cleaned-pages/social.html` | `/social/index` | 3,530 | 199,936 | Subagent 8 | Promotional posters, clinic branding card |
| 11 | **Practice Settings** | `cleaned-pages/settings.html` | `/home/settings` | 2,935 | 161,254 | Subagent 8 | Central administration (12 submodules) |
| 12 | **Patient Search** | `cleaned-pages/search.html` | `/home/search` | 3,708 | 210,886 | Subagent 8 | Clinic-wide registry query & filters |
| 13 | **Doctor Profile** | `cleaned-pages/profileview.html` | `/home/profileview` | 2,649 | 151,770 | Subagent 8 | Practitioner credentials, clinic hours |
| 14 | **Support Portal** | `cleaned-pages/support.html` | `/home/support` | 2,521 | 150,814 | Subagent 8 | Help ticketing, emergency helpline |
| 15 | **Knowledge Base / FAQ** | `cleaned-pages/faq.html` | `/home/faq` | 2,654 | 163,542 | Subagent 8 | Practice workflow accordions |
| 16 | **Patient Videos** | `cleaned-pages/videos.html` | `/home/videos` | 16,456 | 822,165 | Subagent 8 | Patient educational video catalog (810 btns) |

### 2.2 The 24 Modular Partials (`cleaned-partials/`)

| # | Partial Identifier | Source File | Lines | Size (Bytes) | Used By / Route | Assigned Subagent |
|---|---|---|---:|---:|---|:---:|
| 1 | `alertdetails.html` | `cleaned-partials/alertdetails.html` | 848 | 46,697 | `/home/getalertdetails` | Subagent 4 |
| 2 | `appointment_timings.html`| `cleaned-partials/appointment_timings.html` | 654 | 42,465 | `/home/getappointmenttimings` | Subagent 5 |
| 3 | `bookappointment.html` | `cleaned-partials/bookappointment.html` | 4 | 142 | `/calendar/bookappointment` | Subagent 5 |
| 4 | `dc_section1.html` | `cleaned-partials/dc_section1.html` | 741 | 65,354 | `/dental/consultation` (Tab 1), `/dental/conditions` | Subagent 6 |
| 5 | `dc_section6.html` | `cleaned-partials/dc_section6.html` | 51 | 3,514 | `/dental/consultation` (Tab 6), `/dental/consultationhistory`| Subagent 6 |
| 6 | `getdoctor.html` | `cleaned-partials/getdoctor.html` | 11 | 569 | `/home/getdoctor` | Subagent 4 |
| 7 | `home_dayscroll.html` | `cleaned-partials/home_dayscroll.html` | 51 | 3,913 | `/home/getappointmentdays` | Subagent 4 |
| 8 | `home_recentactivity.html`| `cleaned-partials/home_recentactivity.html` | 674 | 36,758 | `/home/getrecentactivity` | Subagent 4 |
| 9 | `lab_divlab.html` | `cleaned-partials/lab_divlab.html` | 841 | 40,835 | `/lab/laboratory`, `/inventory/supplier` | Subagent 7 |
| 10 | `lab_divlaborder.html` | `cleaned-partials/lab_divlaborder.html` | 426 | 20,155 | `/lab/laboratory` (Active Orders) | Subagent 7 |
| 11 | `lab_menulab.html` | `cleaned-partials/lab_menulab.html` | 5 | 171 | `/lab/laboratory` (Sub-menu) | Subagent 7 |
| 12 | `patientqueue.html` | `cleaned-partials/patientqueue.html` | 15 | 456 | `/home/getpatientqueue` | Subagent 4 |
| 13 | `pd_MedicalCondition.html`| `cleaned-partials/pd_MedicalCondition.html` | 27 | 1,023 | `/patient/detail` (EMR Accordion 5) | Subagent 7 |
| 14 | `pd_PatientDetailsAccordions.html`| `cleaned-partials/pd_PatientDetailsAccordions.html` | 1,180 | 67,616 | `/patient/detail` | Subagent 7 |
| 15 | `pd_billingDetail.html` | `cleaned-partials/pd_billingDetail.html` | 89 | 4,068 | `/patient/detail` (Billing Tab) | Subagent 7 |
| 16 | `pd_consent.html` | `cleaned-partials/pd_consent.html` | 26 | 1,100 | `/patient/detail` (EMR Accordion 4) | Subagent 7 |
| 17 | `pd_contactDetail.html` | `cleaned-partials/pd_contactDetail.html` | 153 | 6,811 | `/patient/detail` (EMR Accordion 2) | Subagent 7 |
| 18 | `pd_divid.html` | `cleaned-partials/pd_divid.html` | 81 | 4,947 | `/patient/detail` (Demographic Card) | Subagent 7 |
| 19 | `pd_otherInfo.html` | `cleaned-partials/pd_otherInfo.html` | 67 | 2,845 | `/patient/detail` (EMR Accordion 3) | Subagent 7 |
| 20 | `pd_personalDetail.html`| `cleaned-partials/pd_personalDetail.html` | 118 | 5,326 | `/patient/detail` (EMR Accordion 1) | Subagent 7 |
| 21 | `report_patient.html` | `cleaned-partials/report_patient.html` | 174 | 11,466 | `/report/patientreport` | Subagent 8 |
| 22 | `todayappointments.html`| `cleaned-partials/todayappointments.html` | 288 | 18,743 | `/home/todayappointments` | Subagent 4 |
| 23 | `todaycheckins.html` | `cleaned-partials/todaycheckins.html` | 338 | 22,202 | `/home/todaycheckins` | Subagent 4 |
| 24 | `videos_list.html` | `cleaned-partials/videos_list.html` | 13,873 | 668,653 | `/home/videos` (Video Gallery) | Subagent 8 |

---

## 3. Subagent Ownership & Cluster Assignments

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       STREAM MANAGER 2: SCREENS                             │
└───────┬──────────────┬──────────────┬──────────────┬──────────────┬─────────┘
        │              │              │              │              │
        ▼              ▼              ▼              ▼              ▼
┌──────────────┐┌──────────────┐┌──────────────┐┌──────────────┐┌──────────────┐
│  SUBAGENT 4  ││  SUBAGENT 5  ││  SUBAGENT 6  ││  SUBAGENT 7  ││  SUBAGENT 8  │
│  Dashboard & ││   Calendar   ││ Odontogram & ││Patient Detail││  Remaining   │
│  Appt List   ││              ││ Consultation ││    & Lab     ││   10 Pages   │
└──────────────┘└──────────────┘└──────────────┘└──────────────┘└──────────────┘
```

### Subagent 4: Dashboard & Appointment List
- **Owned Pages**: `home_index.html`, `appointment_list.html`
- **Owned Partials**: `todayappointments.html`, `todaycheckins.html`, `getdoctor.html`, `patientqueue.html`, `alertdetails.html`, `home_recentactivity.html`, `home_dayscroll.html`
- **Key Focus**: Operational reception, dynamic appointment roster, ZingChart container `#chartDiv3`, carousel navigation.

### Subagent 5: Calendar
- **Owned Pages**: `calendar.html`
- **Owned Partials**: `appointment_timings.html`, `bookappointment.html`
- **Key Focus**: FullCalendar 2.3.2 grid container `#calendar`, slot popovers, modal `#dialogAppointmentLayout`, booking timing slots string replacement.

### Subagent 6: Dental Consultation & Odontogram
- **Owned Pages**: `dental_consultation.html`
- **Owned Partials**: `dc_section1.html`, `dc_section6.html`
- **Key Focus**: 32-tooth permanent / 20-tooth child interactive SVG odontogram, condition filters, tab container injection sections `#section1` through `#section6`, POST payload preservation for `/dental/patientdentaldetailconditions`.

### Subagent 7: Patient Detail & Lab
- **Owned Pages**: `patient_detail.html`, `lab.html`
- **Owned Partials**: `pd_divid.html`, `pd_billingDetail.html`, `pd_PatientDetailsAccordions.html`, `pd_personalDetail.html`, `pd_contactDetail.html`, `pd_otherInfo.html`, `pd_consent.html`, `pd_MedicalCondition.html`, `lab_menulab.html`, `lab_divlaborder.html`, `lab_divlab.html`
- **Key Focus**: Demographic dossier card, timeline, 5 nested EMR accordions, duplicate `#TabBtnPatientCommunication` fix, lab case order table, `#divlab` injection.

### Subagent 8: Remaining 10 Pages
- **Owned Pages**: `account_login.html`, `patientconnect.html`, `reports.html`, `social.html`, `settings.html`, `search.html`, `profileview.html`, `support.html`, `faq.html`, `videos.html`
- **Owned Partials**: `report_patient.html`, `videos_list.html`
- **Key Focus**: Auth card, DataTables pagination in reports, bulk SMS in patientconnect, settings submodule injection wrapper, external URL purge (14 external links), video gallery optimization (822 KB).

---

## 4. Critical Backend Invariants & String Replacement Catalog

`server.js` directly injects dynamic HTML by performing exact string and regular expression replacements against template markup. Modifying or reformatting these target strings will silently break runtime rendering. All subagents must treat these targets as **sacred invariants**.

### Invariant 1: Today Appointments Table Injection
- **Source**: `server.js:424`
- **Target File**: `cleaned-partials/todayappointments.html`
- **Exact Target Code in Template**:
  ```html
  <div class="">

  </div>
  ```
  *(or with CRLF `\r\n\r\n`)*
- **Replacement**: `${tableHtml}` containing scheduled appointments table.
- **Risk**: If the empty `div` class or newlines are altered, the scheduled appointments table will NOT render.

### Invariant 2: Today Schedule Count Replacement
- **Source**: `server.js:425`
- **Target File**: `cleaned-partials/todayappointments.html`
- **Exact Target Code in Template**:
  ```javascript
  $(".todaysSchedule").html('0');
  ```
- **Replacement**: `$(".todaysSchedule").html('${state.appointments.length}');`
- **Risk**: Altering whitespace, quote marks, or selector breaks appointment counter badge.

### Invariant 3: Appointment Timings Time Slot Regex
- **Source**: `server.js:328-330`
- **Target File**: `cleaned-partials/appointment_timings.html`
- **Exact Regex**:
  ```javascript
  /<a class="AppointmentTime bookedAppointment d-flex"><span class="AppointmentDot BookedAppointmentTransparent">•<\/span>\s*([0-9]{2}:[0-9]{2}\s*[AP]M)<\/a>/g
  ```
- **Replacement**: Injects booked status, popovers, or available slot styles dynamically.
- **Risk**: Modifying class names `AppointmentTime bookedAppointment d-flex`, `AppointmentDot BookedAppointmentTransparent`, or the bullet `•` disables appointment slot highlighting.

### Invariant 4: Appointment List Table Body Replacement
- **Source**: `server.js:531-534`
- **Target File**: `cleaned-pages/appointment_list.html`
- **Exact Regex**:
  ```javascript
  /(<table[^>]*id="AppointmentListTable"[^>]*>[\s\S]*?<tbody>)[\s\S]*?(<\/tbody>[\s\S]*?<\/table>)/i
  ```
- **Replacement**: Injects `${rows}` into the `<tbody>` of `#AppointmentListTable`.
- **Risk**: Removing `id="AppointmentListTable"` or `<tbody>` breaks the entire appointment roster.

### Invariant 5: Settings Sub-Page Injection Wrapper
- **Source**: `server.js:770-773`
- **Target File**: `cleaned-pages/settings.html`
- **Exact Regex**:
  ```javascript
  /<!--new design start-->[\s\S]*?<!--new Design End-->/
  ```
- **Replacement**: Injects sub-page wrapper and content for `/home/users`, `/home/locations`, `/home/fees`, `/home/appointmenttiming`, `/home/consents`, `/home/groups`, `/home/procedure`, `/home/medicalconditions`, `/inventory/supplier`, `/home/remedies`, `/home/packageremedies`, `/home/referral`, `/home/treatmentpackages`.
- **Risk**: Deleting `<!--new design start-->` or `<!--new Design End-->` breaks all 13 settings administrative modules.

### Invariant 6: Lab Page Partial Injection
- **Source**: `server.js:1275`
- **Target File**: `cleaned-pages/lab.html`
- **Exact Target Code in Template**:
  ```html
  <div id="divlab" style=""></div>
  ```
- **Replacement**: Injects `lab_divlab.html`.
- **Risk**: Removing `style=""` or altering spacing leaves the lab suppliers tab empty.

### Invariant 7: Patient Detail Modular Injections
- **Source**: `server.js:1392-1394`
- **Target File**: `cleaned-pages/patient_detail.html`
- **Exact Target Strings in Template**:
  1. `<div id="divid" style="margin-top:15px;"></div>` -> Injects `pd_divid.html`
  2. `<div id="billingDetail"></div>` -> Injects `pd_billingDetail.html`
  3. `<div id="PatientDetailsAccordions"></div>` -> Injects `pd_PatientDetailsAccordions.html`
- **Risk**: Reformatting these container tags empties the patient demographic card, billing summary, or medical history accordions.

### Invariant 8: Dental Consultation 6-Section Injections & Tab Script
- **Source**: `server.js:1408-1413, 1430`
- **Target File**: `cleaned-pages/dental_consultation.html`
- **Exact Target Strings in Template**:
  1. `<div id="section1" class="tab-pane active " style="padding: 10px !important;"></div>` *(note trailing space in `active `)*
  2. `<div id="section2" class="tab-pane" style="padding: 10px !important;">\n                        </div>`
  3. `<div id="section3" class="tab-pane" style="padding: 10px !important;">\n                        </div>`
  4. `<div id="section4" class="tab-pane " style="padding: 10px !important;">\n                        </div>`
  5. `<div id="section5" class="tab-pane fade " style="margin-left: 5px; padding: 10px !important;">\n                        </div>`
  6. `<div id="section6" class="tab-pane fade " style="padding: 10px !important;"></div>`
  7. `</body>` -> Injects `${tabSwitchScript}</body>`
- **Risk**: Precision spacing and newlines are tested by string equality. Any deviation breaks clinical section rendering.

### Invariant 9: Dynamic Patient Customization
- **Source**: `server.js:557-567`
- **Target Files**: `patient_detail.html`, `dental_consultation.html`, and related partials
- **Exact Replacement Rules**:
  - `2223997` -> `patient.id`
  - `Ms.  Yalini` -> `patient.fullName`
  - `Yalini` -> `patient.firstName`
  - `7548801024` -> `patient.mobile`
  - `7241` -> `patient.fileNumber`
- **Risk**: Changing default seed values prevents multi-patient switching.

---

## 5. Security & Offline Leakage Audit (External URL Purge)

Live execution of `verify_security_and_phi.js` revealed **14 external network reference warnings** originating from `cleaned-pages/settings.html` and related files. Under Hard Rule 3 ("Hermetic operation: zero external CDN, font, or image requests"), all external dependencies must be eliminated:

1. `http://html5shim.googlecode.com` -> Legacy IE fallback script; replace with local shim or remove.
2. `https://rzp.io` -> External payment gateway links in settings billing tab; replace with local placeholder.
3. `https://deals.mydigitalclinic.net` -> Vendor promotional link; replace with neutral internal route.
4. `http://www.domain.com` -> Dummy sample URL; replace with neutral `#`.
5. `http://www.nba.com` -> Unrelated sample link; remove.

**Directive for Subagent 8**: Cleanse `settings.html` of these external URL targets during Loop 2-6 refactoring so `verify_security_and_phi.js` achieves 100% clean hermetic status.

---

## 6. Accessibility & Multi-Density WCAG 2.2 AA Criteria

Every page migrated to the "Clean Modern Clinical" design system must fulfill these verifiable standards:
1. **Single `<h1>` Landmark**: Exactly one descriptive `<h1>` per page matching the screen function.
2. **`<main>` Container**: Core page content wrapped in semantic `<main role="main">`.
3. **Skip Navigation Link**: Early focusable link (`<a href="#main-content" class="skip-link">Skip to main content</a>`).
4. **Viewport Zooming Enabled**: Meta viewport must NOT include `user-scalable=no`, `maximum-scale=1.0`, or `user-scalable=0`. Must specify `width=device-width, initial-scale=1.0`.
5. **Visible Keyboard Focus**: `:focus-visible` styling with at least 3:1 contrast ratio (e.g., `outline: 2px solid var(--ui-focus); outline-offset: 2px;`).
6. **Color Contrast**: Text-to-background contrast ratio >= 4.5:1 for normal text, >= 3:1 for large text.
7. **Interactive Target Sizes**:
   - Desktop (compact): Minimum 24x24px.
   - Chair-side / Tablet / Mobile (roomy): Minimum 44x44px.
8. **Odontogram Keyboard Accessibility**:
   - Each tooth operable via keyboard (`tabindex="0"`, `role="button"`).
   - Tooth accessible name specifying FDI notation (e.g., `aria-label="Tooth 16, Upper Right First Molar"`).
   - Enter/Space triggers condition modal/toggle.
   - Selected condition announced via `aria-pressed="true"`.

---

## 7. Migration Sequence Across Loops 1–10

```
┌─────────┐   ┌─────────┐   ┌─────────┐   ┌─────────┐   ┌─────────┐   ┌──────────┐
│ LOOP 1  │──►│ LOOP 2  │──►│ LOOP 3  │──►│ LOOP 4  │──►│ LOOP 5  │──►│ LOOPS    │
│ Audit & │   │ Tokens, │   │ Shell,  │   │Calendar,│   │Odonto-  │   │ 6-10     │
│ Baseline│   │ Comp.,  │   │Dashboard│   │ Patient │   │ gram,   │   │ Remaining│
│ Ledger  │   │Allowlist│   │& ApptLst│   │ Detail  │   │ Consult │   │ & Final  │
└─────────┘   └─────────┘   └─────────┘   └─────────┘   └─────────┘   └──────────┘
```

1. **Loop 1 (Current)**: Baseline verification, findings ledger compilation, screen topology mapping, server.js string replacement mapping, baseline gate execution.
2. **Loop 2**: Empty allowlist in `server.js`, design tokens (`tokens.css`), components (`components.css`), shell (`shell.css`), brand placeholder setup.
3. **Loop 3**: Shell rollout + Subagent 4 migrates `home_index.html`, `appointment_list.html`, and their 7 partials. Add to allowlist.
4. **Loop 4**: Subagent 5 migrates `calendar.html` and partials; Subagent 7 migrates `patient_detail.html`, `lab.html`, and their 11 partials. Add to allowlist.
5. **Loop 5**: Subagent 6 migrates `dental_consultation.html`, `dc_section1.html` (odontogram), and `dc_section6.html`. Keyboard accessibility for 32/20 teeth. Add to allowlist.
6. **Loop 6**: Subagent 8 migrates remaining 10 pages (`account_login`, `patientconnect`, `reports`, `social`, `settings`, `search`, `profileview`, `support`, `faq`, `videos`). Add to allowlist.
7. **Loop 7**: Global WCAG 2.2 AA accessibility audit, screen reader testing, Tamil typography check.
8. **Loop 8**: Multi-density responsive pass (390px, 768px, 1440px), 44px touch targets, print/PDF styling.
9. **Loop 9**: Performance optimization (`videos.html` 822 KB deduplication), dead CSS retirement.
10. **Loop 10**: Clean removal of `GLOBAL_LAYOUT_FIX` in `server.js`, 3x full regression verification, final visual diffs.

---

## 8. Verification Gates & Baseline Execution Results

All baseline verification gates have been executed by Stream Manager 2:
- `node test_all_apis.js`: **69/69 PASSED** (0 failures).
- `node check_all_page_navs.js`: **16/16 pages clean navigation** (0 broken links).
- `node scan_all_collisions.js`: **48/48 CLEAN** (0 layout collisions across 390px, 768px, 1440px).
- `node verify_security_and_phi.js`: PHI integrity verified; 14 external URLs cataloged for removal in `settings.html`.
- `node interactive_click_audit.js`: Verified button and action clickability across all primary screens.

---
*Report certified by Stream Manager 2 (Screens & Templates Redesign Manager).*
