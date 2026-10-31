# Current Screen Inventory & Baseline Problem Analysis (Task A1)
**Pulse Dental Practice Management System (`mydigitalclinic.net` Modernization)**
**Date**: October 30, 2026
**Target Path**: `docs/ui-upgrade/design/00_current_inventory.md`
**Status**: [Verified] via running application on `http://localhost:3000`

---

## 1. Overview
All 16 application pages have been loaded, inspected, and captured at **390px (Mobile)**, **768px (Tablet)**, and **1440px (Desktop)** viewports. Baseline screenshot captures are archived in `docs/ui-upgrade/design/current/` (48 total PNG captures).

---

## 2. Page Inventory: Purpose, Primary Users & Core Defect Analysis

| # | Route | Screen ID | Primary Users | Primary Purpose | Main Current Problem [Verified] |
|---|---|---|---|---|---|
| 1 | `/account/login` | `01_login` | All clinic personnel | Secure authentication gateway into clinic PMS | Hardcoded vendor branding ("Pulse"), zoom-disabled mobile viewport, low-contrast input borders (1.8:1), no keyboard autofocus. |
| 2 | `/home/index` | `02_dashboard` | Receptionists, Practice Managers, Doctors | Today's operational cockpit: appointments, checked-in queue, production chart | Heavy ZingChart rendering lag, clipped toast notifications, horizontal date scroller overflow, dependence on 75px `!important` header layout fix. |
| 3 | `/calendar/index` | `03_calendar` | Front Desk, Scheduling Coordinators, Doctors | Operatory appointment diary, scheduling & chair allocation | Monolithic FullCalendar 2.3.2 CSS collision, missing dropdown arrows, cramped modal touch targets (<28px) on iPad/mobile. |
| 4 | `/dental/consultation?patientid=2223997` | `04_dental_consultation` | Dentists, Dental Surgeons, Chair-side Assistants | Chair-side charting: odontogram, procedures, prescriptions, billing | Hides Abrasion & Attrition (`style="display: none"`), non-vector low-res tooth graphics, keyboard-inaccessible tooth chart, tiny 24px tabs that wrap awkwardly. |
| 5 | `/patient/detail?patientid=2223997` | `05_patient_detail` | Doctors, Receptionists, Billing Administrators | Master patient EMR, clinical timeline, history & medical alerts | Duplicate DOM IDs (`#TabBtnPatientCommunication`), `#` fake-link traps, allergy and medical warnings lack high-visibility sticky banner. |
| 6 | `/home/appointmentlist` | `06_appointment_list` | Receptionists, Practice Coordinators | Tabular master register of all clinic appointments with filters | Completely hidden in raw sidebar template (revealed only via `GLOBAL_LAYOUT_FIX`), table severely overflows screen at <1024px. |
| 7 | `/lab/laboratory` | `07_laboratory` | Lab Coordinators, Dental Assistants, Prosthodontists | Tracking prosthesis work orders, labs, and delivery due dates | Table columns wrap chaotically on tablet/mobile, action buttons lack distinct hierarchy, missing ARIA status badges. |
| 8 | `/patientconnect/index` | `08_patient_connect` | Practice Managers, Marketing Coordinators | Bulk recall SMS, appointment reminders, and WhatsApp messaging | Generic developer error alert ("name attribute is required"), cluttered form controls, vendor stock imagery, inconsistent button heights. |
| 9 | `/report/reports` | `09_reports` | Practice Owners, Accountants, Administrators | Financial, production, and patient clinical volume analytics | DataTables wrapper clips on tablets/mobile, footer column totals misalign with headers, unstyled filter selects with low contrast. |
| 10 | `/social/index` | `10_social` | Marketing Coordinators, Front Desk | Social campaign scheduling and patient review management | Dozens of duplicate non-functional `#` sidebar anchors, dated holiday clipart, non-responsive promotional card grid. |
| 11 | `/home/settings` | `11_settings` | Clinic Administrators, Practice Owners | Master configuration hub for 12 clinical & administrative submodules | 12 disjointed submodules with legacy Bootstrap 3 forms, redundant scripts (`html5shim`, duplicate X-Editable), inconsistent button sizing. |
| 12 | `/home/search` | `12_search` | Front Desk, Triage Staff, Call Coordinators | Rapid global search across patients, file numbers, and phone numbers | Hidden in raw sidebar HTML (forced via injected fix), search bar lacks visible focus ring, results table overflows mobile viewports. |
| 13 | `/home/profileview` | `13_profile_view` | Doctors, Clinic HR Administrators | Managing clinician credentials, specialties, and branch assignments | Rigid two-column form breaks on tablet portrait, tiny font sizes (11px-12px) with poor contrast, missing proper `<label>` associations. |
| 14 | `/home/support` | `14_support` | Clinic Staff | Help desk support contact and incident ticketing | Outdated external vendor support links, no in-app ticket tracking, unvalidated textarea without character count or accessible error states. |
| 15 | `/home/faq` | `15_faq` | New Staff, Clinical Trainees | Knowledge base and standard operating procedure reference | Clunky accordion collapse behavior, lack of search filter, line-height `.7` styling clipping descenders and Tamil characters. |
| 16 | `/home/videos` | `16_videos` | Dentists, Dental Hygienists, Patients | Patient education video library for in-operatory treatment walkthroughs | Massive 822KB template with embedded base64 assets, unoptimized embed wrappers lacking responsive 16:9 ratio, poor touch ergonomics. |

---

## 3. Evidence Cross-Reference
- Screenshots: `docs/ui-upgrade/design/current/*_{390,768,1440}px.png` [Verified]
- Viewport Collisions Log: `docs/ui-upgrade/evidence/scan_all_collisions.log` (48/48 CLEAN) [Verified]
- Navigation Structure: `docs/ui-upgrade/evidence/check_all_page_navs.log` [Verified]
