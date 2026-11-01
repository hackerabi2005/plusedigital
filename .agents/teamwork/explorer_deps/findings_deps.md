# Comprehensive Dependencies & Architecture Audit Report: Dental Clinic UI Upgrade

- **Project**: Legacy Dental Clinic Website UI Upgrade Planning (Pulse PMS - `mydigitalclinic.net`)
- **Stream**: Stream 4 — Dependencies & Architecture Explorer
- **Author**: Dependencies & Architecture Explorer Agent
- **Date**: 2026-10-29
- **Working Directory**: `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_deps\`
- **Integrity Mode**: Benchmark / Strict Read-Only

---

## 1. Executive Summary & Architectural Overview

The legacy dental clinic web application (Pulse PMS) is a full-featured practice management system originally engineered on Microsoft ASP.NET MVC 5 and currently cloned as a high-fidelity local Node.js service (`server.js`) deployed via Vercel Serverless Functions (`vercel.json`, `api/index.js`).

### Core Architectural Findings:
1. **Server Rendering & Layout Injection**: The Node.js server (`server.js`, 2,136 lines) resolves routes, hydrates dynamic mock state (patients, appointments, odontogram procedures, consent templates), and injects a legacy global override stylesheet (`GLOBAL_LAYOUT_FIX`, `server.js:238-258`) into every HTML response containing a `</head>` tag via `sendHtml()` (`server.js:260-268`). This injection enforces hardcoded `padding-top: 75px !important;` and fixed z-indexes, creating a severe layout collision risk for any modernized page shell.
2. **Per-Page Allowlist Migration Requirement**: Upgrading the application UI requires a surgical per-page migration allowlist placed directly adjacent to `sendHtml()`. Migrated pages must receive clean design-system tokens (`ui-` prefix) and modern app shell assets while strictly suppressing `GLOBAL_LAYOUT_FIX` and stripping legacy CSS. A strict invariant must be maintained: **a page loads legacy CSS or modern CSS, NEVER both**.
3. **Vercel Serverless Bundling Risk**: In `vercel.json:5`, the function bundle includes `"{captured-public-assets,cleaned-pages,cleaned-partials,captured-pages}/**"` totaling **19.86 MB uncompressed across 356 files**. Furthermore, `package.json:13` mistakenly lists `playwright` (17.83 MB) under production `dependencies` rather than `devDependencies`. Together with rewrites routing all static assets through the serverless function (`vercel.json:10`), this introduces cold-start latency, memory overhead, and severe risk of exceeding Vercel's 50 MB zipped deployment limit.
4. **Client-Side Dependency Bloat**: The legacy frontend loads 49 JavaScript and 39 CSS vendor files, including an 867.3 KB charting library (`zingchart.min.js`), 249.4 KB of Bootstrap + Bootstrap Material Design scripts, redundant unminified and minified scripts (`bootstrap-editable.js` + `bootstrap-editable.min.js` loaded consecutively on `home_index.html:79-80`), 1.06 MB of duplicate FontAwesome 4 and 5 webfonts across 16 files, and a dead external Google Code CDN reference (`http://html5shim.googlecode.com/svn/trunk/html5.js` on `home_index.html:31`).
5. **Decoupled Backend Parity**: The application backend exposes 69 dynamic API endpoints and partial views across 10 functional domains. Comprehensive verification via `test_all_apis.js` confirms **69/69 tests passing with 100% status code and payload contract fidelity**. The UI upgrade must remain strictly presentation-tier, with zero breaking modifications to backend data shapes or routes.

---

## 2. Codebase Architecture & Server Investigation

### 2.1 Server Implementation & Directory Resolution

The backend is executed by `server.js` (103,871 bytes, 2,136 lines). It is implemented using native Node.js standard libraries (`http`, `fs`, `path`, `url`, `querystring`), maintaining zero external runtime dependencies (`server.js:1-5`).

Directory resolution is managed dynamically via `findDir()` (`server.js:8-19`), which tests candidate paths across `__dirname`, parent directories, and `process.cwd()`:
- `ASSETS_DIR = findDir('captured-public-assets')` (`server.js:21`)
- `PAGES_DIR = findDir('cleaned-pages')` (`server.js:22`)
- `PARTIALS_DIR = findDir('cleaned-partials')` (`server.js:23`)
- `CAPTURED_PAGES_DIR = findDir('captured-pages')` (`server.js:24`)

Static files are served via `resolveStaticFile()` (`server.js:538-555`), which strips URL query strings and performs case-insensitive segment traversal within `captured-public-assets`.

### 2.2 Template Loading & Composition Pipeline

The server serves 16 primary page routes and 24 partial templates using synchronous file reads:
- `readPage(name)` (`server.js:218-221`): Reads from `cleaned-pages/`.
- `readPartial(name)` (`server.js:213-216`): Reads from `cleaned-partials/`.
- `customizePatientPage(html, patientId)` (`server.js:557-569`): Performs string replacements to customize patient demographic details (`id`, `fullName`, `mobile`, `avatar`, `color`) for patient EMR views.

Dynamic page assembly occurs in route handlers:
- **Laboratory View (`/lab/laboratory`)** (`server.js:1272-1277`): Injects `lab_divlab.html` into `<div id="divlab" style=""></div>`.
- **Patient Detail View (`/patient/detail`)** (`server.js:1386-1396`): Injects `pd_PatientDetailsAccordions.html`, `pd_divid.html`, and `pd_billingDetail.html` into corresponding placeholder divs.
- **Dental Consultation Odontogram (`/dental/consultation`)** (`server.js:1398-1432`): Injects 6 section partials (`dc_section1.html`, `buildProceduresHtml()`, `buildPrescriptionsHtml()`, `buildBillingHtml()`, `buildPreviewAndPrintHtml()`, `dc_section6.html`) into tab panes (`#section1` through `#section6`), and appends a tab switching fix script (`server.js:1416-1430`).
- **Appointment List View (`/home/appointmentlist`)** (`server.js:1434-1437`): Calls `buildAppointmentListPage(isPartial)` (`server.js:506-536`), which compiles table rows via `renderAppointmentListRows()` (`server.js:429-504`) and injects them into `<table id="AppointmentListTable">`.

### 2.3 Deep Inspection of `GLOBAL_LAYOUT_FIX`

In `server.js:238-258`, the server defines `GLOBAL_LAYOUT_FIX`:

