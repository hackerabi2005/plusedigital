const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..', '..', '..');
const backlogPath = path.join(projectRoot, 'docs', 'ui-upgrade', 'backlog.csv');

// RFC 4180 CSV Parser
function parseCSV(text) {
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentField += '"';
        i++; // skip escaped quote
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === ',' && !insideQuotes) {
      currentRow.push(currentField);
      currentField = '';
    } else if ((char === '\r' || char === '\n') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++; // skip \n in \r\n
      }
      currentRow.push(currentField);
      if (currentRow.length > 1 || currentRow[0] !== '') {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

// RFC 4180 CSV Formatter
function formatCSVRow(fields) {
  return fields.map(field => {
    const str = String(field == null ? '' : field);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }).join(',');
}

const rawContent = fs.readFileSync(backlogPath, 'utf8');
const parsedRows = parseCSV(rawContent);

const header = parsedRows[0];
console.log('Original Header:', header);

// New header with Status, Defect Category, Reproduction Details
const newHeader = [
  'Task ID',
  'Phase',
  'Stream',
  'Screen/Component',
  'Description',
  'Severity',
  'Certainty',
  'Source File:Line',
  'Story Points',
  'Status',
  'Defect Category',
  'Reproduction Details'
];

const updatedRows = [];
updatedRows.push(newHeader);

// Map category based on stream / screen / description for TASK-001 through TASK-106
for (let i = 1; i < parsedRows.length; i++) {
  const row = parsedRows[i];
  if (!row || row.length < 5) continue;

  const taskId = row[0];
  const phase = row[1];
  const stream = row[2];
  const screen = row[3];
  const desc = row[4];
  const severity = row[5];
  const certainty = row[6];
  const source = row[7];
  const points = row[8];

  let status = 'Active';
  if (phase === 'Phase 0') {
    status = 'Planning Sign-Off';
  } else {
    status = 'Pending Execution';
  }

  let category = 'Design Issues';
  if (stream.includes('Stream 3') || desc.toLowerCase().includes('wcag') || desc.toLowerCase().includes('aria') || desc.toLowerCase().includes('accessibility')) {
    category = 'WCAG 2.2 AA Accessibility Defects';
  } else if (stream.includes('Stream 1') || desc.toLowerCase().includes('!important') || desc.toLowerCase().includes('z-index') || desc.toLowerCase().includes('global_layout_fix') || desc.toLowerCase().includes('collision')) {
    category = 'CSS Collisions';
  } else if (stream.includes('Stream 4') && (desc.toLowerCase().includes('server') || desc.toLowerCase().includes('api') || desc.toLowerCase().includes('endpoint') || desc.toLowerCase().includes('leak'))) {
    category = 'Code Breaks & Runtime Deficiencies';
  } else if (stream.includes('Stream 5') && (desc.toLowerCase().includes('domexception') || desc.toLowerCase().includes('trap') || desc.toLowerCase().includes('broken') || desc.toLowerCase().includes('syntax'))) {
    category = 'Code Breaks & Runtime Deficiencies';
  } else if (desc.toLowerCase().includes('parity') || desc.toLowerCase().includes('callback') || desc.toLowerCase().includes('preserve')) {
    category = 'Behavioral Parity';
  } else {
    category = 'Design Issues';
  }

  const reproduction = `Forensic audit finding documented in ${source}. Planned remediation in ${phase} work package.`;

  updatedRows.push([
    taskId,
    phase,
    stream,
    screen,
    desc,
    severity,
    certainty,
    source,
    points,
    status,
    category,
    reproduction
  ]);
}

// Active defects discovered during the 10-loop verification and security audits
const activeDefects = [
  {
    id: 'TASK-107',
    phase: 'Phase 3',
    stream: 'Stream 5',
    screen: 'Patient Detail EMR',
    desc: 'Patient communication navigation link triggers stuck transition hash trap (#) instead of navigating to /patient/patientcommunication',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/patient_detail.html:1620',
    points: '3',
    status: 'Active Defect (Tripped Loop 8)',
    category: 'Code Breaks & Runtime Deficiencies',
    reproduction: 'Navigate to http://localhost:3000/patient/detail?patientid=2223997, click patient communication link during loop execution; page appends # and fails transition within timeout.'
  },
  {
    id: 'TASK-108',
    phase: 'Phase 0',
    stream: 'Stream 4',
    screen: 'Practice Settings Master (14 Endpoints)',
    desc: 'Offline network leakage detected via external CDN URLs (html5shim.googlecode.com, rzp.io, deals.mydigitalclinic.net, domain.com, nba.com) across 14 endpoints',
    severity: 'S1',
    certainty: 'Verified',
    source: 'server.js:1296-1350',
    points: '3',
    status: 'Active Defect',
    category: 'Code Breaks & Runtime Deficiencies',
    reproduction: 'Execute node verify_security_and_phi.js; 14 backend responses return warnings for un-hermetic external HTTP/HTTPS CDN references.'
  },
  {
    id: 'TASK-109',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'Universal Interactive Elements (All 16 Pages)',
    desc: '100% of tested interactive elements lack visible focus indicators due to universal outline: none !important',
    severity: 'S1',
    certainty: 'Verified',
    source: 'captured-public-assets/Content/assets/Site_min.css:12',
    points: '5',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Tab through any interactive element on any page; no visible focus outline appears due to stylesheet suppression of :focus-visible.'
  },
  {
    id: 'TASK-110',
    phase: 'Phase 3',
    stream: 'Stream 3',
    screen: 'Odontogram Vector Chart',
    desc: '52 SVG tooth containers in dc_section1.html lack semantic button roles, FDI labels, keyboard navigation listeners, and aria-pressed attributes',
    severity: 'S0',
    certainty: 'Verified',
    source: 'cleaned-partials/dc_section1.html:96-160',
    points: '8',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Inspect /dental/consultation?patientid=2223997 with screen reader; teeth are announced as unlabelled images or skipped entirely.'
  },
  {
    id: 'TASK-111',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'App Shell Layout (All 16 Pages)',
    desc: 'Complete absence of <main> semantic landmark element across all 16 primary application pages',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/*.html',
    points: '3',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Inspect DOM tree on any of the 16 pages; content wrapped in generic <div> containers with zero <main> landmarks.'
  },
  {
    id: 'TASK-112',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'App Shell Header (All 16 Pages)',
    desc: 'Missing "Skip to main content" bypass link requiring screen reader / keyboard users to tab through 35+ header items',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/*.html:530',
    points: '2',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Load any primary page via keyboard; first tab focus lands on logo/header links with no bypass mechanism to primary content.'
  },
  {
    id: 'TASK-113',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'Viewport Meta Tag (15 of 16 Pages)',
    desc: 'Viewport meta tag contains user-scalable=no and maximum-scale=1.0 disabling pinch-to-zoom on mobile and tablet devices',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/home_index.html:6',
    points: '2',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Inspect <head> meta viewport on mobile viewport; browser disables zoom gesture violating WCAG SC 1.4.4 and SC 1.4.10.'
  },
  {
    id: 'TASK-114',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'Document Headings (15 of 16 Pages)',
    desc: 'Missing top-level <h1> headings across 15 of 16 primary application pages',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/*.html',
    points: '2',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Execute document.querySelectorAll("h1") on any page other than account_login.html; returns 0 elements.'
  },
  {
    id: 'TASK-115',
    phase: 'Phase 1',
    stream: 'Stream 1',
    screen: 'Brand Aqua Components',
    desc: 'Primary Brand Aqua (.bg-aqua #54c7c3 on white text) yields 1.94:1 contrast ratio failing WCAG AA 4.5:1 minimum',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/home_index.html:204',
    points: '3',
    status: 'Active Defect',
    category: 'Design Issues',
    reproduction: 'Measure computed contrast of white text inside .bg-aqua elements on dashboard; measured ratio is 1.94:1.'
  },
  {
    id: 'TASK-116',
    phase: 'Phase 1',
    stream: 'Stream 1',
    screen: 'Alert Notifications Partial',
    desc: 'Notification timestamps text color (#aeaeae on white) yields 2.19:1 contrast ratio failing WCAG AA 4.5:1 minimum',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-partials/alertdetails.html:20',
    points: '2',
    status: 'Active Defect',
    category: 'Design Issues',
    reproduction: 'Inspect alert details notification timestamps; text color #aeaeae on white background yields 2.19:1 contrast.'
  },
  {
    id: 'TASK-117',
    phase: 'Phase 1',
    stream: 'Stream 1',
    screen: 'Sidebar Navigation',
    desc: 'Dark sidebar navigation icons (#6a6c6f on #222d32) yield 2.73:1 contrast ratio failing WCAG 3.0:1 non-text minimum',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/home_index.html:568',
    points: '2',
    status: 'Active Defect',
    category: 'Design Issues',
    reproduction: 'Measure contrast of sidebar icon SVG fills on dark sidebar background; measured ratio is 2.73:1.'
  },
  {
    id: 'TASK-118',
    phase: 'Phase 1',
    stream: 'Stream 1',
    screen: 'Global Stylesheets',
    desc: '9,810 instances of !important across 39 static stylesheets causing cascade specificity gridlock and preventing standard overrides',
    severity: 'S1',
    certainty: 'Verified',
    source: 'captured-public-assets/Content/assets/*.css',
    points: '5',
    status: 'Active Defect',
    category: 'CSS Collisions',
    reproduction: 'Run static grep for !important across stylesheet bundle; 9,810 rules cataloged in Appendix C.'
  },
  {
    id: 'TASK-119',
    phase: 'Phase 1',
    stream: 'Stream 1',
    screen: 'Universal Dialogs & Popovers',
    desc: 'Multi-tier z-index collisions across competing values (999, 1040, 1050, 1051, 1055, 100000) causing modal backdrop and popover occlusion',
    severity: 'S1',
    certainty: 'Verified',
    source: 'captured-public-assets/Content/assets/bootstrap.css:1240',
    points: '3',
    status: 'Active Defect',
    category: 'CSS Collisions',
    reproduction: 'Open appointment popover simultaneously with modal dialog; popover renders partially occluded behind modal backdrop.'
  },
  {
    id: 'TASK-120',
    phase: 'Phase 0',
    stream: 'Stream 4',
    screen: 'Server Response Pipeline',
    desc: 'Invasive GLOBAL_LAYOUT_FIX in server.js injects hardcoded padding-top: 50px !important and body overrides into all served HTML pages',
    severity: 'S0',
    certainty: 'Verified',
    source: 'server.js:238-258',
    points: '5',
    status: 'Active Defect',
    category: 'CSS Collisions',
    reproduction: 'Inspect served HTML in browser; server.js unconditionally prepends inline <style> block with padding-top: 50px !important.'
  },
  {
    id: 'TASK-121',
    phase: 'Phase 3',
    stream: 'Stream 1',
    screen: 'Appointment List Register',
    desc: 'Negative margin layout hack (.pagetitle margin-top: -40px !important) causing visual header collision',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/appointment_list.html:1212',
    points: '2',
    status: 'Active Defect',
    category: 'CSS Collisions',
    reproduction: 'Inspect .pagetitle in appointment_list.html; hardcoded -40px negative margin causes collision with top fixed bar.'
  },
  {
    id: 'TASK-122',
    phase: 'Phase 3',
    stream: 'Stream 1',
    screen: 'Appointment List Register',
    desc: '328 duplicate lines of master layout <style> tags (lines 132-460) embedded directly in appointment_list.html',
    severity: 'S2',
    certainty: 'Verified',
    source: 'cleaned-pages/appointment_list.html:132-460',
    points: '2',
    status: 'Active Defect',
    category: 'CSS Collisions',
    reproduction: 'Inspect lines 132 to 460 in appointment_list.html; duplicate CSS definitions inflate page payload unnecessarily.'
  },
  {
    id: 'TASK-123',
    phase: 'Phase 2',
    stream: 'Stream 5',
    screen: 'Sidebar Navigation (All 16 Pages)',
    desc: 'Sidebar navigation items lack accessible text labels ([icon]) and contain 3 duplicated links to /calendar/index',
    severity: 'S2',
    certainty: 'Verified',
    source: 'check_all_page_navs.js:19',
    points: '2',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Run node check_all_page_navs.js; 7 sidebar items per page output [icon] -> /calendar/index multiple times without accessible names.'
  },
  {
    id: 'TASK-124',
    phase: 'Phase 2',
    stream: 'Stream 5',
    screen: 'Sidebar Navigation (All 16 Pages)',
    desc: 'Sidebar menu items #menuAppointmentList, #menuSearch, and #bulkMessage permanently hidden via hardcoded inline styles (display:none)',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/home_index.html:585',
    points: '2',
    status: 'Active Defect',
    category: 'Design Issues',
    reproduction: 'Inspect sidebar navigation DOM in home_index.html; appointment list and search menu items are suppressed via style="display:none".'
  },
  {
    id: 'TASK-125',
    phase: 'Phase 3',
    stream: 'Stream 3',
    screen: 'Patient Detail EMR Spans',
    desc: 'Patient personal and contact detail editable spans (X-Editable) are plain <span> tags un-activatable via keyboard',
    severity: 'S0',
    certainty: 'Verified',
    source: 'cleaned-partials/pd_personalDetail.html:9-66',
    points: '8',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Navigate through patient personal details with keyboard Tab; editable spans receive zero focus and cannot be edited without mouse.'
  },
  {
    id: 'TASK-126',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'Image Elements (All 16 Pages)',
    desc: '1,033 image elements across 40 template files lack descriptive alt attributes including primary header clinic logos',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/*.html:646',
    points: '3',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Inspect header desktop and mobile logos; <img src="/Content/images/Pulse-logo-resize-1.png"> has no alt attribute.'
  },
  {
    id: 'TASK-127',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'Form Inputs (Search & Modals)',
    desc: 'Search input fields (#txtsearch) and modal dropdowns (#color_selector) lack programmatic labels and rely exclusively on placeholders',
    severity: 'S0',
    certainty: 'Verified',
    source: 'cleaned-pages/search.html:1255',
    points: '3',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Run accessibility inspector on search input; input lacks linked <label for="..."> or aria-label.'
  },
  {
    id: 'TASK-128',
    phase: 'Phase 2',
    stream: 'Stream 3',
    screen: 'Toast Notifications',
    desc: 'Notification popups generated via notificationFx lack ARIA live region attributes (role="status", aria-live="polite")',
    severity: 'S1',
    certainty: 'Verified',
    source: 'captured-public-assets/Content/assets/notificationFx.js:81',
    points: '2',
    status: 'Active Defect',
    category: 'WCAG 2.2 AA Accessibility Defects',
    reproduction: 'Trigger notification banner; screen reader does not announce incoming appointment or patient check-in alerts.'
  },
  {
    id: 'TASK-129',
    phase: 'Phase 1',
    stream: 'Stream 1',
    screen: 'Tamil Localization Typography',
    desc: 'Tamil clinical terminology suffers diacritic clipping and line collisions due to rigid line-height: .7 and 10px minimum font sizes',
    severity: 'S1',
    certainty: 'Verified',
    source: 'captured-public-assets/Content/assets/styles.min.css:1',
    points: '3',
    status: 'Active Defect',
    category: 'Design Issues',
    reproduction: 'Render Tamil dental clinical notes in patient EMR; upper pulli dots and vowel markers get clipped by adjacent lines.'
  },
  {
    id: 'TASK-130',
    phase: 'Phase 3',
    stream: 'Stream 2',
    screen: 'Dashboard Weekly Production',
    desc: 'Dashboard relies on proprietary ZingChart vendor script without responsive fallback data table or tokenized theming',
    severity: 'S1',
    certainty: 'Verified',
    source: 'cleaned-pages/home_index.html:1364',
    points: '5',
    status: 'Active Defect',
    category: 'Design Issues',
    reproduction: 'Inspect #chartDiv3 on dashboard; proprietary ZingChart canvas renders without screen reader accessible alternative.'
  },
  {
    id: 'TASK-131',
    phase: 'Phase 4',
    stream: 'Stream 5',
    screen: 'Social Media Hub',
    desc: 'Category filtering tabs in social.html use non-standard ID selector syntax triggering DOMException errors in browser console',
    severity: 'S2',
    certainty: 'Verified',
    source: 'cleaned-pages/social.html:1304',
    points: '2',
    status: 'Active Defect',
    category: 'Code Breaks & Runtime Deficiencies',
    reproduction: 'Click category filtering tabs in social.html; invalid querySelector invocation throws DOMException in console.'
  },
  {
    id: 'TASK-132',
    phase: 'Phase 3',
    stream: 'Stream 4',
    screen: 'Dashboard Script Dependencies',
    desc: 'Duplicate consecutive script tags in home_index.html loading both unminified and minified bootstrap-editable.js',
    severity: 'S2',
    certainty: 'Verified',
    source: 'cleaned-pages/home_index.html:79-80',
    points: '1',
    status: 'Active Defect',
    category: 'Code Breaks & Runtime Deficiencies',
    reproduction: 'Inspect lines 79-80 of home_index.html; redundant consecutive script imports inflate download payload.'
  }
];

// Append active defects to updatedRows
for (const defect of activeDefects) {
  updatedRows.push([
    defect.id,
    defect.phase,
    defect.stream,
    defect.screen,
    defect.desc,
    defect.severity,
    defect.certainty,
    defect.source,
    defect.points,
    defect.status,
    defect.category,
    defect.reproduction
  ]);
}

// Format back to RFC 4180 CSV
const formattedCSV = updatedRows.map(row => formatCSVRow(row)).join('\r\n') + '\r\n';

fs.writeFileSync(backlogPath, formattedCSV, 'utf8');

console.log(`Successfully updated backlog.csv with RFC 4180 compliance! Total rows: ${updatedRows.length}`);
