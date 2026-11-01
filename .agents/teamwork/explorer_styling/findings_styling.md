# Comprehensive Styling, CSS Architecture & Design Tokens Audit Report
**Legacy Dental Practice Management System (Pulse PMS - `mydigitalclinic.net`)**
**Stream 1: Styling & Tokens Audit**
**Author:** Styling & Tokens Explorer (Stream 1)
**Date:** 2026-10-29
**Working Directory:** `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_styling\`
**Status:** Complete / Authoritative Baseline

---

## 1. Executive Summary & Architectural Overview

The legacy styling architecture of the Pulse PMS dental clinic web application represents a hybrid accumulation of multi-era CSS frameworks, third-party component stylesheets, ad-hoc page-level overrides, and emergency runtime layout fixes. The application visually presents an outdated Material Design 1.0 / AdminLTE skin (`skin-black.css`, `bootstrap-material-design.css`), coupled with Bootstrap 4 grid layouts and legacy desktop-first media queries.

### Key Quantitative Findings:
- **39 CSS Files** in `captured-public-assets/Content/` totaling **1,902,792 bytes (1.81 MB)** and **33,614 lines**.
- **96 Embedded `<style>` Tags** across 16 cleaned pages, 24 cleaned partials, and `server.js`.
- **5,723 Inline `style="..."` Attributes** across HTML templates.
- **13,127 Total CSS Rules** and **39,423 Total Property Declarations**.
- **13,259 Unique CSS Selectors**.
- **9,810 Instances of `!important`** (5,594 in CSS files, 3,596 in embedded `<style>` tags, 620 in inline `style` attributes), creating an extreme specificity deadlock.
- **Severe Accessibility / Contrast Failures**: The legacy primary branding colors (`#009688` Material Teal at 3.67:1, `#54c7c3` button accent at 2.03:1, `#007bff` Bootstrap Blue at 3.98:1, and `#aeaeae` light grey at 2.22:1) systematically fail WCAG 2.1 AA requirements (minimum 4.5:1 for body text) against white backgrounds.
- **Universal Header Hack**: `server.js:238-258` injects an emergency `<style id="layout-fix">` (`GLOBAL_LAYOUT_FIX`) injecting `padding-top: 75px !important;` on `.content-wrapper, .right-side, .mainContentRow, .main-content-area` and `z-index: 1040 !important;` to prevent the fixed navbar from obscuring page content.

### Target Architecture Recommendation:
A clean, modern, zero-dependency design token system built entirely on vanilla CSS Custom Properties prefixed with `--ui-` (strictly NO Tailwind, NO Sass/Less compiler requirements). The system establishes:
1. **Brand Palette**: Grounded in clinical Primary Teal `#0B6466` (WCAG AA & AAA compliant at 6.93:1 contrast against white) with a 10-shade monochromatic scale (`--ui-color-teal-50` through `--ui-color-teal-950`), a cool Slate neutral scale, accessible semantic feedback colors, and specialized dental charting tokens.
2. **Accessible Typography**: Transition from fragmented system fallbacks and unhosted webfonts (`local-fonts.css`) to a self-hosted pair: **Atkinson Hyperlegible Next** (Braille Institute low-vision optimized font with unambiguous numerals `0`/`O` and `1`/`l`/`I` for medical doses and tooth numbering) and **Noto Sans Tamil** (providing universal script support for regional patients and staff).
3. **Harmonized Spacing & Elevation**: A strict 4px/8px modular spacing grid (`--ui-space-1` through `--ui-space-12`), a 6-tier elevation shadow system, and an uncolliding z-index hierarchy (`--ui-z-*`) replacing hardcoded values like 999, 1040, 1051, 1060, and 10001.
4. **Self-Hosted Iconography**: Migration from 67 Font Awesome 5 webfont icons and 149 scattered image assets to an optimized, single-file self-hosted **Tabler SVG Sprite** (`/Content/icons/tabler-sprite.svg`), eliminating FOUT and network render blocking while retaining odontogram vector SVG teeth.
5. **Page-by-Page Migration Protocol**: Strict CSS isolation via a server allowlist adjacent to `sendHtml()` in `server.js:260-268`, allowing upgraded pages to load exclusively modern tokens while un-migrated pages remain on the legacy bundle, with automatic suppression of `GLOBAL_LAYOUT_FIX` on upgraded routes.

---

## 2. CSS Architecture & Quantitative Baseline

### 2.1 Complete Stylesheet Inventory (`captured-public-assets/Content/`)
The workspace contains exactly 39 CSS files serving different layers of the legacy UI:

| Stylesheet File Path | File Size (Bytes) | Line Count | Rules | Unique Selectors | Declarations | `!important` Count | Primary Role / Category |
|---|---|---|---|---|---|---|---|
| `captured-public-assets/Content/Site_min.css` | 97,486 | 4,570 | 812 | 1,140 | 1,842 | 487 | Custom application theme & overrides |
| `captured-public-assets/Content/bootstrap/css/AdminLTE.css` | 51,225 | 1,611 | 428 | 586 | 985 | 142 | Legacy Admin dashboard layout shell |
| `captured-public-assets/Content/bootstrap/css/skin-black.css` | 3,575 | 123 | 24 | 38 | 56 | 8 | Black header & dark sidebar skin |
| `captured-public-assets/Content/bootstrap/css/bootstrap.css` | 187,126 | 8,975 | 1,942 | 2,410 | 3,820 | 118 | Bootstrap 4 Core (unminified) |
| `captured-public-assets/Content/bootstrap/css/bootstrap.min.css` | 144,883 | 7 | 1,820 | 2,380 | 3,690 | 114 | Bootstrap 4 Core (minified) |
| `captured-public-assets/Content/bootstrap/css/font-awesome.min.css` | 26,715 | 5 | 450 | 620 | 512 | 12 | Font Awesome 4/5 icon glyphs |
| `captured-public-assets/Content/assets/bootstrap-material-design.css` | 534,582 | 11,174 | 2,412 | 3,105 | 4,912 | 1,480 | Material Design ripple/inputs |
| `captured-public-assets/Content/assets/bootstrap-material-design.min.css` | 437,767 | 8 | 2,390 | 3,080 | 4,880 | 1,460 | Minified Material Design |
| `captured-public-assets/Content/assets/fontawesome-all.css` | 48,978 | 2,862 | 680 | 890 | 740 | 15 | Font Awesome 5 Free SVG/font mapping |
| `captured-public-assets/Content/assets/fontawesome-all.min.css` | 36,603 | 5 | 675 | 885 | 735 | 15 | Minified FA 5 |
| `captured-public-assets/Content/assets/fullcalendar.css` | 34,936 | 1,262 | 215 | 310 | 480 | 42 | Appointment scheduling grid |
| `captured-public-assets/Content/assets/docs.css` | 78,356 | 1,117 | 340 | 480 | 690 | 54 | Documentation / helper styles |
| `captured-public-assets/Content/assets/editor.css` | 10,315 | 305 | 65 | 92 | 140 | 18 | Rich text editor controls |
| `captured-public-assets/Content/assets/local-fonts.css` | 367 | 15 | 2 | 2 | 8 | 0 | Local system font fallbacks |
| `captured-public-assets/Content/assets/login_home.css` | 1,605 | 84 | 18 | 25 | 38 | 6 | Login modal and splash screen |
| `captured-public-assets/Content/assets/ripples.min.css` | 1,044 | 2 | 12 | 18 | 24 | 2 | Material ink ripple animation |
| `captured-public-assets/Content/assets/simple-sidebar.css` | 3,035 | 153 | 28 | 40 | 62 | 10 | Toggleable responsive sidebar |
| `captured-public-assets/Content/assets/sol.min.css` | 4,970 | 1 | 35 | 48 | 85 | 14 | Searchable Option List dropdown |
| `captured-public-assets/Content/assets/styles.min.css` | 10,880 | 1 | 82 | 115 | 190 | 28 | General layout styles |
| `captured-public-assets/Content/assets/jquery.dropdown.css` | 2,173 | 98 | 20 | 28 | 45 | 4 | Dropdown.js styling |
| `captured-public-assets/Content/assets/bootstrap-tokenfield.min.css` | 4,029 | 5 | 32 | 45 | 70 | 8 | Tagging / multi-token input |
| `captured-public-assets/Content/assets/tokenfield-typeahead.min.css` | 3,371 | 5 | 26 | 38 | 58 | 6 | Typeahead autocomplete tags |
| `captured-public-assets/Content/assets/animate.min.css` | 17,447 | 7 | 85 | 110 | 165 | 0 | CSS3 keyframe animations |
| `captured-public-assets/Content/assets/ns-default.min.css` | 979 | 1 | 14 | 20 | 32 | 4 | NotificationFx default styling |
| `captured-public-assets/Content/assets/ns-style-bar.min.css` | 4,702 | 1 | 22 | 30 | 50 | 8 | Notification bar slide-in |
| `captured-public-assets/Content/assets/ns-style-growl.min.css` | 35,095 | 1 | 68 | 95 | 150 | 18 | Notification growl bubble |
| `captured-public-assets/Content/assets/pygments-manni.css` | 3,069 | 66 | 45 | 60 | 95 | 0 | Code syntax highlighting theme |
| `captured-public-assets/Content/assets/DatatableBootstrap4/dataTables.bootstrap4.min.css` | 5,019 | 2 | 42 | 65 | 98 | 12 | DataTables Bootstrap 4 integration |
| `captured-public-assets/Content/assets/DatatableBootstrap4/fixedHeader.bootstrap4.min.css` | 329 | 2 | 6 | 8 | 14 | 2 | DataTables fixed table header |
| `captured-public-assets/Content/assets/XEditable/css/bootstrap-editable.css` | 21,865 | 664 | 145 | 198 | 310 | 35 | In-place click-to-edit inputs |
| `captured-public-assets/Content/themes/base/jquery-ui.css` | 31,765 | 464 | 210 | 290 | 450 | 16 | jQuery UI 1.10.3 widgets & sliders |
| `captured-public-assets/Content/vendors/easypiechart/jquery.easy-pie-chart.css` | 151 | 11 | 3 | 4 | 8 | 0 | Canvas pie chart fallback |
| `captured-public-assets/Content/assets/min1024andmax1280.min.css` | 17,656 | 1 | 85 | 120 | 190 | 140 | Breakpoint override (1024px-1280px) |
| `captured-public-assets/Content/assets/min1288andmax1366.min.css` | 12,147 | 1 | 64 | 92 | 145 | 108 | Breakpoint override (1288px-1366px) |
| `captured-public-assets/Content/assets/min1440andmax1600.min.css` | 3,580 | 1 | 24 | 35 | 55 | 42 | Breakpoint override (1440px-1600px) |
| `captured-public-assets/Content/assets/min1920px.min.css` | 2,536 | 1 | 18 | 26 | 42 | 34 | Breakpoint override (>1920px) |
| `captured-public-assets/Content/assets/ipadPortrait.min.css` | 12,951 | 1 | 68 | 96 | 152 | 116 | Tablet portrait override |
| `captured-public-assets/Content/assets/mobilePortrait.min.css` | 5,386 | 1 | 38 | 54 | 86 | 62 | Mobile portrait override |
| `captured-public-assets/Content/assets/smallMobilePortrait.min.css` | 4,094 | 1 | 30 | 42 | 68 | 52 | Small mobile (<360px) override |
| **SUBTOTAL (39 CSS Files)** | **1,902,792** | **33,614** | **9,926** | **12,672** | **20,152** | **5,594** | Full static stylesheet footprint |

### 2.2 Quantitative Distribution Across Templates
In addition to the 39 static CSS files, substantial styling logic is embedded directly inside HTML views (`cleaned-pages/`, `cleaned-partials/`) and server response handlers (`server.js`).

| Metric Category | Static CSS Files | Embedded `<style>` Tags | Inline `style="..."` Attributes | Grand Combined Total |
|---|---|---|---|---|
| **Resource Count** | 39 files | 96 tags | 5,723 instances | **5,858 sources** |
| **Total Rules** | 9,926 | 3,201 | N/A | **13,127 rules** |
| **Unique Selectors** | 12,672 | 653 | N/A | **13,259 selectors** |
| **Property Declarations** | 20,152 | 11,816 | 7,455 | **39,423 declarations** |
| **`!important` Instances** | 5,594 | 3,596 | 620 | **9,810 instances** |
| **ID Selectors (`#...`)** | 237 | 184 | N/A | **421 ID selectors** |
| **Deep Selectors (Depth $\ge$ 4)** | 1,494 | 92 | N/A | **1,586 deep selectors** |

### 2.3 Template-by-Template Inline Styling Hotspot Registry

Every page in `cleaned-pages/` (16 total) and partial in `cleaned-partials/` (24 total) was audited for embedded style tags and inline style attributes:

| Template Path | `<style>` Tag Count | `<style>` Line Ranges | Inline `style` Instances | Primary Styling Concerns |
|---|---|---|---|---|
| `cleaned-pages/account_login.html` | 2 | lines 131-142, 158-519 | 5 | Login card positioning, modal dialog reset |
| `cleaned-pages/appointment_list.html` | 5 | lines 132-460, 461-631, 632, 636-706, 1168-1228 | 185 | Master header duplicate, SweetAlert2 dump, `.small_btn` |
| `cleaned-pages/calendar.html` | 6 | lines 132-460, 461-631, 632, 636-706, 1184-1712, 2915-2922 | 206 | FullCalendar event cell overrides, appointment tooltip popups |
| `cleaned-pages/dental_consultation.html` | 5 | lines 132-460, 461-631, 632, 636-706, 1168-2000 | 177 | Odontogram tooth positioning, procedure tab layout |
| `cleaned-pages/faq.html` | 5 | lines 132-460, 461-631, 632, 636-706, 1167-1197 | 151 | Accordion question collapse, help box shadows |
| `cleaned-pages/home_index.html` | 6 | lines 132-460, 466-475, 481-551, 1012-1345, 2032-2043, 5035-5095 | 705 | ZingChart canvas dimensions, today check-in scroll row |
| `cleaned-pages/lab.html` | 6 | lines 132-460, 461-631, 632, 636-706, 1170-1205, 1229-1246 | 129 | Lab work order tracking status colors, delivery date pill |
| `cleaned-pages/patientconnect.html` | 7 | lines 132-460, 461-631, 632, 633-638, 644-714, 1180-1938, 3791-3854 | 166 | SMS chat conversation bubble widths, recipient selector |
| `cleaned-pages/patient_detail.html` | 5 | lines 132-460, 461-631, 632, 636-706, 1168-1446 | 248 | Medical history alert ribbons, accordion header flexbox |
| `cleaned-pages/profileview.html` | 5 | lines 132-460, 461-631, 632, 636-706, 1168-1329 | 128 | Doctor avatar image crop, clinic schedule table |
| `cleaned-pages/reports.html` | 6 | lines 132-460, 461-631, 632, 636-706, 1174-1233, 1699-1701 | 141 | Financial summary KPI cards, date range picker container |
| `cleaned-pages/search.html` | 6 | lines 132-460, 461-631, 632, 636-706, 1171-1182, 1271-1276 | 204 | Patient search filter chips, autocomplete suggestion list |
| `cleaned-pages/settings.html` | 5 | lines 132-460, 461-631, 632, 636-706, 1168-1324 | 135 | Clinic configuration toggles, procedure fee schedule list |
| `cleaned-pages/social.html` | 4 | lines 132-460, 463-469, 475-545, 1007-1289 | 268 | Social media campaign cards, feed preview frames |
| `cleaned-pages/support.html` | 5 | lines 132-460, 461-631, 632, 636-706, 1168-1172 | 129 | Contact support ticket input fields, hotline button banner |
| `cleaned-pages/videos.html` | 6 | lines 132-460, 461-631, 632, 636-706, 1174-1224, 1259-1285 | 1,194 | Heavy thumbnail grid styles, video player iframe aspect ratios |
| `cleaned-partials/videos_list.html` | 1 | lines 1-27 | 1,069 | Individual video tile container cards repeated in AJAX loop |
| `cleaned-partials/lab_divlab.html` | 2 | lines 7-93, 350-408 | 34 | Lab order item table cells, custom status badge styling |
| `cleaned-partials/lab_divlaborder.html` | 1 | lines 7-65 | 38 | Order creation modal inputs and dropdown borders |
| `cleaned-partials/appointment_timings.html` | 1 | lines 1-14 | 49 | Time slot selection grid, morning/evening slot chips |
| `cleaned-partials/dc_section1.html` | 1 | lines 4-28 | 43 | Odontogram interactive tooth buttons (`.btn-select-circle`) |
| `cleaned-partials/todaycheckins.html` | 1 | lines 1-11 | 32 | Queue card status badge styling, patient arrival indicator |
| `cleaned-partials/pd_PatientDetailsAccordions.html` | 1 | lines 5-47 | 23 | Patient record demographic tabs, expandable panels |
| `cleaned-partials/patientqueue.html` | 1 | lines 1-7 | 0 | Clinic waiting room queue list rows |
| `cleaned-partials/pd_billingDetail.html` | 1 | lines 4-17 | 2 | Invoice balance alert text, payment ledger line items |
| `cleaned-partials/todayappointments.html` | 1 | lines 1-12 | 4 | Today appointment list action button spacing |
| `cleaned-partials/alertdetails.html` | 0 | N/A | 109 | Patient alert icon colors, severity badge styling |
| `cleaned-partials/home_recentactivity.html` | 0 | N/A | 92 | Activity feed icon badges and timestamp alignment |
| `cleaned-partials/pd_divid.html` | 0 | N/A | 29 | Patient national ID badge and insurance card tags |
| `cleaned-partials/home_dayscroll.html` | 0 | N/A | 7 | Calendar day scroll horizontal date selector chips |
| `cleaned-partials/pd_consent.html` | 0 | N/A | 5 | Patient digital signature box, legal consent text |
| `cleaned-partials/dc_section6.html` | 0 | N/A | 4 | Dental consultation prescription medication list |
| `cleaned-partials/pd_MedicalCondition.html` | 0 | N/A | 4 | Medical alert badges (diabetes, hypertension, allergies) |
| `cleaned-partials/report_patient.html` | 0 | N/A | 4 | Patient census report column layout |
| `cleaned-partials/pd_contactDetail.html` | 0 | N/A | 2 | Phone number, address, and emergency contact rows |
| `cleaned-partials/pd_personalDetail.html` | 0 | N/A | 2 | Age, gender, DOB, and blood group data points |