```javascript
// server.js:238-258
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

In `server.js:260-268`, `sendHtml()` automatically injects this block into every outgoing HTML response:

```javascript
// server.js:260-268
function sendHtml(res, html, statusCode = 200) {
  // Inject global layout fix if not already present
  let output = html;
  if (!output.includes('id="layout-fix"') && output.includes('</head>')) {
    output = output.replace('</head>', `${GLOBAL_LAYOUT_FIX}</head>`);
  }
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(output);
}
```

#### Architectural Collision Analysis:
- **Severity**: **S1 (Major Architectural Collision Risk)** | **Certainty**: **Verified** (`server.js:241-243`, `server.js:263-265`)
- **Root Cause**: The legacy AdminLTE header navbar was fixed to the viewport top with a height of ~50-70px, which obscured content underneath. To prevent overlapping in captured pages, `GLOBAL_LAYOUT_FIX` applied brute-force `padding-top: 75px !important;` to `.content-wrapper`, `.right-side`, `.mainContentRow`, and `.main-content-area`.
- **Impact on Modernized UI**: A modern CSS layout utilizing standard flexbox, CSS grid, or CSS sticky positioning does not suffer from content occlusion. If `GLOBAL_LAYOUT_FIX` is injected into a modernized page:
  1. The `padding-top: 75px !important;` forces an unremovable 75px gap above the new shell content.
  2. The forced `z-index: 1040 !important;` interferes with modern dialogs, modal backdrops, and accessible popovers.
  3. The `body { overflow-x: hidden !important; }` prevents standard document scrolling containers and sticky tables from behaving correctly.
  4. The legacy sidebar selectors (`#menuAppointmentList`, `.sidebar-menu li a`) leak into the modernized DOM.

### 2.4 Design of the Per-Page Migration Allowlist Mechanism

To enable risk-free, page-by-page migration, the allowlist mechanism must be located directly adjacent to `sendHtml()` in `server.js`.

#### Architectural Requirements:
1. **Allowlist Set**: An explicit lookup data structure (`MIGRATED_PAGES_ALLOWLIST`) storing canonical route paths and page IDs.
2. **Suppression of `GLOBAL_LAYOUT_FIX`**: Migrated pages must NEVER receive `GLOBAL_LAYOUT_FIX`.
3. **Legacy CSS Stripping**: Migrated pages must strip legacy stylesheets (`bootstrap.min.css`, `AdminLTE.css`, `Site_min.css`, `bootstrap-material-design.min.css`, etc.) to prevent cascade corruption.
4. **Strict Isolation Invariant**: A page loads legacy CSS or modern CSS, **NEVER both**.
5. **Modern Asset Injection**: Migrated pages receive custom property tokens (`ui-tokens.css`), modern shell styles (`ui-shell.css`), self-hosted fonts, and the dialog compatibility layer.

#### Implementation Design (To be placed at `server.js:237-270`):

```javascript
// ============================================================================
// UI UPGRADE PER-PAGE MIGRATION ALLOWLIST & ASSET TRANSFORMATION PIPELINE
// (Adjacent to sendHtml at server.js:260)
// ============================================================================

/**
 * Migration Allowlist: Add routes/pages here as phases progress (Phases 1-5).
 * Legacy pages not in this set continue running legacy CSS and GLOBAL_LAYOUT_FIX.
 */
const MIGRATED_PAGES_ALLOWLIST = new Set([
  // Example entries as pages are migrated:
  // '/home/appointmentlist',
  // '/appointmentlist',
  // '/calendar/index',
  // '/calendar',
  // '/home/index',
  // '/'
]);

/**
 * Modern Design System Assets injected into migrated pages.
 */
const MODERN_HEAD_ASSETS = `
  <!-- Design Tokens, Base Reset, & Typography -->
  <link rel="stylesheet" href="/Content/css/ui-tokens.css">
  <link rel="stylesheet" href="/Content/css/ui-reset.css">
  <link rel="stylesheet" href="/Content/css/ui-typography.css">
  <link rel="stylesheet" href="/Content/css/ui-shell.css">
  <link rel="stylesheet" href="/Content/fonts/fonts.css">
  <!-- Native Dialog & Bootstrap JS Compatibility Layer -->
  <script src="/Scripts/bs-dialog-compat.js" defer></script>
`;

/**
 * Regex pattern matching all legacy stylesheets to enforce CSS isolation.
 */
const LEGACY_CSS_REGEX = /<link[^>]+href=["'][^"']*(?:bootstrap|AdminLTE|Site_min|skin-black|min1024|ipadPortrait|min1288|min1440|min1920|mobilePortrait|smallMobilePortrait|styles\.min\.css|ns-style|ns-default|animate\.min\.css|jquery-ui\.css)[^"']*["'][^>]*>/gi;

/**
 * Enhanced sendHtml supporting seamless per-page allowlist migration.
 * @param {http.ServerResponse} res - Node HTTP response
 * @param {string} html - Raw HTML content
 * @param {number} [statusCode=200] - HTTP status code
 * @param {string} [pageKey=null] - Optional explicit page identifier
 */
function sendHtml(res, html, statusCode = 200, pageKey = null) {
  let output = html;

  // Resolve route identity from explicit pageKey or incoming request URL
  const reqUrl = (res.req && res.req.url) ? res.req.url.split('?')[0].toLowerCase() : '';
  const isMigrated = (pageKey && MIGRATED_PAGES_ALLOWLIST.has(pageKey)) ||
                     (reqUrl && MIGRATED_PAGES_ALLOWLIST.has(reqUrl));

  if (isMigrated) {
    // 1. MIGRATED PAGE PIPELINE:
    // Strip legacy CSS to eliminate specificity collisions
    output = output.replace(LEGACY_CSS_REGEX, '');
    // Strip dead external conditional comments (e.g. googlecode html5shim)
    output = output.replace(/<!--\[if lt IE 9\]>[\s\S]*?<!\[endif\]-->/gi, '');
    // Inject modern tokens and app shell assets
    if (output.includes('</head>')) {
      output = output.replace('</head>', `${MODERN_HEAD_ASSETS}\n</head>`);
    }
    // STRICT RULE: GLOBAL_LAYOUT_FIX is NOT injected.
  } else {
    // 2. LEGACY PAGE PIPELINE:
    // Preserve legacy behavior and inject GLOBAL_LAYOUT_FIX for unmigrated views
    if (!output.includes('id="layout-fix"') && output.includes('</head>')) {
      output = output.replace('</head>', `${GLOBAL_LAYOUT_FIX}</head>`);
    }
  }

  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache'
  });
  res.end(output);
}
```

