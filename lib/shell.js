const { escapeHtml: esc, SUPPORTED_CURRENCIES, getCurrencyMeta, normalizeCurrencyCode } = require('./store');

let UI_ASSET_VER = '45';
try {
  const { UI_ASSET_HASH } = require('../src/generated/templates.js');
  if (UI_ASSET_HASH && String(UI_ASSET_HASH).trim()) UI_ASSET_VER = String(UI_ASSET_HASH).trim();
} catch {}
const SIDEBAR_PREPAINT_SCRIPT = `<script src="/ui/prepaint.js?v=${UI_ASSET_VER}"></script>`;
const UI_HEAD = [
  SIDEBAR_PREPAINT_SCRIPT,
  `<link rel="manifest" href="/manifest.webmanifest">`,
  `<meta name="theme-color" content="#0B6466">`,
  `<link rel="preload" href="/ui/fonts/atkinson-hyperlegible-next-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>`,
  `<link rel="preload" href="/ui/fonts/atkinson-hyperlegible-next-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin>`,
  `<link rel="preload" href="/ui/fonts/atkinson-hyperlegible-next-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>`,
  `<link rel="preload" href="/ui/fonts/atkinson-hyperlegible-next-latin-700-normal.woff2" as="font" type="font/woff2" crossorigin>`,
  `<link rel="stylesheet" href="/ui/tokens.css?v=${UI_ASSET_VER}">`,
  `<link rel="stylesheet" href="/ui/ui.css?v=${UI_ASSET_VER}">`,
  `<script src="/ui/htmx.min.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/pulse-wasm.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/ui-a11y.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/ui-motion.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/ui-flows.js?v=${UI_ASSET_VER}" defer></script>`
].join('');

const SIDEBAR_ITEMS = [
  { section: 'CLINICAL', key: 'dashboard', id: 'menuDashboard', href: '/home/index', icon: 'fas fa-tachometer-alt', label: 'Dashboard' },
  { section: 'CLINICAL', key: 'calendar', id: 'menuCalendar', href: '/calendar/index', icon: 'fas fa-calendar-alt', label: 'Schedule' },
  { section: 'CLINICAL', key: 'patients', id: 'menuSearch', href: '/home/search', icon: 'fas fa-users', label: 'Patients' },
  { section: 'OPERATIONS', key: 'billing', id: 'menuBilling', href: '/report/reports?module=billing', icon: 'fas fa-credit-card', label: 'Billing' },
  { section: 'OPERATIONS', key: 'recalls', id: 'menuRecalls', href: '/patientconnect/index', icon: 'fas fa-bell', label: 'Recalls' },
  { section: 'OPERATIONS', key: 'lab', id: 'menuLab', href: '/lab/laboratory', icon: 'fas fa-flask', label: 'Lab & Stock' },
  { section: 'SYSTEM', key: 'settings', id: 'menuSettings', href: '/home/settings', icon: 'fas fa-cog', label: 'Settings' }
];

function computeDoctorMonogram(name) {
  const cleaned = String(name || '')
    .replace(/^(dr|prof|mr|ms|mrs)\.?\s+/i, '')
    .trim();
  if (!cleaned) return 'DG';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return cleaned.slice(0, 2).toUpperCase();
}

function normalizeDoctorContext(doctor) {
  const d = doctor || {};
  const userId = String(d.userId || d.id || '').trim();
  const name = String(d.name || d.doctorName || d.loginId || 'Doctor').trim() || 'Doctor';
  const clinicName = String(d.clinicName || (d.name || d.doctorName ? `${name} Dental Clinic` : 'Dentagram Clinic')).trim();
  const loginId = String(d.loginId || '').trim();
  const qualification = String(d.qualification || '').trim();
  const monogram = computeDoctorMonogram(name);
  const currencyCode = typeof normalizeCurrencyCode === 'function'
    ? normalizeCurrencyCode(d.currencyCode || 'INR')
    : String(d.currencyCode || 'INR').toUpperCase();
  const curMeta = typeof getCurrencyMeta === 'function'
    ? getCurrencyMeta(currencyCode)
    : { code: currencyCode, symbol: d.currencySymbol || '₹' };
  const currencySymbol = String(d.currencySymbol || (curMeta && curMeta.symbol) || '₹');
  return { userId, name, clinicName, loginId, qualification, monogram, currencyCode, currencySymbol };
}

function resolveActiveKeyFromPath(pathname, search = '') {
  const raw = String(pathname || '');
  const qIdx = raw.indexOf('?');
  const pathPart = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
  const queryPart = search || (qIdx >= 0 ? raw.slice(qIdx) : '');
  const p = pathPart.toLowerCase().replace(/\/+$/, '') || '/';
  const q = String(queryPart || '').toLowerCase();
  if (p === '/' || p === '/home' || p === '/home/index') return 'dashboard';
  if (p.startsWith('/calendar') || p.startsWith('/home/appointmentlist')) return 'calendar';
  if (p.startsWith('/patientconnect')) return 'recalls';
  if (p.startsWith('/home/search') || p === '/search' || p.startsWith('/patient/') || p.startsWith('/dental/')) return 'patients';
  if (p.startsWith('/report') || p.startsWith('/home/expenses') || p.startsWith('/expense')) return 'billing';
  if (p.startsWith('/lab') || p.startsWith('/inventory/index') || p.startsWith('/inventory/inventory') || p.startsWith('/home/inventory')) return 'lab';
  if (p.startsWith('/inventory/supplier')) return 'settings';
  if (
    p.startsWith('/home/videos') || p.startsWith('/social') ||
    p === '/home/profile' || p.startsWith('/home/profileview') || p === '/profileview' ||
    p.startsWith('/home/myaccount') || p.startsWith('/home/usage') ||
    p.startsWith('/home/paymenthistory') || p.startsWith('/home/faq') || p.startsWith('/home/support')
  ) {
    return 'settings';
  }
  if (p.startsWith('/account/logoff')) return 'signout';
  if (
    p.startsWith('/home/settings') || p === '/settings' ||
    p.startsWith('/home/users') || p === '/users' ||
    p.startsWith('/home/locations') || p === '/locations' ||
    p.startsWith('/home/consultation') || p.startsWith('/home/clinicalnotes') ||
    p.startsWith('/home/drugs') || p.startsWith('/home/remedies') || p === '/remedies' ||
    p.startsWith('/home/packageremedies') || p === '/packageremedies' ||
    p.startsWith('/home/procedure') || p === '/procedure' ||
    p.startsWith('/home/treatmentpackages') || p === '/treatmentpackages' ||
    p.startsWith('/home/appointmenttiming') ||
    p.startsWith('/home/prescriptions') || p.startsWith('/home/lab') ||
    p.startsWith('/home/supplier') || p === '/supplier' ||
    p.startsWith('/home/expense') || p.startsWith('/home/groups') || p === '/groups' ||
    p.startsWith('/home/referr') || p === '/referral' || p.startsWith('/home/dental') ||
    p.startsWith('/home/fees') || p === '/fees' ||
    p.startsWith('/home/paymenttypes') || p.startsWith('/home/consents') || p === '/consents' ||
    p.startsWith('/home/medicalconditions') || p === '/medicalconditions' ||
    p.startsWith('/home/deactivatedpatients')
  ) {
    return 'settings';
  }
  return '';
}