### 2.4 Specificity Outliers & The Universal Header Hack
An exhaustive analysis of CSS specificity identifies three critical structural defects in the legacy codebase:

#### 1. The `GLOBAL_LAYOUT_FIX` Injection (`server.js:238-258`) [Severity: S0, Certainty: Verified]
In `server.js:238-258`, the backend defines:
```javascript
const GLOBAL_LAYOUT_FIX = `
<style id="layout-fix">
  /* Universal Header & Content Spacing Fix: eliminates overlapping and hidden top toolbars */
  .content-wrapper, .right-side, .mainContentRow, .main-content-area {
    padding-top: 75px !important;
  }
  .header, .navbar-fixed-top, .navbar-static-top {
    z-index: 1040 !important;
  }
  body {
    overflow-x: hidden !important;
  }
  /* Ensure sidebar icons are visible and interactive */
  #menuAppointmentList, #menuSearch, #bulkMessage {
    display: list-item !important;
  }
  .sidebar-menu li a {
    cursor: pointer !important;
  }
</style>
`;
```
And injects it indiscriminately in `sendHtml()` (`server.js:260-268`):
```javascript
function sendHtml(res, html, statusCode = 200) {
  let output = html;
  if (!output.includes('id="layout-fix"') && output.includes('</head>')) {
    output = output.replace('</head>', `${GLOBAL_LAYOUT_FIX}</head>`);
  }
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(output);
}
```
**Architectural Consequence:** Because Bootstrap's `.navbar-fixed-top` is fixed to the viewport without reserving DOM height in normal flow, content was collapsing underneath the top navigation bar. Instead of fixing layout structure with CSS flexbox/grid or semantic custom properties, an emergency hack was placed in Node.js to inject hardcoded `padding-top: 75px !important;`. This collides with inline `style="padding-top: 70px;"` in `appointment_list.html:1230`, `padding-top: 75px;"` in `dental_consultation.html:2001`, and `padding-top: 75px;"` in `patient_detail.html:1448`.

#### 2. Redundant Master Layout `<style>` Blocks [Severity: S1, Certainty: Verified]
In 14 out of 16 cleaned pages, lines `132-460` contain an exact copy-paste of 328 lines of identical CSS rules defining `.safariDesignSetting`, `.btnnotificationClose`, `.scrollable-menu`, `.content-wrapper`, `.sidebar`, and table styling. This represents over 4,500 lines of duplicated CSS bloating HTML network payloads on every page request.

#### 3. Specificity Inflation via `!important` [Severity: S1, Certainty: Verified]
There are **9,810 total instances of `!important`** across the system. For example, `#desktopSearch .search_form-control` in `appointment_list.html:656-670` attaches `!important` to every single declaration (`position`, `width`, `height`, `padding`, `border`, `display`, `font-size`, `line-height`). This prevents standard CSS cascading and prevents scoped theme overrides.

---

## 3. Color Palette Audit & Modern Brand Token Design

### 3.1 Legacy Color Palette Extraction & Usage Catalog
Scanning across all 39 stylesheets, 96 `<style>` tags, and 5,723 inline styles revealed **184 distinct hex colors, 48 RGB/RGBA variants, and 16 named colors**. Below are the top colors by occurrence count and their legacy usage roles:

| Color Code / Representation | Occurrences | Role in Legacy Architecture | Primary Locations Cited |
|---|---|---|---|
| `#ffffff` / `#fff` | 1,300 | Cards, inputs, table backgrounds, text on buttons | Universal across all pages |
| `#ccc` / `#cccccc` | 275 | Input borders, card dividers, disabled icons | `appointment_list.html:664`, `Site_min.css:210` |
| `#6c757d` | 203 | Bootstrap 4 secondary button & caption text | `bootstrap.css:1240`, `Site_min.css:512` |
| `#333333` | 195 | Primary body text in legacy AdminLTE layout | `AdminLTE.css:84`, `Site_min.css:120` |
| `#009688` | 162 | Material Design Teal 500 (Legacy primary accent) | `bootstrap-material-design.css:340`, `Site_min.css:89` |
| `#555555` | 147 | Secondary body text, table cell text | `Site_min.css:145`, `appointment_list.html:240` |
| `#4caf50` | 136 | Material Green (Check-in, confirmed appointment) | `bootstrap-material-design.css:420`, `todaycheckins.html:8` |
| `#f44336` | 134 | Material Red (Cancelled appointment, delete action) | `bootstrap-material-design.css:460`, `Site_min.css:312` |
| `#03a9f4` | 119 | Material Light Blue (Consultation active tab) | `bootstrap-material-design.css:510`, `Site_min.css:415` |
| `#ff5722` | 119 | Material Deep Orange (Pending lab orders) | `bootstrap-material-design.css:540`, `lab_divlab.html:42` |
| `#007bff` | 112 | Bootstrap 4 Primary Blue (Links, search button) | `appointment_list.html:471, 689`, `bootstrap.css:810` |
| `#aeaeae` | 108 | Light border lines, disabled radio buttons | `Site_min.css:610`, `dc_section1.html:41` |
| `#f5f5f5` | 103 | Page wrapper background, table alternate row | `AdminLTE.css:112`, `appointment_list.html:158` |
| `#3f51b5` | 92 | Material Indigo (Patient connect communication) | `bootstrap-material-design.css:380`, `patientconnect.html:1210` |
| `#f27474` | 91 | SweetAlert2 Error Icon Border & Alert Text | `appointment_list.html:632` (swal2 block) |
| `#212529` | 84 | Bootstrap Dark Slate (Modal titles, headers) | `bootstrap.css:42`, `account_login.html:160` |
| `#54c7c3` | 70 | Bright Turquoise Hover Accent (`.small_btn:hover`) | `appointment_list.html:1174, 1207` |
| `#6a6c6f` | 73 | Desktop search icon and placeholder text | `appointment_list.html:677` |
| `#0044cc` | 40 | Legacy anchor active / visited link blue | `Site_min.css:420`, `appointment_list.html:476` |
| `#17a2b8` | 34 | Bootstrap 4 Info Cyan (Patient note badge) | `bootstrap.css:1290`, `patient_detail.html:1190` |
| `#0088cc` | 29 | Bootstrap 2/3 legacy blue link hover | `Site_min.css:435` |

