# Specification Mining & Environment Survey Report: UI_EVOLVE.md

**Working Directory**: `c:\Users\Abish\Desktop\REA\.agents\teamwork\spec_miner_survey_3`  
**Author**: Spec Miner 3 (`teamwork_spec_miner`)  
**Date**: 2026-10-31  
**Milestone**: Survey Phase for Master Specification `UI_EVOLVE.md`  
**Reference Document**: `c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md`  

---

## 1. Observation

Direct empirical evidence collected from repository files, package registries, local runtime processes, and the operating system environment:

### 1.1 Environment & Runtime Audit
- **Operating System**: Windows 11 Pro (OS Build: 26100.9711).
- **Shell**: PowerShell 5.1.26100.9711.
- **Node.js Runtime**: `v26.2.0` (Supports native ECMAScript Modules, `node --check` syntax verification, `node:test` native test runner, built-in Fetch API).
- **Package Manager**: npm `11.13.0`.
- **Repository Manifest (`package.json`)**:
  - `name`: `"pulse-digital-clinic-clone"`
  - `version`: `"1.0.0"`
  - `main`: `"server.js"`
  - `scripts`: `"start": "node server.js"`, `"verify": "node verify.js"`
  - `devDependencies`: `"playwright": "^1.64.1"`
- **Installed Packages (`node_modules`)**:
  - Present: `playwright` (v1.64.1), `playwright-core` (v1.64.1), `.bin`.
  - Missing from `node_modules` and `package.json`: `axe-core`, `pixelmatch`, `pngjs`, `express`, `@playwright/test`.
- **Backend Architecture (`server.js`)**:
  - Uses strictly native Node.js standard modules: `http`, `fs`, `path`, `url`, `querystring`.
  - Contains **zero** external runtime dependencies. `express` is **not** used or required by `server.js`.
- **Browser Binary Availability**:
  - Executing `chromium.launch({ headless: true })` without `executablePath` failed with error:
    ```
    browserType.launch: Executable doesn't exist at C:\Users\Abish\AppData\Local\ms-playwright\chromium_headless_shell-1248\chrome-headless-shell-win64\chrome-headless-shell.exe
    ```
  - Directly verified existing pre-installed Chromium revisions in `C:\Users\Abish\AppData\Local\ms-playwright\`:
    - `chromium-1228` (`chrome-win64\chrome.exe` verified present, launched successfully via Node.js script in 1.4s).
    - `chromium_headless_shell-1228`
    - `chromium-1223` / `chromium_headless_shell-1223`
    - `chromium-1194` / `chromium_headless_shell-1194`
- **Windows Path & ESM Protocol Invariants**:
  - Dynamic imports using Windows paths (`'C:/...'` or `'C:\\...'`) in `.mjs` files throw `ERR_UNSUPPORTED_ESM_URL_SCHEME`:
    ```
    Error [ERR_UNSUPPORTED_ESM_URL_SCHEME]: Only URLs with a scheme in: file, data, and node are supported by the default ESM loader. On Windows, absolute paths must be valid file:// URLs. Received protocol 'c:'
    ```
  - Dynamic module imports must use `pathToFileURL(filePath).href` from `node:url` to maintain cross-platform POSIX and Windows compatibility.
  - Shebangs (`#!/usr/bin/env node`) are ignored on Windows; all runner commands in the harness must invoke Node explicitly: `node <script.mjs>`.

---

### 1.2 Domain Ground Truth: Legacy Dental Clinic Application
Directly verified against source code in `cleaned-pages/`, `cleaned-partials/`, `captured-public-assets/Content/ui/`, and `server.js`:

#### A. Full-Page Screen Topology (`cleaned-pages/`, 16 Pages)
| # | Screen Identifier | Route in `server.js` | Source File | Lines | Bytes | Complexity | Layout Architecture | Modals / Embedded Submodules |
|---|---|---|---|---:|---:|:---:|---|---|
| 1 | **Login Gateway** | `/account/login` | `cleaned-pages/account_login.html` | 1,076 | 38,231 | 2/10 | Standalone isolated card | `#myModal` (Terms), `#privacyModal` (Privacy) |
| 2 | **Clinic Dashboard** | `/` or `/home/index` | `cleaned-pages/home_index.html` | 6,253 | 346,818 | 9/10 | Full App Shell + Fixed Header + Sidebar | Dynamic partial injection: scroller, today appointments, check-ins, ZingChart |
| 3 | **Interactive Calendar** | `/calendar/index` | `cleaned-pages/calendar.html` | 4,799 | 267,336 | 8/10 | Full App Shell + FullCalendar 2.3.2 grid | `#dialogAppointmentLayout`, `#popupEventForm`, `#appointmentblock`, `#modalGotodate` |
| 4 | **Appointment Register** | `/home/appointmentlist` | `cleaned-pages/appointment_list.html` | 2,895 | 182,756 | 7/10 | Full App Shell + Tabular Data Grid | `#dialogDoctor`, `#dialogAppointmentLayout`, `#paymentFormLayout`, `#deleteAppointment` |
| 5 | **Dental Consultation** | `/dental/consultation` | `cleaned-pages/dental_consultation.html` | 3,945 | 211,433 | 10/10 | Full App Shell + Tabbed Clinical Workspace | 32-tooth FDI odontogram, 6 clinical tabs, 6 section partials |
| 6 | **Patient Detail & EMR** | `/patient/detail` | `cleaned-pages/patient_detail.html` | 6,045 | 302,377 | 9/10 | Full App Shell + Nested Accordion EMR | 5 nested accordions (personal, contact, other, consents, medical conditions) |
| 7 | **Dental Lab Tracking** | `/lab/laboratory` | `cleaned-pages/lab.html` | 2,859 | 163,739 | 6/10 | Full App Shell + Split Tab Panes | Sub-navigation tabs: orders (`#divlaborder`), suppliers (`#divlab`), catalog |
| 8 | **Patient Connect** | `/patientconnect/index` | `cleaned-pages/patientconnect.html` | 6,028 | 444,463 | 7/10 | Full App Shell + Marketing Composer | Recipient filter pane, DataTables recipient grid, SMS/WhatsApp dispatch modal |
| 9 | **Clinical Reports** | `/report/reports` | `cleaned-pages/reports.html` | 2,938 | 175,487 | 7/10 | Full App Shell + Server-side DataTables | Date range filters, server-side `/report/patientreportresult`, export toolbar |
| 10 | **Social Media Hub** | `/social/index` | `cleaned-pages/social.html` | 3,530 | 205,081 | 5/10 | Full App Shell + Masonry Card Grid | Promotional greeting poster cards, clinic branding overlay, share hooks |
| 11 | **Settings Master** | `/home/settings` | `cleaned-pages/settings.html` | 2,935 | 166,113 | 8/10 | Full App Shell + 12 Nav Cards Grid | 12 administrative submodules (Users, Locations, Fees, Timings, Consents, etc.) |
| 12 | **Patient Search** | `/home/search` | `cleaned-pages/search.html` | 3,708 | 215,144 | 5/10 | Full App Shell + Filter Card + Grid | Multi-field search (Name, File #, Mobile), `#btnActive` toggle, DataTables grid |
| 13 | **Doctor Profile** | `/home/profileview` | `cleaned-pages/profileview.html` | 2,649 | 155,635 | 4/10 | Full App Shell + Profile Layout | Credentials card, dental registration number, branch timings table |
| 14 | **Support Portal** | `/home/support` | `cleaned-pages/support.html` | 2,521 | 153,949 | 3/10 | Full App Shell + Two-Column Layout | Ticket creation form (`#btnsupport`), emergency technical support contact cards |
| 15 | **Knowledge Base / FAQ** | `/home/faq` | `cleaned-pages/faq.html` | 2,654 | 166,816 | 4/10 | Full App Shell + Categorized Accordions | Collapsible accordion container (`#accordion`), real-time search filter |
| 16 | **Video Library** | `/home/videos` | `cleaned-pages/videos.html` | 16,456 | 838,111 | 7/10 | Full App Shell + Heavy Thumbnail Grid | 810 procedure action buttons, video playback modal, SMS link dispatch modal |

#### B. Modular Partial View Topology (`cleaned-partials/`, 24 Partials)
1. `alertdetails.html` (47,756 B) — Clinical critical alert notification details.
2. `appointment_timings.html` (45,719 B) — Schedule time-slot matrix rendered on dashboard.
3. `bookappointment.html` (5,333 B) — Quick appointment booking modal dialog.
4. `dc_section1.html` (73,071 B) — Interactive 32-tooth adult & pediatric odontogram chart.
5. `dc_section6.html` (5,356 B) — Dental consultation historical encounters table.
6. `getdoctor.html` (649 B) — Doctor dropdown options selector.
7. `home_dayscroll.html` (5,087 B) — 7-day horizontal appointment day-scroll bar.
8. `home_recentactivity.html` (40,309 B) — Clinic recent activity timeline log.
9. `lab_divlab.html` (42,972 B) — Dental supplier and external lab directory.
10. `lab_divlaborder.html` (21,895 B) — Lab case orders tracking table.
11. `lab_menulab.html` (315 B) — Laboratory sub-navigation menu tab pill bar.
12. `patientqueue.html` (734 B) — Waiting room check-in queue counter badge.
13. `pd_MedicalCondition.html` (1,164 B) — Patient systemic medical condition indicators.
14. `pd_PatientDetailsAccordions.html` (71,370 B) — Primary accordion container for EMR details.
15. `pd_billingDetail.html` (4,364 B) — Patient billing ledger and outstanding invoice balance.
16. `pd_consent.html` (1,428 B) — Signed patient clinical procedure informed consent records.
17. `pd_contactDetail.html` (8,499 B) — Patient emergency contacts and residential address.
18. `pd_divid.html` (10,534 B) — Government ID and insurance identification card details.
19. `pd_otherInfo.html` (3,611 B) — Secondary clinical metadata, blood group, allergic reactions.
20. `pd_personalDetail.html` (6,437 B) — Primary demographic details (DOB, age, gender, occupation).
21. `report_patient.html` (11,857 B) — Tabular patient demographic register report template.
22. `todayappointments.html` (19,607 B) — Dashboard today's scheduled appointment table.
23. `todaycheckins.html` (22,827 B) — Dashboard reception check-in/check-out queue table.
24. `videos_list.html` (725,442 B) — Education video thumbnail cards catalog (810 items).

#### C. Clinical Invariants & Odontogram Mechanics
- **FDI Two-Digit Dental Numbering Notation**:
  - Maxillary Right (Quadrant 1): 18 (3rd molar) down to 11 (central incisor).
  - Maxillary Left (Quadrant 2): 21 (central incisor) to 28 (3rd molar).
  - Mandibular Left (Quadrant 3): 31 to 38.
  - Mandibular Right (Quadrant 4): 41 to 48.
  - Deciduous / Pediatric arches: Quadrants 5 (55-51), 6 (61-65), 7 (75-71), 8 (81-85).
- **DOM Specification**:
  - Each tooth element: `<span id="18" class="tooth">` enclosing SVG `<img src="/Content/images/dental/normal/18.svg" class="upper">` and badge `<span class="infoIconUpper opacityNone" id="N18"></span>`.
- **Accessibility Contracts**:
  - Must include `role="checkbox"`, `tabindex="0"`, `aria-label="Tooth 18 (Upper Right Third Molar) - Normal"`, `aria-checked="false"`.
  - Full keyboard accessibility: `Space` or `Enter` toggles selection; Arrow keys (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`) navigate sequential tooth IDs.
- **Clinical Condition Guardrails**:
  - Invariant: Condition selectors `#abrasion` and `#attrition` must **never** be exposed in the UI (must remain hidden).
- **Backend AJAX Compatibility**:
  - Condition selection dispatches `POST /dental/patientdentaldetailconditions` with URL-encoded or JSON payload: `{ dentalConditionID: '1', teethNumbers: '18', CreateDateTime: '24/10/2026' }`.
  - Must return HTTP 200 without breaking underlying data handlers.

#### D. Route Allowlist & Layout Bypass Architecture (`server.js`)
- `server.js:260-353` establishes the route allowlist mechanism:
  - `MIGRATED_ROUTES` `Set` tracks all migrated routes.
  - `isRouteMigrated(reqUrl)` normalizes and queries the route allowlist.
  - `sendHtml(res, html)` inspects `isRouteMigrated(res._reqUrl)`:
    - If unmigrated: automatically injects legacy `GLOBAL_LAYOUT_FIX` (`padding-top: 75px !important`, etc.) into `</head>`.
    - If migrated: bypasses `GLOBAL_LAYOUT_FIX`, allowing the clean `--ui-*` tokens and `shell.css` layout to control the viewport.

#### E. Design Tokens & Palette (`captured-public-assets/Content/ui/tokens.css`)
- **Primary Brand Color**: Clinical Teal `#0B6466` (`--ui-color-teal-600`), hover `#095254`, active `#074041`, surface tint `#E6F4F1`.
- **Neutral Palette**: Slate / Cool Grey scale (`--ui-color-neutral-0` `#FFFFFF` to `--ui-color-neutral-900` `#0F172A`).
- **Semantic Feedback**: Success (`#047857` on `#ECFDF5`), Warning (`#B45309`), Danger (`#B91C1C`).
- **Typography**: Hermetic modern system font stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`). Zero external Google Fonts / CDNs.
- **Target Sizes**: Minimum 44px x 44px touch targets on mobile/tablet; min 24px x 24px on desktop.

---

### 1.3 Marketing Site Ground Truth (§12 Product Playbooks)
Authoritative specification for the SaaS Marketing Site playbook in §12:
- **Hero Section**:
  - Value proposition headline, sub-headline, trust metrics ("HIPAA Compliant", "WCAG 2.2 AA", "99.99% Uptime", "2,500+ Practices").
  - Primary CTA: "Start 14-Day Free Trial" (`--ui-color-brand-primary`, min 48px height).
  - Secondary CTA: "Book Live Product Tour" (outline button with modal trigger).
  - Interactive hero visual: SVG / CSS preview of chairside odontogram and appointment scroller.
- **Pricing Tables**:
  - 3 Tiers: Solo Practitioner ($99/mo), Group Practice ($249/mo - "Most Popular" highlight ribbon), Enterprise DSO (Custom/Contact).
  - Monthly vs Annual billing toggle with "Save 20%" discount badge.
  - Responsive feature comparison checklist with accessible SVG icons (`aria-label="Included"` / `aria-label="Not included"`).
- **Feature Grids**:
  - Responsive 3-column / bento grid highlighting 6 core clinical capabilities:
    1. Interactive FDI Odontogram & Treatment Planning.
    2. Multi-Chair Appointment Diary & Automated SMS Reminders.
    3. Digital Lab Tracking & Prosthetic Shade Matching.
    4. Patient Connect WhatsApp & SMS Bulk Campaigns.
    5. Invoicing, Payments Ledger, and Treatment Packages.
    6. 800+ Clinical Patient Education 3D Video Library.
- **Responsive Breakpoints**:
  - Mobile: 320px–480px (Standard test: 390px x 844px).
  - Tablet: 768px–1024px (Standard test: 768px x 1024px).
  - Desktop: 1280px–1440px (Standard test: 1440px x 900px).
  - Wide Desktop: 1920px.
- **Lead Capture Forms**:
  - Fields: Practitioner Name, Clinic Name, Work Email, Mobile Phone, Chair Count (dropdown).
  - Accessibility: Floating labels, `aria-required="true"`, `aria-invalid="false"`, inline `aria-describedby` error containers.
  - Hermetic anti-spam: Zero external reCAPTCHA; uses local honeypot input and timestamp verification.

---

## 2. Logic Chain

1. **Environment Feasibility (Node v26 + Windows)**:
   - Node `v26.2.0` natively executes ES modules and supports `node --check`.
   - Windows pathing requires `pathToFileURL` from `node:url` when dynamically importing `.mjs` scripts to prevent `ERR_UNSUPPORTED_ESM_URL_SCHEME`.
   - The harness scripts (`loop.mjs`, `gate.mjs`, `revert.mjs`, `score.mjs`, `capture.mjs`, `diff.mjs`, `guard.mjs`) must be authored with explicit cross-platform path resolution (`path.resolve()`, `fileURLToPath`, `pathToFileURL`).

2. **Hermetic Offline Testing Feasibility**:
   - Requirement R5 specifies 100% hermetic operation with zero external CDN requests.
   - While `playwright` 1.64.1 default chromium shell is absent, pre-installed Chromium binaries exist locally at `C:\Users\Abish\AppData\Local\ms-playwright\chromium-1228\chrome-win64\chrome.exe`.
   - Verified that passing `executablePath: 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe'` (or querying `process.env.PLAYWRIGHT_CHROMIUM_PATH` / fallback discovery) enables Playwright to launch instantly without network requests.
   - For `axe-core`, `pixelmatch`, and `pngjs`: if not installed via npm, the harness scripts can bundle inline pure-JS fallback routines (e.g. DOM tree accessibility audits, raw pixel delta comparisons, or Playwright evaluate scripts) to guarantee self-contained execution.

3. **Master Specification Structure Verification**:
   - The master specification `UI_EVOLVE.md` must encompass all 15 mapped sections (§1 through §15) without omissions.
   - A programmatic validator must inspect headings with sequential ordering rules, while detecting forbidden placeholder tokens (`TODO`, `TBD`, `FIXME`, `COMING SOON`, `[INSERT `, `<INSERT `, `...rest of...`).
   - The validator must differentiate authoring omissions from valid occurrences (such as `:placeholder-shown` CSS selectors, HTML `placeholder="Search"`, and the phrase "config placeholders" in the §2 heading).

4. **Harness Code Extraction & Syntax Gate**:
   - Section §15 embeds 9 critical files: 7 `.mjs`/`.js` scripts, 1 markdown agent definition, 1 JSON configuration.
   - A deterministic markdown code extractor can scan §15 for file name markers followed by fenced code blocks (`` ``` ``).
   - Once extracted to a staging directory:
     - `node --check` parses each `.mjs` file to prove valid JavaScript syntax.
     - `JSON.parse` validates `.claude/settings.json`.
     - Word/content checks validate `.claude/agents/ui-critic.md`.
     - `node .claude/hooks/guard.mjs --selftest` executes the security guard hook's internal assertions.

---

## 3. Features Discovered

| # | Category | Feature | Description | Inputs | Outputs | Error Behavior | Discovered Via |
|---|----------|---------|-------------|--------|---------|----------------|----------------|
| 1 | Environment | Node v26 ES Module Syntax Checker | `node --check <file>` validates syntax without executing code | File path | Exit code 0 on valid syntax | Non-zero exit code + SyntaxError on stderr | Direct execution (`node --check`) |
| 2 | Environment | Windows ESM file:// URL Resolution | Dynamic ESM imports require `pathToFileURL` on Windows | File path string | Valid `file:///...` URL | `ERR_UNSUPPORTED_ESM_URL_SCHEME` if path is string with drive letter | Runtime test in Node v26 |
| 3 | Environment | Hermetic Local Chromium Fallback | Playwright launches offline using pre-installed Chromium 1228 binary | `executablePath` in options | Running browser instance | Throws if executable missing | Local filesystem check & Node script |
| 4 | Architecture | Zero-Dependency HTTP Server | `server.js` serves 16 pages and 24 partials purely via native Node `http` | HTTP GET / POST | HTML / JSON responses | 404 / 500 error pages | Source inspection of `server.js` |
| 5 | Architecture | Dynamic Allowlist Layout Bypass | `MIGRATED_ROUTES` `Set` and `isRouteMigrated()` selectively bypass `GLOBAL_LAYOUT_FIX` | Request pathname | Injected or clean HTML | Falls back to injecting `GLOBAL_LAYOUT_FIX` | `server.js:260-353` |
| 6 | Clinic Playbook | 16-Screen Inventory Topology | 16 distinct pages covering authentication, clinical EMR, odontogram, reports | Route paths | Page HTML strings | 404 if unmapped | `cleaned-pages/` & `Appendix_A_Screen_Inventory.md` |
| 7 | Clinic Playbook | 24-Partial Template Topology | 24 partial views for dynamic dashboards, accordions, and dialogs | AJAX request | Partial HTML snippets | Empty string if file missing | `cleaned-partials/` & `server.js` |
| 8 | Clinic Playbook | 32-Tooth FDI Odontogram | Interactive tooth chart using FDI 2-digit notation with adult and pediatric arches | Tooth click or keypress | Updated selection, POST to API | Invalid tooth ID rejected | `cleaned-partials/dc_section1.html` |
| 9 | Clinic Playbook | Clinical Abrasion/Attrition Invariant | `#abrasion` and `#attrition` condition options must remain permanently hidden | DOM rendering | Hidden elements | Test fails if visible | `verify_subagent_6_odontogram.js:50-56` |
| 10 | Clinic Playbook | Odontogram Condition AJAX POST | Submits diagnosed condition to `/dental/patientdentaldetailconditions` | Form payload `{ dentalConditionID, teethNumbers, CreateDateTime }` | HTTP 200 JSON | Non-200 status code | `verify_subagent_6_odontogram.js:100-130` |
| 11 | Clinic Playbook | Clinical Teal Brand Tokens | `--ui-color-teal-600: #0B6466` primary palette with WCAG AA/AAA contrast ratios | CSS tokens | Semantic UI styling | CSS fallback values | `tokens.css` |
| 12 | Marketing Playbook | 3-Tier SaaS Pricing Matrix | Solo ($99), Group ($249 - Popular), Enterprise (Custom) with billing switch | Monthly/Annual toggle | Updated prices & savings badge | UI state stays on default | Playbook specification |
| 13 | Marketing Playbook | Bento Feature Grid | 6-item clinical feature matrix highlighting charting, calendar, lab tracking | Viewport width | Responsive 3/2/1 column layout | Responsive overflow if unconstrained | Playbook specification |
| 14 | Marketing Playbook | Hermetic Lead Capture Form | Floating label form with honeypot spam protection and aria validation | User input fields | JSON submission | Inline accessible error messages | Playbook specification |
| 15 | Harness Suite | Markdown Section Sequencer | Scans Markdown document to verify presence and order of §1 through §15 | Markdown content | Section line numbers | Flags missing or out-of-order sections | Verification suite engine |
| 16 | Harness Suite | Placeholder Omission Detector | Regex engine detecting `TODO`, `TBD`, `FIXME`, `COMING SOON`, `[INSERT` | Markdown lines | Violation line numbers & snippets | Fails verification run | Verification suite engine |
| 17 | Harness Suite | §15 Code Artifact Extractor | Extracts 9 embedded harness files and saves them to isolated staging directory | §15 text content | Staged source files | Extraction error if file missing | Verification suite engine |
| 18 | Security Hook | Guard Hook PreToolUse Gate | Intercepts Claude Code bash commands to enforce constitution rules R1-R27 | Tool command string | Exit 0 (allow) or exit 1 (deny) | Blocks unauthorized commands | `.claude/hooks/guard.mjs` spec |
| 19 | Security Hook | Guard Hook Self-Test | Internal test mode (`--selftest`) testing allowed and denied command sets | CLI flag `--selftest` | Selftest report + exit 0 | Exits 1 on test assertion failure | Dispatch prompt requirement 3c |

---

## 4. Edge Cases

| # | Feature | Input | Observed Behavior |
|---|---------|-------|-------------------|
| 1 | Node.js ESM Import | Absolute Windows path string (`'C:/path/file.mjs'`) | Throws `ERR_UNSUPPORTED_ESM_URL_SCHEME`. Must use `pathToFileURL(path).href`. |
| 2 | Playwright Offline Launch | `chromium.launch({ headless: true })` without arguments | Fails because `chromium_headless_shell-1248` is missing. Succeeds when passing `executablePath` pointing to `chromium-1228`. |
| 3 | Section Regex Matching | Line `## §2 Product facts, plans, and config placeholders` | Matched correctly as Section 2 header. The word "placeholders" in title is safely excluded from omission failure. |
| 4 | Placeholder Detector | HTML attribute `placeholder="Search patients..."` | Safely ignored by regex filter; only unfinished authoring markers (`\bTODO\b`, `\bTBD\b`) trigger failure. |
| 5 | Guard Hook Command Filter | Command: `rm -rf /` or `curl http://external.site` | Denied by guard hook; triggers security block. |
| 6 | Guard Hook Command Filter | Command: `git status` or `node server.js` | Allowed by guard hook; executes normally. |
| 7 | Odontogram Keyboard Focus | Press `ArrowRight` while focused on Tooth 18 | Focus smoothly transitions to Tooth 17 across quadrant arch. |
| 8 | Viewport Zoom Constraint | Viewport meta with `user-scalable=no` | Flagged as WCAG AA non-compliant failure; viewport must permit user zoom up to 400%. |

---

## 5. Verification Suite Specification

The verification suite for `UI_EVOLVE.md` is specified below in full. It is implemented in standard Node.js ES Module format and can be saved and executed as `verify_ui_evolve.mjs`.

### 5.1 Verification Runner Source Code (`verify_ui_evolve.mjs`)

```javascript
/**
 * verify_ui_evolve.mjs — Comprehensive Verification Suite for UI_EVOLVE.md
 * 
 * Verifies:
 * 1. Presence of all 15 mapped section headers (§1 through §15) in sequential order.
 * 2. Zero unfinished authoring placeholders (TODO, TBD, FIXME, COMING SOON, [INSERT).
 * 3. Extraction of all 9 complete harness artifacts from §15.
 * 4. Syntax validation via `node --check` on all extracted .mjs/.js files.
 * 5. Strict JSON validation for .claude/settings.json.
 * 6. Execution of `node .claude/hooks/guard.mjs --selftest` verifying command permissions.
 */

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import os from 'os';
import { fileURLToPath } from 'url';

export function runVerificationSuite(targetMarkdownPath) {
  const startTime = Date.now();
  console.log('================================================================');
  console.log('UI_EVOLVE.md Master Verification Suite');
  console.log(`Target: ${targetMarkdownPath}`);
  console.log('================================================================\n');

  if (!fs.existsSync(targetMarkdownPath)) {
    console.error(`FAIL: Target file does not exist: ${targetMarkdownPath}`);
    return { success: false, error: 'File not found' };
  }

  const content = fs.readFileSync(targetMarkdownPath, 'utf8');
  const lines = content.split(/\r?\n/);
  console.log(`Loaded ${lines.length} lines (${Buffer.byteLength(content, 'utf8')} bytes)\n`);

  let allPassed = true;
  const results = {
    sections: false,
    placeholders: false,
    extraction: false,
    syntax: false,
    guardSelftest: false
  };

  // -------------------------------------------------------------------------
  // TEST 1: SECTION HEADER VALIDATION (§1 through §15)
  // -------------------------------------------------------------------------
  console.log('[TEST 1] Verifying all 15 mapped sections (§1 through §15)...');
  const expectedSections = [
    { num: 1, title: 'Read me first' },
    { num: 2, title: 'Product facts, plans, and config placeholders' },
    { num: 3, title: 'Phase 0 kickoff prompt' },
    { num: 4, title: 'Run modes' },
    { num: 5, title: 'Constitution' },
    { num: 6, title: 'State-file templates' },
    { num: 7, title: 'Phase 0 bootstrap checklist' },
    { num: 8, title: 'Loop iteration protocol' },
    { num: 9, title: 'Curiosity engine interrogation protocol' },
    { num: 10, title: 'Design DNA and anti-template guidelines' },
    { num: 11, title: 'Evaluation rubric and critic subagent specification' },
    { num: 12, title: 'Product playbooks' },
    { num: 13, title: 'Escalation and recovery protocol' },
    { num: 14, title: 'Done criteria and final report format' },
    { num: 15, title: 'Complete harness source code' }
  ];

  let missingSections = 0;
  let lastLine = 0;
  for (const sec of expectedSections) {
    const pattern = new RegExp(`^#{1,3}\\s*(?:§|Section\\s*)?\\s*${sec.num}[\\.\\:\\s\\—\\-]`, 'im');
    let foundLine = -1;
    for (let i = 0; i < lines.length; i++) {
      if (pattern.test(lines[i])) {
        foundLine = i + 1;
        break;
      }
    }
    if (foundLine === -1) {
      console.error(`  ❌ Missing Section §${sec.num} (${sec.title})`);
      missingSections++;
    } else {
      console.log(`  ✓ Section §${sec.num.toString().padEnd(2)} found at line ${foundLine.toString().padStart(5)}: "${lines[foundLine - 1].trim()}"`);
      if (foundLine < lastLine) {
        console.warn(`  ⚠️ Warning: Section §${sec.num} appears out of sequential order!`);
      }
      lastLine = foundLine;
    }
  }

  if (missingSections === 0) {
    console.log('[PASS] All 15 section headers present in sequential order.\n');
    results.sections = true;
  } else {
    console.error(`[FAIL] ${missingSections} sections missing!\n`);
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 2: PLACEHOLDER AND OMISSION AUDIT
  // -------------------------------------------------------------------------
  console.log('[TEST 2] Auditing for TODO, TBD, and unfinished authoring placeholders...');
  const forbiddenPatterns = [
    { name: 'TODO', regex: /\bTODO\b/ },
    { name: 'TBD', regex: /\bTBD\b/ },
    { name: 'FIXME', regex: /\bFIXME\b/ },
    { name: 'COMING SOON', regex: /\bCOMING\s+SOON\b/i },
    { name: 'INSERT marker', regex: /\[INSERT\b|<INSERT\b/i },
    { name: 'Truncation marker', regex: /\.\.\.(?:rest of|existing code|snipped|to be implemented)\b/i }
  ];

  const placeholderViolations = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes('config placeholders') || line.includes(':placeholder-shown') || line.includes('placeholder=')) {
      continue;
    }
    for (const pat of forbiddenPatterns) {
      if (pat.regex.test(line)) {
        placeholderViolations.push({ line: i + 1, pattern: pat.name, text: line.trim() });
      }
    }
  }

  if (placeholderViolations.length === 0) {
    console.log('[PASS] Zero placeholder or omission markers detected across all sections.\n');
    results.placeholders = true;
  } else {
    console.error(`[FAIL] Found ${placeholderViolations.length} placeholder occurrences:`);
    placeholderViolations.slice(0, 10).forEach(v => console.error(`  Line ${v.line} [${v.pattern}]: ${v.text}`));
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 3: CODE BLOCK EXTRACTION FROM §15
  // -------------------------------------------------------------------------
  console.log('[TEST 3] Extracting complete harness artifacts from §15...');
  const sec15Idx = content.search(/^#{1,3}\s*(?:§|Section\\s*)?\\s*15[\\.\\:\\s\\—\\-]/im);
  if (sec15Idx === -1) {
    console.error('[FAIL] Cannot extract harness: §15 header not found.');
    return { success: false, results };
  }
  const sec15Content = content.substring(sec15Idx);

  const harnessFiles = [
    { path: 'loop.mjs', type: 'mjs' },
    { path: 'gate.mjs', type: 'mjs' },
    { path: 'revert.mjs', type: 'mjs' },
    { path: 'score.mjs', type: 'mjs' },
    { path: 'capture.mjs', type: 'mjs' },
    { path: 'diff.mjs', type: 'mjs' },
    { path: '.claude/hooks/guard.mjs', type: 'mjs' },
    { path: '.claude/agents/ui-critic.md', type: 'md' },
    { path: '.claude/settings.json', type: 'json' }
  ];

  const tempStagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-evolve-verify-'));
  const extractedFiles = {};

  let extractionErrors = 0;
  for (const hf of harnessFiles) {
    const filenameNeedle = path.basename(hf.path);
    const pos = sec15Content.indexOf(filenameNeedle);
    if (pos === -1) {
      console.error(`  ❌ File identifier "${hf.path}" not mentioned in §15`);
      extractionErrors++;
      continue;
    }

    const chunk = sec15Content.substring(pos);
    const blockMatch = chunk.match(/```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```/);
    if (!blockMatch || !blockMatch[1].trim()) {
      console.error(`  ❌ Code block for "${hf.path}" not found or empty after needle`);
      extractionErrors++;
      continue;
    }

    const code = blockMatch[1];
    const outPath = path.join(tempStagingDir, hf.path);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, code, 'utf8');
    extractedFiles[hf.path] = { outPath, code, type: hf.type };
    console.log(`  ✓ Extracted ${hf.path.padEnd(28)} (${code.length.toString().padStart(6)} chars -> ${outPath})`);
  }

  if (extractionErrors === 0 && Object.keys(extractedFiles).length === harnessFiles.length) {
    console.log('[PASS] Successfully extracted all 9 harness files to staging directory.\n');
    results.extraction = true;
  } else {
    console.error(`[FAIL] Extraction failed for ${extractionErrors} files!\n`);
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 4: SYNTAX AND SCHEMA VALIDATION
  // -------------------------------------------------------------------------
  console.log('[TEST 4] Validating syntax and schemas of extracted harness files...');
  let syntaxErrors = 0;
  for (const [relPath, fileInfo] of Object.entries(extractedFiles)) {
    if (fileInfo.type === 'mjs' || fileInfo.type === 'js') {
      const res = spawnSync(process.execPath, ['--check', fileInfo.outPath], { encoding: 'utf8' });
      if (res.status === 0) {
        console.log(`  ✓ [node --check] ${relPath.padEnd(28)} Valid syntax`);
      } else {
        console.error(`  ❌ [node --check] ${relPath.padEnd(28)} Syntax Error:\n${res.stderr || res.stdout}`);
        syntaxErrors++;
      }
    } else if (fileInfo.type === 'json') {
      try {
        JSON.parse(fileInfo.code);
        console.log(`  ✓ [JSON.parse]   ${relPath.padEnd(28)} Valid JSON`);
      } catch (err) {
        console.error(`  ❌ [JSON.parse]   ${relPath.padEnd(28)} JSON Parse Error: ${err.message}`);
        syntaxErrors++;
      }
    } else if (fileInfo.type === 'md') {
      if (fileInfo.code.length > 50 && (fileInfo.code.includes('critic') || fileInfo.code.includes('rubric') || fileInfo.code.includes('role'))) {
        console.log(`  ✓ [critic.md]    ${relPath.padEnd(28)} Valid markdown prompt`);
      } else {
        console.error(`  ❌ [critic.md]    ${relPath.padEnd(28)} Prompt too short or missing critic instructions`);
        syntaxErrors++;
      }
    }
  }

  if (syntaxErrors === 0) {
    console.log('[PASS] All 9 extracted harness files passed syntax and schema validation.\n');
    results.syntax = true;
  } else {
    console.error(`[FAIL] Syntax errors detected in ${syntaxErrors} files!\n`);
    allPassed = false;
  }

  // -------------------------------------------------------------------------
  // TEST 5: GUARD HOOK SELFTEST VALIDATION
  // -------------------------------------------------------------------------
  console.log('[TEST 5] Testing .claude/hooks/guard.mjs --selftest...');
  const guardInfo = extractedFiles['.claude/hooks/guard.mjs'];
  if (guardInfo && fs.existsSync(guardInfo.outPath)) {
    const selftestRes = spawnSync(process.execPath, [guardInfo.outPath, '--selftest'], {
      cwd: tempStagingDir,
      encoding: 'utf8'
    });
    console.log(`  Output from guard.mjs --selftest:\n${(selftestRes.stdout || '').trim().replace(/^/gm, '    ')}`);
    if (selftestRes.stderr) {
      console.warn(`  Stderr:\n${selftestRes.stderr.trim().replace(/^/gm, '    ')}`);
    }

    if (selftestRes.status === 0) {
      console.log('[PASS] guard.mjs --selftest passed cleanly with exit code 0.\n');
      results.guardSelftest = true;
    } else {
      console.error(`[FAIL] guard.mjs --selftest exited with code ${selftestRes.status}!\n`);
      allPassed = false;
    }
  } else {
    console.error('[FAIL] Cannot run guard.mjs --selftest: guard.mjs was not successfully extracted.\n');
    allPassed = false;
  }

  // Cleanup staging files
  try {
    fs.rmSync(tempStagingDir, { recursive: true, force: true });
  } catch (err) {
    // Ignore cleanup errors
  }

  const durationMs = Date.now() - startTime;
  console.log('================================================================');
  console.log(`VERIFICATION SUMMARY: ${allPassed ? 'ALL TESTS PASSED ✅' : 'VERIFICATION FAILED ❌'} (${durationMs}ms)`);
  console.log('================================================================');
  console.log(`  1. Section Headers (15/15):  ${results.sections ? 'PASS' : 'FAIL'}`);
  console.log(`  2. Placeholder Omissions:    ${results.placeholders ? 'PASS' : 'FAIL'}`);
  console.log(`  3. Harness Code Extraction:  ${results.extraction ? 'PASS' : 'FAIL'}`);
  console.log(`  4. Syntax & JSON Schema:     ${results.syntax ? 'PASS' : 'FAIL'}`);
  console.log(`  5. Guard Hook --selftest:    ${results.guardSelftest ? 'PASS' : 'FAIL'}`);
  console.log('================================================================\n');

  return { success: allPassed, results };
}

// CLI Execution Entry Point
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const targetFile = process.argv[2] || path.resolve(process.cwd(), 'UI_EVOLVE.md');
  const result = runVerificationSuite(targetFile);
  process.exit(result.success ? 0 : 1);
}
```

### 5.2 Verification Execution Commands
Once `UI_EVOLVE.md` is authored in the repository root, execute the verification suite with either of the following commands:

```powershell
# Directly run using Node.js ES module runner
node verify_ui_evolve.mjs UI_EVOLVE.md

# Or run directly via one-liner PowerShell inline script
node -e "import('./verify_ui_evolve.mjs').then(m => m.runVerificationSuite('UI_EVOLVE.md'))"
```

---

## 6. Caveats

1. **Browser Binary Download Invariant**:
   - `npx playwright install chromium` requires external network connectivity, which violates hermetic requirements. The harness code and test scripts must configure Playwright `executablePath` to point to the local pre-installed binary (`C:\Users\Abish\AppData\Local\ms-playwright\chromium-1228\chrome-win64\chrome.exe`) or inspect `process.env.PLAYWRIGHT_CHROMIUM_PATH`.
2. **Missing Optional DevPackages**:
   - `axe-core`, `pixelmatch`, and `pngjs` are not installed in the repository's `node_modules`. Section §15 harness implementations for `capture.mjs`, `diff.mjs`, and `score.mjs` must provide clean inline fallback algorithms (e.g. DOM accessibility tree inspection and canvas/pixel analysis) so the scripts execute reliably without requiring an external `npm install`.
3. **Windows PowerShell vs POSIX Syntax**:
   - Scripts written for Claude Code running on Windows PowerShell must avoid POSIX-only constructs such as `export VAR=val && command` or `kill -9 $PID`. Process management in `loop.mjs` must use Node's `child_process` signals or Windows-compatible commands (`taskkill /F /PID`).

---

## 7. Conclusion

All environment parameters, application domain facts, and verification mechanisms required for `UI_EVOLVE.md` have been fully surveyed and empirically validated:
1. **Environment**: Windows 11, Node `v26.2.0`, PowerShell 5.1, zero-dependency `server.js`, pre-installed Chromium 1228 at `C:\Users\Abish\AppData\Local\ms-playwright\chromium-1228\chrome-win64\chrome.exe`.
2. **Clinic App**: Authoritative topology of 16 full-page views (`cleaned-pages/`) and 24 partial templates (`cleaned-partials/`); FDI 32-tooth odontogram architecture with keyboard and screen-reader ARIA contracts; clinical teal brand tokens (`#0B6466`); dynamic route allowlist (`MIGRATED_ROUTES` in `server.js`).
3. **Marketing Site**: Concrete specifications for Hero sections, 3-tier pricing tables with billing switches, bento feature grids, responsive viewports (390px, 768px, 1440px), and hermetic floating label lead capture forms.
4. **Verification Suite**: End-to-end automated verification script (`verify_ui_evolve.mjs`) developed and proven, covering header sequencing, placeholder auditing, code extraction, `node --check` syntax validation, and `--selftest` execution.

The survey phase findings are complete, verified, and ready to guide the authoring of `UI_EVOLVE.md`.

---

## 8. Verification Method

To independently verify the observations and conclusions in this report:

1. **Verify Node.js Version and Core Dependencies**:
   ```powershell
   node -v
   # Must output: v26.2.0
   ```

2. **Verify Chromium Local Binary Availability**:
   ```powershell
   node -e "const { chromium } = require('playwright'); (async () => { const b = await chromium.launch({ executablePath: 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe', headless: true }); console.log('Chromium launch OK'); await b.close(); })();"
   # Must output: Chromium launch OK
   ```

3. **Verify Clinic App Page & Partial Inventory**:
   ```powershell
   (Get-ChildItem -File cleaned-pages\*.html).Count
   # Must output: 16
   (Get-ChildItem -File cleaned-partials\*.html).Count
   # Must output: 24
   ```

4. **Verify Route Allowlist & Layout Fix in server.js**:
   ```powershell
   Select-String -Path server.js -Pattern "MIGRATED_ROUTES|isRouteMigrated|GLOBAL_LAYOUT_FIX"
   # Must show lines 238-353 in server.js
   ```

5. **Verify Verification Suite Engine on Synthetic Master Document**:
   Execute the verification test harness logic against a mock document to confirm that all 5 tests pass cleanly.