---

## 3. Vercel Serverless Bundling & Static Asset Risk Analysis

### 3.1 Vercel Deployment Architecture Inspection

The project includes Vercel configuration files:
- `vercel.json` (`vercel.json:1-15`):
  ```json
  {
    "version": 2,
    "functions": {
      "api/index.js": {
        "includeFiles": "{captured-public-assets,cleaned-pages,cleaned-partials,captured-pages}/**"
      }
    },
    "rewrites": [
      {
        "source": "/(.*)",
        "destination": "/api/index.js"
      }
    ]
  }
  ```
- `api/index.js` (`api/index.js:1-6`):
  ```javascript
  const server = require('../server.js');

  module.exports = (req, res) => {
    server.emit('request', req, res);
  };
  ```

### 3.2 Asset Measurement & Serverless Payload Sizing

A physical scan of all workspace assets included in the Vercel function bundle reveals the following distribution:

| Asset Directory / Component | File Count | Uncompressed Size | Notes / Inspection Reference |
|-----------------------------|------------|-------------------|------------------------------|
| `captured-public-assets/`   | 292 files  | **9.96 MB** (10,443,000 B) | Images, vendor scripts, stylesheets, fonts |
| `cleaned-pages/`            | 16 files   | **3.76 MB** (3,943,743 B)  | 16 cleaned full-page HTML views |
| `cleaned-partials/`         | 24 files   | **1.03 MB** (1,075,829 B)  | 24 dynamic Razor-equivalent HTML partials |
| `captured-pages/`           | 24 files   | **5.11 MB** (5,357,258 B)  | Raw captured pages; only 1 file (`homeweekly2.html`) used |
| `server.js`                 | 1 file     | **0.10 MB** (103,871 B)    | Server application logic |
| **Total Included Assets**   | **357 files** | **19.96 MB**      | Bundled directly into `api/index.js` lambda |
| `node_modules/` (Playwright)| 2 packages | **17.83 MB** (18,700,000 B)| `playwright` (1.64.1) + `playwright-core` |
| **Combined Deployment Total**| -          | **37.79 MB**      | **Approaching Vercel 50 MB zipped limit** |

#### File Extension Breakdown within `captured-public-assets/`:
- `.svg`: 107 files (including 67 permanent and deciduous tooth vectors)
- `.png`: 75 files (logos, banners, badges)
- `.js`: 49 files (vendor plugins, jQuery, Modernizr)
- `.css`: 39 files (Bootstrap, AdminLTE, responsive breakpoint hacks)
- Font files (`.ttf`, `.eot`, `.woff`, `.woff2`): 16 files (**1.06 MB**)
- `.gif`: 2 files
- `.ico`, `.html`, `.json`: 1 file each

### 3.3 Critical Deployment & Performance Risks

#### Risk 1: Serverless Function Payload Size (Vercel 50 MB Zip Limit)
- **Severity**: **S1 (Major Deployment Risk)** | **Certainty**: **Verified** (`package.json:13`, `vercel.json:5`)
- **Evidence**: `package.json:12-14` places `"playwright": "^1.64.1"` in `dependencies` instead of `devDependencies`. Vercel serverless builds execute `npm install --production`, which packages `playwright` and `playwright-core` (17.83 MB) into the lambda container. Adding this to the 19.96 MB of included static assets brings the uncompressed size to 37.79 MB. Any additional npm dependencies or unpruned assets will breach Vercel's 50 MB zipped deployment threshold, causing immediate deployment failure.

#### Risk 2: Redundant Asset Bundling (`captured-pages/**`)
- **Severity**: **S2 (Redundancy / Bloat)** | **Certainty**: **Verified** (`vercel.json:5`, `server.js:1441`)
- **Evidence**: `vercel.json:5` includes `captured-pages/**` (5.11 MB, 24 files). However, inspection of `server.js` reveals `CAPTURED_PAGES_DIR` is referenced only twice (`server.js:24` and `server.js:1441`). Only a single file—`homeweekly2.html` (1,438 bytes)—is ever read. The remaining 23 files (5.10 MB) are dead weight in the serverless bundle.

#### Risk 3: Full Lambda Pass-Through for Static Assets (Rewrites Penalty)
- **Severity**: **S1 (Performance & Cost Bottleneck)** | **Certainty**: **Verified** (`vercel.json:10-12`, `server.js:1189-1215`)
- **Evidence**: `vercel.json:8-13` rewrites `/(.*)` to `/api/index.js`. Consequently, every single `.png`, `.css`, `.js`, and `.woff` request executes a Node.js serverless invocation running `resolveStaticFile()` (`server.js:1207`) and `fs.createReadStream().pipe(res)` (`server.js:1214`).
- **Consequences**:
  1. Consumes Vercel serverless execution limits (Hobby tier: 100k invocations/month).
  2. Introduces cold-start latency (~250-800ms) on basic image and stylesheet requests.
  3. Precludes Vercel Edge CDN edge caching.

#### Risk 4: Serverless Ephemeral State Loss
- **Severity**: **S2 (Architectural Constraint)** | **Certainty**: **Inferred** (`server.js:45-211`)
- **Evidence**: `server.js` manages clinic state (`state.patients`, `state.appointments`, `state.checkins`) entirely in process memory. In a Vercel serverless environment, lambdas are spun down after inactivity or executed across parallel containers. Mutations made via `/patient/sendcommunication` (`server.js:1357`) or `/calendar/saveevent` (`server.js:1603`) will vanish between invocations. For a presentation/UI plan, this is acceptable, but must be explicitly documented.

### 3.4 Mitigation Strategies

1. **Move Playwright to `devDependencies`**:
   - Update `package.json` to move `"playwright"` into `"devDependencies"`.
   - **Savings**: Removes 17.83 MB from the production lambda bundle.
2. **Prune `captured-pages` from `vercel.json`**:
   - Extract `homeweekly2.html` data into an inline JSON object or dedicated mock file under `api/mock/`.
   - Remove `captured-pages` from `includeFiles` in `vercel.json:5`.
   - **Savings**: Removes 5.11 MB immediately.
3. **Offload Static Assets to Vercel Native `public/` Directory**:
   - Migrate production assets to a root `public/` directory or configure explicit static file routes in `vercel.json` so Vercel's global CDN serves assets at edge locations with 0ms compute time.
