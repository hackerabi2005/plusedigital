const { escapeHtml: esc, SUPPORTED_CURRENCIES, getCurrencyMeta, normalizeCurrencyCode } = require('./store');

const UI_ASSET_VER = '30';
const UI_HEAD = [
  `<link rel="stylesheet" href="/ui/tokens.css?v=${UI_ASSET_VER}">`,
  `<link rel="stylesheet" href="/ui/ui.css?v=${UI_ASSET_VER}">`,
  `<script src="/ui/htmx.min.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/pulse-wasm.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/ui-a11y.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/ui-flows.js?v=${UI_ASSET_VER}" defer></script>`
].join('');

const SIDEBAR_ITEMS = [
  { key: 'dashboard', id: 'menuDashboard', href: '/home/index', icon: 'fas fa-tachometer-alt', label: 'Dashboard' },
  { key: 'calendar', id: 'menuCalendar', href: '/calendar/index', icon: 'fas fa-calendar-alt', label: 'Calendar' },
  { key: 'appointments', id: 'menuAppointmentList', href: '/home/appointmentlist', icon: 'fas fa-list-alt', label: 'Appointments' },
  { key: 'patients', id: 'menuSearch', href: '/home/search', icon: 'fas fa-search', label: 'Patients' },
  { key: 'lab', id: 'menuLab', href: '/lab/laboratory', icon: 'fas fa-flask', label: 'Laboratory' },
  { key: 'inventory', id: 'menuInventory', href: '/inventory/index', icon: 'fas fa-boxes', label: 'Inventory' },
  { key: 'expenses', id: 'menuExpenses', href: '/home/expenses', icon: 'fas fa-receipt', label: 'Expenses' },
  { key: 'patientconnect', id: 'menuPatientConnect', href: '/patientconnect/index', icon: 'fas fa-comments', label: 'Patient Connect' },
  { key: 'reports', id: 'menuReports', href: '/report/reports', icon: 'fas fa-chart-bar', label: 'Reports' },
  { key: 'videos', id: 'menuVideos', href: '/home/videos', icon: 'fas fa-video', label: 'Patient Guides' },
  { key: 'social', id: 'menuSocial', href: '/social/index', icon: 'fas fa-share-alt', label: 'Clinic Posters' },
  { key: 'settings', id: 'menuSettings', href: '/home/settings', icon: 'fas fa-cog', label: 'Settings' },
  { key: 'profile', id: 'menuProfile', href: '/home/profileview', icon: 'fas fa-user-circle', label: 'Account & Backup' },
  { key: 'signout', id: 'menuSignOut', href: '/account/logoff', icon: 'fas fa-power-off', label: 'Sign Out' }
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
  return { name, clinicName, loginId, qualification, monogram, currencyCode, currencySymbol };
}

function resolveActiveKeyFromPath(pathname) {
  const p = String(pathname || '').toLowerCase().replace(/\/+$/, '') || '/';
  if (p === '/' || p === '/home/index') return 'dashboard';
  if (p.startsWith('/calendar')) return 'calendar';
  if (p.startsWith('/home/appointmentlist')) return 'appointments';
  if (p.startsWith('/home/search') || p.startsWith('/patient/') || p.startsWith('/dental/')) return 'patients';
  if (p.startsWith('/lab')) return 'lab';
  if (p.startsWith('/patientconnect')) return 'patientconnect';
  if (p.startsWith('/report')) return 'reports';
  if (p.startsWith('/home/videos')) return 'videos';
  if (p.startsWith('/social')) return 'social';
  if (p.startsWith('/home/expenses') || p.startsWith('/expense')) return 'expenses';
  if (p.startsWith('/inventory/index') || p.startsWith('/inventory/inventory')) return 'inventory';
  if (p.startsWith('/home/profileview') || p.startsWith('/home/usage') || p.startsWith('/home/paymenthistory')) return 'profile';
  if (p.startsWith('/account/logoff')) return 'signout';
  if (
    p.startsWith('/home/settings') || p.startsWith('/home/users') || p.startsWith('/home/locations') ||
    p.startsWith('/home/consultation') || p.startsWith('/home/clinicalnotes') || p.startsWith('/home/drugs') ||
    p.startsWith('/home/procedures') || p.startsWith('/home/prescriptions') || p.startsWith('/home/lab') ||
    p.startsWith('/home/suppliers') || p.startsWith('/home/expense') || p.startsWith('/home/inventory') ||
    p.startsWith('/home/groups') || p.startsWith('/home/referrers') || p.startsWith('/home/dental') ||
    p.startsWith('/home/fees') || p.startsWith('/home/paymenttypes') || p.startsWith('/home/consents') ||
    p.startsWith('/home/medicalconditions') || p.startsWith('/home/deactivatedpatients')
  ) {
    return 'settings';
  }
  return '';
}

