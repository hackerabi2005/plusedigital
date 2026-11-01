# Executive Quality Charter & Architecture Governance

**Document Identifier:** EQC-2026-R2-01  
**Author:** Top-Level Manager 2: Executive Quality & Architecture Director  
**Authority:** Approved Project Mandate (`ORIGINAL_REQUEST.md`, `NEW_CHAT_IMPLEMENTATION_PROMPT.md`)  
**Target System:** Legacy Dental Clinic Web Application (`c:\Users\Abish\Desktop\REA`)  
**Working Directory:** `.agents/teamwork/top_manager_2_r2/`  
**Date:** 2026-10-31  
**Status:** APPROVED & BINDING  

---

## 1. Executive Mandate & Governance Hierarchy

### 1.1 Purpose and Scope
This Executive Quality Charter establishes the supreme quality standards, architectural invariants, and verification protocols for the full UI redesign of the legacy dental clinic web application. It governs all 16 primary full-page views (`cleaned-pages/`), 24 partial views (`cleaned-partials/`), design system assets (`captured-public-assets/Content/ui/`), routing configuration (`server.js`), and the 10-loop verification engine.

### 1.2 Governance Authority & Role Matrix
The quality and architecture directorship exercises unilateral veto authority over any code or documentation changes that violate established invariants.

```
                    ┌────────────────────────────────────────────────────────┐
                    │               Lead Project Orchestrator                │
                    │         (Parent ID: 9e4ece17-6bd5-4406-982d)           │
                    └───────────────────────────┬────────────────────────────┘
                                                │
         ┌──────────────────────────────────────┴──────────────────────────────────────┐
         │                                                                             │
┌────────▼────────────────────────────────┐                   ┌────────────────────────▼────────────────────┐
│      Top-Level Manager 1                │                   │       Top-Level Manager 2 (This Agent)       │
│  Program, Operations & Sentinel Liaison │                   │   Executive Quality & Architecture Director │
└────────────────┬────────────────────────┘                   └────────────────────────┬────────────────────┘
                 │                                                                     │
                 └──────────────────────────────┬──────────────────────────────────────┘
                                                │
         ┌──────────────────────────────────────┼──────────────────────────────────────┐
         │                                      │                                      │
┌────────▼────────────────┐           ┌─────────▼───────────────┐            ┌─────────▼──────────────────┐
│    Stream Manager 1     │           │    Stream Manager 2     │            │      Stream Manager 3      │
│  Foundation & Infra     │           │   Screens & Templates   │            │   Verification & QA Engine │
└────────┬────────────────┘           └─────────┬───────────────┘            └─────────┬──────────────────┘
         │                                      │                                      │
   (Subagents 2, 3)                     (Subagents 4, 5, 6, 7, 8)               (Subagents 1, 9, 10, 11, 12)
```

- **Top-Level Manager 2 (Quality & Architecture)**: Enforces backend invariants, validates architectural compliance, reviews and signs off on `FINDINGS_LEDGER.csv`, verifies 3x consecutive green gate runs, audits DOM hooks, and provides final sign-off.
- **Top-Level Manager 1 (Program & Operations)**: Oversees scheduling, agent liveness, milestone pacing, sentinel reporting, and resource allocation.
- **Stream Managers (1, 2, 3)**: Supervise respective subagents and enforce stream-specific quality deliverables.

---

## 2. The Zero-Backend Code Modification Invariant

### 2.1 The Absolute Invariant
The backend is a strictly locked black box. **Under no circumstances may any data routes, database interactions, business logic, authorization rules, calculation logic, or API response formats in `server.js` or `api/` be modified.**

### 2.2 Permitted Scope in `server.js`
Modifications to `server.js` are strictly restricted to the following three surgical interventions:
1. **Allowlist Declaration (`MIGRATED_PAGES_ALLOWLIST`)**:
   - Maintenance of an isolated array/set of migrated routes (e.g., `const MIGRATED_PAGES = new Set(['/home/index', ...]);`).
   - Purely passive route registration.
2. **Layout Injection Bypass in `sendHtml()`**:
   - Reading `res.req.url` (or setting the request path at line 1168) to bypass injecting `GLOBAL_LAYOUT_FIX` when the requested route is present in `MIGRATED_PAGES`.
