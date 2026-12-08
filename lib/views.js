const fs = require('fs');
const path = require('path');
const {
  state,
  resolvePatientId,
  findPatient,
  getStateCounts,
  getClinicAnchorDateDDMMYYYY,
  normalizeDateDDMMYYYY,
  parseDDMMYYYY,
  formatDisplayDate,
  formatINR,
  formatDDMMYYYY,
  getPatientPendingAmount,
  escapeHtml: esc
} = require('./store');

let cachedCssTokens = null;
function getTokenColor(varName, fallbackRgb = 'rgb(11, 100, 102)') {
  if (!cachedCssTokens) {
    cachedCssTokens = {};
    try {
      const cssPath = path.join(__dirname, '..', 'ui', 'tokens.css');
      if (fs.existsSync(cssPath)) {
        const css = fs.readFileSync(cssPath, 'utf8');
        for (const m of css.matchAll(/(--ui-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
          cachedCssTokens[m[1].toLowerCase()] = m[2].trim();
        }
      }
    } catch {}
  }
  return cachedCssTokens[String(varName || '').toLowerCase()] || fallbackRgb;
}

const STATUS_CLASS = {
  confirmed: 'ui-status ui-status-confirmed',
  waiting: 'ui-status ui-status-waiting',
  'in chair': 'ui-status ui-status-inchair',
  'checked in': 'ui-status ui-status-inchair',
  'checked-in': 'ui-status ui-status-inchair',
  completed: 'ui-status ui-status-done',
  cancelled: 'ui-status ui-status-cancelled',
  pending: 'ui-status ui-status-waiting',
  received: 'ui-status ui-status-done',
  new: 'ui-status ui-status-inchair'
};

const apptStatusChip = (status) => {
  const label = String(status || 'Confirmed');
  return `<span class="${STATUS_CLASS[label.toLowerCase()] || STATUS_CLASS.confirmed}">${esc(label)}</span>`;
};

const ALERT_BADGE = {
  critical: 'background:var(--ui-danger-soft);color:var(--ui-danger);border:1px solid var(--ui-danger-border);',
  high: 'background:var(--ui-saffron-soft);color:var(--ui-saffron-ink);border:1px solid var(--ui-saffron-border);',
  medium: 'background:var(--ui-mint);color:var(--ui-teal);border:1px solid var(--ui-teal-border);'
};

function stripOuterSettingsH1(settingsPageHtml) {
  return String(settingsPageHtml || '').replace(/<h1\b[^>]*class="[^"]*ui-page-title[^"]*"[^>]*>[\s\S]*?<\/h1>/i, '');
}

function injectIntoSettingsShell(readPage, innerHtml, pageTitle) {
  let page = stripOuterSettingsH1(readPage('settings.html'));
  if (pageTitle) {
    page = page.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(pageTitle)} — Dr. Naveena Ramnath Dental Clinic</title>`);
  }
  return page.replace(/<!--new design start-->[\s\S]*?<!--new Design End-->/, innerHtml);
}

function normalizeTime12hView(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
    if (h < 1) h = 12;
    if (h > 12) h = ((h - 1) % 12) + 1;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} ${m12[3]}`;
  }
  return s || '09:00 AM';
}

function timeToMinutes(timeStr) {
  const m = normalizeTime12hView(timeStr).match(/^(\d{2}):(\d{2})\s*(AM|PM)$/);
  if (!m) return 9 * 60;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (m[3] === 'PM' && h < 12) h += 12;
  if (m[3] === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

function buildDayScrollHtml(startOffset = 0) {
  const base = parseDDMMYYYY(getClinicAnchorDateDDMMYYYY());
  base.setDate(base.getDate() + startOffset);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const ds = formatDDMMYYYY(d);
    const active = i === 0 ? ' active selectedDayScrollItem' : '';
    html += `<button type="button" class="DayScrollItem${active}" data-appointmentdate="${esc(ds)}" hx-get="/home/getappointmenttimings?date=${encodeURIComponent(ds)}" hx-target="#AppointmentTimingsdiv" hx-swap="innerHTML" onclick="if(window.uiSelectDayCard){window.uiSelectDayCard(this);}" aria-pressed="${i === 0 ? 'true' : 'false'}">
      <span class="daySpan">${days[d.getDay()]}</span>
      <span class="dateSpan">${String(d.getDate()).padStart(2, '0')}</span>
      <span class="monthSpan">${months[d.getMonth()]}</span>
    </button>`;
  }
  return html;
}

function buildAppointmentTimingsHtml(dateStr) {
  const norm = normalizeDateDDMMYYYY(dateStr || getClinicAnchorDateDDMMYYYY());
  const bookedByTime = new Map();
  for (const a of state.appointments) {
    if (a.date === norm && String(a.status || '').toLowerCase() !== 'cancelled') {
      bookedByTime.set(normalizeTime12hView(a.time), a);
    }
  }

  const genRange = (startH, endH) => {
    const out = [];
    for (let h = startH; h <= endH; h++) {
      for (let m = 0; m < 60; m += 15) {
        const mer = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 === 0 ? 12 : h % 12;
        out.push(`${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${mer}`);
      }
    }
    return out;
  };

  const buckets = {
    morning: new Set(genRange(9, 12)),
    afternoon: new Set(genRange(13, 16)),
    evening: new Set(genRange(17, 20).filter((t) => timeToMinutes(t) <= 20 * 60 + 30))
  };

  // Include any custom booked times inside the matching clinical period
  for (const t of bookedByTime.keys()) {
    const mins = timeToMinutes(t);
    if (mins < 13 * 60) buckets.morning.add(t);
    else if (mins < 17 * 60) buckets.afternoon.add(t);
    else buckets.evening.add(t);
  }

  const allSlots = [...buckets.morning, ...buckets.afternoon, ...buckets.evening];
  const totalBooked = allSlots.filter((t) => bookedByTime.has(t)).length;
  const totalOpen = Math.max(0, allSlots.length - totalBooked);

  const renderSlot = (timeLabel) => {
    const appt = bookedByTime.get(timeLabel);
    if (appt) {
      const hint = `${appt.title} — ${appt.treatment || 'Consultation'} (${appt.status || 'Confirmed'})`;
      return `<a class="AppointmentTime HasAppointment bookedAppointment" data-booked="true" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" data-eventid="${esc(appt.id)}" data-patientid="${esc(appt.patientId)}" data-toggle="popover" tabindex="0" role="button" title="${esc(hint)}" aria-label="${esc(timeLabel + ' booked for ' + appt.title)}"><span class="AppointmentDot BookedAppointmentDot" aria-hidden="true"></span><span>${esc(timeLabel)}</span></a>`;
    }
    return `<a class="AppointmentTime NoAppointment" data-booked="false" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" tabindex="0" role="button" title="Available — Click to book ${esc(timeLabel)}" aria-label="${esc(timeLabel + ' available')}" onclick="if(window.uiOpenQuickBook){window.uiOpenQuickBook({date:'${esc(norm)}',time:'${esc(timeLabel)}'});}return false;"><span>${esc(timeLabel)}</span></a>`;
  };

  const renderSection = (key, label, rangeLabel) => {
    const times = Array.from(buckets[key]).sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
    const bookedCount = times.filter((t) => bookedByTime.has(t)).length;
    const openCount = times.length - bookedCount;
    return `<section class="ui-slot-section" data-slot-period="${key}" aria-label="${esc(label)} appointment slots">
      <div class="ui-slot-section-head">
        <div class="ui-slot-section-title">${esc(label)} <span class="ui-slot-range tabular-nums">${esc(rangeLabel)}</span></div>
        <div class="ui-slot-section-meta tabular-nums">${openCount} open · ${bookedCount} booked</div>
      </div>
      <div class="AppointmentTimeContainer">${times.map(renderSlot).join('')}</div>
    </section>`;
  };

  return `<div class="ui-slots-wrap" data-slots-date="${esc(norm)}">
    <div class="ui-slots-bar">
      <div class="ui-slots-filters" role="tablist" aria-label="Filter slots by time of day">
        <button type="button" role="tab" id="slotTabAll" aria-controls="slotBandsPanel" class="ui-slot-filter is-active" data-period="all" aria-selected="true" onclick="if(window.uiFilterSlotPeriod)window.uiFilterSlotPeriod(this,'all');var p=document.getElementById('slotBandsPanel');if(p)p.setAttribute('aria-labelledby',this.id);">All</button>
        <button type="button" role="tab" id="slotTabMorning" aria-controls="slotBandsPanel" class="ui-slot-filter" data-period="morning" aria-selected="false" onclick="if(window.uiFilterSlotPeriod)window.uiFilterSlotPeriod(this,'morning');var p=document.getElementById('slotBandsPanel');if(p)p.setAttribute('aria-labelledby',this.id);">Morning</button>
        <button type="button" role="tab" id="slotTabAfternoon" aria-controls="slotBandsPanel" class="ui-slot-filter" data-period="afternoon" aria-selected="false" onclick="if(window.uiFilterSlotPeriod)window.uiFilterSlotPeriod(this,'afternoon');var p=document.getElementById('slotBandsPanel');if(p)p.setAttribute('aria-labelledby',this.id);">Afternoon</button>
        <button type="button" role="tab" id="slotTabEvening" aria-controls="slotBandsPanel" class="ui-slot-filter" data-period="evening" aria-selected="false" onclick="if(window.uiFilterSlotPeriod)window.uiFilterSlotPeriod(this,'evening');var p=document.getElementById('slotBandsPanel');if(p)p.setAttribute('aria-labelledby',this.id);">Evening</button>
      </div>
      <div class="ui-slot-legend" aria-label="Appointment slot status legend">
        <span class="ui-slot-legend-item"><span class="ui-slot-dot ui-slot-dot-open" aria-hidden="true" style="display:inline-block;width:10px;height:10px;border-radius:999px;background:var(--ui-surface);border:1.5px solid var(--ui-line-strong);vertical-align:middle;"></span> <span>Open (${totalOpen})</span></span>
        <span class="ui-slot-legend-item"><span class="ui-slot-dot ui-slot-dot-booked" aria-hidden="true" style="display:inline-block;width:10px;height:10px;border-radius:999px;background:var(--ui-teal);border:1.5px solid var(--ui-teal);vertical-align:middle;"></span> <span>Booked (${totalBooked})</span></span>
      </div>
    </div>
    <div id="slotBandsPanel" class="ui-slots-bands" role="tabpanel" aria-labelledby="slotTabAll" style="display:flex;flex-direction:column;gap:var(--ui-s4);">
      ${renderSection('morning', 'Morning', '09:00–12:45')}
      ${renderSection('afternoon', 'Afternoon', '13:00–16:45')}
      ${renderSection('evening', 'Evening', '17:00–20:30')}
    </div>
  </div>`;
}

function buildPopoverHtml(dateStr, timeStr) {
  const norm = normalizeDateDDMMYYYY(dateStr || getClinicAnchorDateDDMMYYYY());
  const t = normalizeTime12hView(timeStr || '');
  const appt = state.appointments.find(
    (a) => a.date === norm && normalizeTime12hView(a.time) === t && String(a.status || '').toLowerCase() !== 'cancelled'
  );
  if (appt) {
    return `<div style="padding:10px;width:280px;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--ui-line);padding-bottom:6px;margin-bottom:8px;gap:8px;">
        <a href="/patient/detail?patientid=${encodeURIComponent(appt.patientId)}" style="font-weight:700;color:var(--ui-teal);font-size:15px;">${esc(appt.title)}</a>
        ${apptStatusChip(appt.status)}
      </div>
      <div style="font-size:13px;color:var(--ui-ink-secondary);line-height:1.6;font-variant-numeric:tabular-nums;">
        <div><i class="far fa-clock mr-1" aria-hidden="true"></i> ${esc(appt.time)} (${esc(appt.duration)} mins)</div>
        <div><i class="fas fa-mobile-alt mr-1" aria-hidden="true"></i> ${esc(appt.mobile)}</div>
        <div><i class="fas fa-user-md mr-1" aria-hidden="true"></i> ${esc(appt.doctorName)}</div>
        <div><i class="fas fa-medkit mr-1" aria-hidden="true"></i> ${esc(appt.treatment || 'Consultation')}</div>
      </div>
      <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
        <a href="/dental/consultation?patientid=${encodeURIComponent(appt.patientId)}" class="btn btn-sm btn-primary flex-fill">Consult</a>
        <button type="button" class="btn btn-sm btn-outline-secondary" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook({eventId:'${esc(appt.id)}',patientId:'${esc(appt.patientId)}',date:'${esc(appt.date)}',time:'${esc(appt.time)}'});">Edit</button>
        <a href="/patient/detail?patientid=${encodeURIComponent(appt.patientId)}" class="btn btn-sm btn-outline-secondary">Profile</a>
      </div>
    </div>`;
  }
  return `<div style="padding:10px;width:240px;">
    <div style="font-weight:600;margin-bottom:6px;">Slot Available — ${esc(t || 'Open')}</div>
    <div style="font-size:12px;color:var(--ui-muted);margin-bottom:4px;">Date: ${esc(formatDisplayDate(norm))}</div>
    <div style="font-size:12px;color:var(--ui-ink-secondary);margin-bottom:8px;">Dr. Naveena Ramnath</div>
    <button type="button" class="btn btn-sm btn-primary btn-block" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook({date:'${esc(norm)}',time:'${esc(t)}'});">Book Appointment</button>
  </div>`;
}

function buildTodayAppointmentsHtml(readPartial, dateFilter) {
  let html = readPartial('todayappointments.html');
  const normFilter = dateFilter ? normalizeDateDDMMYYYY(dateFilter) : '';
  const list = state.appointments
    .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled')
    .filter((a) => !normFilter || a.date === normFilter)
    .slice()
    .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));

  const rows = list.map((a) => {
    const activeCheckin = state.checkins.find((c) => String(c.patientId) === String(a.patientId));
    const isCompleted = /complete/i.test(String(a.status || ''));
    const isCheckedIn = !isCompleted && (Boolean(activeCheckin) || /check|chair/i.test(String(a.status || '')));
    const statusLabel = isCheckedIn ? 'Checked In' : (a.status || 'Confirmed');
    const queueBtn = isCheckedIn
      ? `<button type="button" class="btn btn-outline-danger ui-sched-btn" hx-get="${activeCheckin ? `/home/patientcheckout?patientCheckInID=${encodeURIComponent(activeCheckin.checkInId)}` : `/home/patientcheckout?patientID=${encodeURIComponent(a.patientId)}`}" hx-swap="none" hx-on::after-request="if(window.htmx){htmx.ajax('GET','/home/todayappointments','#todayAppointment');htmx.ajax('GET','/home/todaycheckins','#todayCheckin');}if(window.refreshDashboardCounts)window.refreshDashboardCounts();if(window.uiNotify)window.uiNotify('Patient checked out');">Check Out</button>`
      : `<button type="button" class="btn btn-outline-secondary ui-sched-btn" hx-get="/home/patientcheckin?patientID=${encodeURIComponent(a.patientId)}&userID=${encodeURIComponent(a.doctorId || '17472')}" hx-swap="none" hx-on::after-request="if(window.htmx){htmx.ajax('GET','/home/todayappointments','#todayAppointment');htmx.ajax('GET','/home/todaycheckins','#todayCheckin');}if(window.refreshDashboardCounts)window.refreshDashboardCounts();if(window.uiNotify)window.uiNotify('Patient checked in');">Check In</button>`;
    return `
    <tr class="PatientAppointmentRow" data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}">
      <td class="ui-sched-cell" data-label="Appointment">
        <div class="ui-sched-card">
          <div class="ui-sched-top">
            <span class="ui-sched-time tabular-nums">${esc(normalizeTime12hView(a.time))}</span>
            ${apptStatusChip(statusLabel)}
          </div>
          <div class="ui-sched-info">
            <a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" class="ui-sched-name">${esc(a.title)}</a>
            <div class="ui-sched-meta">${esc(a.treatment || 'Consultation')} · <span class="tabular-nums">${esc(a.mobile)}</span></div>
          </div>
          <div class="ui-sched-actions">
            ${queueBtn}
            <a href="/dental/consultation?patientid=${encodeURIComponent(a.patientId)}" class="btn btn-primary ui-sched-btn">Consult</a>
            <button type="button" class="btn btn-outline-secondary ui-sched-btn ui-sched-btn-icon" title="Reschedule or edit appointment" aria-label="Edit appointment for ${esc(a.title)}" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook({eventId:'${esc(a.id)}',patientId:'${esc(a.patientId)}',date:'${esc(a.date)}',time:'${esc(a.time)}'});"><i class="far fa-edit" aria-hidden="true"></i></button>
          </div>
        </div>
      </td>
    </tr>`;
  }).join('');

  const bodyContent = list.length
    ? `<div class="ui-sched-list-wrap"><table class="table AppointmentListTable ui-sched-table mb-0" id="AppointmentListTable"><tbody>${rows}</tbody></table></div>`
    : `<div id="AppointmentListContainer" class="ui-empty-state">
        <div class="ui-empty-state-title">No appointments scheduled</div>
        <p class="ui-empty-state-desc">The schedule is clear for ${esc(normFilter ? formatDisplayDate(normFilter) : 'today')}. Book an open time slot or add a walk-in patient.</p>
        <div class="ui-empty-state-actions">
          <button type="button" class="btn btn-sm btn-primary" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook()">+ Book Appointment</button>
        </div>
      </div>`;

  const scheduleBlock = `<div class="ui-today-schedule">
    <div class="ui-sched-subheader">
      <div class="cardHeadingText mb-0">Scheduled Appointments (${list.length})</div>
    </div>
    ${bodyContent}
  </div>`;

  if (/<div class="">\s*<\/div>/i.test(html)) {
    html = html.replace(/<div class="">\s*<\/div>/i, scheduleBlock);
  } else {
    html = scheduleBlock + html;
  }
  html = html.replace('$(".todaysSchedule").html(\'0\');', `$(".todaysSchedule").html('${list.length}');`);
  return html;
}