function renderAccountMenuItemsHtml(doc) {
  const sub = doc.clinicName || (doc.loginId ? `Login ID: ${doc.loginId}` : 'Dentagram Clinical Workstation');
  return [
    '<div class="ui-acct-head px-3 py-2 border-bottom">',
    `  <div class="ui-acct-name">${esc(doc.name)}</div>`,
    `  <div class="ui-acct-sub">${esc(sub)}</div>`,
    '</div>',
    '<div class="ui-acct-section-label" role="presentation">Clinic &amp; Team</div>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/profile" role="menuitem"><i class="fas fa-user-md" aria-hidden="true"></i> My Profile</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/settings?tab=users" role="menuitem"><i class="fas fa-user-plus" aria-hidden="true"></i> Doctors &amp; Staff</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/settings" role="menuitem"><i class="fas fa-cog" aria-hidden="true"></i> Settings</a>',
    '<div class="dropdown-divider my-1" role="separator"></div>',
    '<div class="ui-acct-section-label" role="presentation">Account</div>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/profileview" role="menuitem"><i class="fas fa-database" aria-hidden="true"></i> Backup &amp; Data</a>',
    '<button type="button" class="TabStyleButtonSplitDropdownListItem ui-acct-menu-btn w-100 text-left border-0 bg-transparent" role="menuitem" data-ui-action="open-shortcuts" data-ui-event="open_shortcuts"><i class="fas fa-keyboard" aria-hidden="true"></i> <span>Keyboard Shortcuts</span> <span class="ui-kbd-chip ml-auto" aria-hidden="true">?</span></button>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/faq" role="menuitem"><i class="fas fa-question-circle" aria-hidden="true"></i> Help &amp; FAQ</a>',
    '<div class="dropdown-divider my-1" role="separator"></div>',
    '<form method="post" action="/account/logoff" class="m-0"><button type="submit" class="TabStyleButtonSplitDropdownListItem ui-menu-signout ui-menu-signout-btn w-100 text-left border-0 bg-transparent" role="menuitem" data-ui-event="sign_out"><i class="fas fa-sign-out-alt" aria-hidden="true"></i> Sign Out</button></form>'
  ].join('');
}

function renderMonogramAvatarHtml(monogram) {
  return `<span class="ui-acct-avatar" aria-hidden="true">${esc(monogram || 'DG')}</span>`;
}