3. **Final Cleanup (Loop 10 Only)**:
   - Complete removal of `GLOBAL_LAYOUT_FIX` once all 16 pages are migrated and verified with 3 consecutive green runs.

### 2.3 Prohibited Actions
- ❌ Modifying any API endpoint handler (e.g., `/home/*`, `/calendar/*`, `/dental/*`, `/patient/*`, `/report/*`, `/inventory/*`).
- ❌ Modifying mock in-memory data structures (`state.doctor`, `state.appointments`, `state.patients`, etc.).
- ❌ Modifying HTTP status codes, response headers, or JSON payload serializers.
- ❌ Fixing existing backend bugs in code. Pre-existing backend bugs (such as malformed date hang near lines 291-298, unescaped autocomplete, or billing zero-coercion at line 675) must be documented in `docs/ui-upgrade/BACKEND_DEPENDENCIES.md` and **NEVER** patched in `server.js`.

### 2.4 Audit & Enforcement Protocol
Prior to any loop sign-off and before every git commit:
```powershell
git diff main -- server.js
```
The diff must be inspected. If any line outside `sendHtml()` or the allowlist declaration is touched, the change is **REJECTED IMMEDIATELY**, the work reverted, and the violation logged.

---

## 3. Architecture & System Integrity across All 16 Pages and 24 Partials

### 3.1 Complete 16-Page Inventory & Routing Map

| # | Route / Alias | Template File (`cleaned-pages/`) | Complexity | Server Injection / Rendering Hook |
|---|---|---|:---:|---|
| 1 | `/account/login` | `account_login.html` | Low | Direct `readPage('account_login.html')` |
| 2 | `/` or `/home/index` or `/home` | `home_index.html` | High | Replaces table HTML & `$(".todaysSchedule").html('0');` |
| 3 | `/calendar/index` or `/calendar` | `calendar.html` | High | FullCalendar 2 container, sidebar filters |
| 4 | `/home/appointmentlist` | `appointment_list.html` | High | Dynamic build via `buildAppointmentListPage` |
| 5 | `/home/videos` or `/videos` | `videos.html` | Medium | Video grid, player modal, 803 KB template |
| 6 | `/lab/laboratory` or `/lab` | `lab.html` | Medium | Injects partial `lab_divlab.html` at `#divlab` |
| 7 | `/patientconnect/index` | `patientconnect.html` | Medium | Direct `readPage('patientconnect.html')` |
| 8 | `/report/reports` or `/reports` | `reports.html` | Medium | DataTables integration, date range pickers |
| 9 | `/social/index` or `/social` | `social.html` | Medium | Social campaigns scroller, 71 action buttons |
| 10 | `/home/settings` or `/settings` | `settings.html` | High | Master settings hub linking to 14 sub-views |
| 11 | `/home/search` or `/search` | `search.html` | Medium | Patient search form and results list |
| 12 | `/home/profileview` | `profileview.html` | Low | Doctor profile view |
| 13 | `/home/support` | `support.html` | Low | Support ticket submission form |
| 14 | `/home/faq` | `faq.html` | Low | FAQ accordion view |
| 15 | `/patient/detail` | `patient_detail.html` | Very High | Injects `#divid`, `#billingDetail`, `#PatientDetailsAccordions`, calls `customizePatientPage` |
| 16 | `/dental/consultation` | `dental_consultation.html` | Very High | Injects `#section1` to `#section6`, calls `customizePatientPage`, odontogram |

### 3.2 Complete 24-Partial View Inventory

