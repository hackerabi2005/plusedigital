const { escapeHtml: esc } = require('./store');

const UI_ASSET_VER = '6';
const UI_HEAD = [
  `<link rel="stylesheet" href="/ui/tokens.css?v=${UI_ASSET_VER}">`,
  `<link rel="stylesheet" href="/ui/ui.css?v=${UI_ASSET_VER}">`,
  '<script src="/ui/htmx.min.js" defer></script>',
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
  { key: 'patientconnect', id: 'menuPatientConnect', href: '/patientconnect/index', icon: 'fas fa-comments', label: 'Patient Connect' },
  { key: 'reports', id: 'menuReports', href: '/report/reports', icon: 'fas fa-chart-bar', label: 'Reports' },
  { key: 'videos', id: 'menuVideos', href: '/home/videos', icon: 'fas fa-video', label: 'Patient Guides' },
  { key: 'social', id: 'menuSocial', href: '/social/index', icon: 'fas fa-share-alt', label: 'Clinic Posters' },
  { key: 'settings', id: 'menuSettings', href: '/home/settings', icon: 'fas fa-cog', label: 'Settings' },
  { key: 'profile', id: 'menuProfile', href: '/home/profileview', icon: 'fas fa-user-circle', label: 'Account & Backup' },
  { key: 'signout', id: 'menuSignOut', href: '/account/logoff', icon: 'fas fa-power-off', label: 'Sign Out' }
];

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
  if (p.startsWith('/home/profileview') || p.startsWith('/home/support') || p.startsWith('/home/faq')) return 'profile';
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

function renderAccountMenuItemsHtml() {
  return [
    '<div class="px-3 py-2 border-bottom">',
    '  <div style="font-weight:600;font-size:13px;color:var(--ui-ink);">Dr. Naveena Ramnath</div>',
    '  <div style="font-size:12px;color:var(--ui-muted);">Local Clinical Workstation</div>',
    '</div>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/profileview" role="menuitem"><i class="fas fa-user-md" aria-hidden="true"></i> Account &amp; Local Backup</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/settings" role="menuitem"><i class="fas fa-cog" aria-hidden="true"></i> Master Settings</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/support" role="menuitem"><i class="fas fa-clipboard-list" aria-hidden="true"></i> Clinic Notes &amp; Issue Log</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/home/faq" role="menuitem"><i class="fas fa-question-circle" aria-hidden="true"></i> Clinic FAQ</a>',
    '<a class="TabStyleButtonSplitDropdownListItem" href="/account/logoff" role="menuitem"><i class="fas fa-sign-out-alt" aria-hidden="true"></i> Sign Out</a>'
  ].join('');
}

function renderMonogramAvatarHtml() {
  return '<span aria-hidden="true" style="display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:999px;background:var(--ui-teal);color:var(--ui-on-accent);font-weight:700;font-size:12px;letter-spacing:0.03em;">NR</span>';
}

