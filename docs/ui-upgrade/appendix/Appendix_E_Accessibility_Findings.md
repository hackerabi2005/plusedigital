# Appendix E: Complete Accessibility Audit & WCAG 2.1/2.2 AA Findings Catalog
**Pulse Dental Practice Management System (`mydigitalclinic.net` Reconstructed Baseline)**
**Project Scope**: UI Upgrade Planning & Modernization Documentation
**Status**: Authoritative Verified Baseline

---

## 1. Accessibility Audit Summary & Baseline Metrics

A forensic accessibility audit of the legacy Pulse Dental Practice Management System was conducted across all 16 primary full-page views (`cleaned-pages/`) and 24 modular partial views (`cleaned-partials/`). The audit synthesized static AST analysis across 40 HTML template files with live browser DOM and computed-style evaluation via Playwright Chromium on `http://localhost:3000`.

### Quantitative Defect Breakdown:
- **Total Discrete Static Defects Cataloged**: **2,345 violations**.
  - **S0 (Critical Blocker)**: **254 violations** (Odontogram dental chart 100% inaccessible to screen readers and keyboard users; interactive EMR patient record spans un-keyboardable; form controls completely unlabelled).
  - **S1 (Major WCAG AA Failure)**: **1,831 violations** (Missing main landmarks across 16/16 pages; missing skip-to-content bypass links across 16/16 pages; missing `<h1>` headings across 15/16 pages; viewport pinch-to-zoom disabled on 15/16 pages; 1,033 images missing `alt`; 500 icon-only links without accessible names; color contrast failures in `.bg-aqua` and notification timestamps).
  - **S2 (Moderate Navigational Defect)**: **260 violations** (206 anchor tags used as buttons without `role="button"`; 54 skipped heading levels).
  - **S3 (Minor Usability / Advisory)**: Styling inconsistencies and non-standard spacing.
- **Focus Indicator Failures**: **100% of tested interactive elements** across all 16 live pages exhibited missing `:focus-visible` styling (`outline: none` or `outline-width: 0px` with no compensating box shadow).
- **Landmark Compliance**: **0% (0 of 16 pages)** provide a `<main>` semantic landmark.
- **Heading Outline Compliance**: **6.25% (1 of 16 pages)** provide a top-level `<h1>` heading.

---

## 2. Findings by Accessibility Domain

### 2.1 Domain 1: Color Contrast & Visual Presentation (SC 1.4.3, SC 1.4.11, SC 1.4.1)

#### Defect 1.1: Brand Aqua (`.bg-aqua`) Contrast Failure [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.4.3 Contrast (Minimum) (Level AA)
- **Citations**: `cleaned-pages/home_index.html:204-206`, `appointment_list.html:204-206`, and 13 other pages.
- **Measured Values**: `#54c7c3` background with `#ffffff` text yields **1.94:1 contrast** (Required: $\ge 4.5:1$ for regular text, $\ge 3.0:1$ for large text).
- **Remediation**: Replace `#54c7c3` with `--ui-color-brand-primary` (`#0B6466`), achieving **6.93:1 contrast** (Passes WCAG AA and WCAG AAA).

#### Defect 1.2: Notification Timestamps Contrast Failure [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.4.3 Contrast (Minimum) (Level AA)
- **Citations**: `cleaned-partials/alertdetails.html:20, 39, 58, 77, 96`.
- **Measured Values**: Text color `#aeaeae` on white background yields **2.19:1 contrast**.
- **Remediation**: Replace `#aeaeae` with `--ui-color-text-muted` (`#64748B`), achieving **4.55:1 contrast**.

#### Defect 1.3: Dark Sidebar Navigation Icon Contrast [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.4.11 Non-text Contrast (Level AA)
- **Citations**: `cleaned-pages/home_index.html:568` (`fill="#6a6c6f"` on `#222d32` background).
- **Measured Values**: Contrast ratio of **2.73:1** (Fails 3.0:1 Non-text Contrast minimum).
- **Remediation**: Replace with `--ui-sidebar-icon` (`#D9D9D9`), achieving **8.1:1 contrast**.