function buildTodayCheckinsHtml() {
  if (!state.checkins.length) {
    return `<div class="ui-empty-state"><div class="ui-empty-state-title">No patients checked in</div><p class="ui-empty-state-desc">Check in arriving patients from Scheduled Appointments or Patient Search.</p></div>`;
  }
  const items = state.checkins.map((c) => `
    <div class="ui-checkin-card" data-checkinid="${esc(c.checkInId)}" data-patientid="${esc(c.patientId)}">
      <div class="ui-checkin-top">
        <a href="/patient/detail?patientid=${encodeURIComponent(c.patientId)}" class="ui-sched-name">${esc(c.patientName)}</a>
        <span class="ui-checkin-time tabular-nums"><i class="far fa-clock" aria-hidden="true"></i> ${esc(c.time)}</span>
      </div>
      <div class="ui-checkin-bottom">
        <span class="ui-checkin-mobile tabular-nums">${esc(c.mobile || '')}</span>
        <div class="ui-sched-actions">
          <a href="/dental/consultation?patientid=${encodeURIComponent(c.patientId)}" class="btn btn-primary ui-sched-btn">Consult</a>
          <button type="button" class="btn btn-outline-danger ui-sched-btn" hx-get="/home/patientcheckout?patientCheckInID=${encodeURIComponent(c.checkInId)}" hx-swap="none" hx-on::after-request="if(window.htmx){htmx.ajax('GET','/home/todayappointments','#todayAppointment');htmx.ajax('GET','/home/todaycheckins','#todayCheckin');}if(window.refreshDashboardCounts)window.refreshDashboardCounts();if(window.uiNotify)window.uiNotify('Patient checked out');">Check Out</button>
        </div>
      </div>
    </div>`).join('');
  return `<div class="ui-checkin-list" aria-label="Checked-in patients">${items}</div>`;
}

function buildRecentActivityHtml() {
  const activePatients = state.patients.filter((p) => p.active !== false).slice(0, 12);
  if (!activePatients.length) {
    return `<div id="recentActivityTable" class="ui-empty-state"><div class="ui-empty-state-title">No patients registered yet</div><p class="ui-empty-state-desc">Add your first patient to start scheduling, charting, and billing on this device.</p><div class="ui-empty-state-actions"><a href="/home/search" class="btn btn-sm btn-primary">+ Quick Add Patient</a></div></div>`;
  }
  const rows = activePatients.map((p) => `
    <tr class="dashboardPatientDetail" data-url="/patient/detail?patientid=${encodeURIComponent(p.id)}">
      <td data-label="Patient" style="white-space: normal !important;">
        <div class="d-flex align-items-center justify-content-between" style="gap:8px;padding:2px 8px;">
          <div style="min-width:0;flex:1 1 auto;">
            <a href="/patient/detail?patientid=${encodeURIComponent(p.id)}" class="recentPatientName" style="padding-left:0;padding-bottom:2px;display:block;font-weight:600;">${esc(p.fullName)}</a>
            <div class="RecentPatientMobileNumber d-flex align-items-center" style="font-variant-numeric:tabular-nums;"><i class="fas fa-mobile-alt recentPatientMobileIcon" aria-hidden="true"></i><span class="pl-2">${esc(p.mobile)}</span></div>
          </div>
          <div class="flex-shrink-0">
            <div class="btn-toolbar" role="toolbar" aria-label="Quick actions for ${esc(p.fullName)}">
              <div class="btn-group m-0" role="group">
                <a class="dashboardCheckin text-center" href="javascript:void(0)" role="button" tabindex="0" aria-label="Check in ${esc(p.fullName)}" data-id="${esc(p.id)}" title="Check In" style="cursor:pointer;">
                  <img class="IconButtons" src="/Content/images/svg/checkin.svg" alt="" aria-hidden="true">
                </a>
                <a class="dashboardConsultation text-center" href="/dental/consultation?patientid=${encodeURIComponent(p.id)}" aria-label="Start consultation for ${esc(p.fullName)}" title="Start Consultation" data-url="/dental/consultation?patientid=${encodeURIComponent(p.id)}" style="cursor:pointer;">
                  <img class="IconButtons" src="/Content/images/svg/consultation.svg" alt="" aria-hidden="true">
                </a>
                <a class="dashboardAppointment text-center" href="javascript:void(0)" role="button" tabindex="0" aria-label="Book appointment for ${esc(p.fullName)}" data-url="${esc(p.fullName)}" data-id="${esc(p.id)}" title="Book Appointment" style="cursor:pointer;">
                  <img class="IconButtons" src="/Content/images/svg/calendar.svg" alt="" aria-hidden="true">
                </a>
              </div>
            </div>
          </div>
        </div>
      </td>
    </tr>`).join('');
  return `<div id="recentActivityTable" style="overflow-x:hidden;"><table class="table mb-0"><tbody>${rows}</tbody></table></div>`;
}

function buildSearchPageHtml(readPage) {
  let page = readPage('search.html');
  const activePatients = state.patients.filter((p) => p.active !== false);
  const rows = activePatients.map((p, idx) => `
    <tr role="row" class="${idx % 2 === 0 ? 'odd' : 'even'}" data-patientid="${esc(p.id)}">
      <td data-label="File #" style="font-variant-numeric:tabular-nums;">${esc(p.fileNumber)}</td>
      <td data-label="Patient Name"><a href="/patient/detail?patientid=${encodeURIComponent(p.id)}" style="font-weight:600;">${esc(p.fullName)}</a></td>
      <td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(p.mobile)}</td>
      <td data-label="Email">${esc(p.email || '—')}</td>
      <td data-label="Location">${esc(p.locationName)}</td>
      <td data-label="Added" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(p.addedDate))}</td>
      <td data-label="Actions">
        <a href="/patient/detail?patientid=${encodeURIComponent(p.id)}" class="btn btn-xs btn-outline-secondary">Profile</a>
        <a href="/dental/consultation?patientid=${encodeURIComponent(p.id)}" class="btn btn-xs btn-primary ml-1">Consult</a>
      </td>
    </tr>`).join('');
  const liveTable = `<div id="livePatientsFallback" class="mt-3"><div class="table-responsive" tabindex="0"><table class="table table-hover table-sm ui-responsive-cards" id="livePatientsTable"><thead><tr><th>File #</th><th>Patient Name</th><th>Mobile</th><th>Email</th><th>Location</th><th>Added</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  if (page.includes('<div id="showDeactivate"></div>')) {
    page = page.replace('<div id="showDeactivate"></div>', `<div id="showDeactivate"></div>${liveTable}`);
  }
  return page;
}

function buildDeactivatedPatientsHtml() {
  const inactive = state.patients.filter((p) => p.active === false);
  if (!inactive.length) {
    return `<div class="card p-3 mt-2"><p class="mb-0" style="color:var(--ui-muted);">No deactivated patients found.</p></div>`;
  }
  const rows = inactive.map((p) => `
    <tr>
      <td data-label="File #" style="font-variant-numeric:tabular-nums;">${esc(p.fileNumber)}</td>
      <td data-label="Name"><a href="/patient/detail?patientid=${encodeURIComponent(p.id)}">${esc(p.fullName)}</a></td>
      <td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(p.mobile)}</td>
      <td data-label="Location">${esc(p.locationName)}</td>
      <td data-label="Action">
        <button type="button" class="btn btn-xs btn-primary" hx-post="/patient/activate" hx-vals='${esc(JSON.stringify({ patientId: p.id }))}' hx-swap="none" hx-on::after-request="if(window.htmx)htmx.ajax('GET','/home/getdeativatepatients','#showDeactivate');if(window.uiNotify)window.uiNotify('Patient reactivated');">Reactivate</button>
      </td>
    </tr>`).join('');
  return `<div class="card p-3 mt-2"><h2 class="h6 mb-2">Deactivated Patients (${inactive.length})</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>File #</th><th>Name</th><th>Mobile</th><th>Location</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function buildAppointmentListPage(isPartial, readPage) {
  const rows = state.appointments.map((a) => `
    <tr data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}">
      <td data-label="Date &amp; Time" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatDisplayDate(a.date))}</strong><br><span class="text-muted">${esc(a.time)} (${esc(a.duration)}m)</span></td>
      <td data-label="Patient"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" style="font-weight:600;">${esc(a.title)}</a><br><small class="text-muted" style="font-variant-numeric:tabular-nums;">${esc(a.mobile)}</small></td>
      <td data-label="Doctor">${esc(a.doctorName)}</td>
      <td data-label="Location">${esc(a.locationName)}</td>
      <td data-label="Treatment">${esc(a.treatment || 'Consultation')}</td>
      <td data-label="Status">${apptStatusChip(a.status)}</td>
      <td data-label="Action" style="white-space:nowrap;">
        <a href="/dental/consultation?patientid=${encodeURIComponent(a.patientId)}" class="btn btn-sm btn-primary">Start</a>
        <button type="button" class="btn btn-sm btn-outline-danger ml-1" hx-post="/calendar/deleteevent" hx-vals='${esc(JSON.stringify({ EventID: a.id }))}' hx-swap="none" hx-on::after-request="if(window.htmx)htmx.ajax('GET','/home/appointmentlist?partial=true','#AppointmentList');if(window.uiNotify)window.uiNotify('Appointment cancelled');">Cancel</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="7" data-label="Appointments" class="text-center text-muted py-4">No appointments scheduled. Click + Book Appointment to add one.</td></tr>';

  const table = `<div class="card p-3">
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h2 class="h5 m-0">Appointments (${state.appointments.length})</h2>
      <button type="button" class="btn btn-sm btn-primary" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook()">+ Book Appointment</button>
    </div>
    <div class="table-responsive" tabindex="0">
      <table class="table table-hover mb-0 ui-responsive-cards" id="AppointmentListTable">
        <thead><tr><th>Date &amp; Time</th><th>Patient</th><th>Doctor</th><th>Location</th><th>Treatment</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </div>`;

  if (isPartial) return table;
  const page = readPage('appointment_list.html');
  if (page.includes('<div id="AppointmentList">')) {
    return page.replace(/<div id="AppointmentList"[^>]*>[\s\S]*?<\/div>/, `<div id="AppointmentList">${table}</div>`);
  }
  return page;
}

function buildNoPatientSelectedHtml(contextLabel = 'patient chart') {
  const noPatientsYet = state.patients.length === 0;
  const title = noPatientsYet ? 'No patients registered yet' : 'No patient selected';
  const desc = noPatientsYet
    ? `Your local clinic store has 0 patients. Register a patient first before opening ${esc(contextLabel)}.`
    : `Select a patient from Patient Search or register a new patient before opening ${esc(contextLabel)}.`;
  return `<div class="ui-empty-state" role="status">
    <p class="ui-empty-state-title">${esc(title)}</p>
    <p class="ui-empty-state-desc">${esc(desc)}</p>
    <div class="ui-empty-state-actions">
      <a href="/home/search" class="btn btn-sm btn-primary">Open Patient Search</a>
      <a href="/home/index#quickAdd" class="btn btn-sm btn-outline-secondary">Register First Patient</a>
    </div>
  </div>`;
}

function buildPatientTimelineHtml(patientId, mode = 'all') {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('patient timeline');
  const items = [];

  if (mode !== 'sms') {
    for (const a of state.appointments.filter((x) => x.patientId === p.id)) {
      items.push({
        cls: 'appointmentlist1 PDCard',
        date: formatDisplayDate(a.date),
        badgeColor: 'var(--ui-teal)',
        icon: 'far fa-calendar-check',
        title: 'Scheduled Appointment',
        chip: a.time,
        chipClass: 'ui-chip-mint',
        lines: [
          ['Doctor', a.doctorName],
          ['Location', a.locationName],
          ['Purpose', a.treatment || 'Consultation'],
          ['Status', a.status || 'Confirmed']
        ]
      });
    }

    const conds = state.dentalConditions.filter((c) => c.patientId === p.id);
    const procs = state.dentalProcedures.filter((pr) => pr.patientId === p.id);
    for (const pr of procs) {
      items.push({
        cls: 'procedurelist1 PDCard',
        date: formatDisplayDate(p.addedDate),
        badgeColor: 'var(--ui-teal)',
        icon: 'fas fa-stethoscope',
        title: pr.name,
        chip: formatINR(pr.total),
        chipClass: 'ui-chip-ok',
        lines: [
          ['Tooth', `#${pr.teeth}`],
          ['Notes', pr.notes || 'Recorded in chairside chart'],
          ['Doctor', state.doctor.name]
        ]
      });
    }
    for (const c of conds) {
      items.push({
        cls: 'procedurelist1 PDCard',
        date: formatDisplayDate(c.date),
        badgeColor: 'var(--ui-danger)',
        icon: 'fas fa-medkit',
        title: `Dental Finding: ${c.conditionName}`,
        chip: `Tooth #${c.teeth}`,
        chipClass: 'ui-chip-mint',
        lines: [
          ['Condition', c.conditionName],
          ['Affected Teeth', c.teeth],
          ['Recorded By', state.doctor.name]
        ]
      });
    }

    for (const n of state.notes.filter((x) => x.patientId === p.id)) {
      items.push({
        cls: 'notelist1 PDCard',
        date: formatDisplayDate(n.date),
        badgeColor: 'var(--ui-teal)',
        icon: 'far fa-sticky-note',
        title: 'Clinical Note',
        chip: 'Note',
        chipClass: 'ui-chip-mint',
        lines: [['Note', n.note]]
      });
    }

    for (const b of (state.patientBills[p.id] || [])) {
      items.push({
        cls: 'billingList1 PDCard',
        date: formatDisplayDate(b.date),
        badgeColor: 'var(--ui-ok)',
        icon: 'fas fa-file-alt',
        title: `Invoice #INV-${b.id}`,
        chip: b.balance > 0 ? `Due: ${formatINR(b.balance)}` : `Paid: ${formatINR(b.paid)}`,
        chipClass: b.balance > 0 ? 'ui-chip-mint' : 'ui-chip-ok',
        lines: [
          ['Bill Item', b.title],
          ['Amount', formatINR(b.amount)],
          ['Mode of Payment', b.mode || 'UPI / GPay']
        ]
      });
    }
  }

  const comms = state.communicationsList.filter(
    (c) => c.patientId === p.id || (p.mobile && String(c.recipient || '').includes(p.mobile))
  );
  for (const c of comms) {
    items.push({
      cls: 'PatientComm1 SMSDetail1 PDCard',
      date: c.date,
      badgeColor: 'var(--ui-teal)',
      icon: 'fas fa-comments',
      title: `Patient Communication (${c.type || 'SMS'})`,
      chip: c.status || 'Delivered',
      chipClass: 'ui-chip-mint',
      lines: [
        ['Message', c.message],
        ['Recipient', c.recipient]
      ]
    });
  }

  if (!items.length) {
    return `<div class="card p-4 text-center" style="color:var(--ui-muted);font-size:14px;">
      <p class="mb-2">No ${mode === 'sms' ? 'SMS messages' : 'timeline records'} recorded yet for <strong>${esc(p.fullName)}</strong>.</p>
      <a href="/dental/consultation?patientid=${encodeURIComponent(p.id)}" class="btn btn-sm btn-primary">Start Dental Consultation</a>
    </div>`;
  }

  const liHtml = items.map((it) => `
    <li class="${esc(it.cls)}" style="position:relative;margin-bottom:var(--ui-s5,20px);">
      <div class="timeline-date" style="font-variant-numeric:tabular-nums;">${esc(it.date)}</div>
      <div class="timeline-badge" style="border-color:${esc(it.badgeColor)};color:${esc(it.badgeColor)};">
        <i class="${esc(it.icon)}" style="font-size:15px;" aria-hidden="true"></i>
      </div>
      <div class="timeline-panel card">
        <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex justify-content-between align-items-center">
          <span class="timeline-title">${esc(it.title)}</span>
          <span class="badge ui-chip ${esc(it.chipClass)}" style="font-variant-numeric:tabular-nums;">${esc(it.chip)}</span>
        </div>
        <div class="card-body p-3">
          ${it.lines.map(([k, v]) => `<div style="font-size:14px;color:var(--ui-ink-secondary);margin-top:4px;"><strong>${esc(k)}:</strong> ${esc(v)}</div>`).join('')}
        </div>
      </div>
    </li>`).join('');

  return `<ul class="timeline" style="list-style:none;padding-left:var(--ui-s6,32px);position:relative;">${liHtml}</ul>`;
}

function buildPatientTableViewHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('patient table view');
  const rows = [];
  for (const a of state.appointments.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr><td data-label="Date">${esc(formatDisplayDate(a.date))} ${esc(a.time)}</td><td data-label="Category">Appointment</td><td data-label="Details">${esc(a.treatment || 'Consultation')}</td><td data-label="Status / Amount">${apptStatusChip(a.status)}</td></tr>`);
  }
  for (const pr of state.dentalProcedures.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr><td data-label="Date">${esc(formatDisplayDate(p.addedDate))}</td><td data-label="Category">Procedure</td><td data-label="Details">Tooth #${esc(pr.teeth)} — ${esc(pr.name)}</td><td data-label="Status / Amount">${esc(formatINR(pr.total))}</td></tr>`);
  }
  for (const b of (state.patientBills[p.id] || [])) {
    rows.push(`<tr><td data-label="Date">${esc(formatDisplayDate(b.date))}</td><td data-label="Category">Invoice</td><td data-label="Details">${esc(b.title)}</td><td data-label="Status / Amount">${esc(formatINR(b.amount))} (${b.balance > 0 ? 'Due ' + esc(formatINR(b.balance)) : 'Paid'})</td></tr>`);
  }
  for (const n of state.notes.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr><td data-label="Date">${esc(formatDisplayDate(n.date))}</td><td data-label="Category">Clinical Note</td><td data-label="Details">${esc(n.note)}</td><td data-label="Status / Amount">Saved</td></tr>`);
  }
  if (!rows.length) {
    return `<div class="card p-4 text-center" style="color:var(--ui-muted);">No records available for ${esc(p.fullName)}.</div>`;
  }
  return `<div class="card p-3"><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Details</th><th>Status / Amount</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
}

function buildPatientBillingHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return `<div class="ui-empty-note" style="padding:10px 12px;border-radius:8px;font-size:13px;">No patient selected.</div>`;
  const bills = state.patientBills[p.id] || [];
  const pending = getPatientPendingAmount(p.id);
  if (!bills.length) {
    return `<div class="ui-empty-note" style="background-color:var(--ui-surface-subtle) !important;color:var(--ui-ink-secondary) !important;width:100%;margin:0 0 12px 0;padding:12px 16px;border-radius:8px;font-size:14px;">
      <span>No billing records found for ${esc(p.fullName)}.</span>
    </div>`;
  }
  const items = bills.slice(0, 5).map((b) => `
    <div style="padding:8px 0;border-bottom:1px solid var(--ui-line);display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
      <div>
        <div style="font-weight:600;font-size:13px;color:var(--ui-ink);">${esc(b.title)}</div>
        <div style="font-size:12px;color:var(--ui-muted);font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(b.date))} · ${esc(b.mode || 'UPI')}</div>
      </div>
      <div class="text-right" style="font-variant-numeric:tabular-nums;white-space:nowrap;">
        <div style="font-weight:600;font-size:13px;">${esc(formatINR(b.amount))}</div>
        <span style="font-size:12px;color:${b.balance > 0 ? 'var(--ui-danger)' : 'var(--ui-ok)'};">${b.balance > 0 ? 'Due ' + esc(formatINR(b.balance)) : 'Paid'}</span>
      </div>
    </div>`).join('');
  return `<div style="padding:4px 0;">
    ${pending > 0 ? `<div style="padding:6px 10px;border-radius:6px;background:var(--ui-saffron-soft);color:var(--ui-saffron-ink);font-size:12px;font-weight:600;margin-bottom:8px;font-variant-numeric:tabular-nums;">Pending Balance: ${esc(formatINR(pending))}</div>` : ''}
    ${items}
  </div>`;
}

function buildPatientAccordionsHtml(patientId, section = 'all') {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('patient details');
  const conditions = state.patientConditions[p.id] || [];
  const genderLabel = String(p.gender) === '2' ? 'Female' : 'Male';

  const condListHtml = conditions.length
    ? conditions.map((c) => {
      const style = ALERT_BADGE[String(c.alertLevel || 'medium').toLowerCase()] || ALERT_BADGE.medium;
      return `<div class="col-12 mb-2"><div style="${style}padding:8px 10px;border-radius:8px;font-size:13px;">
        <strong>${esc(c.name)}</strong> <span style="font-size:12px;font-weight:600;">(${esc(c.alertLevel || 'Alert')})</span>
        ${c.flag ? `<div style="font-size:12px;margin-top:2px;">${esc(c.flag)}</div>` : ''}
      </div></div>`;
    }).join('')
    : `<div class="ui-empty-note" style="background-color:var(--ui-surface-subtle) !important;color:var(--ui-ink-secondary) !important;width:100%;padding:10px 12px;border-radius:8px;font-size:13px;">No medical conditions recorded</div>`;

  const personalBody = `<div id="personalDetail" style="font-size:13px;">
    <div class="row py-1"><div class="col-5 text-muted">Title:</div><div class="col-7"><span id="title">${esc(p.title || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">First Name:</div><div class="col-7"><span id="firstname">${esc(p.firstName || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Last Name:</div><div class="col-7"><span id="lastname">${esc(p.lastName || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Gender:</div><div class="col-7"><span id="gender">${esc(genderLabel)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Date Of Birth:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="dob1">${esc(p.dob || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Marital Status:</div><div class="col-7"><span id="maritalStatus">${esc(p.maritalStatus || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">No. Of Children:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="nochildren">${esc(String(p.children ?? 0))}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Patient Added:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="patientAdded">${esc(formatDisplayDate(p.addedDate))}</span></div></div>
    <input type="hidden" name="patientID" value="${esc(p.id)}">
  </div>`;

  const contactBody = `<div id="contactDetail" style="font-size:13px;">
    <div class="row py-1"><div class="col-5 text-muted">Mobile:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="CellPhone">${esc(p.mobile)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Email:</div><div class="col-7"><span id="email">${esc(p.email || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Phone:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="ph1">${esc(p.phone || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Address:</div><div class="col-7"><span id="address1">${esc(p.address1 || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">City / State:</div><div class="col-7"><span id="city">${esc([p.city, p.state].filter(Boolean).join(', ') || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Country:</div><div class="col-7"><span id="country">${esc(p.country || 'India')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Zip:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="zip">${esc(p.zip || '--')}</span></div></div>
  </div>`;

  const otherBody = `<div id="otherInfo" style="font-size:13px;">
    <div class="row py-1"><div class="col-5 text-muted">File Number:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="fname">${esc(p.fileNumber)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Clinic Location:</div><div class="col-7"><span id="location">${esc(p.locationName)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Group:</div><div class="col-7"><span id="group">${esc(p.group || 'Regular Patients')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Note:</div><div class="col-7"><span id="Patientnote">${esc(p.note || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Referred By:</div><div class="col-7"><span id="referredBy">${esc(p.referredBy || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Status:</div><div class="col-7">${p.active === false ? '<span class="ui-status ui-status-cancelled">Deactivated</span>' : '<span class="ui-status ui-status-confirmed">Active</span>'}</div></div>
  </div>`;

  if (section === 'personal') return personalBody;
  if (section === 'contact') return contactBody;
  if (section === 'other') return otherBody;

  const condOptions = state.medicalConditionsMaster
    .map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.alertLevel)})</option>`).join('');

  return `
  <div class="card mr-0 mb-2">
    <div id="PatientMedicalConditionAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientMedicalConditionDiv" aria-expanded="true" aria-controls="PatientMedicalConditionDiv">
        <div class="cardHeadingText d-inline">Medical Conditions</div>
        <i class="fas fa-angle-up d-inline pull-right p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientMedicalConditionDiv" class="collapse show pt-2 pb-2 pr-3 pl-3">
        <div id="MedicalCondition">
          <div id="medicalConditionList" class="row mx-0">${condListHtml}</div>
          <form class="mt-2 d-flex" style="gap:6px;" hx-get="/patient/addpatientmedicalconditionspk" hx-swap="none" hx-on::after-request="if(window.htmx)htmx.ajax('GET','/patient/getpatientinformation?patientID=${encodeURIComponent(p.id)}','#PatientDetailsAccordions');if(window.uiNotify)window.uiNotify('Medical condition saved');">
            <input type="hidden" name="PatientID" value="${esc(p.id)}">
            <select name="medicalConditionList" class="form-control form-control-sm" aria-label="Add medical condition">${condOptions}</select>
            <button type="submit" class="btn btn-xs btn-primary">Add</button>
          </form>
        </div>
      </div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientPersonalDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientPersonalDetailDiv" aria-expanded="true" aria-controls="PatientPersonalDetailDiv">
        <div class="cardHeadingText d-inline">Personal Details</div>
        <i class="fas fa-angle-down d-inline pull-right p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientPersonalDetailDiv" class="collapse show pt-2 pb-2 pr-3 pl-3">${personalBody}</div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientContactDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientContactDetailDiv" aria-expanded="false" aria-controls="PatientContactDetailDiv">
        <div class="cardHeadingText d-inline">Contact Details</div>
        <i class="fas fa-angle-down d-inline pull-right p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientContactDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">${contactBody}</div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientOtherDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientOtherDetailDiv" aria-expanded="false" aria-controls="PatientOtherDetailDiv">
        <div class="cardHeadingText d-inline">Other Information</div>
        <i class="fas fa-angle-down d-inline pull-right p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientOtherDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">${otherBody}</div>
    </div>
  </div>

  <div class="card mr-0">
    <div id="PatientconsentDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientconsentDetailDiv" aria-expanded="false" aria-controls="PatientconsentDetailDiv">
        <div class="cardHeadingText d-inline">Consents</div>
        <i class="fas fa-angle-down d-inline pull-right p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientconsentDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">
        <div style="font-size:13px;color:var(--ui-muted);">Available clinic templates: ${state.consentsList.length} (General, RCT, Ortho, Surgical).</div>
      </div>
    </div>
  </div>`;
}

function stripSamplePatientLiterals(html, p) {
  const safeId = esc(p ? p.id : '');
  const safeName = esc(p ? p.fullName : 'No Patient Selected');
  const safeFirst = esc(p ? p.firstName : '');
  const safeMobile = esc(p ? p.mobile : '');
  const safeFile = esc(p ? p.fileNumber : '');
  return String(html || '')
    .replace(/Ms\.\s+Yalini\s*-\s*\d+/gi, p ? `${safeName} - #${safeFile}` : safeName)
    .replace(/Ms\.\s+Yalini/gi, safeName)
    .replace(/Yalini/gi, safeFirst)
    .replace(/7548801024/g, safeMobile)
    .replace(/\b2223997\b/g, safeId)
    .replace(/\b223997\b/g, safeFile)
    .replace(/\b7241\b/g, safeFile);
}

function customizePatientPage(html, patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  let out = String(html || '');

  if (!p) {
    const emptyMain = `<main id="main-content" role="main" class="content-wrapper">
      <div class="container-fluid py-4">
        <div class="mb-3"><h1 class="ui-page-title h4 m-0">Patient Workspace</h1></div>
        ${buildNoPatientSelectedHtml('this patient chart')}
      </div>
    </main>`;
    out = out.replace(/<main\b[^>]*id="main-content"[^>]*>[\s\S]*?<\/main>/i, emptyMain);
    out = out.replace(/<script\b[^>]*>(?:(?!(?:<\/script>))[\s\S])*<\/script>/gi, (tag) => (
      /(?:GetTimelineView|GetPatientInformation|GetConditions|GetConsultationHistory|2223997|Yalini)/.test(tag) ? '' : tag
    ));
    return stripSamplePatientLiterals(out, null);
  }

  const avatarChar = encodeURIComponent(p.avatar || (p.firstName || 'P')[0].toUpperCase());

  out = out.replace(
    /<span id="PatientFirstName">[^<]*<\/span>\s*<span id="PatientLastName">[^<]*<\/span>\s*<span id="PatientFileNumber"([^>]*)>[^<]*<\/span>/i,
    `<span id="PatientFirstName">${esc(p.title)} ${esc(p.firstName)}${p.lastName ? ' ' : ''}</span><span id="PatientLastName">${esc(p.lastName || '')} </span><span id="PatientFileNumber"$1>- #${esc(p.fileNumber)}</span>`
  );
  out = out.replace(/%3EY%3C%2Ftext%3E/g, `%3E${avatarChar}%3C%2Ftext%3E`);
  out = out.replace(/value="\d{7}\.?"/g, `value="${esc(p.id)}"`);
  out = out.replace(/(Patient Added On:\s*(?:<\/span>\s*<span[^>]*>)?\s*)22 Oct 2026/gi, `$1${esc(formatDisplayDate(p.addedDate))}`);
  return stripSamplePatientLiterals(out, p);
}