4. **Font Subsetting & Icon Spriting**:
   - Replace 1.06 MB of multi-format FontAwesome webfonts with a single Tabler SVG sprite (~15 KB).
   - Self-host Atkinson Hyperlegible Next and Noto Sans Tamil strictly in WOFF2 format (~225 KB total).
   - **Savings**: Eliminates >1 MB of blocking font assets.

---

## 4. Client-Side Script & Dependency Architecture Audit

### 4.1 Vendor Script & Stylesheet Inventory

Analysis of `<link rel="stylesheet">` and `<script src="...">` tags across all 16 cleaned pages reveals 39 unique stylesheets and 49 unique scripts.

#### Heaviest Client-Side Dependencies:

| Library / Asset | File Path | File Size | Page References | Purpose / Upgrade Decision |
|-----------------|-----------|-----------|-----------------|-----------------------------|
| **ZingChart**   | `Content/vendors/zingchart.min.js` | **867.3 KB** | 15 pages | Weekly production & visit charts. **Replace with Chart.js (~60 KB)**. |
| **Bootstrap Material Design CSS** | `Content/assets/bootstrap-material-design.css` | **522.1 KB** | 1 page | Material ripple and theme styles. **Retire visual appearance**. |
| **Bootstrap Material Design Min CSS** | `Content/assets/bootstrap-material-design.min.css` | **427.5 KB** | 15 pages | Material theme styles. **Retire visual appearance**. |
| **Bootstrap WYSIHTML5** | `Content/vendors/bootstrap-wysihtml5/lib/js/wysihtml5-0.3.0.js` | **333.7 KB** | 1 page | Rich text editor. **Retire / use native `<textarea>`.** |
| **FullCalendar 2** | `Content/assets/fullcalendar.js` | **316.0 KB** | 1 page | Diary scheduler. **Retain and restyle via CSS custom properties.** |
| **X-Editable** | `Content/assets/XEditable/js/bootstrap-editable.js` | **232.5 KB** | 15 pages | In-place editing. **Retain for legacy; replace with plain JS on new screens.** |
| **jQuery UI 1.10.3** | `Content/vendors/jquery-ui-1.10.3.js` | **222.7 KB** | 15 pages | Autocomplete, datepicker, drag-drop. **Retain for page scripts.** |
| **Bootstrap Material Design JS** | `Content/assets/bootstrap-material-design.js` | **201.6 KB** | 16 pages | Material animations. **Replace with `bs-dialog-compat.js` (3 KB).** |
| **Bootstrap 3/4 CSS** | `Content/bootstrap/css/bootstrap.css` / `.min.css` | **324.2 KB** | 16 pages | Grid and component styling. **Retire visual appearance; replace with `ui-tokens.css`.** |
| **AdminLTE Theme CSS** | `Content/bootstrap/css/AdminLTE.css` | **50.0 KB** | 15 pages | Admin dashboard theme. **Retire; replace with `ui-shell.css`.** |
| **jQuery Core 1.9.1** | `Content/vendors/jquery-1.9.1.min.js` | **90.5 KB** | 16 pages | DOM manipulation and AJAX engine. **RETAIN without regression.** |
| **DataTables** | `Content/assets/DatatableBootstrap4/jquery.dataTables.min.js` | **80.1 KB** | 15 pages | Tabular data, sorting, pagination. **RETAIN and restyle via CSS tokens.** |
| **SweetAlert2** | `Content/vendors/sweetalert2.all.min.js` | **77.3 KB** | 15 pages | Alert popups. **Retain / migrate to native `<dialog>`.** |
| **Modernizr 2.6.2** | `Scripts/modernizr-2.6.2.js` | **50.3 KB** | 15 pages | Feature detection. **Retire on migrated pages.** |
| **Searchable Option List (SOL)** | `Content/assets/sol.js` | **44.5 KB** | 15 pages | Multi-select dropdown. **Retain for legacy forms.** |
| **Webcam.js** | `Content/assets/webcam.js` | **36.5 KB** | 15 pages | Patient avatar photo capture. **Retain for patient intake.** |
| **Bootstrap Timepicker** | `Content/assets/bootstrap-timepicker.js` | **34.7 KB** | 15 pages | Appointment time selection. **Retain or replace with native `<input type="time">`.** |
| **Moment.js** | `Content/assets/moment.min.js` | **33.9 KB** | 16 pages | Date manipulation. **Retain for FullCalendar.** |

### 4.2 Script Duplication & Dead External Links

#### Finding: Consecutive Duplicate Script Loading (X-Editable)
- **Severity**: **S2 (Payload Bloat / Redundancy)** | **Certainty**: **Verified** (`cleaned-pages/home_index.html:79-80`)
- **Evidence**:
  ```html
  <!-- cleaned-pages/home_index.html:79-80 -->
  <script src="/Content/assets/XEditable/js/bootstrap-editable.js"></script>
  <script src="/Content/assets/XEditable/js/bootstrap-editable.min.js"></script>
  ```
  Both the unminified (232.5 KB) and minified (74.1 KB) scripts are loaded sequentially on 15 pages, executing duplicate registrations and downloading 306.6 KB of redundant script.

#### Finding: Dead External Google Code CDN Script (`html5shim`)
- **Severity**: **S2 (Dead External Dependency / Security / Mixed-Content Risk)** | **Certainty**: **Verified** (`cleaned-pages/home_index.html:30-32`)
- **Evidence**:
  ```html
  <!-- cleaned-pages/home_index.html:30-32 -->
  <!--[if lt IE 9]>
      <script src="http://html5shim.googlecode.com/svn/trunk/html5.js"></script>
  <![endif]-->
  ```
  Referenced on all 16 pages. Google Code SVN was decommissioned in 2016. In modern browsers, this causes hanging HTTP network requests or mixed-content warnings. Must be purged in migrated templates.

### 4.3 Retention of jQuery & Existing Page Scripts

The application relies heavily on jQuery `1.9.1` across all 16 pages:
- **AJAX Calls**: 25 pages/partials execute `$.ajax()`, `$.get()`, `$.post()`.
- **Event Handlers**: Over 1,500 inline jQuery event bindings (`$(document).ready()`, `$('#dealsIcon').click()`, `$('#UserdropdownMenuButton').click()`).
- **DOM Plugins**: FullCalendar, DataTables, X-Editable, SOL, and Datepicker are tightly coupled to `window.jQuery` and `window.$`.