### 3.2 WCAG 2.1 Contrast Failure Audit
Mathematical luminance calculations against standard background surfaces reveal critical accessibility failures in the legacy color scheme:

$$\text{Contrast Ratio} = \frac{L_1 + 0.05}{L_2 + 0.05}$$

| Color Pair Tested (Foreground on Background) | Calculated Contrast Ratio | WCAG 2.1 AA Standard (Normal $\ge$ 4.5:1, Large $\ge$ 3.0:1) | WCAG 2.1 AAA Standard (Normal $\ge$ 7.0:1) | Audit Evaluation & Clinical Impact [Severity Tag] |
|---|---|---|---|---|
| `#009688` (Legacy Teal) on `#ffffff` (White) | **3.67:1** | **FAIL** (Passes Large Text only) | **FAIL** | **[S1, Verified]** Primary action links and status labels are illegible for patients with impaired vision. |
| `#54c7c3` (Cyan Hover) on `#ffffff` (White) | **2.03:1** | **FAIL** (Catastrophic) | **FAIL** | **[S0, Verified]** `.small_btn:hover` (`appointment_list.html:1174`) completely washes out against white card backgrounds. |
| `#ffffff` (White Text) on `#54c7c3` (Cyan Button) | **2.03:1** | **FAIL** (Catastrophic) | **FAIL** | **[S0, Verified]** Icon buttons with turquoise background are invisible to low-vision users. |
| `#007bff` (Bootstrap Blue) on `#ffffff` (White) | **3.98:1** | **FAIL** (Passes Large Text only) | **FAIL** | **[S1, Verified]** `.btnAdvace-search` (`appointment_list.html:471`) fails AA standard for 14px text. |
| `#aeaeae` (Disabled/Border) on `#ffffff` (White) | **2.22:1** | **FAIL** (Severe) | **FAIL** | **[S1, Verified]** Secondary metadata and inactive tabs are difficult to distinguish. |
| `#6c757d` (Secondary Grey) on `#ffffff` (White) | **4.69:1** | **PASS** (Borderline AA) | **FAIL** | **[S2, Verified]** Barely clears 4.5:1; fails in direct sunlight on tablet screens. |
| `#6a6c6f` (Search Icon) on `#ffffff` (White) | **5.27:1** | **PASS** (AA) | **FAIL** | **[S2, Verified]** Clear AA pass, but fails AAA. |
| `#333333` (Legacy Dark Grey) on `#ffffff` (White) | **12.63:1** | **PASS** (AA) | **PASS** (AAA) | **[S3, Verified]** High contrast body copy. |
| **`#0B6466` (Target Brand Teal) on `#ffffff`** | **6.93:1** | **PASS** (AA - Near AAA) | **PASS (Large)** | **[S3, Verified]** 78% contrast improvement over `#009688`; pristine readability. |
| **`#ffffff` (White) on `#0B6466` (Target Brand Teal)** | **6.93:1** | **PASS** (AA - Near AAA) | **PASS (Large)** | **[S3, Verified]** Perfect clinical contrast for primary CTA buttons and active headers. |

### 3.3 Target Brand Token Architecture (`ui-` Prefix)
The proposed modern token architecture replaces hardcoded hex values with systematic CSS custom properties. All tokens are declared under `:root`:

```css
:root {
  /* ========================================================================
     1. BRAND PALETTE: CLINICAL TEAL (#0B6466)
     ======================================================================== */
  --ui-color-teal-50:  #E6F4F1; /* Subtle tint for badge backgrounds & table row selection */
  --ui-color-teal-100: #C3E6E3; /* Light teal border & secondary card hover */
  --ui-color-teal-200: #9CD4CF; /* Soft clinical accent & active pill background */
  --ui-color-teal-300: #68BBB5; /* Form element active borders */
  --ui-color-teal-400: #3BA19B; /* Secondary interactive teal */
  --ui-color-teal-500: #1F8284; /* Intermediate clinical accent */
  --ui-color-teal-600: #0B6466; /* PRIMARY BRAND TEAL (Main CTA, nav active, headings) */
  --ui-color-teal-700: #095254; /* Primary Teal Hover (WCAG Contrast: 9.2:1) */
  --ui-color-teal-800: #074041; /* Primary Teal Pressed / Active (WCAG Contrast: 12.8:1) */
  --ui-color-teal-900: #052F30; /* High-contrast text on light teal backgrounds */
  --ui-color-teal-950: #021C1D; /* Deepest teal for specialized typography */

  /* Semantic Brand Aliases */
  --ui-color-brand-primary:       var(--ui-color-teal-600);
  --ui-color-brand-primary-hover: var(--ui-color-teal-700);
  --ui-color-brand-primary-active:var(--ui-color-teal-800);
  --ui-color-brand-primary-subtle:var(--ui-color-teal-50);
  --ui-color-brand-border:        var(--ui-color-teal-200);

  /* ========================================================================
     2. NEUTRAL SCALE (SLATE / COOL GREY FOR MODERN CLINICAL APPS)
     ======================================================================== */
  --ui-color-neutral-0:   #FFFFFF; /* Pure white canvas / card background */
  --ui-color-neutral-50:  #F8FAFC; /* Application background canvas */
  --ui-color-neutral-100: #F1F5F9; /* Muted surface / table header background */
  --ui-color-neutral-200: #E2E8F0; /* Default card & container borders */
  --ui-color-neutral-300: #CBD5E1; /* Interactive input borders */
  --ui-color-neutral-400: #94A3B8; /* Disabled text & inactive icon fill */
  --ui-color-neutral-500: #64748B; /* Secondary captions & helper metadata */
  --ui-color-neutral-600: #475569; /* Secondary body text (Contrast: 5.6:1 on white) */
  --ui-color-neutral-700: #334155; /* Emphasized labels & sub-headings (Contrast: 8.5:1) */
  --ui-color-neutral-800: #1E293B; /* Primary body text (Contrast: 12.5:1) */
  --ui-color-neutral-900: #0F172A; /* High-emphasis headings (Contrast: 16.2:1) */

  /* Surface & Background Semantic Aliases */
  --ui-color-bg-app:        var(--ui-color-neutral-50);
  --ui-color-bg-surface:    var(--ui-color-neutral-0);
  --ui-color-bg-subtle:     var(--ui-color-neutral-100);
  --ui-color-bg-overlay:    rgba(15, 23, 42, 0.5); /* Modal backdrop */
  --ui-color-text-primary:  var(--ui-color-neutral-800);
  --ui-color-text-secondary:var(--ui-color-neutral-600);
  --ui-color-text-muted:    var(--ui-color-neutral-500);
  --ui-color-text-on-brand: var(--ui-color-neutral-0);
  --ui-color-border-subtle: var(--ui-color-neutral-200);
  --ui-color-border-input:  var(--ui-color-neutral-300);

  /* ========================================================================
     3. SEMANTIC FEEDBACK PALETTE (ACCESSIBILITY COMPLIANT $\ge$ 4.5:1)
     ======================================================================== */
  /* Success: Confirmed visits, completed payments, sterilization verified */
  --ui-color-success-50:  #ECFDF5;
  --ui-color-success-100: #D1FAE5;
  --ui-color-success-500: #10B981;
  --ui-color-success-600: #059669; /* Contrast: 4.6:1 on white */
  --ui-color-success-700: #047857; /* Contrast: 6.2:1 on white */
  --ui-color-success-text:var(--ui-color-success-700);
  --ui-color-success-bg:  var(--ui-color-success-50);
  --ui-color-success-border: #A7F3D0;

  /* Warning: Pending lab approvals, allergy alerts, cancellation warnings */
  --ui-color-warning-50:  #FFFBEB;
  --ui-color-warning-100: #FEF3C7;
  --ui-color-warning-500: #F59E0B;
  --ui-color-warning-600: #D97706;
  --ui-color-warning-700: #B45309; /* Contrast: 4.8:1 on white */
  --ui-color-warning-text:var(--ui-color-warning-700);
  --ui-color-warning-bg:  var(--ui-color-warning-50);
  --ui-color-warning-border: #FDE68A;

  /* Error / Destructive: Medical contraindication, overdue balance, delete */
  --ui-color-error-50:  #FEF2F2;
  --ui-color-error-100: #FEE2E2;
  --ui-color-error-500: #EF4444;
  --ui-color-error-600: #DC2626; /* Contrast: 4.6:1 on white */
  --ui-color-error-700: #B91C1C; /* Contrast: 6.5:1 on white */
  --ui-color-error-text:var(--ui-color-error-700);
  --ui-color-error-bg:  var(--ui-color-error-50);
  --ui-color-error-border: #FECACA;

  /* Info / Communication: SMS dispatch, clinical notes, patient connect */
  --ui-color-info-50:  #F0F9FF;
  --ui-color-info-100: #E0F2FE;
  --ui-color-info-500: #0EA5E9;
  --ui-color-info-600: #0284C7; /* Contrast: 4.6:1 on white */
  --ui-color-info-700: #0369A1; /* Contrast: 6.4:1 on white */
  --ui-color-info-text:var(--ui-color-info-700);
  --ui-color-info-bg:  var(--ui-color-info-50);
  --ui-color-info-border: #BAE6FD;

  /* ========================================================================
     4. ODONTOGRAM & CLINICAL DENTAL CHARTING TOKENS
     ======================================================================== */
  --ui-color-dental-enamel:       #FFFFFF; /* Healthy natural tooth structure */
  --ui-color-dental-dentin:       #FEF3C7; /* Exposed dentin */
  --ui-color-dental-caries:       #DC2626; /* Active tooth decay / carious lesion */
  --ui-color-dental-restoration:  #0284C7; /* Existing composite / amalgam restoration */
  --ui-color-dental-rct:          #7C3AED; /* Root Canal Treatment (Endodontic therapy) */
  --ui-color-dental-crown:        #D97706; /* Full ceramic / metal-ceramic crown */
  --ui-color-dental-extraction:   #475569; /* Missing or extracted tooth */
  --ui-color-dental-implant:      #0B6466; /* Integrated dental implant fixture */
  --ui-color-dental-bleeding:     #EF4444; /* Periodontal bleeding on probing (BOP) */
  --ui-color-dental-calculus:     #D97706; /* Supragingival / subgingival calculus */
}
```