function renderAccountMenuItemsHtml(doc) {
  const sub = doc.loginId
    ? `Login ID: ${doc.loginId}${doc.qualification ? ` · ${doc.qualification}` : ''}`
    : 'Dentagram Clinical Workstation';
  return [
    '<div class="px-3 py-2 border-bottom">',
    `  <div style="font-weight:600;font-size:13px;color:var(--ui-ink);">${esc(doc.name)}</div>`,
    `  <div style="font-size:12px;color:var(--ui-muted);">${esc(sub)}</div>`,
    '</div>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/profile" role="menuitem"><i class="fas fa-user-md" aria-hidden="true"></i> Doctor &amp; Clinic Profile</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/profileview" role="menuitem"><i class="fas fa-database" aria-hidden="true"></i> Account &amp; Data Backup</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/settings" role="menuitem"><i class="fas fa-cog" aria-hidden="true"></i> Master Settings</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/support" role="menuitem"><i class="fas fa-clipboard-list" aria-hidden="true"></i> Clinic Notes &amp; Issue Log</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/faq" role="menuitem"><i class="fas fa-question-circle" aria-hidden="true"></i> Clinic FAQ</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/account/logoff" role="menuitem"><i class="fas fa-sign-out-alt" aria-hidden="true"></i> Sign Out</a>'
  ].join('');
}

function renderMonogramAvatarHtml(monogram) {
  return `<span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:999px;background:var(--ui-teal);color:var(--ui-on-accent);font-weight:700;font-size:12px;letter-spacing:0.03em;">${esc(monogram || 'DG')}</span>`;
}

function renderCurrencyOptionsHtml(selectedCode = 'INR') {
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
  return list.map((c) => `<option value="${esc(c.code)}"${c.code === sel ? ' selected' : ''}>${esc(c.code)} (${esc(c.symbol)}) — ${esc(c.name)}</option>`).join('');
}

function buildCurrencyPopoverHtml(doc) {
  const activeCode = doc.currencyCode || 'INR';
  const convFromDefault = activeCode === 'USD' ? 'USD' : activeCode;
  const convToDefault = activeCode === 'USD' ? 'EUR' : 'USD';
  return `<div id="uiCurrencyPopover" class="ui-currency-popover" role="dialog" aria-label="Clinic currency and money converter" style="display:none;">
    <div class="d-flex align-items-center justify-content-between pb-2 mb-2 border-bottom">
      <strong class="small" style="color:var(--ui-ink);">Clinic Currency &amp; Converter</strong>
      <button type="button" id="uiCurrencyPopoverClose" class="ui-modal-close" aria-label="Close currency menu">&times;</button>
    </div>
    <div class="mb-3 pb-3 border-bottom">
      <label for="uiClinicCurrencySelect" class="small font-weight-bold mb-1 d-block" style="color:var(--ui-ink);">Active Clinic Currency</label>
      <select id="uiClinicCurrencySelect" class="form-control form-control-sm mb-2">${renderCurrencyOptionsHtml(activeCode)}</select>
      <label class="d-flex align-items-center small mb-2" style="gap:6px;cursor:pointer;color:var(--ui-ink-secondary);">
        <input type="checkbox" id="uiConvertExistingChk">
        <span>Convert existing clinic amounts</span>
      </label>
      <button type="button" id="uiApplyCurrencyBtn" class="btn btn-sm btn-primary btn-block">Apply Currency</button>
      <div id="uiCurrencyStatus" class="small mt-1" role="status" aria-live="polite"></div>
    </div>
    <div>
      <div class="small font-weight-bold mb-1" style="color:var(--ui-ink);">Quick Money Converter</div>
      <div class="mb-2">
        <label for="uiConvAmount" class="sr-only">Amount to convert</label>
        <input id="uiConvAmount" type="number" min="0" step="any" value="100" class="form-control form-control-sm tabular-nums" placeholder="Enter amount">
      </div>
      <div class="d-flex align-items-center mb-2" style="gap:6px;">
        <select id="uiConvFrom" class="form-control form-control-sm" aria-label="From currency">${renderCurrencyOptionsHtml(convFromDefault)}</select>
        <button type="button" id="uiConvSwapBtn" class="btn btn-sm btn-outline-secondary px-2" aria-label="Swap currencies" title="Swap currencies">&#8644;</button>
        <select id="uiConvTo" class="form-control form-control-sm" aria-label="To currency">${renderCurrencyOptionsHtml(convToDefault)}</select>
      </div>
      <div id="uiConvResult" class="ui-conv-result tabular-nums" aria-live="polite">&mdash;</div>
      <div id="uiConvRateNote" class="small text-muted tabular-nums mt-1"></div>
    </div>
  </div>`;
}

