const {
  store,
  esc,
  normalizeDateDDMMYYYY,
  parseDDMMYYYY,
  formatDisplayDate,
  formatDDMMYYYY,
  DAY_NAMES,
  MONTH_NAMES,
  apptStatusChip
} = require('./helpers');

function minutesToTime12h(totalMins) {
  const mNorm = ((Math.round(Number(totalMins) || 0) % 1440) + 1440) % 1440;
  const h24 = Math.floor(mNorm / 60);
  const min = mNorm % 60;
  const mer = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${mer}`;
}

function formatTime12h(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return minutesToTime12h(raw);
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return '09:00 AM';
  const m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
    if (h < 1) h = 12;
    if (h > 12) h = ((h - 1) % 12) + 1;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} ${m12[3]}`;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m24) {
    const h24 = Math.min(23, Math.max(0, parseInt(m24[1], 10)));
    const min = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
    return minutesToTime12h(h24 * 60 + min);
  }
  return s || '09:00 AM';
}

function normalizeTime12hView(raw) {
  return formatTime12h(raw);
}

function timeToMinutes(timeStr) {
  const m = formatTime12h(timeStr).match(/^(\d{2}):(\d{2})\s*(AM|PM)$/);
  if (!m) return 9 * 60;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (m[3] === 'PM' && h < 12) h += 12;
  if (m[3] === 'AM' && h === 12) h = 0;
  return h * 60 + min;
}

function genSlotRange(startH, endH) {
  const out = [];
  for (let h = startH; h <= endH; h++) {
    for (let m = 0; m < 60; m += 15) {
      const mer = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      out.push(`${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${mer}`);
    }
  }
  return out;
}

const BASE_SLOTS = {
  morning: genSlotRange(9, 11),
  afternoon: genSlotRange(12, 16),
  evening: genSlotRange(17, 20).filter((t) => timeToMinutes(t) <= 20 * 60 + 30)
};

const DAY_INDEX_MAP = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6
};

function parseTimingWindow(raw) {
  const s = String(raw || '').trim();
  if (!s || /\b(closed|off|none|holiday|n\/a)\b/i.test(s)) return null;
  const m = s.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*(?:-|–|—|to)\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
  if (!m) return null;
  const startMins = timeToMinutes(m[1]);
  const endMins = timeToMinutes(m[2]);
  if (!Number.isFinite(startMins) || !Number.isFinite(endMins) || endMins <= startMins) return null;
  return { startMins, endMins };
}