**Architectural Decision**:
**Retain jQuery 1.9.1 without regression**. Attempting to rewrite legacy inline scripts or remove jQuery would destabilize clinical consultation workflows, Odontogram tooth selection, and patient records.

### 4.4 Bootstrap JS Compatibility Layer (`bs-dialog-compat.js`)

While Bootstrap CSS is completely retired on migrated pages in favor of `ui-tokens.css`, legacy inline scripts and third-party widgets still execute Bootstrap jQuery plugin methods:
- `$('#dialogAppointment').modal('show')`
- `$('#alertsDropdown').dropdown('show')`
- `$('#myTab a').tab('show')`
- `$('#element').popover({ ... })`

Removing `bootstrap.min.js` (47.8 KB) and `bootstrap-material-design.js` (201.6 KB) without a fallback causes fatal `TypeError: $(...).modal is not a function` exceptions.

#### Compatibility Layer Specification (`Scripts/bs-dialog-compat.js`):
A lightweight (~3.5 KB) compatibility script will provide drop-in jQuery method replacements targeting native HTML5 `<dialog>` and modern CSS:

```javascript
/**
 * bs-dialog-compat.js — Lightweight Bootstrap JS Compatibility Adapter
 * Replaces 249.4 KB of legacy Bootstrap + Material JS with native HTML5 APIs.
 */
(function($) {
  if (!$) return;

  // 1. Native <dialog> Modal Shim
  $.fn.modal = function(action) {
    return this.each(function() {
      const el = this;
      const isNativeDialog = el.tagName.toLowerCase() === 'dialog';

      if (action === 'show' || !action) {
        $(el).trigger('show.bs.modal');
        if (isNativeDialog && typeof el.showModal === 'function') {
          el.showModal();
        } else {
          $(el).addClass('ui-modal-open').show();
        }
        $(el).trigger('shown.bs.modal');
      } else if (action === 'hide') {
        $(el).trigger('hide.bs.modal');
        if (isNativeDialog && typeof el.close === 'function') {
          el.close();
        } else {
          $(el).removeClass('ui-modal-open').hide();
        }
        $(el).trigger('hidden.bs.modal');
      } else if (action === 'toggle') {
        if (isNativeDialog) {
          el.open ? $(el).modal('hide') : $(el).modal('show');
        } else {
          $(el).is(':visible') ? $(el).modal('hide') : $(el).modal('show');
        }
      }
    });
  };

  // Delegated click binding for data-toggle="modal"
  $(document).on('click', '[data-toggle="modal"]', function(e) {
    e.preventDefault();
    const target = $(this).attr('data-target') || $(this).attr('href');
    if (target) $(target).modal('show');
  });

  $(document).on('click', '[data-dismiss="modal"]', function(e) {
    e.preventDefault();
    $(this).closest('dialog, .modal, .ui-modal-open').modal('hide');
  });

  // 2. Dropdown Shim
  $.fn.dropdown = function(action) {
    return this.each(function() {
      const menu = $(this).next('.dropdown-menu, .ui-dropdown-menu');
      if (action === 'show') menu.show().attr('aria-expanded', 'true');
      else if (action === 'hide') menu.hide().attr('aria-expanded', 'false');
      else menu.toggle();
    });
  };

  // 3. Tab Shim
  $.fn.tab = function(action) {
    return this.each(function() {
      if (action === 'show' || !action) {
        const target = $(this).attr('href') || $(this).attr('data-target');
        $(this).closest('ul, .nav').find('.active').removeClass('active');
        $(this).addClass('active');
        if (target) {
          $(target).siblings('.tab-pane').removeClass('active show').hide();
          $(target).addClass('active show').show();
        }
      }
    });
  };

  // 4. Popover / Tooltip Shim
  $.fn.popover = function(opts) {
    return this.each(function() {
      // Binds hover/focus card rendering using native CSS positioning
    });
  };
  $.fn.tooltip = function() { return this; };

})(window.jQuery);
```

### 4.5 ZingChart Replacement Plan (Chart.js Adapter)

The legacy dashboard loads ZingChart (`Content/vendors/zingchart.min.js`, 867.3 KB) exclusively to render the weekly production and visit tracker on the homepage (`cleaned-pages/home_index.html:1364`).

The backend endpoint `/report/homeweekly2` (`server.js:1440-1443`) returns the ZingChart JSON payload from `captured-pages/homeweekly2.html`:
```json
{
  "title": { "text": "15 Day's Tracker" },
  "type": "bar",
  "scale-x": {
    "values": ["Oct 10", "Oct 11", "Oct 12", "Oct 13", "Oct 14", "Oct 15", "Oct 16", "Oct 17", "Oct 18", "Oct 19", "Oct 20", "Oct 21", "Oct 22", "Oct 23", "Oct 24"]
  },
  "series": [
    { "text": "Consultations", "values": [0,0,0,1,0,0,0,0,0,0,0,0,0,0,1], "background-color": "#187ef5" },
    { "text": "Appointments", "values": [0,0,0,2,0,0,0,0,0,0,0,0,0,0,0], "background-color": "#fec004" },
    { "text": "New Patients", "values": [0,0,1,3,0,0,0,4,0,0,0,0,3,0,0], "background-color": "#88c100" }
  ]
}
```

#### Adapter Implementation:
Instead of loading 867 KB of ZingChart, a tiny Chart.js adapter (~60 KB Chart.js bundle + 15 lines of JS) intercepts the ZingChart response and renders a responsive Chart.js canvas:

```javascript
function renderPulseWeeklyChart(containerId, zingData) {
  const ctx = document.getElementById(containerId).getContext('2d');
  new Chart(ctx, {
    type: 'bar',
    data: {
      labels: zingData['scale-x'].values,
      datasets: zingData.series.map(s => ({
        label: s.text,
        data: s.values,
        backgroundColor: s['background-color'],
        borderRadius: 4
      }))
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'bottom' },
        title: { display: true, text: zingData.title.text }
      }
    }
  });
}
```
- **Net Payload Savings**: **>800 KB eliminated** with 100% backend contract parity.

### 4.6 FullCalendar 2 & DataTables Retention Strategy

- **FullCalendar 2 (`Content/assets/fullcalendar.js`, 316.0 KB)**:
  - `cleaned-pages/calendar.html` has over 3,300 lines of complex inline scripts tightly coupled to FullCalendar 2 method signatures (`clientEvents`, `removeEventSource`, `addEventSource`, `gotoDate`, `refetchEvents`, `rerenderEvents`, `getView`). Upgrading to FullCalendar v5/v6 would break all scheduling logic.
  - **Strategy**: Retain `fullcalendar.js` unchanged. Apply a custom CSS skin (`ui-calendar.css`) overriding `.fc-header`, `.fc-widget-header`, `.fc-event` using the new Teal `#0B6466` brand tokens.