function buildTopbarHtml(doctor = null) {
  const doc = normalizeDoctorContext(doctor);
  const menuItems = renderAccountMenuItemsHtml(doc);
  const avatar = renderMonogramAvatarHtml(doc.monogram);
  const currencyPopover = buildCurrencyPopoverHtml(doc);
  return `<nav class="navbar fixed-top" data-shell-chrome="v1" aria-label="Primary clinic toolbar">
    <div id="headerIcons" class="container-fluid">
      <header class="main-header">
        <div id="DesktopNavbarMenuSerachCol">
          <div class="pull-right">
            <a href="/home/index" class="ui-topbar-clinic ui-brand-lockup d-none d-xl-inline-flex" title="Dentagram — ${esc(doc.clinicName)}"><img src="/ui/dentagram-logo.png?v=${UI_ASSET_VER}" alt="Dentagram" class="ui-brand-wordmark" width="134" height="38"></a>
            <form id="desktopSearch" action="/home/search" method="get" role="search" aria-label="Global patient search">
              <i class="fas fa-search btnAdvace-searchIcon" aria-hidden="true"></i>
              <input id="dashboardGlobalSearch" name="q" type="search" class="search_form-control searchfield" placeholder="Search patients, mobile, file # (Ctrl+K)" aria-label="Search patients" autocomplete="off">
              <a href="/home/search" class="btnAdvace-search"><span class="btnAdvace-searchLinkText">Advanced Search</span></a>
            </form>
            <div id="desktopNavMenu">
              <ul>
                <li class="navbarMenuItem" style="position:relative;">
                  <button type="button" id="uiCurrencyMenuBtn" class="ui-currency-trigger" aria-haspopup="true" aria-expanded="false" aria-controls="uiCurrencyPopover" title="Clinic Currency &amp; Money Converter" aria-label="Clinic currency ${esc(doc.currencyCode)} (${esc(doc.currencySymbol)}) and money converter">
                    <span class="ui-currency-trigger-sym">${esc(doc.currencySymbol)}</span>
                    <span class="ui-currency-trigger-code">${esc(doc.currencyCode)}</span>
                  </button>
                </li>
                <li class="navbarMenuItem dropdown" style="position:relative;">
                  <a id="alertsDropdown" href="/home/appointmentlist" role="button" aria-haspopup="true" aria-expanded="false" aria-controls="desktopAlertsMenu" title="Appointments &amp; Alerts" aria-label="Appointments and alerts">
                    <i class="fas fa-bell navbarMenuItemIcon" aria-hidden="true"></i>
                  </a>
                  <div id="desktopAlertsMenu" class="dropdown-menu dropdown-menu-right ui-alerts-menu" aria-labelledby="alertsDropdown" style="display:none;border:1px solid var(--ui-line);">
                    <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom">
                      <span class="font-weight-bold small" style="color:var(--ui-ink);">Notifications</span>
                      <a href="/home/appointmentlist" class="small" style="color:var(--ui-teal);font-weight:600;">View All</a>
                    </div>
                    <div class="notificationContent" id="newnotificationdata"></div>
                  </div>
                </li>
                <li class="navbarMenuItem">
                  <a id="top-book-appointment" href="/calendar/index" title="Book Appointment" aria-label="Book appointment" onclick="if(window.uiOpenQuickBook){event.preventDefault();window.uiOpenQuickBook({});}">
                    <i id="dekstopappointmentimg" class="fas fa-calendar-plus navbarMenuItemIcon" aria-hidden="true"></i>
                  </a>
                </li>
                <li class="navbarMenuItemUser" style="position:relative;">
                  <button type="button" id="UserdropdownMenuButton" class="ui-avatar-btn" aria-label="${esc(doc.monogram)} — ${esc(doc.name)} — Account and clinic menu" aria-expanded="false" aria-controls="UserdropdownMenuCard">
                    ${avatar}
                  </button>
                  <div id="UserdropdownMenuCard" class="accountSettingMenuCard" style="display:none;" role="menu">
                    ${menuItems}
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div id="MobileNavbarMenuSearchCol">
          <div id="mobileNavMenu" style="display:flex;align-items:center;justify-content:space-between;gap:var(--ui-s2);width:100%;">
            <a href="/home/index" class="ui-mob-clinic-title ui-brand-lockup d-lg-none"><img src="/ui/dentagram-logo.png?v=${UI_ASSET_VER}" alt="Dentagram" class="ui-brand-wordmark-sm" width="106" height="30"></a>
            <ul class="d-flex flex-row align-items-center mb-0 flex-shrink-0" style="list-style:none;padding:0;margin:0;gap:var(--ui-s2);">
              <li class="navbarMenuItem" style="position:relative;">
                <button type="button" id="uiCurrencyMenuBtnMobile" class="ui-currency-trigger" aria-haspopup="true" aria-expanded="false" aria-controls="uiCurrencyPopover" title="Clinic Currency &amp; Money Converter" aria-label="Clinic currency ${esc(doc.currencyCode)} (${esc(doc.currencySymbol)}) and money converter">
                  <span class="ui-currency-trigger-sym">${esc(doc.currencySymbol)}</span>
                  <span class="ui-currency-trigger-code">${esc(doc.currencyCode)}</span>
                </button>
              </li>
              <li class="navbarMenuItem dropdown" style="position:relative;">
                <a id="mobilealertsDropdown" href="/home/appointmentlist" role="button" aria-haspopup="true" aria-expanded="false" aria-controls="mobileAlertsMenu" title="Appointments &amp; Alerts" aria-label="Appointments and alerts">
                  <i class="fas fa-bell navbarMenuItemIcon" aria-hidden="true"></i>
                </a>
                <div id="mobileAlertsMenu" class="dropdown-menu dropdown-menu-right ui-alerts-menu" aria-labelledby="mobilealertsDropdown" style="display:none;border:1px solid var(--ui-line);">
                  <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom">
                    <span class="font-weight-bold small" style="color:var(--ui-ink);">Notifications</span>
                    <a href="/home/appointmentlist" class="small" style="color:var(--ui-teal);font-weight:600;">View All</a>
                  </div>
                  <div class="notificationContent" id="newmobilenotificationdata"></div>
                </div>
              </li>
              <li class="navbarMenuItem">
                <a id="mobile-book-appointment" href="/calendar/index" title="Book Appointment" aria-label="Book appointment" onclick="if(window.uiOpenQuickBook){event.preventDefault();window.uiOpenQuickBook({});}">
                  <i id="mobileappointmentimg" class="fas fa-calendar-plus navbarMenuItemIcon" aria-hidden="true"></i>
                </a>
              </li>
              <li class="navbarMenuItemUser" style="position:relative;">
                <button type="button" id="UserdropdownMenuButtonMobile" class="ui-avatar-btn" aria-label="${esc(doc.monogram)} — ${esc(doc.name)} — Account and clinic menu" aria-expanded="false" aria-controls="UserdropdownMenuCardMobile" onclick="if(!window.jQuery){var c=document.getElementById('UserdropdownMenuCardMobile');if(c){var s=c.style.display!=='block';c.style.display=s?'block':'none';this.setAttribute('aria-expanded',s?'true':'false');}}">
                  ${avatar}
                </button>
                <div id="UserdropdownMenuCardMobile" class="accountSettingMenuCardMobile" style="display:none;" role="menu">
                  ${menuItems}
                </div>
              </li>
            </ul>
          </div>
        </div>
      </header>
    </div>
    ${currencyPopover}
    <div id="mobSearch">
      <div class="search_input-group-btn">
        <div class="input-group SerchPosMob">
          <div class="input-group-prepend">
            <button type="button" id="dekstopMenuIcon" class="ui-header-action-btn" aria-label="Open navigation menu" aria-expanded="false" aria-controls="dekstopmenu">
              <i class="fas fa-bars" aria-hidden="true"></i>
            </button>
          </div>
          <form action="/home/search" method="get" role="search" aria-label="Mobile patient search" class="d-flex m-0" style="flex:1 1 auto;min-width:0;position:relative;">
            <input id="srch-term-mobile" name="q" type="search" class="search_form-control searchfield1" placeholder="Search patients..." aria-label="Search patients" autocomplete="off">
          </form>
        </div>
      </div>
    </div>
  </nav>
  <div id="ipadSearch" aria-hidden="true" style="display:none;">
    <input type="text" class="searchfield2" id="srch-term-ipad" name="dental" aria-label="Search patients" tabindex="-1">
  </div>`;
}

