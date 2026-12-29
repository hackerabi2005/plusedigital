/* ui/flows/20-cmd-palette.js — WASM-ranked Ctrl+K command palette, search table filter, scroll motion & keyboard shortcuts/sync */

import { SYNC_PULSE_KEY, clearAllTenantStorageOnSignOut, clearErrorBanner, clearStaleTenantSnapshots, coreState, escHtml, fetchPatientsList, getCurrentTenantId, isElementVisible, isPublicAuthPage, isSingleKeyShortcutsEnabled, recordUiWarning, scorePatientWasm, showErrorBanner, showToast, triggerActiveUndo, uiBuildWaUrl, uiFetch, uiSwapHtml, uiTrack } from './00-core.js';
import { applyDashboardKpisToDom, emitRefreshEvent, formatMoney, getCurrencyMeta, notifyDataChanged, setActiveCurrencyCode, syncDashboardScheduleBadges } from './10-sync.js';
import { openQuickBookModal, openQuickBookPopover } from './40-quick-book.js';
import { openQuickCollectModal } from './50-billing.js';

/* 4. Live WASM-Ranked Global Command + Multi-Entity Finder Dropdown (Ctrl+K / /) */
var PALETTE_CACHE_TTL_MS = 60000;
var paletteEntityCache = {
  at: 0,
  inFlight: null,
  appointments: [],
  invoices: [],
  labOrders: []
};

function clearPaletteEntityCache() {
  paletteEntityCache.at = 0;
  paletteEntityCache.inFlight = null;
  paletteEntityCache.appointments = [];
  paletteEntityCache.invoices = [];
  paletteEntityCache.labOrders = [];
}

function parsePaletteCsv(rawText) {
  var text = String(rawText || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  var rows = [];
  var row = [];
  var cell = '';
  var inQuotes = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (text.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  if (rows.length < 2) return [];
  var headers = rows[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
  var out = [];
  for (var r = 1; r < rows.length; r++) {
    var cols = rows[r];
    if (!cols || !cols.some(function (v) { return String(v || '').trim() !== ''; })) continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = String(cols[c] || '').trim();
    }
    out.push(obj);
  }
  return out;
}

function fetchPaletteEntities() {
  if (isPublicAuthPage() || !window.fetch) {
    return Promise.resolve(paletteEntityCache);
  }
  var now = Date.now();
  if (paletteEntityCache.at && (now - paletteEntityCache.at) < PALETTE_CACHE_TTL_MS) {
    return Promise.resolve(paletteEntityCache);
  }
  if (paletteEntityCache.inFlight) return paletteEntityCache.inFlight;
  var opts = { credentials: 'same-origin', cache: 'no-store' };
  var apptReq = window.fetch('/api/appointments', opts)
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { return (d && Array.isArray(d.appointments)) ? d.appointments : []; })
    .catch(function (err) { recordUiWarning('palette.appts', err); return []; });
  var labReq = window.fetch('/api/lab/orders', opts)
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { return (d && Array.isArray(d.orders)) ? d.orders : []; })
    .catch(function (err) { recordUiWarning('palette.lab', err); return []; });
  var invReq = window.fetch('/report/export.csv?module=billing', opts)
    .then(function (r) { return r.ok ? r.text() : ''; })
    .then(function (txt) { return parsePaletteCsv(txt); })
    .catch(function (err) { recordUiWarning('palette.invoices', err); return []; });
  paletteEntityCache.inFlight = Promise.all([apptReq, labReq, invReq]).then(function (res) {
    paletteEntityCache.appointments = res[0] || [];
    paletteEntityCache.labOrders = res[1] || [];
    paletteEntityCache.invoices = res[2] || [];
    paletteEntityCache.at = Date.now();
    paletteEntityCache.inFlight = null;
    return paletteEntityCache;
  }).catch(function () {
    paletteEntityCache.inFlight = null;
    return paletteEntityCache;
  });
  return paletteEntityCache.inFlight;
}

function matchPaletteList(query, list, textFn, limit) {
  var q = String(query || '').trim().toLowerCase();
  if (q.length < 2 || !Array.isArray(list) || !list.length) return [];
  var tokens = q.split(/\s+/).filter(Boolean);
  var out = [];
  for (var i = 0; i < list.length && out.length < limit; i++) {
    var item = list[i];
    if (!item) continue;
    var hay = String(textFn(item) || '').toLowerCase();
    var hit = tokens.every(function (t) { return hay.indexOf(t) !== -1; });
    if (hit) out.push(item);
  }
  return out;
}

var QUICK_COMMANDS = [
  { id: 'cmd-new-patient', label: '+ New Patient', subtitle: 'Register a new patient record (Alt+N)', icon: 'fas fa-user-plus', action: 'new-patient', keywords: 'add patient new patient register create patient', defaultShow: true },
  { id: 'cmd-book-appt', label: '+ Book Appointment', subtitle: 'Schedule an appointment slot (Alt+B)', icon: 'far fa-calendar-plus', action: 'book-appointment', keywords: 'book appointment schedule slot visit', defaultShow: true },
  { id: 'cmd-new-lab', label: '+ New Lab Order', subtitle: 'Create a dental lab order', icon: 'fas fa-flask', url: '/lab/laboratory?action=new', keywords: 'new lab order crown denture lab', defaultShow: true },
  { id: 'cmd-record-payment', label: '+ Record Payment', subtitle: 'Collect patient balance inline', icon: 'currency', action: 'record-payment', keywords: 'record payment collect balance invoice cashbook pay', defaultShow: true },
  { id: 'cmd-log-expense', label: '+ Log Expense', subtitle: 'Record a clinic operating expense', icon: 'fas fa-money-bill-alt', url: '/home/expenses?action=new', keywords: 'log expense add expense spend cost', defaultShow: false },
  { id: 'cmd-recall', label: 'Patient Connect & Recalls', subtitle: 'WhatsApp recalls & follow-up outreach', icon: 'fab fa-whatsapp', url: '/patientconnect/index', keywords: 'whatsapp recall patient connect follow up message outreach', defaultShow: false },
  { id: 'cmd-guides', label: 'Patient Guides', subtitle: 'Chairside patient education videos & guides', icon: 'fas fa-play-circle', url: '/home/videos', keywords: 'patient guides videos education chairside explain', defaultShow: false },
  { id: 'cmd-posters', label: 'Clinic Posters', subtitle: 'Branded clinic posters & awareness cards', icon: 'fas fa-image', url: '/social/index', keywords: 'clinic posters social media awareness templates share', defaultShow: false },
  { id: 'cmd-last-patient', label: 'Last Opened Patient', subtitle: 'Jump back to recent chart', icon: 'fas fa-history', action: 'last-patient', keywords: 'last opened recent patient chart back', defaultShow: false },
  { id: 'cmd-toggle-sidebar', label: 'Toggle Sidebar', subtitle: 'Switch expanded / rail sidebar', icon: 'fas fa-columns', action: 'toggle-sidebar', keywords: 'toggle sidebar collapse expand density nav', defaultShow: false },
  { id: 'cmd-billing', label: 'Billing & Financial Reports', subtitle: 'Invoices, collections & balances', icon: 'currency', url: '/report/reports?module=billing', keywords: 'bill billing invoice payment receipt revenue finance', defaultShow: true },
  { id: 'cmd-rx', label: 'Prescriptions & Drug Catalog', subtitle: 'Manage medicines & remedy packages', icon: 'fas fa-prescription-bottle-alt', url: '/home/settings?tab=remedies', keywords: 'rx prescription medicine drug remedy package', defaultShow: false },
  { id: 'cmd-lab', label: 'Lab Orders & Partners', subtitle: 'Track dental lab cases & partners', icon: 'fas fa-flask', url: '/lab/laboratory', keywords: 'lab lab order crown denture partner', defaultShow: false },
  { id: 'cmd-appts', label: 'Appointments Queue', subtitle: 'Today\'s appointments & check-ins', icon: 'fas fa-calendar-check', url: '/home/appointmentlist', keywords: 'appointments queue check in schedule list', defaultShow: false },
  { id: 'cmd-calendar', label: 'Appointment Calendar', subtitle: 'Week & day scheduling diary', icon: 'far fa-calendar-alt', url: '/calendar/index', keywords: 'calendar diary week block slot', defaultShow: false },
  { id: 'cmd-fees', label: 'Procedures & Fee Schedule', subtitle: 'Master dental procedures & pricing', icon: 'fas fa-notes-medical', url: '/home/settings?tab=procedures', keywords: 'fees fee procedure price tariff master', defaultShow: false },
  { id: 'cmd-expenses', label: 'Clinic Expenses', subtitle: 'Track clinic operating expenses', icon: 'fas fa-money-bill-alt', url: '/home/expenses', keywords: 'expense expenses ledger spend cost', defaultShow: false },
  { id: 'cmd-inventory', label: 'Inventory & Stock', subtitle: 'Dental materials & stock alerts', icon: 'fas fa-boxes', url: '/inventory/index', keywords: 'inventory stock supplies material', defaultShow: false },
  { id: 'cmd-reports', label: 'Reports & Analytics', subtitle: '8 clinic reports & CSV exports', icon: 'fas fa-chart-bar', url: '/report/reports', keywords: 'report reports analytics csv export', defaultShow: true },
  { id: 'cmd-settings', label: 'Clinic Settings', subtitle: 'Branches, currency & preferences', icon: 'fas fa-cog', url: '/home/settings', keywords: 'settings clinic branch currency profile preferences', defaultShow: false }
];