function timingRowMatchesDow(dayLabel, dow) {
  const s = String(dayLabel || '').trim().toLowerCase();
  if (!s) return false;
  if (/\b(all|daily|every\s*day)\b/.test(s)) return true;
  const rangeMatch = s.match(/\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\s*(?:to|-|–|—)\s*(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/);
  if (rangeMatch) {
    const start = DAY_INDEX_MAP[rangeMatch[1]];
    const end = DAY_INDEX_MAP[rangeMatch[2]];
    if (start !== undefined && end !== undefined) {
      if (start <= end) return dow >= start && dow <= end;
      return dow >= start || dow <= end;
    }
  }
  const tokens = s.match(/\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/g);
  if (tokens && tokens.length) {
    return tokens.some((tok) => DAY_INDEX_MAP[tok] === dow);
  }
  return false;
}

function buildClinicSlotsForDate(timingsList, dateStr) {
  const normDate = normalizeDateDDMMYYYY(dateStr || '');
  const dt = parseDDMMYYYY(normDate);
  const dow = dt && !Number.isNaN(dt.getTime()) ? dt.getDay() : 1;
  const list = Array.isArray(timingsList) ? timingsList : [];
  const matched = list.find((row) => row && timingRowMatchesDow(row.day, dow)) || list[0] || null;

  let slotDuration = 15;
  let windows = [];
  let closed = false;

  if (matched) {
    const st = String(matched.status || '').trim().toLowerCase();
    if (/closed|off|holiday|inactive/.test(st)) {
      closed = true;
    } else {
      const durMatch = String(matched.slotDuration || '').match(/(\d+)/);
      if (durMatch) {
        const parsed = parseInt(durMatch[1], 10);
        if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 120) slotDuration = parsed;
      }
      const w1 = parseTimingWindow(matched.slot1);
      const w2 = parseTimingWindow(matched.slot2);
      if (w1) windows.push(w1);
      if (w2) windows.push(w2);
      if (!windows.length) closed = true;
    }
  } else {
    windows = [
      { startMins: 9 * 60, endMins: 13 * 60 },
      { startMins: 16 * 60, endMins: 20 * 60 + 30 }
    ];
  }

  const morning = [];
  const afternoon = [];
  const evening = [];
  const seen = new Set();

  if (!closed) {
    windows.sort((a, b) => a.startMins - b.startMins);
    for (const w of windows) {
      for (let m = w.startMins; m < w.endMins; m += slotDuration) {
        const label = minutesToTime12h(m);
        if (seen.has(label)) continue;
        seen.add(label);
        if (m < 12 * 60) morning.push(label);
        else if (m < 17 * 60) afternoon.push(label);
        else evening.push(label);
      }
    }
  }

  const slots = [...morning, ...afternoon, ...evening];
  const fmtRange = (arr) => (arr.length ? (arr.length === 1 ? arr[0] : `${arr[0]}–${arr[arr.length - 1]}`) : '');
  const toHHMMSS = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}:00`;
  const minMins = windows.length ? windows[0].startMins : 9 * 60;
  const maxMins = windows.length ? windows[windows.length - 1].endMins : 20 * 60 + 30;

  return {
    date: normDate,
    closed,
    slotDuration,
    slots,
    morning,
    afternoon,
    evening,
    windows,
    minMins,
    maxMins,
    ranges: {
      morning: fmtRange(morning),
      afternoon: fmtRange(afternoon),
      evening: fmtRange(evening)
    },
    minTime: toHHMMSS(minMins),
    maxTime: toHHMMSS(maxMins)
  };
}

function buildDayScrollHtmlStatic(startOffset = 0, env = null, dayStats = null) {
  const todayIST = store.getClinicTodayDDMMYYYY(env);
  const base = parseDDMMYYYY(store.getClinicAnchorDateDDMMYYYY(env));
  base.setDate(base.getDate() + startOffset);
  let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const ds = formatDDMMYYYY(d);
    const isToday = ds === todayIST;
    const active = i === 0 ? ' active selectedDayScrollItem' : '';
    const st = dayStats && dayStats[ds] ? dayStats[ds] : null;
    const isClosed = Boolean(st && st.closed);
    const openCount = st ? Math.max(0, Number(st.open || 0)) : 0;
    const bookedCount = st ? Math.max(0, Number(st.booked || 0)) : 0;
    const totalCount = st ? Math.max(0, Number(st.total || (openCount + bookedCount))) : 0;
    const fillPct = totalCount > 0 ? Math.min(100, Math.round((bookedCount / totalCount) * 100)) : 0;
    const todayPill = isToday ? '<span class="ui-day-today">Today</span>' : '';
    const countLabel = isClosed
      ? 'CLOSED'
      : (openCount === 0
          ? (bookedCount > 0 ? 'Full' : (isToday ? 'Ended' : '0 open'))
          : `${openCount} open${bookedCount > 0 ? ` · ${bookedCount}` : ''}`);
    const countLine = st
      ? (isClosed
          ? '<span class="ui-day-closed">CLOSED</span>'
          : `<span class="ui-day-count tabular-nums${openCount === 0 ? ' is-empty' : ''}">${countLabel}</span>`)
      : '';
    const fillStep = fillPct > 0 ? Math.max(5, Math.min(100, Math.round(fillPct / 5) * 5)) : 0;
    const microBar = st && !isClosed
      ? `<span class="ui-day-bar${fillPct === 0 ? ' is-empty' : ''}" data-fill="${fillPct}" aria-hidden="true"><span class="ui-day-bar-fill ui-fill-w-${fillStep}"></span></span>`
      : (isClosed ? '<span class="ui-day-bar ui-day-bar-closed" data-fill="0" aria-hidden="true"></span>' : '');
    const cls = `DayScrollItem${active}${isToday ? ' is-today' : ''}${isClosed ? ' is-closed' : ''}`;
    html += `<button type="button" class="${cls}" data-appointmentdate="${esc(ds)}"${isClosed ? ' data-closed="true"' : ''} hx-get="/home/getappointmenttimings?date=${encodeURIComponent(ds)}" hx-target="#AppointmentTimingsdiv" hx-swap="innerHTML" hx-sync="#AppointmentTimingsdiv:replace" data-ui-action="select-day-card" aria-pressed="${i === 0 ? 'true' : 'false'}">
      ${todayPill}
      <span class="daySpan">${DAY_NAMES[d.getDay()]}</span>
      <span class="dateSpan">${String(d.getDate()).padStart(2, '0')}</span>
      <span class="monthSpan">${MONTH_NAMES[d.getMonth()]}</span>
      ${countLine}
      ${microBar}
    </button>`;
  }
  return html;
}

function createHomeViews(ctx, { renderPatientAlertBadgeHtml, getCombinedAlertsForItem }) {
  const {
    state,
    env,
    activeCurrencySymbol,
    formatINR,
    findPatient,
    getCheckinForAppointment,
    getStateCounts,
    getPatientPendingAmount,
    getClinicAnchorDateDDMMYYYY,
    getEffectiveAppointmentStatus
  } = ctx;

function buildDayScrollHtml(startOffset = 0, dayStats = null) {
  return buildDayScrollHtmlStatic(startOffset, env, dayStats);
}

function buildAppointmentTimingsHtml(dateStr) {
  const todayIST = getClinicAnchorDateDDMMYYYY();
  const norm = normalizeDateDDMMYYYY(dateStr || todayIST);
  const isTodayLive = norm === todayIST && !(env && env.CLINIC_DEMO_DATE);
  const nowISTMins = isTodayLive ? store.getClinicNowMinutes() : -1;
  const bookedByTime = new Map();
  for (const a of state.appointments) {
    if (a.date === norm && String(a.status || '').toLowerCase() !== 'cancelled') {
      const tKey = normalizeTime12hView(a.time);
      if (!bookedByTime.has(tKey)) bookedByTime.set(tKey, []);
      bookedByTime.get(tKey).push(a);
    }
  }
  const dayBlocked = Array.isArray(state.blockedSlots) ? state.blockedSlots : [];
  const getBlockedMatch = (timeLabel) => {
    if (!dayBlocked.length) return null;
    const mins = timeToMinutes(timeLabel);
    return dayBlocked.find((b) => mins >= Number(b.startMins) && mins < Number(b.endMins)) || null;
  };

  const slotPlan = buildClinicSlotsForDate(state.appointmentTimingsList, norm);
  const slotStep = Math.max(5, Number(slotPlan.slotDuration || 15));
  const buckets = {
    morning: new Set(slotPlan.morning),
    afternoon: new Set(slotPlan.afternoon),
    evening: new Set(slotPlan.evening)
  };
  const needsSort = { morning: false, afternoon: false, evening: false };

  // Include any custom booked times inside the matching clinical period (<12:00 Morning, 12:00-16:59 Afternoon, >=17:00 Evening)
  for (const t of bookedByTime.keys()) {
    const mins = timeToMinutes(t);
    const key = mins < 12 * 60 ? 'morning' : (mins < 17 * 60 ? 'afternoon' : 'evening');
    if (!buckets[key].has(t)) {
      buckets[key].add(t);
      needsSort[key] = true;
    }
  }

  let firstOpenSlot = '';
  const periodStats = {
    morning: { open: 0, booked: 0, blocked: 0, past: 0 },
    afternoon: { open: 0, booked: 0, blocked: 0, past: 0 },
    evening: { open: 0, booked: 0, blocked: 0, past: 0 }
  };
  const totalStats = { open: 0, booked: 0, blocked: 0, past: 0 };

  for (const key of ['morning', 'afternoon', 'evening']) {
    const arr = Array.from(buckets[key]);
    if (needsSort[key]) arr.sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
    for (const t of arr) {
      const apptsAtSlot = bookedByTime.get(t);
      const blk = getBlockedMatch(t);
      const isPast = isTodayLive && timeToMinutes(t) < nowISTMins;
      if (apptsAtSlot && apptsAtSlot.length) {
        periodStats[key].booked += apptsAtSlot.length;
        totalStats.booked += apptsAtSlot.length;
      } else if (blk) {
        periodStats[key].blocked++;
        totalStats.blocked++;
      } else if (isPast) {
        periodStats[key].past++;
        totalStats.past++;
      } else {
        periodStats[key].open++;
        totalStats.open++;
        if (!firstOpenSlot) firstOpenSlot = t;
      }
    }
  }

  // Compute single active period during SSR: prefer current IST period ONLY if it has open slots,
  // otherwise auto-pick the first period with open slots, falling back to 'all'.
  let activePeriod = 'all';
  if (isTodayLive) {
    const curPeriod = nowISTMins < 12 * 60 ? 'morning' : (nowISTMins < 17 * 60 ? 'afternoon' : 'evening');
    if (periodStats[curPeriod] && periodStats[curPeriod].open > 0) {
      activePeriod = curPeriod;
    } else {
      for (const pKey of ['morning', 'afternoon', 'evening']) {
        if (periodStats[pKey] && periodStats[pKey].open > 0) {
          activePeriod = pKey;
          break;
        }
      }
    }
  }
  const activeStats = activePeriod === 'all' ? totalStats : periodStats[activePeriod];
  const activeTabId = activePeriod === 'morning' ? 'slotTabMorning'
    : (activePeriod === 'afternoon' ? 'slotTabAfternoon'
      : (activePeriod === 'evening' ? 'slotTabEvening' : 'slotTabAll'));

  const renderSlot = (timeLabel) => {
    const apptsAtSlot = bookedByTime.get(timeLabel);
    if (apptsAtSlot && apptsAtSlot.length) {
      const first = apptsAtSlot[0];
      const count = apptsAtSlot.length;
      const hint = count > 1
        ? `${count} bookings: ${apptsAtSlot.map((x) => `${x.title}${x.locationName ? ' (' + x.locationName + ')' : ''}`).join('; ')}`
        : `${first.title} — ${first.treatment || 'Consultation'} (${first.status || 'Confirmed'})`;
      const badge = count > 1 ? `<span class="badge badge-light ml-1 px-1 tabular-nums ui-badge-count-xs">${count}</span>` : '';
      return `<a class="AppointmentTime HasAppointment bookedAppointment ui-slot-pill" data-booked="true" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" data-eventid="${esc(first.id)}" data-patientid="${esc(first.patientId)}" data-toggle="popover" tabindex="0" role="button" title="${esc(hint)}" aria-label="${esc(timeLabel + (count > 1 ? ` (${count} bookings)` : ' booked for ' + first.title))}"><span class="AppointmentDot BookedAppointmentDot" aria-hidden="true"></span><span>${esc(timeLabel)}</span>${badge}</a>`;
    }
    const blk = getBlockedMatch(timeLabel);
    if (blk) {
      const blkReason = String(blk.reason || blk.title || 'Blocked Time').trim();
      const blkTip = `Blocked: ${blkReason}${blk.startTime && blk.endTime ? ` (${blk.startTime}–${blk.endTime})` : ''}`;
      return `<span class="AppointmentTime is-blocked" data-booked="false" data-blocked="true" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" title="${esc(blkTip)}"><span aria-hidden="true">&#8856;</span> <span>${esc(timeLabel)}</span><span class="ui-sr-only"> — ${esc(blkTip)}</span></span>`;
    }
    const isPast = isTodayLive && timeToMinutes(timeLabel) < nowISTMins;
    if (isPast) {
      return `<span class="AppointmentTime is-past" data-booked="false" data-past="true" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" title="Time has passed (${esc(timeLabel)} IST)"><span>${esc(timeLabel)}</span><span class="ui-sr-only"> (past)</span></span>`;
    }
    const isNextOpen = Boolean(firstOpenSlot && timeLabel === firstOpenSlot);
    const nextAttr = isNextOpen ? ' data-next-open-slot="true"' : '';
    const nextBadge = isNextOpen ? '<span class="ui-next-badge">&middot; Next</span>' : '';
    return `<a class="AppointmentTime NoAppointment${isNextOpen ? ' is-next-open' : ''}" data-booked="false" data-past="false"${nextAttr} data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" tabindex="0" role="button" title="${isNextOpen ? `Next open slot — Click to book ${esc(timeLabel)}` : `Available — Click to book ${esc(timeLabel)}`}" aria-label="${esc(timeLabel + (isNextOpen ? ' · Next open slot' : ' available'))}" data-ui-action="book-open-slot" data-qb-date="${esc(norm)}" data-qb-time="${esc(timeLabel)}"><span>${esc(timeLabel)}</span>${nextBadge}</a>`;
  };

  // Split discontinuous time slots within a period into continuous segments separated by a non-bookable Break divider
  const buildSegments = (times) => {
    const segments = [];
    let cur = [];
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (!cur.length) {
        cur.push(t);
        continue;
      }
      const prevMins = timeToMinutes(cur[cur.length - 1]);
      const curMins = timeToMinutes(t);
      const gap = curMins - prevMins;
      if (gap > slotStep) {
        segments.push({ type: 'slots', times: cur });
        const breakStart = minutesToTime12h(prevMins + slotStep);
        const breakEnd = minutesToTime12h(curMins);
        segments.push({ type: 'break', start: breakStart, end: breakEnd, label: `Break · ${breakStart}–${breakEnd}` });
        cur = [t];
      } else {
        cur.push(t);
      }
    }
    if (cur.length) segments.push({ type: 'slots', times: cur });
    return segments;
  };

  const ROMAN = ['I', 'II', 'III', 'IV'];
  const renderSection = (key, label, fallbackRangeLabel) => {
    const times = Array.from(buckets[key]);
    if (!times.length) return '';
    if (needsSort[key]) times.sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
    const segments = buildSegments(times);
    const slotSegs = segments.filter((s) => s.type === 'slots');
    const rangeLabel = slotSegs.length > 1
      ? slotSegs.map((s) => (s.times.length === 1 ? s.times[0] : `${s.times[0]}–${s.times[s.times.length - 1]}`)).join(' · ')
      : (times.length === 1 ? times[0] : `${times[0]}–${times[times.length - 1]}`) || fallbackRangeLabel;
    const st = periodStats[key];
    let segIdx = 0;
    const bodyHtml = segments.map((seg) => {
      if (seg.type === 'break') {
        return `<div class="ui-slot-break" role="separator" aria-label="${esc(seg.label)}"><span>${esc(seg.label)}</span></div>`;
      }
      const sTimes = seg.times;
      const segRange = sTimes.length === 1 ? sTimes[0] : `${sTimes[0]}–${sTimes[sTimes.length - 1]}`;
      let segOpen = 0;
      const chips = sTimes.map((t) => {
        if (!bookedByTime.has(t) && !getBlockedMatch(t) && (!isTodayLive || timeToMinutes(t) >= nowISTMins)) segOpen++;
        return renderSlot(t);
      }).join('');
      const idx = segIdx++;
      const subHead = slotSegs.length > 1
        ? `<div class="ui-slot-seg-head"><span class="ui-slot-seg-title">${esc(label)} ${ROMAN[idx] || (idx + 1)} &middot; <span class="tabular-nums">${esc(segRange)}</span></span><span class="ui-slot-seg-open tabular-nums">${segOpen} open</span></div>`
        : '';
      return `${subHead}<div class="AppointmentTimeContainer">${chips}</div>`;
    }).join('');
    const isVisible = activePeriod === 'all' || activePeriod === key;
    const metaParts = [`${st.open} open`, `${st.booked} booked`];
    if (st.blocked > 0) metaParts.push(`${st.blocked} blocked`);
    return `<section class="ui-slot-section${isVisible ? '' : ' ui-d-none'}" data-slot-period="${key}" data-open="${st.open}" data-booked="${st.booked}" data-blocked="${st.blocked}" data-past="${st.past}" aria-label="${esc(label)} appointment slots"${isVisible ? '' : ' hidden'}>
      <div class="ui-slot-section-head">
        <div class="ui-slot-section-title">${esc(label)} <span class="ui-slot-range tabular-nums">${esc(rangeLabel)}</span></div>
        <div class="ui-slot-section-meta tabular-nums">${metaParts.join(' · ')}</div>
      </div>
      ${bodyHtml}
    </section>`;
  };

  const sectionsHtml = [
    renderSection('morning', 'Morning', '09:00 AM–11:45 AM'),
    renderSection('afternoon', 'Afternoon', '12:00 PM–04:45 PM'),
    renderSection('evening', 'Evening', '05:00 PM–08:30 PM')
  ].filter(Boolean).join('') || `<div class="ui-empty-state">
      <div class="ui-empty-state-title">Clinic closed on ${esc(formatDisplayDate(norm))}</div>
      <p class="ui-empty-state-desc">No appointment hours are configured for this day. Jump to the next open day or update clinic timings.</p>
      <div class="ui-empty-state-actions d-flex flex-wrap justify-content-center ui-gap-2">
        <button type="button" class="btn btn-sm btn-outline-primary" data-ui-action="jump-next-open-day" data-ui-event="jump_next_open_day">Jump to next open day</button>
        <a href="/home/appointmenttiming" class="btn btn-sm btn-outline-secondary">Set clinic timings</a>
      </div>
    </div>`;

  const tabBtn = (period, id, label) => {
    const sel = activePeriod === period;
    return `<button type="button" role="tab" id="${id}" aria-controls="slotBandsPanel" class="ui-slot-filter${sel ? ' is-active' : ''}" data-period="${period}" aria-selected="${sel ? 'true' : 'false'}" data-ui-action="filter-slot-period">${label}</button>`;
  };

  const noOpenTodayBanner = (totalStats.open === 0 && sectionsHtml && !sectionsHtml.includes('Clinic closed'))
    ? `<div class="ui-slots-empty-banner" role="status">
        <div>
          <strong>No open slots left for ${esc(formatDisplayDate(norm))}</strong>
          <span class="ui-slots-empty-sub">${totalStats.booked > 0 ? `${totalStats.booked} booked · ` : ''}${totalStats.past > 0 ? `${totalStats.past} earlier slots passed` : 'Day is full'}.</span>
        </div>
        <button type="button" class="btn btn-sm btn-outline-primary" data-ui-action="jump-next-open-day" data-ui-event="jump_next_open_day">Next Open Day &rarr;</button>
      </div>`
    : '';

  return `<div class="ui-slots-wrap" data-slots-date="${esc(norm)}" data-next-open-slot="${esc(firstOpenSlot)}" data-active-period="${esc(activePeriod)}" data-slot-duration="${esc(slotPlan.slotDuration)}">
    <div class="ui-slots-bar">
      <div class="ui-slots-filters" role="tablist" aria-label="Filter slots by time of day">
        ${tabBtn('all', 'slotTabAll', 'All')}
        ${tabBtn('morning', 'slotTabMorning', 'Morning')}
        ${tabBtn('afternoon', 'slotTabAfternoon', 'Afternoon')}
        ${tabBtn('evening', 'slotTabEvening', 'Evening')}
      </div>
      <div class="ui-slot-legend" role="group" aria-label="Appointment slot status legend" data-legend-period="${esc(activePeriod)}">
        <span class="ui-slot-legend-item" data-legend-key="open"><span class="ui-slot-dot ui-slot-dot-open" aria-hidden="true"></span><span>Open (<span data-legend-count="open">${activeStats.open}</span>)</span></span>
        <span class="ui-slot-legend-item" data-legend-key="booked"><span class="ui-slot-dot ui-slot-dot-booked" aria-hidden="true"></span><span>Booked (<span data-legend-count="booked">${activeStats.booked}</span>)</span></span>
        ${totalStats.blocked > 0 ? `<span class="ui-slot-legend-item" data-legend-key="blocked"><span class="ui-slot-dot ui-slot-dot-blocked" aria-hidden="true"></span><span>Blocked (<span data-legend-count="blocked">${activeStats.blocked}</span>)</span></span>` : ''}
        ${totalStats.past > 0 ? `<span class="ui-slot-legend-item" data-legend-key="past"><span class="ui-slot-dot ui-slot-dot-past" aria-hidden="true"></span><span>Past (<span data-legend-count="past">${activeStats.past}</span>)</span></span>` : ''}
      </div>
    </div>
    ${noOpenTodayBanner}
    <div id="slotBandsPanel" class="ui-slots-bands ui-stack-s4" role="tabpanel" aria-labelledby="${esc(activeTabId)}">
      ${sectionsHtml}
    </div>
  </div>`;
}