#### Defect 1.4: Dental Chart Pathology Color Exclusivity [Severity: S0, Certainty: Verified]
- **WCAG SC**: 1.4.1 Use of Color (Level A)
- **Citations**: `cleaned-partials/dc_section1.html:96-160, 684-700`.
- **Observation**: SVG tooth color filters in `server.js:51` convey clinical conditions (Caries, Fracture, Missing, Root Canal) exclusively through color changes without geometric patterns, text, or ARIA announcements.
- **Remediation**: Pair color overlays with tactile SVG hatching/badges and explicit `aria-label` text (e.g. `aria-label="Tooth 18 - Caries Detected"`).

---

### 2.2 Domain 2: Non-Text Content & Clinical Imagery (SC 1.1.1, SC 2.4.4, SC 4.1.2)

#### Defect 2.1: 52 Odontogram SVG Teeth Missing Alt & Accessible Roles [Severity: S0, Certainty: Verified]
- **WCAG SC**: 1.1.1 Non-text Content, 4.1.2 Name, Role, Value (Level A)
- **Citations**: `cleaned-partials/dc_section1.html:96-160` (Upper quadrant), `172-236` (Lower quadrant), `251-360` (Pediatric chart), `379-640` (Combined chart).
- **Observation**:
  ```html
  <span id="18" class="tooth">
      <span class="infoIconUpper opacityNone" id="N18"></span>
      <img src="/Content/images/dental/normal/18.svg" class="upper">
  </span>
  ```
  The `<img>` tag has no `alt` attribute. The container has no `role`, no `tabindex`, no `aria-label`, and no `aria-pressed`. Screen readers voice `/Content/images/dental/normal/18.svg` or skip entirely.
- **Remediation**: Convert each tooth container into an accessible `<button type="button" class="ui-tooth-button" data-fdi="18" aria-label="Tooth 18 - Maxillary Right Third Molar - Healthy" aria-pressed="false" tabindex="0">` with an embedded SVG.

#### Defect 2.2: Application Header Logos Missing Descriptive Alt Text [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.1.1 Non-text Content (Level A)
- **Citations**: `cleaned-pages/home_index.html:646, 655` (and across all 16 pages).
- **Observation**: `<img src="/Content/images/Pulse-logo-resize-1.png" id="desktopLogo">` has no `alt` attribute.
- **Remediation**: Add `alt="Pulse Dental PMS - Dashboard Home"`.

#### Defect 2.3: Analytics Canvas Lacks Fallback Data Table [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.1.1 Non-text Content (Level A)
- **Citations**: `cleaned-pages/home_index.html:1364` (`#chartDiv3`).
- **Observation**: Visual bar chart has zero accessible textual alternative for screen reader users.
- **Remediation**: Render an accessible, visually hidden `<table>` alongside the Chart.js canvas with 15-day consultation, appointment, and new patient counts.

---

### 2.3 Domain 3: Form Controls & Programmatic Labeling (SC 1.3.1, SC 3.3.2, SC 4.1.2)

#### Defect 3.1: Global & Mobile Patient Search Inputs Without Labels [Severity: S0, Certainty: Verified]
- **WCAG SC**: 1.3.1 Info and Relationships, 3.3.2 Labels or Instructions (Level A)
- **Citations**: `cleaned-pages/home_index.html:668`, `appointment_list.html:823, 927`, and across all 16 pages.
- **Observation**: Input relies exclusively on `placeholder="Search Name, Mobile Number, File Number"`. No `<label>` or `aria-label` exists.
- **Remediation**: Add explicit `<label for="globalSearch" class="sr-only">Search Patients by Name, Mobile Number, or File Number</label>`.

#### Defect 3.2: Orphan Form Controls in Modal Dialogs [Severity: S0, Certainty: Verified]
- **WCAG SC**: 1.3.1 Info and Relationships (Level A)
- **Citations**:
  - `cleaned-partials/getdoctor.html:3-5`: `<label>Doctor Name</label>` has no `for` attribute; `<select id="doctorName1">` has no label binding.
  - `cleaned-partials/todayappointments.html:32, 41`: `<select id="selectreason">` and `<input id="reason">` in cancellation modal lack labels.
  - `cleaned-partials/report_patient.html:27, 39, 57`: Dropdowns lack `for` / `id` bindings.
- **Remediation**: Ensure every `<input>` and `<select>` is explicitly paired with a `<label for="...">` or `aria-label`.