export function openNewPatientFallback(opener) {
  if (typeof window.uiOpenQuickAddPatient === 'function' && window.uiOpenQuickAddPatient !== openNewPatientFallback) {
    window.uiOpenQuickAddPatient(opener);
    return;
  }
  var qaModal = document.getElementById('quickAddPatientModal');
  if (qaModal) {
    if (window.uiOpenModal) window.uiOpenModal('#quickAddPatientModal', opener);
    else { qaModal.classList.add('is-open'); qaModal.style.display = 'flex'; }
    var fn = document.getElementById('firstName2');
    if (fn) setTimeout(function () { try { fn.focus(); } catch (e) { recordUiWarning('qa.focus', e); } }, 40);
    return;
  }
  window.location.href = '/home/index#quickAdd';
}

export function wireGlobalSearchDropdown() {
  var inputs = document.querySelectorAll('#dashboardGlobalSearch, .searchfield, .searchfield1');
  inputs.forEach(function (input, idx) {
    if (input.dataset.uiSearchBound) return;
    input.dataset.uiSearchBound = '1';
    if (!input.getAttribute('placeholder') || /Search Name, Mobile Number, File Number|Search patients, mobile/i.test(input.getAttribute('placeholder'))) {
      input.setAttribute('placeholder', 'Search patients or commands (Ctrl+K)');
    }

    var listboxId = 'uiGlobalSearchListbox' + (idx ? '-' + idx : '');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', listboxId);

    var parent = input.parentElement;
    if (parent && window.getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }

    var dropdown = document.createElement('div');
    dropdown.id = listboxId;
    dropdown.className = 'ui-search-dropdown';
    dropdown.setAttribute('role', 'listbox');
    dropdown.setAttribute('aria-label', 'Command and patient search results');
    dropdown.style.display = 'none';
    if (parent) parent.appendChild(dropdown);

    var activeIndex = -1;
    var activePillIndex = -1;
    var currentMatches = [];
    var debounceTimer = null;

    function getRowPills(row) {
      if (!row) return [];
      return Array.prototype.slice.call(row.querySelectorAll('.ui-cmd-actions a, .ui-cmd-actions button'));
    }

    function clearPillFocus() {
      activePillIndex = -1;
      dropdown.querySelectorAll('.ui-cmd-actions .is-pill-focused').forEach(function (p) {
        p.classList.remove('is-pill-focused');
      });
    }

    function focusPillAt(row, idxNext) {
      var pills = getRowPills(row);
      if (!pills.length) return false;
      activePillIndex = ((idxNext % pills.length) + pills.length) % pills.length;
      dropdown.querySelectorAll('.ui-cmd-actions .is-pill-focused').forEach(function (p) {
        p.classList.remove('is-pill-focused');
      });
      var target = pills[activePillIndex];
      target.classList.add('is-pill-focused');
      try { target.focus(); } catch (err) { recordUiWarning('cmd.pillFocus', err); }
      return true;
    }

    function closeDropdown() {
      clearTimeout(debounceTimer);
      clearPillFocus();
      dropdown.style.display = 'none';
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      activeIndex = -1;
    }

    function setActiveIndex(nextIdx) {
      var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
      if (!items.length) { activeIndex = -1; clearPillFocus(); return; }
      activeIndex = ((nextIdx % items.length) + items.length) % items.length;
      clearPillFocus();
      items.forEach(function (el, i) {
        var isAct = i === activeIndex;
        el.classList.toggle('is-active', isAct);
        el.setAttribute('aria-selected', isAct ? 'true' : 'false');
        getRowPills(el).forEach(function (pill) { pill.setAttribute('tabindex', isAct ? '0' : '-1'); });
        if (isAct) {
          input.setAttribute('aria-activedescendant', el.id);
          el.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    function navigateToRegisterPatient() {
      closeDropdown();
      openNewPatientFallback(input);
    }

    function executeCommandRow(row, openConsult) {
      if (!row) return;
      var cmdAction = row.getAttribute('data-cmd-action');
      if (cmdAction) {
        closeDropdown();
        if (cmdAction === 'new-patient') {
          openNewPatientFallback(input);
        } else if (cmdAction === 'book-appointment') {
          var nextBtn = document.getElementById('homeBookNextSlotBtn');
          if (nextBtn) nextBtn.click();
          else if (window.uiOpenQuickBookPopover) window.uiOpenQuickBookPopover({});
          else if (window.uiOpenQuickBook) window.uiOpenQuickBook({});
          else window.location.href = '/calendar/index';
        } else if (cmdAction === 'record-payment') {
          openQuickCollectModal({ opener: input });
        } else if (cmdAction === 'last-patient') {
          try {
            var rawLp = (window.sessionStorage && window.sessionStorage.getItem('pulse.lastPatient')) || '';
            var lp = JSON.parse(rawLp || 'null');
            if (lp && lp.url) { window.location.href = lp.url; return; }
          } catch (_e) { recordUiWarning('cmd.lastPatient', _e); }
          showToast('No recent patient opened yet.', 'info');
        } else if (cmdAction === 'toggle-sidebar') {
          var tBtn = document.getElementById('uiSidebarToggleBtn') || document.querySelector('[data-sidebar-density-toggle]');
          if (tBtn) tBtn.click();
        }
        return;
      }
      var targetUrl = openConsult ? (row.getAttribute('data-consult-url') || row.getAttribute('data-detail-url')) : row.getAttribute('data-detail-url');
      if (targetUrl) {
        closeDropdown();
        window.location.href = targetUrl;
      }
    }

    function matchCommands(query) {
      var q = String(query || '').trim().toLowerCase();
      if (!q) {
        return QUICK_COMMANDS.filter(function (c) { return c.defaultShow; });
      }
      var tokens = q.split(/\s+/).filter(Boolean);
      return QUICK_COMMANDS.filter(function (c) {
        var hay = (c.label + ' ' + c.subtitle + ' ' + c.keywords).toLowerCase();
        return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
      }).slice(0, 6);
    }

    function renderResults(query, patients, entities) {
      var matchedCmds = matchCommands(query);
      var maxPts = query ? 6 : 4;
      var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
        ? window.pulseWasm.rankPatients(query, patients, maxPts)
        : patients.filter(function (p) {
            return !query || scorePatientWasm(query, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
          }).slice(0, maxPts).map(function (p) { return { item: p, score: 60 }; });

      var ent = entities || paletteEntityCache;
      var matchedAppts = matchPaletteList(query, ent.appointments, function (a) {
        return [a.title, a.patientName, a.mobile, a.treatment, a.date, a.time, a.status, a.locationName].filter(Boolean).join(' ');
      }, 3);
      var matchedInvoices = matchPaletteList(query, ent.invoices, function (inv) {
        return [inv.patient, inv.title, inv.date, inv.mode, inv.status, inv.amount, inv.balance].filter(Boolean).join(' ');
      }, 3);
      var matchedLabs = matchPaletteList(query, ent.labOrders, function (o) {
        return [o.title, o.patientName, o.labName, o.tooth, o.status, o.date, o.dueDate].filter(Boolean).join(' ');
      }, 3);

      currentMatches = ranked.map(function (r) { return r.item; });
      activeIndex = -1;

      var parts = [];
      var optSeq = 0;

      if (matchedCmds.length) {
        parts.push('<div class="ui-cmd-group-head px-3 py-1 small font-weight-bold text-uppercase text-muted ui-text-xs ui-tracking-wide ui-bg-subtle ui-border-b">Quick Jump Actions</div>');
        matchedCmds.forEach(function (cmd) {
          var optId = listboxId + '-opt-' + (optSeq++);
          var attrs = cmd.action
            ? ('data-cmd-action="' + escHtml(cmd.action) + '"')
            : ('data-detail-url="' + escHtml(cmd.url) + '"');
          var iconHtml = cmd.icon === 'currency'
            ? ('<span class="ui-fw-700 ui-fs-13 ui-leading-none">' + escHtml(getCurrencyMeta().symbol) + '</span>')
            : ('<i class="' + escHtml(cmd.icon) + '" aria-hidden="true"></i>');
          parts.push(
            '<div class="ui-search-item ui-search-cmd" role="option" id="' + optId + '" aria-selected="false" ' + attrs + '>' +
              '<div class="ui-d-flex ui-items-center ui-gap-2-5 ui-min-w-0 ui-flex-1">' +
                '<span class="ui-cmd-icon-box ui-rounded-sm ui-bg-mint-soft ui-text-teal ui-d-inline-flex ui-items-center ui-justify-center ui-shrink-0">' + iconHtml + '</span>' +
                '<div class="ui-min-w-0 ui-flex-1">' +
                  '<div class="ui-fw-600 ui-truncate">' + escHtml(cmd.label) + '</div>' +
                  '<div class="ui-fs-12 ui-text-muted ui-truncate">' + escHtml(cmd.subtitle) + '</div>' +
                '</div>' +
              '</div>' +
              '<span class="badge badge-light border text-muted ui-text-xs ui-shrink-0">Jump</span>' +
            '</div>'
          );
        });
      }

      if (currentMatches.length) {
        parts.push('<div class="ui-cmd-group-head px-3 py-1 small font-weight-bold text-uppercase text-muted ui-text-xs ui-tracking-wide ui-bg-subtle ui-border-b">Patients</div>');
        currentMatches.forEach(function (p) {
          var optId = listboxId + '-opt-' + (optSeq++);
          var detailUrl = '/patient/detail?patientid=' + encodeURIComponent(p.id);
          var consultUrl = '/dental/consultation?patientid=' + encodeURIComponent(p.id);
          var dueNum = Number(p.pending || 0);
          var dueHtml = dueNum > 0
            ? (' <span class="badge badge-danger ml-1 tabular-nums ui-text-xs">Due ' + escHtml(getCurrencyMeta().symbol + Math.round(dueNum).toLocaleString()) + '</span>')
            : '';
          var collectBtn = dueNum > 0
            ? ('<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-ui-cmd-pay="' + escHtml(p.id) + '" data-patient-name="' + escHtml(p.fullName || 'Patient') + '" data-patient-mobile="' + escHtml(p.mobile || '') + '" data-due-amount="' + escHtml(dueNum) + '" title="Collect balance inline">Pay</button>')
            : '';
          var waHref = uiBuildWaUrl(p.mobile);
          var waBtn = waHref
            ? ('<a href="' + escHtml(waHref) + '" target="_blank" rel="noopener noreferrer" class="ui-btn ui-btn-secondary ui-btn-sm ui-cmd-wa-pill" title="Message patient on WhatsApp" aria-label="WhatsApp ' + escHtml(p.fullName || 'patient') + '">WA</a>')
            : '';
          parts.push(
            '<div class="ui-search-item" role="option" id="' + optId + '" aria-selected="false" data-detail-url="' + escHtml(detailUrl) + '" data-consult-url="' + escHtml(consultUrl) + '" data-patient-id="' + escHtml(p.id) + '">' +
              '<div class="ui-min-w-0 ui-flex-1">' +
                '<div class="ui-fw-600 ui-truncate">' + escHtml(p.fullName || 'Patient') + dueHtml + '</div>' +
                '<div class="ui-fs-12 ui-text-muted tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' &middot; #' + escHtml(p.fileNumber) : '') + '</div>' +
              '</div>' +
              '<div class="ui-cmd-actions ui-d-flex ui-gap-1 ui-shrink-0 ui-flex-wrap ui-justify-end">' +
                '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-ui-cmd-checkin="' + escHtml(p.id) + '" title="Check in patient now (Alt+C)">Check In</button>' +
                '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-ui-cmd-book="' + escHtml(p.id) + '" title="Quick book appointment (Alt+B)">Book</button>' +
                collectBtn +
                waBtn +
                '<a href="' + escHtml(detailUrl) + '" class="ui-btn ui-btn-secondary ui-btn-sm">EMR</a>' +
                '<a href="' + escHtml(consultUrl) + '" class="ui-btn ui-btn-primary ui-btn-sm">Consult</a>' +
              '</div>' +
            '</div>'
          );
        });
      }

      if (matchedAppts.length) {
        parts.push('<div class="ui-cmd-group-head px-3 py-1 small font-weight-bold text-uppercase text-muted ui-text-xs ui-tracking-wide ui-bg-subtle ui-border-b">Appointments</div>');
        matchedAppts.forEach(function (a) {
          var optId = listboxId + '-opt-' + (optSeq++);
          var apptUrl = '/calendar/index';
          var apptPatientUrl = a.patientId ? ('/patient/detail?patientid=' + encodeURIComponent(a.patientId)) : apptUrl;
          var meta = [a.date, a.time, a.treatment].filter(Boolean).join(' · ');
          parts.push(
            '<div class="ui-search-item ui-search-entity" role="option" id="' + optId + '" aria-selected="false" data-detail-url="' + escHtml(apptUrl) + '" data-consult-url="' + escHtml(apptPatientUrl) + '">' +
              '<div class="ui-d-flex ui-items-center ui-gap-2-5 ui-min-w-0 ui-flex-1">' +
                '<span class="ui-cmd-icon-box ui-rounded-sm ui-bg-mint-soft ui-text-teal ui-d-inline-flex ui-items-center ui-justify-center ui-shrink-0"><i class="far fa-calendar-check" aria-hidden="true"></i></span>' +
                '<div class="ui-min-w-0 ui-flex-1">' +
                  '<div class="ui-fw-600 ui-truncate">' + escHtml(a.title || a.patientName || 'Appointment') + '</div>' +
                  '<div class="ui-cmd-entity-meta ui-truncate tabular-nums">' + escHtml(meta || 'Scheduled visit') + '</div>' +
                '</div>' +
              '</div>' +
              '<span class="ui-cmd-entity-badge ui-shrink-0">' + escHtml(a.status || 'Scheduled') + '</span>' +
            '</div>'
          );
        });
      }

      if (matchedInvoices.length) {
        parts.push('<div class="ui-cmd-group-head px-3 py-1 small font-weight-bold text-uppercase text-muted ui-text-xs ui-tracking-wide ui-bg-subtle ui-border-b">Invoices</div>');
        matchedInvoices.forEach(function (inv) {
          var optId = listboxId + '-opt-' + (optSeq++);
          var invUrl = '/report/reports?module=billing';
          var balNum = Number(inv.balance || 0);
          var amtNum = Number(inv.amount || 0);
          var sym = getCurrencyMeta().symbol;
          var isVoided = String(inv.status || '').toLowerCase() === 'voided';
          var amtText = isVoided
            ? 'Voided'
            : (balNum > 0
                ? ('Due ' + sym + Math.round(balNum).toLocaleString())
                : (sym + Math.round(amtNum).toLocaleString()));
          var invMeta = [inv.date, inv.title || 'Invoice', inv.mode].filter(Boolean).join(' · ');
          parts.push(
            '<div class="ui-search-item ui-search-entity" role="option" id="' + optId + '" aria-selected="false" data-detail-url="' + escHtml(invUrl) + '">' +
              '<div class="ui-d-flex ui-items-center ui-gap-2-5 ui-min-w-0 ui-flex-1">' +
                '<span class="ui-cmd-icon-box ui-rounded-sm ui-bg-mint-soft ui-text-teal ui-d-inline-flex ui-items-center ui-justify-center ui-shrink-0"><i class="fas fa-file-alt" aria-hidden="true"></i></span>' +
                '<div class="ui-min-w-0 ui-flex-1">' +
                  '<div class="ui-fw-600 ui-truncate">' + escHtml(inv.patient || 'Invoice') + '</div>' +
                  '<div class="ui-cmd-entity-meta ui-truncate tabular-nums">' + escHtml(invMeta) + '</div>' +
                '</div>' +
              '</div>' +
              '<span class="ui-cmd-entity-badge tabular-nums ui-shrink-0' + (balNum > 0 ? ' is-due' : '') + '">' + escHtml(amtText) + '</span>' +
            '</div>'
          );
        });
      }

      if (matchedLabs.length) {
        parts.push('<div class="ui-cmd-group-head px-3 py-1 small font-weight-bold text-uppercase text-muted ui-text-xs ui-tracking-wide ui-bg-subtle ui-border-b">Lab Orders</div>');
        matchedLabs.forEach(function (o) {
          var optId = listboxId + '-opt-' + (optSeq++);
          var labUrl = '/lab/laboratory';
          var labMeta = [o.patientName, o.labName, o.dueDate ? ('Due ' + o.dueDate) : o.date].filter(Boolean).join(' · ');
          parts.push(
            '<div class="ui-search-item ui-search-entity" role="option" id="' + optId + '" aria-selected="false" data-detail-url="' + escHtml(labUrl) + '">' +
              '<div class="ui-d-flex ui-items-center ui-gap-2-5 ui-min-w-0 ui-flex-1">' +
                '<span class="ui-cmd-icon-box ui-rounded-sm ui-bg-mint-soft ui-text-teal ui-d-inline-flex ui-items-center ui-justify-center ui-shrink-0"><i class="fas fa-flask" aria-hidden="true"></i></span>' +
                '<div class="ui-min-w-0 ui-flex-1">' +
                  '<div class="ui-fw-600 ui-truncate">' + escHtml(o.title || 'Lab Order') + '</div>' +
                  '<div class="ui-cmd-entity-meta ui-truncate tabular-nums">' + escHtml(labMeta || 'Dental lab case') + '</div>' +
                '</div>' +
              '</div>' +
              '<span class="ui-cmd-entity-badge ui-shrink-0">' + escHtml(o.status || 'Ordered') + '</span>' +
            '</div>'
          );
        });
      }

      if (!optSeq) {
        parts.push(
          '<div class="ui-search-empty ui-p-3 ui-d-flex ui-items-center ui-justify-between ui-gap-2 ui-flex-wrap">' +
            '<span class="ui-text-muted ui-fs-13">' + (query ? ('No matching patients, visits, invoices, or lab orders for &ldquo;' + escHtml(query) + '&rdquo;') : 'No patients yet') + '</span>' +
            '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-ui-quick-add="1">+ New Patient</button>' +
          '</div>'
        );
      }

      parts.push(
        '<div class="ui-cmd-footer" aria-hidden="true">' +
          '<span class="ui-cmd-hint"><kbd class="ui-kbd-chip">&uarr;</kbd><kbd class="ui-kbd-chip">&darr;</kbd> Navigate</span>' +
          '<span class="ui-cmd-hint"><kbd class="ui-kbd-chip">&crarr;</kbd> Open</span>' +
          '<span class="ui-cmd-hint"><kbd class="ui-kbd-chip">Shift</kbd>+<kbd class="ui-kbd-chip">&crarr;</kbd> Profile</span>' +
          '<span class="ui-cmd-hint"><kbd class="ui-kbd-chip">esc</kbd> Close</span>' +
        '</div>'
      );

      uiSwapHtml(dropdown, parts.join(''));

      var qaBtn = dropdown.querySelector('[data-ui-quick-add]');
      if (qaBtn) {
        qaBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
        qaBtn.addEventListener('click', navigateToRegisterPatient);
      }

      dropdown.querySelectorAll('.ui-search-item[role="option"]').forEach(function (row, i) {
        row.querySelectorAll('a, button').forEach(function (lnk) {
          lnk.addEventListener('mousedown', function (e) { e.preventDefault(); });
        });
        row.querySelectorAll('[data-ui-cmd-pay]').forEach(function (btn) {
          btn.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            var pid = btn.getAttribute('data-ui-cmd-pay') || '';
            var pname = btn.getAttribute('data-patient-name') || 'Patient';
            var pmob = btn.getAttribute('data-patient-mobile') || '';
            var due = Number(btn.getAttribute('data-due-amount') || 0);
            closeDropdown();
            openQuickCollectModal({ patientId: pid, patientName: pname, mobile: pmob, dueAmount: due, opener: input });
          });
        });
        row.querySelectorAll('[data-ui-cmd-checkin]').forEach(function (btn) {
          btn.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            var pid = btn.getAttribute('data-ui-cmd-checkin');
            btn.disabled = true;
            uiFetch('/home/patientcheckin', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              body: JSON.stringify({ patientID: pid }),
              errorMessage: 'Could not check in patient.'
            }).then(function () {
              closeDropdown();
              showToast('Patient checked in', 'success');
              uiTrack('cmd_checkin');
              if (window.dentagramSync) window.dentagramSync.notify('checkin');
            }).catch(function () {
              btn.disabled = false;
            });
          });
        });
        row.querySelectorAll('[data-ui-cmd-book]').forEach(function (btn) {
          btn.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            var pid = btn.getAttribute('data-ui-cmd-book');
            closeDropdown();
            if (window.uiOpenQuickBook) window.uiOpenQuickBook({ patientId: pid });
            else window.location.href = '/calendar/index';
          });
        });
        row.addEventListener('mousedown', function (e) {
          if (e.target && e.target.closest('a, button')) return;
          e.preventDefault();
          executeCommandRow(row, false);
        });
        row.addEventListener('mouseenter', function () { setActiveIndex(i); });
      });

      dropdown.style.display = 'block';
      input.setAttribute('aria-expanded', 'true');
      if (optSeq > 0) setActiveIndex(0);
    }

    var blurCloseTimer = null;
    var searchSeq = 0;
    function scheduleBlurClose() {
      clearTimeout(blurCloseTimer);
      blurCloseTimer = setTimeout(function () {
        var ae = document.activeElement;
        if (ae !== input && !dropdown.contains(ae)) closeDropdown();
      }, 120);
    }

    function runSearch() {
      var seq = ++searchSeq;
      var q = (input.value || '').trim();
      var cachedPts = null;
      var entitiesPromise = q.length >= 2 ? fetchPaletteEntities() : null;
      fetchPatientsList().then(function (list) {
        cachedPts = list;
        if (seq !== searchSeq) return;
        if (document.activeElement !== input && !dropdown.contains(document.activeElement)) return;
        renderResults(q, list, paletteEntityCache);
      });
      if (entitiesPromise) {
        entitiesPromise.then(function (ent) {
          if (seq !== searchSeq || !cachedPts) return;
          if (document.activeElement !== input && !dropdown.contains(document.activeElement)) return;
          renderResults(q, cachedPts, ent);
        });
      }
    }

    var advLink = parent && parent.querySelector('.btnAdvace-search');
    if (advLink) {
      advLink.addEventListener('mousedown', function () { closeDropdown(); });
      advLink.addEventListener('click', function (e) {
        var q = (input.value || '').trim();
        if (q) {
          e.preventDefault();
          window.location.href = '/home/search?q=' + encodeURIComponent(q);
        }
      });
    }

    input.addEventListener('focus', function () {
      clearTimeout(blurCloseTimer);
      runSearch();
    });

    input.addEventListener('blur', scheduleBlurClose);
    dropdown.addEventListener('focusin', function () { clearTimeout(blurCloseTimer); });
    dropdown.addEventListener('focusout', scheduleBlurClose);

    input.addEventListener('input', function () {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(runSearch, 120);
    });
    input.addEventListener('search', function () {
      clearTimeout(debounceTimer);
      runSearch();
    });

    function handleDropdownKeyNav(e) {
      if (dropdown.style.display === 'none') {
        if (e.key === 'ArrowDown' && e.target === input) { e.preventDefault(); runSearch(); }
        return;
      }
      var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
      var activeRow = items[activeIndex >= 0 ? activeIndex : 0];
      var lk = String(e.key || '').toLowerCase();
      if (e.altKey && !e.ctrlKey && !e.metaKey && activeRow) {
        if (lk === 'c') {
          var ciBtn = activeRow.querySelector('[data-ui-cmd-checkin]');
          if (ciBtn) { e.preventDefault(); e.stopPropagation(); ciBtn.click(); return; }
        } else if (lk === 'b') {
          var bkBtn = activeRow.querySelector('[data-ui-cmd-book]');
          if (bkBtn) { e.preventDefault(); e.stopPropagation(); bkBtn.click(); return; }
        }
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(activeIndex + 1);
        if (document.activeElement !== input) input.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(activeIndex - 1);
        if (document.activeElement !== input) input.focus();
      } else if (e.key === 'ArrowRight' && activeRow) {
        if (activeRow.querySelector('.ui-cmd-actions') && (e.target !== input || input.selectionStart === input.value.length)) {
          if (focusPillAt(activeRow, activePillIndex + 1)) e.preventDefault();
        }
      } else if (e.key === 'ArrowLeft' && activeRow && activePillIndex >= 0) {
        if (activePillIndex === 0) {
          e.preventDefault();
          clearPillFocus();
          input.focus();
        } else if (focusPillAt(activeRow, activePillIndex - 1)) {
          e.preventDefault();
        }
      } else if (e.key === 'Enter') {
        if (e.target !== input && e.target.closest && e.target.closest('.ui-cmd-actions')) return;
        if (activeRow) {
          e.preventDefault();
          executeCommandRow(activeRow, !e.shiftKey);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeDropdown();
        input.focus();
      }
    }

    input.addEventListener('keydown', handleDropdownKeyNav);
    dropdown.addEventListener('keydown', handleDropdownKeyNav);

    document.addEventListener('click', function (e) {
      if (!dropdown.contains(e.target) && e.target !== input) closeDropdown();
    });
  });
}