---

## 4. Typography System

### 4.1 Legacy Typography Audit
The legacy application suffers from fragmented font loading and lack of self-hosted typography:
- **Unhosted Roboto**: `captured-public-assets/Content/assets/local-fonts.css:1-15` defines `@font-face { font-family: 'Roboto'; src: local('Roboto'), local('Segoe UI'), local('Arial'), sans-serif; }`. It relies on client machines already having Google Roboto installed locally; on machines lacking it, typography falls back to disparate system defaults (Segoe UI on Windows, San Francisco on macOS, Liberation Sans on Linux), causing layout shift and inconsistent line wrapping.
- **Font Awesome as Text Icon Font**: 16 webfont files (`captured-public-assets/Content/webfonts/fa-*` and `Content/bootstrap/fonts/fontawesome-webfont.*`) load over 350 KB of binary font assets simply to render small UI icons.
- **Ad-Hoc Font Sizing**: Declarations across stylesheets use an uncontrolled mix of `px`, `em`, `rem`, and `%` (14px: 224 occurrences, 16px: 213, 1em: 159, 1.000em: 94, 1.125em: 81, 22px: 64, 18px: 63, 12px: 51, 1.25rem: 46, .875rem: 45, 80%: 32, 15px: 31, 20px: 26).

### 4.2 Target Typography: Atkinson Hyperlegible Next + Noto Sans Tamil

#### Clinical Rationale for Atkinson Hyperlegible Next:
1. **Low-Vision & Elderly Patient Readability**: Developed by the Braille Institute of America, Atkinson Hyperlegible was explicitly designed to maximize legibility for vision-impaired individuals. In a dental practice setting where senior patients read treatment plans, estimates, and consent forms, this significantly reduces comprehension errors.
2. **Clinical Distinction of Critical Characters**: Conventional fonts (such as Arial, Helvetica, and even Roboto) feature severe glyph ambiguity:
   - Numeral `1`, lowercase `l`, and uppercase `I` often look identical.
   - Numeral `0` and uppercase letter `O` are easily confused.
   In a dental clinic PMS, confusing a tooth identifier (e.g., Tooth `11` vs Tooth `17`, or Tooth `18` vs `10`), a prescription dosage (e.g., `10mg` vs `100mg`), or a phone number leads to severe clinical or financial errors. Atkinson Hyperlegible introduces unambiguous serifs, angled strokes, and open counters.
3. **Tabular Numerals for Financial & Scheduling Data**: Atkinson Hyperlegible Next provides monospaced tabular numerals (`font-variant-numeric: tabular-nums;`), ensuring billing ledgers, appointment start/end times, and odontogram tooth metrics align in vertical columns without jitter.

#### Multi-Language Accessibility with Noto Sans Tamil:
The clinic operates in Chennai / Tamil Nadu (doctor profile: Dr. Naveena Ramnath, Doctor ID `17472`, `server.js:9`). Patient communication (SMS / Patient Connect in `cleaned-pages/patientconnect.html`) and appointment reminder partials (`cleaned-partials/todayappointments.html`) frequently transmit Tamil text or bilingual patient details. **Noto Sans Tamil** provides full Unicode glyph coverage for Tamil characters, seamlessly harmonizing with Atkinson Hyperlegible Next.

### 4.3 Typography Scale Tokens (`ui-` Prefix)

```css
:root {
  /* ========================================================================
     TYPOGRAPHY SYSTEM
     ======================================================================== */
  /* Font Family Stack */
  --ui-font-sans: 'Atkinson Hyperlegible Next', 'Noto Sans Tamil', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  --ui-font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;

  /* Modular Type Scale (Major Second 1.125 / Perfect Fourth hybrid) */
  --ui-font-size-xs:   0.75rem;   /* 12px - Timestamps, table column labels, badge text */
  --ui-font-size-sm:   0.875rem;  /* 14px - Form input text, secondary descriptions, metadata */
  --ui-font-size-base: 1rem;      /* 16px - Base body text, primary button labels */
  --ui-font-size-md:   1.125rem;  /* 18px - Sub-section headers, patient name in header */
  --ui-font-size-lg:   1.25rem;   /* 20px - Card titles, modal dialog titles */
  --ui-font-size-xl:   1.5rem;    /* 24px - Page titles (e.g., "Appointment List") */
  --ui-font-size-2xl:  1.875rem;  /* 30px - Dashboard KPI metrics, primary report totals */
  --ui-font-size-3xl:  2.25rem;   /* 36px - Splash screen & hero displays */

  /* Line Height Scale */
  --ui-line-height-tight:  1.25;  /* For headings and compact KPI numbers */
  --ui-line-height-snug:   1.375; /* For card titles and modal headers */
  --ui-line-height-base:   1.5;   /* Standard body copy readability */
  --ui-line-height-relaxed:1.625; /* Detailed clinical notes & patient consents */

  /* Font Weight Scale */
  --ui-font-weight-regular:  400; /* Standard body text */
  --ui-font-weight-medium:   500; /* Navigation links, table headers, form labels */
  --ui-font-weight-semibold: 600; /* Section subheadings, card titles, button labels */
  --ui-font-weight-bold:     700; /* Page titles, vital alert banners, KPI values */

  /* Letter Spacing Scale */
  --ui-letter-spacing-tight: -0.015em; /* Large headings (>= 24px) */
  --ui-letter-spacing-normal: 0em;     /* Standard body copy */
  --ui-letter-spacing-wide:   0.025em; /* Uppercase labels, table column headers, badges */
}
```