function renderCurrencyOptionsHtml(selectedCode = 'INR', shortLabel = false) {
  const list = Array.isArray(SUPPORTED_CURRENCIES) && SUPPORTED_CURRENCIES.length
    ? SUPPORTED_CURRENCIES
    : [
        { code: 'USD', symbol: '$', name: 'US Dollar' },
        { code: 'EUR', symbol: '€', name: 'Euro' },
        { code: 'GBP', symbol: '£', name: 'British Pound' },
        { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
        { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham' },
        { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal' },
        { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
        { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
        { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
        { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
        { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc' },
        { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar' },
        { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit' },
        { code: 'ZAR', symbol: 'R', name: 'South African Rand' }
      ];
  const sel = String(selectedCode || 'INR').toUpperCase();
  return list.map((c) => {
    const label = shortLabel
      ? `${esc(c.code)} (${esc(c.symbol)})`
      : `${esc(c.code)} (${esc(c.symbol)}) — ${esc(c.name)}`;
    return `<option value="${esc(c.code)}"${c.code === sel ? ' selected' : ''}>${label}</option>`;
  }).join('');
}

function buildTopbarHtml(doctor = null) {
  const doc = normalizeDoctorContext(doctor);
  const menuItems = renderAccountMenuItemsHtml(doc);
  const avatar = renderMonogramAvatarHtml(doc.monogram);
  return `<nav class="navbar fixed-top" data-shell-chrome="v1" aria-label="Primary clinic toolbar">
    <div id="headerIcons" class="container-fluid">
      <header class="main-header">
        <div id="DesktopNavbarMenuSerachCol">
          <div class="pull-right">
            <a href="/home/index" class="ui-topbar-clinic ui-brand-lockup d-none d-lg-inline-flex" title="Dentagram — ${esc(doc.clinicName)}"><img src="/ui/dentagram-logo.png?v=${UI_ASSET_VER}" alt="Dentagram" class="ui-brand-wordmark" width="134" height="38"></a>
            <form id="desktopSearch" class="ui-search-expand" action="/home/search" method="get" role="search" aria-label="Global patient search">
              <i class="fas fa-search btnAdvace-searchIcon" aria-hidden="true"></i>
              <input id="dashboardGlobalSearch" name="q" type="search" class="search_form-control searchfield" placeholder="Search or Ctrl+K" aria-label="Search patients or jump to module (Ctrl+K)" autocomplete="off">
            </form>
            <div class="ui-topbar-right-group">
              <button type="button" id="topNewPatientBtn" class="btn btn-sm btn-primary d-none d-lg-inline-flex ui-topbar-cta" data-ui-new-patient="1" data-ui-magnetic="1" data-ui-action="new-patient" data-ui-event="new_patient" title="Register New Patient (Alt+N / N)"><i class="fas fa-user-plus mr-1" aria-hidden="true"></i>New Patient</button>
              <div id="desktopNavMenu">
                <ul>
                  <li class="navbarMenuItem ui-topbar-book-item">
                    <a id="top-book-appointment" href="/calendar/index" data-ui-action="quick-book" data-ui-event="book_slot" title="Book Appointment (B)" aria-label="Book appointment" class="ui-topbar-book-btn d-inline-flex align-items-center">
                      <i id="dekstopappointmentimg" class="fas fa-calendar-plus navbarMenuItemIcon" aria-hidden="true"></i>
                      <span class="d-none d-lg-inline ml-1 ui-topbar-label">Book</span>
                    </a>
                  </li>
                  <li class="ui-topbar-divider d-none d-lg-block" aria-hidden="true"></li>
                  <li class="navbarMenuItem dropdown ui-relative">
                    <a id="alertsDropdown" href="/home/appointmentlist" role="button" aria-haspopup="true" aria-expanded="false" aria-controls="desktopAlertsMenu" title="Appointments &amp; Alerts" aria-label="Appointments and alerts">
                      <i class="fas fa-bell navbarMenuItemIcon" aria-hidden="true"></i>
                    </a>
                    <div id="desktopAlertsMenu" class="dropdown-menu dropdown-menu-right ui-alerts-menu ui-d-none ui-alerts-menu-box" aria-labelledby="alertsDropdown" aria-hidden="true" inert>
                      <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom">
                        <span class="font-weight-bold small ui-text-ink">Notifications</span>
                        <a href="/home/appointmentlist" class="small ui-text-teal ui-fw-600">View All</a>
                      </div>
                      <div class="notificationContent" id="newnotificationdata"></div>
                    </div>
                  </li>
                  <li class="navbarMenuItemUser ui-relative">
                    <button type="button" id="UserdropdownMenuButton" class="ui-avatar-btn" aria-label="${esc(doc.monogram)} — ${esc(doc.name)} — Account and clinic menu" aria-expanded="false" aria-controls="UserdropdownMenuCard">
                      ${avatar}
                    </button>
                    <div id="UserdropdownMenuCard" class="accountSettingMenuCard ui-d-none" role="menu" aria-hidden="true" inert>
                      ${menuItems}
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
        <div id="MobileNavbarMenuSearchCol">
          <div class="ui-mob-nav-bar" id="mobileNavMenu">
            <div class="ui-mob-header-left">
              <button type="button" id="dekstopMenuIcon" class="ui-header-action-btn" aria-label="Open navigation menu" aria-expanded="false" aria-controls="dekstopmenu">
                <i class="fas fa-bars" aria-hidden="true"></i>
              </button>
              <a href="/home/index" class="ui-mob-clinic-title ui-brand-lockup d-lg-none"><img src="/ui/dentagram-logo.png?v=${UI_ASSET_VER}" alt="Dentagram" class="ui-brand-wordmark-sm" width="106" height="30"></a>
            </div>
            <ul class="d-flex flex-row align-items-center mb-0 flex-shrink-0 ui-list-none-p0 ui-gap-1">
              <li class="navbarMenuItem">
                <button type="button" id="uiMobileSearchToggle" data-ui-mob-search-toggle="1" class="ui-header-action-btn" aria-label="Search patients or jump" aria-expanded="false" aria-controls="mobSearch" title="Search">
                  <i class="fas fa-search navbarMenuItemIcon" aria-hidden="true"></i>
                </button>
              </li>
              <li class="navbarMenuItem dropdown ui-relative">
                <a id="mobilealertsDropdown" href="/home/appointmentlist" role="button" aria-haspopup="true" aria-expanded="false" aria-controls="mobileAlertsMenu" title="Appointments &amp; Alerts" aria-label="Appointments and alerts">
                  <i class="fas fa-bell navbarMenuItemIcon" aria-hidden="true"></i>
                </a>
                <div id="mobileAlertsMenu" class="dropdown-menu dropdown-menu-right ui-alerts-menu ui-d-none ui-alerts-menu-box" aria-labelledby="mobilealertsDropdown" aria-hidden="true" inert>
                  <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom">
                    <span class="font-weight-bold small ui-text-ink">Notifications</span>
                    <a href="/home/appointmentlist" class="small ui-text-teal ui-fw-600">View All</a>
                  </div>
                  <div class="notificationContent" id="newmobilenotificationdata"></div>
                </div>
              </li>
              <li class="navbarMenuItem">
                <a id="mobile-book-appointment" href="/calendar/index" data-ui-action="quick-book" data-ui-event="book_slot" title="Book Appointment" aria-label="Book appointment">
                  <i id="mobileappointmentimg" class="fas fa-calendar-plus navbarMenuItemIcon" aria-hidden="true"></i>
                </a>
              </li>
              <li class="navbarMenuItemUser ui-relative">
                <button type="button" id="UserdropdownMenuButtonMobile" class="ui-avatar-btn" data-ui-action="toggle-mobile-avatar" aria-label="${esc(doc.monogram)} — ${esc(doc.name)} — Account and clinic menu" aria-expanded="false" aria-controls="UserdropdownMenuCardMobile">
                  ${avatar}
                </button>
                <div id="UserdropdownMenuCardMobile" class="accountSettingMenuCardMobile ui-d-none" role="menu" aria-hidden="true" inert>
                  ${menuItems}
                </div>
              </li>
            </ul>
          </div>
        </div>
      </header>
    </div>
    <div id="mobSearch" aria-hidden="true" inert>
      <div class="search_input-group-btn">
        <div class="input-group SerchPosMob">
          <form action="/home/search" method="get" role="search" aria-label="Mobile patient search" class="d-flex m-0 ui-mob-search-form">
            <input id="srch-term-mobile" name="q" type="search" class="search_form-control searchfield1" placeholder="Search patients or jump to module..." aria-label="Search patients or jump to module" autocomplete="off">
          </form>
        </div>
      </div>
    </div>
  </nav>
  <div class="ui-d-none" id="ipadSearch" aria-hidden="true" inert>
    <input type="text" class="searchfield2" id="srch-term-ipad" name="dental" aria-label="Search patients" tabindex="-1">
  </div>`;
}

function renderTopbarHtml(doctor = null) {
  return buildTopbarHtml(doctor);
}

function renderSidebarHtml(activeKey = '', doctor = null) {
  const key = String(activeKey || '').toLowerCase();
  const doc = normalizeDoctorContext(doctor);
  const densityDocKey = doc.userId || doc.loginId || 'default';
  let lastSection = '';
  const lis = SIDEBAR_ITEMS.map((item) => {
    const isActive = key && item.key === key;
    let prefix = '';
    if (item.section && item.section !== lastSection) {
      lastSection = item.section;
      prefix = `<li class="ui-sidebar-section-label">${esc(item.section)}</li>`;
    }
    if (item.isolated) {
      prefix += '<li class="ui-sidebar-divider" aria-hidden="true"></li>';
    }
    const liCls = [isActive ? 'active' : '', item.isolated ? 'ui-sidebar-signout' : ''].filter(Boolean).join(' ');
    return `${prefix}<li id="${esc(item.id)}"${liCls ? ` class="${liCls}"` : ''}><a href="${esc(item.href)}" title="${esc(item.label)}" data-ui-event="nav_${esc(item.key)}"${isActive ? ' aria-current="page"' : ''}><i class="${esc(item.icon)}" aria-hidden="true"></i><span class="ui-sr-only">${esc(item.label)}</span></a></li>`;
  }).join('');
  return `<aside id="dekstopmenu" class="main-sidebar" data-shell-chrome="v1" aria-label="Clinic navigation">
    <section class="sidebar">
      <div class="ui-drawer-head d-lg-none">
        <span class="ui-drawer-brand ui-brand-lockup"><img src="/ui/dentagram-logo.png?v=${UI_ASSET_VER}" alt="Dentagram" class="ui-brand-wordmark-sm" width="106" height="30"></span>
        <button type="button" id="uiDrawerCloseBtn" class="ui-modal-close" aria-label="Close navigation menu">&times;</button>
      </div>
      <ul class="sidebar-menu">${lis}</ul>
      <div class="ui-sidebar-foot d-none d-lg-flex flex-row align-items-center">
        <button type="button" id="uiSidebarToggleBtn" class="ui-sidebar-toggle ui-sidebar-toggle-main" aria-label="Collapse navigation labels" aria-expanded="true" title="Collapse navigation labels">
          <i class="fas fa-angle-double-left" aria-hidden="true"></i>
          <span class="ui-sidebar-toggle-label">Collapse</span>
        </button>
        <button type="button" id="uiSidebarDensityBtn" class="ui-sidebar-toggle ui-sidebar-density-btn ui-sidebar-density-compact" data-sidebar-density-toggle="1" data-ui-action="toggle-sidebar-density" data-doctor-id="${esc(densityDocKey)}" aria-label="Switch compact or comfortable sidebar spacing" aria-pressed="false" title="Compact / Comfortable spacing">
          <i class="fas fa-sliders-h" aria-hidden="true"></i>
          <span class="ui-sidebar-density-label ui-sr-only">Comfortable</span>
        </button>
      </div>
    </section>
  </aside>`;
}

function renderMobileBottomNavHtml(activeKey = '') {
  const key = String(activeKey || '').toLowerCase();
  const itemCls = (k) => `ui-mbn-item${key === k ? ' is-active' : ''}`;
  const ariaCur = (k) => (key === k ? ' aria-current="page"' : '');
  return `<nav class="ui-mobile-bottom-nav d-lg-none" aria-label="Quick clinic navigation">
    <a href="/home/index" class="${itemCls('dashboard')}" data-ui-event="nav_dashboard"${ariaCur('dashboard')}>
      <i class="fas fa-home" aria-hidden="true"></i>
      <span>Home</span>
    </a>
    <a href="/calendar/index" class="${itemCls('calendar')}" data-ui-event="nav_calendar"${ariaCur('calendar')}>
      <i class="fas fa-calendar-alt" aria-hidden="true"></i>
      <span>Calendar</span>
    </a>
    <button type="button" class="ui-mbn-item ui-mbn-fab" id="uiMobileFabBtn" data-ui-action="mobile-fab-toggle" aria-expanded="false" aria-controls="uiFabSpeedDial" aria-label="Quick add menu">
      <span class="ui-mbn-fab-circle"><i class="fas fa-plus" aria-hidden="true"></i></span>
      <span>Add</span>
    </button>
    <a href="/home/search" class="${itemCls('patients')}" data-ui-event="nav_patients"${ariaCur('patients')}>
      <i class="fas fa-users" aria-hidden="true"></i>
      <span>Patients</span>
    </a>
    <button type="button" class="ui-mbn-item" data-ui-action="open-drawer" aria-label="Open full clinic menu" aria-controls="dekstopmenu">
      <i class="fas fa-bars" aria-hidden="true"></i>
      <span>More</span>
    </button>
  </nav>
  <div id="uiFabSpeedDial" class="ui-fab-sheet d-lg-none" hidden role="region" aria-label="Quick create options">
    <button type="button" class="btn btn-primary btn-block mb-2" data-ui-action="quick-book" data-ui-event="book_slot"><i class="fas fa-calendar-plus mr-2" aria-hidden="true"></i>Quick Book Slot</button>
    <button type="button" class="btn btn-outline-primary btn-block" data-ui-action="new-patient" data-ui-new-patient="1" data-ui-event="new_patient"><i class="fas fa-user-plus mr-2" aria-hidden="true"></i>New Patient</button>
  </div>`;
}

function renderUnifiedAddPatientModalHtml(doctor = null) {
  const locs = (doctor && Array.isArray(doctor.locations) && doctor.locations.length)
    ? doctor.locations
    : [{ id: 'loc-1', name: 'Main Clinic' }];
  const locOpts = locs.map((l, idx) =>
    `<option value="${esc(l.id || ('loc-' + (idx + 1)))}"${idx === 0 ? ' selected' : ''}>${esc(l.name || 'Main Clinic')}</option>`
  ).join('');
  const dialCode = String((doctor && doctor.dialCode) || '91').replace(/\D/g, '') || '91';
  return `<div id="quickAddPatientModal" class="ui-modal-backdrop" role="presentation" aria-hidden="true" inert>
    <div class="ui-confirm-dialog ui-dash-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="quickAddModalTitle">
      <div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between">
        <div class="d-flex align-items-center flex-wrap ui-gap-2">
          <span id="quickAddModalTitle">Register New Patient</span>
          <span id="quickAddFilePreview" class="badge badge-light tabular-nums ui-fs-12 ui-fw-500" data-next-file-preview="1">Next File # &mdash; Auto</span>
        </div>
        <button type="button" class="ui-modal-close" data-ui-modal-close="1" aria-label="Close register patient dialog">&times;</button>
      </div>
      <div id="quickAdd" class="ui-dash-modal-body">
        <form class="form ui-dash-form m-0" name="quickAdd" action="#" method="post" id="fmborder" novalidate>
          <div id="quickAddError" class="alert alert-danger d-none mb-3" role="alert"></div>
          <div class="row">
            <div class="col-md-6 col-12 mb-3">
              <label for="firstName2" class="control-label mb-1">First Name <span class="text-danger" aria-hidden="true">*</span></label>
              <input class="form-control smart" id="firstName2" type="text" name="firstName2" placeholder="e.g. Aarav" maxlength="50" required autocomplete="off" aria-describedby="errorFirstname">
              <small class="text-danger d-none" id="errorFirstname" role="alert">First name is required (50 characters or fewer).</small>
            </div>
            <div class="col-md-6 col-12 mb-3">
              <label for="cellPhone2" class="control-label mb-1">Mobile <span class="text-danger" aria-hidden="true">*</span></label>
              <input class="form-control tabular-nums" name="cellPhone2" id="cellPhone2" type="tel" placeholder="e.g. 98765 43210" maxlength="20" required autocomplete="off" aria-describedby="errormobile">
              <small class="form-text text-muted ui-helper-oneline" id="errormobile">+${esc(dialCode)}, spaces &amp; dashes auto-formatted</small>
              <div id="dupPhoneWarn" class="alert alert-warning py-1 px-2 mt-1 mb-0 small d-none" role="status"></div>
            </div>
          </div>
          <div class="row">
            <div class="col-md-6 col-12 mb-3">
              <span class="control-label d-block mb-1">Gender</span>
              <div class="ui-gender-pills" role="radiogroup" aria-label="Patient gender" aria-describedby="errorGender">
                <label class="ui-gender-pill" for="male">
                  <input type="radio" name="Gender2" id="male" value="1">
                  <span>Male</span>
                </label>
                <label class="ui-gender-pill" for="female">
                  <input type="radio" name="Gender2" id="female" value="2">
                  <span>Female</span>
                </label>
                <label class="ui-gender-pill" for="genderOther">
                  <input type="radio" name="Gender2" id="genderOther" value="3">
                  <span>Other</span>
                </label>
              </div>
              <small class="text-danger d-none" id="errorGender" role="alert"></small>
            </div>
            <div class="col-md-6 col-12 mb-3">
              <label for="allergies2" class="control-label mb-1">Allergies / Medical Alerts</label>
              <input class="form-control" name="allergies2" id="allergies2" type="text" placeholder="e.g. Penicillin, Diabetes, Warfarin" maxlength="200" autocomplete="off">
            </div>
          </div>
          <details id="quickAddOptional" class="ui-quickadd-more mb-3">
            <summary class="ui-quickadd-more-summary">
              <i class="fas fa-sliders-h mr-1" aria-hidden="true"></i>More details <span class="text-muted font-weight-normal">(Last name, DOB, email, file #, branch)</span>
            </summary>
            <div class="row pt-2">
              <div class="col-md-6 col-12 mb-2">
                <label for="lastName2" class="control-label mb-1">Last Name</label>
                <input class="form-control smart" id="lastName2" name="lastName2" type="text" placeholder="Optional" maxlength="50" autocomplete="off" aria-describedby="errorLastname">
                <small class="text-danger d-none" id="errorLastname" role="alert">Last name must be 50 characters or fewer.</small>
              </div>
              <div class="col-md-6 col-12 mb-2" id="dobControl">
                <label for="DateOfBirth2" class="control-label mb-1">Date of Birth</label>
                <input class="form-control tabular-nums" name="DateOfBirth2" id="DateOfBirth2" type="text" inputmode="text" placeholder="DD/MM/YYYY or 12 Mar 1990" autocomplete="off" aria-describedby="dobParsedHint errorDob">
                <small class="form-text text-muted" id="dobParsedHint" aria-live="polite">Accepts DD/MM/YYYY, YYYY-MM-DD, DD-MM-YY, or 12 Mar 1990</small>
                <small class="text-danger d-none" id="errorDob" role="alert"></small>
              </div>
              <div class="col-md-4 col-6 mb-2">
                <label for="age" class="control-label mb-1">Age</label>
                <input class="form-control tabular-nums" name="age" id="age" type="number" min="0" max="120" placeholder="Years" aria-describedby="errorAge">
                <small class="text-danger d-none" id="errorAge" role="alert"></small>
              </div>
              <div class="col-md-8 col-6 mb-2">
                <label for="email2" class="control-label mb-1">Email</label>
                <input class="form-control" name="email2" id="email2" type="email" placeholder="Optional" autocomplete="off" aria-describedby="errorEmail">
                <small class="text-danger d-none" id="errorEmail" role="alert"></small>
              </div>
              <div class="col-md-6 col-12 mb-2">
                <label for="fileNumber2" class="control-label mb-1">File #</label>
                <input class="form-control tabular-nums" name="fileNumber2" id="fileNumber2" type="text" placeholder="Auto-assigned" aria-describedby="prevfilenumber fileerror">
                <small class="form-text text-muted tabular-nums" id="prevfilenumber">Previous file # will auto-increment</small>
                <small class="text-danger d-none" id="fileerror" role="alert">File number already exists.</small>
              </div>
              <div class="col-md-6 col-12 mb-2 ui-branch-group">
                <label for="Lname2" class="control-label mb-1">Branch</label>
                <select class="form-control" id="Lname2" name="Location" data-clinic-locations="first">${locOpts}</select>
              </div>
            </div>
          </details>
          <div id="quickAddBookBox" class="ui-quickadd-book-box mb-3">
            <label class="ui-quickadd-book-toggle mb-0" for="quickAddBookNow">
              <input type="checkbox" id="quickAddBookNow" name="quickAddBookNow" value="1">
              <span>Also schedule an appointment now</span>
            </label>
            <div id="quickAddBookFields" class="ui-quickadd-book-fields ui-d-none mt-2 pt-2 border-top">
              <div class="row">
                <div class="col-md-4 col-12 mb-2">
                  <label for="quickAddApptDate" class="control-label mb-1">Appointment Date</label>
                  <input class="form-control form-control-sm tabular-nums" id="quickAddApptDate" type="text" placeholder="DD/MM/YYYY" autocomplete="off">
                </div>
                <div class="col-md-4 col-12 mb-2">
                  <label for="quickAddApptTime" class="control-label mb-1">Time Slot</label>
                  <select class="form-control form-control-sm tabular-nums" id="quickAddApptTime">
                    <option value="09:00 AM">09:00 AM</option>
                  </select>
                </div>
                <div class="col-md-4 col-12 mb-2">
                  <label for="quickAddApptVisit" class="control-label mb-1">Visit</label>
                  <select class="form-control form-control-sm" id="quickAddApptVisit">
                    <option value="Consultation|15" selected>Consultation (15m)</option>
                    <option value="Scaling &amp; Polishing|30">Scaling &amp; Polishing (30m)</option>
                    <option value="Follow-up|15">Follow-up (15m)</option>
                    <option value="RCT Sitting|45">RCT Sitting (45m)</option>
                    <option value="Extraction|30">Extraction (30m)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
          <div class="ui-modal-actions-split" id="btnSavediv">
            <div class="d-flex align-items-center flex-wrap">
              <button type="button" class="btn btn-link ui-modal-cancel-link" data-ui-modal-close="1">Cancel</button>
              <span class="ui-modal-secondary-actions d-inline-flex align-items-center flex-wrap ml-2" aria-label="Additional save options">
                <button type="button" class="btn btn-outline-secondary btn-sm" id="btnSaveAndClose" data-save-mode="close" data-ui-event="patient_save_close">Save &amp; Close</button>
                <button type="button" class="btn btn-outline-primary btn-sm" id="btnSaveAndBook" data-save-mode="book" data-ui-event="patient_save_book">Save &amp; Book</button>
              </span>
            </div>
            <div class="ui-modal-actions-right">
              <button type="button" class="btn btn-primary CustomButton ui-process-btn" id="btnSave" data-save-mode="chart" data-ui-process="1" data-ui-event="patient_save">Save &amp; Open Chart</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  </div>`;
}

function renderClinicChrome(activeKey = '', doctor = null) {
  const key = String(activeKey || '').toLowerCase();
  return `${buildTopbarHtml(doctor)}
  <div class="ui-sidebar-backdrop" aria-hidden="true"></div>
  ${renderSidebarHtml(key, doctor)}
  ${renderMobileBottomNavHtml(key)}
  ${renderUnifiedAddPatientModalHtml(doctor)}`;
}

function resolveUxV2Flag(opts = {}) {
  if (opts && opts.uxV2 !== undefined && opts.uxV2 !== null && opts.uxV2 !== '') {
    const raw = String(opts.uxV2).trim().toLowerCase();
    return !(raw === '0' || raw === 'false' || raw === 'off' || raw === 'no');
  }
  return true;
}

function normalizeHtml(html, activeKey = '', doctor = null, opts = {}) {
  let out = String(html || '');
  const doc = doctor ? normalizeDoctorContext(doctor) : null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const assetHash = String(o.uiAssetHash || UI_ASSET_VER || '46').trim();
  const uxV2Enabled = resolveUxV2Flag(o);
  const r2Enabled = Boolean(
    o.r2Enabled !== undefined
      ? o.r2Enabled
      : (o.hasFileStorage !== undefined ? o.hasFileStorage : (doctor && doctor.r2Enabled))
  );
  const dialCode = String(o.dialCode || (doctor && doctor.dialCode) || '91').replace(/\D/g, '') || '91';

  if (doc && /<html\b[^>]*>/i.test(out)) {
    out = out.replace(/<html\b([^>]*)>/i, (m, attrs) => {
      const cleaned = String(attrs || '').replace(/\s*data-currency(?:-[a-z]+)?=["'][^"']*["']/gi, '');
      return `<html${cleaned} data-currency="${esc(doc.currencyCode)}" data-currency-symbol="${esc(doc.currencySymbol)}">`;
    });
  }

  if (out.includes('dentagram-logo.png')) {
    out = out.replace(/\/ui\/dentagram-logo\.png(?:\?v=[^"'\s>]+)?/gi, `/ui/dentagram-logo.png?v=${assetHash}`);
  }
  if (out.includes('/ui/pages/')) {
    out = out.replace(/\/ui\/pages\/([a-z0-9_.-]+\.js)(?:\?v=[^"'\s>]+)?/gi, `/ui/pages/$1?v=${assetHash}`);
  }
  if (out.includes('html5shim.googlecode.com')) {
    out = out.replace(/<!--\[if\s+lt\s+IE\s+9\]>[\s\S]*?html5shim\.googlecode\.com[\s\S]*?<!\[endif\]-->/gi, '');
    out = out.replace(/<script[^>]+html5shim\.googlecode\.com[^>]*>\s*<\/script>/gi, '');
  }
  if (out.includes('/Content/ui/') || out.includes('/content/ui/')) {
    out = out.replace(/<link\b[^>]*href=["'][^"']*\/Content\/ui\/(shell|components|page-[^"']+)\.css(?:\?[^"']*)?["'][^>]*>\s*/gi, '');
  }
  if (out.includes('</head>') && !out.includes('/ui/ui.css')) {
    const headBlock = assetHash !== UI_ASSET_VER
      ? UI_HEAD.replace(new RegExp(`\\?v=${UI_ASSET_VER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'), `?v=${assetHash}`)
      : UI_HEAD;
    out = out.replace('</head>', `${headBlock}\n</head>`);
  }
  if (out.includes('</head>')) {
    const metas = [];
    if (!/<meta\b[^>]*\bname=["']ui-asset-hash["']/i.test(out)) {
      metas.push(`<meta name="ui-asset-hash" content="${esc(assetHash)}">`);
    }
    if (!/<meta\b[^>]*\bname=["']r2-enabled["']/i.test(out)) {
      metas.push(`<meta name="r2-enabled" content="${r2Enabled ? 'true' : 'false'}">`);
    }
    if (!/<meta\b[^>]*\bname=["']clinic-dial-code["']/i.test(out)) {
      metas.push(`<meta name="clinic-dial-code" content="${esc(dialCode)}">`);
    }
    if (!/<meta\b[^>]*\bname=["']htmx-config["']/i.test(out)) {
      metas.push('<meta name="htmx-config" content=\'{"includeIndicatorStyles":false,"attributesToSettle":["class","width","height"]}\'>');
    }
    if (metas.length) {
      out = out.replace('</head>', `${metas.join('\n')}\n</head>`);
    }
  }
  // Inject doctor runtime context for client scripts (dynamic clinic name, doctor name, branches, logo)
  if (doctor && out.includes('</head>') && !out.includes('id="dentagram-doctor-ctx"')) {
    const logoEtag = String(doctor.clinicLogoEtag || '').trim();
    const hasClinicLogo = Boolean(doctor.hasClinicLogo || logoEtag);
    const clinicLogoUrl = hasClinicLogo
      ? String(doctor.clinicLogoUrl || (logoEtag ? `/api/clinic-logo?v=${encodeURIComponent(logoEtag)}` : '/api/clinic-logo'))
      : '';
    const sigEtag = String(doctor.clinicSignatureEtag || '').trim();
    const hasClinicSignature = Boolean(doctor.hasClinicSignature || sigEtag);
    const clinicSignatureUrl = hasClinicSignature
      ? String(doctor.clinicSignatureUrl || (sigEtag ? `/api/clinic-signature?v=${encodeURIComponent(sigEtag)}` : '/api/clinic-signature'))
      : '';
    const safeCtx = JSON.stringify({
      userId: String(doctor.userId || doctor.id || ''),
      loginId: String(doctor.loginId || ''),
      name: doc.name,
      clinicName: doc.clinicName,
      qualification: doc.qualification,
      registrationNo: String(doctor.registrationNo || ''),
      email: String(doctor.email || ''),
      phone: String(doctor.phone || ''),
      address: String(doctor.address || ''),
      city: String(doctor.city || ''),
      currencyCode: doc.currencyCode,
      currencySymbol: doc.currencySymbol,
      currencyRates: (doctor.currencyRates && typeof doctor.currencyRates === 'object') ? doctor.currencyRates : {},
      locations: Array.isArray(doctor.locations) ? doctor.locations : [],
      hasClinicLogo,
      clinicLogoEtag: logoEtag,
      clinicLogoUrl,
      hasClinicSignature,
      clinicSignatureEtag: sigEtag,
      clinicSignatureUrl
    }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    out = out.replace('</head>', `<script id="dentagram-doctor-ctx" type="application/json">${safeCtx}</script><script src="/ui/doctor-init.js?v=${UI_ASSET_VER}"></script>\n</head>`);
  }
  // Replace title suffix dynamically when authenticated doctor is present (avoiding duplicates)
  if (doc && out.includes('<title>')) {
    const escClinic = esc(doc.clinicName);
    out = out.replace(/<title>([^<]*?)<\/title>/i, (_, rawTitle) => {
      const cleaned = String(rawTitle || '')
        .replace(/\s*\|\s*Dentagram\s*$/i, '')
        .trim();
      const base = cleaned.split(/\s+[—–]\s+/)[0].replace(/\s+-\s+Dentagram\s*$/i, '').trim() || 'Dentagram';
      return `<title>${base} — ${escClinic} | Dentagram</title>`;
    });
  }
  if (out.includes('UI_CLINIC_CHROME') || out.includes('UI_SHELL_HEADER')) {
    out = out.replace(/<!--\s*(?:UI_CLINIC_CHROME|UI_SHELL_HEADER)(?::active=([a-z0-9_-]+))?\s*-->/gi, (_, keyFromMarker) => renderClinicChrome(activeKey || keyFromMarker, doctor));
  }
  if (!out.includes('data-shell-chrome="v1"') && (out.includes('dekstopmenu') || out.includes('fixed-top') || out.includes('ipadSearch'))) {
    if (out.includes('ipadSearch')) {
      out = out.replace(/<div\b[^>]*id=["']ipadSearch["'][^>]*>(?:(?!(?:<aside\b|<main\b))[\s\S])*?<\/div>\s*/gi, '');
    }
    if (out.includes('dekstopmenu')) {
      const hasBackdrop = out.includes('ui-sidebar-backdrop');
      const sidebar = renderSidebarHtml(activeKey, doctor);
      out = out.replace(
        /<aside\b[^>]*\bid=["']dekstopmenu["'][^>]*>[\s\S]*?<\/aside>/i,
        `${hasBackdrop ? '' : '<div class="ui-sidebar-backdrop" aria-hidden="true"></div>\n'}${sidebar}`
      );
    }
    if (out.includes('fixed-top')) {
      out = out.replace(/<nav\b[^>]*class=["'][^"']*\bfixed-top\b[^"']*["'][^>]*>[\s\S]*?<\/nav>/i, buildTopbarHtml(doctor));
    }
  }
  if (out.includes('</head>') && !/<meta\b[^>]*\bname=["']robots["']/i.test(out)) {
    out = out.replace('</head>', '<meta name="robots" content="noindex, nofollow">\n</head>');
  }
  if (/<body\b[^>]*>/i.test(out)) {
    out = out.replace(/<body\b([^>]*)>/i, (full, attrs) => {
      let nextAttrs = String(attrs || '');
      if (!/\bdata-ux-v2\s*=/i.test(nextAttrs)) {
        nextAttrs += ` data-ux-v2="${uxV2Enabled ? '1' : '0'}"`;
      }
      if (uxV2Enabled) {
        if (/\bclass\s*=\s*"([^"]*)"/i.test(nextAttrs)) {
          nextAttrs = nextAttrs.replace(/\bclass\s*=\s*"([^"]*)"/i, (_, cls) => (
            /\bui-ux-v2\b/.test(cls) ? `class="${cls}"` : `class="${cls ? cls + ' ' : ''}ui-ux-v2"`
          ));
        } else if (/\bclass\s*=\s*'([^']*)'/i.test(nextAttrs)) {
          nextAttrs = nextAttrs.replace(/\bclass\s*=\s*'([^']*)'/i, (_, cls) => (
            /\bui-ux-v2\b/.test(cls) ? `class='${cls}'` : `class='${cls ? cls + ' ' : ''}ui-ux-v2'`
          ));
        } else {
          nextAttrs += ' class="ui-ux-v2"';
        }
      }
      return `<body${nextAttrs}>`;
    });
  }
  if (/<body\b[^>]*>/i.test(out) && !/class=["'][^"']*\b(?:ui-skip-link|skip-link)\b/i.test(out) && !/href=["']#main-content["']/i.test(out)) {
    out = out.replace(/<body\b[^>]*>/i, (m) => `${m}\n  <a class="sr-only sr-only-focusable ui-skip-link" href="#main-content">Skip to main content</a>`);
  }
  if (/<body\b/i.test(out)) {
    if (/<main\b/i.test(out)) {
      if (!/<main\b[^>]*\bid=["']main-content["']/i.test(out)) {
        out = out.replace(/<main\b([^>]*)>/i, (_, attrs) => {
          const hasRole = /\brole\s*=/i.test(attrs);
          return `<main id="main-content"${hasRole ? '' : ' role="main"'}${attrs}>`;
        });
      }
    } else if (!/\brole=["']main["']/i.test(out)) {
      out = out.replace(/(<body\b[^>]*>(?:\s*<a\b[^>]*ui-skip-link[^>]*>[\s\S]*?<\/a>)?)/i, '$1\n  <main id="main-content" role="main">');
      out = out.replace(/<\/body>/i, '</main>\n</body>');
    }
  }
  const crumbItems = resolveDeepBreadcrumbItems(out);
  if (crumbItems && /<main\b[^>]*>/i.test(out)) {
    const crumbHtml = renderBreadcrumbHtml(crumbItems);
    out = out.replace(/(<main\b[^>]*>)/i, `$1\n    ${crumbHtml}`);
  }
  return out;
}

function renderBreadcrumbHtml(items = []) {
  const list = Array.isArray(items) ? items.filter((it) => it && it.label) : [];
  if (!list.length) return '';
  const parts = list.map((it, idx) => {
    const isLast = idx === list.length - 1;
    const sep = idx > 0 ? '<span class="ui-breadcrumb-sep" aria-hidden="true">/</span>' : '';
    const node = (!isLast && it.href)
      ? `<a class="ui-breadcrumb-link" href="${esc(it.href)}">${esc(it.label)}</a>`
      : `<span class="ui-breadcrumb-current"${isLast ? ' aria-current="page"' : ''}>${esc(it.label)}</span>`;
    return `${sep}${node}`;
  });
  return `<nav class="ui-breadcrumb ui-print-hide" aria-label="Breadcrumb">${parts.join('')}</nav>`;
}

function resolveDeepBreadcrumbItems(html) {
  const src = String(html || '');
  if (!src.includes('</head>') || src.includes('class="ui-breadcrumb')) return null;
  if (src.includes('dental_consultation.js')) {
    return [{ label: 'Home', href: '/home/index' }, { label: 'Patients', href: '/home/search' }, { label: 'Consultation' }];
  }
  if (src.includes('id="pdWorkspaceWrap"')) {
    return [{ label: 'Home', href: '/home/index' }, { label: 'Patients', href: '/home/search' }, { label: 'Patient Chart' }];
  }
  if (src.includes('id="profileLogoHeading"')) {
    return [{ label: 'Home', href: '/home/index' }, { label: 'Settings', href: '/home/settings' }, { label: 'Backup & Data' }];
  }
  if (src.includes('id="settingsWorkspacePanel"')) {
    return [{ label: 'Home', href: '/home/index' }, { label: 'Settings' }];
  }
  if (src.includes('id="labSectionTabs"')) {
    return [{ label: 'Home', href: '/home/index' }, { label: 'Lab & Stock' }];
  }
  return null;
}

function renderNotFoundHtml(pathname, doctor = null) {
  const safePath = esc(pathname || '/');
  const clinicLabel = doctor ? normalizeDoctorContext(doctor).clinicName : 'Dentagram';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page Not Found — ${esc(clinicLabel)}</title>
  ${UI_HEAD}
</head>
<body class="ui-404-body">
  <main id="main-content" role="main" class="ui-404-card">
    <span class="ui-404-code">HTTP 404</span>
    <h1 class="ui-404-title">Page Not Found</h1>
    <p class="ui-404-desc">
      The requested route <code class="ui-404-path">${safePath}</code> does not exist in ${esc(clinicLabel)}.
    </p>
    <div class="ui-404-actions">
      <a href="/home/index" class="ui-404-btn-primary">Return to Dashboard</a>
      <a href="/home/search" class="ui-404-btn-secondary">Patient Search</a>
      <a href="/calendar/index" class="ui-404-btn-secondary">Calendar</a>
    </div>
  </main>
</body>
</html>`;
}

module.exports = {
  UI_HEAD,
  SIDEBAR_ITEMS,
  computeDoctorMonogram,
  normalizeDoctorContext,
  resolveActiveKeyFromPath,
  renderTopbarHtml,
  renderSidebarHtml,
  renderClinicChrome,
  renderCurrencyOptionsHtml,
  resolveUxV2Flag,
  renderBreadcrumbHtml,
  normalizeHtml,
  renderNotFoundHtml
};