function renderTopbarHtml(doctor = null) {
  return buildTopbarHtml(doctor);
}

function renderSidebarHtml(activeKey = '', doctor = null) {
  const key = String(activeKey || '').toLowerCase();
  const doc = normalizeDoctorContext(doctor);
  const lis = SIDEBAR_ITEMS.map((item) => {
    const isActive = key && item.key === key;
    return `<li id="${esc(item.id)}"${isActive ? ' class="active"' : ''}><a href="${esc(item.href)}" title="${esc(item.label)}"${isActive ? ' aria-current="page"' : ''}><i class="${esc(item.icon)}" aria-hidden="true"></i><span class="ui-sr-only">${esc(item.label)}</span></a></li>`;
  }).join('');
  return `<aside id="dekstopmenu" class="main-sidebar" data-shell-chrome="v1" aria-label="Clinic navigation">
    <section class="sidebar">
      <div class="ui-drawer-head d-lg-none">
        <span class="ui-drawer-brand ui-brand-lockup"><img src="/ui/dentagram-logo.png?v=${UI_ASSET_VER}" alt="Dentagram" class="ui-brand-wordmark-sm" width="106" height="30"></span>
        <button type="button" id="uiDrawerCloseBtn" class="ui-modal-close" aria-label="Close navigation menu">&times;</button>
      </div>
      <ul class="sidebar-menu">${lis}</ul>
      <div class="ui-sidebar-foot d-none d-lg-flex">
        <button type="button" id="uiSidebarToggleBtn" class="ui-sidebar-toggle" aria-label="Expand navigation labels" aria-expanded="false" title="Expand navigation labels">
          <i class="fas fa-angle-double-right" aria-hidden="true"></i>
          <span class="ui-sidebar-toggle-label">Collapse</span>
        </button>
      </div>
    </section>
  </aside>`;
}