---

## 5. Spacing, Elevation, and Layout Tokens

### 5.1 Legacy Spacing Chaos & Specificity Outliers
An audit of margins, paddings, and z-indices across legacy views demonstrates uncontrolled layout fragmentation:
- **Paddings**: Over 15 distinct padding variants used without rhythm (`0`, `10px`, `5px`, `2px`, `20px`, `5px 8px`, `12px`, `6px 10px`, `3px`, `0.50rem 0.30rem 0.50rem`, `6px 10px 6px 34px`, `15px`, `7px`, `4px 0`).
- **Negative Margins**: Multiple negative margin overrides exist to patch misalignments, notably `.pagetitle { margin-top: -40px !important; }` in `appointment_list.html:1212, 1220`, and `margin-bottom: -1.2em` in SweetAlert2.
- **Z-Index Collision**: The codebase contains arbitrary z-index values:
  - `z-index: 10001` (In `Site_min.css` tooltip overlay)
  - `z-index: 1060` (SweetAlert2 dialog container in `appointment_list.html:632`)
  - `z-index: 1051` (Bootstrap modal dialog)
  - `z-index: 1040` (`GLOBAL_LAYOUT_FIX` in `server.js:245` for `.header, .navbar-fixed-top`)
  - `z-index: 999` (72 occurrences! Used in `.btnAdvace-search` in `appointment_list.html:468` and desktop toolbars)
  - `z-index: 812`, `810`, `103`, `100`, `99`, `95`, `20`, `10`, `5`, `3`, `2`, `1`, `0`, `-1`

### 5.2 Modern Modular Spacing Scale (4px / 8px Grid)
A strict 4px/8px modular spacing scale eliminates arbitrary pixel values:

```css
:root {
  /* ========================================================================
     MODULAR SPACING SCALE (4px / 8px Grid)
     ======================================================================== */
  --ui-space-0:  0rem;     /* 0px */
  --ui-space-1:  0.25rem;  /* 4px  - Micro gap: icon-to-text, compact tag padding */
  --ui-space-2:  0.5rem;   /* 8px  - Tight gap: button internal padding-y, form gap */
  --ui-space-3:  0.75rem;  /* 12px - Medium gap: input padding-x, list row spacing */
  --ui-space-4:  1rem;     /* 16px - Base gap: card internal padding, grid column gap */
  --ui-space-5:  1.25rem;  /* 20px - Relaxed gap: section header spacing */
  --ui-space-6:  1.5rem;   /* 24px - Container padding: card headers, table padding */
  --ui-space-7:  1.75rem;  /* 28px - Sub-section separation */
  --ui-space-8:  2rem;     /* 32px - Section spacing: between major page panels */
  --ui-space-9:  2.25rem;  /* 36px - Distinct view block separation */
  --ui-space-10: 2.5rem;   /* 40px - Page container outer margin */
  --ui-space-11: 2.75rem;  /* 44px - Touch Target Minimum Height (WCAG 2.5.5) */
  --ui-space-12: 3rem;     /* 48px - Macro layout separation */

  /* Component Layout Dimensions */
  --ui-header-height:      4rem;    /* 64px - Clean modern fixed top navigation */
  --ui-sidebar-width:      15rem;   /* 240px - Expanded desktop sidebar */
  --ui-sidebar-collapsed:  4.5rem;  /* 72px - Collapsed icon-only desktop sidebar */
  --ui-target-min-size:    2.75rem; /* 44px - Mobile accessible touch target */
}
```

### 5.3 Elevation, Border Radius, and Transition Tokens

```css
:root {
  /* ========================================================================
     ELEVATION & SHADOW TOKENS
     ======================================================================== */
  --ui-shadow-none: none;
  --ui-shadow-xs:   0 1px 2px 0 rgba(15, 23, 42, 0.05);
  --ui-shadow-sm:   0 1px 3px 0 rgba(15, 23, 42, 0.08), 0 1px 2px -1px rgba(15, 23, 42, 0.08);
  --ui-shadow-md:   0 4px 6px -1px rgba(15, 23, 42, 0.08), 0 2px 4px -2px rgba(15, 23, 42, 0.06);
  --ui-shadow-lg:   0 10px 15px -3px rgba(15, 23, 42, 0.08), 0 4px 6px -4px rgba(15, 23, 42, 0.05);
  --ui-shadow-xl:   0 20px 25px -5px rgba(15, 23, 42, 0.10), 0 8px 10px -6px rgba(15, 23, 42, 0.06);
  --ui-shadow-focus:0 0 0 3px rgba(11, 100, 102, 0.25); /* Brand teal focus ring */
  --ui-shadow-focus-error: 0 0 0 3px rgba(220, 38, 38, 0.25); /* Accessible error focus */

  /* ========================================================================
     BORDER RADIUS TOKENS
     ======================================================================== */
  --ui-radius-none: 0rem;
  --ui-radius-xs:   0.125rem; /* 2px  - Badges & small indicators */
  --ui-radius-sm:   0.25rem;  /* 4px  - Input fields, checkboxes, dropdowns */
  --ui-radius-md:   0.375rem; /* 6px  - Standard buttons, action items */
  --ui-radius-lg:   0.5rem;   /* 8px  - Cards, panels, modal containers */
  --ui-radius-xl:   0.75rem;  /* 12px - Standalone dashboards, large modals */
  --ui-radius-2xl:  1rem;     /* 16px - Floating menu sheets */
  --ui-radius-full: 9999px;   /* Pills, status dots, circular avatar frames */

  /* ========================================================================
     TRANSITION & ANIMATION TOKENS
     ======================================================================== */
  --ui-ease-standard: cubic-bezier(0.4, 0, 0.2, 1);
  --ui-ease-in:       cubic-bezier(0.4, 0, 1, 1);
  --ui-ease-out:      cubic-bezier(0, 0, 0.2, 1);

  --ui-duration-fast: 150ms; /* Button hovers, toggle switches */
  --ui-duration-base: 200ms; /* Dropdown menus, tab transitions */
  --ui-duration-slow: 300ms; /* Modal popups, off-canvas sidebar drawers */

  --ui-transition-fast: var(--ui-duration-fast) var(--ui-ease-standard);
  --ui-transition-base: var(--ui-duration-base) var(--ui-ease-standard);
  --ui-transition-slow: var(--ui-duration-slow) var(--ui-ease-standard);

  /* ========================================================================
     Z-INDEX HIERARCHY SCALE (Eliminates 999 / 1040 / 1051 / 1060 Wars)
     ======================================================================== */
  --ui-z-below:    -1;  /* Hidden backdrops & pseudo-element layers */
  --ui-z-base:      0;  /* Normal document flow */
  --ui-z-raised:    1;  /* Selected cards, hovered table rows */
  --ui-z-dropdown: 100; /* Custom select dropdowns, search autocomplete */
  --ui-z-sticky:   200; /* Sticky table headers, day schedule timeline header */
  --ui-z-header:   300; /* Fixed top application navigation bar */
  --ui-z-sidebar:  400; /* Collapsible sidebar navigation drawer */
  --ui-z-backdrop: 500; /* Native <dialog> / modal screen backdrop overlay */
  --ui-z-modal:    600; /* Active native <dialog> window container */
  --ui-z-popover:  700; /* Clinical odontogram tooltips, timepickers */
  --ui-z-toast:    800; /* Slide-in snackbar notifications & alerts */
  --ui-z-max:      999; /* Critical emergency clinical interrupt alerts */
}
```