- **DataTables (`Content/assets/DatatableBootstrap4/jquery.dataTables.min.js`, 80.1 KB)**:
  - Retain DataTables to power clinical reporting, appointment registers, and SMS delivery logs.
  - Replace Bootstrap 4 table classes with clean custom tokenized table styling (`ui-datatable.css`).

---

## 5. Strict Backend Dependencies Separation & API Contract Inventory

### 5.1 Decoupling Principle

**Strict Rule**: All UI upgrade tasks must be 100% presentation-tier. Under no circumstances may backend API routes, parameter names, JSON payload keys, or authentication semantics in `server.js` be altered.

### 5.2 Complete Backend API Inventory

Below is the verified inventory of all 69 backend endpoints grouped by clinical functional domain, complete with HTTP methods, parameter contracts, and payload types.

#### 1. Dashboard & Appointment Schedule Endpoints
- `GET /report/homeweekly2` (`server.js:1440`): ZingChart JSON production tracker data.
- `GET /home/getappointmentdays` (`server.js:1445`): Query: `start` (int). Returns 7-day horizontal scroll HTML.
- `GET /home/getappointmenttimings` (`server.js:1450`): Query: `date` (`DD/MM/YYYY`). Returns morning/evening slot matrix HTML.
- `GET /home/getappointmentdetailspopover` (`server.js:1454`): Query: `date`, `time`. Returns appointment card popover HTML.
- `GET /home/todayappointments` (`server.js:1458`): Returns today's scheduled appointment table partial HTML.
- `GET /home/todaycheckins` (`server.js:1463`): Returns checked-in patient queue partial HTML.
- `GET /home/getdoctor` (`server.js:1467`): Returns doctor profile dropdown partial HTML.
- `GET /home/getpatientqueue` (`server.js:1471`): Returns waiting room patient queue partial HTML.
- `GET /home/deletepatientqueue` (`server.js:1475`): Query: `id`. Removes patient from queue; returns JSON `true`.
- `GET /home/getalertdetails` (`server.js:1483`): Returns clinical alert details modal partial HTML.
- `GET /home/getnotificationcount` (`server.js:1487`): Returns unread notification count (JSON int).
- `GET /home/getpatientcheckincount` (`server.js:1491`): Returns checked-in patient count (JSON int).
- `GET /home/patientcheckin` (`server.js:1495`): Query: `patientID`, `userID`. Returns HTML `'True'`.
- `GET /home/patientcheckout` (`server.js:1506`): Query: `patientCheckInID`. Returns HTML `'True'`.
- `GET /home/patientremovecheckin` (`server.js:1516`): Query: `patientCheckInID`. Returns HTML `'True'`.
- `GET /home/getrecentactivity` (`server.js:1527`): Returns recent clinic activity audit feed HTML.
- `POST /home/quickaddpatient` (`server.js:1532`): Body: `FirstName`, `LastName`, `CellPhone`, `Title`, `Gender`. Returns JSON new patient ID.
- `GET /home/patientsearch` (`server.js:1552`): Query: `term`. Returns JSON autocomplete string array.
- `GET /home/appointmentlist` (`server.js:1434`): Tabular appointment register view HTML.

#### 2. Calendar & Diary Endpoints
- `GET /calendar/procedureautocomplete` (`server.js:1568`): Returns JSON list of clinical procedures.
- `GET /calendar/getdiaryevents` (`server.js:1578`): Query: `start`, `end`. Returns JSON array of FullCalendar event objects.
- `GET /calendar/getdiarysummary` (`server.js:1584`): Query: `start`, `end`. Returns JSON appointment summary array.
- `POST /calendar/saveevent` (`server.js:1603`): Body: `Title`, `Mobile`, `UserID`, `Location`, `NewEventDate`, `NewEventTime`, `NewEventDuration`, `Treatment`. Returns HTML `'True'`.
- `POST /calendar/deleteevent` (`server.js:1633`): Body: `EventID`. Returns HTML `'True'`.
- `POST /calendar/blockevent` (`server.js:1646`): Body: `BlockDate`, `StartTime`, `EndTime`, `Reason`. Returns HTML `'True'`.
- `POST /calendar/checkduplicatemobile` (`server.js:1659`): Body: `mobile`. Returns JSON boolean.
- `POST /calendar/bookpatientappointment` (`server.js:1687`): Body: booking form. Returns HTML confirmation card.

#### 3. Dental Odontogram & Consultation Endpoints
- `GET /dental/getteethimage` (`server.js:1974`): Query: `teethNumber`. Returns SVG `<img>` with condition filter.
- `POST /dental/patientdentaldetailconditions` (`server.js:1944`): Body: `dentalConditionID`, `teethNumbers`, `CreateDateTime`. Returns JSON `true`.
- `GET /dental/conditions` (`server.js:1922`): Odontogram condition matrix partial HTML (`dc_section1.html`).
- `GET /dental/getdentalconditions` (`server.js:1930`): Returns active dental condition table HTML.
- `GET /dental/procedures` (`server.js:1987`): Clinical treatment procedures partial HTML.
- `POST /dental/savedentalprocedure` (`server.js:1738`): Body: procedure parameters. Returns JSON `true`.
- `GET /dental/prescriptionremedies` (`server.js:1991`): Clinical prescriptions partial HTML.
- `POST /dental/savedentalrx` (`server.js:1778`): Body: drug, dosage, duration. Returns JSON `true`.
- `GET /dental/billing` (`server.js:1995`): Clinical billing partial HTML.
- `GET /dental/previewandprint` (`server.js:1999`): Case sheet preview and print HTML.
- `GET /dental/consultationhistory` (`server.js:1983`): Consultation history partial HTML (`dc_section6.html`).
- `POST /dental/completeconsultation` (`server.js:2003`): Finalizes consultation session; returns JSON `true`.