function buildPopoverHtml(dateStr, timeStr) {
  const norm = normalizeDateDDMMYYYY(dateStr || getClinicAnchorDateDDMMYYYY());
  const t = normalizeTime12hView(timeStr || '');
  const matches = state.appointments.filter(
    (a) => a.date === norm && normalizeTime12hView(a.time) === t && String(a.status || '').toLowerCase() !== 'cancelled'
  );
  if (matches.length) {
    const cards = matches.map((appt, idx) => {
      const effStatus = getEffectiveAppointmentStatus(appt);
      const stLower = String(effStatus || '').toLowerCase();
      const isFinal = stLower === 'completed' || stLower === 'cancelled' || stLower === 'no-show';
      const isCheckedIn = stLower === 'checked in';
      const digits = store.normalizePhone(appt.mobile || '');
      const dialCode = String((state && state.dialCode) || (state && state.doctor && state.doctor.dialCode) || '91').replace(/\D/g, '') || '91';
      const waDigits = digits.length === 10 ? `${dialCode}${digits}` : digits;
      const waText = encodeURIComponent(`Hi ${appt.title}, reminder for your dental appointment on ${formatDisplayDate(appt.date)} at ${appt.time}.`);
      const waBtn = digits.length >= 10
        ? `<a href="https://wa.me/${waDigits}?text=${waText}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-success" aria-label="Send WhatsApp reminder to ${esc(appt.title)}" data-ui-event="recall_whatsapp"><i class="fab fa-whatsapp" aria-hidden="true"></i> WhatsApp</a>`
        : '';
      const checkInBtn = (!isFinal && !isCheckedIn)
        ? `<button type="button" class="btn btn-sm btn-outline-primary" hx-post="/home/patientcheckin?patientID=${encodeURIComponent(appt.patientId)}&appointmentID=${encodeURIComponent(appt.id)}&userID=${encodeURIComponent(appt.doctorId || '17472')}" hx-swap="none" data-ui-toast="Patient checked in" data-ui-sync="checkin" data-ui-event="check_in">Check In</button>`
        : '';
      const cancelBtn = !isFinal
        ? `<button type="button" class="btn btn-xs btn-outline-danger ui-cancel-btn-compact" data-appt-cancel-id="${esc(appt.id)}" data-prev-status="${esc(appt.status || 'Confirmed')}" data-ui-action="cancel-appt">Cancel</button>`
        : '';
      const stepperBtns = ['Confirmed', 'Checked In', 'In Chair', 'Completed'].map((st) => {
        const isCurrent = stLower === st.toLowerCase() || (st === 'Confirmed' && stLower === 'scheduled');
        const stepCls = `ui-status-step${isCurrent ? ' is-active' : ''}`;
        const toast = st === 'Completed' ? 'Visit completed' : `Status set to ${st}`;
        const stepVals = esc(JSON.stringify({ id: appt.id, status: st }));
        const disAttr = (st === 'Checked In' && isFinal) ? ' disabled' : '';
        return `<button type="button" class="${stepCls}" hx-post="/home/appointmentstatus" hx-vals='${stepVals}' hx-swap="none" data-ui-sync="appointment" data-ui-toast="${esc(toast)}" data-ui-event="status_step" aria-pressed="${isCurrent ? 'true' : 'false'}"${isCurrent ? ' aria-current="step"' : ''}${disAttr}>${esc(st)}</button>`;
      }).join('');
      const statusStepper = `<div class="ui-status-stepper" role="group" aria-label="Appointment status">${stepperBtns}</div>`;
      return `
      <div${idx > 0 ? ' class="ui-popover-sep"' : ''}>
        <div class="ui-popover-head">
          <a class="ui-fw-700 ui-text-teal ui-fs-15" href="/patient/detail?patientid=${encodeURIComponent(appt.patientId)}">${esc(appt.title)}</a>
          ${apptStatusChip(effStatus)}
        </div>
        <div class="ui-fs-13 ui-text-secondary ui-leading-relaxed ui-tabular-nums">
          <div><i class="far fa-clock mr-1" aria-hidden="true"></i> ${esc(appt.time)} (${esc(appt.duration)} mins)${appt.locationName ? ` · <strong>${esc(appt.locationName)}</strong>` : ''}</div>
          <div><i class="fas fa-mobile-alt mr-1" aria-hidden="true"></i> ${esc(appt.mobile)}</div>
          <div><i class="fas fa-user-md mr-1" aria-hidden="true"></i> ${esc(appt.doctorName)}</div>
          <div><i class="fas fa-medkit mr-1" aria-hidden="true"></i> ${esc(appt.treatment || 'Consultation')}</div>
          ${renderPatientAlertBadgeHtml(appt.patientId, appt.medicalAlerts)}
        </div>
        ${statusStepper}
        <div class="ui-day-note-chip-row">
          ${checkInBtn}
          <a href="/dental/consultation?patientid=${encodeURIComponent(appt.patientId)}" class="btn btn-sm btn-primary flex-fill">Consult</a>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-ui-action="quick-book" data-qb-event-id="${esc(appt.id)}" data-qb-patient-id="${esc(appt.patientId)}" data-qb-date="${esc(appt.date)}" data-qb-time="${esc(appt.time)}">Edit</button>
          ${waBtn}
          ${cancelBtn}
        </div>
      </div>`;
    }).join('');
    return `<div class="ui-popover-card--wide">${cards}</div>`;
  }
  return `<div class="ui-popover-card">
    <div class="ui-fw-600 ui-mb-6px">Slot Available — ${esc(t || 'Open')}</div>
    <div class="ui-fs-12 ui-text-muted ui-mb-4px">Date: ${esc(formatDisplayDate(norm))}</div>
    <div class="ui-fs-12 ui-text-secondary ui-mb-8px">${esc((state.doctor && state.doctor.name) || 'Doctor')}</div>
    <button type="button" class="btn btn-sm btn-primary btn-block" data-ui-action="quick-book" data-qb-date="${esc(norm)}" data-qb-time="${esc(t)}">Book Appointment</button>
  </div>`;
}