/* 5. Search Page WASM Table Filter & DataTables Dedupe */
function dedupeDataTablesLength() {
  var lengths = document.querySelectorAll('.dataTables_length');
  for (var i = 1; i < lengths.length; i++) lengths[i].style.display = 'none';
}

export function wireSearchPage() {
  dedupeDataTablesLength();
  setTimeout(dedupeDataTablesLength, 150);
  document.addEventListener('htmx:afterSwap', dedupeDataTablesLength);
  // Dedicated /home/search controller manages pagination, WASM filtering, and empty state directly
  if (document.getElementById('searchTableBody')) return;
  var table = document.getElementById('searchTable') || document.getElementById('livePatientsTable');
  if (!table) return;
  var btn = document.getElementById('btnSearch');
  var fieldIds = ['firstName', 'lastName', 'fileNumber', 'cellPhone', 'email'];
  function filterRows() {
    var parts = fieldIds.map(function (id) {
      var el = document.getElementById(id);
      return (el && el.value || '').trim();
    }).filter(Boolean);
    var q = parts.join(' ').trim();
    var tbody = table.querySelector('tbody');
    if (!tbody) return;
    var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
    if (!rows.length) return;
    if (!q) {
      rows.forEach(function (tr) { tr.style.display = ''; });
      return;
    }
    var res = (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function')
      ? window.pulseWasm.filterRecords(rows, {
          query: q,
          getText: function (tr) { return tr.textContent || ''; }
        })
      : null;
    if (res) {
      var matchedSet = new Set(res.indices);
      res.items.forEach(function (tr) {
        tr.style.display = '';
        tbody.appendChild(tr);
      });
      rows.forEach(function (tr, idx) {
        if (!matchedSet.has(idx)) tr.style.display = 'none';
      });
      return;
    }
    var scored = rows.map(function (tr) {
      var text = tr.textContent || '';
      var allMatch = parts.every(function (p) { return scorePatientWasm(p, text) > 0; });
      return { tr: tr, score: allMatch ? scorePatientWasm(parts[0], text) : 0 };
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    scored.forEach(function (item) {
      item.tr.style.display = item.score > 0 ? '' : 'none';
      tbody.appendChild(item.tr);
    });
  }
  fieldIds.forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('input', filterRows);
  });
  if (btn) btn.addEventListener('click', function (e) { e.preventDefault(); e.stopImmediatePropagation(); filterRows(); }, true);
}

/* 6. Scroll Motion & Back-to-Top Button */
export function wireScrollMotion() {
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset || 0;
    document.body.classList.toggle('ui-scrolled', y > 16);
    document.body.classList.toggle('ui-scrolled-deep', y > 320);
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  var strip = document.querySelector('#appointmentDayScroll .appointmentDays');
  if (strip) {
    strip.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && strip.scrollWidth > strip.clientWidth) {
        e.preventDefault();
        strip.scrollBy({ left: e.deltaY, behavior: 'smooth' });
      }
    }, { passive: false });
  }

  var isLoginPage = window.location.pathname.toLowerCase().indexOf('/account/login') === 0 || (!document.getElementById('dekstopmenu') && !document.querySelector('aside.main-sidebar'));
  if (!isLoginPage && !document.querySelector('.ui-scroll-top')) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-scroll-top';
    btn.setAttribute('aria-label', 'Scroll to top');
    btn.title = 'Back to top';
    uiSwapHtml(btn, '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>');
    btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    document.body.appendChild(btn);
  }
}