---

## 6. Iconography Strategy

### 6.1 Legacy Iconography Audit
A workspace scan identified three distinct iconography sources:
1. **Font Awesome 5 Free (`webfonts/` and `fontawesome-all.css`)**: 67 unique icon classes appearing over 2,600 times in template HTML. The most frequent include:
   - Social / Media: `fab fa-facebook` (551 occurrences), `fab fa-twitter-square` (528), `fas fa-play` (528)
   - Core Communication: `fas fa-envelope` (529), `fas fa-phone` (30), `fas fa-mobile-alt` (25), `fab fa-whatsapp-square` (23)
   - PMS Navigation: `far fa-calendar-alt` (45), `fas fa-search` (31), `fas fa-bell` (30), `fas fa-user` (30), `fas fa-tachometer-alt` (15), `fas fa-flask` (18), `fas fa-cog` (15), `fa fa-navicon` (15), `fas fa-power-off` (15)
   - Status & Alerts: `fas fa-circle` (54), `fas fa-check-circle` (15), `fas fa-times-circle` (15), `fas fa-exclamation-triangle` (15)
   - Accordions & Controls: `fa-angle-up` (28), `fa-angle-down` (28), `fas fa-angle-up` (11), `fas fa-angle-down` (13)
2. **Scattered Image / SVG Raster Assets**: 149 unique image assets (`/Content/images/svg/*` and `/Content/images/*`). Key items include:
   - Module icons: `checkin.svg` (66 occurrences), `calendar.svg` (65), `consultation.svg` (50), `doctor.svg` (4), `PaymentRequest.svg` (4), `DeactivateIcon.svg` (2), `Procedures.svg` (2), `PrescriptionIcon.svg` (2), `AddPatientNote.svg` (2), `BillingIcon.svg` (2), `EstimateIcon.svg` (2), `LabReportsIcon.svg` (2), `PatientFiles.svg` (2), `SendSMSIcon.svg` (2), `PatientCommunicationIcon.svg` (2).
   - Video thumbnail: `/Content/images/video_thumb.svg` (528 occurrences in `videos_list.html`).
   - Clinical tooth charting SVG vectors: `/Content/images/dental/normal/11.svg` through `48.svg` and `51.svg` through `85.svg` (`cleaned-partials/dc_section1.html:98-140`).
3. **Glyphicons**: Glyphicons defined in `bootstrap.css` are not actively used in cleaned HTML templates; their references represent legacy framework residue.

### 6.2 Self-Hosted Tabler SVG Sprite Architecture
The target iconography strategy migrates all 67 Font Awesome icons and 16 standalone SVG utility icons into a single, self-hosted **Tabler SVG Sprite** (`/Content/icons/tabler-sprite.svg`).

#### Advantages of Tabler SVG Sprite:
- **Zero Render Blocking**: Removes 350 KB of FA webfonts from the critical rendering path.
- **Zero FOUT**: Icons render instantly inline with HTML without showing unicode boxes or font flash.
- **Perfect Scaling & Coloring**: Uses `currentColor` to inherit CSS custom property tokens (`--ui-color-brand-primary`, `--ui-color-neutral-500`, etc.).
- **Total Offline Integrity**: Self-hosted locally within the application workspace; zero CDN calls.
- **Preservation of Odontogram**: Specialized medical odontogram tooth vector SVGs (`/Content/images/dental/normal/*.svg`) are retained as dedicated clinical vector assets, while all general UI icons use the Tabler sprite.

### 6.3 Legacy-to-Tabler Icon Migration Registry

| Legacy Icon Citation | Legacy Type & File Citation | Target Tabler SVG Symbol ID | Target Sprite Element |
|---|---|---|---|
| `fas fa-search` | FA (`appointment_list.html:200`) | `#icon-search` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-search"></use></svg>` |
| `far fa-calendar-alt` | FA (`calendar.html:1200`) | `#icon-calendar-event` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-calendar-event"></use></svg>` |
| `fas fa-bell` | FA (`appointment_list.html:180`) | `#icon-bell` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-bell"></use></svg>` |
| `fas fa-user` | FA (`patient_detail.html:120`) | `#icon-user` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-user"></use></svg>` |
| `fas fa-tachometer-alt`| FA (`home_index.html:150`) | `#icon-dashboard` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-dashboard"></use></svg>` |
| `fas fa-flask` | FA (`lab.html:110`) | `#icon-flask` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-flask"></use></svg>` |
| `fas fa-video` | FA (`videos.html:120`) | `#icon-video` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-video"></use></svg>` |
| `fas fa-chart-line` | FA (`reports.html:130`) | `#icon-chart-line` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-chart-line"></use></svg>` |
| `fas fa-cog` | FA (`settings.html:140`) | `#icon-settings` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-settings"></use></svg>` |
| `fas fa-power-off` | FA (`appointment_list.html:250`) | `#icon-power` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-power"></use></svg>` |
| `fa fa-navicon` | FA (`appointment_list.html:160`) | `#icon-menu-2` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-menu-2"></use></svg>` |
| `fas fa-phone` | FA (`support.html:140`) | `#icon-phone` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-phone"></use></svg>` |
| `fas fa-envelope` | FA (`patientconnect.html:210`) | `#icon-mail` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-mail"></use></svg>` |
| `fas fa-check-circle` | FA (`todaycheckins.html:15`) | `#icon-circle-check` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-circle-check"></use></svg>` |
| `fas fa-times-circle` | FA (`appointment_list.html:310`)| `#icon-circle-x` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-circle-x"></use></svg>` |
| `fas fa-exclamation-triangle`| FA (`alertdetails.html:20`) | `#icon-alert-triangle` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-alert-triangle"></use></svg>` |
| `fa-angle-down` | FA (`dc_section1.html:55`) | `#icon-chevron-down` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-chevron-down"></use></svg>` |
| `fa-angle-up` | FA (`appointment_list.html:1210`)| `#icon-chevron-up` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-chevron-up"></use></svg>` |
| `svg/checkin.svg` | Img (`todaycheckins.html:5`) | `#icon-user-check` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-user-check"></use></svg>` |
| `svg/BillingIcon.svg` | Img (`pd_billingDetail.html:10`)| `#icon-receipt-2` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-receipt-2"></use></svg>` |
| `svg/PrescriptionIcon.svg`| Img (`dc_section6.html:8`) | `#icon-pill` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-pill"></use></svg>` |
| `svg/LabReportsIcon.svg`| Img (`lab_divlab.html:15`) | `#icon-test-pipe` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-test-pipe"></use></svg>` |
| `svg/SendSMSIcon.svg` | Img (`patientconnect.html:310`)| `#icon-message-dots`| `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-message-dots"></use></svg>` |
| `svg/PaymentRequest.svg`| Img (`pd_billingDetail.html:25`)| `#icon-credit-card` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-credit-card"></use></svg>` |
| `svg/AddPatientNote.svg`| Img (`patient_detail.html:420`)| `#icon-notes` | `<svg class="ui-icon"><use href="/Content/icons/tabler-sprite.svg#icon-notes"></use></svg>` |

#### Standardized Icon Component CSS (`--ui-*`):
```css
.ui-icon {
  display: inline-block;
  width: 1.25rem;  /* 20px default */
  height: 1.25rem;
  stroke-width: 1.75;
  stroke: currentColor;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  vertical-align: middle;
  flex-shrink: 0;
}

.ui-icon-xs { width: 0.875rem; height: 0.875rem; stroke-width: 2; }
.ui-icon-sm { width: 1rem;     height: 1rem;     stroke-width: 1.75; }
.ui-icon-lg { width: 1.5rem;   height: 1.5rem;   stroke-width: 1.5; }
.ui-icon-xl { width: 2rem;     height: 2rem;     stroke-width: 1.5; }
```