function queueStatusRank(statusLabel) {
  const s = String(statusLabel || '').trim().toLowerCase();
  if (s === 'in chair' || s === 'in progress' || s === 'consulting') return 0;
  if (s === 'checked in' || s === 'waiting') return 1;
  if (s === 'completed' || s === 'cancelled' || s === 'canceled' || s === 'no-show' || s === 'no show') return 3;
  return 2;
}

function computeElapsedWaitMins(checkinTimeStr, checkinDateStr) {
  const rawTime = String(checkinTimeStr || '').trim();
  if (!rawTime || !/^\d{1,2}:\d{1,2}/.test(rawTime)) return null;
  if (env && env.CLINIC_DEMO_DATE) return null;
  const todayIST = store.getClinicTodayDDMMYYYY(env);
  const chkDate = checkinDateStr ? normalizeDateDDMMYYYY(checkinDateStr) : todayIST;
  if (chkDate && todayIST && chkDate !== todayIST) return null;
  const chkMins = store.parseTimeMinutes(rawTime);
  const nowMins = store.getClinicNowMinutes();
  const diff = nowMins - chkMins;
  if (!Number.isFinite(diff) || diff < 0 || diff > 720) return null;
  return diff;
}

function getWaitPillMeta(mins) {
  if (mins === null || mins === undefined || !Number.isFinite(mins)) return null;
  if (mins >= 35) {
    return { cls: 'ui-badge-error', icon: 'fas fa-exclamation-triangle', text: `${mins}m wait` };
  }
  if (mins >= 20) {
    return { cls: 'ui-badge-warning', icon: 'far fa-clock', text: `${mins}m wait` };
  }
  if (mins === 0) {
    return { cls: 'ui-badge-neutral', icon: 'far fa-clock', text: 'Just in' };
  }
  return { cls: 'ui-badge-neutral', icon: 'far fa-clock', text: `${mins}m` };
}