| # | Partial Template (`cleaned-partials/`) | Size | Consuming Screen / Route | Injected At / Role |
|---|---|---:|---|---|
| 1 | `alertdetails.html` | 46,697 B | Global Shell / Header | Notification popover menu |
| 2 | `appointment_timings.html` | 42,465 B | Calendar / Booking | Dynamic appointment timing slots |
| 3 | `bookappointment.html` | 142 B | Calendar | Modal dialog for appointment booking |
| 4 | `dc_section1.html` | 65,354 B | Dental Consultation | Tab 1: Odontogram, teeth 11-85, condition tags |
| 5 | `dc_section6.html` | 3,514 B | Dental Consultation | Tab 6: Case notes, prescriptions, preview |
| 6 | `getdoctor.html` | 569 B | Calendar / Dashboard | Doctor profile selector card |
| 7 | `home_dayscroll.html` | 3,913 B | Dashboard (`home_index`) | Date selector horizontal scroller |
| 8 | `home_recentactivity.html` | 36,758 B | Dashboard (`home_index`) | Patient clinic activity feed |
| 9 | `lab_divlab.html` | 40,835 B | Laboratory (`lab.html`) | Main laboratory orders grid |
| 10 | `lab_divlaborder.html` | 20,155 B | Laboratory (`lab.html`) | Lab order creation/edit sub-form |
| 11 | `lab_menulab.html` | 171 B | Laboratory (`lab.html`) | Lab section navigation buttons |
| 12 | `patientqueue.html` | 456 B | Dashboard (`home_index`) | Waiting patient queue partial |
| 13 | `pd_MedicalCondition.html` | 1,023 B | Patient Detail | Medical history & alerts accordion |
| 14 | `pd_PatientDetailsAccordions.html`| 67,616 B | Patient Detail | Master accordion wrapper |
| 15 | `pd_billingDetail.html` | 4,068 B | Patient Detail | Billing summary, outstanding balances |
| 16 | `pd_consent.html` | 1,100 B | Patient Detail | Treatment consent form accordion |
| 17 | `pd_contactDetail.html` | 6,811 B | Patient Detail | Contact address, emergency numbers |
| 18 | `pd_divid.html` | 4,947 B | Patient Detail | Patient header card (name, file #, age) |
| 19 | `pd_otherInfo.html` | 2,845 B | Patient Detail | Additional notes and metadata |
| 20 | `pd_personalDetail.html` | 5,326 B | Patient Detail | Demographics, gender, blood group |
| 21 | `report_patient.html` | 11,466 B | Reports | Patient consultation report data table |
| 22 | `todayappointments.html` | 18,743 B | Dashboard (`home_index`) | Today's scheduled appointments modal |
| 23 | `todaycheckins.html` | 22,202 B | Dashboard (`home_index`) | Checked-in patients modal |
| 24 | `videos_list.html` | 668,653 B | Videos (`videos.html`) | Patient educational video catalog |

### 3.3 The Dynamic Replacement Needle Invariant
`server.js` injects dynamic content by performing exact string matching and replacement on template markup. **Modifying or reformatting these exact substrings will silently destroy dynamic rendering.**

The following exact needles MUST BE PRESERVED verbatim in rewritten templates or coordinated cleanly:
1. `home_index.html`:
   - Exact needle: `<div class="">\n\n</div>` or `<div class="">\r\n\r\n</div>` (Line 424 replaces with appointment table).
   - Exact needle: `$(".todaysSchedule").html('0');` (Line 425 replaces with schedule count).
2. `lab.html`:
   - Exact needle: `<div id="divlab" style=""></div>` (Line 1275 replaces with `lab_divlab`).
3. `patient_detail.html`:
   - Exact needle: `<div id="divid" style="margin-top:15px;"></div>` (Line 1392 replaces with `pd_divid`).
   - Exact needle: `<div id="billingDetail"></div>` (Line 1393 replaces with `pd_billingDetail`).
   - Exact needle: `<div id="PatientDetailsAccordions"></div>` (Line 1394 replaces with `pd_PatientDetailsAccordions`).
   - Exact needle strings in `customizePatientPage`: `2223997`, `Ms.  Yalini`, `Yalini`, `7548801024`, `7241` (Lines 562-566).
4. `dental_consultation.html`:
   - Exact needle: `<div id="section1" class="tab-pane active " style="padding: 10px !important;"></div>` (Line 1408).
   - Exact needle: `<div id="section2" class="tab-pane" style="padding: 10px !important;">\n                        </div>` (Line 1409).
   - Exact needle: `<div id="section3" class="tab-pane" style="padding: 10px !important;">\n                        </div>` (Line 1410).
   - Exact needle: `<div id="section4" class="tab-pane " style="padding: 10px !important;">\n                        </div>` (Line 1411).
   - Exact needle: `<div id="section5" class="tab-pane fade " style="margin-left: 5px; padding: 10px !important;">\n                        </div>` (Line 1412).
   - Exact needle: `<div id="section6" class="tab-pane fade " style="padding: 10px !important;"></div>` (Line 1413).
   - Exact needle: `</body>` (Line 1430 injects tab switching script).
5. Settings Sub-Pages (`server.js:772`):
   - Exact regex match for `renderSettingsSubPage`.

### 3.4 Preservation of Legacy DOM Hooks
The existing JavaScript files (`captured-public-assets/Scripts/`) rely heavily on jQuery selectors.
- Every `id` attribute currently queried in scripts MUST remain in the DOM.
- Every `name` attribute in `<form>`, `<input>`, `<select>`, and `<textarea>` elements MUST remain unchanged to preserve POST/GET serialization.
- AJAX payload schemas must remain 100% identical.

### 3.5 Specialized Dental Odontogram Architecture
The odontogram tooth chart (`dc_section1.html`) represents the highest clinical risk component:
- **Teeth Schema**: Adult teeth 11-48, Child/deciduous teeth 51-85 (FDI Two-Digit Notation).
- **10 Condition States**: Enamel Caries, Dentinal Caries, Pulpal Caries, Grossly Caries, Missing, Filled, Fractured, Stumps, Impacted, Others.
- **Abrasion & Attrition Invariant**: Must remain hidden as per existing clinical default (`cleaned-partials/dc_section1.html:705-706`).
- **Accessibility**: Each tooth must be accessible as an interactive `<button>` with clear `aria-label` (e.g. `aria-label="Tooth 16, Upper Right First Molar"`), operable via keyboard (`Enter` / `Space`), visible `:focus-visible` ring.
- **Payload Parity**: On condition toggle, POST to `/dental/patientdentaldetailconditions` must send the exact payload:
  `{ teethNumbers: "16", conditionId: "2", patientId: "2223997" }` returning HTTP 200 with JSON `{ success: true }`.

---

## 4. Autonomous 10-Loop Quality Governance Framework (R1 - R5)

The redesign progresses strictly through 10 mandatory verification loops. No loop may conclude without meeting its defined quality exit criteria.

```
┌─────────┐   ┌─────────┐   ┌─────────┐   ┌─────────┐   ┌─────────┐
│ Loop 1  ├──►│ Loop 2  ├──►│ Loop 3  ├──►│ Loop 4  ├──►│ Loop 5  │
│ Audit & │   │ Fndtn & │   │ Shell & │   │ Cal &   │   │ Dental  │
│ Ledger  │   │ Tokens  │   │ Dash    │   │ Patient │   │ Odonto  │
└────┬────┘   └────┬────┘   └────┬────┘   └────┬────┘   └────┬────┘
     │             │             │             │             │
  Gates 3x      Gates 3x      Gates 3x      Gates 3x      Gates 3x
     │             │             │             │             │
┌────▼────┐   ┌────▼────┐   ┌────▼────┐   ┌────▼────┐   ┌────▼────┐
│ Loop 6  ├──►│ Loop 7  ├──►│ Loop 8  ├──►│ Loop 9  ├──►│ Loop 10 │
│ Rem 10  │   │ WCAG    │   │ Density │   │ Perf &  │   │ Final & │
│ Pages   │   │ A11y    │   │ & Touch │   │ Dedup   │   │ Signoff │
└─────────┘   └─────────┘   └─────────┘   └─────────┘   └─────────┘
```

### 4.1 Loop-by-Loop Quality Governance Gates

#### Loop 1: Audit Verification, Findings Ledger & Baseline Proof
- **Focus**: Validate prior audit claims, compile `docs/ui-upgrade/verification/FINDINGS_LEDGER.csv`, establish parity checklist, record empirical baseline gate runs.
- **Exit Criteria**:
  - `FINDINGS_LEDGER.csv` contains all audit items classified as `Verified`, `Refuted`, or `Unverifiable` with evidence paths.
  - Baseline runs recorded: `test_all_apis.js` (69/69 PASS), `check_all_page_navs.js` (clean), `scan_all_collisions.js` (48/48 clean), `verify_security_and_phi.js` (logged), `interactive_click_audit.js` (102/102 PASS).
  - Loop prompt, report, and critique committed to `docs/ui-upgrade/loops/loop_1/`.

#### Loop 2: Foundation, Design Tokens, Components & Navigation Shell
- **Focus**: Route-isolated CSS tokens (`tokens.css`), components (`components.css`), shell (`shell.css`), empty allowlist setup in `server.js`, local assets verification.
- **Exit Criteria**:
  - Design tokens established under `captured-public-assets/Content/ui/`.
  - Local font files and SVG icons present with license documentation. Zero external CDN references.
  - Empty allowlist in `server.js` introduces zero visual regression on legacy pages.
  - All asset URLs return non-empty HTTP 200 (> 0 bytes).

#### Loop 3: Navigation Shell Rollout, Dashboard & Appointment List Redesign
- **Focus**: Global responsive shell applied; Dashboard (`home_index.html`) and Appointment List (`appointment_list.html`) redesigned with token integration.
- **Exit Criteria**:
  - Allowlist enabled for `/home/index` and `/home/appointmentlist`.
  - Shell header/sidebar responsive with accessible toggle.
  - Dynamic appointment counters and data scrollers fully functional.
  - 3x consecutive green gate runs.

#### Loop 4: Calendar, Booking, Patient Detail & Laboratory Redesign
- **Focus**: Calendar (`calendar.html`), booking dialogs, patient detail (`patient_detail.html` + 8 partials), and laboratory (`lab.html` + 3 partials).
- **Exit Criteria**:
  - FullCalendar 2 operable with new styling.
  - All patient accordions expandable with full form serialization intact.
  - Laboratory order grids functioning.
  - Zero console errors; 3x consecutive green gate runs.

#### Loop 5: Dental Consultation & Odontogram Chart Redesign
- **Focus**: `dental_consultation.html` and odontogram partials (`dc_section1.html`, `dc_section6.html`).
- **Exit Criteria**:
  - Full tooth chart keyboard and screen-reader operable.
  - Condition selection and multi-surface marking intact.
  - POST `/dental/patientdentaldetailconditions` sends exact legacy payload and succeeds.
  - Abrasion/Attrition remain hidden.

#### Loop 6: Remaining 10 Pages Redesign
- **Focus**: Login, Patient Connect, Reports, Social, Settings, Search, Profile View, Support, FAQ, Videos.
- **Exit Criteria**:
  - All 16 pages active in allowlist.
  - Video catalog and modals functional.
  - Social campaign buttons (71 actions) responsive and operable.
  - 3x consecutive green gate runs.

#### Loop 7: System-Wide WCAG 2.2 AA Accessibility Audit & Remediation
- **Focus**: Global accessibility pass across all 16 pages and 24 partials.
- **Exit Criteria**:
  - Every page possesses exactly one `<h1>`, a landmark `<main>`, and skip-to-content navigation.
  - Viewport zoom enabled on all pages (`user-scalable=yes`, max-scale >= 2.0).
  - Visible focus indicators (`:focus-visible`) on all interactive elements.
  - Color contrast ratio >= 4.5:1 for normal text, >= 3.0:1 for large text/icons.
  - Tamil typography rendered clearly using local font fallback.

#### Loop 8: Responsive Multi-Density & Print Optimization
- **Focus**: Multi-density layout validation (390px mobile, 768px tablet, 1440px desktop), touch target expansion, print/PDF layouts.
- **Exit Criteria**:
  - Zero horizontal overflow across all 16 pages at 390px, 768px, and 1440px.
  - Touch targets >= 44px on mobile/tablet, >= 24px on desktop.
  - Print stylesheets optimized for case sheets and reports (`@media print`).

#### Loop 9: Performance Optimization, Asset Deduping & Legacy CSS Retirement
- **Focus**: Optimize heavy templates (`videos.html` 803 KB, partials), deduplicate inline styles, safely retire legacy CSS rules where parity is proven.
- **Exit Criteria**:
  - Template payload reduced without breaking scripts or hooks.
  - Critical rendering path optimized.
  - Parity validated with 3x gate runs.

#### Loop 10: Final Layout Fix Removal, 3x Regression Suite & Handover
- **Focus**: Complete removal of `GLOBAL_LAYOUT_FIX` from `server.js`, 10x stability loop, before/after visual diffs, final report.
- **Exit Criteria**:
  - `GLOBAL_LAYOUT_FIX` cleanly eliminated; all pages render perfectly without it.
  - 3 consecutive runs of full automated gate suite pass 100% green.
  - `FINAL_REPORT.md`, updated `PROGRESS.md`, and `backlog.csv` delivered.
  - Handoff report signed off by Executive Quality Director.

---

## 5. Findings Ledger Review, Classification, and Approval Standard

### 5.1 CSV Schema Requirements
The authoritative ledger at `docs/ui-upgrade/verification/FINDINGS_LEDGER.csv` must follow this schema:
```csv
id,claim,source,how_re_measured,result,evidence_file
```

### 5.2 Classification Taxonomy
- **`Verified`**: The claim has been empirically tested and proven true against the live repository or executing server. A concrete file path or saved log must be cited in `evidence_file`. Only `Verified` items may drive implementation.
- **`Refuted`**: The claim has been empirically disproven. The exact discrepancy and counter-evidence must be cited in `how_re_measured` and `evidence_file`.
- **`Unverifiable`**: The claim cannot be measured, reproduced, or verified with the available tools and data. It is **STRICTLY PROHIBITED** from driving architectural changes.

### 5.3 Known Discrepancy Baseline (Must Be Refuted in Ledger)
The Quality Director has pre-verified the following empirical repo truths:
1. `GLOBAL_LAYOUT_FIX` padding is **75px** (`server.js:242`), NOT 50px.
2. The `public/` directory **does not exist** in the repository.
3. Templates total **80,020 lines**, NOT 64,600 lines.
4. Total application bundle size is **19.9 MB**, NOT 37.79 MB (which incorrectly included `node_modules`).
5. `videos.html` is **822 KB** (803 KB raw), `videos_list.html` is **653 KB**.
6. Backlog contains **132 rows**, not 2,743 defects.
7. Loop 8 "hash trap" at `patient_detail.html:1620` is a duplicate ID (`TabBtnPatientCommunication`) at lines 1696 and 1809, handled by jQuery at line 4207.

---

## 6. Gate Verification Protocol & The 3x Stability Criterion

### 6.1 The Five Automated Gates
Every loop must execute the five authoritative verification scripts:

| Gate | Command | Passing Threshold | Critical Focus |
|---|---|---|---|
| **Gate 1** | `node test_all_apis.js` | **69/69 PASS (100%)** | Zero backend regressions; identical payloads |
| **Gate 2** | `node check_all_page_navs.js` | **16/16 CLEAN** | All sidebar/header navigation routes reachable |
| **Gate 3** | `node scan_all_collisions.js` | **48/48 CLEAN** | 16 pages x 3 viewports (390px, 768px, 1440px) |
| **Gate 4** | `node verify_security_and_phi.js`| **PHI CLEAN / HERMETIC** | Zero real patient PHI; local asset validation |
| **Gate 5** | `node interactive_click_audit.js`| **102/102 PASS** | All clickable buttons and actions functional |

### 6.2 The 3-Consecutive Green Runs Rule
- A gate run is considered passed only when executed **3 consecutive times with 100% identical passing results**.
- If Run 1 passes, Run 2 fails, and Run 3 passes: the gate is **FAILED**. The failure indicates flakiness or non-deterministic race conditions.
- The defect must be isolated, added to the findings ledger with severity `S1`, remediated, and the 3x sequence restarted from Run 1.

### 6.3 Browser Playwright Acceptance Criteria
For every migrated page across viewports `390x844`, `768x1024`, and `1440x900`:
- **Console Errors**: Exactly 0 `console.error` events.
- **Network Failures**: Exactly 0 HTTP 4xx/5xx responses; exactly 0 aborted requests.
- **External Calls**: Exactly 0 outbound requests to external domains (CDN, Google Fonts, external analytics).
- **Layout Integrity**: Exactly 0 horizontal scrolling (`scrollWidth <= clientWidth`).
- **Artifacts**: Before and after PNG screenshots captured and preserved in `docs/ui-upgrade/loops/loop_N/`.

---

## 7. Hermetic Execution & Local Asset Licensing

### 7.1 Strict Hermetic Operation
The application must run in complete isolation from the public internet.
- Zero requests to `fonts.googleapis.com`, `cdnjs.cloudflare.com`, `unpkg.com`, `cdn.jsdelivr.net`, etc.
- Any attempt by a template or script to initiate an external network call must be intercepted or excised.

### 7.2 Local Typography & Icon Assets
- **English Typography**: Atkinson Hyperlegible Next (or Atkinson Hyperlegible) packaged locally as WOFF2 in `/Content/fonts/` (SIL Open Font License 1.1).
- **Tamil Localization**: Noto Sans Tamil packaged locally as WOFF2 in `/Content/fonts/` (SIL Open Font License 1.1).
- **Iconography**: Local SVG icons (Tabler Icons or custom SVG sprites) hosted in `/Content/icons/` (MIT License).
- **Neutral Branding**: Replace all occurrences of "Pulse" or `mydigitalclinic.net` with neutral clinic placeholders (e.g., "Apex Dental Clinic").

### 7.3 Empty-200 Trap Mitigation
`server.js:1190-1238` serves static files via `resolveStaticFile`. If a requested CSS or JS file is missing on disk, the server returns **HTTP 200 with an empty body**.
- **Rule**: Every newly referenced asset URL MUST be checked with a size verification script:
  `fs.statSync(assetPath).size > 0`.
- An asset reference returning an empty body is treated as a fatal `S0` defect.

---

## 8. Ponytail Principles & Technical Debt Governance

### 8.1 The Ponytail Core Doctrine
- **Minimal Sufficient Change**: Implement the smallest possible modification that fully satisfies the acceptance criteria.
- **Zero Speculative Abstraction**: Do not build utility abstractions, multi-theme config systems, or framework wrappers for single-use components.
- **Surgical Edits**: Touch only what you must. Do not reformat adjacent legacy code or refactor functional scripts.

### 8.2 Technical Debt Commenting Protocol
Whenever a pragmatic shortcut or temporary concession is made to preserve compatibility or meet loop timelines, it must be explicitly marked:
```html
<!-- ponytail: retained legacy table markup to preserve jQuery DataTables hook; styling applied via --ui-* CSS layer -->
```
```css
/* ponytail: using !important here to override deep legacy style without touching shared sheet */
```

### 8.3 Technical Debt Ledger
All `ponytail:` comments must be extracted, compiled, and reported in the loop summaries and final report so they can be tracked, audited, and addressed systematically.

---

## 9. Quality Director Sign-Off Checklist

Before any loop transition or milestone completion is approved, Top-Level Manager 2 validates:
- [ ] 1. ZERO lines of backend business logic, API routes, or DB state modified in `server.js` or `api/`.
- [ ] 2. All 16 pages and 24 partials accounted for in the loop scope with zero orphaned hooks.
- [ ] 3. `FINDINGS_LEDGER.csv` updated with empirical verification results and evidence paths.
- [ ] 4. All 5 automated gates passed with 3 consecutive green runs.
- [ ] 5. Playwright multi-viewport checks confirm 0 console errors, 0 external network calls, and 0 layout collisions.
- [ ] 6. Dynamic server text-replacement needles preserved verbatim in modified templates.
- [ ] 7. Odontogram chart preserves FDI numbering, condition toggles, and exact POST payload.
- [ ] 8. WCAG 2.2 AA standards satisfied (single `<h1>`, `<main>`, skip link, focus rings, contrast >= 4.5:1).
- [ ] 9. All new asset paths verified non-empty (> 0 bytes).
- [ ] 10. All shortcuts documented with `ponytail:` comments.

---
**Approved by:**  
*Executive Quality & Architecture Director (Top-Level Manager 2)*  
*Teamwork Conversation ID: 0854381c-a1eb-4de7-8aef-3d06b47961cf*