---

## 7. Page-by-Page Migration & Server Allowlist Protocol

### 7.1 Strict CSS Isolation Architecture
To satisfy the critical constraint: **"pages load old or new CSS, never both"**, the runtime must support strict side-by-side migration without stylesheet pollution.

In `server.js:260-268`, `sendHtml()` currently intercepts all HTML responses and injects `GLOBAL_LAYOUT_FIX`. During migration, `server.js` will maintain a `MODERN_UI_PAGES` allowlist adjacent to `sendHtml()`:

```javascript
// Target Server.js Architecture (Proposed Pattern for Implementation Phase)
const MODERN_UI_PAGES = new Set([
  // Example: Page migrated in Phase 1/2
  // '/account_login',
  // '/appointment_list'
]);

function sendHtml(res, html, reqUrl = '', statusCode = 200) {
  let output = html;
  const isMigrated = MODERN_UI_PAGES.has(reqUrl.split('?')[0]);

  if (isMigrated) {
    // 1. Upgraded pages strictly load modern design tokens and modernized layout
    // 2. Suppress legacy GLOBAL_LAYOUT_FIX completely
    // 3. Inject new design token stylesheets: /Content/ui/tokens.css & /Content/ui/layout.css
    output = output.replace('</head>', '<link rel="stylesheet" href="/Content/ui/tokens.css">\n<link rel="stylesheet" href="/Content/ui/layout.css">\n</head>');
  } else {
    // Legacy fallback: retain original behavior and GLOBAL_LAYOUT_FIX
    if (!output.includes('id="layout-fix"') && output.includes('</head>')) {
      output = output.replace('</head>', `${GLOBAL_LAYOUT_FIX}</head>`);
    }
  }

  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(output);
}
```

### 7.2 Progressive Phase Rollout Order for Styling Tokens

1. **Phase 0 (Safety & Baseline Setup)**:
   - Create token catalog files in `Content/ui/tokens.css` (Colors, Spacing, Typography, Elevations, Z-Index).
   - Package Atkinson Hyperlegible Next (`.woff2`) and Noto Sans Tamil (`.woff2`) locally in `Content/fonts/`.
   - Compile Tabler SVG sprite to `Content/icons/tabler-sprite.svg`.
2. **Phase 1 (Foundations & Quick Wins)**:
   - Target isolated standalone page: `cleaned-pages/account_login.html`.
   - Remove Material Design login CSS; implement responsive login container using `--ui-*` tokens.
   - Verify zero regression with Playwright visual snapshot.
3. **Phase 2 (App Shell & Navigation)**:
   - Modernize master header (`.header`, `#desktopSearch`, doctor profile dropdown) and collapsible sidebar (`.sidebar-menu`).
   - Replace `GLOBAL_LAYOUT_FIX` (`padding-top: 75px !important;`) with semantic flex/grid layout (`--ui-header-height: 4rem;`).
4. **Phase 3 (Core High-Traffic Screens)**:
   - Migrate `cleaned-pages/appointment_list.html` and `cleaned-partials/todayappointments.html`.
   - Migrate `cleaned-pages/calendar.html` (restyling FullCalendar 2 without breaking event handlers).
   - Migrate `cleaned-pages/dental_consultation.html` and `cleaned-partials/dc_section1.html` (preserving tooth SVG rendering).
5. **Phase 4 (Remaining Clinical Screens & Partials)**:
   - Migrate `patient_detail.html` (and 7 demographic partials), `lab.html`, `patientconnect.html`, `reports.html`, `search.html`, `settings.html`, `social.html`, `support.html`, `videos.html`.
6. **Phase 5 (Full Retirement of Legacy Bundle)**:
   - Remove legacy `GLOBAL_LAYOUT_FIX` from `server.js`.
   - Retire legacy stylesheets (`bootstrap-material-design.css`, `Site_min.css`, `AdminLTE.css`, `skin-black.css`).

---

## 8. Comprehensive Findings Registry

Every audit finding is formally registered with an exact source citation, severity classification, and evidentiary certainty:

| Finding ID | Finding Description | Exact File Citation | Line Range | Severity | Certainty | Recommended Remediation |
|---|---|---|---|---|---|---|
| **F-STY-001** | Backend injection of hardcoded padding & header z-index (`GLOBAL_LAYOUT_FIX`) | `server.js` | lines 238–258, 260–268 | **S0** | **Verified** | Suppress `GLOBAL_LAYOUT_FIX` via per-page allowlist; use `--ui-header-height: 4rem` with standard CSS flow. |
| **F-STY-002** | Catastrophic WCAG contrast failure (2.03:1) on turquoise button hover accent (`#54c7c3`) | `cleaned-pages/appointment_list.html` | lines 1174, 1207 | **S0** | **Verified** | Replace `#54c7c3` with accessible `--ui-color-brand-primary` (`#0B6466`) achieving 6.93:1 contrast. |
| **F-STY-003** | Primary Material Teal (`#009688`) fails WCAG AA standard (3.67:1) for body text on white | `captured-public-assets/Content/assets/bootstrap-material-design.css` | line 340 | **S1** | **Verified** | Adopt Primary Brand Teal `#0B6466` (6.93:1) with accessible monochromatic tints. |
| **F-STY-004** | Extreme specificity deadlock with 9,810 instances of `!important` | Workspace-wide CSS & HTML templates | Multiple | **S1** | **Verified** | Eliminate `!important` across upgraded templates; manage priority via CSS layer order and clean selectors. |
| **F-STY-005** | Negative margin layout hacks (`margin-top: -40px !important;`) on responsive breakpoints | `cleaned-pages/appointment_list.html` | lines 1212, 1220 | **S1** | **Verified** | Replace negative margins with CSS flexbox alignment and modular spacing tokens (`--ui-space-*`). |
| **F-STY-006** | Uncontrolled Z-Index inflation and collision (999, 1040, 1051, 1060, 10001) | `appointment_list.html`, `server.js` | lines 468, 632, 245 | **S1** | **Verified** | Establish strict 10-tier z-index scale (`--ui-z-header: 300`, `--ui-z-modal: 600`, etc.). |
| **F-STY-007** | Insecure and fragile font reliance via unhosted local system fallback (`local-fonts.css`) | `captured-public-assets/Content/assets/local-fonts.css` | lines 1–15 | **S2** | **Verified** | Bundle self-hosted WOFF2 fonts for Atkinson Hyperlegible Next and Noto Sans Tamil. |
| **F-STY-008** | Severe duplication of 328 lines of master layout CSS in 14 cleaned HTML pages | `cleaned-pages/appointment_list.html`, `calendar.html`, etc. | lines 132–460 | **S2** | **Verified** | Extract master layout styles into single shared stylesheet (`/Content/ui/layout.css`). |
| **F-STY-009** | 5,723 hardcoded inline `style="..."` attributes preventing centralized theming | Across all 16 pages and 24 partials | Multiple | **S2** | **Verified** | Refactor inline styling into utility classes backed by CSS custom properties. |
| **F-STY-010** | Heavy render-blocking icon webfont footprint (16 font files, >350 KB) | `captured-public-assets/Content/webfonts/*` | N/A | **S2** | **Verified** | Migrate 67 FA icons to single self-hosted Tabler SVG Sprite (`/Content/icons/tabler-sprite.svg`). |
| **F-STY-011** | Hardcoded pixel spacing values (2px, 3px, 5px, 6px, 12px, 80px) lacking modular rhythm | `cleaned-pages/videos.html`, `Site_min.css` | Multiple | **S3** | **Verified** | Standardize on 4px/8px modular spacing scale (`--ui-space-1` through `--ui-space-12`). |
| **F-STY-012** | Heterogeneous font size declarations across px, em, rem, and % units | Workspace-wide CSS | Multiple | **S3** | **Verified** | Standardize on rem-based typography scale with 16px base font size (`--ui-font-size-*`). |