function computeAvgWaitMins(checkins) {
  const waits = [];
  for (const c of checkins || []) {
    const mins = computeElapsedWaitMins(c && c.time, c && c.checkinDate);
    if (mins !== null) waits.push(mins);
  }
  if (!waits.length) return null;
  return Math.round(waits.reduce((a, b) => a + b, 0) / waits.length);
}

function buildTodayBreakdown(dateFilter) {
  const normFilter = dateFilter ? normalizeDateDDMMYYYY(dateFilter) : '';
  const appts = (state.appointments || [])
    .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled')
    .filter((a) => !normFilter || a.date === normFilter);
  let done = 0;
  let waiting = 0;
  let upcoming = 0;
  const seenApptIds = new Set();
  for (const a of appts) {
    if (a && a.id) seenApptIds.add(String(a.id));
    const st = String(getEffectiveAppointmentStatus(a) || '').trim().toLowerCase();
    if (st === 'completed' || st === 'no-show' || st === 'no show') {
      done += 1;
    } else if (st === 'in chair' || st === 'in progress' || st === 'consulting' || st === 'checked in' || st === 'waiting') {
      waiting += 1;
    } else {
      upcoming += 1;
    }
  }
  const todayIST = getClinicAnchorDateDDMMYYYY();
  const includeWalkins = !normFilter || normFilter === todayIST;
  if (includeWalkins) {
    for (const c of state.checkins || []) {
      const aid = c && c.appointmentId ? String(c.appointmentId) : '';
      if (!aid || !seenApptIds.has(aid)) waiting += 1;
    }
  }
  return {
    done,
    waiting,
    upcoming,
    total: done + waiting + upcoming,
    avgWaitMins: computeAvgWaitMins(state.checkins || [])
  };
}