#### Defect 3.3: Authentication Validation Errors Not Linked via ARIA [Severity: S1, Certainty: Verified]
- **WCAG SC**: 3.3.1 Error Identification, 4.1.3 Status Messages (Level AA)
- **Citations**: `cleaned-pages/account_login.html:548-557`.
- **Observation**: Validation error message `<span class="field-validation-valid text-danger">` is not linked to `#UserName` via `aria-describedby`, and failed inputs lack `aria-invalid="true"`.
- **Remediation**: Bind error spans via `aria-describedby="UserName-error"` and set `aria-invalid="true"` dynamically on validation failure.

---

### 2.4 Domain 4: Semantic Landmarks & Document Outline (SC 1.3.1, SC 2.4.1, SC 2.4.6)

#### Defect 4.1: Complete Absence of `<main>` Landmark Element [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.3.1 Info and Relationships, 2.4.1 Bypass Blocks (Level A)
- **Citations**: Full codebase grep across `cleaned-pages/` and `cleaned-partials/` returned **0 occurrences of `<main>`**. All 16 pages use generic `<div class="content-wrapper">`.
- **Remediation**: Wrap primary workspace in `<main id="main-content" class="ui-main-content" role="main" tabindex="-1">`.

#### Defect 4.2: Missing "Skip to Main Content" Bypass Links [Severity: S1, Certainty: Verified]
- **WCAG SC**: 2.4.1 Bypass Blocks (Level A)
- **Citations**: Missing across all 16 primary application pages.
- **Observation**: Keyboard users must press Tab over 35 times through header navigation links on every screen load.
- **Remediation**: Insert `<a href="#main-content" class="ui-skip-link">Skip to main content</a>` as the first focusable element inside `<body>`.

#### Defect 4.3: Missing Top-Level `<h1>` Headings on 15 of 16 Pages [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.3.1 Info and Relationships, 2.4.6 Headings and Labels (Level AA)
- **Citations**: Only `account_login.html:547` contains `<h1>`. The remaining 15 pages contain **zero `<h1>` elements**.
- **Remediation**: Insert a semantic `<h1 class="ui-page-title">` into the header of every primary view.

#### Defect 4.4: Skipped Heading Levels [Severity: S2, Certainty: Verified]
- **WCAG SC**: 1.3.1 Info and Relationships (Level A)
- **Citations**: `cleaned-pages/videos.html:1303-3643` (300+ titles jumping directly to `<h3>`), `calendar.html:2594` (`<h2>` jumping to `<h5>`).
- **Remediation**: Re-align headings to strict descending hierarchy: `<h1>` $\rightarrow$ `<h2>` $\rightarrow$ `<h3>`.

---

### 2.5 Domain 5: Keyboard Navigability & Focus Management (SC 2.1.1, SC 2.1.2, SC 2.4.7, SC 1.4.10)

#### Defect 5.1: Missing Visible Focus Outlines Across 100% of Interactive Elements [Severity: S1, Certainty: Verified]
- **WCAG SC**: 2.4.7 Focus Visible (Level AA)
- **Citations**: Playwright live evaluation across 16 routes confirmed 100% failure rate. `bootstrap-material-design.css` and `Site_min.css` enforce `outline: none !important;` or `outline: 0;`.
- **Remediation**: Implement universal `:focus-visible` ring:
  ```css
  *:focus-visible {
    outline: 3px solid var(--ui-color-teal-600) !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 0 4px rgba(11, 100, 102, 0.25) !important;
  }
  ```

#### Defect 5.2: Viewport Pinch-to-Zoom Disabled [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.4.4 Resize Text, 1.4.10 Reflow (Level AA)
- **Citations**: Verified on 15 of 16 pages (`home_index.html:6`, `calendar.html:6`, etc.):
  `<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">`
- **Remediation**: Change to `<meta name="viewport" content="width=device-width, initial-scale=1.0">`.

#### Defect 5.3: Icon-Only Links in Sidebar and Header [Severity: S1, Certainty: Verified]
- **WCAG SC**: 2.4.4 Link Purpose (In Context), 4.1.2 Name, Role, Value (Level A)
- **Citations**: `cleaned-pages/home_index.html:561-614`, `home_index.html:694`.
- **Observation**: Sidebar links contain only `<i class="fa ...">` with no text or `aria-label`. Screen readers announce "Link, empty".
- **Remediation**: Add explicit `aria-label="Clinic Dashboard"` and embed `<span class="sr-only">Dashboard</span>`.