function renderTopbarHtml() {
  const menuItems = renderAccountMenuItemsHtml();
  const avatar = renderMonogramAvatarHtml();
  return `<nav class="navbar fixed-top" data-shell-chrome="v1" aria-label="Primary clinic toolbar">
    <div id="headerIcons" class="container-fluid">
      <header class="main-header">
        <div id="DesktopNavbarMenuSerachCol">
          <div class="pull-right">
            <form id="desktopSearch" action="/home/search" method="get" role="search" aria-label="Global patient search">
              <i class="fas fa-search btnAdvace-searchIcon" aria-hidden="true"></i>
              <input id="dashboardGlobalSearch" name="q" type="search" class="search_form-control searchfield" placeholder="Search patients, mobile, file # (Ctrl+K)" aria-label="Search patients" autocomplete="off">
              <a href="/home/search" class="btnAdvace-search"><span class="btnAdvace-searchLinkText">Advanced Search</span></a>
            </form>
            <div id="desktopNavMenu">
              <ul>
                <li class="navbarMenuItem dropdown">
                  <a id="alertsDropdown" href="/home/appointmentlist" role="button" data-toggle="dropdown" aria-haspopup="true" aria-expanded="false" title="Appointments &amp; Alerts" aria-label="Appointments and alerts">
                    <i class="fas fa-bell navbarMenuItemIcon" aria-hidden="true"></i>
                  </a>
                  <div class="dropdown-menu dropdown-menu-right" aria-labelledby="alertsDropdown" style="border:1px solid var(--ui-line);">
                    <h6 class="dropdown-header">Notifications</h6>
                    <div class="dropdown-divider"></div>
                    <div class="notificationContent" id="newnotificationdata"></div>
                  </div>
                </li>
                <li class="navbarMenuItem">
                  <a id="top-book-appointment" href="/calendar/index" title="Book Appointment" aria-label="Book appointment" onclick="if(window.uiOpenQuickBook){event.preventDefault();window.uiOpenQuickBook({});}">
                    <i id="dekstopappointmentimg" class="fas fa-calendar-plus navbarMenuItemIcon" aria-hidden="true"></i>
                  </a>
                </li>
                <li class="navbarMenuItemUser" style="position:relative;">
                  <button type="button" id="UserdropdownMenuButton" aria-label="NR — Account and clinic menu" aria-expanded="false" aria-controls="UserdropdownMenuCard" style="background:transparent;border:none;padding:0;display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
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
          <div id="mobileNavMenu" style="display:flex;align-items:center;justify-content:flex-end;width:100%;">
            <ul class="d-flex flex-row align-items-center mb-0" style="list-style:none;padding:0;margin:0;gap:var(--ui-s2);">
              <li class="navbarMenuItem dropdown">
                <a id="mobilealertsDropdown" href="/home/appointmentlist" role="button" data-toggle="dropdown" aria-haspopup="true" aria-expanded="false" title="Appointments &amp; Alerts" aria-label="Appointments and alerts">
                  <i class="fas fa-bell navbarMenuItemIcon" aria-hidden="true"></i>
                </a>
                <div class="dropdown-menu dropdown-menu-right" aria-labelledby="mobilealertsDropdown" style="border:1px solid var(--ui-line);">
                  <h6 class="dropdown-header">Notifications</h6>
                  <div class="dropdown-divider"></div>
                  <div class="notificationContent" id="newmobilenotificationdata"></div>
                </div>
              </li>
              <li class="navbarMenuItem">
                <a id="mobile-book-appointment" href="/calendar/index" title="Book Appointment" aria-label="Book appointment" onclick="if(window.uiOpenQuickBook){event.preventDefault();window.uiOpenQuickBook({});}">
                  <i id="mobileappointmentimg" class="fas fa-calendar-plus navbarMenuItemIcon" aria-hidden="true"></i>
                </a>
              </li>
              <li class="navbarMenuItemUser" style="position:relative;">
                <button type="button" id="UserdropdownMenuButtonMobile" aria-label="NR — Account and clinic menu" aria-expanded="false" aria-controls="UserdropdownMenuCardMobile" style="background:transparent;border:none;padding:0;display:inline-flex;align-items:center;gap:6px;cursor:pointer;" onclick="if(!window.jQuery){var c=document.getElementById('UserdropdownMenuCardMobile');if(c){var s=c.style.display!=='block';c.style.display=s?'block':'none';this.setAttribute('aria-expanded',s?'true':'false');}}">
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
    <div id="mobSearch">
      <div class="search_input-group-btn">
        <div class="input-group SerchPosMob">
          <div class="input-group-prepend">
            <button type="button" id="dekstopMenuIcon" class="ui-header-action-btn" aria-label="Open navigation menu" aria-expanded="false" aria-controls="dekstopmenu">
              <i class="fas fa-bars" aria-hidden="true"></i>
            </button>
          </div>
          <form action="/home/search" method="get" role="search" aria-label="Mobile patient search" class="d-flex flex-fill m-0" style="min-width:0;position:relative;">
            <input id="srch-term-mobile" name="q" type="search" class="search_form-control searchfield1" placeholder="Search patients, mobile, file #" aria-label="Search patients" autocomplete="off">
          </form>
        </div>
      </div>
    </div>
  </nav>
  <div id="ipadSearch" aria-hidden="true" style="display:none;">
    <input type="text" class="searchfield2" id="srch-term-ipad" name="dental" aria-label="Search patients" tabindex="-1">
  </div>`;
}

function renderSidebarHtml(activeKey = '') {
  const key = String(activeKey || '').toLowerCase();
  const lis = SIDEBAR_ITEMS.map((item) => {
    const isActive = key && item.key === key;
    return `<li id="${esc(item.id)}"${isActive ? ' class="active"' : ''}><a href="${esc(item.href)}" title="${esc(item.label)}"${isActive ? ' aria-current="page"' : ''}><i class="${esc(item.icon)}" aria-hidden="true"></i><span class="ui-sr-only">${esc(item.label)}</span></a></li>`;
  }).join('');
  return `<aside id="dekstopmenu" class="main-sidebar" data-shell-chrome="v1" aria-label="Clinic navigation">
    <section class="sidebar">
      <ul class="sidebar-menu">${lis}</ul>
    </section>
  </aside>`;
}

function renderClinicChrome(activeKey = '') {
  return `${renderTopbarHtml()}
  <div class="ui-sidebar-backdrop" aria-hidden="true"></div>
  ${renderSidebarHtml(activeKey)}`;
}