/* 7. Unified HTMX Feedback, Shortcuts, Quick-Book Trigger & Local Storage Sync */
function findVisibleSearchInput() {
  var candidates = document.querySelectorAll('#dashboardGlobalSearch, .searchfield, .searchfield1');
  for (var i = 0; i < candidates.length; i++) {
    if (isElementVisible(candidates[i])) return candidates[i];
  }
  return null;
}

function openMobileSearchAndFocus() {
  var mobBar = document.getElementById('mobSearch');
  if (!mobBar) return false;
  var toggle = document.getElementById('uiMobileSearchToggle') || document.querySelector('[data-ui-mob-search-toggle]');
  if (!mobBar.classList.contains('is-open') && window.getComputedStyle(mobBar).display === 'none') {
    if (toggle) {
      toggle.click();
    } else {
      mobBar.classList.add('is-open');
      mobBar.style.display = 'flex';
      mobBar.setAttribute('aria-hidden', 'false');
    }
  }
  var inp = mobBar.querySelector('input[type="search"], input[type="text"], input');
  if (inp) {
    try {
      inp.focus();
      if (typeof inp.select === 'function') inp.select();
    } catch (_e) { recordUiWarning('nonfatal', _e); }
    return true;
  }
  return false;
}

export function wireShortcutsAndSync() {
  clearStaleTenantSnapshots();

  if (!isPublicAuthPage()) {
    try {
      if (typeof window.BroadcastChannel === 'function') {
        coreState.syncChannel = new window.BroadcastChannel('dentagram-sync');
        coreState.syncChannel.onmessage = function (ev) {
          var d = ev && ev.data;
          var curTid = getCurrentTenantId();
          if (d && curTid && d.tenantId && String(d.tenantId) !== curTid) return;
          coreState.patientsCache = null;
          coreState.patientsCacheAt = 0;
          emitRefreshEvent({ source: 'broadcast', topic: (d && d.topic) || 'general' });
        };
      }
    } catch (e) { recordUiWarning('nonfatal', e); }

    window.addEventListener('storage', function (ev) {
      if (!ev || ev.key !== SYNC_PULSE_KEY || !ev.newValue) return;
      try {
        var d = JSON.parse(ev.newValue);
        var curTid = getCurrentTenantId();
        if (d && curTid && d.tenantId && String(d.tenantId) !== curTid) return;
        coreState.patientsCache = null;
        coreState.patientsCacheAt = 0;
        emitRefreshEvent({ source: 'storage', topic: (d && d.topic) || 'general' });
      } catch (err) { recordUiWarning('nonfatal', err); }
    });

    var FOCUS_REFRESH_COOLDOWN_MS = 10000;
    var lastFocusRefreshAt = 0;

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && document.visibilityState === 'visible') {
        var now = Date.now();
        if ((now - lastFocusRefreshAt) < FOCUS_REFRESH_COOLDOWN_MS) return;
        lastFocusRefreshAt = now;
        emitRefreshEvent({ source: 'visibility' });
      }
    });

    window.addEventListener('focus', function () {
      if (!document.hidden) {
        var now = Date.now();
        if ((now - lastFocusRefreshAt) < FOCUS_REFRESH_COOLDOWN_MS) return;
        lastFocusRefreshAt = now;
        emitRefreshEvent({ source: 'focus' });
      }
    });

    window.addEventListener('pageshow', function (ev) {
      if (ev && ev.persisted) {
        emitRefreshEvent({ source: 'bfcache' });
      }
    });

    coreState.syncPollTimer = window.setInterval(function () {
      if (!document.hidden && document.visibilityState === 'visible') {
        emitRefreshEvent({ source: 'poll' });
      }
    }, 60000);
  }

  function handleHtmxAfterRequest(e) {
    if (!e || e._uiHtmxAfterHandled) return;
    e._uiHtmxAfterHandled = true;
    var elt = e.detail && e.detail.elt;
    var target = e.detail && e.detail.target;
    var xhr = e.detail && e.detail.xhr;
    if (elt) {
      elt.removeAttribute('aria-busy');
      elt.classList.remove('is-loading');
      var locked = elt.matches && elt.matches('[data-ui-htmx-locked="1"]')
        ? [elt]
        : Array.prototype.slice.call(elt.querySelectorAll('[data-ui-htmx-locked="1"]'));
      locked.forEach(function (b) {
        b.disabled = false;
        b.removeAttribute('data-ui-htmx-locked');
      });
    }
    if (target) { target.removeAttribute('aria-busy'); }
    if (xhr && typeof xhr.getResponseHeader === 'function') {
      try {
        var curHdr = xhr.getResponseHeader('X-Dentagram-Currency');
        if (curHdr) setActiveCurrencyCode(curHdr);
        var kpiHdr = xhr.getResponseHeader('X-Dentagram-Kpis');
        if (kpiHdr) {
          coreState.lastKpiHeaderAppliedAt = Date.now();
          applyDashboardKpisToDom(JSON.parse(kpiHdr));
        }
      } catch (err) { recordUiWarning('nonfatal', err); }
    }
    var status = (xhr && Number(xhr.status)) || 0;
    var succeeded = Boolean(e.detail && e.detail.successful) && status >= 200 && status < 300;
    var method = (e.detail && e.detail.requestConfig && e.detail.requestConfig.verb || 'get').toUpperCase();
    var reqPath = String((e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath) || '').toLowerCase();
    var isMutationGet = /patientcheckin|patientcheckout|deleteevent|activate|deactivate|addpatientmedicalconditions/.test(reqPath);
    if (succeeded) {
      clearErrorBanner();
    }
    if (succeeded && elt) {
      if (elt.getAttribute('data-ui-reset') === '1' && typeof elt.reset === 'function') {
        try { elt.reset(); } catch (err) { recordUiWarning('nonfatal', err); }
      }
      var closeSel = elt.getAttribute('data-ui-close-modal');
      if (closeSel && typeof window.uiCloseModal === 'function') {
        try { window.uiCloseModal(closeSel); } catch (err) { recordUiWarning('nonfatal', err); }
      }
      var zeroIds = elt.getAttribute('data-ui-zero-ids');
      if (zeroIds) {
        zeroIds.split(',').forEach(function (id) {
          var n = document.getElementById(id.trim());
          if (n) n.textContent = '0';
        });
      }
      var zeroInrIds = elt.getAttribute('data-ui-zero-inr-ids');
      if (zeroInrIds) {
        zeroInrIds.split(',').forEach(function (id) {
          var n = document.getElementById(id.trim());
          if (n) n.textContent = formatMoney(0);
        });
      }
      var refUrl = elt.getAttribute('data-ui-refresh-get');
      var refTarget = elt.getAttribute('data-ui-refresh-target');
      if (refUrl && refTarget && window.htmx && typeof window.htmx.ajax === 'function') {
        try { window.htmx.ajax('GET', refUrl, refTarget); } catch (err) { recordUiWarning('nonfatal', err); }
      }
      if (elt.getAttribute('data-ui-refresh-patient') === '1') {
        if (typeof window.GetTimelineView === 'function') try { window.GetTimelineView(window.flagA || 1); } catch (err) { recordUiWarning('nonfatal', err); }
        if (typeof window.GetBillingDetail === 'function') try { window.GetBillingDetail(); } catch (err) { recordUiWarning('nonfatal', err); }
      }
    }
    if (succeeded && (method === 'POST' || isMutationGet)) {
      var syncTopic = (elt && elt.getAttribute('data-ui-sync')) || (isMutationGet ? 'schedule' : 'mutation');
      notifyDataChanged(syncTopic);
      var toastMsg = elt && elt.getAttribute('data-ui-toast');
      if (toastMsg) showToast(toastMsg, 'success');
    }
    syncDashboardScheduleBadges();
  }

  document.addEventListener('htmx:beforeRequest', function (e) {
    var elt = e.detail && e.detail.elt;
    var target = e.detail && e.detail.target;
    var method = (e.detail && e.detail.requestConfig && e.detail.requestConfig.verb || 'get').toUpperCase();
    if (elt) {
      elt.setAttribute('aria-busy', 'true');
      elt.classList.add('is-loading');
      if (target && target !== elt && target.contains && target.contains(elt)) {
        elt.addEventListener('htmx:afterRequest', handleHtmxAfterRequest, { once: true });
      }
      if (method === 'POST') {
        var btns = elt.matches && elt.matches('button, input[type="submit"]')
          ? [elt]
          : Array.prototype.slice.call(elt.querySelectorAll('button[type="submit"], button:not([type]), input[type="submit"]'));
        btns.forEach(function (b) {
          if (!b.disabled) {
            b.disabled = true;
            b.setAttribute('data-ui-htmx-locked', '1');
          }
        });
      }
    }
    if (target) { target.setAttribute('aria-busy', 'true'); }
  });

  document.addEventListener('htmx:afterRequest', handleHtmxAfterRequest);

  document.addEventListener('htmx:beforeSwap', function (e) {
    var xhr = e.detail && e.detail.xhr;
    var status = (xhr && Number(xhr.status)) || 0;
    if (status >= 400) {
      var tgt = e.detail && e.detail.target;
      var reqPath = String((e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath) || (e.detail && e.detail.requestConfig && e.detail.requestConfig.path) || '').toLowerCase();
      var allowErrorSwap = Boolean(tgt && tgt.getAttribute && tgt.getAttribute('data-ui-allow-error-swap') === '1');
      var ct = (xhr && typeof xhr.getResponseHeader === 'function') ? (xhr.getResponseHeader('content-type') || '') : '';
      var raw = (xhr && xhr.responseText) ? String(xhr.responseText).trim() : '';
      var isJson = /json/i.test(ct) || (raw.charAt(0) === '{' || raw.charAt(0) === '[');
      var hasInlineAlert = /ui-alert-error|alert-danger|ui-error-banner/i.test(raw);
      var isBillingContainer = Boolean(tgt && (tgt.id === 'section4' || (tgt.classList && tgt.classList.contains('ui-billing-ledger'))));
      var isSettingsInlineErr = (status === 400 || status === 422) && !isJson && raw && (reqPath.indexOf('/settings/') === 0 || (tgt && tgt.id === 'settingsTableContainer'));
      if (isBillingContainer) {
        e.detail.shouldSwap = false;
        e.detail.isError = false;
        var billErrHost = document.getElementById('consultBillResult') || (tgt && tgt.querySelector ? tgt.querySelector('#consultBillResult, .ui-clinical-feedback') : null);
        if (billErrHost && !isJson && raw) {
          uiSwapHtml(billErrHost, raw);
        }
        clearErrorBanner();
      } else if ((status === 400 || status === 422) && !isJson && (allowErrorSwap || hasInlineAlert || isSettingsInlineErr)) {
        e.detail.shouldSwap = true;
        e.detail.isError = false;
        clearErrorBanner();
      } else if (!allowErrorSwap && (isJson || !hasInlineAlert)) {
        e.detail.shouldSwap = false;
      }
    }
  });

  document.addEventListener('htmx:afterSettle', function () {
    syncDashboardScheduleBadges();
  });

  function buildHtmxRetry(e) {
    var detail = e && e.detail;
    var cfg = detail && detail.requestConfig;
    if (window.htmx && typeof window.htmx.ajax === 'function' && cfg && cfg.path) {
      return function () {
        window.htmx.ajax(String(cfg.verb || 'GET').toUpperCase(), cfg.path, {
          target: detail.target || detail.elt || undefined,
          values: cfg.parameters || undefined
        });
      };
    }
    return null;
  }

  document.addEventListener('htmx:responseError', function (e) {
    var xhr = e.detail && e.detail.xhr;
    var status = (xhr && Number(xhr.status)) || 0;
    var msg;
    if (status === 0) {
      msg = 'You are offline \u2014 changes were not saved. Check your internet connection.';
    } else if (status === 401) {
      msg = 'Your session expired. Sign in again in a new tab (your unsaved edits remain on screen) and retry.';
    } else {
      var parsedErr = '';
      try {
        var ct = xhr && typeof xhr.getResponseHeader === 'function' ? (xhr.getResponseHeader('content-type') || '') : '';
        var rawTxt = (xhr && xhr.responseText) ? String(xhr.responseText).trim() : '';
        if (rawTxt && (!ct || /json/i.test(ct)) && (rawTxt.charAt(0) === '{' || rawTxt.charAt(0) === '[')) {
          var j = JSON.parse(rawTxt);
          if (j && j.error) parsedErr = String(j.error);
          else if (j && j.message) parsedErr = String(j.message);
        } else if (rawTxt && status >= 400 && status < 500 && !/<\s*(?:!doctype|html|head|body)\b/i.test(rawTxt) && rawTxt.length <= 320) {
          parsedErr = rawTxt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
      } catch (_err) { recordUiWarning('nonfatal', _err); }
      if (parsedErr) {
        msg = parsedErr;
      } else if (status >= 500) {
        msg = 'Server error (HTTP ' + status + '). Please try again.';
      } else {
        msg = 'Could not complete request (HTTP ' + status + '). Please try again.';
      }
    }
    showErrorBanner(msg, buildHtmxRetry(e));
    showToast(msg, 'error');
  });

  document.addEventListener('htmx:sendError', function (e) {
    var xhr = e.detail && e.detail.xhr;
    var status = (xhr && Number(xhr.status)) || 0;
    var msg = status > 0
      ? (status >= 500 ? ('Server error (HTTP ' + status + '). Please try again.') : ('Could not complete request (HTTP ' + status + '). Please try again.'))
      : 'You are offline \u2014 changes were not saved. Check your internet connection.';
    showErrorBanner(msg, buildHtmxRetry(e));
    showToast(msg, 'error');
  });

  document.addEventListener('click', function (e) {
    var signOutLink = e.target && e.target.closest ? e.target.closest('a[href*="/account/logoff"]') : null;
    if (signOutLink) clearAllTenantStorageOnSignOut();
  }, true);

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (form && form.getAttribute && /\/account\/logoff/i.test(String(form.getAttribute('action') || ''))) {
      clearAllTenantStorageOnSignOut();
    }
  }, true);

  document.addEventListener('dentagram:data-changed', function () {
    coreState.patientsCache = null;
    coreState.patientsCacheAt = 0;
    coreState.localStoreLastPayload = null;
    coreState.localStoreLastAt = 0;
    clearPaletteEntityCache();
  });
  document.addEventListener('htmx:afterRequest', function (ev) {
    var detail = ev && ev.detail;
    var verb = String((detail && detail.requestConfig && detail.requestConfig.verb) || 'GET').toUpperCase();
    if (detail && detail.successful && verb === 'POST') {
      coreState.patientsCache = null;
      coreState.patientsCacheAt = 0;
      coreState.localStoreLastPayload = null;
      coreState.localStoreLastAt = 0;
      clearPaletteEntityCache();
    }
  });

  document.addEventListener('click', function (e) {
    var qb = e.target && e.target.closest ? e.target.closest('[data-ui-quickbook]') : null;
    if (!qb) return;
    e.preventDefault();
    openQuickBookModal({
      patientId: qb.getAttribute('data-patient-id') || '',
      date: qb.getAttribute('data-date') || '',
      time: qb.getAttribute('data-time') || ''
    });
  });

  function isTypingTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    var t = (el.tagName || '').toLowerCase();
    return t === 'input' || t === 'textarea' || t === 'select' || el.isContentEditable || (el.getAttribute && el.getAttribute('contenteditable') === 'true');
  }

  function closeAccountMenusForModal(triggerEl) {
    var fallbackOpener = triggerEl || document.activeElement;
    var desktopCard = document.getElementById('UserdropdownMenuCard');
    var desktopBtn = document.getElementById('UserdropdownMenuButton');
    var mobileCard = document.getElementById('UserdropdownMenuCardMobile');
    var mobileBtn = document.getElementById('UserdropdownMenuButtonMobile');
    if (desktopCard && desktopCard.contains(triggerEl)) {
      desktopCard.classList.remove('is-open');
      desktopCard.classList.add('ui-d-none');
      if (desktopBtn) { desktopBtn.setAttribute('aria-expanded', 'false'); fallbackOpener = desktopBtn; }
    }
    if (mobileCard && mobileCard.contains(triggerEl)) {
      mobileCard.classList.remove('is-open');
      mobileCard.classList.add('ui-d-none');
      if (mobileBtn) { mobileBtn.setAttribute('aria-expanded', 'false'); fallbackOpener = mobileBtn; }
    }
    return fallbackOpener;
  }

  function openShortcutCheatSheet(openerEl) {
    var existing = document.getElementById('uiShortcutHelpModal');
    var isOpen = existing && (existing.classList.contains('is-open') || existing.getAttribute('data-ui-modal') === 'open');
    if (isOpen) {
      if (typeof window.uiCloseModal === 'function') window.uiCloseModal('#uiShortcutHelpModal');
      else { existing.classList.remove('is-open'); existing.setAttribute('aria-hidden', 'true'); }
      return;
    }
    var bd = existing;
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'uiShortcutHelpModal';
      bd.className = 'ui-modal-backdrop';
      bd.setAttribute('role', 'presentation');
      bd.setAttribute('aria-hidden', 'true');
      document.body.appendChild(bd);
    }
    var singleKeyOn = isSingleKeyShortcutsEnabled();
    uiSwapHtml(bd,
      '<div class="ui-confirm-dialog ui-max-w-460" role="dialog" aria-modal="true" aria-labelledby="uiShortcutHelpTitle">' +
        '<div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between">' +
          '<span id="uiShortcutHelpTitle">Keyboard Shortcuts</span>' +
          '<button type="button" class="ui-modal-close" data-ui-modal-close="1" aria-label="Close keyboard shortcuts dialog">&times;</button>' +
        '</div>' +
        '<div class="ui-confirm-dialog-body ui-d-grid ui-fs-13 ui-shortcuts-grid">' +
          '<kbd class="ui-kbd-chip">Ctrl+K</kbd><span>Search patients, visits, invoices, lab orders &amp; commands</span>' +
          '<kbd class="ui-kbd-chip">Alt+N</kbd><span>New patient' + (singleKeyOn ? ' (or N)' : '') + '</span>' +
          '<kbd class="ui-kbd-chip">Alt+B</kbd><span>Book next open slot' + (singleKeyOn ? ' (or B)' : '') + '</span>' +
          '<kbd class="ui-kbd-chip">Alt+C</kbd><span>Check in active patient row</span>' +
          '<kbd class="ui-kbd-chip">G then D/P/C/L/R</kbd><span>Go to Dashboard / Patients / Calendar / Lab / Reports</span>' +
          '<kbd class="ui-kbd-chip">Alt+1..7</kbd><span>Switch consultation tabs</span>' +
          '<kbd class="ui-kbd-chip">Ctrl+Z</kbd><span>Undo latest action</span>' +
          '<kbd class="ui-kbd-chip">?</kbd><span>Show/hide this cheat sheet</span>' +
          '<kbd class="ui-kbd-chip">Esc</kbd><span>Close dialog or menu</span>' +
        '</div>' +
        '<div class="ui-shortcuts-footer small text-muted">Single-key shortcuts (/, ?, g, n, b) are currently <strong>' + (singleKeyOn ? 'enabled' : 'disabled') + '</strong> in <a href="/home/settings">Settings</a>.</div>' +
      '</div>');
    var targetOpener = openerEl || document.activeElement;
    if (typeof window.uiOpenModal === 'function') {
      window.uiOpenModal('#uiShortcutHelpModal', targetOpener);
    } else {
      bd.classList.add('is-open');
      bd.setAttribute('data-ui-modal', 'open');
      bd.setAttribute('aria-hidden', 'false');
    }
  }
  window.uiOpenShortcutCheatSheet = openShortcutCheatSheet;

  document.addEventListener('click', function (e) {
    var scBtn = e.target && e.target.closest ? e.target.closest('[data-ui-action="open-shortcuts"]') : null;
    if (!scBtn) return;
    e.preventDefault();
    var opener = closeAccountMenusForModal(scBtn);
    openShortcutCheatSheet(opener);
  });

  // Track last opened patient chart for command palette
  try {
    var curPath = (window.location.pathname || '').toLowerCase();
    if (curPath === '/patient/detail' || curPath === '/dental/consultation') {
      var curTitleEl = document.querySelector('h1.ui-page-title, .ui-page-title');
      var curPid = new URLSearchParams(window.location.search).get('patientid') || '';
      if (curPid) {
        if (window.sessionStorage) {
          window.sessionStorage.setItem('pulse.lastPatient', JSON.stringify({
            id: curPid,
            name: curTitleEl ? curTitleEl.textContent.trim().slice(0, 60) : 'Patient',
            url: window.location.pathname + window.location.search
          }));
        }
        if (window.localStorage) window.localStorage.removeItem('pulse.lastPatient');
      }
    }
  } catch (_e) { recordUiWarning('nonfatal', _e); }

  var _gChordAt = 0;
  document.addEventListener('keydown', function (e) {
    var key = String(e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 'k') {
      var box = findVisibleSearchInput();
      if (box) {
        e.preventDefault();
        box.focus();
        if (typeof box.select === 'function') box.select();
      } else if (openMobileSearchAndFocus()) {
        e.preventDefault();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'z' && !isTypingTarget(e.target)) {
      if (triggerActiveUndo()) e.preventDefault();
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      if (/^[1-7]$/.test(key)) {
        var idx = Number(key);
        var tab = document.querySelector('#tab' + idx + 'Btn, [data-tab-index="' + idx + '"], a[href="#tab' + idx + '"], button[data-target="#tab' + idx + '"]');
        if (!tab) {
          var tabs = document.querySelectorAll('.nav-tabs [role="tab"], .nav-tabs .nav-link');
          if (tabs[idx - 1]) tab = tabs[idx - 1];
        }
        if (tab) { e.preventDefault(); tab.click(); }
        return;
      }
      if (key === 'n') {
        e.preventDefault();
        openNewPatientFallback(document.activeElement);
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        var bnAlt = document.getElementById('homeBookNextSlotBtn');
        if (bnAlt) bnAlt.click();
        else openQuickBookPopover({});
        return;
      }
      if (key === 'c') {
        var actRow = document.querySelector('.ui-search-dropdown .ui-search-item.is-active [data-ui-cmd-checkin]');
        if (actRow) { e.preventDefault(); actRow.click(); return; }
      }
    }
    if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isSingleKeyShortcutsEnabled()) return;
    if (key === '/') {
      var boxSlash = findVisibleSearchInput();
      if (boxSlash) { e.preventDefault(); boxSlash.focus(); if (typeof boxSlash.select === 'function') boxSlash.select(); }
      else if (openMobileSearchAndFocus()) { e.preventDefault(); }
      return;
    }
    if (e.key === '?') {
      e.preventDefault();
      openShortcutCheatSheet();
      return;
    }
    if (key === 'g') {
      _gChordAt = Date.now();
      return;
    }
    if (_gChordAt && (Date.now() - _gChordAt) < 1200) {
      _gChordAt = 0;
      var routes = { d: '/home/index', p: '/home/search', c: '/calendar/index', l: '/lab/laboratory', r: '/report/reports' };
      if (routes[key]) { e.preventDefault(); window.location.href = routes[key]; return; }
    }
    if (key === 'n') {
      e.preventDefault();
      openNewPatientFallback(document.activeElement);
      return;
    }
    if (key === 'b') {
      e.preventDefault();
      var bn = document.getElementById('homeBookNextSlotBtn');
      if (bn) bn.click();
      else openQuickBookPopover({});
    }
  });
}