#### Defect 5.4: Bootstrap Modals Lack Focus Trapping & Return [Severity: S1, Certainty: Verified]
- **WCAG SC**: 2.1.2 No Keyboard Trap, 2.4.3 Focus Order (Level A)
- **Citations**: 35 modals across the application lack `role="dialog"` and `aria-modal="true"`. Focus leaks behind backdrop; focus lost on dismiss.
- **Remediation**: Migrate to native HTML5 `<dialog>` using `showModal()` and `close()` with focus restoration.

#### Defect 5.5: Non-Interactive `<div>` / `<span>` Elements with Click Handlers [Severity: S0, Certainty: Verified]
- **WCAG SC**: 2.1.1 Keyboard (Level A)
- **Citations**:
  - `cleaned-partials/home_dayscroll.html:3, 47`: Carousel arrows are `<div onclick="...">` with no `tabindex` or keyboard listeners.
  - `cleaned-partials/home_dayscroll.html:7-13`: Date chips are `<div onclick="...">`.
  - `cleaned-partials/videos_list.html:34`: Video cards are `<div class="vidThumbContainer playvideo">`.
- **Remediation**: Convert all clickable `<div>` elements into semantic `<button type="button">`.

#### Defect 5.6: Inaccessible X-Editable Patient EMR Spans [Severity: S0, Certainty: Verified]
- **WCAG SC**: 2.1.1 Keyboard, 4.1.2 Name, Role, Value (Level A)
- **Citations**: `cleaned-partials/pd_personalDetail.html:9, 17, 25, 33`, `pd_contactDetail.html:8, 21, 29`, `pd_otherInfo.html:8, 16`.
- **Observation**: Patient EMR details are plain `<span class="editable editable-click">` elements with no keyboard focus or activation.
- **Remediation**: Replace with accessible edit buttons or native inline form inputs.

---

### 2.6 Domain 6: Tamil Language & Multi-Language Accessibility (SC 1.4.12, SC 1.4.4)

#### Defect 6.1: Tamil Script Diacritic Clipping via Rigid Line Heights [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.4.12 Text Spacing (Level AA)
- **Citations**: `bootstrap-material-design.css:8668` (`line-height: .7;`), `Site_min.css:1929` (`line-height: 1;`).
- **Observation**: Tamil upper pulli dots (்) and vowel markers (ீ) collide with preceding lines or get clipped by `overflow: hidden`.
- **Remediation**: Enforce `--ui-line-height-tamil: 1.75;` and pair Atkinson Hyperlegible Next with Noto Sans Tamil.

#### Defect 6.2: Illegible Font Sizing for Tamil Clinical Terms [Severity: S1, Certainty: Verified]
- **WCAG SC**: 1.4.4 Resize Text (Level AA)
- **Citations**: `captured-public-assets/Content/assets/styles.min.css:1` (`font-size: 10px; font-size: 11px;`).
- **Observation**: Complex Tamil glyphs degrade completely below 13px.
- **Remediation**: Enforce minimum 13px for captions/metadata and 15px–16px for body copy in Tamil contexts.

---

### 2.7 Domain 7: Dynamic Live Regions & Status Announcements (SC 4.1.3)

#### Defect 7.1: Missing Live Regions on Notifications (`notificationFx`) [Severity: S1, Certainty: Verified]
- **WCAG SC**: 4.1.3 Status Messages (Level AA)
- **Citations**: `captured-public-assets/Content/assets/notificationFx.js:81-89`.
- **Observation**: Toast notifications lack `role="status"` or `aria-live="polite"`. Screen readers do not voice appointment notifications.
- **Remediation**: Deploy `#ui-live-announcer` with `aria-live="polite"` and `aria-atomic="true"`.

#### Defect 7.2: Unannounced AJAX Clinical Workflow Updates [Severity: S1, Certainty: Verified]
- **WCAG SC**: 4.1.3 Status Messages (Level AA)
- **Citations**: `cleaned-partials/todayappointments.html:93-106` (Patient check-in), `calendar.html:3955` (Appointment booking), `lab_divlaborder.html:120` (Lab order delete).
- **Observation**: Visual toast confirms action, but screen readers receive zero programmatic status update.
- **Remediation**: Call `announceStatus('Patient successfully checked in', 'success')` upon AJAX completion.

---

## 3. Comprehensive 40-File Accessibility Defect Matrix