function buildDentalConditionsHtml(patientId) {
  const pid = resolvePatientId(patientId);
  if (!pid || !findPatient(pid)) {
    return '<div class="text-muted small mt-2">Select a patient to chart dental conditions.</div>';
  }
  const list = state.dentalConditions.filter((c) => c.patientId === pid);
  if (!list.length) {
    return '<div class="text-muted small mt-2">No dental conditions charted for this patient yet.</div>';
  }
  const rows = list.map((c) => `<tr><td data-label="Tooth Number" style="font-variant-numeric:tabular-nums;">Tooth #${esc(c.teeth)}</td><td data-label="Dental Condition"><span class="badge badge-info">${esc(c.conditionName)}</span></td><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(c.date))}</td></tr>`).join('');
  return `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mt-2 mb-0 ui-responsive-cards"><thead><tr><th>Tooth Number</th><th>Dental Condition</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function buildProceduresHtml(patientId) {
  const pid = resolvePatientId(patientId);
  if (!pid || !findPatient(pid)) return buildNoPatientSelectedHtml('dental procedures');
  const list = state.dentalProcedures.filter((p) => p.patientId === pid);
  const rows = list.map((p) => `<tr><td data-label="Tooth" style="font-variant-numeric:tabular-nums;">${esc(p.teeth)}</td><td data-label="Procedure"><strong>${esc(p.name)}</strong></td><td data-label="Cost" style="font-variant-numeric:tabular-nums;">${esc(formatINR(p.cost))}</td><td data-label="Discount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(p.discount || 0))}</td><td data-label="Total" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatINR(p.total))}</strong></td><td data-label="Notes">${esc(p.notes || '')}</td></tr>`).join('')
    || '<tr><td colspan="6" data-label="Procedures" class="text-center text-muted">No procedures added for this patient</td></tr>';
  return `<div class="card p-3">
    <div class="d-flex justify-content-between align-items-center mb-3"><h2 class="h5 m-0">Dental Procedures</h2></div>
    <form class="form-row mb-3" hx-post="/dental/addprocedure" hx-swap="none" hx-on::after-request="if(window.htmx)htmx.ajax('GET','/dental/procedures?patientid=${encodeURIComponent(pid)}','#section2');if(window.uiNotify)window.uiNotify('Procedure added');">
      <input type="hidden" name="patientId" value="${esc(pid)}">
      <div class="col-md-2"><input name="teeth" id="procTooth" class="form-control" value="16" placeholder="Tooth #" aria-label="Tooth Number"></div>
      <div class="col-md-5"><input name="name" id="procName" class="form-control" placeholder="Procedure name" value="Composite Filling" aria-label="Procedure Name"></div>
      <div class="col-md-3"><input name="cost" id="procCost" type="number" class="form-control" value="1500" placeholder="Cost (₹)" aria-label="Procedure Cost"></div>
      <div class="col-md-2"><button type="submit" class="btn btn-primary btn-block">Add</button></div>
    </form>
    <div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards"><thead><tr><th>Tooth</th><th>Procedure</th><th>Cost</th><th>Discount</th><th>Total</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function buildPrescriptionsHtml(patientId) {
  const pid = resolvePatientId(patientId);
  if (!pid || !findPatient(pid)) return buildNoPatientSelectedHtml('prescriptions');
  const list = state.prescriptions.filter((r) => r.patientId === pid);
  const rows = list.map((r) => `<tr><td data-label="Medicine"><strong>${esc(r.medicine)}</strong></td><td data-label="Dosage" style="font-variant-numeric:tabular-nums;">${esc(r.dosage)}</td><td data-label="Duration">${esc(r.duration)}</td><td data-label="Instruction">${esc(r.instruction)}</td></tr>`).join('')
    || '<tr><td colspan="4" data-label="Prescriptions" class="text-center text-muted">No prescriptions recorded for this patient</td></tr>';
  return `<div class="card p-3">
    <h2 class="h5 mb-3">Prescriptions &amp; Remedies</h2>
    <form class="form-row mb-3" hx-post="/dental/addprescription" hx-swap="none" hx-on::after-request="if(window.htmx)htmx.ajax('GET','/dental/prescriptionremedies?patientid=${encodeURIComponent(pid)}','#section3');if(window.uiNotify)window.uiNotify('Prescription added');">
      <input type="hidden" name="patientId" value="${esc(pid)}">
      <div class="col-md-4"><input name="medicine" id="rxMed" class="form-control" placeholder="Medicine name" value="" required aria-label="Medicine"></div>
      <div class="col-md-2"><input name="dosage" id="rxDose" class="form-control" value="1-0-1" aria-label="Dosage"></div>
      <div class="col-md-2"><input name="duration" id="rxDur" class="form-control" value="5 Days" aria-label="Duration"></div>
      <div class="col-md-2"><input name="instruction" id="rxInst" class="form-control" value="After Food" aria-label="Instruction"></div>
      <div class="col-md-2"><button type="submit" class="btn btn-primary btn-block">Add Rx</button></div>
    </form>
    <div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards"><thead><tr><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instruction</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function buildBillingHtml(patientId) {
  const pid = resolvePatientId(patientId);
  if (!pid || !findPatient(pid)) return buildNoPatientSelectedHtml('consultation billing');
  const list = state.dentalProcedures.filter((p) => p.patientId === pid);
  const total = list.reduce((s, p) => s + (Number(p.total) || 0), 0);
  const rows = list.map((p) => `<tr data-cost="${esc(p.cost)}" data-total="${esc(p.total)}"><td data-label="Tooth" style="font-variant-numeric:tabular-nums;">${esc(p.teeth)}</td><td data-label="Procedure">${esc(p.name)}</td><td data-label="Cost" style="font-variant-numeric:tabular-nums;">${esc(formatINR(p.cost))}</td><td data-label="Discount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(p.discount || 0))}</td><td data-label="Net" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatINR(p.total))}</strong></td></tr>`).join('')
    || '<tr><td colspan="5" data-label="Billing" class="text-center text-muted">No billable procedures for this patient yet</td></tr>';
  return `<div class="card p-3">
    <div class="d-flex justify-content-between align-items-center mb-3"><h2 class="h5 m-0">Consultation Billing</h2><span class="badge badge-success" style="font-size:14px;font-variant-numeric:tabular-nums;">Total: ${esc(formatINR(total))}</span></div>
    <div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm ui-responsive-cards"><thead><tr><th>Tooth</th><th>Procedure</th><th>Cost</th><th>Discount</th><th>Net</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="text-right"><button type="button" class="btn btn-primary btn-sm" hx-post="/patient/savebill" hx-vals='${esc(JSON.stringify({ patientId: pid, title: 'Dental Consultation', amount: total, mode: 'UPI / GPay' }))}' hx-swap="none" hx-on::after-request="if(window.uiNotify)window.uiNotify('Invoice saved')">Generate Invoice</button></div>
  </div>`;
}

function buildPreviewAndPrintHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('consultation summary');
  const conds = state.dentalConditions.filter((x) => x.patientId === p.id);
  const procs = state.dentalProcedures.filter((x) => x.patientId === p.id);
  const rxs = state.prescriptions.filter((x) => x.patientId === p.id);
  const condHtml = conds.map((c) => `<li>Tooth #${esc(c.teeth)}: ${esc(c.conditionName)} (${esc(formatDisplayDate(c.date))})</li>`).join('') || '<li class="text-muted">None charted</li>';
  const procHtml = procs.map((x) => `<li>Tooth #${esc(x.teeth)}: ${esc(x.name)} (${esc(formatINR(x.total))})</li>`).join('') || '<li class="text-muted">None recorded</li>';
  const rxHtml = rxs.map((x) => `<li>${esc(x.medicine)} — ${esc(x.dosage)} × ${esc(x.duration)} (${esc(x.instruction)})</li>`).join('') || '<li class="text-muted">None prescribed</li>';
  return `<div class="card p-4">
    <div class="d-flex justify-content-between align-items-center border-bottom pb-2 mb-3">
      <div><h2 class="h5 m-0">Dr. Naveena Ramnath Dental Clinic</h2><small class="text-muted" style="font-variant-numeric:tabular-nums;">Patient: ${esc(p.fullName)} · File #${esc(p.fileNumber)} · ${esc(p.mobile)} · ${esc(p.locationName)}</small></div>
      <button type="button" class="btn btn-sm btn-primary" onclick="window.print()">Print Summary</button>
    </div>
    <h6>Clinical Findings</h6><ul>${condHtml}</ul>
    <h6>Procedures</h6><ul>${procHtml}</ul>
    <h6>Prescriptions</h6><ul>${rxHtml}</ul>
  </div>`;
}

function buildConsultationHistoryHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('consultation history');
  const procs = state.dentalProcedures.filter((x) => x.patientId === p.id);
  const notes = state.notes.filter((x) => x.patientId === p.id);
  if (!procs.length && !notes.length) {
    return `<div class="card p-4 text-center text-muted">No prior consultation history recorded for ${esc(p.fullName)}.</div>`;
  }
  const procRows = procs.map((x) => `<tr><td data-label="Date">${esc(formatDisplayDate(p.addedDate))}</td><td data-label="Tooth">Tooth #${esc(x.teeth)}</td><td data-label="Procedure">${esc(x.name)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(x.total))}</td><td data-label="Notes">${esc(x.notes || '')}</td></tr>`).join('');
  const noteRows = notes.map((n) => `<li class="list-group-item"><strong>${esc(formatDisplayDate(n.date))}:</strong> ${esc(n.note)}</li>`).join('');
  return `<div class="card p-3">
    <h2 class="h5 mb-3">Consultation History — ${esc(p.fullName)}</h2>
    ${procRows ? `<div class="table-responsive mb-3" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Tooth</th><th>Procedure</th><th>Amount</th><th>Notes</th></tr></thead><tbody>${procRows}</tbody></table></div>` : ''}
    ${noteRows ? `<h3 class="h6">Clinical Notes</h3><ul class="list-group list-group-flush">${noteRows}</ul>` : ''}
  </div>`;
}

const SETTINGS_SCHEMAS = {
  users: { title: 'Clinic Users & Practitioners', icon: 'fas fa-users-cog', list: () => state.users, cols: [['Name', 'name'], ['Role', 'role'], ['Email', 'email'], ['Mobile', 'mobile'], ['Status', 'status']] },
  locations: { title: 'Clinic Locations & Branches', icon: 'fas fa-map-marker-alt', list: () => state.locationsList, cols: [['Code', 'code'], ['Branch Name', 'name'], ['City', 'city'], ['Phone', 'phone'], ['Status', 'status']] },
  fees: { title: 'Consultation Fees Schedule', icon: 'fas fa-money-bill-wave', list: () => state.feesList, cols: [['Code', 'code'], ['Fee Name', 'name'], ['Amount', 'amount'], ['Tax', 'tax'], ['Status', 'status']] },
  timings: { title: 'Doctor Timings & Schedule', icon: 'fas fa-calendar-alt', list: () => state.appointmentTimingsList, cols: [['Day', 'day'], ['Morning', 'slot1'], ['Evening', 'slot2'], ['Slot', 'slotDuration'], ['Status', 'status']] },
  consents: { title: 'Clinical Consent Templates', icon: 'fas fa-file-signature', list: () => state.consentsList, cols: [['Code', 'code'], ['Title', 'title'], ['Languages', 'languages'], ['Version', 'version'], ['Status', 'status']] },
  groups: { title: 'Patient Groups & Categories', icon: 'fas fa-layer-group', list: () => state.groupsList, cols: [['Group', 'name'], ['Patients', 'count'], ['Discount', 'discount'], ['Status', 'status']] },
  procedures: { title: 'Procedures & Pricing Catalog', icon: 'fas fa-medkit', list: () => state.proceduresMasterList, cols: [['Code', 'code'], ['Procedure', 'name'], ['Category', 'category'], ['Cost', 'cost'], ['Status', 'status']] },
  medical: { title: 'Medical Conditions Master', icon: 'fas fa-notes-medical', list: () => state.medicalConditionsMaster, cols: [['Condition', 'name'], ['Alert', 'alertLevel'], ['Clinical Flag', 'flag'], ['Status', 'status']] },
  suppliers: { title: 'Suppliers & Dental Labs', icon: 'fas fa-truck-loading', list: () => state.suppliersList, cols: [['Supplier', 'name'], ['Contact', 'contactPerson'], ['Phone', 'phone'], ['City', 'city'], ['Category', 'category']] },
  remedies: { title: 'Prescription Remedies Formulary', icon: 'fas fa-prescription-bottle-alt', list: () => state.remediesMasterList, cols: [['Medicine', 'name'], ['Generic', 'generic'], ['Default Dosage', 'defaultDosage'], ['Category', 'category']] },
  packageremedies: { title: 'Package Remedies & Kits', icon: 'fas fa-boxes', list: () => state.packageRemediesList, cols: [['Kit Name', 'name'], ['Items', 'items'], ['Indications', 'indications']] },
  referral: { title: 'Specialist Referral Directory', icon: 'fas fa-user-md', list: () => state.referralsList, cols: [['Doctor', 'name'], ['Specialty', 'specialty'], ['Hospital', 'hospital'], ['Phone', 'phone']] }
};

function buildSettingsTableFragment(key) {
  const schema = SETTINGS_SCHEMAS[key] || SETTINGS_SCHEMAS.fees;
  const rows = schema.list();
  const thead = schema.cols.map(([h]) => `<th>${esc(h)}</th>`).join('') + '<th style="width:90px;">Action</th>';
  const tbody = rows.map((row, idx) => {
    const rowId = row.id !== undefined ? String(row.id) : String(idx);
    const cells = schema.cols.map(([h, f]) => `<td data-label="${esc(h)}">${esc(row[f] ?? '')}</td>`).join('');
    return `<tr>${cells}<td data-label="Action"><button type="button" class="btn btn-xs btn-outline-danger" hx-post="/settings/${encodeURIComponent(key)}/delete" hx-vals='${esc(JSON.stringify({ id: rowId }))}' hx-target="#settingsTableContainer" hx-swap="innerHTML" hx-on::after-request="if(window.uiNotify)window.uiNotify('Entry removed');">Delete</button></td></tr>`;
  }).join('') || `<tr><td colspan="${schema.cols.length + 1}" data-label="Settings" class="text-center text-muted">No entries configured yet.</td></tr>`;

  return `<div class="table-responsive" tabindex="0"><table class="table table-hover table-bordered mb-0 ui-responsive-cards"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`;
}