function buildTodayAppointmentsHtml(readPartial, dateFilter) {
  let html = readPartial('todayappointments.html');
  const normFilter = dateFilter ? normalizeDateDDMMYYYY(dateFilter) : '';
  const list = state.appointments
    .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled')
    .filter((a) => !normFilter || a.date === normFilter)
    .slice()
    .sort((a, b) => {
      const ra = queueStatusRank(getEffectiveAppointmentStatus(a));
      const rb = queueStatusRank(getEffectiveAppointmentStatus(b));
      if (ra !== rb) return ra - rb;
      return store.compareAppointmentsChronological(a, b);
    });
  const breakdown = buildTodayBreakdown(dateFilter);

  const anchorDate = getClinicAnchorDateDDMMYYYY();
  const scopeQuery = normFilter ? '' : '&scope=all';
  const noShowCounts = new Map();
  for (const ap of state.appointments || []) {
    if (String(ap.status || '').trim().toLowerCase() === 'no-show' && ap.patientId) {
      const k = String(ap.patientId);
      noShowCounts.set(k, (noShowCounts.get(k) || 0) + 1);
    }
  }
  const rows = list.map((a) => {
    const activeCheckin = getCheckinForAppointment(a);
    const statusLabel = getEffectiveAppointmentStatus(a);
    const statusLower = statusLabel.toLowerCase();
    const isCheckedIn = statusLower === 'checked in';
    const isInChair = statusLower === 'in chair';
    const isFinalStatus = statusLower === 'completed' || statusLower === 'cancelled' || statusLower === 'no-show';
    const dateTag = a.date === anchorDate ? 'Today' : formatDisplayDate(a.date);
    const nsCount = Math.max(Number(a.noShowCount || 0), noShowCounts.get(String(a.patientId)) || 0);
    const nsBadge = nsCount >= 2
      ? ` <span class="ui-badge ui-badge-warning ui-text-xs tabular-nums" title="${nsCount} previous no-shows"><i class="fas fa-user-times" aria-hidden="true"></i> ${nsCount} No-Shows</span>`
      : '';
    const labBadge = (a.labWarning || a.labNotReady)
      ? ` <span class="ui-badge ui-badge-error ui-text-xs" title="${esc(a.labWarning || 'Lab work not ready for fitting visit')}"><i class="fas fa-flask" aria-hidden="true"></i> Lab Not Ready</span>`
      : '';
    const queueBtn = isFinalStatus
      ? ''
      : ((isInChair || isCheckedIn)
        ? `<button type="button" class="btn btn-outline-success ui-sched-btn" hx-post="/home/appointmentstatus" hx-vals='${esc(JSON.stringify({ id: a.id, status: 'Completed' }))}' hx-swap="none" data-ui-toast="Visit completed" data-ui-sync="appointment">Complete</button>`
        : `<button type="button" class="btn btn-outline-secondary ui-sched-btn" hx-post="/home/patientcheckin?patientID=${encodeURIComponent(a.patientId)}&appointmentID=${encodeURIComponent(a.id)}&userID=${encodeURIComponent(a.doctorId || '17472')}${scopeQuery}" hx-swap="none" data-ui-toast="Patient checked in" data-ui-sync="checkin" data-ui-event="check_in">Check In</button>`);
    const primaryBtn = isFinalStatus
      ? `<a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" class="btn btn-outline-secondary ui-sched-btn">Chart</a>`
      : ((!isCheckedIn && !isInChair)
        ? `<button type="button" class="btn btn-primary ui-sched-btn" data-ui-action="checkin-consult" data-patient-id="${esc(a.patientId)}" data-appt-id="${esc(a.id)}" data-user-id="${esc(a.doctorId || '17472')}" title="Check in and open consultation in 1 click">Check In &amp; Consult</button>`
        : `<button type="button" class="btn btn-xs btn-outline-danger ui-sched-btn ui-cancel-btn-compact" data-appt-cancel-id="${esc(a.id)}" data-prev-status="${esc(a.status || 'Checked In')}" data-ui-action="cancel-appt">Cancel</button>`);
    return `
    <tr class="PatientAppointmentRow" data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}">
      <td class="ui-sched-cell" data-label="Appointment">
        <div class="ui-sched-card">
          <div class="ui-sched-top">
            <span class="ui-sched-time tabular-nums"><span class="text-muted font-weight-normal">${esc(dateTag)} ·</span> ${esc(normalizeTime12hView(a.time))}</span>
            ${apptStatusChip(statusLabel)}
          </div>
          <div class="ui-sched-info">
            <a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" class="ui-sched-name">${esc(a.title)}</a>${nsBadge}${labBadge}
            <div class="ui-sched-meta">${esc(a.treatment || 'Consultation')} · <span class="tabular-nums">${esc(a.mobile)}</span></div>
            ${renderPatientAlertBadgeHtml(a.patientId, a.medicalAlerts)}
          </div>
          <div class="ui-sched-actions">
            ${queueBtn}
            ${primaryBtn}
            ${isFinalStatus ? '' : `<button type="button" class="btn btn-outline-secondary ui-sched-btn ui-sched-btn-icon" title="Reschedule or edit appointment" aria-label="Edit appointment for ${esc(a.title)}" data-ui-action="quick-book" data-qb-event-id="${esc(a.id)}" data-qb-patient-id="${esc(a.patientId)}" data-qb-date="${esc(a.date)}" data-qb-time="${esc(a.time)}"><i class="far fa-edit" aria-hidden="true"></i></button>`}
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
          <button type="button" class="btn btn-sm btn-outline-primary" data-ui-action="quick-book">+ Book Appointment</button>
        </div>
      </div>`;

  const scheduleBlock = `<div class="ui-today-schedule" data-schedule-count="${list.length}" data-queue-done="${breakdown.done}" data-queue-waiting="${breakdown.waiting}" data-queue-upcoming="${breakdown.upcoming}">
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
    return `<div class="ui-empty-state" data-checkin-count="0" data-avg-wait-mins="">
      <div class="ui-empty-state-title">Clear chairside queue</div>
      <p class="ui-empty-state-desc">No patients are waiting right now. Book a walk-in slot or check in from Scheduled Appointments.</p>
      <div class="ui-empty-state-actions">
        <button type="button" class="btn btn-sm btn-primary" data-ui-action="quick-book">Book Slot</button>
      </div>
    </div>`;
  }
  const avgWaitMins = computeAvgWaitMins(state.checkins);
  const avgHeader = '';
  const items = state.checkins.map((c) => {
    const waitMins = computeElapsedWaitMins(c.time, c.checkinDate);
    const waitMeta = getWaitPillMeta(waitMins);
    const waitPillHtml = waitMeta
      ? `<span class="ui-badge ${waitMeta.cls} ui-text-xs ui-wait-pill tabular-nums" data-wait-mins="${waitMins}" title="Elapsed wait time"><i class="${waitMeta.icon}" aria-hidden="true"></i> ${esc(waitMeta.text)}</span>`
      : '';
    return `
    <div class="ui-checkin-card" data-checkinid="${esc(c.checkInId)}" data-appointmentid="${esc(c.appointmentId || '')}" data-patientid="${esc(c.patientId)}" data-checkin-time="${esc(c.time || '')}" data-checkin-date="${esc(c.checkinDate || '')}">
      <div class="ui-checkin-top ui-flex-wrap">
        <a href="/patient/detail?patientid=${encodeURIComponent(c.patientId)}" class="ui-sched-name">${esc(c.patientName)}</a>
        <div class="d-inline-flex align-items-center ui-gap-1 ui-shrink-0">
          ${waitPillHtml}
          <span class="ui-checkin-time tabular-nums"><i class="far fa-clock" aria-hidden="true"></i> ${esc(c.time)}</span>
        </div>
      </div>
      ${renderPatientAlertBadgeHtml(c.patientId, c.medicalAlerts)}
      <div class="ui-checkin-bottom">
        <span class="ui-checkin-mobile tabular-nums">${esc(c.mobile || '')}</span>
        <div class="ui-sched-actions">
          <a href="/dental/consultation?patientid=${encodeURIComponent(c.patientId)}" class="btn btn-primary ui-sched-btn">Consult</a>
          <button type="button" class="btn btn-outline-success ui-sched-btn" hx-post="/home/patientcheckout?patientCheckInID=${encodeURIComponent(c.checkInId)}&appointmentID=${encodeURIComponent(c.appointmentId || '')}" hx-swap="none" data-ui-toast="Patient checked out — visit completed" data-ui-sync="checkin">Check Out</button>
        </div>
      </div>
    </div>`;
  }).join('');
  return `<div class="ui-checkin-list" role="region" data-checkin-count="${state.checkins.length}" data-avg-wait-mins="${avgWaitMins !== null ? avgWaitMins : ''}" aria-label="Checked-in patients">${avgHeader}${items}</div>`;
}

function buildRecentActivityHtml(totalActiveCount = null) {
  const activePatients = state.patients.filter((p) => p.active !== false).slice(0, 12);
  const countVal = totalActiveCount !== null && totalActiveCount !== undefined
    ? Number(totalActiveCount) || 0
    : state.patients.filter((p) => p.active !== false).length;
  if (!activePatients.length) {
    return `<div id="recentActivityTable" data-active-count="${countVal}" class="ui-empty-state"><div class="ui-empty-state-title">No patients registered yet</div><p class="ui-empty-state-desc">Add your first patient to start scheduling, charting, and billing in your clinic workspace.</p><div class="ui-empty-state-actions"><button type="button" class="btn btn-sm btn-primary" data-ui-action="new-patient">+ Add Patient</button></div></div>`;
  }
  const rows = activePatients.map((p, idx) => {
    const safeClipId = `${String(p.id || '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'row'}_${idx}`;
    const nameParts = String(p.fullName || 'P').replace(/^(dr|prof|mr|ms|mrs)\.?\s+/i, '').trim().split(/\s+/).filter(Boolean);
    const initials = nameParts.length >= 2
      ? (nameParts[0][0] + nameParts[nameParts.length - 1][0]).toUpperCase()
      : (nameParts[0] || 'P').slice(0, 2).toUpperCase();
    return `
    <tr class="dashboardPatientDetail" data-url="/patient/detail?patientid=${encodeURIComponent(p.id)}">
      <td class="ui-wrap-normal-force" data-label="Patient">
        <div class="ui-recent-row">
          <div class="ui-recent-main">
            <a href="/patient/detail?patientid=${encodeURIComponent(p.id)}" class="ui-recent-avatar" aria-hidden="true" tabindex="-1">${esc(initials)}</a>
            <div class="ui-recent-meta">
              <a href="/patient/detail?patientid=${encodeURIComponent(p.id)}" class="recentPatientName">${esc(p.fullName)}</a>
              <div class="RecentPatientMobileNumber tabular-nums"><i class="fas fa-mobile-alt recentPatientMobileIcon" aria-hidden="true"></i><span>${esc(p.mobile)}</span></div>
            </div>
            <button type="button" class="ui-heart-btn" data-ui-pin-patient="${esc(p.id)}" aria-pressed="false" aria-label="Pin ${esc(p.fullName)}" title="Pin patient to top">
              <svg class="ui-heart-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <defs>
                  <clipPath id="uiHeartClip_${safeClipId}">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
                  </clipPath>
                </defs>
                <g clip-path="url(#uiHeartClip_${safeClipId})">
                  <path class="ui-heart-liquid" d="M-24 6 Q-18 2 -12 6 T0 6 T12 6 T24 6 T36 6 T48 6 L48 28 L-24 28 Z" fill="currentColor"/>
                </g>
                <path class="ui-heart-outline" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>
          <div class="ui-recent-actions" role="toolbar" aria-label="Quick actions for ${esc(p.fullName)}">
            <button type="button" class="dashboardCheckin ui-recent-pill" aria-label="Check In ${esc(p.fullName)}" data-id="${esc(p.id)}" title="Check In"><i class="fas fa-check-circle" aria-hidden="true"></i><span>Check In</span></button>
            <a class="dashboardConsultation ui-recent-pill ui-recent-pill-primary" href="/dental/consultation?patientid=${encodeURIComponent(p.id)}" aria-label="Consult ${esc(p.fullName)}" title="Start Consultation" data-url="/dental/consultation?patientid=${encodeURIComponent(p.id)}"><i class="fas fa-stethoscope" aria-hidden="true"></i><span>Consult</span></a>
            <button type="button" class="dashboardAppointment ui-recent-pill" aria-label="Book appointment for ${esc(p.fullName)}" data-url="${esc(p.fullName)}" data-id="${esc(p.id)}" title="Book Appointment"><i class="far fa-calendar-plus" aria-hidden="true"></i><span>Book</span></button>
            <button type="button" class="dashboardDeletePatient ui-recent-pill ui-recent-pill-danger" data-ui-self-confirm="1" aria-label="Delete ${esc(p.fullName)}" data-id="${esc(p.id)}" data-name="${esc(p.fullName)}" title="Delete Patient"><i class="fas fa-trash-alt" aria-hidden="true"></i></button>
          </div>
        </div>
      </td>
    </tr>`;
  }).join('');
  return `<div class="ui-overflow-hidden" id="recentActivityTable" data-active-count="${countVal}"><table class="table mb-0"><tbody>${rows}</tbody></table></div>`;
}

function buildAppointmentListPage(isPartial, readPage) {
  const checkedInByApptId = new Map();
  for (const c of state.checkins || []) {
    if (c && c.appointmentId) checkedInByApptId.set(String(c.appointmentId), String(c.checkInId || ''));
  }
  const effectiveListStatus = (a) => {
    const base = getEffectiveAppointmentStatus(a);
    const low = base.toLowerCase();
    if (low === 'completed' || low === 'cancelled' || low === 'no-show') return base;
    return (checkedInByApptId.has(String(a.id)) || low === 'checked in') ? 'Checked In' : base;
  };
  const sorted = (state.appointments || []).slice().sort((a, b) => {
    const ra = queueStatusRank(effectiveListStatus(a));
    const rb = queueStatusRank(effectiveListStatus(b));
    if (ra !== rb) return ra - rb;
    return store.compareAppointmentsChronological(a, b);
  });
  const rows = sorted.map((a) => {
    const baseStatus = getEffectiveAppointmentStatus(a);
    const baseLow = baseStatus.toLowerCase();
    const isFinal = baseLow === 'completed' || baseLow === 'cancelled' || baseLow === 'no-show';
    const checkinId = checkedInByApptId.get(String(a.id)) || '';
    const isCheckedIn = !isFinal && (Boolean(checkinId) || baseLow === 'checked in');
    const statusLabel = isCheckedIn ? 'Checked In' : baseStatus;
    const stLow = statusLabel.toLowerCase();
    const statusHtml = isCheckedIn
      ? '<span class="ui-status ui-status-inchair">Checked In</span>'
      : apptStatusChip(statusLabel);
    const actionsHtml = `<div class="ui-al-actions d-inline-flex align-items-center ui-gap-1-5">${isFinal
      ? `<a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" class="btn btn-sm btn-outline-secondary">Profile</a>`
      : `${isCheckedIn
        ? `<button type="button" class="btn btn-sm btn-outline-success al-btn-checkout" data-ui-self-confirm="1" data-appointmentid="${esc(a.id)}" data-checkinid="${esc(checkinId)}" data-patientid="${esc(a.patientId)}">Check Out</button>`
        : `<button type="button" class="btn btn-sm btn-outline-secondary al-btn-checkin" data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}">Check In</button>`
      }<a href="/dental/consultation?patientid=${encodeURIComponent(a.patientId)}" class="btn btn-sm btn-primary">Consult</a><details class="ui-row-more ui-more-menu position-relative d-inline-block">
        <summary class="btn btn-sm btn-outline-secondary" aria-label="More actions for ${esc(a.title || 'appointment')}">More &#9662;</summary>
        <div class="ui-row-more-menu ui-more-menu-panel card shadow-sm p-1" role="menu">
          <button type="button" role="menuitem" class="btn btn-xs btn-outline-secondary btn-block text-left al-btn-reschedule" data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}" data-date="${esc(a.date || '')}" data-time="${esc(a.time || '')}">Reschedule</button>
          <button type="button" role="menuitem" class="btn btn-xs btn-outline-success btn-block text-left al-btn-status" data-appointmentid="${esc(a.id)}" data-next-status="Completed">Complete</button>
          <button type="button" role="menuitem" class="btn btn-xs btn-outline-warning btn-block text-left al-btn-status" data-appointmentid="${esc(a.id)}" data-next-status="No-Show">No-Show</button>
          <button type="button" role="menuitem" class="btn btn-xs btn-outline-danger btn-block text-left al-btn-cancel" data-ui-self-confirm="1" data-appointmentid="${esc(a.id)}" data-patient="${esc(a.title || 'Patient')}">Cancel</button>
        </div>
      </details>`}</div>`;
    const { alerts } = getCombinedAlertsForItem(a.patientId, a.medicalAlerts);
    const alertBadgeHtml = renderPatientAlertBadgeHtml(a.patientId, a.medicalAlerts, 'ui-al-alert-badge');
    const cancelReasonNote = (stLow === 'cancelled' && a.cancelReason)
      ? `<div class="ui-text-xs ui-text-muted mt-1">Reason: ${esc(a.cancelReason)}</div>`
      : '';
    return `
    <tr data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}" data-status="${esc(stLow)}" data-cancel-reason="${esc(a.cancelReason || '')}" data-date="${esc(a.date || '')}" data-time="${esc(a.time || '')}" data-duration="${esc(a.duration || 15)}" data-medical-alerts="${esc(JSON.stringify(alerts))}">
      <td class="ui-tabular-nums" data-label="Date &amp; Time"><strong>${esc(formatDisplayDate(a.date))}</strong><br><span class="text-muted">${esc(a.time)} (${esc(a.duration)}m)</span></td>
      <td data-label="Patient"><div><a class="ui-fw-600" href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}">${esc(a.title)}</a><br><small class="text-muted ui-tabular-nums">${esc(a.mobile)}</small>${alertBadgeHtml}</div></td>
      <td data-label="Doctor">${esc(a.doctorName)}</td>
      <td data-label="Location">${esc(a.locationName)}</td>
      <td data-label="Treatment">${esc(a.treatment || 'Consultation')}</td>
      <td data-label="Status">${statusHtml}${cancelReasonNote}</td>
      <td class="ui-nowrap" data-label="Actions">${actionsHtml}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="7" data-label="Appointments" class="text-center text-muted py-4">No appointments scheduled. Click + Book Appointment to add one.</td></tr>';

  const table = `<div class="card p-3">
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h2 class="h5 m-0">Appointments (${sorted.length})</h2>
    </div>
    <div class="table-responsive" tabindex="0">
      <table class="table table-hover mb-0 ui-responsive-cards" id="AppointmentListTable">
        <thead><tr><th>Date &amp; Time</th><th>Patient</th><th>Doctor</th><th>Location</th><th>Treatment</th><th>Status</th><th>Actions</th></tr></thead>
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

  return {
    buildDayScrollHtml,
    buildAppointmentTimingsHtml,
    buildPopoverHtml,
    buildTodayAppointmentsHtml,
    buildTodayCheckinsHtml,
    buildTodayBreakdown,
    buildRecentActivityHtml,
    buildAppointmentListPage
  };
}

module.exports = {
  formatTime12h,
  normalizeTime12hView,
  timeToMinutes,
  buildClinicSlotsForDate,
  buildDayScrollHtmlStatic,
  createHomeViews
};