function normalizeHtml(html, activeKey = '') {
  let out = String(html || '');
  // Strip dead IE9 html5shim conditional comments and direct script tags
  out = out.replace(/<!--\[if\s+lt\s+IE\s+9\]>[\s\S]*?html5shim\.googlecode\.com[\s\S]*?<!\[endif\]-->/gi, '');
  out = out.replace(/<script[^>]+html5shim\.googlecode\.com[^>]*>\s*<\/script>/gi, '');
  // Strip legacy duplicate /Content/ui/(shell|components|page-*).css links at serve time
  out = out.replace(/<link\b[^>]*href=["'][^"']*\/Content\/ui\/(shell|components|page-[^"']+)\.css(?:\?[^"']*)?["'][^>]*>\s*/gi, '');
  // Inject canonical UI_HEAD if this is a full HTML document
  if (out.includes('</head>') && !out.includes('/ui/ui.css')) {
    out = out.replace('</head>', `${UI_HEAD}\n</head>`);
  }
  // Mode A: Replace explicit shell placeholder comment
  out = out.replace(/<!--\s*(?:UI_CLINIC_CHROME|UI_SHELL_HEADER)(?::active=([a-z0-9_-]+))?\s*-->/gi, (_, keyFromMarker) => renderClinicChrome(keyFromMarker || activeKey));
  // Mode B: Upgrade existing authenticated navbar + sidebar markup uniformly (skip if already stamped v1)
  if (!out.includes('data-shell-chrome="v1"')) {
    const topbar = renderTopbarHtml();
    const sidebar = renderSidebarHtml(activeKey);
    out = out.replace(/<div\b[^>]*id=["']ipadSearch["'][^>]*>(?:(?!(?:<aside\b|<main\b))[\s\S])*?<\/div>\s*/gi, '');
    if (/id=["']dekstopmenu["']/i.test(out)) {
      const hasBackdrop = /class=["'][^"']*ui-sidebar-backdrop/i.test(out);
      out = out.replace(
        /<aside\b[^>]*\bid=["']dekstopmenu["'][^>]*>[\s\S]*?<\/aside>/i,
        `${hasBackdrop ? '' : '<div class="ui-sidebar-backdrop" aria-hidden="true"></div>\n'}${sidebar}`
      );
    }
    out = out.replace(/<nav\b[^>]*class=["'][^"']*\bfixed-top\b[^"']*["'][^>]*>[\s\S]*?<\/nav>/i, topbar);
  }
  return out;
}

function renderNotFoundHtml(pathname) {
  const safePath = esc(pathname || '/');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page Not Found — Dr. Naveena Ramnath Dental Clinic</title>
  ${UI_HEAD}
  <style>
    body.ui-404-body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--ui-bg);
      color: var(--ui-ink);
      font-family: var(--ui-font);
      padding: 24px;
    }
    .ui-404-card {
      width: 100%;
      max-width: 520px;
      background: var(--ui-surface);
      border: 1px solid var(--ui-line);
      border-radius: 12px;
      padding: 32px;
    }
    .ui-404-code {
      display: inline-block;
      font-size: 13px;
      font-weight: 600;
      color: var(--ui-teal);
      background: var(--ui-mint);
      border-radius: 999px;
      padding: 4px 12px;
      margin-bottom: 12px;
      font-variant-numeric: tabular-nums;
    }
    .ui-404-title {
      margin: 0 0 10px 0;
      font-size: 24px;
      font-weight: 600;
      line-height: 1.25;
      color: var(--ui-ink);
    }
    .ui-404-desc {
      margin: 0 0 20px 0;
      font-size: 14px;
      line-height: 1.6;
      color: var(--ui-ink-secondary);
    }
    .ui-404-path {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 6px;
      background: var(--ui-surface-subtle);
      color: var(--ui-ink);
      font-size: 13px;
      word-break: break-all;
    }
    .ui-404-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .ui-404-btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 10px 18px;
      border-radius: 8px;
      background: var(--ui-teal);
      color: var(--ui-on-accent);
      text-decoration: none;
      font-size: 14px;
      font-weight: 600;
    }
    .ui-404-btn-primary:hover, .ui-404-btn-primary:focus-visible {
      background: var(--ui-teal-dark);
      color: var(--ui-on-accent);
    }
    .ui-404-btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 10px 18px;
      border-radius: 8px;
      background: var(--ui-surface);
      color: var(--ui-ink);
      border: 1px solid var(--ui-line-strong);
      text-decoration: none;
      font-size: 14px;
      font-weight: 500;
    }
    .ui-404-btn-secondary:hover, .ui-404-btn-secondary:focus-visible {
      background: var(--ui-mint-soft);
      color: var(--ui-ink);
    }
  </style>
</head>
<body class="ui-404-body">
  <main id="main-content" role="main" class="ui-404-card">
    <span class="ui-404-code">HTTP 404</span>
    <h1 class="ui-404-title">Page Not Found</h1>
    <p class="ui-404-desc">
      The requested route <code class="ui-404-path">${safePath}</code> does not exist in Dr. Naveena Ramnath Dental Clinic.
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
  resolveActiveKeyFromPath,
  renderTopbarHtml,
  renderSidebarHtml,
  renderClinicChrome,
  normalizeHtml,
  renderNotFoundHtml
};