function renderClinicChrome(activeKey = '', doctor = null) {
  const key = String(activeKey || '').toLowerCase();
  return `${buildTopbarHtml(doctor)}
  <div class="ui-sidebar-backdrop" aria-hidden="true"></div>
  ${renderSidebarHtml(key, doctor)}`;
}

function normalizeHtml(html, activeKey = '', doctor = null) {
  let out = String(html || '');
  const doc = doctor ? normalizeDoctorContext(doctor) : null;

  if (doc && /<html\b[^>]*>/i.test(out)) {
    out = out.replace(/<html\b([^>]*)>/i, (m, attrs) => {
      const cleaned = String(attrs || '').replace(/\s*data-currency(?:-[a-z]+)?=["'][^"']*["']/gi, '');
      return `<html${cleaned} data-currency="${esc(doc.currencyCode)}" data-currency-symbol="${esc(doc.currencySymbol)}">`;
    });
  }

  if (out.includes('dentagram-logo.png')) {
    out = out.replace(/\/ui\/dentagram-logo\.png(?:\?v=[^"'\s>]+)?/gi, `/ui/dentagram-logo.png?v=${UI_ASSET_VER}`);
  }
  if (out.includes('html5shim.googlecode.com')) {
    out = out.replace(/<!--\[if\s+lt\s+IE\s+9\]>[\s\S]*?html5shim\.googlecode\.com[\s\S]*?<!\[endif\]-->/gi, '');
    out = out.replace(/<script[^>]+html5shim\.googlecode\.com[^>]*>\s*<\/script>/gi, '');
  }
  if (out.includes('/Content/ui/') || out.includes('/content/ui/')) {
    out = out.replace(/<link\b[^>]*href=["'][^"']*\/Content\/ui\/(shell|components|page-[^"']+)\.css(?:\?[^"']*)?["'][^>]*>\s*/gi, '');
  }
  if (out.includes('</head>') && !out.includes('/ui/ui.css')) {
    out = out.replace('</head>', `${UI_HEAD}\n</head>`);
  }
  // Inject doctor runtime context for client scripts (dynamic clinic name, doctor name, branches)
  if (doctor && out.includes('</head>') && !out.includes('window.__DENTAGRAM_DOCTOR__=')) {
    const safeCtx = JSON.stringify({
      userId: String(doctor.userId || doctor.id || ''),
      loginId: String(doctor.loginId || ''),
      name: doc.name,
      clinicName: doc.clinicName,
      qualification: doc.qualification,
      registrationNo: String(doctor.registrationNo || ''),
      email: String(doctor.email || ''),
      phone: String(doctor.phone || ''),
      city: String(doctor.city || ''),
      currencyCode: doc.currencyCode,
      currencySymbol: doc.currencySymbol,
      currencyRates: (doctor.currencyRates && typeof doctor.currencyRates === 'object') ? doctor.currencyRates : {},
      locations: Array.isArray(doctor.locations) ? doctor.locations : []
    }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
    out = out.replace('</head>', `<script>window.__DENTAGRAM_DOCTOR__=${safeCtx};</script>\n</head>`);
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
    out = out.replace(/<!--\s*(?:UI_CLINIC_CHROME|UI_SHELL_HEADER)(?::active=([a-z0-9_-]+))?\s*-->/gi, (_, keyFromMarker) => renderClinicChrome(keyFromMarker || activeKey, doctor));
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
  return out;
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
  <style>
    body.ui-404-body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      background: var(--ui-bg); color: var(--ui-ink); font-family: var(--ui-font); padding: 24px;
    }
    .ui-404-card {
      width: 100%; max-width: 520px; background: var(--ui-surface);
      border: 1px solid var(--ui-line); border-radius: 12px; padding: 32px;
    }
    .ui-404-code {
      display: inline-block; font-size: 13px; font-weight: 600; color: var(--ui-teal);
      background: var(--ui-mint); border-radius: 999px; padding: 4px 12px; margin-bottom: 12px;
    }
    .ui-404-title { margin: 0 0 10px 0; font-size: 24px; font-weight: 600; line-height: 1.25; color: var(--ui-ink); }
    .ui-404-desc { margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: var(--ui-ink-secondary); }
    .ui-404-path {
      display: inline-block; padding: 2px 6px; border-radius: 6px;
      background: var(--ui-surface-subtle); color: var(--ui-ink); font-size: 13px; word-break: break-all;
    }
    .ui-404-actions { display: flex; flex-wrap: wrap; gap: 10px; }
    .ui-404-btn-primary {
      display: inline-flex; align-items: center; justify-content: center; min-height: 44px;
      padding: 10px 18px; border-radius: 8px; background: var(--ui-teal); color: var(--ui-on-accent);
      text-decoration: none; font-size: 14px; font-weight: 600;
    }
    .ui-404-btn-secondary {
      display: inline-flex; align-items: center; justify-content: center; min-height: 44px;
      padding: 10px 18px; border-radius: 8px; background: var(--ui-surface); color: var(--ui-ink);
      border: 1px solid var(--ui-line-strong); text-decoration: none; font-size: 14px; font-weight: 500;
    }
  </style>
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
  normalizeHtml,
  renderNotFoundHtml
};