| Document Path | File Type | Defect Count | Top Severe Defects Identified | Primary Citations (File & Lines) | Severity | Certainty |
|---|---|---:|---|---|:---:|:---:|
| `cleaned-pages/account_login.html` | Page | 10 | Missing main landmark, skip link, unlinked validation errors, modal without ARIA | lines 1, 548–557, 621, 643 | S1 | Verified |
| `cleaned-pages/appointment_list.html` | Page | 82 | Viewport zoom locked, missing `<main>`, missing `<h1>`, orphan search inputs, aqua contrast | lines 6, 1, 157, 204, 823, 927 | S0 | Verified |
| `cleaned-pages/calendar.html` | Page | 91 | Viewport locked, missing `<main>`, missing `<h1>`, 4 modals without ARIA, color picker unlabelled | lines 6, 1, 204, 941, 961, 991, 2631 | S0 | Verified |
| `cleaned-pages/dental_consultation.html` | Page | 80 | Viewport locked, missing `<main>`, missing `<h1>`, aqua contrast, consultation date input orphan | lines 6, 1, 204, 823, 927 | S1 | Verified |
| `cleaned-pages/faq.html` | Page | 71 | Viewport locked, missing `<main>`, missing `<h1>`, skipped headings, aqua contrast | lines 6, 1, 204, 1203 | S1 | Verified |
| `cleaned-pages/home_index.html` | Page | 115 | Missing `<main>`, missing `<h1>`, logos missing alt, sidebar icon links empty, aqua contrast | lines 6, 1, 204, 561–614, 646, 668 | S1 | Verified |
| `cleaned-pages/lab.html` | Page | 59 | Viewport locked, missing `<main>`, missing `<h1>`, empty table headers, aqua contrast | lines 6, 1, 204, 823 | S1 | Verified |
| `cleaned-pages/patientconnect.html` | Page | 82 | Viewport locked, missing `<main>`, missing `<h1>`, campaign bulk inputs missing labels | lines 6, 1, 204, 823, 927 | S1 | Verified |
| `cleaned-pages/patient_detail.html` | Page | 249 | Missing `<main>`, missing `<h1>`, 20+ EMR editable spans un-keyboardable, aqua contrast | lines 6, 1, 204, 823, 927 | S0 | Verified |
| `cleaned-pages/profileview.html` | Page | 63 | Viewport locked, missing `<main>`, missing `<h1>`, doctor location inputs missing labels | lines 6, 1, 204, 823 | S1 | Verified |
| `cleaned-pages/reports.html` | Page | 62 | Viewport locked, missing `<main>`, missing `<h1>`, DataTables unlabelled search, aqua contrast | lines 6, 1, 204, 1508 | S1 | Verified |
| `cleaned-pages/search.html` | Page | 62 | Viewport locked, missing `<main>`, missing `<h1>`, advanced search modal unlabelled | lines 6, 1, 204, 946, 1408 | S1 | Verified |
| `cleaned-pages/settings.html` | Page | 71 | Viewport locked, missing `<main>`, missing `<h1>`, configuration tabs lack ARIA tabs | lines 6, 1, 204, 823 | S1 | Verified |
| `cleaned-pages/social.html` | Page | 147 | Viewport locked, missing `<main>`, missing `<h1>`, social sharing buttons lack accessible names | lines 6, 1, 204, 823 | S1 | Verified |
| `cleaned-pages/support.html` | Page | 57 | Viewport locked, missing `<main>`, missing `<h1>`, ticketing form controls missing labels | lines 6, 1, 204, 823 | S1 | Verified |
| `cleaned-pages/videos.html` | Page | 326 | Viewport locked, missing `<main>`, missing `<h1>`, 300+ video titles skip to `<h3>`, click divs | lines 6, 1, 204, 1303–3643 | S1 | Verified |
| `cleaned-partials/alertdetails.html` | Partial | 108 | Notification timestamps fail contrast (2.19:1), anchors used as triggers without role | lines 5, 20, 21, 39, 40, 58 | S1 | Verified |
| `cleaned-partials/appointment_timings.html` | Partial | 2 | Time slot grid selection lacks ARIA pressed, modal missing ARIA attributes | lines 1–45 | S1 | Verified |
| `cleaned-partials/bookappointment.html` | Partial | 1 | Deprecated `<hgroup>` element without ARIA role | lines 1–4 | S2 | Verified |
| `cleaned-partials/dc_section1.html` | Partial | 247 | 52 Odontogram teeth completely un-keyboardable and missing alt; condition buttons lack role | lines 96–160, 172–236, 684–700 | S0 | Verified |
| `cleaned-partials/dc_section6.html` | Partial | 2 | Table rows have click handlers without keyboard event listener or tabindex | lines 75, 89 | S1 | Verified |
| `cleaned-partials/getdoctor.html` | Partial | 1 | Orphan `<label>` element not linked to `<select id="doctorName1">` | lines 3–5 | S0 | Verified |
| `cleaned-partials/home_dayscroll.html` | Partial | 11 | Date scroller arrow divs and day divs have click handlers without role or tabindex | lines 3, 7–13, 47 | S1 | Verified |
| `cleaned-partials/home_recentactivity.html` | Partial | 30 | Check-in and Consultation action links lack `href`, lack role, and SVG images lack alt | lines 23–31, 54–62 | S1 | Verified |
| `cleaned-partials/lab_divlab.html` | Partial | 9 | Empty `<th>` column header, modal dialog lacks ARIA attributes | lines 107–112 | S1 | Verified |
| `cleaned-partials/lab_divlaborder.html` | Partial | 10 | Status change buttons lack accessible names and ARIA dialog bindings | lines 15–45 | S1 | Verified |
| `cleaned-partials/lab_menulab.html` | Partial | 1 | Navigation icons lack text or accessible labels | lines 1–10 | S2 | Verified |
| `cleaned-partials/patientqueue.html` | Partial | 1 | Paused state indicated solely via color `#ffb3b3` without text or icon equivalent | lines 2–4 | S1 | Verified |
| `cleaned-partials/pd_consent.html` | Partial | 3 | Print link has empty `id=""` and `href="#"`; edit button lacks accessible name | lines 10, 11 | S1 | Verified |
| `cleaned-partials/pd_divid.html` | Partial | 1 | Odontogram thumbnail tooth chart lacks keyboard accessibility | lines 1–45 | S1 | Verified |
| `cleaned-partials/pd_MedicalCondition.html` | Partial | 2 | Medical condition edit icon link lacks accessible label | lines 1–25 | S1 | Verified |
| `cleaned-partials/pd_PatientDetailsAccordions.html`| Partial | 6 | Accordion toggle is a `<div>` with broken aria-controls id mismatch; edit link unlabelled | lines 51–54, 70 | S0 | Verified |
| `cleaned-partials/pd_billingDetail.html` | Partial | 1 | Scroll jump on click without keyboard focus management | lines 45–46 | S2 | Verified |
| `cleaned-partials/pd_contactDetail.html` | Partial | 2 | Phone call anchor has `tabindex="-1"`; edit button lacks aria-label; X-editable spans | lines 8, 10, 11, 21, 29 | S0 | Verified |
| `cleaned-partials/pd_otherInfo.html` | Partial | 1 | File number, clinic location, and group spans lack keyboard edit accessibility | lines 8, 16, 24, 32 | S0 | Verified |
| `cleaned-partials/pd_personalDetail.html` | Partial | 1 | EMR demographic spans (Name, DOB, Gender, Marital Status) lack keyboard edit access | lines 9, 17, 25, 33, 41 | S0 | Verified |
| `cleaned-partials/report_patient.html` | Partial | 3 | Filter dropdowns have orphan labels without `for` binding or missing select `id` | lines 27, 39, 57 | S0 | Verified |
| `cleaned-partials/todayappointments.html` | Partial | 4 | Cancellation reason select and other reason inputs lack programmatic labels | lines 32, 41 | S0 | Verified |
| `cleaned-partials/todaycheckins.html` | Partial | 18 | Patient check-out buttons and avatar thumbnails lack accessible names | lines 15, 34, 53 | S1 | Verified |
| `cleaned-partials/videos_list.html` | Partial | 265 | Video thumbnail cards are `<div>` elements with onclick; card images lack alt | lines 34, 40, 45 | S1 | Verified |
| **GRAND TOTAL** | **40 Files** | **2,345** | **254 S0 Blockers, 1,831 S1 Major Failures, 260 S2 Moderate Defects** | **Verified Across All Views** | **S0–S2** | **Verified** |