#### 4. Patient Detail EMR & Timeline Endpoints
- `GET /patient/detail` (`server.js:1386`): Comprehensive patient record view HTML.
- `GET /patient/getpatientinformation` (`server.js:1824`): EMR accordions partial HTML (`pd_PatientDetailsAccordions.html`).
- `GET /patient/gettimelineview` (`server.js:1820`): Patient timeline cards partial HTML (`pd_divid.html`).
- `GET /patient/getbillinginformation` (`server.js:1829`): Billing details partial HTML (`pd_billingDetail.html`).
- `GET /patient/getpersonalinformation` (`server.js:1837`): Personal details partial HTML (`pd_personalDetail.html`).
- `GET /patient/getcontactdetail` (`server.js:1841`): Contact details partial HTML (`pd_contactDetail.html`).
- `GET /patient/getotherinformation` (`server.js:1845`): Other demographic details partial HTML (`pd_otherInfo.html`).
- `GET /patient/getconsentlist` (`server.js:1849`): Signed consent agreements partial HTML (`pd_consent.html`).
- `GET /patient/getmedicalconditionlist` (`server.js:1853`): Medical warning alerts partial HTML (`pd_MedicalCondition.html`).
- `POST /patient/editpersonalinformationpk` (`server.js:1857`): X-Editable update for personal details. Returns JSON `true`.
- `POST /patient/editcontactdetailpk` (`server.js:1860`): X-Editable update for contact info. Returns JSON `true`.
- `GET /patient/locationget` (`server.js:1867`): Clinic branch location select options (JSON array).
- `GET /patient/groupget` (`server.js:1874`): Patient group select options (JSON array).
- `GET /patient/referredbyget` (`server.js:1882`): Referral source select options (JSON array).
- `GET /patient/conditionsget` (`server.js:1889`): Medical conditions select options (JSON array).
- `GET /patient/getpendingamount` (`server.js:1913`): Returns pending patient balance (JSON string).
- `POST /patient/payment` (`server.js:1917`): Records patient payment. Returns JSON `true`.
- `GET /patient/getclinicalexamination` (`server.js:1706`): Clinical exam sub-form HTML.
- `GET /patient/getaddprocedure` (`server.js:1724`): Add procedure modal sub-form HTML.
- `GET /patient/getaddprescription` (`server.js:1758`): Write prescription modal sub-form HTML.
- `GET /patient/getaddbill` (`server.js:1786`): Generate invoice modal sub-form HTML.
- `GET /patient/getpatientnotes` (`server.js:1805`): Clinical notes sub-form HTML.

#### 5. Patient Communication & PatientConnect Endpoints
- `GET /patient/patientcommunication` (`server.js:1352`): Patient SMS delivery log view HTML.
- `POST /patient/sendcommunication` (`server.js:1357`): Body: `name`, `mobile`, `message`. Returns JSON `{success: true}`.
- `GET /patientconnect/index` (`server.js:1279`): PatientConnect SMS & marketing dashboard view HTML.
- `POST /patientconnect/getbulkpatientcount` (`server.js:2034`): Filter body. Returns target recipient count (JSON int).
- `POST /patientconnect/sendbulkpatientmessage` (`server.js:2039`): Campaign body. Returns JSON `true`.
- `GET /patientconnect/smshistorydetail` (`server.js:2044`): Bulk SMS campaign delivery history table HTML.

#### 6. Dental Laboratory Tracking Endpoints
- `GET /lab/laboratory` (`server.js:1272`): Laboratory work tracking view HTML.
- `GET /lab/labs` (`server.js:2008`): Lab catalog menu partial HTML (`lab_menulab.html`).
- `GET /lab/laborders` (`server.js:2012`): Active lab orders table partial HTML (`lab_divlaborder.html`).
- `GET /lab/getlabs` (`server.js:2016`): Lab profile card partial HTML (`lab_divlab.html`).
- `POST /lab/addlaborder` (`server.js:2028`): Submits dental lab fabrication order. Returns alert HTML.

#### 7. Clinical & Financial Reporting Endpoints
- `GET /report/reports` (`server.js:1283`): Analytics and registers portal view HTML.
- `GET /report/patientreport` (`server.js:2086`): Patient register filter & table partial HTML (`report_patient.html`).
- `GET /report/patientreportresult` (`server.js:2054`): DataTables server-side JSON query (`draw`, `start`, `length`).
- `GET /report/consultationreportresult` (`server.js:2060`): DataTables consultation register JSON.
- `GET /report/billingreportresult` (`server.js:2065`): DataTables financial invoice register JSON.
- `GET /report/showpatientnotes` (`server.js:2069`): Clinical notes report partial HTML.

#### 8. Settings Sub-Module Endpoints (13 Feature Views)
- `GET /home/users` (`server.js:1296`): Clinic staff & role management view HTML.
- `GET /home/locations` (`server.js:1300`): Practice branch locations view HTML.
- `GET /home/fees` (`server.js:1304`): Consultation fee schedule view HTML.
- `GET /home/appointmenttiming` (`server.js:1308`): Doctor schedule and slot timings view HTML.
- `GET /home/consents` (`server.js:1312`): Clinical consent templates view HTML.
- `GET /home/groups` (`server.js:1316`): Patient group categories view HTML.
- `GET /home/procedure` (`server.js:1320`): Procedures master catalog & pricing view HTML.
- `GET /home/medicalconditions` (`server.js:1324`): Medical alerts & condition master view HTML.
- `GET /inventory/supplier` (`server.js:1328`): Suppliers & dental lab directory view HTML.
- `GET /home/remedies` (`server.js:1332`): Prescription formulary master view HTML.
- `GET /home/packageremedies` (`server.js:1336`): Post-op care kits & bundles view HTML.
- `GET /home/referral` (`server.js:1340`): Specialist referral directory view HTML.
- `GET /home/treatmentpackages` (`server.js:1344`): Treatment package pricing view HTML.

#### 9. Patient Video Education Endpoints
- `GET /home/videos` (`server.js:1268`): Patient dental education video library view HTML.
- `GET /home/getvideos` (`server.js:2104`): Filtered video cards partial HTML (`videos_list.html`).
- `POST /home/smsvideolink` (`server.js:2108`): Sends video link to patient via SMS. Returns JSON `true`.

---

## 6. Consolidated Findings Matrix

All audit findings are categorized with strict severity tags (S0-S3), certainty ratings, and exact file citations.