function renderSettingsSubPage(key, readPage) {
  const resolvedKey = SETTINGS_SCHEMAS[key] ? key : 'fees';
  const schema = SETTINGS_SCHEMAS[resolvedKey];
  const inputs = schema.cols.map(([label, field], i) => `
    <div class="col-md-${schema.cols.length <= 3 ? 4 : 3} mb-2">
      <label for="add_${esc(field)}" class="small text-muted mb-1">${esc(label)}</label>
      <input id="add_${esc(field)}" name="${esc(field)}" class="form-control form-control-sm" placeholder="${esc(label)}" ${i === 0 ? 'required' : ''}>
    </div>`).join('');

  const body = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom" style="gap:8px;">
      <h1 class="h4 m-0"><i class="${esc(schema.icon)} mr-2" style="color:var(--ui-teal);" aria-hidden="true"></i>${esc(schema.title)}</h1>
      <a href="/home/settings" class="btn btn-sm btn-outline-secondary">Back to Settings</a>
    </div>
    <form class="mb-3 p-3" style="background:var(--ui-surface-subtle);border-radius:8px;" hx-post="/settings/${encodeURIComponent(resolvedKey)}/add" hx-target="#settingsTableContainer" hx-swap="innerHTML" hx-on::after-request="this.reset();if(window.uiNotify)window.uiNotify('Entry added');">
      <div class="form-row align-items-end">
        ${inputs}
        <div class="col-md-2 mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Entry</button></div>
      </div>
    </form>
    <div id="settingsTableContainer">${buildSettingsTableFragment(resolvedKey)}</div>
  </div></div>`;

  return injectIntoSettingsShell(readPage, body, schema.title);
}

function buildPatientCommunicationFragment(patientId) {
  const isAll = !patientId || String(patientId).toLowerCase() === 'all';
  const pid = isAll ? '' : resolvePatientId(patientId);
  const p = pid ? findPatient(pid) : null;
  if (!isAll && !p) {
    return '<div class="text-muted small py-3 text-center">No patient selected for SMS logs.</div>';
  }
  const filtered = state.communicationsList.filter(
    (c) => isAll || (p && (c.patientId === p.id || (p.mobile && String(c.recipient || '').includes(p.mobile))))
  );
  const rows = filtered.map((c) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(c.date)}</td><td data-label="Type"><span class="badge badge-info">${esc(c.type)}</span></td><td data-label="Recipient">${esc(c.recipient)}</td><td data-label="Message">${esc(c.message)}</td><td data-label="Status"><span class="badge badge-success">${esc(c.status)}</span></td></tr>`).join('')
    || '<tr><td colspan="5" data-label="Communication" class="text-center text-muted">No messages logged yet.</td></tr>';
  return `<div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards" id="commLogsTable"><thead><tr><th>Date</th><th>Type</th><th>Recipient</th><th>Message</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function buildPatientCommunicationHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) {
    return `<div id="patientCommContainer"><h1 class="h4 mb-3">Patient Communication</h1>${buildNoPatientSelectedHtml('patient communication')}</div>`;
  }
  return `<div id="patientCommContainer">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;">
      <h1 class="h4 m-0">Patient Communication — ${esc(p.fullName)} (<span style="font-variant-numeric:tabular-nums;">${esc(p.mobile)}</span>)</h1>
      <a href="/patient/detail?patientid=${encodeURIComponent(p.id)}" class="btn btn-sm btn-outline-secondary">Back to Patient</a>
    </div>
    <form class="mb-4" hx-post="/patient/sendcommunication" hx-swap="none" hx-on::after-request="this.reset();if(window.htmx)htmx.ajax('GET','/patientconnect/smshistorydetail?patientid=${encodeURIComponent(p.id)}','#commLogsWrap');if(window.uiNotify)window.uiNotify('SMS logged locally');">
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <input type="hidden" name="name" value="${esc(p.fullName)}">
      <input type="hidden" name="mobile" value="${esc(p.mobile)}">
      <div class="input-group">
        <label for="commMessageInput" class="sr-only">SMS reminder message</label>
        <input id="commMessageInput" name="message" class="form-control" placeholder="Type SMS reminder..." required>
        <div class="input-group-append"><button class="btn btn-primary" type="submit">Send SMS</button></div>
      </div>
    </form>
    <div id="commLogsWrap">${buildPatientCommunicationFragment(p.id)}</div>
  </div>`;
}

function renderProfileSubPage(section, readPage) {
  const counts = getStateCounts();
  let title = 'Clinic Profile & Account';
  let content = '';

  if (section === 'usage') {
    title = 'Local Clinic Usage & Backup';
    const txRows = (state.walletTransactions || []).map((t) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(t.date)}</td><td data-label="Product">${esc(t.product)}</td><td data-label="Type">${esc(t.type)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(t.amount))}</td><td data-label="Status"><span class="badge badge-success">${esc(t.status)}</span></td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Wallet History" class="text-center text-muted">No wallet transactions yet.</td></tr>';
    content = `
      <div class="row mb-4" style="font-variant-numeric:tabular-nums;">
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Patients</div><div class="h4 m-0">${counts.patients}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Appointments</div><div class="h4 m-0">${counts.appointments}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Lab Orders</div><div class="h4 m-0">${counts.labOrders}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">SMS Wallet</div><div class="h4 m-0">${esc(formatINR(state.walletBalance || 0))}</div></div></div>
      </div>
      <div class="card p-3 mb-4">
        <h2 class="h6 mb-2">Local Data Backup &amp; Recovery</h2>
        <p class="small text-muted mb-3">All clinic records stay on this machine in local JSON storage. Export a backup snapshot anytime or reset to clean seed data.</p>
        <div class="d-flex flex-wrap" style="gap:8px;">
          <a href="/api/local-store" download="pulse-clinic-backup.json" class="btn btn-sm btn-primary">Download JSON Backup</a>
          <a href="/report/export.csv" download="patients-export.csv" class="btn btn-sm btn-outline-secondary">Export Patients CSV</a>
          <button type="button" class="btn btn-sm btn-outline-danger" hx-post="/api/local-store/reset" hx-confirm="Reset all local clinic data to default seed?" hx-swap="none" hx-on::after-request="if(window.uiNotify)window.uiNotify('Local clinic store reset to seed');">Reset Seed Data</button>
        </div>
      </div>
      <h2 class="h6 mb-2">SMS Wallet &amp; Credit History</h2>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Amount</th><th>Status</th></tr></thead><tbody>${txRows}</tbody></table></div>`;
  } else if (section === 'expenses') {
    title = 'Clinic Expenses Ledger';
    const totalExp = (state.expensesList || []).reduce((s, e) => s + Number(e.amount || 0), 0);
    const rows = (state.expensesList || []).map((e) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(e.date))}</td><td data-label="Category">${esc(e.category)}</td><td data-label="Vendor">${esc(e.vendor)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatINR(e.amount))}</strong></td><td data-label="Mode">${esc(e.mode)}</td><td data-label="Notes">${esc(e.notes || '')}</td></tr>`).join('')
      || '<tr><td colspan="6" data-label="Expenses" class="text-center text-muted">No expenses logged yet.</td></tr>';
    content = `
      <div class="mb-3"><span class="badge badge-info" style="font-size:14px;font-variant-numeric:tabular-nums;">Total Logged Expenses: ${esc(formatINR(totalExp))}</span></div>
      <form class="mb-3 p-3" style="background:var(--ui-surface-subtle);border-radius:8px;" hx-post="/expense/add" hx-target="#expenseTableWrap" hx-swap="innerHTML" hx-on::after-request="this.reset();if(window.uiNotify)window.uiNotify('Expense saved');">
        <div class="form-row align-items-end">
          <div class="col-md-3 mb-2"><label for="expCat" class="small text-muted mb-1">Category</label><input id="expCat" name="category" class="form-control form-control-sm" placeholder="Dental Consumables" required></div>
          <div class="col-md-3 mb-2"><label for="expVendor" class="small text-muted mb-1">Vendor</label><input id="expVendor" name="vendor" class="form-control form-control-sm" placeholder="Supplier name" required></div>
          <div class="col-md-2 mb-2"><label for="expAmt" class="small text-muted mb-1">Amount (₹)</label><input id="expAmt" name="amount" type="number" min="0" class="form-control form-control-sm" placeholder="1500" required></div>
          <div class="col-md-2 mb-2"><label for="expMode" class="small text-muted mb-1">Mode</label><select id="expMode" name="mode" class="form-control form-control-sm"><option>UPI</option><option>Cash</option><option>Bank Transfer</option></select></div>
          <div class="col-md-2 mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Expense</button></div>
        </div>
      </form>
      <div id="expenseTableWrap"><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  } else if (section === 'inventory') {
    title = 'Clinic Inventory & Stock';
    const rows = (state.inventoryList || []).map((it) => {
      const low = Number(it.stock) <= Number(it.reorderLevel || 5);
      return `<tr><td data-label="SKU" style="font-variant-numeric:tabular-nums;">${esc(it.sku)}</td><td data-label="Item"><strong>${esc(it.name)}</strong></td><td data-label="Category">${esc(it.category)}</td><td data-label="Available" style="font-variant-numeric:tabular-nums;">${esc(it.stock)} ${esc(it.unit || 'Units')}</td><td data-label="Status"><span class="ui-status ${low ? 'ui-status-waiting' : 'ui-status-confirmed'}">${low ? 'Low Stock' : 'In Stock'}</span></td></tr>`;
    }).join('') || '<tr><td colspan="5" data-label="Inventory" class="text-center text-muted">No inventory items recorded.</td></tr>';
    content = `
      <form class="mb-3 p-3" style="background:var(--ui-surface-subtle);border-radius:8px;" hx-post="/inventory/add" hx-target="#inventoryTableWrap" hx-swap="innerHTML" hx-on::after-request="this.reset();if(window.uiNotify)window.uiNotify('Inventory item added');">
        <div class="form-row align-items-end">
          <div class="col-md-4 mb-2"><label for="invName" class="small text-muted mb-1">Item Name</label><input id="invName" name="name" class="form-control form-control-sm" placeholder="Composite Syringe" required></div>
          <div class="col-md-3 mb-2"><label for="invCat" class="small text-muted mb-1">Category</label><input id="invCat" name="category" class="form-control form-control-sm" placeholder="Restorative"></div>
          <div class="col-md-2 mb-2"><label for="invStock" class="small text-muted mb-1">Stock Qty</label><input id="invStock" name="stock" type="number" min="0" class="form-control form-control-sm" value="10" required></div>
          <div class="col-md-1 mb-2"><label for="invUnit" class="small text-muted mb-1">Unit</label><input id="invUnit" name="unit" class="form-control form-control-sm" value="Boxes"></div>
          <div class="col-md-2 mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Stock</button></div>
        </div>
      </form>
      <div id="inventoryTableWrap"><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Available</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  } else {
    title = 'Clinic Profile & Practitioners';
    const locs = state.doctor.locations.map((l) => `<li><strong>${esc(l.name)}</strong> (ID: ${esc(l.id)})</li>`).join('');
    content = `
      <div class="row">
        <div class="col-md-6 mb-3"><div class="card p-3 h-100">
          <h2 class="h6 mb-2">Lead Practitioner</h2>
          <p class="mb-1"><strong>${esc(state.doctor.name)}</strong></p>
          <p class="small text-muted mb-1">${esc(state.doctor.email)}</p>
          <p class="small text-muted mb-0">Mode: Local-First Clinical Workstation (Offline Ready)</p>
        </div></div>
        <div class="col-md-6 mb-3"><div class="card p-3 h-100">
          <h2 class="h6 mb-2">Active Clinic Branches</h2>
          <ul class="mb-0 pl-3">${locs}</ul>
        </div></div>
      </div>
      <div class="d-flex flex-wrap mt-2" style="gap:8px;">
        <a href="/home/usage" class="btn btn-sm btn-primary">Usage &amp; Local Backup</a>
        <a href="/home/expenses" class="btn btn-sm btn-outline-secondary">Expenses Ledger</a>
        <a href="/inventory/index" class="btn btn-sm btn-outline-secondary">Inventory</a>
        <a href="/home/settings" class="btn btn-sm btn-outline-secondary">Master Settings</a>
      </div>`;
  }

  const body = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom" style="gap:8px;">
      <h1 class="h4 m-0">${esc(title)}</h1>
      <a href="/home/profileview" class="btn btn-sm btn-outline-secondary">Back to Account</a>
    </div>
    ${content}
  </div></div>`;
  return injectIntoSettingsShell(readPage, body, title);
}

function buildReportModuleHtml(moduleName, readPartial) {
  const m = String(moduleName || 'patient').toLowerCase();
  if (m.includes('patient') && !m.includes('checkin')) {
    let html = readPartial('report_patient.html');
    html = html.replace(
      '<div class="cardHeadingText">Report Results</div>',
      '<div class="d-flex justify-content-between align-items-center"><div class="cardHeadingText">Report Results</div><a href="/report/export.csv" download="patients-report.csv" class="btn btn-xs btn-outline-secondary">Export CSV</a></div>'
    );
    html = html.replace('<div class="table-responsive">', '<div class="table-responsive" tabindex="0">');
    html = html.replace(
      '$("#GenerateReport").click(function (e) {',
      'Generatereport();\n        $("#GenerateReport").click(function (e) {'
    );
    return html;
  }

  if (m.includes('appointment') || m.includes('followup')) {
    const rows = state.appointments.map((a) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(a.date))}</td><td data-label="Time" style="font-variant-numeric:tabular-nums;">${esc(a.time)}</td><td data-label="Patient"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}">${esc(a.title)}</a></td><td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(a.mobile)}</td><td data-label="Branch">${esc(a.locationName)}</td><td data-label="Treatment">${esc(a.treatment || 'Consultation')}</td><td data-label="Status">${apptStatusChip(a.status)}</td></tr>`).join('')
      || '<tr><td colspan="7" data-label="Appointments" class="text-center text-muted">No appointments recorded.</td></tr>';
    return `<div class="card p-3">
      <div class="d-flex justify-content-between align-items-center mb-3"><h2 class="h5 m-0">Appointment Report (${state.appointments.length})</h2><a href="/report/export.csv?module=appointments" download="appointments-report.csv" class="btn btn-sm btn-outline-secondary">Export CSV</a></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Time</th><th>Patient</th><th>Mobile</th><th>Branch</th><th>Treatment</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('billing') || m.includes('financial') || m.includes('payment')) {
    const allBills = [];
    for (const [pid, bills] of Object.entries(state.patientBills || {})) {
      const p = findPatient(pid);
      for (const b of bills || []) {
        allBills.push({ ...b, patientId: pid, patientName: p ? p.fullName : pid });
      }
    }
    const totalAmt = allBills.reduce((s, b) => s + Number(b.amount || 0), 0);
    const totalPaid = allBills.reduce((s, b) => s + Number(b.paid || 0), 0);
    const totalDue = allBills.reduce((s, b) => s + Number(b.balance || 0), 0);
    const rows = allBills.map((b) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(b.date))}</td><td data-label="Patient"><a href="/patient/detail?patientid=${encodeURIComponent(b.patientId)}">${esc(b.patientName)}</a></td><td data-label="Description">${esc(b.title)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(b.amount))}</td><td data-label="Paid" style="font-variant-numeric:tabular-nums;">${esc(formatINR(b.paid))}</td><td data-label="Balance" style="font-variant-numeric:tabular-nums;">${esc(formatINR(b.balance))}</td><td data-label="Mode">${esc(b.mode || 'UPI')}</td></tr>`).join('')
      || '<tr><td colspan="7" data-label="Billing" class="text-center text-muted">No billing invoices found.</td></tr>';
    return `<div class="card p-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;">
        <h2 class="h5 m-0">Billing &amp; Financial Report (${allBills.length} Invoices)</h2>
        <div class="d-flex align-items-center" style="gap:8px;font-variant-numeric:tabular-nums;">
          <span class="badge badge-info">Billed: ${esc(formatINR(totalAmt))}</span>
          <span class="badge badge-success">Collected: ${esc(formatINR(totalPaid))}</span>
          <span class="badge badge-warning">Pending: ${esc(formatINR(totalDue))}</span>
          <a href="/report/export.csv?module=billing" download="billing-report.csv" class="btn btn-sm btn-outline-secondary">Export CSV</a>
        </div>
      </div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Patient</th><th>Description</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Mode</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('lab')) {
    const rows = state.labOrders.map((o) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(o.date))}</td><td data-label="Patient">${esc(o.patientName)}</td><td data-label="Lab">${esc(o.labName)}</td><td data-label="Order">${esc(o.title)}</td><td data-label="Status">${apptStatusChip(o.status)}</td><td data-label="Notes">${esc(o.message || '')}</td></tr>`).join('')
      || '<tr><td colspan="6" data-label="Lab Orders" class="text-center text-muted">No lab orders recorded.</td></tr>';
    return `<div class="card p-3">
      <div class="d-flex justify-content-between align-items-center mb-3"><h2 class="h5 m-0">Dental Lab Orders Report (${state.labOrders.length})</h2><a href="/report/export.csv?module=lab" download="lab-orders-report.csv" class="btn btn-sm btn-outline-secondary">Export CSV</a></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Patient</th><th>Lab</th><th>Order</th><th>Status</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('expense')) {
    const rows = (state.expensesList || []).map((e) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(e.date))}</td><td data-label="Category">${esc(e.category)}</td><td data-label="Vendor">${esc(e.vendor)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(e.amount))}</td><td data-label="Mode">${esc(e.mode)}</td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Expenses" class="text-center text-muted">No expenses logged yet.</td></tr>';
    return `<div class="card p-3"><h2 class="h5 mb-3">Clinic Expense Report</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  if (m.includes('inventory')) {
    const rows = (state.inventoryList || []).map((i) => `<tr><td data-label="SKU">${esc(i.sku)}</td><td data-label="Item">${esc(i.name)}</td><td data-label="Category">${esc(i.category)}</td><td data-label="Stock" style="font-variant-numeric:tabular-nums;">${esc(i.stock)} ${esc(i.unit || '')}</td><td data-label="Status">${esc(i.status)}</td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Inventory" class="text-center text-muted">No inventory items recorded.</td></tr>';
    return `<div class="card p-3"><h2 class="h5 mb-3">Inventory Stock Report</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Stock</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  if (m.includes('checkin')) {
    const rows = state.checkins.map((c) => `<tr><td data-label="Patient">${esc(c.patientName)}</td><td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(c.mobile)}</td><td data-label="Check-In Time" style="font-variant-numeric:tabular-nums;">${esc(c.time)}</td><td data-label="Doctor">${esc(c.doctorName)}</td></tr>`).join('')
      || '<tr><td colspan="4" data-label="Check-Ins" class="text-center text-muted">No active check-ins.</td></tr>';
    return `<div class="card p-3"><h2 class="h5 mb-3">Patient Check-In Report</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Patient</th><th>Mobile</th><th>Check-In Time</th><th>Doctor</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  // Consultation / Referral default summary
  const rows = state.dentalProcedures.map((pr) => {
    const p = findPatient(pr.patientId);
    return `<tr><td data-label="Patient">${esc(p ? p.fullName : pr.patientId)}</td><td data-label="Tooth" style="font-variant-numeric:tabular-nums;">#${esc(pr.teeth)}</td><td data-label="Procedure">${esc(pr.name)}</td><td data-label="Net Cost" style="font-variant-numeric:tabular-nums;">${esc(formatINR(pr.total))}</td><td data-label="Notes">${esc(pr.notes || '')}</td></tr>`;
  }).join('') || '<tr><td colspan="5" data-label="Procedures" class="text-center text-muted">No consultation procedures recorded.</td></tr>';
  return `<div class="card p-3"><h2 class="h5 mb-3">Clinical Consultation &amp; Procedures Report (${state.dentalProcedures.length})</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Patient</th><th>Tooth</th><th>Procedure</th><th>Net Cost</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function buildVideosListHtml(searchQuery = '') {
  const q = String(searchQuery || '').trim().toLowerCase();
  const list = (state.videos || []).filter((v) => !q || v.title.toLowerCase().includes(q) || v.category.toLowerCase().includes(q) || (v.summary || '').toLowerCase().includes(q));
  if (!list.length) {
    return `<div class="col-12"><div class="card p-4 text-center text-muted">No patient education topics matched "${esc(searchQuery)}".</div></div>`;
  }
  return list.map((v) => {
    const hasLink = Boolean(v.embedUrl && String(v.embedUrl).trim());
    return `<div class="col-lg-4 col-md-6 col-12 mb-3">
      <div class="card h-100 p-3 d-flex flex-column justify-content-between" data-video-id="${esc(v.id)}">
        <div>
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="badge ui-chip ui-chip-mint">${esc(v.category)}</span>
            <span class="small text-muted" style="font-variant-numeric:tabular-nums;">${esc(v.duration || '3:00')}</span>
          </div>
          <h3 class="h6 mb-2" style="color:var(--ui-ink);font-weight:600;">${esc(v.title)}</h3>
          <p class="small text-muted mb-3">${esc(v.summary || '')}</p>
        </div>
        <div class="d-flex justify-content-between align-items-center pt-2 border-top">
          <span class="small" style="color:${hasLink ? 'var(--ui-ok)' : 'var(--ui-ink-secondary)'};">${hasLink ? 'Embed link ready' : 'Local guide (add link when hosted)'}</span>
          <button type="button" class="btn btn-xs btn-outline-danger" hx-post="/home/videos/delete" hx-vals='${esc(JSON.stringify({ id: v.id }))}' hx-swap="none" hx-on::after-request="if(window.htmx)htmx.ajax('GET','/home/getvideos','#youtubevideo');if(window.uiNotify)window.uiNotify('Topic removed');">Remove</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

const SOCIAL_POSTERS = [
  { category: 'Dussehra', title: 'Dussehra', img: '/uploads/ImageCategories/Dussehra/Display/Dussehra.jpg' },
  { category: 'Independence Day', title: 'Happy Independence Day', img: '/uploads/ImageCategories/Independence Day/Display/IndependenceDay.jpg' },
  { category: 'Christmas', title: 'Christmas', img: '/uploads/ImageCategories/Christmas/Display/Christmas.png' },
  { category: 'Republic Day', title: 'Republic Day', img: '/uploads/ImageCategories/Republic Day/Display/RepublicDay.jpg' },
  { category: 'Holi', title: 'Holi', img: '/uploads/ImageCategories/Holi/Display/Holi.jpg' },
  { category: 'Shivratri', title: 'Shivratri', img: '/uploads/ImageCategories/Shivratri/Display/Shivratri.jpg' },
  { category: 'World Environment Day', title: 'World Environment Day', img: '/uploads/ImageCategories/World Environment Day/Display/EnvironmentDay.jpg' },
  { category: 'Ganesh Chathurthi', title: 'Ganesh Chaturthi', img: '/uploads/ImageCategories/Ganesh Chathurthi/Display/Ganesh.png' },
  { category: 'Akshay Tritiya', title: 'Akshay Tritiya', img: '/uploads/ImageCategories/Akshay Tritiya/Display/Diwali.png' },
  { category: 'Eid Mubarak', title: 'Eid Mubarak', img: '/uploads/ImageCategories/Eid Mubarak/Display/Eid mubark.png' },
  { category: 'Pongal', title: 'Pongal', img: '/uploads/ImageCategories/Pongal/Display/Pongal.jpg' },
  { category: 'Janmashtami', title: 'Janmashtami', img: '/uploads/ImageCategories/Janmashtami/Display/Janmashtami.jpg' },
  { category: 'Uttarayan', title: 'Uttarayan', img: '/uploads/ImageCategories/Uttarayan/Display/Uttarayan.jpg' },
  { category: 'Ugadi', title: 'Ugadi', img: '/uploads/ImageCategories/Ugadi/Display/Ugadi.jpg' },
  { category: 'Navratri', title: 'Navratri', img: '/uploads/ImageCategories/Navratri/Display/Navratri.jpg' },
  { category: 'Onam', title: 'Onam', img: '/uploads/ImageCategories/Onam/Display/Onam.jpg' },
  { category: 'World Health Day', title: 'World Health Day', img: '/uploads/ImageCategories/World Health Day/Display/WorldHealthDay.jpg' },
  { category: "Dentist's Day", title: "Happy Dentist's Day", img: "/uploads/ImageCategories/Dentist's Day/Display/Happy Dentist's Day.jpg" },
  { category: 'New Year', title: 'Happy New Year', img: '/uploads/ImageCategories/New Year/Display/HappyNewYear.jpg' },
  { category: 'Dental', title: 'Clean Dental Tips', img: '/uploads/ImageCategories/Dental/Display/Clean Dental Tips.jpg' },
  { category: 'Diwali', title: 'Happy Diwali', img: '/uploads/ImageCategories/Diwali/Display/Diwali-3.png' },
  { category: 'Dental', title: 'Modern Dental Care', img: '/uploads/ImageCategories/Dental/Display/Modern Dental Care.jpg' },
  { category: 'Dental', title: 'Simple Dental Health', img: '/uploads/ImageCategories/Dental/Display/Simple Dental Health.jpg' }
];

function buildSocialCardsHtml(filterName = '') {
  const q = String(filterName || '').trim().toLowerCase();
  const list = !q || q === 'all' || q === '0'
    ? SOCIAL_POSTERS
    : SOCIAL_POSTERS.filter((p) => p.category.toLowerCase().includes(q) || p.title.toLowerCase().includes(q));
  const items = list.length ? list : SOCIAL_POSTERS;
  return items.map((p) => `
    <div class="col-lg-3 col-md-4 col-sm-6 col-12 mb-3">
      <div class="card h-100">
        <img class="img-responsive" alt="${esc(p.title)} clinic poster" src="${esc(p.img)}" style="width:100%;height:auto;border-radius:10px 10px 0 0;">
        <div class="p-3 d-flex justify-content-between align-items-center">
          <div>
            <div style="font-weight:600;font-size:14px;color:var(--ui-ink);">${esc(p.title)}</div>
            <div style="font-size:12px;color:var(--ui-muted);">${esc(p.category)}</div>
          </div>
          <a href="${esc(p.img)}" download="${esc(p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}.svg" class="btn btn-xs btn-outline-secondary">Download</a>
        </div>
      </div>
    </div>`).join('');
}

function generateSocialImageSvg(title, category) {
  const cleanTitle = decodeURIComponent(String(title || 'Healthy Smiles, Every Day'))
    .replace(/\.(png|jpe?g|gif|svg)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  const cleanCat = decodeURIComponent(String(category || 'Dental Care')).trim();

  const teal = getTokenColor('--ui-teal', 'rgb(11, 100, 102)');
  const tealDark = getTokenColor('--ui-teal-dark', 'rgb(8, 81, 83)');
  const mint = getTokenColor('--ui-mint', 'rgb(224, 240, 238)');
  const mintSoft = getTokenColor('--ui-mint-soft', 'rgb(240, 247, 246)');
  const okColor = getTokenColor('--ui-ok', 'rgb(8, 94, 51)');
  const okSoft = getTokenColor('--ui-ok-soft', 'rgb(230, 244, 236)');
  const saffronSoft = getTokenColor('--ui-saffron-soft', 'rgb(253, 243, 223)');
  const saffronInk = getTokenColor('--ui-saffron-ink', 'rgb(133, 77, 14)');
  const saffronBorder = getTokenColor('--ui-saffron-border', 'rgb(243, 217, 164)');
  const tealBorder = getTokenColor('--ui-teal-border', 'rgb(183, 216, 213)');
  const onAccent = getTokenColor('--ui-on-accent', 'rgb(255, 255, 255)');
  const ink = getTokenColor('--ui-ink', 'rgb(18, 33, 31)');

  const palettes = [
    { bg: teal, accent: tealDark, pillBg: mint, pillInk: tealDark, soft: mintSoft },
    { bg: tealDark, accent: okColor, pillBg: okSoft, pillInk: okColor, soft: mint },
    { bg: ink, accent: teal, pillBg: saffronSoft, pillInk: saffronInk, soft: saffronBorder },
    { bg: teal, accent: ink, pillBg: mint, pillInk: teal, soft: tealBorder }
  ];
  let hash = 0;
  for (let i = 0; i < (cleanCat + cleanTitle).length; i++) {
    hash = ((hash << 5) - hash + (cleanCat + cleanTitle).charCodeAt(i)) | 0;
  }
  const pal = palettes[Math.abs(hash) % palettes.length];
  const words = cleanTitle.split(/\s+/).filter(Boolean);
  const titleLines = [];
  let line = '';
  for (const w of words) {
    if (!line) { line = w; }
    else if ((line + ' ' + w).length <= 26 && titleLines.length < 1) { line += ' ' + w; }
    else if (titleLines.length === 0) { titleLines.push(line); line = w; }
    else if ((line + ' ' + w).length <= 26) { line += ' ' + w; }
    else { line += '…'; break; }
  }
  if (line) titleLines.push(line);
  const titleFontSize = titleLines.length > 1 ? 26 : (cleanTitle.length > 22 ? 27 : 31);
  const titleY = titleLines.length > 1 ? 132 : 150;
  const subY = titleLines.length > 1 ? 204 : 190;
  const titleTspans = titleLines.map((ln, idx) => `<tspan x="36" dy="${idx === 0 ? 0 : 34}">${esc(ln)}</tspan>`).join('');
  const safeTitleAttr = esc(cleanTitle);
  const safeCat = esc(cleanCat.slice(0, 28).toUpperCase());

  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360" role="img" aria-label="${safeTitleAttr}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${pal.bg}"/>
      <stop offset="100%" stop-color="${pal.accent}"/>
    </linearGradient>
  </defs>
  <rect width="600" height="360" rx="16" fill="url(#g)"/>
  <circle cx="520" cy="70" r="92" fill="${onAccent}" fill-opacity="0.08"/>
  <circle cx="555" cy="295" r="120" fill="${onAccent}" fill-opacity="0.06"/>
  <rect x="36" y="34" width="230" height="30" rx="15" fill="${pal.pillBg}"/>
  <text x="52" y="54" fill="${pal.pillInk}" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" letter-spacing="0.8">${safeCat}</text>
  <text x="36" y="${titleY}" fill="${onAccent}" font-family="system-ui, -apple-system, sans-serif" font-size="${titleFontSize}" font-weight="700">${titleTspans}</text>
  <text x="36" y="${subY}" fill="${pal.soft}" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="500">Preventive &amp; Restorative Dental Care</text>
  <line x1="36" y1="268" x2="564" y2="268" stroke="${onAccent}" stroke-opacity="0.22" stroke-width="1"/>
  <text x="36" y="302" fill="${onAccent}" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="600">Dr. Naveena Ramnath Dental Clinic</text>
  <text x="36" y="324" fill="${pal.soft}" font-family="system-ui, -apple-system, sans-serif" font-size="13">Vaiyapuri Nagar, Kurumbpalayam · Band Lane, Ooty</text>
</svg>`;
}

function renderClinicalTableHtml(headers, rowCellsList, emptyTitle, emptyDesc) {
  if (!rowCellsList.length) {
    return `<div class="ui-empty-state"><p class="ui-empty-state-title">${esc(emptyTitle)}</p><p class="ui-empty-state-desc">${esc(emptyDesc)}</p></div>`;
  }
  const thead = `<thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>`;
  const tbody = `<tbody>${rowCellsList.map((cells) => `<tr>${cells.map((c, idx) => `<td data-label="${esc(headers[idx] || 'Detail')}">${c}</td>`).join('')}</tr>`).join('')}</tbody>`;
  return `<div class="table-responsive mt-3"><table class="table table-sm table-bordered mb-0 ui-responsive-cards">${thead}${tbody}</table></div>`;
}

function renderClinicalPanelHtml({ patient, title, formId, actionUrl, submitLabel, fieldsHtml, headers, rows, emptyTitle, emptyDesc }) {
  if (!patient) return buildNoPatientSelectedHtml(title.toLowerCase());
  const onsubmit = `(function(f,e){e.preventDefault();var fd=new FormData(f),b={};fd.forEach(function(v,k){if(f.elements[k]&&f.elements[k].type==='checkbox'){b[k]=f.elements[k].checked;}else{b[k]=v;}});f.querySelectorAll('input[type=checkbox]').forEach(function(cb){b[cb.name]=cb.checked;});fetch(f.action,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json();}).then(function(d){var fb=f.querySelector('.ui-clinical-feedback');if(fb){fb.className='ui-clinical-feedback alert alert-success mt-2 py-2 px-3';fb.textContent=(d&&d.message)||'Saved to local clinic store.';}if(window.uiNotify)window.uiNotify((d&&d.message)||'Saved locally');if(typeof GetTimelineView==='function'&&typeof flagA!=='undefined'){try{GetTimelineView(flagA);}catch(ex){}}if(typeof GetBillingDetail==='function'){try{GetBillingDetail('${esc(patient.id)}');}catch(ex){}}}).catch(function(){var fb=f.querySelector('.ui-clinical-feedback');if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent='Could not save locally.';}});return false;})(this,event)`;
  const formBlock = formId ? `<form id="${esc(formId)}" action="${esc(actionUrl)}" method="post" onsubmit="${esc(onsubmit)}" class="mt-2">
    <input type="hidden" name="patientId" value="${esc(patient.id)}">
    ${fieldsHtml}
    <div class="d-flex align-items-center justify-content-end mt-2" style="gap:8px;">
      <button type="submit" class="btn btn-sm btn-primary">${esc(submitLabel || 'Save')}</button>
    </div>
    <div class="ui-clinical-feedback" role="status" aria-live="polite"></div>
  </form>` : '';
  return `<div class="card p-3 mb-2" style="border:1px solid var(--ui-line);background:var(--ui-surface);">
    <div class="d-flex flex-wrap align-items-center justify-content-between pb-2 mb-2" style="border-bottom:1px solid var(--ui-line);gap:8px;">
      <div>
        <h3 class="h6 mb-0" style="color:var(--ui-ink);font-weight:700;">${esc(title)}</h3>
        <div class="small" style="color:var(--ui-muted);">${esc(patient.fullName)} · File #${esc(patient.fileNumber)}</div>
      </div>
      <span class="ui-chip ui-chip-mint">Local Record</span>
    </div>
    ${formBlock}
    ${renderClinicalTableHtml(headers, rows, emptyTitle, emptyDesc)}
  </div>`;
}

function buildClinicalExamPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? (state.clinicalExams || []).filter((x) => x.patientId === p.id) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Clinical Examination', formId: 'uiClinicalExamForm', actionUrl: '/patient/getclinicalexamination', submitLabel: 'Save Examination',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examChiefComplaint">Chief Complaint</label><input id="examChiefComplaint" name="chiefComplaint" class="form-control form-control-sm" required placeholder="e.g., Pain in lower right molar"></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examDiagnosis">Provisional Diagnosis</label><input id="examDiagnosis" name="diagnosis" class="form-control form-control-sm" placeholder="e.g., Symptomatic pulpitis #46"></div>
    </div><div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examFindings">Oral &amp; Extraoral Findings</label><textarea id="examFindings" name="oralExam" rows="2" class="form-control form-control-sm" placeholder="Soft tissue, percussion, mobility, occlusion"></textarea></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examPlan">Treatment Plan</label><textarea id="examPlan" name="treatmentPlan" rows="2" class="form-control form-control-sm" placeholder="Recommended procedures"></textarea></div>
    </div>`,
    headers: ['Date', 'Chief Complaint', 'Findings', 'Diagnosis', 'Plan'],
    rows: items.map((e) => [esc(e.date), esc(e.chiefComplaint || '—'), esc(e.oralExam || '—'), esc(e.diagnosis || '—'), esc(e.treatmentPlan || '—')]),
    emptyTitle: 'No clinical examinations recorded', emptyDesc: 'Record the initial chief complaint and intraoral findings above.'
  });
}

function buildProcedurePanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.dentalProcedures.filter((x) => x.patientId === p.id) : [];
  const opts = (state.proceduresMasterList || []).map((pr) => `<option value="${esc(pr.name)}">${esc(pr.name)} (${esc(formatINR(pr.cost))})</option>`).join('');
  return renderClinicalPanelHtml({
    patient: p, title: 'Procedures', formId: 'uiAddProcedureForm', actionUrl: '/patient/getaddprocedure', submitLabel: 'Add Procedure',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-5 mb-2"><label class="small mb-1" for="procName">Procedure</label><input id="procName" name="name" list="uiProcMaster" class="form-control form-control-sm" required placeholder="Root Canal / Scaling"><datalist id="uiProcMaster">${opts}</datalist></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="procTeeth">Tooth / Quad</label><input id="procTeeth" name="teeth" class="form-control form-control-sm tabular-nums" value="16"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="procCost">Fee (INR)</label><input id="procCost" name="cost" type="number" min="0" class="form-control form-control-sm tabular-nums" value="1000"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="procDisc">Discount</label><input id="procDisc" name="discount" type="number" min="0" class="form-control form-control-sm tabular-nums" value="0"></div>
    </div>`,
    headers: ['Tooth', 'Procedure', 'Cost', 'Net Total', 'Notes'],
    rows: items.map((pr) => [esc(`#${pr.teeth || '—'}`), `<strong>${esc(pr.name)}</strong>`, esc(formatINR(pr.cost)), esc(formatINR(pr.total)), esc(pr.notes || '—')]),
    emptyTitle: 'No procedures logged', emptyDesc: 'Select a clinical procedure from the catalog above to record it.'
  });
}

function buildPrescriptionPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.prescriptions.filter((x) => x.patientId === p.id) : [];
  const opts = (state.medicinesMasterList || []).map((m) => `<option value="${esc(m.name)}">${esc(m.name)} (${esc(m.dosage)})</option>`).join('');
  return renderClinicalPanelHtml({
    patient: p, title: 'Prescription', formId: 'uiAddPrescriptionForm', actionUrl: '/patient/getaddprescription', submitLabel: 'Add Medicine',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-4 mb-2"><label class="small mb-1" for="rxMed">Medicine</label><input id="rxMed" name="medicine" list="uiRxMaster" class="form-control form-control-sm" required placeholder="Amoxicillin / Ketorol"><datalist id="uiRxMaster">${opts}</datalist></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="rxDosage">Dosage</label><input id="rxDosage" name="dosage" class="form-control form-control-sm tabular-nums" value="1-0-1"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="rxDur">Duration</label><input id="rxDur" name="duration" class="form-control form-control-sm" value="5 Days"></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="rxInst">Instruction</label><input id="rxInst" name="instruction" class="form-control form-control-sm" value="After Food"></div>
    </div>`,
    headers: ['Medicine', 'Dosage', 'Duration', 'Instruction'],
    rows: items.map((r) => [`<strong>${esc(r.medicine || r.drugName)}</strong>`, esc(r.dosage || '—'), esc(r.duration || '—'), esc(r.instruction || r.instructions || '—')]),
    emptyTitle: 'No prescriptions issued', emptyDesc: 'Add prescribed medications, frequency, and instructions above.'
  });
}

function buildBillPanelHtml(patientId, invoiceType = 'op') {
  const p = findPatient(resolvePatientId(patientId, ''));
  const bills = p ? (state.patientBills[p.id] || []) : [];
  const label = invoiceType === 'indoor' ? 'Add Indoor Bill' : 'Add Patient Bill';
  return renderClinicalPanelHtml({
    patient: p, title: label, formId: `uiAddBillForm_${invoiceType}`, actionUrl: invoiceType === 'indoor' ? '/patient/getaddindoorbill' : '/patient/getaddbill', submitLabel: 'Create Bill',
    fieldsHtml: `<input type="hidden" name="invoiceType" value="${esc(invoiceType)}"><div class="form-row">
      <div class="col-md-5 mb-2"><label class="small mb-1" for="billDesc">Treatment / Description</label><input id="billDesc" name="description" class="form-control form-control-sm" required placeholder="Root Canal / Crowns / Consultation"></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="billTotal">Total (INR)</label><input id="billTotal" name="total" type="number" min="0" required class="form-control form-control-sm tabular-nums" value="1500"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="billPaid">Paid (INR)</label><input id="billPaid" name="paid" type="number" min="0" class="form-control form-control-sm tabular-nums" value="0"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="billMode">Mode</label><select id="billMode" name="mode" class="form-control form-control-sm"><option>UPI / GPay</option><option>Cash</option><option>Card</option><option>Pending</option></select></div>
    </div>`,
    headers: ['Date', 'Description', 'Total', 'Paid', 'Balance'],
    rows: bills.map((b) => [esc(b.date), esc(b.title || b.description), esc(formatINR(b.amount || b.total)), esc(formatINR(b.paid)), esc(formatINR(b.balance))]),
    emptyTitle: 'No bills generated', emptyDesc: 'Create an invoice above to track charges, receipts, and balance.'
  });
}

function buildPatientNotesPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.notes.filter((n) => n.patientId === p.id) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Clinical Notes', formId: 'uiAddPatientNoteForm', actionUrl: '/patient/getpatientnotes', submitLabel: 'Save Note',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-3 mb-2"><label class="small mb-1" for="noteArch">Category / Arch</label><select id="noteArch" name="arch" class="form-control form-control-sm"><option value="General">General</option><option value="Upper">Upper Arch</option><option value="Lower">Lower Arch</option><option value="Follow-up">Follow-up</option></select></div>
      <div class="col-md-9 mb-2"><label class="small mb-1" for="noteText">Clinical Note</label><textarea id="noteText" name="note" rows="2" required class="form-control form-control-sm" placeholder="Enter chart notes..."></textarea></div>
    </div>`,
    headers: ['Date', 'Category', 'Clinical Note'],
    rows: items.map((n) => [esc(n.date), esc(n.arch || 'General'), esc(n.note || n.text)]),
    emptyTitle: 'No notes recorded', emptyDesc: 'Add clinical progress notes above.'
  });
}

function buildLabOrderPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.labOrders.filter((o) => String(o.patientId) === String(p.id)) : state.labOrders;
  const labs = (state.suppliersList || []).map((l) => `<option value="${esc(l.name)}">${esc(l.name)}</option>`).join('');
  return renderClinicalPanelHtml({
    patient: p || { id: '', fullName: 'Clinic Lab Desk', fileNumber: 'ALL' }, title: 'Add Patient Lab Order', formId: 'uiAddLabOrderForm', actionUrl: '/patient/addpatientlaborder', submitLabel: 'Save Lab Order',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-4 mb-2"><label class="small mb-1" for="labPartner">Lab Partner</label><input id="labPartner" name="labName" list="uiLabsMaster" class="form-control form-control-sm" required value="Dentcare Dental Lab"><datalist id="uiLabsMaster">${labs}</datalist></div>
      <div class="col-md-4 mb-2"><label class="small mb-1" for="labWork">Prosthesis / Work</label><input id="labWork" name="title" class="form-control form-control-sm" required placeholder="Zirconia Crown / Model"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="labTooth">Tooth</label><input id="labTooth" name="tooth" class="form-control form-control-sm tabular-nums" placeholder="16"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="labCost">Cost</label><input id="labCost" name="cost" type="number" min="0" class="form-control form-control-sm tabular-nums" value="0"></div>
    </div><div class="mb-2"><label class="small mb-1" for="labNotes">Shade &amp; Instructions</label><input id="labNotes" name="notes" class="form-control form-control-sm" placeholder="e.g., Shade A2, check bite clearance"></div>`,
    headers: ['Date', 'Lab Partner', 'Work', 'Status'],
    rows: items.map((o) => [esc(formatDisplayDate(o.date)), esc(o.labName), esc(o.title), apptStatusChip(o.status)]),
    emptyTitle: 'No lab orders recorded', emptyDesc: 'Create a prosthetic or diagnostic lab order above.'
  });
}

function buildVitalsPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? (state.patientVitals[p.id] || []) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Patient Vitals', formId: 'uiAddVitalsForm', actionUrl: '/patient/addpatientvitals1', submitLabel: 'Save Vitals',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-3 mb-2"><label class="small mb-1" for="vitBp">BP (mmHg)</label><input id="vitBp" name="bp" class="form-control form-control-sm tabular-nums" placeholder="120/80"></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="vitPulse">Pulse (/min)</label><input id="vitPulse" name="pulse" class="form-control form-control-sm tabular-nums" placeholder="72"></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="vitTemp">Temp (°F)</label><input id="vitTemp" name="temp" class="form-control form-control-sm tabular-nums" placeholder="98.6"></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="vitSpo2">SpO2 (%)</label><input id="vitSpo2" name="spo2" class="form-control form-control-sm tabular-nums" placeholder="99"></div>
    </div>`,
    headers: ['Date', 'BP', 'Pulse', 'Temp', 'SpO2'],
    rows: items.map((v) => [esc(v.date), esc(v.bp || '—'), esc(v.pulse || '—'), esc(v.temp || '—'), esc(v.spo2 || '—')]),
    emptyTitle: 'No vitals logged', emptyDesc: 'Record blood pressure, pulse, temperature, or SpO2 above.'
  });
}

function buildFileReportPanelHtml(patientId, kind = 'file') {
  const p = findPatient(resolvePatientId(patientId, ''));
  const isReport = kind === 'report';
  const items = p ? (state.patientFiles[p.id] || []).filter((f) => (isReport ? f.kind === 'report' : f.kind !== 'report')) : [];
  return renderClinicalPanelHtml({
    patient: p, title: isReport ? 'Patient Reports' : 'Patient Files & Radiographs', formId: `uiAddFileForm_${kind}`, actionUrl: isReport ? '/patient/addpatientreport' : '/patient/addpatientfile', submitLabel: isReport ? 'Save Report Entry' : 'Save File Entry',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-5 mb-2"><label class="small mb-1" for="fileTitle">Title</label><input id="fileTitle" name="title" class="form-control form-control-sm" required placeholder="${isReport ? 'OPG / CBC Report' : 'IOPA X-Ray #16'}"></div>
      <div class="col-md-4 mb-2"><label class="small mb-1" for="fileName">File Reference</label><input id="fileName" name="fileName" class="form-control form-control-sm" placeholder="scan-16.png"></div>
      <div class="col-md-3 mb-2"><label class="small mb-1" for="fileNotes">Notes</label><input id="fileNotes" name="notes" class="form-control form-control-sm" placeholder="Periapical clear"></div>
    </div>`,
    headers: ['Date', 'Title', 'Reference', 'Notes'],
    rows: items.map((f) => [esc(f.date), `<strong>${esc(f.title)}</strong>`, esc(f.fileName || '—'), esc(f.notes || '—')]),
    emptyTitle: isReport ? 'No diagnostic reports added' : 'No clinical files attached', emptyDesc: 'Record metadata for X-rays, scans, or lab PDFs on this device.'
  });
}

function buildSendMessagePanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.communicationsList.filter((c) => !c.patientId || String(c.patientId) === String(p.id)) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Send Patient Message', formId: 'uiSendPatientMsgForm', actionUrl: '/patient/sendmessage', submitLabel: 'Log & Send Locally',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-3 mb-2"><label class="small mb-1" for="msgType">Channel</label><select id="msgType" name="type" class="form-control form-control-sm"><option>SMS</option><option>WhatsApp Log</option><option>Email</option></select></div>
      <div class="col-md-9 mb-2"><label class="small mb-1" for="msgBody">Message</label><textarea id="msgBody" name="message" rows="2" required class="form-control form-control-sm" placeholder="Appointment reminder or post-op care note"></textarea></div>
    </div>`,
    headers: ['Date', 'Type', 'Message', 'Status'],
    rows: items.map((m) => [esc(m.date), esc(m.type || 'SMS'), esc(m.message), apptStatusChip(m.status || 'Confirmed')]),
    emptyTitle: 'No messages logged', emptyDesc: 'Compose a patient reminder or follow-up message above.'
  });
}

function buildConsentListPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const c = (p && state.patientConsents[p.id]) || {};
  const chk = (name, label) => `<label class="mr-3 small d-inline-flex align-items-center" style="gap:6px;"><input type="checkbox" name="${esc(name)}" ${c[name] ? 'checked' : ''}> ${esc(label)}</label>`;
  return renderClinicalPanelHtml({
    patient: p, title: 'Patient Consents', formId: 'uiEditConsentForm', actionUrl: '/patient/editconsentlist', submitLabel: 'Update Consents',
    fieldsHtml: `<div class="d-flex flex-wrap py-2">${chk('treatmentConsent', 'Treatment Consent')}${chk('photoConsent', 'Clinical Photo Consent')}${chk('smsConsent', 'SMS / Reminder Consent')}${chk('emailConsent', 'Email Consent')}</div>
      <div class="mb-2"><label class="small mb-1" for="consentNotes">Consent Notes</label><input id="consentNotes" name="notes" class="form-control form-control-sm" value="${esc(c.notes || '')}" placeholder="Signed on paper / verbal confirmation"></div>`,
    headers: ['Consent', 'Status'],
    rows: [
      ['Treatment', c.treatmentConsent ? 'Granted' : 'Pending'],
      ['Clinical Photos', c.photoConsent ? 'Granted' : 'Pending'],
      ['SMS Reminders', c.smsConsent ? 'Granted' : 'Pending'],
      ['Email Notices', c.emailConsent ? 'Granted' : 'Pending']
    ],
    emptyTitle: 'No consent flags saved', emptyDesc: 'Update consent preferences above.'
  });
}

function buildOtherInfoPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  return renderClinicalPanelHtml({
    patient: p, title: 'Medical History & Other Information', formId: 'uiEditOtherInfoForm', actionUrl: '/patient/editotherinformation', submitLabel: 'Save Information',
    fieldsHtml: p ? `<div class="form-row">
      <div class="col-md-4 mb-2"><label class="small mb-1" for="oiAllergies">Allergies</label><input id="oiAllergies" name="allergies" class="form-control form-control-sm" value="${esc(p.allergies || '')}" placeholder="None known"></div>
      <div class="col-md-4 mb-2"><label class="small mb-1" for="oiMed">Medical History</label><input id="oiMed" name="medicalHistory" class="form-control form-control-sm" value="${esc(p.medicalHistory || '')}" placeholder="Diabetes / Hypertension"></div>
      <div class="col-md-4 mb-2"><label class="small mb-1" for="oiBlood">Blood Group</label><input id="oiBlood" name="bloodGroup" class="form-control form-control-sm" value="${esc(p.bloodGroup || '')}" placeholder="O+"></div>
    </div><div class="form-row">
      <div class="col-md-4 mb-2"><label class="small mb-1" for="oiGroup">Patient Group</label><input id="oiGroup" name="patientGroup" class="form-control form-control-sm" value="${esc(p.patientGroup || 'General')}"></div>
      <div class="col-md-4 mb-2"><label class="small mb-1" for="oiOcc">Occupation</label><input id="oiOcc" name="occupation" class="form-control form-control-sm" value="${esc(p.occupation || '')}"></div>
      <div class="col-md-4 mb-2"><label class="small mb-1" for="oiEmg">Emergency Contact</label><input id="oiEmg" name="emergencyContact" class="form-control form-control-sm" value="${esc(p.emergencyContact || '')}"></div>
    </div>` : '',
    headers: ['Field', 'Value'],
    rows: p ? [['Allergies', esc(p.allergies || 'None reported')], ['Medical History', esc(p.medicalHistory || 'None reported')], ['Blood Group', esc(p.bloodGroup || '—')], ['Patient Group', esc(p.patientGroup || 'General')]] : [],
    emptyTitle: 'No additional details', emptyDesc: 'Update patient medical alerts or demographic notes above.'
  });
}

function buildDentalArchNotesPanelHtml(patientId, consultationId, arch) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const normArch = arch === 'Lower' ? 'Lower' : 'Upper';
  const cid = String(consultationId || '');
  const items = p ? state.notes.filter((n) => n.patientId === p.id && String(n.arch || '').toLowerCase() === normArch.toLowerCase()) : [];
  return renderClinicalPanelHtml({
    patient: p, title: `${normArch} Arch Teeth Notes`, formId: `uiArchNotesForm_${normArch}`, actionUrl: `/dental/patientdentalnotes${normArch.toLowerCase()}`, submitLabel: `Save ${normArch} Notes`,
    fieldsHtml: `<input type="hidden" name="consultationId" value="${esc(cid)}"><div class="form-row">
      <div class="col-md-4 mb-2"><label class="small mb-1" for="archTeeth_${normArch}">Tooth Numbers</label><input id="archTeeth_${normArch}" name="teeth" class="form-control form-control-sm tabular-nums" placeholder="${normArch === 'Upper' ? '16, 11, 26' : '36, 46'}"></div>
      <div class="col-md-8 mb-2"><label class="small mb-1" for="archNote_${normArch}">${normArch} Arch Observation</label><textarea id="archNote_${normArch}" name="note" rows="2" required class="form-control form-control-sm" placeholder="Enter ${normArch.toLowerCase()} arch finding or chart note"></textarea></div>
    </div>`,
    headers: ['Date', 'Teeth', 'Note'],
    rows: items.map((n) => [esc(n.date), esc(n.teeth || 'All'), esc(n.note || n.text)]),
    emptyTitle: `No ${normArch.toLowerCase()} arch notes`, emptyDesc: `Record findings specific to the ${normArch.toLowerCase()} dental arch above.`
  });
}

const PATIENT_CONNECT_PRESETS = [
  {
    id: 'recall-en',
    lang: 'en',
    title: '6-Month Checkup Recall',
    fontFamily: 'var(--ui-font)',
    text: 'Vanakkam {Patient Name}, it is time for your 6-month dental checkup at Dr. Naveena Ramnath Dental Clinic.'
  },
  {
    id: 'appt-en',
    lang: 'en',
    title: 'Appointment Reminder',
    fontFamily: 'var(--ui-font)',
    text: 'Dear {Patient Name}, your dental visit at Dr. Naveena Ramnath Dental Clinic is confirmed. Reply to reschedule.'
  },
  {
    id: 'camp-en',
    lang: 'en',
    title: 'Preventive Scaling Notice',
    fontFamily: 'var(--ui-font)',
    text: 'Dear {Patient Name}, preventive oral screening slots are open at our Vaiyapuri Nagar & Ooty clinics this week.'
  },
  {
    id: 'recall-ta',
    lang: 'ta',
    title: 'பல் பரிசோதனை நினைவூட்டல் (Checkup Recall)',
    fontFamily: 'var(--ui-font-tamil)',
    text: 'வணக்கம் {Patient Name}, உங்கள் 6 மாத பல் மருத்துவப் பரிசோதனைக்கான நேரம் வந்துவிட்டது. டாக்டர் நவீனா ராம்நாத் பல் மருத்துவமனை.'
  },
  {
    id: 'appt-ta',
    lang: 'ta',
    title: 'நேர ஒதுக்கீடு உறுதிப்படுத்தல் (Appointment)',
    fontFamily: 'var(--ui-font-tamil)',
    text: 'அன்புள்ள {Patient Name}, டாக்டர் நவீனா ராம்நாத் பல் மருத்துவமனையில் உங்கள் சந்திப்பு உறுதி செய்யப்பட்டுள்ளது.'
  },
  {
    id: 'care-ta',
    lang: 'ta',
    title: 'சிகிச்சைக்குப் பிந்தைய கவனிப்பு (Post-Op Care)',
    fontFamily: 'var(--ui-font-tamil)',
    text: 'வணக்கம் {Patient Name}, சிகிச்சைக்குப் பிறகு ஏதேனும் அசௌகரியம் இருந்தால் எங்கள் மருத்துவமனையைத் தொடர்பு கொள்ளவும்.'
  }
];

function computePatientAgeYears(p) {
  if (!p) return null;
  if (p.age !== undefined && p.age !== null && String(p.age).trim() !== '' && Number.isFinite(Number(p.age))) {
    return Math.max(0, Math.floor(Number(p.age)));
  }
  const rawDob = String(p.dob || '').trim();
  if (!rawDob) return null;
  let birth = null;
  const iso = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dmy = rawDob.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (iso) birth = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  else if (dmy) birth = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  if (!birth || Number.isNaN(birth.getTime()) || birth.getFullYear() < 1900) return null;
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) years -= 1;
  return Math.max(0, years);
}

function parsePatientActivityDateMs(dateStr) {
  const raw = String(dateStr || '').trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? ts : null;
}

function filterAudiencePatients(params = {}) {
  const genderRaw = String(params.gender ?? params.Gender ?? 'all').trim().toLowerCase();
  const locRaw = String(params.locationId ?? params.ClinicLocation ?? params.location ?? 'all').trim().toLowerCase();
  const dateRaw = String(params.dateWindow ?? params.dateRange ?? params.pcDateRange ?? 'all').trim().toLowerCase();
  const groupRaw = String(params.patientGroup ?? params.groupId ?? params.group ?? 'all').trim();
  const condRaw = String(params.medicalCondition ?? params.conditionId ?? params.condition ?? 'all').trim();
  const hasMin = params.ageMin !== undefined && params.ageMin !== null && String(params.ageMin).trim() !== '';
  const hasMax = params.ageMax !== undefined && params.ageMax !== null && String(params.ageMax).trim() !== '';
  const ageMin = hasMin ? Math.max(0, Number(params.ageMin) || 0) : 0;
  const ageMax = hasMax ? Math.min(120, Number(params.ageMax) || 100) : 100;
  const ageFilterActive = (hasMin && ageMin > 0) || (hasMax && ageMax < 100);

  let cutoffDays = null;
  if (dateRaw === '1' || dateRaw === '30' || dateRaw === '30d' || dateRaw === '1m') cutoffDays = 30;
  else if (dateRaw === '3' || dateRaw === '90' || dateRaw === '90d' || dateRaw === '3m') cutoffDays = 90;
  else if (dateRaw === '12' || dateRaw === '365' || dateRaw === '365d' || dateRaw === '12m' || dateRaw === '1y') cutoffDays = 365;
  const nowMs = Date.now();

  const grpMatch = groupRaw && !['all', 'n/a'].includes(groupRaw.toLowerCase())
    ? (state.groupsList || []).find((g) => String(g.id) === groupRaw || g.name.toLowerCase() === groupRaw.toLowerCase())
    : null;
  const grpTargets = groupRaw && !['all', 'n/a'].includes(groupRaw.toLowerCase())
    ? [groupRaw.toLowerCase(), grpMatch && grpMatch.name.toLowerCase(), grpMatch && String(grpMatch.id)].filter(Boolean)
    : [];

  const condMatch = condRaw && !['all', 'n/a'].includes(condRaw.toLowerCase())
    ? (state.medicalConditionsMaster || []).find((m) => String(m.id) === condRaw || m.name.toLowerCase() === condRaw.toLowerCase())
    : null;
  const condTargets = condRaw && !['all', 'n/a'].includes(condRaw.toLowerCase())
    ? [condRaw.toLowerCase(), condMatch && condMatch.name.toLowerCase(), condMatch && String(condMatch.id)].filter(Boolean)
    : [];

  const matched = state.patients.filter((p) => {
    if (p.active === false) return false;
    if (genderRaw === 'none') return false;
    if (['1', 'male', 'm'].includes(genderRaw) && String(p.gender) !== '1') return false;
    if (['2', 'female', 'f'].includes(genderRaw) && String(p.gender) !== '2') return false;
    if (locRaw && !['all', 'n/a'].includes(locRaw)) {
      const pLocName = String(p.locationName || '').toLowerCase();
      if (String(p.locationId || '').toLowerCase() !== locRaw && !pLocName.includes(locRaw)) return false;
    }
    if (ageFilterActive) {
      const age = computePatientAgeYears(p);
      if (age === null || age < ageMin || age > ageMax) return false;
    }
    if (grpTargets.length) {
      const pg = String(p.patientGroup || p.groupId || p.group || '').toLowerCase();
      if (!grpTargets.includes(pg)) return false;
    }
    if (condTargets.length) {
      const conds = state.patientConditions[p.id] || [];
      const hist = String(p.medicalHistory || '').toLowerCase();
      const hit = conds.some((c) => condTargets.includes(String(c.id || '').toLowerCase()) || condTargets.includes(String(c.name || '').toLowerCase()))
        || condTargets.some((t) => hist.includes(t));
      if (!hit) return false;
    }
    if (cutoffDays !== null) {
      let latestMs = parsePatientActivityDateMs(p.lastVisitDate || p.addedDate) || 0;
      for (const a of state.appointments) {
        if (String(a.patientId) === String(p.id) && String(a.status || '').toLowerCase() !== 'cancelled') {
          const ms = parsePatientActivityDateMs(a.date);
          if (ms && ms > latestMs) latestMs = ms;
        }
      }
      if (!latestMs || (nowMs - latestMs) > cutoffDays * 86400000) return false;
    }
    return true;
  });

  return {
    patients: matched,
    filters: {
      gender: genderRaw || 'all',
      locationId: locRaw || 'all',
      dateWindow: cutoffDays ? `${cutoffDays}d` : 'all',
      ageMin,
      ageMax,
      patientGroup: groupRaw || 'all',
      medicalCondition: condRaw || 'all'
    }
  };
}

module.exports = {
  getTokenColor,
  SETTINGS_SCHEMAS,
  SOCIAL_POSTERS,
  PATIENT_CONNECT_PRESETS,
  computePatientAgeYears,
  filterAudiencePatients,
  apptStatusChip,
  injectIntoSettingsShell,
  buildNoPatientSelectedHtml,
  buildDayScrollHtml,
  buildAppointmentTimingsHtml,
  buildPopoverHtml,
  buildTodayAppointmentsHtml,
  buildTodayCheckinsHtml,
  buildRecentActivityHtml,
  buildSearchPageHtml,
  buildDeactivatedPatientsHtml,
  buildAppointmentListPage,
  buildPatientTimelineHtml,
  buildPatientTableViewHtml,
  buildPatientBillingHtml,
  buildPatientAccordionsHtml,
  customizePatientPage,
  buildDentalConditionsHtml,
  buildProceduresHtml,
  buildPrescriptionsHtml,
  buildBillingHtml,
  buildPreviewAndPrintHtml,
  buildConsultationHistoryHtml,
  buildClinicalExamPanelHtml,
  buildProcedurePanelHtml,
  buildPrescriptionPanelHtml,
  buildBillPanelHtml,
  buildPatientNotesPanelHtml,
  buildLabOrderPanelHtml,
  buildVitalsPanelHtml,
  buildFileReportPanelHtml,
  buildSendMessagePanelHtml,
  buildConsentListPanelHtml,
  buildOtherInfoPanelHtml,
  buildDentalArchNotesPanelHtml,
  renderClinicalTableHtml,
  buildSettingsTableFragment,
  renderSettingsSubPage,
  buildPatientCommunicationFragment,
  buildPatientCommunicationHtml,
  renderProfileSubPage,
  buildReportModuleHtml,
  buildVideosListHtml,
  buildSocialCardsHtml,
  generateSocialImageSvg
};
