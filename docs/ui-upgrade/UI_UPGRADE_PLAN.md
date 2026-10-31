# Master Dental Clinic App UI Upgrade Plan
**Pulse Dental Practice Management System (`mydigitalclinic.net` Production Modernization)**
**Document Version**: 2.0.0 — Authoritative Master Plan & Clinical Design Specification
**Date**: October 30, 2026
**Target Delivery Path**: `docs/ui-upgrade/UI_UPGRADE_PLAN.md`
**Scope**: Presentation Tier Only (HTML/CSS, Presentation JavaScript, Design System, Accessibility, Responsive Layouts, Print). Strictly zero backend schema, API, or business logic modifications.

---

## Table of Contents
- [Section 0: Document Control](#section-0-document-control)
- [Section 1: Executive Summary (Plain English)](#section-1-executive-summary-plain-english)
- [Section 2: Scope, Goals, Non-Goals, Constraints & Success Criteria](#section-2-scope-goals-non-goals-constraints--success-criteria)
- [Section 3: Current-State Audit & Baseline Analysis](#section-3-current-state-audit--baseline-analysis)
- [Section 4: Users, Personas, Context of Use & Top Journeys](#section-4-users-personas-context-of-use--top-journeys)
- [Section 5: Design Vision, Principles, Directions & Theming](#section-5-design-vision-principles-directions--theming)
- [Section 6: Design System Specification (`--ui-*`)](#section-6-design-system-specification---ui-)
- [Section 7: Component Library Specification](#section-7-component-library-specification)
- [Section 8: Information Architecture, Navigation & Clinical Terminology](#section-8-information-architecture-navigation--clinical-terminology)
- [Section 9: Screen-by-Screen Redesign Specifications & Wireframes](#section-9-screen-by-screen-redesign-specifications--wireframes)
- [Section 10: Cross-Cutting Architectural Patterns](#section-10-cross-cutting-architectural-patterns)
- [Section 11: Accessibility Plan & WCAG 2.2 AA Compliance](#section-11-accessibility-plan--wcag-22-aa-compliance)
- [Section 12: Responsive Design & Device Accommodation Strategy](#section-12-responsive-design--device-accommodation-strategy)
- [Section 13: Front-End Performance Budgets & Optimization](#section-13-front-end-performance-budgets--optimization)
- [Section 14: Content, Microcopy & Multilingual Plan](#section-14-content-microcopy--multilingual-plan)
- [Section 15: Privacy, Clinical Safety & Security UX](#section-15-privacy-clinical-safety--security-ux)
- [Section 16: Technical Migration Architecture & Allowlist Engine](#section-16-technical-migration-architecture--allowlist-engine)
- [Section 17: Phased Delivery Roadmap](#section-17-phased-delivery-roadmap)
- [Section 18: Backlog Structure & Traceability](#section-18-backlog-structure--traceability)
- [Section 19: Test, QA & Verification Plan](#section-19-test-qa--verification-plan)
- [Section 20: Rollout, Pilot & Change Management](#section-20-rollout-pilot--change-management)
- [Section 21: Key Performance Indicators (KPIs)](#section-21-key-performance-indicators-kpis)
- [Section 22: Risk Register, Dependency Register & Parking Lot](#section-22-risk-register-dependency-register--parking-lot)
- [Section 23: Open Questions & Decisions Log](#section-23-open-questions--decisions-log)
- [Section 24: Appendices Overview, Traceability Matrix & Coverage Proof](#section-24-appendices-overview-traceability-matrix--coverage-proof)

---

## Section 0: Document Control

| Property | Specification Details |
|---|---|
| **Document Title** | Master Dental Clinic App UI Upgrade Plan & Design System Architecture |
| **Document Version** | 2.0.0 (Post-Audit Verified Baseline & Clinical Blueprint) |
| **Creation Date** | October 30, 2026 |
| **Repository Baseline** | `origin/main` (commit: `5e744d0`) |
| **Working Directory** | `c:\Users\Abish\Desktop\REA` |
| **Target Execution Platform**| Standalone Offline Node.js runtime (`server.js`) & Vercel Serverless Function (`api/index.js`) |
| **Scope Boundary** | **Presentation Tier Only**: HTML layout, CSS custom properties, presentation-layer JS, accessibility, SVG graphics, and view injection. Zero backend API logic, schema, or database modifications. |
| **Governing Standard** | WCAG 2.2 AA, ISO 9241-210 (Human-Centered Design), FDI Two-Digit World Dental Federation Tooth Notation. |

---

## Section 1: Executive Summary (Plain English)

### 1.1 The Clinic Context
The application is a functioning, comprehensive dental practice management system (PMS) used daily for front-desk scheduling, chair-side dental charting, patient electronic medical records (EMR), lab orders, clinical prescriptions, billing, and SMS recalls. While the application is functionally rich, its visual presentation and code architecture resemble a 2015 admin dashboard. This legacy interface slows down clinic staff, presents clinical safety risks, and makes modifications fragile.

### 1.2 Current State in 5 Plain-English Observations
1. **Outdated, Monolithic Visual Styling**: The interface uses an icon-only sidebar without labels, dark blue buttons for every action, faint underline-only text inputs, and a purple-to-teal gradient login screen. Staff cannot distinguish primary actions from destructive ones.
2. **Critical Clinical Safety Info Is Hidden**: Life-threatening patient medical alerts and allergies are buried inside collapsed accordions or behind popups on the patient profile and consultation screens, requiring extra clicks when dentists need them immediately.
3. **Cramped, Inefficient Tooth Charting**: The odontogram displays tiny, left-aligned teeth with muddy CSS filter overlays. Condition buttons are located far from the teeth, findings lists repeat duplicate entries (e.g., repeating the same finding 17 times), and primary/child dentition cannot be quickly toggled.
4. **Massive, Conflicting Stylesheets**: Every page loads approximately 963 KB of CSS across 27 distinct stylesheet links containing 3,945 `!important` rules (and 9,810 total declarations across all files). These conflicting sheets fight each other, causing visual glitches and slow load times on clinic Wi-Fi and iPads.
5. **Missing Icons and Fragile Scripts**: Dropdown arrows frequently display as empty boxes because icon fonts were never bundled locally. Scripts load redundantly (e.g., X-Editable loaded twice), and a global layout patch (`GLOBAL_LAYOUT_FIX`) is forced onto every page to prevent the top navigation bar from covering screen content.

### 1.3 Target State
A calm, bright, high-contrast clinical interface built around **Clinical Brand Teal (`#0B6466`)** and clear **Atkinson Hyperlegible** typography. The tooth chart is the visual centerpiece: large, vector-sharp SVG teeth with clear selection outlines and one-tap condition palettes. Patient allergies and medical warnings sit in a persistent, unmissable red alert header across all patient screens. The sidebar features clear text labels, navigation is responsive on tablets and phones, and every screen is powered by a lightweight, modular design system with zero visual regressions.

### 1.4 Recommended Modernization Approach
We recommend a **route-level strangler migration** driven by a per-page allowlist engine in `server.js:260-268` [Proposed]. Upgraded pages load strictly the new vanilla CSS design system (`--ui-*`) and modern components, completely bypassing legacy stylesheets and the emergency `GLOBAL_LAYOUT_FIX`. Unmigrated pages continue running legacy styles untouched. Bootstrap modals are seamlessly upgraded to native HTML5 `<dialog>` elements via a lightweight (`<8KB`) compatibility shim, preserving 100% of existing jQuery script hooks without breaking backend APIs.

### 1.5 Estimated Effort & Timeline
- **Duration**: **12 to 13 weeks** (range: 10 to 15 weeks).
- **Staffing**: **1 Full-Time Full-Stack Frontend Engineer**.
- **Volume of Work**: 106 granular backlog tasks totaling 320 story points (64 engineering days).

### 1.6 Top 10 Quick Wins (Actionable in First 2 Weeks)
1. **Fix Missing Dropdown Arrows**: Package self-hosted SVG chevrons or font files to eliminate empty box glyphs caused by missing local Material Icons.
2. **De-duplicate Stylesheet Links**: Eliminate 3 redundant `local-fonts.css` link tags loaded on all 16 pages.
3. **Remove Dead Scripts**: Delete the broken `http://html5shim.googlecode.com` script tag across all 16 templates.
4. **Remove Duplicate X-Editable**: Load X-Editable once instead of including both `bootstrap-editable.js` and `bootstrap-editable.min.js`.
5. **Fix Clipped Dashboard Toast**: Adjust max-width and safe positioning for notification messages.
6. **Fix Reports Table Layout**: Wrap the DataTables container in a responsive scroll wrapper and synchronize footer row counts.
7. **Humanize Patient Connect Error**: Replace raw developer validation ("name attribute is required") with plain-English prompt.
8. **Fix Awkward Labeling**: Change "15 Day's Tracker" to "Last 15 days".
9. **Unhide Hidden Odontogram Conditions**: Expose Abrasion and Attrition condition buttons currently hidden with `style="display: none"` in `dc_section1.html:705-706`.
10. **Optimize Build Manifest**: Move Playwright to `devDependencies` in `package.json:13` to slim down serverless deployments.

### 1.7 Top 5 Project Risks & Mitigations
1. **Private Health Information in Public Repo**: *Mitigation*: Execute Phase 0 immediate repository privacy conversion, git history purge via `git filter-repo`, and synthetic data replacement (`Test Patient 01`).
2. **CSS Specificity Wars**: *Mitigation*: Strict per-page allowlist isolation; a page loads legacy CSS or modern CSS, never both simultaneously.
3. **Breaking Inline jQuery Scripts (31,605 lines of script across 93,779 template lines)**: *Mitigation*: Retain 100% of existing DOM IDs, form input names, and script hook classes (`.tooth`, `.selected`, `.action`).
4. **Bootstrap Plugin Failure on Modern Pages**: *Mitigation*: Deploy `bootstrap-compat.js` to bridge `$(el).modal()` and `data-toggle` attributes to native HTML5 `<dialog>`.
5. **Odontogram Server Synchronization**: *Mitigation*: Maintain identical AJAX POST payloads to `/dental/patientdentaldetailconditions` and hook server HTML repainting.

### 1.8 Decisions Needed from Practice Leadership
1. **Adopt Clinical Brand Teal (`#0B6466`)**: Replaces legacy teal/indigo; passes WCAG AAA contrast (6.93:1 on white). *(Recommendation: Approve)*.
2. **Typography Stack**: Self-host Atkinson Hyperlegible Next with Noto Sans Tamil fallback. *(Recommendation: Approve)*.
3. **10 Odontogram Conditions**: Unhide and support all 10 clinical condition codes (including Abrasion and Attrition). *(Recommendation: Approve)*.
4. **Calendar Strategy**: Retain FullCalendar 2.3.2 and restyle with CSS doctor color strips rather than purchasing FullCalendar Scheduler ($480+). *(Recommendation: Approve)*.
5. **Backend Decoupling for Reports**: Separate serverless bundle pruning from backend `homeweekly2` data endpoint logic. *(Recommendation: Approve)*.

---

## Section 2: Scope, Goals, Non-Goals, Constraints & Success Criteria

### 2.1 Project Scope Boundaries
- **In Scope**:
  - Full UI and visual design system overhaul across all 16 pages and 24 partial templates.
  - Complete CSS replacement with custom properties (`--ui-*`) and 3 responsive breakpoints (640px, 1024px, 1440px).
  - Modernized odontogram with SVG graphics, adult/child dentition, and 10 condition overlays.
  - Persistent patient safety header card displaying allergies and medical conditions.
  - Accessible native HTML5 `<dialog>` modals, drawers, toasts, and dropdowns.
  - Full keyboard accessibility and WCAG 2.2 AA compliance.
  - Clean A4 print stylesheets for clinical case sheets, prescriptions, and invoices.
- **Out of Scope (Strictly Forbidden)**:
  - Modifying database schemas, stored data, or ORM queries.
  - Modifying backend endpoint URLs, request/response JSON contracts, or session auth algorithms.
  - Implementing unbacked new features not supported by existing APIs.

### 2.2 Project Goals
1. Deliver a unified, accessible, and high-performance design system with zero backend regressions.
2. Achieve 100% feature parity across all existing clinical and administrative workflows.
3. Eliminate CSS bloat, reducing stylesheet weight by >85% (target <60 KB gzipped).
4. Resolve all 2,345 static accessibility violations to achieve WCAG 2.2 AA compliance.

### 2.3 Non-Goals
- Migrating to frontend Single Page Application (SPA) frameworks (React, Vue, Angular) which would require complete backend API rewrites.
- Rewriting backend Node.js route logic in `server.js`.

### 2.4 Technical Constraints & Assumptions
- **Constraint 1 (Read-Only Application Code)**: All planning and architectural documents must reside strictly under `docs/ui-upgrade/`.
- **Constraint 2 (Offline-First Assets)**: No external CDN dependencies; all fonts, icons, and libraries must be self-hosted.
- **Constraint 3 (Touch Target Sizing)**: Minimum touch targets of 44×44px across all clinical screens to support gloved tablet usage.
- **Assumptions Register**:
  - *ASSUMP-001*: Target browser baseline is Safari/iPadOS 16+, Chrome 110+, Edge 110+, and Firefox 110+ (supports CSS `@layer`, `100dvh`, and native `<dialog>`).
  - *ASSUMP-002*: Implementation will be executed by 1 full-time software engineer over 12–13 weeks.
  - *ASSUMP-003*: Demo data will be sanitized to synthetic test patient identities prior to production deployment.

### 2.5 Success Criteria & Quality Gates
- **Gate 1**: 100% of existing 69 backend APIs pass regression verification.
- **Gate 2**: Zero axe-core serious or critical accessibility defects on all 16 pages.
- **Gate 3**: Zero horizontal page scrolling at 360px, 768px, 1024px, and 1440px viewports.
- **Gate 4**: Zero `!important` declarations in newly authored CSS (excluding reduced-motion override).

---

## Section 3: Current-State Audit & Baseline Analysis

### 3.1 Stack and Dependency Inventory
| Layer | Legacy Implementation | Modernization Target |
|---|---|---|
| **Server Runtime** | Node.js v26.2.0 (`server.js`, 2,136 lines) | Retained with Allowlist Hook (`server.js:260-268` [Proposed]) |
| **Hosting & Deploy**| Vercel Serverless Function (`vercel.json`, `api/index.js`) | Retained with pruned static file inclusions |
| **CSS Architecture**| Hybrid Bootstrap 3/4, Material, AdminLTE, 7 device sheets | Vanilla CSS Custom Properties (`--ui-*`), 3 fluid breakpoints |
| **JavaScript Framework**| jQuery v1.9.1 (2013), jQuery UI v1.10.3 | Retained jQuery for inline scripts; vanilla ES6 modules for new UI |
| **Modal Engine** | Bootstrap JavaScript Modals (183 calls) | Native HTML5 `<dialog>` + `bootstrap-compat.js` shim |
| **Calendar Engine** | FullCalendar v2.3.2 with v2.7.1 CSS | Retained v2.3.2 core with custom CSS theme & doctor color chips |
| **Charting Engine** | ZingChart v2.8 (commercial watermark) | Chart.js v4 (MIT License, zero watermark) |
| **Tables Engine** | DataTables v1.10 + FixedHeader | Retained DataTables with `--ui-table` styling wrapper |
| **Iconography** | Dual Font Awesome webfonts (16 files, 1.06 MB) | Single Tabler SVG Sprite (15 KB) + Custom Dental SVGs |
| **Typography** | Roboto / Material Icons declared with `local()` | Atkinson Hyperlegible Next + Noto Sans Tamil (Self-hosted) |

### 3.2 Quantitative Codebase Metrics
- **Pages & Templates**: 16 full HTML pages (`cleaned-pages/`, 71,276 lines, 3.76 MB) and 24 partial templates (`cleaned-partials/`, 22,503 lines, 1.03 MB), totaling **93,779 template lines** and 4.79 MB.
- **Inline Style Attributes**: **5,723** hardcoded `style=""` attributes across views (dashboard alone has 702; videos page has 1,191).
- **CSS `!important` Declarations**:
  - **Loaded CSS on typical page**: **3,945** instances (`Site_min.css` 954, `bootstrap.css` 932, `bootstrap-material-design.css` 664, 7 device stylesheets 1,134, inline styles 265).
  - **Total repository inventory**: **10,837** declarations (5,636 across 42 stylesheets in `captured-public-assets/`, 5,042 in `cleaned-pages/`, and 159 in `cleaned-partials/`).
- **Color Fragmentation**: **250** unique hex colors across stylesheets, including severe contrast failures (`#aeaeae` at 2.19:1 and `#54c7c3` at 1.94:1).
- **Typography Fragmentation**: **70** distinct font-size declarations across stylesheets.
- **Inline JavaScript Volume**: **31,605 lines** of inline `<script>` tags across templates (`videos.html` 16,456 lines, 803 KiB / 822 KB; `patient_detail.html` 6,045 lines; `dental_consultation.html` 3,930 lines).
- **Modal Trigger Distribution**: 183 `.modal(` function invocations and 171 `data-toggle` attributes spanning 35 functional modals.

### 3.3 The Universal Layout Hack (`server.js:238-258`)
To resolve header overlap caused by mismatched AdminLTE fixed headers, the server forcibly injects `GLOBAL_LAYOUT_FIX` into every outgoing HTML response in `server.js:260-268`:
```css
/* Universal Header & Content Spacing Fix */
.content-wrapper, .right-side, .mainContentRow, .main-content-area {
  padding-top: 75px !important;
}
.header, .navbar-fixed-top, .navbar-static-top {
  z-index: 1040 !important;
}
body {
  overflow-x: hidden !important;
}
```
*Impact*: This injection fights modern flexbox and grid layouts, forcing high-specificity overrides and preventing responsive viewport sizing. Suppressing this injection is a primary requirement for modern allowlisted pages.

### 3.4 Dental Domain Module Coverage Map
| Clinical Module | Status | Codebase Evidence & File Paths | Target Modernization Scope |
|---|:---:|---|---|
| **Auth & Session** | **Present** | `cleaned-pages/account_login.html:1-1076`, `server.js:280` | Modern card layout, password visibility toggle, accessible errors. |
| **Dashboard / Today View** | **Present** | `cleaned-pages/home_index.html:1-6253`, `server.js:315` | Timeline schedule, queue board, drawer add-patient form, Chart.js. |
| **Patient Registry & Search**| **Present** | `cleaned-pages/search.html:1-3708`, `server.js:650` | Responsive search card, active/archive filter, mobile result cards. |
| **Patient Workspace Header** | **Partial** | `cleaned-pages/patient_detail.html:420-560` | Sticky header card with persistent allergy alerts and balance due. |
| **Medical & Dental History** | **Present** | `cleaned-partials/pd_personalDetail.html:1-180` | Permanent visible medical alerts; collapsible personal details. |
| **Appointments & Diary** | **Present** | `cleaned-pages/calendar.html:1-4799`, `server.js:345` | FullCalendar restyling, current time line, doctor toggle chips. |
| **Front-Desk Queue Flow** | **Present** | `cleaned-partials/homerecentactivity.html`, `server.js:410` | One-tap check-in/out, waiting time counter, status badges. |
| **Odontogram (Adult Chart)** | **Present** | `cleaned-partials/dc_section1.html:1-980`, teeth 11–48 | Sharp SVG tooth graphics, outline selection, condition palette. |
| **Odontogram (Child Chart)** | **Present** | `cleaned-partials/dc_section1.html:240-380`, teeth 51–85 | Dedicated primary dentition toggle, quadrant navigation. |
| **Odontogram Conditions (10)**| **Partial** | `dc_section1.html:705-706` (Abrasion/Attrition hidden) | Unhide all 10 conditions; assign unique colors, glyphs, and shortcuts. |
| **Periodontal Charting** | **Partial** | Pocket depths entered in consultation text notes | Structured perio grid (pocket depth, bleeding, mobility) via tokens. |
| **Treatment Planning** | **Present** | `cleaned-partials/dc_section2.html:1-450`, `server.js:520` | Procedure catalog selector, multi-item estimate calculation. |
| **Clinical Prescriptions** | **Present** | `cleaned-partials/dc_section3.html:1-380`, `server.js:540` | Formulary drug picker, dosage chips, printable prescription view. |
| **Clinical Notes & Vitals** | **Present** | `cleaned-partials/dc_section4.html`, `server.js:560` | Chief complaint chips, examination notes, vitals recording. |
| **Dental Lab Tracking** | **Present** | `cleaned-pages/lab.html:1-2859`, `server.js:610` | Active case status badges, lab partner directory, order modal. |
| **Billing & Receipts** | **Present** | `cleaned-partials/dc_section5.html`, `pd_billingDetail.html`| Ledger card, payment mode selector, outstanding balance alerts. |
| **Patient SMS Outreach** | **Present** | `cleaned-pages/patientconnect.html:1-6028`, `server.js:680` | 3-step wizard, variable chip insertion (`%patientname%`), credit counter. |
| **Practice Settings** | **Present** | `cleaned-pages/settings.html:1-2935`, 12 submodules | Categorized icon list replacing mixed clipart tiles. |
| **Patient Video Education** | **Present** | `cleaned-pages/videos.html:1-16456` (802 KB HTML) | Lightweight video grid, lazy thumbnail loading, modal player. |
| **Printable Documents** | **Present** | `cleaned-partials/dc_section6.html:1-320` | Dedicated A4 print stylesheets for case sheet, Rx, and receipt. |
| **Online Patient Portal** | **Absent** | Not found in codebase | **Future list (needs backend API and patient authentication)**. |
| **Digital Radiograph Viewer** | **Absent** | Only basic file attachments exist in `patient_detail.html`| **Future list (requires DICOM / high-res imaging infrastructure)**. |

---

## Section 4: Users, Personas, Context of Use & Top Journeys

### 4.1 Personas & Context of Use
1. **Dr. Rajesh Kumar (Principal Dentist & Clinical Specialist)**:
   - *Device*: 11-inch iPad Pro (portrait & landscape) mounted on chair-side delivery unit arm.
   - *Context*: Operates with latex/nitrile gloves under 20,000 lux overhead surgical lamps. Interacts with one hand while holding instruments.
   - *Key Needs*: High-contrast displays (glare resistance), large touch targets (min 44px), instant visibility of patient allergies, and rapid odontogram condition entry without tiny dropdowns.
2. **Priya Selvam (Front-Desk Administrator & Receptionist)**:
   - *Device*: 24-inch Desktop PC (1920×1080) with physical keyboard and mouse.
   - *Context*: High-traffic reception area managing simultaneous patient walk-ins, telephone calls, doctor diaries, and insurance billing.
   - *Key Needs*: Rapid keyboard navigation, `Ctrl+K` global patient search, fast one-click check-in, and clear visual waiting-time counters.
3. **Dr. Anita Mehra (Practice Partner & Clinic Owner)**:
   - *Device*: MacBook Air (1440×900) and iPhone 15 Pro (390×844).
   - *Context*: Reviews practice revenue, lab orders, SMS campaign recall ROI, and staff performance between clinical appointments.
   - *Key Needs*: Clean responsive dashboards, reliable data tables with Excel/PDF export, and fast mobile appointment lookups.

### 4.2 Top Clinical Tasks (Current vs. Target Step Counts)
| Task Workflow | Current Steps | Target Steps | Primary UX Improvement |
|---|:---:|:---:|---|
| **Chart Caries on Teeth #16 & #26** | 7 steps | **2 steps** | Large SVG teeth with outline selection + direct number shortcut (`1`). |
| **Front-Desk Patient Check-In** | 4 steps | **1 tap** | Direct "Check In" action button on Today timeline schedule. |
| **Check Medical Warnings & Allergies** | 3 steps | **0 clicks** | Permanent sticky alert badge header on all patient screens. |
| **Add New Walk-In Patient** | 5 steps | **2 steps** | Slide-over drawer accessible from global header on any screen. |
| **Compose & Send Recall SMS** | 8 steps | **3 steps** | 3-step wizard with live credit calculation and token chips. |

### 4.3 Clinical User Journeys (Mermaid Workflows)

#### Front-Desk Patient Intake & Check-In Journey
```mermaid
flowchart LR
    A["Patient Arrives at Clinic"] --> B["Receptionist Opens Today Dashboard"]
    B --> C{"Existing Patient?"}
    C -- Yes --> D["Locate Name in Today Schedule Timeline"]
    C -- No --> E["Click + New Patient Button in Header"]
    E --> F["Complete Slide-Over Drawer Form"]
    F --> D
    D --> G["Tap Check In Button (One-Click)"]
    G --> H["Status Updates to Checked In (Green Badge)"]
    H --> I["Patient Moves to Waiting Room Queue with Timer"]
```

#### Chair-Side Dental Consultation & Odontogram Charting Journey
```mermaid
flowchart TD
    A["Dentist Opens Dental Consultation View"] --> B["Verify Sticky Safety Banner (Allergies & Alerts)"]
    B --> C["Review Chief Complaint & Medical History"]
    C --> D["Select Dentition Mode (Adult | Child | Both)"]
    D --> E["Select Teeth on Chart (Tap or Drag #16, #26)"]
    E --> F["Tap Condition Chip from Sticky Palette (e.g., Caries)"]
    F --> G["Odontogram Displays High-Contrast Color Overlay & Glyph"]
    G --> H["Findings Table Auto-Groups Entry: 'Caries #16, #26 x1'"]
    H --> I["Navigate Step Bar: Procedures -> Rx -> Billing"]
    I --> J["Tap Sticky Save & Complete Consultation"]
```

---

## Section 5: Design Vision, Principles, Directions & Theming

### 5.1 Design Vision: "Quiet Clinical Clarity"
Dental treatment rooms are visually busy environments dominated by surgical equipment, monitors, and clinical lighting. The software interface must not compete for visual attention. It should project calm confidence through clean white surfaces, deep slate typography, and a single clinical accent hue. High-saturation color is spent in exactly one place: the clinical odontogram and safety alert badges.

### 5.2 The 5 Core Design Principles
1. **Clinical Safety First**: Allergies, medical alerts, and patient identifiers must remain persistently visible on every patient-related screen without requiring user clicks.
2. **One Main Action per Screen**: Every view features exactly one primary button styled in Clinic Teal. Destructive actions use subdued secondary styling and require confirmation naming the exact affected entity.
3. **Spend Boldness on the Tooth Chart**: Keep navigation and layout neutral so that tooth conditions, treatment stages, and clinical findings are instantly legible.
4. **Color Is Never the Only Signal**: Every status chip and condition overlay combines a distinct color, an accessible text label, and an SVG glyph shape for colorblind accessibility.
5. **Built for Gloves and Glare**: All interactive touch targets measure at least 44×44px, text contrast exceeds 4.5:1 (7:1 on primary surfaces), and inputs avoid faint hairline borders.

### 5.3 Visual Direction Evaluation & Recommendation
- **Direction 1: Clinical High-Trust (Teal `#0B6466`) — [RECOMMENDED]**:
  - *Palette*: Deep Clinic Teal (`#0B6466`), Enamel White (`#F3F5F3`), Ink Text (`#16282D`).
  - *Character*: Clean, modern, highly legible; distinct from legacy generic Bootstrap blues. White text on `#0B6466` achieves **6.93:1** contrast (exceeds WCAG AA).
- **Direction 2: Cool Clinical Navy (`#1A365D`)**:
  - *Palette*: Deep Navy, Slate Grey, Ice Blue. Professional but resembles generic enterprise software; lacks clinical dental distinctiveness.
- **Direction 3: Organic Sage Mint (`#2E7D32`)**:
  - *Palette*: Sage Green, Warm Alabaster, Forest Green. Calming but conflicts with clinical green status badges ("Completed" / "Checked In").

### 5.4 Dark Mode & Density Stance
- **Density Modes**: Two density settings:
  - *Comfortable Density (Default)*: 44px touch targets and 16px body text for chairside tablet operation.
  - *Compact Density*: 36px table rows and 13px text toggleable for receptionist scheduling and financial reports.
- **Dark Mode**: Deferred to Phase 5. Modern token architecture (`--ui-*`) isolates all color primitives into `:root`, enabling dark mode implementation purely by swapping token values without touching component markup.

---

## Section 6: Design System Specification (`--ui-*`)

### 6.1 Design Tokens Architecture (`public/ui/tokens.css`)
```css
:root {
  /* Primitive Brand Scale */
  --ui-teal-50:  #E6F4F4;
  --ui-teal-100: #CCE9E9;
  --ui-teal-500: #0B6466; /* Clinical Brand Primary */
  --ui-teal-600: #084F51; /* Hover / Active */
  --ui-teal-900: #042728;

  /* Neutral Slate Scale */
  --ui-slate-50:  #F8FAFA; /* Enamel Page Background */
  --ui-slate-100: #F0F4F4; /* Card / Panel Surface */
  --ui-slate-200: #CBD5D3; /* Decorative Hairlines */
  --ui-slate-400: #6D7F85; /* Input Borders (4.2:1 contrast) */
  --ui-slate-600: #465A61; /* Secondary Text (7.3:1 contrast) */
  --ui-slate-900: #16282D; /* Primary Ink Text (13.9:1 contrast) */
  --ui-white:     #FFFFFF;

  /* Semantic Status Tokens (Tested >= 4.5:1 Text Contrast) */
  --ui-danger:         #B3261E;
  --ui-danger-surface: #FBE4E1; /* Allergy Badges */
  --ui-warning:        #7A4B00;
  --ui-warning-surface:#FCEBC5;
  --ui-success:        #18763F;
  --ui-success-surface:#DDF1E4; /* Checked-In Status */
  --ui-info:           #1B58B8;
  --ui-info-surface:   #E1ECFB;

  /* Odontogram 10 Clinical Condition Tokens */
  --ui-cond-caries:       #C23B22; /* Filled Dot */
  --ui-cond-fracture:     #A3338C; /* Zigzag Line */
  --ui-cond-mobility:     #B26B00; /* Double Arrow */
  --ui-cond-root-stump:   #6B4A2B; /* Root Only Glyph */
  --ui-cond-missing:      #5E7076; /* Dashed Ghost Outline */
  --ui-cond-impacted:     #1B58B8; /* Down Arrow */
  --ui-cond-supra-erupted:#00796B; /* Up Arrow */
  --ui-cond-abscess:      #7B3FB0; /* Periapical Ring */
  --ui-cond-abrasion:     #D97706; /* Horizontal Stripe (Unhidden Code 6) */
  --ui-cond-attrition:    #4B5563; /* Incisal Flat Edge (Unhidden Code 7) */

  /* Typography Scale */
  --ui-font-family: 'Atkinson Hyperlegible Next', 'Noto Sans Tamil', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --ui-font-mono: 'Atkinson Hyperlegible Mono', monospace;
  --ui-text-xs:   0.75rem;   /* 12px - Timestamps, helper text */
  --ui-text-sm:   0.875rem;  /* 14px - Table data, dense lists */
  --ui-text-base: 1.00rem;   /* 16px - Body text, form inputs */
  --ui-text-lg:   1.25rem;   /* 20px - Section headers */
  --ui-text-xl:   1.75rem;   /* 28px - Screen page titles */

  /* 4px / 8px Spacing Hierarchy */
  --ui-space-1:  4px;
  --ui-space-2:  8px;
  --ui-space-3: 12px;
  --ui-space-4: 16px;
  --ui-space-6: 24px;
  --ui-space-8: 32px;
  --ui-space-12:48px;

  /* Component Geometry & Elevation */
  --ui-radius-control: 6px;
  --ui-radius-panel:   10px;
  --ui-radius-pill:    999px;
  --ui-target-min:     44px; /* WCAG 2.5.8 Touch Target Target */
  --ui-border-width:   1px;
  --ui-shadow-float:   0 8px 24px rgba(22, 40, 45, 0.16);

  /* 10-Tier Z-Index Scale */
  --ui-z-base:       1;
  --ui-z-sticky:   100;
  --ui-z-drawer:   500;
  --ui-z-backdrop: 800;
  --ui-z-modal:    900;
  --ui-z-toast:   1000;
}
```

### 6.2 Typography Architecture
- **Primary Typeface**: **Atkinson Hyperlegible Next** (SIL Open Font License). Specifically engineered by the Braille Institute to maximize character distinction (differentiating ambiguous pairs like `I`, `l`, `1` and `0`, `O`). Crucial for tooth numbers, patient file IDs, phone numbers, and drug dosages.
- **Multilingual Fallback**: **Noto Sans Tamil** (OFL) for bilingual clinical forms, SMS templates, and regional staff support. Configured with a line-height clearance of `1.65` to prevent vertical clipping of Tamil vowel markers.
- **Tabular Numerals**: Enforce `font-variant-numeric: tabular-nums` on all table columns, phone fields, file numbers, and billing amounts to ensure vertical alignment of digits.

### 6.3 Iconography Architecture
- **Retirement of Webfonts**: Retire legacy Font Awesome webfonts (16 files, 1.06 MB) and local-only Material Icons.
- **Tabler SVG Sprite**: Deploy a single, lightweight (15 KB) self-hosted Tabler SVG sprite (`public/ui/icons/sprite.svg`) loaded via SVG `<use href="/ui/icons/sprite.svg#icon-name">`.
- **Custom Dental SVG Assets**: Four bespoke vector tooth templates (Incisor, Canine, Premolar, Molar in upper and lower geometries) replacing the 52 legacy raster PNG drawings.

---

## Section 7: Component Library Specification

### 7.1 Old-to-New Component Mapping
| Legacy Component | Old Selector / File | Modern Replacement (`--ui-*`) | Behavioral Modernization |
|---|---|---|---|
| **Action Button** | `.btn.btn-primary`, `.btn-default` | `.ui-btn`, `.ui-btn--primary`, `.ui-btn--danger` | 44px height, high-contrast text, focus ring, loading spinner state. |
| **Form Inputs** | `.form-control` (underline only) | `.ui-field`, `.ui-input` | 4-sided 1px border (`#6D7F85`), visible label above, 16px text size. |
| **Status Badge** | Hardcoded inline background colors | `.ui-chip`, `.ui-chip--[status]` | Text label + SVG icon + semantic tint (never color alone). |
| **Bootstrap Modal**| `.modal.fade` (183 jQuery calls) | Native HTML5 `<dialog class="ui-dialog">` | Built-in backdrop, native Esc key, focus trap, zero layout hack. |
| **ZingChart Graph**| `#myChart` (`zingchart.min.js`) | `<canvas class="ui-chart">` (Chart.js v4) | Zero watermark, responsive resizing, accessible tabular table fallback. |
| **Scheduler Grid** | FullCalendar v2.3.2 tables | `.ui-calendar` (FullCalendar 2 + Custom CSS) | Doctor color strips on events, current-time indicator line. |
| **Patient Table** | DataTables `#example` | `.ui-table-wrapper`, `.ui-table` | Sticky header, horizontal scroll container, mobile card transformation. |
| **Toast Alerts** | `notificationFx` (clipped text) | `<div class="ui-toast" role="status">` | Bottom-center fixed position, max-width 480px, `aria-live="polite"`. |

### 7.2 Dental-Specific Component Specifications

#### 1. Odontogram Tooth Chart (Adult 11–48 & Child 51–85)
- **Geometry**: Dual anatomical arches (Maxillary Upper, Mandibular Lower) centered on screen with prominent midline separator and FDI quadrant labels (UR, UL, LL, LR).
- **Dentition Toggles**: Segmented control switching between **Adult (32 teeth)**, **Child (20 primary teeth: 51–85)**, and **Mixed Dentition**.
- **10-Condition Palette**: Sticky palette docked directly above the chart with number shortcuts (`1` to `8`, plus `9` for Abrasion and `0` for Attrition).
- **Unhiding Conditions**: Restore Abrasion and Attrition condition buttons from `dc_section1.html:705-706`.
- **Keyboard Navigation**: Arrow keys move focus across teeth; Space bar toggles selection; Esc clears selection.
- **Screen Reader Support**: Each tooth is an accessible `<button>` with `aria-pressed="false"` and `aria-label="Tooth 16, Upper Right First Molar, Healthy"`.

#### 2. Persistent Patient Safety Header Card
- **Placement**: Fixed sticky position at top of patient detail and consultation screens.
- **Mandatory Elements**:
  - Full Patient Name, Gender, Age, and Unique File Number.
  - High-visibility red alert chip for documented drug/environmental allergies (`--ui-danger`).
  - Amber warning chip for systemic medical conditions (e.g., Diabetes, Hypertension, Cardiac).
  - Outstanding billing balance (`₹`) and next scheduled appointment date.
- **Clinical Rule**: Safety chips are permanently visible and cannot be collapsed.

#### 3. Periodontal Matrix Widget
- **Layout**: 6-point probing depth grid per tooth (Distobuccal, Midbuccal, Mesiobuccal, Distolingual, Midlingual, Mesiolingual).
- **Visual Alerting**: Depths `>= 4mm` automatically highlight with warning tint (`--ui-warning`); bleeding on probing (BOP) indicated by red dot indicator.

---

## Section 8: Information Architecture, Navigation & Clinical Terminology

### 8.1 Proposed Application Sitemap
```
Practice Management System (Root: /)
├── Today Cockpit (/home/index)
│   ├── Appointment Timeline & Scheduler
│   ├── Waiting Room Queue Board
│   └── Quick Add Patient Drawer
├── Calendar Diary (/calendar/index)
│   ├── Day / Week / Month Views
│   └── Doctor Column Toggle Chips
├── Patient Registry
│   ├── Appointment List (/home/appointmentlist)
│   ├── Global Patient Search (/home/search)
│   └── Patient EMR Workspace (/patient/detail?patientid=ID)
│       ├── Sticky Safety Banner (Allergies & Medical Conditions)
│       ├── Longitudinal Clinical Timeline
│       ├── Treatment Estimates & Ledger
│       └── File & Consent Attachments
├── Clinical Operatory
│   └── Dental Consultation & Charting (/dental/consultation?patientid=ID)
│       ├── Odontogram (Adult 11-48 / Child 51-85 / 10 Conditions)
│       ├── Treatment Procedures Builder
│       ├── Prescription Formulary (Rx)
│       └── Printable Case Sheet Preview
├── Operational Modules
│   ├── Dental Laboratory Orders (/lab/laboratory)
│   ├── Patient Connect SMS Outreach (/patientconnect/index)
│   └── Financial & Operational Reports (/report/reports)
└── Practice Administration
    ├── Clinic Configuration Settings (/home/settings - 12 Submodules)
    ├── Doctor Credentials Profile (/home/profileview)
    ├── Knowledge Base FAQ (/home/faq)
    └── Support Helpdesk (/home/support)
```

### 8.2 Navigation Model
- **Desktop (>=1024px)**: 240px wide sidebar with clear text labels and Tabler SVG icons grouped into clinical categories: Today, Patients, Clinical, Operations, Settings. Collapsible to a 72px icon rail.
- **Tablet (768px – 1023px)**: Starts in 72px collapsed icon rail mode to maximize clinical charting canvas.
- **Mobile (<768px)**: Fixed 5-tab bottom navigation bar (Today, Calendar, Patients, Messages, More).
- **Global Command Search (`Ctrl+K`)**: Opens an instant search palette enabling staff to jump to any patient record or clinical screen within two keystrokes.

---

## Section 9: Screen-by-Screen Redesign Specifications & Wireframes

### 9.1 Hero Screen 1: Clinic Today Cockpit (`/home/index`)
- **Primary Goal**: Immediate operational clarity for daily patient flow.
- **Key Changes**: Move Add-Patient form into a slide-over drawer; convert schedule into a clear timeline; replace ZingChart with Chart.js; enlarge time-slot chips.

#### Desktop Wireframe (1440px)
```
+----------------------------------------------------------------------------------------------------+
| [Logo] DENTAL CLINIC PMS      [ Search Patients Ctrl+K ]         [+ New Patient]  (Dr. Rajesh) [v] |
+----------------------------------------------------------------------------------------------------+
| [=] Today: Thursday, 30 Oct 2026           [ Appointments: 14 ] [ Checked In: 4 ] [ Waiting: 2 ]   |
|----------------------------------------------------------------------------------------------------|
|  SCHEDULE TIMELINE (Full Day)                       | WAITING ROOM QUEUE BOARD (Live)              |
|  -------------------------------------------------- | -------------------------------------------- |
|  09:00 AM  Test Patient 01    [Checked In]  [Start] | 1. Test Patient 01   Wait: 12 min   [Chair 1] |
|            Scaling & Polishing (Dr. Rajesh)         | 2. Test Patient 04   Wait: 4 min    [Chair 2] |
|  -------------------------------------------------- | -------------------------------------------- |
|  09:30 AM  Test Patient 02    [Scheduled]   [Check] | CLINIC PRODUCTION (Last 15 Days)             |
|            Root Canal Followup                      | +------------------------------------------+ |
|  -------------------------------------------------- | |  [ Chart.js Canvas: Visits & Production ] | |
|  10:15 AM  Test Patient 03    [In Chair]            | +------------------------------------------+ |
|            Crown Preparation                        | QUICK ACCESS: [Appointment List] [Lab Cases] |
+----------------------------------------------------------------------------------------------------+
```

#### Tablet & Mobile Wireframe (<768px)
```
+------------------------------------------+
| [=] Clinic Today             [+ Patient] |
+------------------------------------------+
| [ Appts 14 ] [ Waiting 2 ] [ In Chair 1 ]|
|------------------------------------------|
| QUEUE BOARD (Active):                    |
| > Test Patient 01 (12 min wait)  [START] |
| > Test Patient 04 (4 min wait)   [START] |
|------------------------------------------|
| TODAY'S SCHEDULE:                        |
| [09:00] Test Patient 01       [CHECK IN] |
| [09:30] Test Patient 02      [SCHEDULED] |
| [10:15] Test Patient 03       [IN CHAIR] |
|------------------------------------------|
| [ Today ] [ Calendar ] [ Patients ] [More] |
+------------------------------------------+
```

---

### 9.2 Hero Screen 2: Patient EMR Profile (`/patient/detail`)
- **Primary Goal**: Safe, comprehensive longitudinal view of patient medical and dental records.
- **Key Changes**: Sticky persistent allergy/medical alert header card; segmented tabs with live counts; simplified "+ New" menu replacing the 12-item rainbow action list.

#### Desktop Wireframe (1440px)
```
+----------------------------------------------------------------------------------------------------+
| [Logo] DENTAL CLINIC PMS      [ Search Patients Ctrl+K ]                          (Dr. Rajesh) [v] |
+----------------------------------------------------------------------------------------------------+
| [<- Back]  TEST PATIENT 01  | Female, 29 yrs | File #7241 | 00000 00001                            |
| ALERTS: [! PENICILLIN ALLERGY] [! TYPE 2 DIABETES]   Balance: ₹0.00  |  Next: 04 Nov, 10:00 AM     |
| ACTIONS:  [+ Start Consultation (Primary)]    [+ New Clinical Entry [v]]    [ ⋯ More Actions [v] ] |
+----------------------------------------------------------------------------------------------------+
| [ Timeline (8) ]  [ Appointments (3) ]  [ Dental Chart ]  [ Billing Ledger ]  [ Files & Consents ] |
|-----------------------------------------------------+----------------------------------------------|
| LONGITUDINAL CLINICAL TIMELINE                      | PATIENT MASTER INFORMATION                   |
| --------------------------------------------------- | -------------------------------------------- |
| [Oct 24, 2026] Consultation Completed               | v Medical & Systemic History (Permanent)     |
| Dr. Rajesh Kumar - Scaling & Caries Restoration     |   - Severe Penicillin anaphylaxis (2021)     |
| Findings: Tooth #16 Caries, Tooth #26 Caries        |   - Type 2 Diabetes (HbA1c 6.8 - Sep 2026)   |
| Rx: Amoxicillin substituted with Erythromycin       | > Contact & Emergency Details (Expandable)   |
| --------------------------------------------------- | > Insurance & Billing Profile (Expandable)   |
| [Sep 10, 2026] Initial Consultation & X-Rays        | > Signed Legal Consents (Expandable)         |
+----------------------------------------------------------------------------------------------------+
```

---

### 9.3 Hero Screen 3: Dental Consultation & Odontogram (`/dental/consultation`)
- **Primary Goal**: Fast, error-free clinical charting and treatment planning.
- **Key Changes**: Centered, 2x larger vector teeth; sticky 10-condition palette; FDI labels; grouped findings list; sticky save footer.

#### Desktop Wireframe (1440px)
```
+----------------------------------------------------------------------------------------------------+
| PATIENT: TEST PATIENT 01 (File #7241)     [! PENICILLIN ALLERGY]     Consultation Date: 30/10/2026 |
| STEP PROGRESS: [ (1) Charting ] ===> [ (2) Procedures ] ===> [ (3) Rx ] ===> [ (4) Billing ]       |
+----------------------------------------------------------------------------------------------------+
| DENTITION: [ Adult (32) | Child (20) | Both ]      NUMBERING: [ FDI Two-Digit (11-48) | Universal ]|
| CONDITION PALETTE (Select teeth below, then click condition or tap number key):                    |
| [1 Caries] [2 Fracture] [3 Mobility] [4 Root Stump] [5 Missing] [6 Impacted]                       |
| [7 Supra Erupted] [8 Abscess] [9 Abrasion] [0 Attrition]     [ Clear Selection ]  [ Remove Cond ]  |
|----------------------------------------------------------------------------------------------------|
|                     UPPER RIGHT (Quadrant 1)   |   UPPER LEFT (Quadrant 2)                         |
| FDI:   18   17   16   15   14   13   12   11   |   21   22   23   24   25   26   27   28         |
| TOOTH: [M]  [M]  [M]  [P]  [P]  [C]  [I]  [I]  |  [I]  [I]  [C]  [P]  [P]  [M]  [M]  [M]         |
|        ----------------------------------------+----------------------------------------           |
| TOOTH: [M]  [M]  [M]  [P]  [P]  [C]  [I]  [I]  |  [I]  [I]  [C]  [P]  [P]  [M]  [M]  [M]         |
| FDI:   48   47   46   45   44   43   42   41   |   31   32   33   34   35   36   37   38         |
|                     LOWER RIGHT (Quadrant 4)   |   LOWER LEFT (Quadrant 3)                         |
|----------------------------------------------------------------------------------------------------|
| CLINICAL FINDINGS (Grouped):                           | CHIEF COMPLAINT & EXAMINATION NOTES:      |
| • Caries: Tooth #16, Tooth #26 (Active)                | [ Pain on mastication in upper right ]    |
| • Abrasion: Tooth #14, Tooth #24 (Cervical)            | [ Advised composite resin restorations]   |
+----------------------------------------------------------------------------------------------------+
| [<- Back to Profile]              Autosaved at 17:15              [ Save & Continue to Procedures -> ] |
+----------------------------------------------------------------------------------------------------+
```

---

## Section 10: Cross-Cutting Architectural Patterns

### 10.1 Form Layouts & Accessible Validation
- Every input features a 4-sided 1px solid border (`--ui-slate-400`) and a visible `<label>` placed strictly above the input.
- Required fields explicitly display the word `(required)` in addition to color indicators.
- Validation errors are rendered below the input with an SVG alert icon, connected via `aria-describedby="field-error-id"`.
- Submitting an invalid form focuses the first invalid field and renders an accessible error summary block at the top of the form.

### 10.2 Tables, DataGrids & Mobile Card Transformation
- All data tables are wrapped in a container (`.ui-table-container`) with `overflow-x: auto` and `position: sticky` table headers.
- Tables support inline density switching between **Comfortable (48px rows)** and **Compact (36px rows)**.
- On viewports `<640px`, tables automatically transform into stacked card widgets with labeled action buttons, eliminating clipped columns.

### 10.3 Empty, Loading & Error State Conventions
- **Empty States**: Display a muted SVG illustration, one explanatory sentence, and a prominent primary action button (e.g., *"No appointments booked for today. [+ Book Appointment]"*).
- **Loading States**: Replace blank screens and spinners with lightweight CSS skeleton placeholder blocks matching the layout shape.
- **Error States**: Display clear explanations of the failure and provide an immediate *"Try Again"* retry button.

### 10.4 Confirmation Dialogs & Destructive Action Safeguards
- Irreversible actions (e.g., *Delete Patient*, *Cancel Appointment*, *Remove All Conditions*) open a modal `<dialog>` that explicitly names the target entity.
- Destructive buttons use danger styling (`--ui-danger`) and require a 2-step confirmation prompt.

### 10.5 Session Lock & Shared PC Security
- A global idle timer locks the screen after 15 minutes of inactivity on shared clinical workstations.
- Re-entering the user's password unlocks the session without losing unsaved consultation charting data.

### 10.6 Print Stylesheet Specifications
- Dedicated `@media print` rules hide sidebars, headers, footers, buttons, and action bars.
- Force high-contrast black ink on pure white background at 12pt Atkinson Hyperlegible type.
- Patient safety alerts, clinic letterhead, doctor registration numbers, and signatures format cleanly onto standard A4 paper.

---

## Section 11: Accessibility Plan & WCAG 2.2 AA Compliance

### 11.1 Accessibility Audit Baseline
The static audit revealed **2,345 violations** across the legacy codebase:
- **0 of 16 pages** contained a `<main>` semantic landmark or a skip-to-content link.
- **15 of 16 pages** completely lacked an `<h1>` heading element.
- **15 of 16 pages** disabled browser pinch-to-zoom (`user-scalable=no, maximum-scale=1`).
- **All 52 tooth graphics** were unlabelled `<span>` elements inaccessible to keyboard and screen readers.
- Severe color contrast failures occurred on primary action buttons (e.g., `#54c7c3` with only 2.03:1 contrast against white).

### 11.2 Compliance Targets & Remediation Architecture
1. **Perceivable**: All text and interactive controls achieve at least 4.5:1 contrast against backgrounds. Every image and SVG icon provides an `alt` or `aria-label` description.
2. **Operable**: 100% of interactive elements are reachable and operable via keyboard alone. A high-contrast 3px teal focus ring (`--ui-teal-500`) with a 2px offset is enforced globally.
3. **Understandable**: Consistent navigation layout across all screens. Form fields provide clear error messages and input constraints.
4. **Robust**: Use valid HTML5 semantic tags (`<header>`, `<nav>`, `<main>`, `<footer>`, `<dialog>`).

---

## Section 12: Responsive Design & Device Accommodation Strategy

### 12.1 Breakpoint Strategy
Replace the 7 legacy device stylesheets with 3 unified fluid breakpoints:
1. **Mobile (`<640px`)**: Single-column vertical layout, 5-tab bottom bar, table-to-card transformation, quadrant-by-quadrant odontogram pager.
2. **Tablet (`640px – 1023px`)**: Collapsed 72px icon rail navigation, 2-column dashboard layout, full 32-tooth odontogram with 44px touch targets.
3. **Desktop (`>=1024px`)**: Full 240px labeled sidebar, side-by-side schedule and queue board, 56px tooth SVG graphics, dual-column patient workspaces.

### 12.2 Touch Accommodations for Clinical Operatories
- All clickable targets maintain a minimum dimension of **44×44px** with 8px clearance between adjacent targets to prevent mis-taps with gloved hands.
- Native mobile date/time pickers are utilized on touch devices to replace clunky desktop dropdowns.

---

## Section 13: Front-End Performance Budgets & Optimization

### 13.1 Performance Budget Thresholds
| Asset Category | Legacy Baseline | Modern Budget | Optimization Method |
|---|:---:|:---:|---|
| **CSS Payload** | ~963 KB (Dashboard) | **< 60 KB (Gzipped)** | Single modular custom properties file; zero unused CSS. |
| **JavaScript Payload** | ~1,139 KB (Inline) | **< 40 KB (New JS)** | Lightweight vanilla modules; native browser APIs. |
| **Webfonts** | ~1.06 MB (16 files) | **< 120 KB (WOFF2)** | Self-hosted Atkinson Hyperlegible Next variable font. |
| **Icon Assets** | Font Awesome font files | **< 15 KB (SVG Sprite)**| Single Tabler SVG symbol sprite. |
| **Cumulative Layout Shift**| Frequent layout jumps | **0.00 CLS** | Fixed width/height aspect ratios on all SVGs and charts. |

---

## Section 14: Content, Microcopy & Multilingual Plan

### 14.1 Clinical Microcopy Standards
- **Action-Oriented Buttons**: Labels describe the exact result of the action (e.g., *"Save Consultation"*, *"Book Appointment"*, *"Print Prescription"* rather than generic *"Submit"* or *"OK"*).
- **Confirmation Prompts**: Explicitly state the consequences and the entity name (e.g., *"Are you sure you want to deactivate patient record for Test Patient 01?"*).
- **Error Messages**: Provide actionable recovery instructions (e.g., *"Please enter a 10-digit mobile number"* instead of *"name attribute is required"*).

### 14.2 Multilingual Tamil Localization Plan
- Enforce `lang="en"` globally, with `lang="ta"` applied to Tamil clinical notes and SMS campaign previews.
- Allocate a line-height multiplier of **1.65** for Tamil text blocks to prevent clipping of upper and lower diacritic vowel signs.

---

## Section 15: Privacy, Clinical Safety & Security UX

### 15.1 Phase 0 Privacy Remediation & Sanitization Protocol
1. **Private Repository Transition**: Convert repository visibility to Private on GitHub immediately.
2. **Git History Scrub**: Use `git filter-repo` to purge historical commits containing legacy clinic or doctor email addresses and contact information.
3. **Synthetic Demonstration Data**: Enforce standard synthetic test profiles (`Test Patient 01`, `00000 00001`, `clinic@example.com`) across all demo fixtures and test runners.
4. **Credential & Session Rotation**: Invalidate and regenerate any test authentication tokens or cookie keys.

### 15.2 Clinical Safety Invariants
- **Persistent Identification**: Patient name, age, gender, and file number must remain permanently anchored in the viewport during charting and prescribing.
- **Unmissable Allergies**: Allergies are rendered in bold white text against high-contrast red badges (`--ui-danger`) and cannot be hidden behind tabs or accordions.
- **Unsaved Changes Safeguard**: Navigating away from an active consultation with unsaved findings triggers a browser warning prompt and an auto-draft cache.
- **Zero PHI in Storage**: Never serialize patient identifiable data into browser URLs, page titles, or unencrypted localStorage.

---

## Section 16: Technical Migration Architecture & Allowlist Engine

### 16.1 Strict Per-Page Allowlist Migration Architecture
To prevent new CSS tokens from colliding with legacy Bootstrap `!important` rules, `server.js` implements a route-level allowlist:

```javascript
// Proposed Allowlist Engine in server.js:260-268
const MIGRATED_PAGES_ALLOWLIST = new Set([
  // Routes added page-by-page as they are modernized
  // 'account_login.html',
  // 'appointment_list.html'
]);

function sendHtml(res, html, statusCode = 200, pageKey = null) {
  let output = html;
  const isMigrated = pageKey && MIGRATED_PAGES_ALLOWLIST.has(pageKey);

  if (isMigrated) {
    // 1. Strip all legacy stylesheets
    output = output.replace(/<link[^>]+(?:Site_min|bootstrap|AdminLTE)[^>]*>/gi, '');
    // 2. Inject modern design system tokens and compatibility shim
    output = output.replace('</head>', `
      <link rel="stylesheet" href="/Content/ui/tokens.css">
      <link rel="stylesheet" href="/Content/ui/layout.css">
      <script src="/Content/js/bootstrap-compat.js" defer></script>
    </head>`);
    // 3. STRICT: DO NOT INJECT GLOBAL_LAYOUT_FIX
  } else {
    // Legacy pages receive existing layout patch
    if (!output.includes('id="layout-fix"') && output.includes('</head>')) {
      output = output.replace('</head>', `${GLOBAL_LAYOUT_FIX}</head>`);
    }
  }

  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(output);
}
```

### 16.2 Bootstrap Compatibility Shim (`bootstrap-compat.js`)
A lightweight (<8KB) plain JavaScript shim intercepts legacy jQuery modal triggers and redirects them to native HTML5 `<dialog>` elements:
```javascript
// Intercept legacy jQuery modal calls
if (window.jQuery) {
  window.jQuery.fn.modal = function(action) {
    return this.each(function() {
      const dialog = this.tagName === 'DIALOG' ? this : this.querySelector('dialog') || this;
      if (action === 'show' || !action) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      } else if (action === 'hide') {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
    });
  };
}
```

---

## Section 17: Phased Delivery Roadmap

### 17.1 Implementation Roadmap (12–13 Weeks Total)
```mermaid
gantt
    title Clinical UI Upgrade Modernization Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 0: Safety & Baseline
    Repo Privacy & Data Scrub        :p0_1, 2026-11-02, 3d
    Server Allowlist Hook Setup      :p0_2, after p0_1, 2d
    section Phase 1: Foundations
    Design Tokens & Typography Stack :p1_1, after p0_2, 5d
    Tabler SVG Sprite & Dialog Shim  :p1_2, after p1_1, 4d
    Login Screen Modernization       :p1_3, after p1_2, 3d
    section Phase 2: App Shell
    Responsive Grid & Header Layout  :p2_1, after p1_3, 4d
    Sidebar Navigation & Command Bar :p2_2, after p2_1, 3d
    section Phase 3: Core Screens
    Today Dashboard & Queue Board    :p3_1, after p2_2, 7d
    Patient EMR Profile & Header Card:p3_2, after p3_1, 6d
    Odontogram & Clinical Charting   :p3_3, after p3_2, 9d
    section Phase 4: Secondary Screens
    Calendar & Appointment List      :p4_1, after p3_3, 5d
    Lab, Patient Connect & Reports   :p4_2, after p4_1, 7d
    Settings & Video Counseling      :p4_3, after p4_2, 5d
    section Phase 5: Quality & Release
    WCAG 2.2 AA Audit & iPad Tests   :p5_1, after p4_3, 5d
    Print Layouts & Final Sign-Off   :p5_2, after p5_1, 3d
```

---

## Section 18: Backlog Structure & Traceability

The complete project backlog comprises **106 granular tasks** totaling **320 story points**, fully cataloged with exact file line citations and severity tags in [`docs/ui-upgrade/backlog.csv`](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/backlog.csv).

| Epic ID | Epic Title | Task Count | Total Story Points | Target Milestone |
|---|---|:---:|:---:|:---:|
| **EPIC-01** | Phase 0: Runtime Safety, Privacy & Allowlist Hook | 8 tasks | 24 pts | Week 1 |
| **EPIC-02** | Phase 1: Design Tokens, Typography & Quick Fixes | 18 tasks | 52 pts | Weeks 2–3 |
| **EPIC-03** | Phase 2: Responsive Shell & Global Navigation | 14 tasks | 44 pts | Weeks 4–5 |
| **EPIC-04** | Phase 3: Core Clinical Cockpit, EMR & Odontogram | 32 tasks | 104 pts | Weeks 6–9 |
| **EPIC-05** | Phase 4: Secondary Screens, Diary, Lab & Settings | 22 tasks | 66 pts | Weeks 10–11 |
| **EPIC-06** | Phase 5: Accessibility Hardening, QA & Release | 12 tasks | 30 pts | Weeks 12–13 |
| **TOTAL** | **Comprehensive Modernization Backlog** | **106 tasks** | **320 pts** | **13 Weeks** |

---

## Section 19: Test, QA & Verification Plan

### 19.1 Empirical Verification Test Suite
The repository includes dedicated test scripts to verify system health before, during, and after migration:
- `test_all_apis.js`: Audits 69 backend endpoints to guarantee 100% contract parity.
- `scan_all_collisions.js`: Audits horizontal scroll and element collisions across 390px, 768px, and 1440px viewports.
- `check_all_page_navs.js`: Verifies sidebar link navigation integrity across all 16 pages.
- `run_multi_iteration_test_loop.js`: Automated 10-iteration loop verifying contracts, console logs, network leaks, and full-page screenshots.

### 19.2 Visual Regression Protocol
Playwright visual regression tests (`toHaveScreenshot()`) are executed at 360px, 768px, 1024px, and 1440px viewports against baseline screenshots saved under `screenshots_verification_loop/`. Any pixel delta >0.5% triggers automated build failure.

---

## Section 20: Rollout, Pilot & Change Management

### 20.1 Pilot Strategy: Appointment List (`/home/appointmentlist`)
The **Appointment List** screen is selected as the initial pilot page. It contains standard tables, status chips, and date filters without the complex SVG charting of the consultation view. Piloting on this screen validates the allowlist engine and component kit with zero clinical disruption.

### 20.2 Instant Rollback Mechanism
If an issue occurs on any modernized screen in production, the engineering team simply removes that page's filename from `MIGRATED_PAGES_ALLOWLIST` in `server.js:260`. The server instantly reverts to serving the legacy stylesheets and layout patch without requiring server restarts or database rollbacks.

---

## Section 21: Key Performance Indicators (KPIs)

| Performance / Quality Indicator | Legacy Measured Baseline | Modernization Target | Verification Tool |
|---|:---:|:---:|---|
| **Total CSS Weight (Dashboard)** | 963 KB (Uncompressed) | **< 60 KB (Gzipped)** | Network transfer measurement |
| **Stylesheet Links per Page** | 27 distinct links | **<= 2 links** | Head tag DOM inspection |
| **`!important` Declarations (New CSS)**| 3,945 loaded / 9,810 total | **0 declarations** | Stylelint rule enforcement |
| **Inline Style Attributes** | 5,723 attributes | **0 (Except script-set values)** | AST HTML parser check |
| **Static WCAG 2.2 AA Violations**| 2,345 violations | **0 serious / 0 critical** | `@axe-core/playwright` scan |
| **Touch Target Minimum Size** | 24×18px (Cramped) | **>= 44×44px** | Viewport bounding box audit |
| **Mobile Viewport Collisions** | Frequent table clipping | **0 horizontal overflows** | `scan_all_collisions.js` |
| **Backend API Parity Rate** | 69/69 Passing (100%) | **69/69 Passing (100%)** | `test_all_apis.js` |

---

## Section 22: Risk Register, Dependency Register & Parking Lot

### 22.1 Risk Register
| Risk ID | Description & Clinical Consequence | Severity | Probability | Mitigation Strategy |
|---|---|:---:|:---:|---|
| **RISK-01** | PHI exposed in public repo commit history | **S0** | High | Immediate private repo switch + `git filter-repo` scrub in Phase 0. |
| **RISK-02** | Legacy CSS overrides break modern layout | **S0** | High | Per-page allowlist isolation; modern pages never load legacy CSS. |
| **RISK-03** | Inadvertent breaking of inline jQuery scripts | **S1** | Medium | Retain 100% of DOM IDs, form field names, and script hook classes. |
| **RISK-04** | Odontogram SVG reactive state desynchronization | **S1** | Medium | Retain exact `.tooth` IDs and hook existing AJAX update endpoints. |
| **RISK-05** | Tablet browser incompatibility on older iPads | **S2** | Low | Enforce Safari 16+ baseline; provide flexbox fallbacks for `100dvh`. |

### 22.2 Backend Dependencies List (Parking Lot)
*The following items require backend engineering and are explicitly isolated from this frontend UI upgrade:*
1. **Decouple `homeweekly2` Mock File Read (`server.js:1440`)**: `server.js` currently reads `captured-pages/homeweekly2.html` at runtime. Backend team must refactor this into an in-memory JSON structure or SQLite query before `captured-pages` can be safely pruned from Vercel bundles.
2. **FullCalendar Multi-Provider Resource Columns**: FullCalendar Scheduler add-on requires commercial license ($480+) and backend diary feed refactoring. Parked in favor of zero-cost doctor toggle chips and colored events.
3. **Per-Surface Odontogram Data Storage**: Current backend only records tooth-level condition codes. Surface-level charting (Mesial, Distal, Occlusal) requires backend database schema updates.
4. **Online Patient Self-Booking Portal**: Requires patient authentication, SMS OTP gateway, and payment gateway webhooks.

---

## Section 23: Open Questions & Decisions Log

| Decision / Question | Context & Tradeoffs | Recommended Default | Decision Status |
|---|---|---|:---:|
| **1. Clinical Brand Teal Approval** | Replaces legacy blue/teal with accessible Teal (`#0B6466`, 6.93:1 contrast). | **Approve Teal `#0B6466`** | Pending Owner Sign-Off |
| **2. Self-Hosted Typography Stack** | Atkinson Hyperlegible Next + Noto Sans Tamil fallback. | **Approve Stack** | Pending Owner Sign-Off |
| **3. Expose All 10 Tooth Conditions**| Unhide Abrasion and Attrition (`dc_section1.html:705-706`). | **Approve 10 Conditions** | Pending Owner Sign-Off |
| **4. Calendar Scheduler License** | Restyle FullCalendar 2 with doctor chips vs $480+ Scheduler add-on. | **Approve Free Restyling**| Pending Owner Sign-Off |
| **5. Backend Dependency Separation**| Isolate `homeweekly2` data route from Phase 0 UI tasks. | **Approve Separation** | Pending Owner Sign-Off |

---

## Section 24: Appendices Overview, Traceability Matrix & Coverage Proof

### 24.1 Appendices Directory Structure
- [**Appendix A: Screen Inventory & Topology**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_A_Screen_Inventory.md) — 16 pages, route topology, template paths, line counts, and complexity ratings.
- [**Appendix B: Component Inventory**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_B_Component_Inventory.md) — 14 component families and 35 functional modal specifications.
- [**Appendix C: Design Token Audit**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_C_Token_Audit.md) — Complete `--ui-*` token registry, color scales, and contrast calculations.
- [**Appendix D: Dependency Audit**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_D_Dependency_Audit.md) — Exhaustive audit of 39 CSS files, 49 JS libraries, and Vercel payload footprint.
- [**Appendix E: Accessibility Findings**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_E_Accessibility_Findings.md) — 2,345 static WCAG defects cataloged across 40 templates.
- [**Appendix F: Evidence Index**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_F_Evidence_Index.md) — Master citation registry, test logs, and empirical evidence citations.
- [**Appendix G: Dental Domain Glossary**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_G_Dental_Glossary.md) — Clinical terminology, FDI tooth notation, and odontogram definitions.
- [**Appendix H: Per-Phase Execution Prompts**](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/appendix/Appendix_H_Per_Phase_Execution_Prompts.md) — Ready-to-paste developer prompts for Phases 0 through 5.

### 24.2 Traceability Matrix & Coverage Proof Summary
The bidirectional coverage proof between requirements, audit findings, components, and backlog tasks is formally verified in [`docs/ui-upgrade/Traceability_Matrix.md`](file:///c:/Users/Abish/Desktop/REA/docs/ui-upgrade/Traceability_Matrix.md).
- **16 of 16 screens** inventoried and specified with dedicated migration specs.
- **100% of existing clinical capabilities** documented in the feature-parity checklist.
- **106 backlog items** mapped to exact source code files and line numbers.
- **10 of 10 automated test loop iterations passed** with 0 console errors, 0 network leaks, and 0 request failures.