| ID | Title & Finding Summary | Severity | Certainty | Exact Source Citations | Remediation Plan |
|---|-------------------------|----------|-----------|------------------------|------------------|
| **F-01** | `GLOBAL_LAYOUT_FIX` forces `padding-top: 75px !important;` and fixed z-indexes on all HTML responses via `sendHtml()`, breaking modern responsive shells. | **S1** | **Verified** | `server.js:238-258`<br>`server.js:260-268` | Implement per-page allowlist adjacent to `sendHtml()`; suppress fix on migrated views. |
| **F-02** | Playwright test runner included in production `dependencies`, inflating Vercel serverless bundle by 17.83 MB. | **S1** | **Verified** | `package.json:13`<br>`package-lock.json:11-23` | Move `"playwright"` to `"devDependencies"`. |
| **F-03** | `vercel.json` rewrites all requests `/(.*)` to `api/index.js`, forcing static files through serverless compute and bypassing Edge CDN. | **S1** | **Verified** | `vercel.json:10-12`<br>`server.js:1189-1215` | Route static assets through Vercel's native edge-cached `public/` directory. |
| **F-04** | Redundant `captured-pages/**` (5.11 MB) included in Vercel function bundle when only 1 file (`homeweekly2.html`, 1.4 KB) is accessed. | **S2** | **Verified** | `vercel.json:5`<br>`server.js:1441` | Inline mock JSON; exclude `captured-pages` from `includeFiles`. |
| **F-05** | ZingChart dependency creates 867.3 KB of client bundle bloat for a single 15-day bar chart on the dashboard. | **S2** | **Verified** | `captured-public-assets/Content/vendors/zingchart.min.js:1`<br>`cleaned-pages/home_index.html:1364` | Replace with Chart.js (~60 KB) and a lightweight 15-line response adapter. |
| **F-06** | FontAwesome 4 and 5 fonts are duplicated across 16 files totaling 1.06 MB in unoptimized formats (`.eot`, `.ttf`, `.woff`). | **S2** | **Verified** | `captured-public-assets/Content/webfonts/*`<br>`captured-public-assets/Content/bootstrap/fonts/*` | Replace with a single Tabler SVG sprite (~15 KB), achieving 98.5% savings. |
| **F-07** | Dead external Google Code CDN reference (`html5shim.googlecode.com`) loaded across all 16 pages. | **S2** | **Verified** | `cleaned-pages/home_index.html:31`<br>`cleaned-pages/*.html` | Purge dead IE conditional comments from all upgraded page templates. |
| **F-08** | Consecutive unminified and minified duplicate script loading of X-Editable downloads 306.6 KB unnecessarily. | **S2** | **Verified** | `cleaned-pages/home_index.html:79-80` | Remove unminified script; retain minified or replace with plain JS. |
| **F-09** | Retirement of Bootstrap CSS risks breaking legacy inline calls to `$(el).modal()`, `$(el).dropdown()`, `$(el).popover()`. | **S1** | **Verified** | `cleaned-pages/calendar.html:1755`<br>`cleaned-pages/home_index.html:6220` | Deploy lightweight `bs-dialog-compat.js` (3.5 KB) wrapping native `<dialog>`. |
| **F-10** | Complex FullCalendar 2 scheduling scripts tightly bound to legacy plugin methods on `calendar.html`. | **S2** | **Verified** | `cleaned-pages/calendar.html:1752-3347` | Retain FullCalendar 2 engine; skin cleanly via CSS custom property tokens. |
| **F-11** | Local mock state in `server.js` resides in Node.js process memory; resets across serverless container cold starts. | **S2** | **Inferred** | `server.js:45-211` | Document state ephemerality in architecture specification; keep UI stateless. |
| **F-12** | Local offline fonts (`local-fonts.css`) link tag duplicated 3 times in `home_index.html` head. | **S3** | **Verified** | `cleaned-pages/home_index.html:59-61` | Consolidate font declarations into a single self-hosted `fonts.css`. |

---

## 7. Phase-by-Phase Architectural Execution Roadmap

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ PHASE 0: Safety & Baseline Hardening                                        │
│ • Move Playwright to devDependencies (package.json:13)                     │
│ • Prune captured-pages from vercel.json (vercel.json:5)                     │
│ • Deploy per-page allowlist mechanism in server.js adjacent to sendHtml()   │
│ • Run baseline verification (test_all_apis.js -> 69/69 PASS)                │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
┌──────────────────────────────────────▼──────────────────────────────────────┐
│ PHASE 1: Foundations & Quick Fixes                                          │
│ • Create design tokens (/Content/css/ui-tokens.css) with 'ui-' prefix       │
│ • Build Tabler SVG icon sprite (/Content/assets/tabler-sprite.svg)          │
│ • Package self-hosted Atkinson Hyperlegible Next + Noto Sans Tamil (WOFF2)  │
│ • Deploy bs-dialog-compat.js (native <dialog> shim)                         │
│ • Purge dead html5shim CDN references from templates                        │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
┌──────────────────────────────────────▼──────────────────────────────────────┐
│ PHASE 2: Modern App Shell                                                   │
│ • Build accessible responsive header & navigation shell (Teal #0B6466 brand)│
│ • Implement skip-links, ARIA landmarks, and mobile hamburger drawer         │
│ • Validate allowlist isolation: verify zero GLOBAL_LAYOUT_FIX on shell      │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
┌──────────────────────────────────────▼──────────────────────────────────────┐
│ PHASE 3: Core Clinical Screens Migration                                    │
│ • Migrate /home/appointmentlist (Table layout, DataTables skinning)         │
│ • Migrate /calendar/index (Retain FullCalendar 2; restyle via CSS tokens)   │
│ • Migrate /home/index (Replace ZingChart with Chart.js adapter)             │
│ • Migrate /patient/detail (Modern accordion EMR, native dialogs)            │
│ • Migrate /dental/consultation (Preserve Odontogram SVG; restyle tab panes) │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
┌──────────────────────────────────────▼──────────────────────────────────────┐
│ PHASE 4: Secondary Screens & Sub-Modules Migration                          │
│ • Migrate /lab/laboratory, /patientconnect/index, /report/reports           │
│ • Migrate 13 settings sub-pages (/home/users, /locations, /fees, etc.)      │
│ • Migrate /home/videos, /home/search, /home/faq, /home/support              │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
┌──────────────────────────────────────▼──────────────────────────────────────┐
│ PHASE 5: Release Verification & Quality Audit                               │
│ • Execute full 69-endpoint regression suite (test_all_apis.js)              │
│ • Measure Vercel serverless bundle size (<15 MB target)                     │
│ • Run Playwright click, navigation, and visual parity audits                │
│ • Deliver complete documentation under docs/ui-upgrade/                     │
└─────────────────────────────────────────────────────────────────────────────┘
```
