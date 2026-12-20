const store = require('./store');
const { renderCurrencyOptionsHtml } = require('./shell');
const {
  normalizeDateDDMMYYYY,
  getClinicAnchorDateDDMMYYYY,
  parseDDMMYYYY,
  formatDisplayDate,
  formatDDMMYYYY,
  escapeHtml: esc
} = store;

const tokenCacheByCss = new Map();
function getTokenColor(varName, fallbackRgb = 'rgb(11, 100, 102)', tokensCss = '') {
  const src = String(tokensCss || '');
  let map = tokenCacheByCss.get(src);
  if (!map) {
    map = {};
    if (src) {
      for (const m of src.matchAll(/(--ui-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
        map[m[1].toLowerCase()] = m[2].trim();
      }
    }
    tokenCacheByCss.set(src, map);
  }
  return map[String(varName || '').toLowerCase()] || fallbackRgb;
}

const STATUS_CLASS = {
  confirmed: 'ui-status ui-status-confirmed',
  scheduled: 'ui-status ui-status-confirmed',
  waiting: 'ui-status ui-status-waiting',
  'in chair': 'ui-status ui-status-inchair',
  'checked in': 'ui-status ui-status-inchair',
  'checked-in': 'ui-status ui-status-inchair',
  completed: 'ui-status ui-status-done',
  cancelled: 'ui-status ui-status-cancelled',
  'no-show': 'ui-status ui-status-cancelled',
  voided: 'ui-status ui-status-cancelled',
  pending: 'ui-status ui-status-waiting',
  partial: 'ui-status ui-status-waiting',
  paid: 'ui-status ui-status-done',
  received: 'ui-status ui-status-done',
  delivered: 'ui-status ui-status-done',
  ordered: 'ui-status ui-status-inchair',
  new: 'ui-status ui-status-inchair'
};

const apptStatusChip = (status) => {
  const label = String(status || 'Confirmed');
  return `<span class="${STATUS_CLASS[label.toLowerCase()] || STATUS_CLASS.confirmed}">${esc(label)}</span>`;
};

const SETTINGS_SCHEMAS = {
  users: { title: 'Clinic Users & Practitioners', icon: 'fas fa-users', stateKey: 'users', cols: [['Name', 'name'], ['Role', 'role'], ['Email', 'email'], ['Mobile', 'mobile'], ['Status', 'status']] },
  locations: { title: 'Clinic Locations & Branches', icon: 'fas fa-map-marker-alt', stateKey: 'locationsList', cols: [['Code', 'code'], ['Branch Name', 'name'], ['City', 'city'], ['Phone', 'phone'], ['Status', 'status']] },
  fees: { title: 'Consultation Fees Schedule', icon: 'fas fa-rupee-sign', stateKey: 'feesList', cols: [['Code', 'code'], ['Fee Name', 'name'], ['Amount', 'amount'], ['Tax', 'tax'], ['Status', 'status']] },
  timings: { title: 'Doctor Timings & Schedule', icon: 'fas fa-calendar-alt', stateKey: 'appointmentTimingsList', cols: [['Day', 'day'], ['Morning', 'slot1'], ['Evening', 'slot2'], ['Slot', 'slotDuration'], ['Status', 'status']] },
  consents: { title: 'Clinical Consent Templates', icon: 'fas fa-file-alt', stateKey: 'consentsList', cols: [['Code', 'code'], ['Title', 'title'], ['Languages', 'languages'], ['Version', 'version'], ['Status', 'status']] },
  groups: { title: 'Patient Groups & Categories', icon: 'fas fa-tags', stateKey: 'groupsList', cols: [['Group', 'name'], ['Patients', 'count'], ['Discount', 'discount'], ['Status', 'status']] },
  procedures: { title: 'Procedures & Pricing Catalog', icon: 'fas fa-medkit', stateKey: 'proceduresMasterList', cols: [['Code', 'code'], ['Procedure', 'name'], ['Category', 'category'], ['Cost', 'cost'], ['Status', 'status']] },
  medical: { title: 'Medical Conditions Master', icon: 'fas fa-notes-medical', stateKey: 'medicalConditionsMaster', cols: [['Condition', 'name'], ['Alert', 'alertLevel'], ['Clinical Flag', 'flag'], ['Status', 'status']] },
  suppliers: { title: 'Suppliers & Dental Labs', icon: 'fas fa-truck-loading', stateKey: 'suppliersList', cols: [['Supplier', 'name'], ['Contact', 'contactPerson'], ['Phone', 'phone'], ['City', 'city'], ['Category', 'category']] },
  remedies: { title: 'Prescription Remedies Formulary', icon: 'fas fa-prescription-bottle-alt', stateKey: 'remediesMasterList', cols: [['Medicine', 'name'], ['Generic', 'generic'], ['Default Dosage', 'defaultDosage'], ['Category', 'category']] },
  packageremedies: { title: 'Package Remedies & Kits', icon: 'fas fa-boxes', stateKey: 'packageRemediesList', cols: [['Kit Name', 'name'], ['Items', 'items'], ['Indications', 'indications']] },
  referral: { title: 'Specialist Referral Directory', icon: 'fas fa-user-md', stateKey: 'referralsList', cols: [['Doctor', 'name'], ['Specialty', 'specialty'], ['Hospital', 'hospital'], ['Phone', 'phone']] }
};

const ALERT_BADGE = {
  critical: 'background:var(--ui-danger-soft);color:var(--ui-danger);border:1px solid var(--ui-danger-border);',
  high: 'background:var(--ui-saffron-soft);color:var(--ui-saffron-ink);border:1px solid var(--ui-saffron-border);',
  medium: 'background:var(--ui-mint);color:var(--ui-teal);border:1px solid var(--ui-teal-border);'
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function stripOuterSettingsH1(settingsPageHtml) {
  return String(settingsPageHtml || '').replace(/<h1\b[^>]*class="[^"]*ui-page-title[^"]*"[^>]*>[\s\S]*?<\/h1>/i, '');
}

function injectIntoSettingsShell(readPage, innerHtml, pageTitle, clinicName = 'Dentagram', activeKey = '') {
  let page = stripOuterSettingsH1(readPage('settings.html'));
  if (pageTitle) {
    page = page.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(pageTitle)} — ${esc(clinicName)}</title>`);
  }
  if (activeKey) {
    page = page.replace(/<!--\s*(?:UI_CLINIC_CHROME|UI_SHELL_HEADER)(?::active=[a-z0-9_-]+)?\s*-->/gi, `<!-- UI_CLINIC_CHROME:active=${esc(activeKey)} -->`);
  }
  return page.replace(/<!--new design start-->[\s\S]*?<!--new Design End-->/, innerHtml);
}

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
    const microBar = st && !isClosed
      ? `<span class="ui-day-bar${fillPct === 0 ? ' is-empty' : ''}" data-fill="${fillPct}" aria-hidden="true"><span class="ui-day-bar-fill" style="width:${fillPct}%;"></span></span>`
      : (isClosed ? '<span class="ui-day-bar ui-day-bar-closed" data-fill="0" aria-hidden="true"></span>' : '');
    const cls = `DayScrollItem${active}${isToday ? ' is-today' : ''}${isClosed ? ' is-closed' : ''}`;
    html += `<button type="button" class="${cls}" data-appointmentdate="${esc(ds)}"${isClosed ? ' data-closed="true"' : ''} hx-get="/home/getappointmenttimings?date=${encodeURIComponent(ds)}" hx-target="#AppointmentTimingsdiv" hx-swap="innerHTML" hx-sync="#AppointmentTimingsdiv:replace" onclick="if(window.uiSelectDayCard){window.uiSelectDayCard(this);}" aria-pressed="${i === 0 ? 'true' : 'false'}">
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

const SETTINGS_FIELD_DEFS = {
  status: { type: 'select', options: ['Active', 'Inactive'] },
  role: { type: 'select', options: ['Doctor / Clinic Admin', 'Associate Dentist', 'Dental Hygienist', 'Clinic Assistant', 'Receptionist'] },
  alertLevel: { type: 'select', options: ['Critical', 'High', 'Medium', 'Low'] },
  email: { type: 'email' },
  phone: { type: 'tel' },
  mobile: { type: 'tel' },
  count: { type: 'number' }
};

const SETTINGS_NAME_PLACEHOLDERS = {
  users: 'e.g. Dr. Ananya Menon',
  locations: 'e.g. R.S. Puram Branch',
  fees: 'e.g. Follow-up Consultation',
  groups: 'e.g. Senior Citizen Care',
  procedures: 'e.g. Root Canal Treatment',
  medical: 'e.g. Hypothyroidism',
  suppliers: 'e.g. Precision Dental Craft Lab',
  remedies: 'e.g. Cefixime 200mg',
  packageremedies: 'e.g. Post-Extraction Kit',
  referral: 'e.g. Dr. Aravind Kumar'
};

const SETTINGS_CODE_PLACEHOLDERS = {
  locations: 'e.g. BRN-03',
  fees: 'e.g. FEE-03',
  consents: 'e.g. CON-05',
  procedures: 'e.g. RCT-02'
};

const SETTINGS_PLACEHOLDERS = {
  code: 'e.g. CODE-01',
  category: 'e.g. Endodontics',
  cost: 'e.g. 1500',
  amount: 'e.g. 500',
  tax: 'e.g. 0%',
  email: 'doctor@clinic.local',
  mobile: '9876543210',
  phone: '9876543210',
  city: 'e.g. Coimbatore',
  specialty: 'e.g. Endodontist',
  hospital: 'Clinic / Hospital name',
  contactPerson: 'Coordinator name',
  flag: 'e.g. Bleeding / Allergy caution',
  generic: 'e.g. Amoxicillin',
  defaultDosage: 'e.g. 1-0-1 (5 Days)',
  items: 'Comma-separated medicines',
  indications: 'e.g. Post-extraction care',
  languages: 'e.g. English, Spanish',
  version: 'e.g. v1.0',
  title: 'Enter title',
  day: 'e.g. Mon - Sat',
  slot1: '09:00 AM - 01:00 PM',
  slot2: '04:00 PM - 08:30 PM',
  slotDuration: '15 mins',
  discount: 'e.g. 10%',
  count: '0'
};

const SETTINGS_REQUIRED_FIELDS = {
  users: ['name', 'role', 'email'],
  locations: ['code', 'name'],
  fees: ['code', 'name', 'amount'],
  timings: ['day', 'slot1'],
  consents: ['code', 'title'],
  groups: ['name'],
  procedures: ['code', 'name', 'cost'],
  medical: ['name', 'alertLevel'],
  suppliers: ['name'],
  remedies: ['name', 'defaultDosage'],
  packageremedies: ['name', 'items'],
  referral: ['name']
};

function renderSettingsFieldControl(idPrefix, label, field, val = '', required = false, schemaKey = '') {
  const def = SETTINGS_FIELD_DEFS[field];
  const id = `${idPrefix}_${field}`;
  const req = required ? ' required' : '';
  if (def && def.type === 'select') {
    const options = (schemaKey === 'timings' && field === 'status')
      ? ['Open', 'Half Day', 'Closed']
      : def.options;
    const opts = options.map((opt) => `<option value="${esc(opt)}"${String(val) === opt ? ' selected' : ''}>${esc(opt)}</option>`).join('');
    return `<select id="${esc(id)}" name="${esc(field)}" class="form-control form-control-sm"${req}>${opts}</select>`;
  }
  const inputType = (def && def.type) || 'text';
  const ph = (field === 'name' ? SETTINGS_NAME_PLACEHOLDERS[schemaKey] : '')
    || (field === 'code' ? SETTINGS_CODE_PLACEHOLDERS[schemaKey] : '')
    || SETTINGS_PLACEHOLDERS[field]
    || `Enter ${String(label || '').toLowerCase()}`;
  return `<input id="${esc(id)}" name="${esc(field)}" type="${esc(inputType)}" class="form-control form-control-sm" placeholder="${esc(ph)}" value="${esc(val)}"${req}>`;
}

const SOCIAL_POSTERS = [
  { category: 'Dussehra', title: 'Dussehra', img: '/uploads/ImageCategories/Dussehra/Display/Dussehra.jpg' },
  { category: 'Independence Day', title: 'Happy Independence Day', img: '/uploads/ImageCategories/Independence Day/Display/IndependenceDay.jpg' },
  { category: 'Christmas', title: 'Christmas', img: '/uploads/ImageCategories/Christmas/Display/Christmas.png' },
  { category: 'Republic Day', title: 'Republic Day', img: '/uploads/ImageCategories/Republic Day/Display/RepublicDay.jpg' },
  { category: 'Holi', title: 'Holi', img: '/uploads/ImageCategories/Holi/Display/Holi.jpg' },
  { category: 'Shivratri', title: 'Shivratri', img: '/uploads/ImageCategories/Shivratri/Display/Shivratri.jpg' },
  { category: 'World Environment Day', title: 'World Environment Day', img: '/uploads/ImageCategories/World Environment Day/Display/EnvironmentDay.jpg' },
  { category: 'Ganesh Chaturthi', title: 'Ganesh Chaturthi', img: '/uploads/ImageCategories/Ganesh Chaturthi/Display/Ganesh.png' },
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
        <img class="img-responsive" alt="${esc(p.title)} clinic poster" src="${esc(p.img)}" loading="lazy" decoding="async" style="width:100%;height:auto;border-radius:10px 10px 0 0;">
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

function generateSocialImageSvg(title, category, kind = '', tokensCss = '', doctor = null) {
  const cleanTitle = decodeURIComponent(String(title || 'Healthy Smiles, Every Day'))
    .replace(/\.(png|jpe?g|gif|svg)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  const cleanCat = decodeURIComponent(String(category || 'Dental Care')).trim();
  const clinicTitle = (doctor && (doctor.clinicName || (doctor.name ? `${doctor.name} Dental Clinic` : ''))) || 'Dentagram Dental Clinic';
  const branchSub = (doctor && Array.isArray(doctor.locations) && doctor.locations.length)
    ? doctor.locations.map((l) => l.name).filter(Boolean).join(' · ')
    : ((doctor && doctor.city) ? doctor.city : 'Dental Care & Preventive Clinic');
  const lowCat = cleanCat.toLowerCase();
  const lowTitle = cleanTitle.toLowerCase();

  const teal = getTokenColor('--ui-teal', 'rgb(11, 100, 102)', tokensCss);
  const tealDark = getTokenColor('--ui-teal-dark', 'rgb(8, 81, 83)', tokensCss);
  const mint = getTokenColor('--ui-mint', 'rgb(224, 240, 238)', tokensCss);
  const mintSoft = getTokenColor('--ui-mint-soft', 'rgb(240, 247, 246)', tokensCss);
  const okColor = getTokenColor('--ui-ok', 'rgb(11, 122, 67)', tokensCss);
  const okDark = getTokenColor('--ui-ok-dark', 'rgb(8, 94, 51)', tokensCss);
  const okSoft = getTokenColor('--ui-ok-soft', 'rgb(230, 244, 236)', tokensCss);
  const saffron = getTokenColor('--ui-saffron', 'rgb(217, 138, 26)', tokensCss);
  const saffronSoft = getTokenColor('--ui-saffron-soft', 'rgb(253, 243, 223)', tokensCss);
  const saffronInk = getTokenColor('--ui-saffron-ink', 'rgb(133, 77, 14)', tokensCss);
  const danger = getTokenColor('--ui-danger', 'rgb(180, 35, 24)', tokensCss);
  const dangerSoft = getTokenColor('--ui-danger-soft', 'rgb(252, 236, 235)', tokensCss);
  const onAccent = getTokenColor('--ui-on-accent', 'rgb(255, 255, 255)', tokensCss);
  const ink = getTokenColor('--ui-ink', 'rgb(18, 33, 31)', tokensCss);
  const inkSec = getTokenColor('--ui-ink-secondary', 'rgb(62, 80, 77)', tokensCss);
  const surface = getTokenColor('--ui-surface', 'rgb(255, 255, 255)', tokensCss);
  const enamel = getTokenColor('--ui-enamel', 'rgb(246, 248, 248)', tokensCss);

  const toothShape = (cx, cy, sc = 1, fill = surface, stroke = teal) =>
    `<g transform="translate(${cx},${cy}) scale(${sc})"><path d="M0-34 C-18-34-30-22-30-4 C-30 14-20 34-14 44 C-10 50-4 46-2 30 C-1 22 1 22 2 30 C4 46 10 50 14 44 C20 34 30 14 30-4 C30-22 18-34 0-34 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/></g>`;

  if (kind === 'guide') {
    let diagram = '';
    let bgTop = mintSoft;
    let bgBot = mint;
    let accent = teal;
    if (/endo|root/.test(lowCat + lowTitle)) {
      bgTop = saffronSoft; bgBot = enamel; accent = saffronInk;
      diagram = `${toothShape(300, 178, 2.0, surface, tealDark)}
        <path d="M300 118 C294 148 286 184 282 246 M300 118 C306 148 314 184 318 246" stroke="${danger}" stroke-width="5" stroke-linecap="round" fill="none"/>
        <ellipse cx="300" cy="126" rx="16" ry="12" fill="${saffron}" fill-opacity="0.35" stroke="${saffronInk}" stroke-width="2"/>
        <line x1="364" y1="126" x2="438" y2="126" stroke="${inkSec}" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="444" y="130" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Cleaned Pulp Chamber</text>
        <line x1="322" y1="218" x2="438" y2="218" stroke="${inkSec}" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="444" y="222" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Sealed Root Canals</text>`;
    } else if (/implant/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = enamel; accent = tealDark;
      diagram = `<rect x="140" y="210" width="320" height="82" rx="14" fill="${dangerSoft}" stroke="${danger}" stroke-opacity="0.3"/>
        <path d="M276 196 L324 196 L316 276 L284 276 Z" fill="${inkSec}"/>
        <path d="M276 214 H324 M278 232 H322 M280 250 H320 M282 268 H318" stroke="${mint}" stroke-width="3"/>
        <path d="M268 118 C268 96 332 96 332 118 L328 190 L272 190 Z" fill="${surface}" stroke="${teal}" stroke-width="3"/>
        <text x="352" y="148" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Zirconia Crown</text>
        <text x="352" y="246" fill="${ink}" font-family="system-ui, sans-serif" font-size="13" font-weight="600">Titanium Fixture</text>`;
    } else if (/ortho|brace|aligner/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = mint; accent = teal;
      diagram = `${toothShape(200, 175, 1.35, surface, teal)}${toothShape(300, 170, 1.45, surface, teal)}${toothShape(400, 175, 1.35, surface, teal)}
        <path d="M135 168 Q300 182 465 168" fill="none" stroke="${tealDark}" stroke-width="3.5"/>
        <rect x="190" y="160" width="20" height="16" rx="3" fill="${saffron}"/><rect x="290" y="162" width="20" height="16" rx="3" fill="${saffron}"/><rect x="390" y="160" width="20" height="16" rx="3" fill="${saffron}"/>`;
    } else if (/hygiene|brush|floss/.test(lowCat + lowTitle)) {
      bgTop = okSoft; bgBot = enamel; accent = okDark;
      diagram = `${toothShape(260, 180, 1.75, surface, okDark)}
        <rect x="315" y="142" width="160" height="16" rx="8" fill="${teal}" transform="rotate(-12 395 150)"/>
        <path d="M322 146 L326 124 M334 143 L338 121 M346 140 L350 118 M358 138 L362 116" stroke="${okColor}" stroke-width="4" stroke-linecap="round"/>
        <path d="M170 112 L175 128 L190 132 L175 136 L170 152 L165 136 L150 132 L165 128 Z" fill="${saffron}"/>`;
    } else if (/periodont|gum|scal/.test(lowCat + lowTitle)) {
      bgTop = okSoft; bgBot = mintSoft; accent = tealDark;
      diagram = `${toothShape(230, 168, 1.45, surface, teal)}${toothShape(370, 168, 1.45, surface, teal)}
        <path d="M120 202 Q175 178 230 200 Q300 172 370 200 Q425 178 480 202 L480 286 L120 286 Z" fill="${dangerSoft}" stroke="${danger}" stroke-width="2" stroke-opacity="0.45"/>
        <path d="M150 120 Q168 108 186 120 M144 134 Q168 118 192 134" fill="none" stroke="${teal}" stroke-width="2.5" stroke-linecap="round"/>`;
    } else if (/surg|extract|emerg/.test(lowCat + lowTitle)) {
      bgTop = dangerSoft; bgBot = enamel; accent = danger;
      diagram = `<circle cx="300" cy="182" r="88" fill="${surface}" stroke="${danger}" stroke-opacity="0.35" stroke-width="2.5"/>
        <rect x="284" y="132" width="32" height="100" rx="8" fill="${danger}"/><rect x="250" y="166" width="100" height="32" rx="8" fill="${danger}"/>`;
    } else if (/prostho|crown|bridge|denture/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = enamel; accent = tealDark;
      diagram = `${toothShape(195, 184, 1.35, enamel, inkSec)}${toothShape(300, 180, 1.45, surface, teal)}${toothShape(405, 184, 1.35, enamel, inkSec)}
        <path d="M168 138 C168 112 222 112 222 138 L244 138 C254 112 346 112 356 138 L378 138 C378 112 432 112 432 138 L428 164 L172 164 Z" fill="${mint}" stroke="${tealDark}" stroke-width="2.5"/>`;
    } else if (/pediatric|child|sealant/.test(lowCat + lowTitle)) {
      bgTop = saffronSoft; bgBot = mintSoft; accent = saffronInk;
      diagram = `${toothShape(300, 182, 1.9, surface, teal)}
        <path d="M254 130 Q278 148 300 132 Q322 148 346 130" fill="none" stroke="${saffron}" stroke-width="7" stroke-linecap="round"/>
        <circle cx="176" cy="116" r="14" fill="${okSoft}" stroke="${okColor}" stroke-width="2"/>
        <path d="M170 116 L175 121 L184 111" fill="none" stroke="${okDark}" stroke-width="2.5" stroke-linecap="round"/>`;
    } else if (/cosmetic|whiten/.test(lowCat + lowTitle)) {
      bgTop = mintSoft; bgBot = saffronSoft; accent = teal;
      diagram = `${toothShape(220, 182, 1.35, surface, teal)}${toothShape(300, 176, 1.5, surface, teal)}${toothShape(380, 182, 1.35, surface, teal)}
        <path d="M165 110 L170 124 L184 129 L170 134 L165 148 L160 134 L146 129 L160 124 Z" fill="${saffron}"/>
        <path d="M435 104 L439 115 L450 119 L439 123 L435 134 L431 123 L420 119 L431 115 Z" fill="${teal}"/>`;
    } else {
      bgTop = mintSoft; bgBot = enamel; accent = teal;
      diagram = `<path d="M300 84 L388 118 V186 C388 238 348 276 300 296 C252 276 212 238 212 186 V118 Z" fill="${surface}" stroke="${teal}" stroke-width="3"/>
        ${toothShape(300, 184, 1.4, mintSoft, tealDark)}`;
    }
    const safeCat = esc(cleanCat.slice(0, 28).toUpperCase());
    return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360" role="img" aria-label="${esc(cleanTitle)} illustration">
  <defs><linearGradient id="guideBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBot}"/></linearGradient></defs>
  <rect width="600" height="360" rx="12" fill="url(#guideBg)"/>
  <circle cx="520" cy="60" r="90" fill="${accent}" fill-opacity="0.06"/><circle cx="70" cy="300" r="105" fill="${accent}" fill-opacity="0.05"/>
  ${diagram}
  <rect x="24" y="22" width="186" height="28" rx="14" fill="${surface}" stroke="${accent}" stroke-opacity="0.28"/>
  <text x="40" y="40" fill="${accent}" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" letter-spacing="0.6">${safeCat}</text>
</svg>`;
  }

  let pal = { bg: teal, accent: tealDark, pillBg: mint, pillInk: tealDark, soft: mintSoft };
  let motif = `${toothShape(495, 145, 1.85, onAccent, mint)}<circle cx="515" cy="270" r="88" fill="${onAccent}" fill-opacity="0.06"/>`;
  let subline = 'Warm wishes for bright, healthy smiles';

  if (/diwali|akshay/.test(lowCat + lowTitle)) {
    pal = { bg: saffronInk, accent: tealDark, pillBg: saffronSoft, pillInk: saffronInk, soft: saffronSoft };
    motif = `<ellipse cx="485" cy="186" rx="64" ry="22" fill="${saffron}" fill-opacity="0.88"/><path d="M485 110 C504 134 504 162 485 170 C466 162 466 134 485 110 Z" fill="${saffronSoft}"/><circle cx="485" cy="145" r="54" fill="${saffron}" fill-opacity="0.16"/><circle cx="535" cy="70" r="4" fill="${saffronSoft}"/><circle cx="435" cy="82" r="3" fill="${saffronSoft}"/>`;
    subline = 'Wishing your family brightness, health & happiness';
  } else if (/christmas/.test(lowCat + lowTitle)) {
    pal = { bg: okDark, accent: tealDark, pillBg: okSoft, pillInk: okDark, soft: mintSoft };
    motif = `<polygon points="490,74 445,152 535,152" fill="${onAccent}" fill-opacity="0.18"/><polygon points="490,118 430,210 550,210" fill="${onAccent}" fill-opacity="0.22"/><rect x="478" y="210" width="24" height="32" rx="4" fill="${saffron}" fill-opacity="0.65"/><circle cx="490" cy="60" r="10" fill="${saffron}"/>`;
    subline = 'Season’s greetings & joyful smiles';
  } else if (/independence|republic/.test(lowCat + lowTitle)) {
    pal = { bg: ink, accent: tealDark, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<rect x="420" y="54" width="144" height="24" rx="12" fill="${saffron}" fill-opacity="0.82"/><rect x="420" y="86" width="144" height="24" rx="12" fill="${onAccent}" fill-opacity="0.92"/><rect x="420" y="118" width="144" height="24" rx="12" fill="${okColor}" fill-opacity="0.88"/><circle cx="492" cy="98" r="9" fill="none" stroke="${tealDark}" stroke-width="2"/>`;
    subline = 'Celebrating community wellness across India';
  } else if (/eid/.test(lowCat + lowTitle)) {
    pal = { bg: tealDark, accent: ink, pillBg: mint, pillInk: tealDark, soft: mintSoft };
    motif = `<path d="M510 66 A54 54 0 1 0 510 174 A42 42 0 1 1 510 66 Z" fill="${saffronSoft}"/><polygon points="528,104 532,116 544,116 534,123 538,135 528,128 518,135 522,123 512,116 524,116" fill="${saffron}"/>`;
    subline = 'Peace, prosperity & warm clinic greetings';
  } else if (/pongal|uttarayan|onam|ugadi/.test(lowCat + lowTitle)) {
    pal = { bg: teal, accent: okDark, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<circle cx="492" cy="112" r="38" fill="${saffron}" fill-opacity="0.85"/><path d="M440 182 Q492 228 544 182 L532 232 H452 Z" fill="${onAccent}" fill-opacity="0.22"/><path d="M446 182 H538" stroke="${saffronSoft}" stroke-width="4" stroke-linecap="round"/>`;
    subline = 'Harvest blessings, good health & bright smiles';
  } else if (/holi/.test(lowCat + lowTitle)) {
    pal = { bg: inkSec, accent: tealDark, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<circle cx="465" cy="108" r="44" fill="${saffron}" fill-opacity="0.55"/><circle cx="525" cy="136" r="48" fill="${okColor}" fill-opacity="0.48"/><circle cx="485" cy="176" r="42" fill="${danger}" fill-opacity="0.45"/><circle cx="535" cy="84" r="24" fill="${mint}" fill-opacity="0.5"/>`;
    subline = 'Celebrate with vibrant colors & radiant smiles';
  } else if (/environment/.test(lowCat + lowTitle)) {
    pal = { bg: okDark, accent: okColor, pillBg: okSoft, pillInk: okDark, soft: okSoft };
    motif = `<path d="M445 190 C445 110 535 76 548 74 C554 152 512 206 445 190 Z" fill="${okSoft}" fill-opacity="0.3"/><path d="M445 190 Q495 135 538 86" fill="none" stroke="${onAccent}" stroke-width="3" stroke-linecap="round"/>`;
    subline = 'Clean surroundings & sustainable clinic care';
  } else if (/health/.test(lowCat + lowTitle)) {
    pal = { bg: teal, accent: tealDark, pillBg: mint, pillInk: tealDark, soft: mintSoft };
    motif = `<path d="M416 146 H456 L472 112 L494 182 L512 134 L526 146 H564" fill="none" stroke="${saffronSoft}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="490" cy="146" r="66" fill="none" stroke="${onAccent}" stroke-opacity="0.2" stroke-width="2"/>`;
    subline = 'Oral health is the gateway to whole-body wellness';
  } else if (/dental|dentist/.test(lowCat + lowTitle)) {
    pal = { bg: teal, accent: tealDark, pillBg: mint, pillInk: tealDark, soft: mintSoft };
    motif = `${toothShape(492, 146, 1.75, onAccent, mint)}<path d="M440 84 L444 96 L456 100 L444 104 L440 116 L436 104 L424 100 L436 96 Z" fill="${saffronSoft}"/>`;
    subline = 'Preventive checkups & modern restorative dentistry';
  } else if (/new year/.test(lowCat + lowTitle)) {
    pal = { bg: ink, accent: teal, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<g stroke="${saffron}" stroke-width="3" stroke-linecap="round"><line x1="492" y1="74" x2="492" y2="196"/><line x1="431" y1="135" x2="553" y2="135"/><line x1="449" y1="92" x2="535" y2="178"/><line x1="535" y1="92" x2="449" y2="178"/></g><circle cx="492" cy="135" r="14" fill="${saffronSoft}"/>`;
    subline = 'Wishing you a healthy & joyful year ahead';
  } else {
    pal = { bg: tealDark, accent: teal, pillBg: saffronSoft, pillInk: saffronInk, soft: mintSoft };
    motif = `<circle cx="495" cy="136" r="68" fill="none" stroke="${saffronSoft}" stroke-opacity="0.28" stroke-width="3" stroke-dasharray="8 6"/><circle cx="495" cy="136" r="44" fill="${onAccent}" fill-opacity="0.12"/><circle cx="495" cy="136" r="18" fill="${saffron}" fill-opacity="0.5"/>`;
    subline = 'Warm festival wishes from our dental team';
  }

  const words = cleanTitle.split(/\s+/).filter(Boolean);
  const titleLines = [];
  let line = '';
  for (const w of words) {
    if (!line) { line = w; }
    else if ((line + ' ' + w).length <= 24 && titleLines.length < 1) { line += ' ' + w; }
    else if (titleLines.length === 0) { titleLines.push(line); line = w; }
    else if ((line + ' ' + w).length <= 24) { line += ' ' + w; }
    else { line += '…'; break; }
  }
  if (line) titleLines.push(line);
  const titleFontSize = titleLines.length > 1 ? 26 : (cleanTitle.length > 20 ? 27 : 31);
  const titleY = titleLines.length > 1 ? 130 : 148;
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
  ${motif}
  <rect x="36" y="34" width="224" height="30" rx="15" fill="${pal.pillBg}"/>
  <text x="52" y="54" fill="${pal.pillInk}" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" letter-spacing="0.8">${safeCat}</text>
  <text x="36" y="${titleY}" fill="${onAccent}" font-family="system-ui, -apple-system, sans-serif" font-size="${titleFontSize}" font-weight="700">${titleTspans}</text>
  <text x="36" y="${subY}" fill="${pal.soft}" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="500">${esc(subline)}</text>
  <line x1="36" y1="264" x2="564" y2="264" stroke="${onAccent}" stroke-opacity="0.25" stroke-width="1"/>
  <text x="36" y="298" fill="${onAccent}" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="600">${esc(clinicTitle)}</text>
  <text x="36" y="324" fill="${onAccent}" fill-opacity="0.92" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="500">${esc(branchSub)}</text>
</svg>`;
}

const PATIENT_CONNECT_PRESETS = [
  {
    id: 'recall-en',
    lang: 'en',
    title: '6-Month Checkup Recall',
    fontFamily: 'var(--ui-font)',
    text: 'Hello {Patient Name}, it is time for your 6-month dental checkup at {Clinic Name}.'
  },
  {
    id: 'appt-en',
    lang: 'en',
    title: 'Appointment Reminder',
    fontFamily: 'var(--ui-font)',
    text: 'Dear {Patient Name}, your dental visit at {Clinic Name} is confirmed. Please reply to reschedule.'
  },
  {
    id: 'camp-en',
    lang: 'en',
    title: 'Preventive Scaling Notice',
    fontFamily: 'var(--ui-font)',
    text: 'Dear {Patient Name}, preventive oral screening slots are open at {Clinic Name} this week.'
  },
  {
    id: 'care-en',
    lang: 'en',
    title: 'Post-Op Care Follow-Up',
    fontFamily: 'var(--ui-font)',
    text: 'Hello {Patient Name}, please contact {Clinic Name} if you experience any discomfort after your dental procedure.'
  }
];

function computePatientAgeYears(p) {
  if (!p) return null;
  const rawDob = String(p.dob || '').trim();
  if (rawDob) {
    let yr = 0;
    let mon = 0;
    let day = 0;
    const iso = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dmy = rawDob.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (iso) {
      yr = Number(iso[1]);
      mon = Number(iso[2]);
      day = Number(iso[3]);
    } else if (dmy) {
      day = Number(dmy[1]);
      mon = Number(dmy[2]);
      yr = Number(dmy[3]);
    }
    if (yr >= 1900 && mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      const birth = new Date(yr, mon - 1, day);
      if (!Number.isNaN(birth.getTime()) && birth.getFullYear() === yr && birth.getMonth() === mon - 1 && birth.getDate() === day) {
        const now = new Date();
        if (birth.getTime() <= now.getTime()) {
          let years = now.getFullYear() - birth.getFullYear();
          const m = now.getMonth() - birth.getMonth();
          if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) years -= 1;
          return Math.max(0, years);
        }
      }
    }
  }
  if (p.age !== undefined && p.age !== null && String(p.age).trim() !== '' && Number.isFinite(Number(p.age))) {
    return Math.max(0, Math.floor(Number(p.age)));
  }
  return null;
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

function formatGenderLabel(gender) {
  const g = String(gender || '').trim().toLowerCase();
  if (g === '2' || g === 'female' || g === 'f') return 'Female';
  if (g === '3' || g === 'other' || g === 'o') return 'Other';
  return 'Male';
}

function formatGenderShort(gender) {
  const g = String(gender || '').trim().toLowerCase();
  if (g === '2' || g === 'female' || g === 'f') return 'F';
  if (g === '1' || g === 'male' || g === 'm') return 'M';
  if (g === '3' || g === 'other' || g === 'o') return 'Other';
  return '';
}

function resolveProcedureDisplayDate(proc, notesList, fallbackDate) {
  if (proc && proc.date) return formatDisplayDate(proc.date);
  const rawNotes = String((proc && proc.notes) || '').trim();
  if (rawNotes) {
    const monMatch = rawNotes.match(/\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b/i);
    if (monMatch) return formatDisplayDate(monMatch[1]);
    const numMatch = rawNotes.match(/\b(\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|\d{4}-\d{2}-\d{2})\b/);
    if (numMatch) return formatDisplayDate(numMatch[1]);
  }
  const pid = proc && proc.patientId ? String(proc.patientId) : '';
  const noteHit = Array.isArray(notesList) ? notesList.find((n) => n && n.date) : null;
  if (noteHit && noteHit.date) return formatDisplayDate(noteHit.date);
  const consultHit = pid && Array.isArray(state.consultations)
    ? state.consultations.find((c) => String(c.patientId) === pid && c.date)
    : null;
  if (consultHit && consultHit.date) return formatDisplayDate(consultHit.date);
  const examHit = pid && Array.isArray(state.clinicalExams)
    ? state.clinicalExams.find((ex) => String(ex.patientId) === pid && ex.date)
    : null;
  if (examHit && examHit.date) return formatDisplayDate(examHit.date);
  return fallbackDate ? formatDisplayDate(fallbackDate) : '—';
}

function renderClinicalTableHtml(headers, rowCellsList, emptyTitle, emptyDesc) {
  if (!rowCellsList.length) {
    return `<div class="ui-empty-state"><p class="ui-empty-state-title">${esc(emptyTitle)}</p><p class="ui-empty-state-desc">${esc(emptyDesc)}</p></div>`;
  }
  const thead = `<thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>`;
  const tbody = `<tbody>${rowCellsList.map((cells) => `<tr>${cells.map((c, idx) => `<td data-label="${esc(headers[idx] || 'Detail')}">${c}</td>`).join('')}</tr>`).join('')}</tbody>`;
  return `<div class="table-responsive mt-3"><table class="table table-sm table-bordered mb-0 ui-responsive-cards">${thead}${tbody}</table></div>`;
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

function createViews(state, tokensCss = '', env = null) {
  const activeCurrencyCode = (state && state.doctor && state.doctor.currencyCode) || (state && state.currencyCode) || 'INR';
  const activeCurrencyMeta = typeof store.getCurrencyMeta === 'function'
    ? store.getCurrencyMeta(activeCurrencyCode)
    : { code: activeCurrencyCode, symbol: (state && state.doctor && state.doctor.currencySymbol) || '₹' };
  const activeCurrencySymbol = (state && state.doctor && state.doctor.currencySymbol) || activeCurrencyMeta.symbol || '₹';
  const formatINR = (val) => (typeof store.formatMoney === 'function' ? store.formatMoney(val, activeCurrencyCode) : store.formatINR(val));
  const resolvePatientId = (rawPid, fallback = '') => store.resolvePatientId(state, rawPid, fallback);
  let patientByIdMap = null;
  let checkinByPatientIdMap = null;
  const findPatient = (rawPid) => {
    const pid = resolvePatientId(rawPid, '');
    if (!pid) return null;
    if (!patientByIdMap) {
      patientByIdMap = new Map();
      for (const p of (state && state.patients) || []) patientByIdMap.set(String(p.id), p);
    }
    return patientByIdMap.get(pid) || null;
  };
  let checkinByApptIdMap = null;
  let legacyCheckinByPatientIdMap = null;
  const getCheckinForAppointment = (a) => {
    if (!a) return null;
    if (!checkinByApptIdMap) {
      checkinByApptIdMap = new Map();
      legacyCheckinByPatientIdMap = new Map();
      for (const c of (state && state.checkins) || []) {
        if (c.appointmentId) checkinByApptIdMap.set(String(c.appointmentId), c);
        else legacyCheckinByPatientIdMap.set(String(c.patientId), c);
      }
    }
    const direct = checkinByApptIdMap.get(String(a.id));
    if (direct) return direct;
    const legacy = legacyCheckinByPatientIdMap.get(String(a.patientId));
    if (legacy && a.date === getClinicAnchorDateDDMMYYYY()) return legacy;
    return null;
  };
  const getStateCounts = () => store.getStateCounts(state);
  const getPatientPendingAmount = (pid) => store.getPatientPendingAmount(state, pid);
  const getClinicAnchorDateDDMMYYYY = () => store.getClinicAnchorDateDDMMYYYY(env);

function getEffectiveAppointmentStatus(a) {
  const raw = String((a && a.status) || 'Confirmed');
  if (/complete|cancel|no-show/i.test(raw)) return raw;
  const activeCheckin = getCheckinForAppointment(a);
  if (activeCheckin) return 'Checked In';
  if (/check|chair/i.test(raw)) return raw;
  return raw;
}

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
      const badge = count > 1 ? `<span class="badge badge-light ml-1 px-1 tabular-nums" style="font-size:10px;line-height:1.2;">${count}</span>` : '';
      return `<a class="AppointmentTime HasAppointment bookedAppointment" data-booked="true" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" data-eventid="${esc(first.id)}" data-patientid="${esc(first.patientId)}" data-toggle="popover" tabindex="0" role="button" title="${esc(hint)}" aria-label="${esc(timeLabel + (count > 1 ? ` (${count} bookings)` : ' booked for ' + first.title))}"><span class="AppointmentDot BookedAppointmentDot" aria-hidden="true"></span><span>${esc(timeLabel)}</span>${badge}</a>`;
    }
    const blk = getBlockedMatch(timeLabel);
    if (blk) {
      const blkReason = String(blk.reason || blk.title || 'Blocked Time').trim();
      const blkTip = `Blocked: ${blkReason}${blk.startTime && blk.endTime ? ` (${blk.startTime}–${blk.endTime})` : ''}`;
      return `<span class="AppointmentTime is-blocked" data-booked="false" data-blocked="true" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" aria-disabled="true" title="${esc(blkTip)}" aria-label="${esc(timeLabel + ' — ' + blkTip)}"><span aria-hidden="true">&#8856;</span> <span>${esc(timeLabel)}</span></span>`;
    }
    const isPast = isTodayLive && timeToMinutes(timeLabel) < nowISTMins;
    if (isPast) {
      return `<span class="AppointmentTime is-past" data-booked="false" data-past="true" data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" aria-disabled="true" title="Time has passed (${esc(timeLabel)} IST)"><span>${esc(timeLabel)}</span></span>`;
    }
    const isNextOpen = Boolean(firstOpenSlot && timeLabel === firstOpenSlot);
    const nextAttr = isNextOpen ? ' data-next-open-slot="true"' : '';
    const nextBadge = isNextOpen ? '<span class="ui-next-badge">&middot; Next</span>' : '';
    return `<a class="AppointmentTime NoAppointment${isNextOpen ? ' is-next-open' : ''}" data-booked="false" data-past="false"${nextAttr} data-appointmentdate="${esc(norm)}" data-time="${esc(timeLabel)}" tabindex="0" role="button" title="${isNextOpen ? `Next open slot — Click to book ${esc(timeLabel)}` : `Available — Click to book ${esc(timeLabel)}`}" aria-label="${esc(timeLabel + (isNextOpen ? ' next open slot' : ' available'))}" onclick="if(window.uiOpenQuickBook){var bf=document.getElementById('dashboardBranchFilter');var loc=(bf&&bf.value&&bf.value!=='all')?bf.value:'';window.uiOpenQuickBook({date:'${esc(norm)}',time:'${esc(timeLabel)}',locationId:loc});}return false;"><span>${esc(timeLabel)}</span>${nextBadge}</a>`;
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
    return `<section class="ui-slot-section" data-slot-period="${key}" data-open="${st.open}" data-booked="${st.booked}" data-blocked="${st.blocked}" data-past="${st.past}" aria-label="${esc(label)} appointment slots"${isVisible ? '' : ' hidden style="display:none;"'}>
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
      <div class="ui-empty-state-actions d-flex flex-wrap justify-content-center" style="gap:8px;">
        <button type="button" class="btn btn-sm btn-primary" onclick="if(window.uiJumpToNextOpenDay){window.uiJumpToNextOpenDay();}else{var items=Array.from(document.querySelectorAll('.DayScrollItem:not(.is-closed):not(.selectedDayScrollItem)'));if(items[0])items[0].click();}">Jump to next open day</button>
        <a href="/home/appointmenttiming" class="btn btn-sm btn-outline-secondary">Set clinic timings</a>
      </div>
    </div>`;

  const tabBtn = (period, id, label) => {
    const sel = activePeriod === period;
    return `<button type="button" role="tab" id="${id}" aria-controls="slotBandsPanel" class="ui-slot-filter${sel ? ' is-active' : ''}" data-period="${period}" aria-selected="${sel ? 'true' : 'false'}" onclick="if(window.uiFilterSlotPeriod)window.uiFilterSlotPeriod(this,'${period}');var p=document.getElementById('slotBandsPanel');if(p)p.setAttribute('aria-labelledby',this.id);">${label}</button>`;
  };

  const noOpenTodayBanner = (totalStats.open === 0 && sectionsHtml && !sectionsHtml.includes('Clinic closed'))
    ? `<div class="ui-slots-empty-banner" role="status">
        <div>
          <strong>No open slots left for ${esc(formatDisplayDate(norm))}</strong>
          <span class="ui-slots-empty-sub">${totalStats.booked > 0 ? `${totalStats.booked} booked · ` : ''}${totalStats.past > 0 ? `${totalStats.past} earlier slots passed` : 'Day is full'}.</span>
        </div>
        <button type="button" class="btn btn-sm btn-primary" onclick="if(window.uiJumpToNextOpenDay){window.uiJumpToNextOpenDay();}else{var items=Array.from(document.querySelectorAll('.DayScrollItem:not(.is-closed):not(.selectedDayScrollItem)'));if(items[0])items[0].click();}">Next Open Day &rarr;</button>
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
      <div class="ui-slot-legend" aria-label="Appointment slot status legend" data-legend-period="${esc(activePeriod)}">
        <span class="ui-slot-legend-item" data-legend-key="open"><span class="ui-slot-dot ui-slot-dot-open" aria-hidden="true"></span><span>Open (<span data-legend-count="open">${activeStats.open}</span>)</span></span>
        <span class="ui-slot-legend-item" data-legend-key="booked"><span class="ui-slot-dot ui-slot-dot-booked" aria-hidden="true"></span><span>Booked (<span data-legend-count="booked">${activeStats.booked}</span>)</span></span>
        ${totalStats.blocked > 0 ? `<span class="ui-slot-legend-item" data-legend-key="blocked"><span class="ui-slot-dot ui-slot-dot-blocked" aria-hidden="true"></span><span>Blocked (<span data-legend-count="blocked">${activeStats.blocked}</span>)</span></span>` : ''}
        ${totalStats.past > 0 ? `<span class="ui-slot-legend-item" data-legend-key="past"><span class="ui-slot-dot ui-slot-dot-past" aria-hidden="true"></span><span>Past (<span data-legend-count="past">${activeStats.past}</span>)</span></span>` : ''}
      </div>
    </div>
    ${noOpenTodayBanner}
    <div id="slotBandsPanel" class="ui-slots-bands" role="tabpanel" aria-labelledby="${esc(activeTabId)}" style="display:flex;flex-direction:column;gap:var(--ui-s4);">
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
      const waDigits = digits.length === 10 ? `91${digits}` : digits;
      const waText = encodeURIComponent(`Hi ${appt.title}, reminder for your dental appointment on ${formatDisplayDate(appt.date)} at ${appt.time}.`);
      const waBtn = digits.length >= 10
        ? `<a href="https://wa.me/${waDigits}?text=${waText}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-success" aria-label="Send WhatsApp reminder to ${esc(appt.title)}"><i class="fab fa-whatsapp" aria-hidden="true"></i> WhatsApp</a>`
        : '';
      const checkInBtn = (!isFinal && !isCheckedIn)
        ? `<button type="button" class="btn btn-sm btn-outline-primary" hx-post="/home/patientcheckin?patientID=${encodeURIComponent(appt.patientId)}&appointmentID=${encodeURIComponent(appt.id)}&userID=${encodeURIComponent(appt.doctorId || '17472')}" hx-swap="none" data-ui-toast="Patient checked in" data-ui-sync="checkin">Check In</button>`
        : '';
      const cancelBtn = !isFinal
        ? `<button type="button" class="btn btn-sm btn-outline-danger" data-appt-cancel-id="${esc(appt.id)}" onclick="var id='${esc(appt.id)}';var prev='${esc(appt.status || 'Confirmed')}';fetch('/home/appointmentstatus',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:id,status:'Cancelled'})}).then(function(r){if(!r.ok)throw new Error('Cancel failed');if(window.dentagramSync)window.dentagramSync.notify('appointment');if(window.showToast){window.showToast('Appointment cancelled',{type:'info',actionLabel:'Undo',durationMs:7000,onAction:function(){fetch('/home/appointmentstatus',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({id:id,status:prev})}).then(function(){if(window.dentagramSync)window.dentagramSync.notify('appointment');});}});}}).catch(function(){if(window.showToast)window.showToast('Could not cancel appointment','error');});">Cancel</button>`
        : '';
      return `
      <div style="${idx > 0 ? 'border-top:1px dashed var(--ui-line);padding-top:8px;margin-top:8px;' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--ui-line);padding-bottom:6px;margin-bottom:6px;gap:8px;">
          <a href="/patient/detail?patientid=${encodeURIComponent(appt.patientId)}" style="font-weight:700;color:var(--ui-teal);font-size:15px;">${esc(appt.title)}</a>
          ${apptStatusChip(effStatus)}
        </div>
        <div style="font-size:13px;color:var(--ui-ink-secondary);line-height:1.55;font-variant-numeric:tabular-nums;">
          <div><i class="far fa-clock mr-1" aria-hidden="true"></i> ${esc(appt.time)} (${esc(appt.duration)} mins)${appt.locationName ? ` · <strong>${esc(appt.locationName)}</strong>` : ''}</div>
          <div><i class="fas fa-mobile-alt mr-1" aria-hidden="true"></i> ${esc(appt.mobile)}</div>
          <div><i class="fas fa-user-md mr-1" aria-hidden="true"></i> ${esc(appt.doctorName)}</div>
          <div><i class="fas fa-medkit mr-1" aria-hidden="true"></i> ${esc(appt.treatment || 'Consultation')}</div>
          ${renderPatientAlertBadgeHtml(appt.patientId, appt.medicalAlerts)}
        </div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
          ${checkInBtn}
          <a href="/dental/consultation?patientid=${encodeURIComponent(appt.patientId)}" class="btn btn-sm btn-primary flex-fill">Consult</a>
          <button type="button" class="btn btn-sm btn-outline-secondary" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook({eventId:'${esc(appt.id)}',patientId:'${esc(appt.patientId)}',date:'${esc(appt.date)}',time:'${esc(appt.time)}'});">Edit</button>
          ${waBtn}
          ${cancelBtn}
        </div>
      </div>`;
    }).join('');
    return `<div style="padding:10px;width:290px;max-height:360px;overflow-y:auto;">${cards}</div>`;
  }
  return `<div style="padding:10px;width:240px;">
    <div style="font-weight:600;margin-bottom:6px;">Slot Available — ${esc(t || 'Open')}</div>
    <div style="font-size:12px;color:var(--ui-muted);margin-bottom:4px;">Date: ${esc(formatDisplayDate(norm))}</div>
    <div style="font-size:12px;color:var(--ui-ink-secondary);margin-bottom:8px;">${esc((state.doctor && state.doctor.name) || 'Doctor')}</div>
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
    .sort(store.compareAppointmentsChronological);

  const anchorDate = getClinicAnchorDateDDMMYYYY();
  const scopeQuery = normFilter ? '' : '&scope=all';
  const rows = list.map((a) => {
    const activeCheckin = getCheckinForAppointment(a);
    const statusLabel = getEffectiveAppointmentStatus(a);
    const statusLower = statusLabel.toLowerCase();
    const isCheckedIn = statusLower === 'checked in';
    const isFinalStatus = statusLower === 'completed' || statusLower === 'cancelled' || statusLower === 'no-show';
    const dateTag = a.date === anchorDate ? 'Today' : formatDisplayDate(a.date);
    const queueBtn = isFinalStatus
      ? ''
      : (isCheckedIn
        ? `<button type="button" class="btn btn-outline-success ui-sched-btn" hx-post="${activeCheckin ? `/home/patientcheckout?patientCheckInID=${encodeURIComponent(activeCheckin.checkInId)}&appointmentID=${encodeURIComponent(a.id)}${scopeQuery}` : `/home/patientcheckout?patientID=${encodeURIComponent(a.patientId)}&appointmentID=${encodeURIComponent(a.id)}${scopeQuery}`}" hx-swap="none" data-ui-toast="Patient checked out — visit completed" data-ui-sync="checkin">Check Out</button>`
        : `<button type="button" class="btn btn-outline-secondary ui-sched-btn" hx-post="/home/patientcheckin?patientID=${encodeURIComponent(a.patientId)}&appointmentID=${encodeURIComponent(a.id)}&userID=${encodeURIComponent(a.doctorId || '17472')}${scopeQuery}" hx-swap="none" data-ui-toast="Patient checked in" data-ui-sync="checkin">Check In</button>`);
    const primaryBtn = isFinalStatus
      ? `<a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" class="btn btn-outline-secondary ui-sched-btn">Chart</a>`
      : `<a href="/dental/consultation?patientid=${encodeURIComponent(a.patientId)}" class="btn btn-primary ui-sched-btn">Consult</a>`;
    return `
    <tr class="PatientAppointmentRow" data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}">
      <td class="ui-sched-cell" data-label="Appointment">
        <div class="ui-sched-card">
          <div class="ui-sched-top">
            <span class="ui-sched-time tabular-nums"><span class="text-muted font-weight-normal">${esc(dateTag)} ·</span> ${esc(normalizeTime12hView(a.time))}</span>
            ${apptStatusChip(statusLabel)}
          </div>
          <div class="ui-sched-info">
            <a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" class="ui-sched-name">${esc(a.title)}</a>
            <div class="ui-sched-meta">${esc(a.treatment || 'Consultation')} · <span class="tabular-nums">${esc(a.mobile)}</span></div>
            ${renderPatientAlertBadgeHtml(a.patientId, a.medicalAlerts)}
          </div>
          <div class="ui-sched-actions">
            ${queueBtn}
            ${primaryBtn}
            ${isFinalStatus ? '' : `<button type="button" class="btn btn-outline-secondary ui-sched-btn ui-sched-btn-icon" title="Reschedule or edit appointment" aria-label="Edit appointment for ${esc(a.title)}" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook({eventId:'${esc(a.id)}',patientId:'${esc(a.patientId)}',date:'${esc(a.date)}',time:'${esc(a.time)}'});"><i class="far fa-edit" aria-hidden="true"></i></button>`}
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
          <button type="button" class="btn btn-sm btn-outline-primary" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook()">+ Book Appointment</button>
        </div>
      </div>`;

  const scheduleBlock = `<div class="ui-today-schedule" data-schedule-count="${list.length}">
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
    return `<div class="ui-empty-state" data-checkin-count="0">
      <div class="ui-empty-state-title">Clear chairside queue</div>
      <p class="ui-empty-state-desc">No patients are waiting right now. Book a walk-in slot or check in from Scheduled Appointments.</p>
      <div class="ui-empty-state-actions">
        <button type="button" class="btn btn-sm btn-primary" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook();">Book Slot</button>
      </div>
    </div>`;
  }
  const items = state.checkins.map((c) => `
    <div class="ui-checkin-card" data-checkinid="${esc(c.checkInId)}" data-appointmentid="${esc(c.appointmentId || '')}" data-patientid="${esc(c.patientId)}">
      <div class="ui-checkin-top">
        <a href="/patient/detail?patientid=${encodeURIComponent(c.patientId)}" class="ui-sched-name">${esc(c.patientName)}</a>
        <span class="ui-checkin-time tabular-nums"><i class="far fa-clock" aria-hidden="true"></i> ${esc(c.time)}</span>
      </div>
      ${renderPatientAlertBadgeHtml(c.patientId, c.medicalAlerts)}
      <div class="ui-checkin-bottom">
        <span class="ui-checkin-mobile tabular-nums">${esc(c.mobile || '')}</span>
        <div class="ui-sched-actions">
          <a href="/dental/consultation?patientid=${encodeURIComponent(c.patientId)}" class="btn btn-primary ui-sched-btn">Consult</a>
          <button type="button" class="btn btn-outline-success ui-sched-btn" hx-post="/home/patientcheckout?patientCheckInID=${encodeURIComponent(c.checkInId)}&appointmentID=${encodeURIComponent(c.appointmentId || '')}" hx-swap="none" data-ui-toast="Patient checked out — visit completed" data-ui-sync="checkin">Check Out</button>
        </div>
      </div>
    </div>`).join('');
  return `<div class="ui-checkin-list" data-checkin-count="${state.checkins.length}" aria-label="Checked-in patients">${items}</div>`;
}

function buildRecentActivityHtml(totalActiveCount = null) {
  const activePatients = state.patients.filter((p) => p.active !== false).slice(0, 12);
  const countVal = totalActiveCount !== null && totalActiveCount !== undefined
    ? Number(totalActiveCount) || 0
    : state.patients.filter((p) => p.active !== false).length;
  if (!activePatients.length) {
    return `<div id="recentActivityTable" data-active-count="${countVal}" class="ui-empty-state"><div class="ui-empty-state-title">No patients registered yet</div><p class="ui-empty-state-desc">Add your first patient to start scheduling, charting, and billing in your clinic workspace.</p><div class="ui-empty-state-actions"><button type="button" class="btn btn-sm btn-primary" onclick="if(window.openUnifiedAddPatientModal){window.openUnifiedAddPatientModal({mode:'dashboard'});}else{window.location.href='/home/search';}">+ Add Patient</button></div></div>`;
  }
  const rows = activePatients.map((p, idx) => {
    const safeClipId = `${String(p.id || '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'row'}_${idx}`;
    const nameParts = String(p.fullName || 'P').replace(/^(dr|prof|mr|ms|mrs)\.?\s+/i, '').trim().split(/\s+/).filter(Boolean);
    const initials = nameParts.length >= 2
      ? (nameParts[0][0] + nameParts[nameParts.length - 1][0]).toUpperCase()
      : (nameParts[0] || 'P').slice(0, 2).toUpperCase();
    return `
    <tr class="dashboardPatientDetail" data-url="/patient/detail?patientid=${encodeURIComponent(p.id)}">
      <td data-label="Patient" style="white-space: normal !important;">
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
            <a class="dashboardCheckin ui-recent-pill" href="javascript:void(0)" role="button" tabindex="0" aria-label="Check in ${esc(p.fullName)}" data-id="${esc(p.id)}" title="Check In"><i class="fas fa-user-check" aria-hidden="true"></i><span>Check In</span></a>
            <a class="dashboardConsultation ui-recent-pill ui-recent-pill-primary" href="/dental/consultation?patientid=${encodeURIComponent(p.id)}" aria-label="Start consultation for ${esc(p.fullName)}" title="Start Consultation" data-url="/dental/consultation?patientid=${encodeURIComponent(p.id)}"><i class="fas fa-stethoscope" aria-hidden="true"></i><span>Consult</span></a>
            <a class="dashboardAppointment ui-recent-pill" href="javascript:void(0)" role="button" tabindex="0" aria-label="Book appointment for ${esc(p.fullName)}" data-url="${esc(p.fullName)}" data-id="${esc(p.id)}" title="Book Appointment"><i class="far fa-calendar-plus" aria-hidden="true"></i><span>Book</span></a>
          </div>
        </div>
      </td>
    </tr>`;
  }).join('');
  return `<div id="recentActivityTable" data-active-count="${countVal}" style="overflow-x:hidden;"><table class="table mb-0"><tbody>${rows}</tbody></table></div>`;
}

function buildSearchPageHtml(readPage) {
  return readPage('search.html');
}

function buildDeactivatedPatientsHtml() {
  const inactive = state.patients.filter((p) => p.active === false);
  if (!inactive.length) {
    return `<div class="card p-3 mt-2"><div class="ui-empty-state" role="status"><p class="ui-empty-state-title">No deactivated patients</p><p class="ui-empty-state-desc">All registered patients are currently active.</p></div></div>`;
  }
  const rows = inactive.map((p) => `
    <tr>
      <td data-label="File #" style="font-variant-numeric:tabular-nums;">${esc(p.fileNumber)}</td>
      <td data-label="Name"><a href="/patient/detail?patientid=${encodeURIComponent(p.id)}">${esc(p.fullName)}</a></td>
      <td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(p.mobile)}</td>
      <td data-label="Location">${esc(p.locationName)}</td>
      <td data-label="Action">
        <button type="button" class="btn btn-sm btn-primary" hx-post="/patient/activate" hx-vals='${esc(JSON.stringify({ patientId: p.id }))}' hx-swap="none" data-ui-refresh-get="/home/getdeativatepatients" data-ui-refresh-target="#showDeactivate" data-ui-toast="Patient reactivated" data-ui-sync="patient">Reactivate</button>
      </td>
    </tr>`).join('');
  return `<div class="card p-3 mt-2"><h2 class="h6 mb-2">Deactivated Patients (${inactive.length})</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>File #</th><th>Name</th><th>Mobile</th><th>Location</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function buildAppointmentListPage(isPartial, readPage) {
  const sorted = (state.appointments || []).slice().sort(store.compareAppointmentsChronological);
  const checkedInByApptId = new Map();
  for (const c of state.checkins || []) {
    if (c && c.appointmentId) checkedInByApptId.set(String(c.appointmentId), String(c.checkInId || ''));
  }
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
    const actionsHtml = `<div class="ui-al-actions d-inline-flex align-items-center" style="gap:6px;">${isFinal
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
    return `
    <tr data-appointmentid="${esc(a.id)}" data-patientid="${esc(a.patientId)}" data-status="${esc(stLow)}" data-medical-alerts="${esc(JSON.stringify(alerts))}">
      <td data-label="Date &amp; Time" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatDisplayDate(a.date))}</strong><br><span class="text-muted">${esc(a.time)} (${esc(a.duration)}m)</span></td>
      <td data-label="Patient"><div><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" style="font-weight:600;">${esc(a.title)}</a><br><small class="text-muted" style="font-variant-numeric:tabular-nums;">${esc(a.mobile)}</small>${alertBadgeHtml}</div></td>
      <td data-label="Doctor">${esc(a.doctorName)}</td>
      <td data-label="Location">${esc(a.locationName)}</td>
      <td data-label="Treatment">${esc(a.treatment || 'Consultation')}</td>
      <td data-label="Status">${statusHtml}</td>
      <td data-label="Actions" style="white-space:nowrap;">${actionsHtml}</td>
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
          ['Status', getEffectiveAppointmentStatus(a)]
        ]
      });
    }

    const conds = state.dentalConditions.filter((c) => c.patientId === p.id);
    const procs = state.dentalProcedures.filter((pr) => pr.patientId === p.id);
    const pNotes = state.notes.filter((n) => n.patientId === p.id);
    for (const pr of procs) {
      items.push({
        cls: 'procedurelist1 PDCard',
        date: resolveProcedureDisplayDate(pr, pNotes, p.addedDate),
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

    for (const rx of (state.prescriptions || []).filter((x) => x.patientId === p.id)) {
      items.push({
        cls: 'procedurelist1 prescriptionlist1 PDCard',
        date: formatDisplayDate(rx.date || p.addedDate),
        badgeColor: 'var(--ui-teal)',
        icon: 'fas fa-prescription-bottle-alt',
        title: `Prescription: ${rx.medicine}`,
        chip: rx.dosage || 'Rx',
        chipClass: 'ui-chip-mint',
        lines: [
          ['Medicine', rx.medicine],
          ['Dosage & Duration', `${rx.dosage || '1-0-1'} · ${rx.duration || '5 Days'}`],
          ['Instruction', rx.instruction || 'After Food']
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
      const cleanBillNo = String(b.billNo || '').trim();
      const rawInv = String(b.id || '').trim();
      const shortInv = cleanBillNo || (`INV-${rawInv.replace(/[^0-9a-z]/gi, '').slice(-6) || '1001'}`);
      const isVoided = String(b.status || '').toLowerCase() === 'voided';
      items.push({
        cls: 'billingList1 PDCard',
        date: formatDisplayDate(b.date),
        badgeColor: isVoided ? 'var(--ui-danger)' : 'var(--ui-ok)',
        icon: 'fas fa-file-alt',
        title: `Invoice #${shortInv}${isVoided ? ' (Voided)' : ''}`,
        chip: isVoided ? 'Voided' : (b.balance > 0 ? `Due: ${formatINR(b.balance)}` : `Paid: ${formatINR(b.paid)}`),
        chipClass: isVoided ? 'ui-chip-danger' : (b.balance > 0 ? 'ui-chip-mint' : 'ui-chip-ok'),
        lines: [
          ['Bill Item', b.title],
          ['Amount', `${formatINR(b.amount)} (Paid: ${formatINR(b.paid)})`],
          ['Mode of Payment', b.mode || 'Pending'],
          ...(isVoided && b.voidReason ? [['Void Reason', b.voidReason]] : [])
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
      date: formatDisplayDate(c.date),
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
    return `<div class="card p-4">
      <div class="ui-empty-state" role="status">
        <p class="ui-empty-state-title mb-1">No ${mode === 'sms' ? 'SMS messages' : 'timeline records'} recorded yet</p>
        <p class="ui-empty-state-desc mb-3">No ${mode === 'sms' ? 'SMS logs' : 'chart entries'} recorded yet for <strong>${esc(p.fullName)}</strong>.</p>
        <div class="ui-empty-state-actions">
          ${mode === 'sms' ? `<a href="/patient/patientcommunication?PatientID=${encodeURIComponent(p.id)}" class="btn btn-sm btn-outline-secondary">Send SMS</a>` : ''}
          <a href="/dental/consultation?patientid=${encodeURIComponent(p.id)}" class="btn btn-sm btn-primary">Start Dental Consultation</a>
        </div>
      </div>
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
    rows.push(`<tr data-category="appointment"><td data-label="Date">${esc(formatDisplayDate(a.date))} ${esc(a.time)}</td><td data-label="Category">Appointment</td><td data-label="Details">${esc(a.treatment || 'Consultation')}</td><td data-label="Status / Amount">${apptStatusChip(getEffectiveAppointmentStatus(a))}</td></tr>`);
  }
  const pNotesForTable = state.notes.filter((x) => x.patientId === p.id);
  for (const pr of state.dentalProcedures.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr data-category="consultation"><td data-label="Date">${esc(resolveProcedureDisplayDate(pr, pNotesForTable, p.addedDate))}</td><td data-label="Category">Procedure</td><td data-label="Details">Tooth #${esc(pr.teeth)} — ${esc(pr.name)}</td><td data-label="Status / Amount">${esc(formatINR(pr.total))}</td></tr>`);
  }
  for (const rx of (state.prescriptions || []).filter((x) => x.patientId === p.id)) {
    rows.push(`<tr data-category="consultation"><td data-label="Date">${esc(formatDisplayDate(rx.date || p.addedDate))}</td><td data-label="Category">Prescription</td><td data-label="Details">${esc(rx.medicine)} — ${esc(rx.dosage || '1-0-1')} × ${esc(rx.duration || '5 Days')} (${esc(rx.instruction || 'After Food')})</td><td data-label="Status / Amount">Prescribed</td></tr>`);
  }
  for (const b of (state.patientBills[p.id] || [])) {
    const isVoided = String(b.status || '').toLowerCase() === 'voided';
    const amtMeta = isVoided ? 'Voided' : (b.balance > 0 ? 'Due ' + esc(formatINR(b.balance)) : 'Paid');
    rows.push(`<tr data-category="billing"><td data-label="Date">${esc(formatDisplayDate(b.date))}</td><td data-label="Category">Invoice</td><td data-label="Details">${esc(b.title)}${isVoided && b.voidReason ? ' — ' + esc(b.voidReason) : ''}</td><td data-label="Status / Amount">${esc(formatINR(b.amount))} (${amtMeta})</td></tr>`);
  }
  for (const n of state.notes.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr data-category="consultation"><td data-label="Date">${esc(formatDisplayDate(n.date))}</td><td data-label="Category">Clinical Note</td><td data-label="Details">${esc(n.note)}</td><td data-label="Status / Amount">Saved</td></tr>`);
  }
  if (!rows.length) {
    return `<div class="card p-4 text-center" style="color:var(--ui-muted);">No records available for ${esc(p.fullName)}.</div>`;
  }
  return `<div class="card p-3"><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards" id="pdTableViewTable"><thead><tr><th>Date</th><th>Category</th><th>Details</th><th>Status / Amount</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
}

function buildPatientBillingHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return `<div class="ui-empty-note" style="padding:10px 12px;border-radius:8px;font-size:13px;">No patient selected.</div>`;
  const bills = state.patientBills[p.id] || [];
  const pending = getPatientPendingAmount(p.id);
  if (!bills.length) {
    return `<div class="ui-empty-note" style="background-color:var(--ui-surface-subtle) !important;color:var(--ui-ink-secondary) !important;width:100%;margin:0 0 10px 0;padding:12px 16px;border-radius:8px;font-size:14px;">
      <span>No billing records found for ${esc(p.fullName)}.</span>
    </div>
    <button type="button" class="btn btn-sm btn-outline-primary btn-block js-pd-open-bills" style="white-space:normal;">+ Add Invoice / Record Payment</button>`;
  }
  const items = bills.slice(0, 5).map((b) => {
    const isVoided = String(b.status || '').toLowerCase() === 'voided';
    return `
    <div style="padding:8px 0;border-bottom:1px solid var(--ui-line);display:flex;justify-content:space-between;align-items:flex-start;gap:8px;${isVoided ? 'opacity:0.65;' : ''}">
      <div style="min-width:0;">
        <div style="font-weight:600;font-size:13px;color:var(--ui-ink);overflow:hidden;text-overflow:ellipsis;">${esc(b.title)}${isVoided ? ' <span class="badge badge-danger">Voided</span>' : ''}</div>
        <div style="font-size:12px;color:var(--ui-muted);font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(b.date))} · Paid ${esc(formatINR(b.paid))} · ${esc(b.mode || 'Pending')}</div>
      </div>
      <div class="text-right" style="font-variant-numeric:tabular-nums;white-space:nowrap;">
        <div style="font-weight:600;font-size:13px;">${esc(formatINR(b.amount))}</div>
        <span style="font-size:12px;color:${isVoided ? 'var(--ui-muted)' : (b.balance > 0 ? 'var(--ui-danger)' : 'var(--ui-ok)')};">${isVoided ? 'Voided' : (b.balance > 0 ? (Number(b.paid || 0) > 0 ? 'Partial · Due ' + esc(formatINR(b.balance)) : 'Pending · Due ' + esc(formatINR(b.balance))) : 'Paid')}</span>
      </div>
    </div>`;
  }).join('');
  return `<div style="padding:4px 0;">
    ${pending > 0 ? `<div style="padding:6px 10px;border-radius:6px;background:var(--ui-saffron-soft);color:var(--ui-saffron-ink);font-size:12px;font-weight:600;margin-bottom:8px;font-variant-numeric:tabular-nums;">Pending Balance: ${esc(formatINR(pending))}</div>` : ''}
    ${items}
    <div class="mt-2">
      <button type="button" class="btn btn-sm btn-outline-primary btn-block js-pd-open-bills" style="white-space:normal;">Manage Invoices &amp; Payments</button>
    </div>
  </div>`;
}

function buildPatientAccordionsHtml(patientId, section = 'all') {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('patient details');
  const conditions = state.patientConditions[p.id] || [];
  const genderLabel = formatGenderLabel(p.gender);

  const condListHtml = conditions.length
    ? conditions.map((c) => {
      const style = ALERT_BADGE[String(c.alertLevel || 'medium').toLowerCase()] || ALERT_BADGE.medium;
      return `<div class="col-12 mb-2"><div style="${style}padding:8px 10px;border-radius:8px;font-size:13px;">
        <strong>${esc(c.name)}</strong> <span style="font-size:12px;font-weight:600;">(${esc(c.alertLevel || 'Alert')})</span>
        ${c.flag ? `<div style="font-size:12px;margin-top:2px;">${esc(c.flag)}</div>` : ''}
      </div></div>`;
    }).join('')
    : `<div class="ui-empty-note" style="background-color:var(--ui-surface-subtle) !important;color:var(--ui-ink-secondary) !important;width:100%;padding:10px 12px;border-radius:8px;font-size:13px;">No medical conditions recorded</div>`;

  const computedAge = computePatientAgeYears(p);
  const ageDisplay = computedAge !== null ? `${computedAge} yrs` : (p.age !== undefined && p.age !== null && String(p.age) !== '' ? `${p.age} yrs` : '--');
  const personalBody = `<div id="personalDetail" style="font-size:13px;">
    <div class="row py-1"><div class="col-5 text-muted">Title:</div><div class="col-7"><span id="title">${esc(p.title || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">First Name:</div><div class="col-7"><span id="firstname">${esc(p.firstName || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Last Name:</div><div class="col-7"><span id="lastname">${esc(p.lastName || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Gender:</div><div class="col-7"><span id="gender">${esc(genderLabel)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Age:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="patientAge">${esc(ageDisplay)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Date Of Birth:</div><div class="col-7" style="font-variant-numeric:tabular-nums;"><span id="dob1">${esc(p.dob || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Guardian / Emergency:</div><div class="col-7"><span id="emergencyContact">${esc(p.emergencyContact || '--')}</span></div></div>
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

  const condOptions = `<option value="">Select condition...</option>` + state.medicalConditionsMaster
    .map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  const quickAllergyChips = ['Penicillin Allergy', 'Diabetes', 'Hypertension', 'Anticoagulant', 'Pregnant', 'Latex Allergy']
    .map((label) => {
      const matched = (state.medicalConditionsMaster || []).find((m) => String(m.name || '').toLowerCase().includes(label.toLowerCase().split(' ')[0]));
      const val = matched ? matched.id : label;
      return `<button type="button" class="btn btn-xs btn-outline-danger ui-rx-chip" hx-post="/patient/addpatientmedicalconditionspk" hx-vals='${esc(JSON.stringify({ PatientID: p.id, medicalConditionList: String(val) }))}' hx-target="#PatientDetailsAccordions" hx-swap="innerHTML" data-ui-toast="Alert added" data-ui-refresh-patient="1" data-ui-sync="clinical">+ ${esc(label)}</button>`;
    }).join('');

  return `
  <div class="card mr-0 mb-2">
    <div id="PatientMedicalConditionAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientMedicalConditionDiv" aria-expanded="true" aria-controls="PatientMedicalConditionDiv">
        <div class="cardHeadingText d-inline">Medical Conditions</div>
        <i class="fas fa-angle-down d-inline pull-right p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientMedicalConditionDiv" class="collapse show pt-2 pb-2 pr-3 pl-3">
        <div id="MedicalCondition">
          <div id="medicalConditionList" class="row mx-0">${condListHtml}</div>
          <div class="d-flex flex-wrap align-items-center mt-2 mb-1" style="gap:4px;" aria-label="One-click allergy and risk alerts">${quickAllergyChips}</div>
          <form class="mt-2" hx-post="/patient/addpatientmedicalconditionspk" hx-target="#PatientDetailsAccordions" hx-swap="innerHTML" data-ui-toast="Medical condition saved" data-ui-refresh-patient="1" data-ui-sync="clinical">
            <input type="hidden" name="PatientID" value="${esc(p.id)}">
            <select name="medicalConditionList" class="form-control form-control-sm w-100" aria-label="Add medical condition" required>${condOptions}</select>
            <div class="d-flex justify-content-end mt-2">
              <button type="submit" class="btn btn-sm btn-primary">Add Condition</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientPersonalDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientPersonalDetailDiv" aria-expanded="true" aria-controls="PatientPersonalDetailDiv">
        <div class="cardHeadingText d-inline">Personal Details</div>
        <i class="fas fa-angle-down p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientPersonalDetailDiv" class="collapse show pt-2 pb-2 pr-3 pl-3">${personalBody}</div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientContactDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientContactDetailDiv" aria-expanded="false" aria-controls="PatientContactDetailDiv">
        <div class="cardHeadingText d-inline">Contact Details</div>
        <i class="fas fa-angle-down p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientContactDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">${contactBody}</div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientOtherDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientOtherDetailDiv" aria-expanded="false" aria-controls="PatientOtherDetailDiv">
        <div class="cardHeadingText d-inline">Other Information</div>
        <i class="fas fa-angle-down p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientOtherDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">${otherBody}</div>
    </div>
  </div>

  <div class="card mr-0">
    <div id="PatientconsentDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between" style="cursor:pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientconsentDetailDiv" aria-expanded="false" aria-controls="PatientconsentDetailDiv">
        <div class="cardHeadingText d-inline">Consents</div>
        <i class="fas fa-angle-down p-1" style="font-size:16px;" aria-hidden="true"></i>
      </div>
      <div id="PatientconsentDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">
        <div style="font-size:13px;color:var(--ui-muted);" class="mb-2">Available clinic templates: ${state.consentsList.length} (General, RCT, Ortho, Surgical).</div>
        <button type="button" class="btn btn-sm btn-outline-secondary" id="pdBtnEditConsents">Manage Consents</button>
      </div>
    </div>
  </div>`;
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
  const avatarText = esc((p.avatar || (p.firstName || 'P')[0] || 'P').toUpperCase());
  const pendingAmt = getPatientPendingAmount(p.id);
  const conds = state.patientConditions[p.id] || state.patientConditions[String(p.id)] || [];
  const alertNames = getPatientAllergyAlertList(p);
  const alertsJsonAttr = esc(JSON.stringify(alertNames));
  const hasAlert = alertNames.length > 0;
  const hasCrit = conds.some((c) => /high|critical|severe/i.test(String(c.alertLevel || '')))
    || alertNames.some((a) => /penicillin|warfarin|anticoagulant|bleeding|anaphyl/i.test(String(a)));
  const alertCls = hasAlert ? (hasCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high') : 'ui-alert-pill-clear';
  const alertHtml = hasAlert
    ? `<i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ${esc(alertNames.join(', '))}`
    : '<i class="fas fa-shield-alt" aria-hidden="true"></i> No known allergies';

  const ageYears = computePatientAgeYears(p);
  const gShort = formatGenderShort(p.gender);
  const demoParts = [];
  if (ageYears !== null) demoParts.push(`${ageYears}y`);
  if (gShort) demoParts.push(gShort);
  const ageGenderText = demoParts.length ? ` · ${demoParts.join(' · ')}` : '';

  out = out.replace(
    /<span id="PatientFirstName">[^<]*<\/span>\s*<span id="PatientLastName">[^<]*<\/span>\s*<span id="PatientFileNumber"([^>]*)>[^<]*<\/span>(?:\s*<span id="pdHeaderAgeGender"([^>]*)>[^<]*<\/span>)?/i,
    (_, fAttrs, agAttrs) => `<span id="PatientFirstName">${p.title ? `${esc(p.title)} ` : ''}${esc(p.firstName)}${p.lastName ? ' ' : ''}</span><span id="PatientLastName">${esc(p.lastName || '')}</span><span id="PatientFileNumber"${fAttrs || ''}> · #${esc(p.fileNumber)}</span>${agAttrs !== undefined ? `<span id="pdHeaderAgeGender"${agAttrs}>${esc(ageGenderText)}</span>` : ''}`
  );
  out = out.replace(/(<span id="pdPatientAvatar"[^>]*>)[^<]*(<\/span>)/i, `$1${avatarText}$2`);
  out = out.replace(/(<span id="dcPatientAvatar"[^>]*>)[^<]*(<\/span>)/i, `$1${avatarText}$2`);
  out = out.replace(/(<span id="pdHeaderMobile"[^>]*>)[^<]*(<\/span>)/i, `$1${esc(p.mobile || '--')}$2`);
  out = out.replace(/(<span id="dcHeaderMobile"[^>]*>)[^<]*(<\/span>)/i, `$1${esc(p.mobile || '--')}$2`);
  out = out.replace(/(<span id="pdHeaderLocation"[^>]*>)[^<]*(<\/span>)/i, `$1${esc(p.locationName || '--')}$2`);
  out = out.replace(/(<strong[^>]*id="pdHeaderPending"[^>]*>)[^<]*(<\/strong>)/i, `$1${esc(formatINR(pendingAmt))}$2`);
  out = out.replace(/(<strong[^>]*id="dcHeaderAdded"[^>]*>)[^<]*(<\/strong>)/i, `$1${esc(formatDisplayDate(p.addedDate) || '--')}$2`);
  out = out.replace(/(<span id="pdDeactivateLabel"[^>]*>)[^<]*(<\/span>)/i, `$1${p.active === false ? 'Reactivate Patient' : 'Deactivate Patient'}$2`);
  if (p.active === false) {
    out = out.replace(/(<button[^>]*id="btnDeactivatePatientAction"[^>]*class="[^"]*)btn-outline-danger/i, '$1btn-outline-success');
  }
  out = out.replace(/<span id="(pdHeaderAllergyBanner|dcHeaderAllergyBanner)"[^>]*>[\s\S]*?<\/span>/gi, (m, idName) =>
    `<span id="${idName}" class="${alertCls}" role="status" aria-live="polite" data-rx-allergies="${alertsJsonAttr}">${alertHtml}</span>`
  );
  out = out.replace(/%3EY%3C%2Ftext%3E/g, `%3E${avatarChar}%3C%2Ftext%3E`);
  out = out.replace(/value="\d{7}\.?"/g, `value="${esc(p.id)}"`);
  out = out.replace(/(Patient Added On:\s*(?:<\/span>\s*<span[^>]*>)?\s*)22 Oct 2026/gi, `$1${esc(formatDisplayDate(p.addedDate))}`);
  return stripSamplePatientLiterals(out, p);
}

function getConditionColorClass(conditionName, conditionId) {
  const n = String(conditionName || '').toLowerCase();
  const cid = String(conditionId || '');
  if (n.includes('caries') || n.includes('decay') || cid === '1') return 'ui-tooth-caries';
  if (n.includes('fractur') || n.includes('crack') || cid === '2') return 'ui-tooth-fracture';
  if (n.includes('mobil') || cid === '3') return 'ui-tooth-mobility';
  if (n.includes('stump') || n.includes('root stump') || cid === '4') return 'ui-tooth-rootstump';
  if (n.includes('missing') || n.includes('extract') || cid === '5') return 'ui-tooth-missing';
  if (n.includes('impact') || cid === '6') return 'ui-tooth-impacted';
  if (n.includes('supra') || cid === '7') return 'ui-tooth-supraerupted';
  if (n.includes('abscess') || n.includes('periapical') || cid === '8') return 'ui-tooth-abscess';
  if (n.includes('rct') || n.includes('root canal') || n.includes('endo') || cid === '9') return 'ui-tooth-rct';
  return 'ui-tooth-caries';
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
  const rows = list.map((c) => {
    const condCls = getConditionColorClass(c.conditionName, c.conditionId);
    return `<tr data-cond-id="${esc(c.id)}" data-tooth="${esc(c.teeth)}" data-cond-cls="${esc(condCls)}">
      <td data-label="Tooth Number" style="font-variant-numeric:tabular-nums;">Tooth #${esc(c.teeth)}</td>
      <td data-label="Dental Condition"><span class="badge badge-info ui-cond-badge ${esc(condCls)}">${esc(c.conditionName)}</span></td>
      <td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(c.date))}</td>
      <td data-label="Action" style="white-space:nowrap;">
        <button type="button" class="btn btn-xs btn-outline-danger js-cond-delete" hx-post="/dental/deletecondition" hx-vals='${esc(JSON.stringify({ id: c.id, patientId: pid }))}' hx-target="closest .ui-dental-cond-wrap" hx-swap="innerHTML" hx-confirm="Remove ${esc(c.conditionName)} on Tooth #${esc(c.teeth)}?" data-cond-id="${esc(c.id)}" data-tooth="${esc(c.teeth)}" data-ui-sync="clinical">Delete</button>
      </td>
    </tr>`;
  }).join('');
  return `<div class="ui-dental-cond-wrap"><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mt-2 mb-0 ui-responsive-cards"><thead><tr><th>Tooth Number</th><th>Dental Condition</th><th>Date</th><th style="width:90px;">Action</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function buildProceduresHtml(patientId) {
  const pid = resolvePatientId(patientId);
  if (!pid || !findPatient(pid)) return buildNoPatientSelectedHtml('dental procedures');
  const list = state.dentalProcedures.filter((p) => p.patientId === pid);
  const catalogOpts = (state.proceduresMasterList || []).map((pr) => `<option value="${esc(pr.name)}" data-cost="${esc(pr.cost || 0)}">${esc(pr.name)} (${esc(formatINR(pr.cost || 0))})</option>`).join('');
  const rows = list.map((p) => `<tr data-proc-id="${esc(p.id)}">
    <td data-label="Tooth" style="font-variant-numeric:tabular-nums;">${esc(p.teeth)}</td>
    <td data-label="Procedure"><strong>${esc(p.name)}</strong></td>
    <td data-label="Cost" style="font-variant-numeric:tabular-nums;">${esc(formatINR(p.cost))}</td>
    <td data-label="Discount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(p.discount || 0))}</td>
    <td data-label="Total" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatINR(p.total))}</strong></td>
    <td data-label="Notes">${esc(p.notes || '')}</td>
    <td data-label="Action" style="white-space:nowrap;">
      <span class="d-inline-flex" style="gap:4px;">
        <button type="button" class="btn btn-xs btn-outline-secondary js-proc-edit" data-proc-id="${esc(p.id)}" data-patient-id="${esc(pid)}" data-teeth="${esc(p.teeth || '')}" data-name="${esc(p.name || '')}" data-cost="${esc(p.cost || 0)}" data-discount="${esc(p.discount || 0)}" data-notes="${esc(p.notes || '')}">Edit</button>
        <button type="button" class="btn btn-xs btn-outline-danger js-proc-delete" hx-post="/dental/deleteprocedure" hx-vals='${esc(JSON.stringify({ id: p.id, patientId: pid }))}' hx-target="#section2" hx-swap="innerHTML" hx-confirm="Delete procedure ${esc(p.name)}?" data-ui-sync="clinical">Delete</button>
      </span>
    </td>
  </tr>`).join('')
    || '<tr><td colspan="7" class="text-center text-muted ui-empty-row">No procedures added for this patient</td></tr>';
  const procPresets = [
    { name: 'Consultation', cost: 300 },
    { name: 'Scaling & Polishing', cost: 1500 },
    { name: 'Composite Filling', cost: 1200 },
    { name: 'Root Canal Therapy', cost: 4500 },
    { name: 'Extraction', cost: 1000 },
    { name: 'Zirconia Crown', cost: 6500 },
    { name: 'IOPA X-Ray', cost: 300 }
  ];
  const procQuickChipsHtml = procPresets.map((pr) => {
    const matched = (state.proceduresMasterList || []).find((m) => String(m.name || '').toLowerCase() === pr.name.toLowerCase());
    const costNum = matched && Number(String(matched.cost || '').replace(/[^\d.]/g, '')) > 0
      ? Number(String(matched.cost || '').replace(/[^\d.]/g, ''))
      : pr.cost;
    return `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-proc-quick-chip" data-proc-name="${esc(pr.name)}" data-proc-cost="${esc(costNum)}">${esc(pr.name)}</button>`;
  }).join('');
  return `<div class="card p-3" data-proc-workspace="consultation" data-patient-id="${esc(pid)}">
    <div class="d-flex justify-content-between align-items-center mb-2"><h2 class="h5 m-0">Dental Procedures</h2></div>
    <div class="d-flex flex-wrap align-items-center mb-3 ui-proc-quick-row" style="gap:4px;" aria-label="One-tap common procedures"><span class="small text-muted mr-1">Quick Add:</span>${procQuickChipsHtml}</div>
    <form class="form-row align-items-end mb-3" hx-post="/dental/addprocedure" hx-target="#section2" hx-swap="innerHTML" data-ui-toast="Procedure added" data-ui-sync="clinical">
      <input type="hidden" name="patientId" value="${esc(pid)}">
      <div class="col-md-2 mb-2 mb-md-0"><label for="procTooth" class="small text-muted mb-1" title="FDI Two-Digit Notation (11–48)">Tooth # (FDI)</label><input name="teeth" id="procTooth" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 16 (11–48)"></div>
      <div class="col-md-5 mb-2 mb-md-0"><label for="procName" class="small text-muted mb-1">Procedure</label><input name="name" id="procName" list="dcProcCatalog" class="form-control form-control-sm" placeholder="e.g. Composite Filling" value="" required><datalist id="dcProcCatalog">${catalogOpts}</datalist></div>
      <div class="col-md-3 mb-2 mb-md-0"><label for="procCost" class="small text-muted mb-1">Cost (${esc(activeCurrencyCode)})</label><input name="cost" id="procCost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 1500" required></div>
      <div class="col-md-2"><button type="submit" class="btn btn-sm btn-primary btn-block">Add</button></div>
    </form>
    <div class="js-proc-inline-editor mb-3" style="display:none;"></div>
    <div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards"><thead><tr><th>Tooth</th><th>Procedure</th><th>Cost</th><th>Discount</th><th>Total</th><th>Notes</th><th style="width:128px;">Action</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function getPatientAllergyAlertList(p) {
  if (!p) return [];
  const seen = new Set();
  const out = [];
  const pushAlert = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  const CLINICAL_ALERT_RE = /(allerg|penicillin|amoxicill|amoxycill|ampicill|augmentin|amoxyclav|beta[- ]?lactam|sulfa|nsaid|aspirin|ibuprofen|ketorol|diclofenac|aceclofenac|naproxen|piroxicam|mefenamic|lidocaine|lignocaine|warfarin|anticoagulant|antiplatelet|blood[- ]?thinner|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|bleeding|hemophilia|haemophilia|pregnan|lactat|breastfeed)/i;

  const conds = state.patientConditions[p.id] || state.patientConditions[String(p.id)] || [];
  for (const c of conds) {
    if (c && c.name) pushAlert(c.name);
    if (c && c.flag && CLINICAL_ALERT_RE.test(String(c.flag))) pushAlert(c.flag);
  }

  for (const field of [p.allergies, p.medicalAlerts, p.medicalHistory, p.medicalConditions]) {
    if (Array.isArray(field)) {
      for (const item of field) {
        if (item && typeof item === 'object') {
          pushAlert(item.name || item.label || item.title || '');
        } else {
          for (const part of String(item || '').split(/[,;\n]+/)) pushAlert(part);
        }
      }
    } else {
      const extra = field ? String(field).trim() : '';
      if (extra) {
        if (extra.startsWith('[')) {
          try {
            const parsed = JSON.parse(extra);
            if (Array.isArray(parsed)) {
              for (const item of parsed) pushAlert(item && typeof item === 'object' ? (item.name || item.label || item.title || '') : item);
              continue;
            }
          } catch {}
        }
        for (const part of extra.split(/[,;\n]+/)) pushAlert(part);
      }
    }
  }

  const pidStr = String(p.id);
  for (const ex of (state.clinicalExams || [])) {
    if (!ex || String(ex.patientId) !== pidStr) continue;
    for (const txt of [ex.chiefComplaint, ex.oralExam, ex.diagnosis, ex.treatmentPlan, ex.notes]) {
      const raw = String(txt || '').trim();
      if (!raw || !CLINICAL_ALERT_RE.test(raw)) continue;
      for (const seg of raw.split(/[,;\n.]+/)) {
        if (CLINICAL_ALERT_RE.test(seg)) pushAlert(seg);
      }
    }
  }
  for (const n of (state.notes || [])) {
    if (!n || String(n.patientId) !== pidStr) continue;
    const raw = String(n.note || n.text || '').trim();
    if (!raw || !CLINICAL_ALERT_RE.test(raw)) continue;
    for (const seg of raw.split(/[,;\n.]+/)) {
      if (CLINICAL_ALERT_RE.test(seg)) pushAlert(seg);
    }
  }
  return out;
}

function getCombinedAlertsForItem(patientId, extraAlerts = null) {
  const seen = new Set();
  const out = [];
  const push = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  const p = findPatient(patientId);
  if (p) {
    for (const item of getPatientAllergyAlertList(p)) push(item);
  }
  const addFrom = (val) => {
    if (!val) return;
    if (Array.isArray(val)) {
      for (const x of val) {
        if (x && typeof x === 'object') push(x.name || x.label || x.title || '');
        else push(x);
      }
      return;
    }
    const s = String(val).trim();
    if (!s) return;
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) { addFrom(parsed); return; }
      } catch {}
    }
    for (const part of s.split(/[,;\n]+/)) push(part);
  };
  addFrom(extraAlerts);
  const pid = resolvePatientId(patientId, '');
  const conds = (pid && state && state.patientConditions && (state.patientConditions[pid] || state.patientConditions[String(pid)])) || [];
  for (const c of conds) {
    if (c && c.name) push(c.name);
  }
  const isCrit = conds.some((c) => /high|critical|severe/i.test(String(c.alertLevel || '')))
    || out.some((a) => /penicillin|warfarin|anticoagulant|bleeding|anaphyl|hbv|hiv|hepatitis|diabet|hypertens|pregnan/i.test(String(a)));
  return { alerts: out, isCrit };
}

function renderPatientAlertBadgeHtml(patientId, extraAlerts = null, extraCls = '') {
  const { alerts, isCrit } = getCombinedAlertsForItem(patientId, extraAlerts);
  if (!alerts.length) return '';
  const cls = isCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high';
  const label = alerts.join(', ');
  return `<div class="mt-1"><span class="${cls}${extraCls ? ' ' + extraCls : ''}" style="white-space:normal;line-height:1.35;text-align:left;" title="Medical / Allergy Alert: ${esc(label)}"><i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ${esc(label)}</span></div>`;
}

function buildRxAllergyHelperHtml(p, inputId, warnId) {
  const alerts = getPatientAllergyAlertList(p);
  const alertsJson = esc(JSON.stringify(alerts));
  const bannerHtml = alerts.length
    ? `<div class="alert alert-warning py-2 px-3 mb-2 small" role="status" data-rx-allergies="${alertsJson}" data-rx-warn-target="${esc(warnId)}" data-rx-input-id="${esc(inputId)}">
      <strong><i class="fas fa-exclamation-triangle mr-1" aria-hidden="true"></i>Patient Medical / Allergy Alert:</strong> ${esc(alerts.join(', '))}
    </div>`
    : `<div class="d-none" data-rx-allergies="[]" data-rx-warn-target="${esc(warnId)}" data-rx-input-id="${esc(inputId)}"></div>`;
  return `${bannerHtml}
    <div id="${esc(warnId)}" class="alert alert-danger py-2 px-3 mb-2 small d-none" role="alert"></div>`;
}

function stripInternalBillMeta(notes) {
  return String(notes || '').replace(/\s*\[procs:[^\]]+\]/g, '').trim();
}

function getBilledProcIdSetFromBills(bills) {
  const set = new Set();
  for (const b of (bills || [])) {
    if (!b || String(b.status || '').toLowerCase() === 'voided') continue;
    const m = String(b.notes || '').match(/\[procs:([^\]]+)\]/);
    if (m && m[1]) {
      for (const id of m[1].split(',')) {
        const clean = id.trim();
        if (clean) set.add(clean);
      }
    }
  }
  return set;
}

function buildClinicalAjaxOnsubmit(patientId) {
  return `(function(f,e){if(e.defaultPrevented)return false;e.preventDefault();var fb=f.querySelector('.ui-clinical-feedback');if(fb){fb.className='ui-clinical-feedback';fb.textContent='';}var isBillForm=Boolean(f.id&&f.id.indexOf('uiAddBillForm_')===0);if(isBillForm){var descEl=f.querySelector('#billDesc,.js-bill-init-desc');var totEl=f.querySelector('#billTotal,.js-bill-init-total');var paidEl=f.querySelector('#billPaid,.js-bill-init-paid');var descVal=String(descEl?descEl.value:'').trim();var totRaw=String(totEl?totEl.value:'').trim();var tot=Number(totRaw);var paidRaw=(paidEl&&String(paidEl.value||'').trim()!=='')?Number(paidEl.value):0;var errTxt='';if(!descVal){errTxt='Please enter an invoice description.';}else if(!totRaw||!Number.isFinite(tot)||tot<=0){errTxt='Invoice total must be greater than zero.';}else if(!Number.isFinite(paidRaw)||paidRaw<0){errTxt='Initial paid amount cannot be negative.';}else if(paidRaw>tot){errTxt='Paid amount cannot exceed invoice total.';}if(errTxt){if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent=errTxt;}else if(window.uiNotify){window.uiNotify(errTxt,'error');}return false;}}var sb=f.querySelector('button[type="submit"]');if(sb&&sb.disabled)return false;if(sb){sb.disabled=true;sb.setAttribute('aria-busy','true');}var fd=new FormData(f),b={},multiNames={};f.querySelectorAll('input[type=checkbox][data-multi-checkbox]').forEach(function(cb){multiNames[cb.name]=true;if(!Array.isArray(b[cb.name]))b[cb.name]=[];if(cb.checked)b[cb.name].push(cb.value);});fd.forEach(function(v,k){if(multiNames[k])return;if(f.elements[k]&&f.elements[k].type==='checkbox'){b[k]=f.elements[k].checked;}else{b[k]=v;}});f.querySelectorAll('input[type=checkbox]').forEach(function(cb){if(!multiNames[cb.name])b[cb.name]=cb.checked;});if(isBillForm&&!b.mode){var mEl=f.querySelector('select[name="mode"]');b.mode=(mEl&&mEl.value)||'Pending';}fetch(f.action,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return {};}).then(function(d){return {ok:r.ok,data:d};});}).then(function(res){if(!res.ok||(res.data&&res.data.ok===false)){throw new Error((res.data&&res.data.error)||'Could not save.');}var d=res.data;var msg=(d&&d.message)||'Saved.';if(isBillForm||!fb){if(window.uiNotify)window.uiNotify(msg,'success');}else{fb.className='ui-clinical-feedback alert alert-success mt-2 py-2 px-3';fb.textContent=msg;}if(window.dentagramSync)window.dentagramSync.notify(isBillForm?'billing':'clinical');if(typeof GetTimelineView==='function'&&typeof flagA!=='undefined'){try{GetTimelineView(flagA);}catch(ex){}}if(typeof GetBillingDetail==='function'){try{GetBillingDetail('${esc(patientId)}');}catch(ex){}}try{f.dispatchEvent(new CustomEvent('ui:clinical-saved',{bubbles:true,detail:{actionUrl:f.action,message:msg,data:d}}));}catch(ex){}}).catch(function(err){var emsg=window.uiFormatFriendlyError?window.uiFormatFriendlyError(err,'Could not save.'):((err&&err.message)||'Could not save.');if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent=emsg;}else if(window.uiNotify){window.uiNotify(emsg,'error');}}).finally(function(){if(sb){sb.disabled=false;sb.removeAttribute('aria-busy');}});return false;})(this,event)`;
}

function buildUnifiedRxHtml(patientId, context = 'consultation') {
  const pid = resolvePatientId(patientId, '');
  const p = pid ? findPatient(pid) : null;
  if (!p) return buildNoPatientSelectedHtml('prescriptions');
  const isConsult = context === 'consultation';
  const items = (state.prescriptions || []).filter((r) => String(r.patientId) === String(p.id));
  const masterOpts = (state.medicinesMasterList || state.remediesMasterList || [])
    .map((m) => `<option value="${esc(m.name)}">${esc(m.name)}${(m.dosage || m.defaultDosage) ? ` (${esc(m.dosage || m.defaultDosage)})` : ''}</option>`)
    .join('');
  const pkgList = state.packageRemediesList || [];
  const alertsJson = esc(JSON.stringify(getPatientAllergyAlertList(p)));
  const medInputId = isConsult ? 'rxMedConsult' : 'rxMed';
  const doseInputId = isConsult ? 'rxDoseConsult' : 'rxDosage';
  const durInputId = isConsult ? 'rxDurConsult' : 'rxDur';
  const instInputId = isConsult ? 'rxInstConsult' : 'rxInst';
  const warnId = isConsult ? 'rxAllergyWarnConsult' : 'rxAllergyWarnModal';
  const allergyBlock = buildRxAllergyHelperHtml(p, medInputId, warnId);

  const pkgBarHtml = pkgList.length
    ? `<div class="d-flex flex-wrap align-items-center mb-3 p-2 rounded border" style="background:var(--ui-surface-subtle);gap:8px;">
        <label for="rxPkgSelect_${esc(context)}" class="small font-weight-bold mb-0 text-muted text-nowrap"><i class="fas fa-boxes mr-1" aria-hidden="true"></i>Package Remedies:</label>
        <select id="rxPkgSelect_${esc(context)}" class="form-control form-control-sm" style="width:auto;min-width:190px;flex:1 1 190px;">
          <option value="">Select a quick-apply kit...</option>
          ${pkgList.map((k) => `<option value="${esc(k.id)}">${esc(k.name)}${k.items ? ` — ${esc(String(k.items).slice(0, 60))}` : ''}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-xs btn-outline-primary js-rx-apply-pkg" data-rx-context="${esc(context)}" data-patient-id="${esc(p.id)}" data-select-id="rxPkgSelect_${esc(context)}" data-endpoint="${isConsult ? '/dental/applypackage' : '/patient/applypackage'}">Apply Kit</button>
      </div>`
    : '';

  const commonDentalRx = [
    { name: 'Amoxicillin 500mg', dose: '1-1-1', dur: '5 Days', inst: 'After Food' },
    { name: 'Ibuprofen 400mg', dose: '1-0-1', dur: '3 Days', inst: 'After Food' },
    { name: 'Paracetamol 650mg', dose: '1-0-1', dur: '3 Days', inst: 'After Food' },
    { name: 'Metronidazole 400mg', dose: '1-1-1', dur: '5 Days', inst: 'After Food' },
    { name: 'Pantoprazole 40mg', dose: '1-0-0', dur: '5 Days', inst: 'Before Food' },
    { name: 'Chlorhexidine 0.2% Mouthwash', dose: '1-0-1', dur: '7 Days', inst: 'After Food' }
  ];
  const hasPenicillinAllergy = getPatientAllergyAlertList(p).some((a) => /penicillin|amoxicill|amoxycill|ampicill|augmentin|amoxyclav|beta[- ]?lactam/i.test(String(a)));
  const quickRxChipsHtml = `<div class="d-flex flex-wrap align-items-center mb-3 ui-rx-quick-bar" style="gap:6px;" aria-label="Common dental prescriptions">
    <span class="small text-muted font-weight-bold mr-1">Quick Rx:</span>
    ${commonDentalRx.map((q) => {
      const warnPen = hasPenicillinAllergy && /amoxicillin|amoxycillin|augmentin|amoxyclav|ampicillin|penicillin/i.test(q.name);
      const cls = warnPen ? 'btn btn-xs btn-outline-danger ui-rx-chip js-rx-quick-med' : 'btn btn-xs btn-outline-secondary ui-rx-chip js-rx-quick-med';
      const titleAttr = warnPen ? ' title="Caution: documented Penicillin allergy"' : '';
      const iconHtml = warnPen ? '<i class="fas fa-exclamation-triangle mr-1" aria-hidden="true"></i>' : '';
      return `<button type="button" class="${cls}"${titleAttr} data-rx-med="${esc(q.name)}" data-rx-dose="${esc(q.dose)}" data-rx-dur="${esc(q.dur)}" data-rx-inst="${esc(q.inst)}" onclick="var f=this.closest('.ui-rx-workspace');if(!f)return;var m=f.querySelector('#${esc(medInputId)}'),d=f.querySelector('#${esc(doseInputId)}'),du=f.querySelector('#${esc(durInputId)}'),ins=f.querySelector('#${esc(instInputId)}');if(m){m.value=this.getAttribute('data-rx-med');m.dispatchEvent(new Event('input',{bubbles:true}));}if(d)d.value=this.getAttribute('data-rx-dose');if(du)du.value=this.getAttribute('data-rx-dur');if(ins)ins.value=this.getAttribute('data-rx-inst');">${iconHtml}${esc(q.name)}</button>`;
    }).join('')}
  </div>`;
  const lastRxItem = items.length ? items[items.length - 1] : null;
  const copyLastRxBtnHtml = lastRxItem
    ? `<button type="button" class="btn btn-sm btn-outline-primary js-rx-copy-last" data-rx-med="${esc(lastRxItem.medicine || lastRxItem.drugName || '')}" data-rx-dose="${esc(lastRxItem.dosage || '')}" data-rx-dur="${esc(lastRxItem.duration || '')}" data-rx-inst="${esc(lastRxItem.instruction || lastRxItem.instructions || '')}" onclick="var f=this.closest('.ui-rx-workspace');if(!f)return;var m=f.querySelector('#${esc(medInputId)}'),d=f.querySelector('#${esc(doseInputId)}'),du=f.querySelector('#${esc(durInputId)}'),ins=f.querySelector('#${esc(instInputId)}');if(m){m.value=this.getAttribute('data-rx-med');m.dispatchEvent(new Event('input',{bubbles:true}));m.focus();}if(d)d.value=this.getAttribute('data-rx-dose');if(du)du.value=this.getAttribute('data-rx-dur');if(ins)ins.value=this.getAttribute('data-rx-inst');"><i class="far fa-copy mr-1" aria-hidden="true"></i>Copy Last Visit Rx</button>`
    : `<button type="button" class="btn btn-sm btn-outline-secondary" disabled title="No previous prescription on file for this patient"><i class="far fa-copy mr-1" aria-hidden="true"></i>Copy Last Visit Rx</button>`;

  const doseChips = ['1-0-1', '1-1-1', '0-0-1', 'SOS']
    .map((v) => `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-chip" data-rx-target="${esc(doseInputId)}" data-rx-val="${esc(v)}">${esc(v)}</button>`).join('');
  const durChips = ['3 Days', '5 Days', '7 Days']
    .map((v) => `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-chip" data-rx-target="${esc(durInputId)}" data-rx-val="${esc(v)}">${esc(v)}</button>`).join('');
  const instChips = ['After Food', 'Before Food', 'At Night']
    .map((v) => `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-chip" data-rx-target="${esc(instInputId)}" data-rx-val="${esc(v)}">${esc(v)}</button>`).join('');

  const rows = items.map((r) => `<tr data-rx-row-id="${esc(r.id)}">
    <td data-label="Medicine"><strong>${esc(r.medicine || r.drugName)}</strong></td>
    <td data-label="Dosage" class="tabular-nums">${esc(r.dosage || '—')}</td>
    <td data-label="Duration">${esc(r.duration || '—')}</td>
    <td data-label="Instruction">${esc(r.instruction || r.instructions || '—')}</td>
    <td data-label="Actions" style="white-space:nowrap;">
      <span class="d-inline-flex" style="gap:4px;">
        <button type="button" class="btn btn-xs btn-outline-secondary js-rx-edit" data-rx-context="${esc(context)}" data-patient-id="${esc(p.id)}" data-rx-id="${esc(r.id)}" data-rx-medicine="${esc(r.medicine || r.drugName || '')}" data-rx-dosage="${esc(r.dosage || '')}" data-rx-duration="${esc(r.duration || '')}" data-rx-instruction="${esc(r.instruction || r.instructions || '')}">Edit</button>
        <button type="button" class="btn btn-xs btn-outline-danger js-rx-delete" data-rx-context="${esc(context)}" data-patient-id="${esc(p.id)}" data-rx-id="${esc(r.id)}" data-rx-medicine="${esc(r.medicine || r.drugName || '')}" data-ui-self-confirm="1">Delete</button>
      </span>
    </td>
  </tr>`).join('')
    || '<tr><td colspan="5" class="text-center text-muted ui-empty-row">No prescriptions recorded for this patient</td></tr>';

  const rxOnsubmit = buildClinicalAjaxOnsubmit(p.id);
  const formAttrs = isConsult
    ? `id="uiAddPrescriptionForm_consult" class="js-unified-rx-form mb-3" hx-post="/dental/addprescription" hx-target="#section3" hx-swap="innerHTML" data-ui-toast="Prescription added" data-ui-sync="clinical" data-rx-context="consultation" data-rx-allergies="${alertsJson}" data-rx-warn-target="${esc(warnId)}"`
    : `id="uiAddPrescriptionForm" class="ui-clinical-form js-unified-rx-form mb-3" action="/patient/getaddprescription" method="post" data-action="/patient/getaddprescription" data-rx-context="patient" data-rx-allergies="${alertsJson}" data-rx-warn-target="${esc(warnId)}" onsubmit="${esc(rxOnsubmit)}"`;

  return `<div class="card p-3 ui-rx-workspace" data-rx-workspace="${esc(context)}" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;">
      <h2 class="h5 m-0">Prescriptions &amp; Remedies <span class="badge ui-badge ui-badge-teal tabular-nums ml-1">${items.length}</span></h2>
      <div class="d-inline-flex flex-wrap" style="gap:6px;">
        ${copyLastRxBtnHtml}
        <button type="button" class="btn btn-sm btn-outline-secondary js-rx-print" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}"><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Rx</button>
      </div>
    </div>
    ${allergyBlock}
    ${pkgBarHtml}
    ${quickRxChipsHtml}
    <form ${formAttrs}>
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <input type="hidden" name="patientID" value="${esc(p.id)}">
      <div class="form-row">
        <div class="col-12 col-md-4 mb-2">
          <label for="${esc(medInputId)}" class="small text-muted mb-1">Medicine</label>
          <input name="medicine" id="${esc(medInputId)}" list="uiRxMaster" class="form-control form-control-sm" placeholder="Search or type medicine name" value="" autocomplete="off" required>
          <datalist id="uiRxMaster">${masterOpts}</datalist>
        </div>
        <div class="col-12 col-md-8 mb-2">
          <div class="form-row">
            <div class="col-6 col-sm-4 mb-2 mb-sm-0">
              <label for="${esc(doseInputId)}" class="small text-muted mb-1">Dosage</label>
              <input name="dosage" id="${esc(doseInputId)}" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 1-0-1">
              <div class="d-flex flex-wrap mt-1 ui-rx-chip-group" style="gap:4px;">${doseChips}</div>
            </div>
            <div class="col-6 col-sm-3 mb-2 mb-sm-0">
              <label for="${esc(durInputId)}" class="small text-muted mb-1">Duration</label>
              <input name="duration" id="${esc(durInputId)}" class="form-control form-control-sm" value="" placeholder="e.g. 5 Days">
              <div class="d-flex flex-wrap mt-1 ui-rx-chip-group" style="gap:4px;">${durChips}</div>
            </div>
            <div class="col-12 col-sm-5">
              <label for="${esc(instInputId)}" class="small text-muted mb-1">Instruction</label>
              <input name="instruction" id="${esc(instInputId)}" class="form-control form-control-sm" value="" placeholder="e.g. After Food">
              <div class="d-flex flex-wrap mt-1 ui-rx-chip-group" style="gap:4px;">${instChips}</div>
            </div>
          </div>
        </div>
      </div>
      <div class="d-flex justify-content-end mt-1">
        <button type="submit" class="btn btn-sm btn-primary">Add Rx</button>
      </div>
      <div class="ui-clinical-feedback" role="status" aria-live="polite"></div>
    </form>
    <div class="js-rx-inline-editor mb-3" style="display:none;"></div>
    <div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards"><thead><tr><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instruction</th><th style="width:128px;">Actions</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function buildPrescriptionsHtml(patientId) {
  return buildUnifiedRxHtml(patientId, 'consultation');
}

function buildUnifiedBillingLedgerHtml(patientId, { context = 'patient', invoiceType = 'op', createdBillId = '' } = {}) {
  const pid = resolvePatientId(patientId, '');
  const p = pid ? findPatient(pid) : null;
  if (!p) return buildNoPatientSelectedHtml(context === 'consultation' ? 'consultation billing' : 'billing');
  const isConsult = context === 'consultation';
  const bills = (state.patientBills && (state.patientBills[p.id] || state.patientBills[String(p.id)])) || [];
  const activeBills = bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided');
  const totalBilled = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.amount || 0)), 0));
  const totalPaid = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.paid || 0)), 0));
  const totalDue = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));

  const procs = (state.dentalProcedures || []).filter((pr) => String(pr.patientId) === String(p.id));
  const billedProcIds = getBilledProcIdSetFromBills(bills);
  const unbilledProcs = procs.filter((pr) => !billedProcIds.has(String(pr.id)));
  const defaultUnbilledTotal = store.roundCurrency(unbilledProcs.reduce((s, pr) => s + Math.max(0, Number(pr.total || 0)), 0));
  const defaultUnbilledTitle = unbilledProcs.length ? unbilledProcs.map((pr) => pr.name).slice(0, 3).join(', ') : '';
  const defaultUnbilledIds = unbilledProcs.map((pr) => String(pr.id)).join(',');

  const unbilledHtml = procs.length
    ? `<div class="mb-3 p-2 rounded border" style="background:var(--ui-surface-subtle);">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2" style="gap:6px;">
          <strong class="small" style="color:var(--ui-ink);">Consultation Procedures (${unbilledProcs.length} unbilled / ${procs.length} total)</strong>
          ${unbilledProcs.length
            ? `<button type="button" class="btn btn-xs btn-outline-primary js-bill-fill-procs">Fill Invoice from Selected</button>`
            : `<span class="badge badge-success">All procedures invoiced</span>`}
        </div>
        <div class="table-responsive" tabindex="0">
          <table class="table table-sm table-bordered mb-0 ui-responsive-cards">
            <thead><tr><th style="width:36px;">Sel</th><th>Tooth</th><th>Procedure</th><th>Net</th><th>Status</th></tr></thead>
            <tbody>
              ${procs.map((pr) => {
                const isBilled = billedProcIds.has(String(pr.id));
                const checkedAttr = (!isBilled && isConsult) ? ' checked' : '';
                return `<tr class="${isBilled ? 'text-muted' : ''}">
                  <td data-label="Select"><input type="checkbox" class="js-unbilled-proc-cb" value="${esc(pr.id)}" data-proc-name="${esc(pr.name)}" data-proc-total="${esc(pr.total)}"${checkedAttr}${isBilled ? ' disabled aria-label="Already billed"' : ` aria-label="Select ${esc(pr.name)}"`}></td>
                  <td data-label="Tooth" class="tabular-nums">#${esc(pr.teeth || '—')}</td>
                  <td data-label="Procedure">${esc(pr.name)}</td>
                  <td data-label="Net" class="tabular-nums"><strong>${esc(formatINR(pr.total))}</strong></td>
                  <td data-label="Status">${isBilled ? '<span class="badge badge-secondary">Billed</span>' : '<span class="badge badge-warning">Unbilled</span>'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`
    : '';

  const formId = isConsult ? 'uiAddBillForm_consult' : `uiAddBillForm_${invoiceType}`;
  const actionUrl = isConsult ? '/patient/savebill' : (invoiceType === 'indoor' ? '/patient/getaddindoorbill' : '/patient/getaddbill');
  const descId = isConsult ? 'consultBillDesc' : 'billDesc';
  const totalId = isConsult ? 'consultBillTotal' : 'billTotal';
  const paidId = isConsult ? 'consultBillPaid' : 'billPaid';
  const modeId = isConsult ? 'consultBillMode' : 'billMode';

  const billOnsubmit = buildClinicalAjaxOnsubmit(p.id);
  const billFormAttrs = isConsult
    ? `id="${esc(formId)}" class="js-unified-bill-form p-3 rounded border mb-3" style="background:var(--ui-surface-subtle);" hx-post="/patient/savebill" hx-target="#section4" hx-swap="innerHTML" data-ui-toast="Invoice created" data-ui-sync="billing" data-billing-context="consultation"`
    : `id="${esc(formId)}" class="ui-clinical-form js-unified-bill-form p-3 rounded border mb-3" style="background:var(--ui-surface-subtle);" action="${esc(actionUrl)}" method="post" novalidate data-action="${esc(actionUrl)}" data-stay-open="1" data-billing-context="patient" onsubmit="${esc(billOnsubmit)}"`;

  const initTitleVal = (isConsult && unbilledProcs.length) ? defaultUnbilledTitle : '';
  const initTotalVal = (isConsult && defaultUnbilledTotal > 0) ? String(defaultUnbilledTotal) : '';
  const initProcIdsVal = (isConsult && unbilledProcs.length) ? defaultUnbilledIds : '';

  const invoiceCardsHtml = bills.length
    ? `<div class="d-flex flex-column" style="gap:10px;">
        ${bills.map((b) => {
          const isVoided = String(b.status || '').toLowerCase() === 'voided';
          const isHighlighted = createdBillId && String(b.id) === String(createdBillId);
          const cleanNotes = stripInternalBillMeta(b.notes || '');
          const pays = Array.isArray(b.payments) ? b.payments : [];
          const payRows = pays.map((py) => `
            <div class="d-flex flex-wrap align-items-center justify-content-between py-1 pl-2 mt-1 ui-invoice-pay-item" style="border-left:2px solid var(--ui-line-strong);gap:6px;font-size:12px;">
              <span class="tabular-nums">${esc(formatDisplayDate(py.date))} &middot; <strong>${esc(formatINR(py.amount))}</strong> (${esc(py.mode || 'UPI / GPay')})${py.notes ? ' — ' + esc(py.notes) : ''}</span>
              ${isVoided ? '' : `<span class="d-inline-flex" style="gap:4px;">
                <button type="button" class="btn btn-xs btn-outline-secondary js-bill-edit-pay" data-payment-id="${esc(py.id)}" data-amount="${esc(py.amount)}" data-mode="${esc(py.mode || 'UPI / GPay')}" data-date="${esc(py.date || '')}" data-notes="${esc(py.notes || '')}">Edit</button>
                <button type="button" class="btn btn-xs btn-outline-danger js-bill-del-pay" data-payment-id="${esc(py.id)}" data-bill-id="${esc(b.id)}" data-amount="${esc(py.amount)}" data-mode="${esc(py.mode || 'UPI / GPay')}" data-ui-self-confirm="1">Delete</button>
              </span>`}
            </div>`).join('');
          const bBal = store.roundCurrency(Number(b.balance || 0));
          const bPaid = store.roundCurrency(Number(b.paid || 0));
          const statusText = isVoided ? 'Voided' : (bBal <= 0 ? 'Paid' : (bPaid > 0 ? 'Partial' : 'Pending'));
          const railColor = isVoided ? 'var(--ui-line)' : (bBal <= 0 ? 'var(--ui-teal)' : (bPaid > 0 ? 'var(--ui-saffron, #B45309)' : 'var(--ui-danger, #B42318)'));
          const payAmtId = `payAmt_${esc(b.id)}`;
          const payModeId = `payMode_${esc(b.id)}`;
          const halfAmt = store.roundForCurrency(bBal / 2, activeCurrencyCode);
          const curSym = (store.getCurrencyMeta(activeCurrencyCode) || {}).symbol || activeCurrencyCode;
          const setAmtJs = (val) => `var i=document.getElementById('${payAmtId}');if(i){i.value='${val}';i.dispatchEvent(new Event('input',{bubbles:true}));}`;
          const quickChipHtml = [
            `<button type="button" class="btn btn-xs btn-outline-primary" onclick="${setAmtJs(bBal)}">Pay Full</button>`,
            halfAmt > 0 && halfAmt < bBal ? `<button type="button" class="btn btn-xs btn-outline-secondary" onclick="${setAmtJs(halfAmt)}">50%</button>` : '',
            bBal >= 500 ? `<button type="button" class="btn btn-xs btn-outline-secondary tabular-nums" onclick="${setAmtJs(500)}">${esc(curSym)}500</button>` : '',
            bBal >= 1000 ? `<button type="button" class="btn btn-xs btn-outline-secondary tabular-nums" onclick="${setAmtJs(1000)}">${esc(curSym)}1,000</button>` : ''
          ].filter(Boolean).join('');
          const payForm = (!isVoided && bBal > 0)
            ? `<div class="mt-2 pt-2 js-bill-pay-row" data-bill-id="${esc(b.id)}" style="border-top:1px dashed var(--ui-line);">
                <div class="d-flex flex-wrap align-items-center mb-2" style="gap:4px;">${quickChipHtml}</div>
                <div class="form-row align-items-end">
                  <div class="col-6 col-sm-4 mb-2 mb-sm-0">
                    <label for="${payAmtId}" class="small text-muted mb-1">Payment Amount (${esc(activeCurrencyCode)})</label>
                    <input id="${payAmtId}" type="number" min="0.01" max="${esc(bBal)}" step="0.01" class="form-control form-control-sm tabular-nums js-bill-pay-amt" value="${esc(bBal)}" placeholder="e.g. ${esc(bBal)}">
                  </div>
                  <div class="col-6 col-sm-4 mb-2 mb-sm-0">
                    <label for="${payModeId}" class="small text-muted mb-1">Payment Mode</label>
                    <select id="${payModeId}" class="form-control form-control-sm js-bill-pay-mode" onchange="try{localStorage.setItem('pulse.lastPayMode',this.value);}catch(e){}">
                      <option value="UPI / GPay">UPI / GPay</option>
                      <option value="Cash">Cash</option>
                      <option value="Card">Card</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div class="col-12 col-sm-4">
                    <button type="button" class="btn btn-sm btn-primary btn-block js-bill-add-pay" data-bill-id="${esc(b.id)}">Record Payment</button>
                  </div>
                </div>
              </div>`
            : '';
          return `<div class="pl-3 py-2 ui-invoice-rail${isHighlighted ? ' ui-bill-card-highlight' : ''}" data-bill-card="${esc(b.id)}" style="border-left:3px solid ${railColor};border-bottom:1px solid var(--ui-line);${isVoided ? 'opacity:0.7;' : ''}">
            <div class="d-flex flex-wrap justify-content-between align-items-start" style="gap:8px;">
              <div>
                <div style="font-weight:600;font-size:13px;color:var(--ui-ink);">${esc(b.title || b.description)} <span class="small text-muted font-weight-normal tabular-nums">#${esc(b.billNo || String(b.id).slice(-6))}</span></div>
                <div class="small text-muted tabular-nums">${esc(formatDisplayDate(b.date))} &middot; Total: <strong>${esc(formatINR(b.amount))}</strong> &middot; Paid: <strong class="text-success">${esc(formatINR(bPaid))}</strong> &middot; Balance: <strong class="${(!isVoided && bBal > 0) ? 'text-danger' : 'text-muted'}">${esc(formatINR(isVoided ? 0 : bBal))}</strong></div>
                ${cleanNotes ? `<div class="small text-muted mt-1">${esc(cleanNotes)}</div>` : ''}
                ${isVoided && b.voidReason ? `<div class="small text-danger mt-1">Voided: ${esc(b.voidReason)}</div>` : ''}
              </div>
              <div class="d-inline-flex flex-wrap align-items-center" style="gap:4px;">
                ${apptStatusChip(statusText)}
                ${isVoided ? '' : `<button type="button" class="btn btn-xs btn-outline-primary js-bill-print-receipt" data-bill-id="${esc(b.id)}" data-bill-no="${esc(b.billNo || String(b.id).slice(-6))}" data-bill-title="${esc(b.title || b.description || 'Invoice')}" data-bill-date="${esc(formatDisplayDate(b.date))}" data-bill-amount="${esc(b.amount)}" data-bill-paid="${esc(bPaid)}" data-bill-balance="${esc(bBal)}" data-bill-mode="${esc(b.mode || 'Pending')}" data-bill-status="${esc(statusText)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}" data-patient-mobile="${esc(p.mobile || '')}">Print Receipt</button>
                <button type="button" class="btn btn-xs btn-outline-secondary js-bill-edit" data-bill-id="${esc(b.id)}" data-bill-title="${esc(b.title || 'Invoice')}" data-bill-amount="${esc(b.amount)}" data-bill-notes="${esc(cleanNotes)}">Edit</button>
                <button type="button" class="btn btn-xs btn-outline-warning js-bill-void" data-bill-id="${esc(b.id)}" data-bill-title="${esc(b.title || 'Invoice')}">Void</button>`}
                <button type="button" class="btn btn-xs btn-outline-danger js-bill-delete" data-bill-id="${esc(b.id)}" data-bill-title="${esc(b.title || 'Invoice')}" data-ui-self-confirm="1">Delete</button>
              </div>
            </div>
            <div class="js-bill-inline-editor mt-2" style="display:none;"></div>
            ${payRows ? `<div class="mt-2"><div class="small text-muted" style="font-size:11px;">Payments</div>${payRows}</div>` : ''}
            ${payForm}
          </div>`;
        }).join('')}
      </div>`
    : `<div class="ui-empty-state mt-2"><p class="ui-empty-state-title">No invoices generated yet</p><p class="ui-empty-state-desc">Create an invoice above to record payments and print receipts.</p></div>`;

  const estimates = (state.patientEstimates && (state.patientEstimates[p.id] || state.patientEstimates[String(p.id)])) || [];
  const estimatesHtml = `<div class="mt-4 pt-3 border-top" data-estimates-section="1">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-2" style="gap:8px;">
      <h3 class="h6 m-0 font-weight-bold" style="color:var(--ui-ink);">Treatment Estimates (${estimates.length})</h3>
    </div>
    <form id="pdSaveEstimateForm_${esc(context)}" class="form-row align-items-end mb-3 p-2 rounded border js-unified-estimate-form" style="background:var(--ui-surface-subtle);" data-patient-id="${esc(p.id)}">
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <div class="col-12 col-md-6 mb-2 mb-md-0">
        <label for="pdEstName_${esc(context)}" class="small text-muted mb-1">Estimate Description</label>
        <input id="pdEstName_${esc(context)}" name="name" class="form-control form-control-sm" placeholder="e.g. Root Canal + Zirconia Crown" value="" required>
      </div>
      <div class="col-6 col-md-3 mb-2 mb-md-0">
        <label for="pdEstTotal_${esc(context)}" class="small text-muted mb-1">Estimated Cost (${esc(activeCurrencyCode)})</label>
        <input id="pdEstTotal_${esc(context)}" name="total" type="number" min="0.01" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 5000" required>
      </div>
      <div class="col-6 col-md-3">
        <button type="submit" class="btn btn-sm btn-outline-primary btn-block">+ Save Estimate</button>
      </div>
    </form>
    ${estimates.length
      ? `<div class="d-flex flex-column" style="gap:8px;">
          ${estimates.map((e) => {
            const isActive = e.active !== false;
            return `<div class="border rounded p-2 d-flex flex-wrap justify-content-between align-items-center" style="gap:8px;" data-estimate-id="${esc(e.id)}">
              <div>
                <div class="font-weight-bold small" style="color:var(--ui-ink);">${esc(e.name)}</div>
                <div class="small text-muted tabular-nums">${esc(e.createdAt || '—')} &middot; <strong>${esc(formatINR(e.total))}</strong> &middot; ${isActive ? '<span class="badge badge-info">Active</span>' : '<span class="badge badge-secondary">Converted / Inactive</span>'}</div>
              </div>
              <div class="d-inline-flex flex-wrap" style="gap:4px;">
                ${isActive ? `<button type="button" class="btn btn-xs btn-primary js-est-convert" data-estimate-id="${esc(e.id)}" data-patient-id="${esc(p.id)}" data-estimate-name="${esc(e.name)}">Convert to Invoice</button>` : ''}
                <button type="button" class="btn btn-xs btn-outline-danger js-est-delete" data-estimate-id="${esc(e.id)}" data-patient-id="${esc(p.id)}" data-ui-self-confirm="1">Delete</button>
              </div>
            </div>`;
          }).join('')}
        </div>`
      : `<div class="small text-muted">No treatment estimates recorded for this patient yet.</div>`}
  </div>`;

  const heading = isConsult ? 'Consultation Billing & Ledger' : (invoiceType === 'indoor' ? 'Indoor Billing & Ledger' : 'Billing & Estimates');

  return `<div class="card p-3 ui-billing-ledger" data-billing-workspace="${esc(context)}" data-patient-id="${esc(p.id)}">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;">
      <h2 class="h5 m-0">${esc(heading)}</h2>
      <div class="d-flex flex-wrap align-items-center tabular-nums" style="gap:6px;" data-billing-badges="1">
        <span class="badge badge-light border">Billed: ${esc(formatINR(totalBilled))}</span>
        <span class="badge badge-success">Paid: ${esc(formatINR(totalPaid))}</span>
        <span class="badge ${totalDue > 0 ? 'badge-warning' : 'badge-secondary'}">Balance Due: ${esc(formatINR(totalDue))}</span>
      </div>
    </div>
    ${unbilledHtml}
    <form ${billFormAttrs}>
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <input type="hidden" name="patientID" value="${esc(p.id)}">
      <input type="hidden" name="invoiceType" value="${esc(invoiceType)}">
      <input type="hidden" name="returnLedger" value="1">
      <input type="hidden" name="sourceProcIds" class="js-bill-source-procs" value="${esc(initProcIdsVal)}">
      <div class="small font-weight-bold mb-2" style="color:var(--ui-ink);">+ New Invoice</div>
      <div class="form-row">
        <div class="col-12 col-md-6 mb-2">
          <label class="small text-muted mb-1" for="${esc(descId)}">Treatment / Description</label>
          <input id="${esc(descId)}" name="${isConsult ? 'title' : 'description'}" class="form-control form-control-sm js-bill-init-desc" required placeholder="e.g. Root Canal, Crown, Consult" value="${esc(initTitleVal)}">
        </div>
        <div class="col-6 col-md-3 mb-2">
          <label class="small text-muted mb-1" for="${esc(totalId)}">Total (${esc(activeCurrencyCode)})</label>
          <input id="${esc(totalId)}" name="${isConsult ? 'amount' : 'total'}" type="number" min="0.01" step="0.01" required class="form-control form-control-sm tabular-nums js-bill-init-total" value="${esc(initTotalVal)}" placeholder="e.g. 1500">
        </div>
        <div class="col-6 col-md-3 mb-2">
          <label class="small text-muted mb-1" for="${esc(paidId)}">Initial Paid (${esc(activeCurrencyCode)})</label>
          <input id="${esc(paidId)}" name="paid" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-bill-init-paid" value="" placeholder="0">
        </div>
      </div>
      <div class="form-row align-items-end">
        <div class="col-12 col-md-6 mb-2 mb-md-0">
          <label class="small text-muted mb-1" for="${esc(modeId)}">Payment Mode <span class="text-muted">(auto-Pending when Paid = 0)</span></label>
          <select id="${esc(modeId)}" name="mode" class="form-control form-control-sm js-bill-init-mode" disabled>
            <option value="Pending" selected>Pending (Collect Later)</option>
            <option value="UPI / GPay">UPI / GPay</option>
            <option value="Cash">Cash</option>
            <option value="Card">Card</option>
            <option value="Bank Transfer">Bank Transfer</option>
          </select>
        </div>
        <div class="col-12 col-md-6 text-md-right">
          <button type="submit" class="btn btn-sm btn-primary btn-block" hx-disabled-elt="this">Create Invoice</button>
        </div>
      </div>
      <div class="ui-clinical-feedback mt-2" role="status" aria-live="polite"></div>
    </form>
    <div id="consultBillResult" role="status" aria-live="polite"></div>
    <div class="mt-2">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <strong class="small text-muted">Patient Invoices (${bills.length})</strong>
      </div>
      ${invoiceCardsHtml}
    </div>
    ${estimatesHtml}
  </div>`;
}

function buildBillingHtml(patientId, opts = {}) {
  return buildUnifiedBillingLedgerHtml(patientId, { context: 'consultation', createdBillId: opts.createdBillId || '' });
}

function buildPreviewAndPrintHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('consultation summary');
  const conds = (state.dentalConditions || []).filter((x) => String(x.patientId) === String(p.id));
  const procs = (state.dentalProcedures || []).filter((x) => String(x.patientId) === String(p.id));
  const rxs = (state.prescriptions || []).filter((x) => String(x.patientId) === String(p.id));
  const exams = (state.clinicalExams || []).filter((x) => String(x.patientId) === String(p.id));
  const notes = (state.notes || []).filter((x) => String(x.patientId) === String(p.id));
  const bills = (state.patientBills && (state.patientBills[p.id] || state.patientBills[String(p.id)])) || [];
  const activeBills = bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided');
  const totalBilled = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.amount || 0)), 0));
  const totalPaid = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.paid || 0)), 0));
  const totalDue = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  const allergyAlerts = getPatientAllergyAlertList(p);

  const examHtml = exams.map((ex) => `<li><strong>${esc(formatDisplayDate(ex.date))}</strong>: ${esc(ex.chiefComplaint || 'Checkup')}${ex.oralExam ? ` · Findings: ${esc(ex.oralExam)}` : ''}${ex.diagnosis ? ` · Dx: ${esc(ex.diagnosis)}` : ''}${ex.treatmentPlan ? ` · Plan: ${esc(ex.treatmentPlan)}` : ''}</li>`).join('') || '<li class="text-muted">None recorded</li>';
  const condHtml = conds.map((c) => `<li>Tooth #${esc(c.teeth)}: ${esc(c.conditionName)} (${esc(formatDisplayDate(c.date))})</li>`).join('') || '<li class="text-muted">None charted</li>';
  const procHtml = procs.map((x) => `<li>Tooth #${esc(x.teeth)}: ${esc(x.name)} (${esc(formatINR(x.total))})</li>`).join('') || '<li class="text-muted">None recorded</li>';
  const rxHtml = rxs.map((x) => `<li>${esc(x.medicine)} — ${esc(x.dosage)} × ${esc(x.duration)} (${esc(x.instruction)})</li>`).join('') || '<li class="text-muted">None prescribed</li>';
  const noteHtml = notes.map((n) => `<li><strong>${esc(formatDisplayDate(n.date))}</strong> (${esc(n.arch || 'General')}): ${esc(n.note || n.text)}</li>`).join('');
  const billRowsHtml = bills.map((b) => {
    const isVoided = String(b.status || '').toLowerCase() === 'voided';
    const bBal = store.roundCurrency(Number(b.balance || 0));
    const bPaid = store.roundCurrency(Number(b.paid || 0));
    const st = isVoided ? 'Voided' : (bBal <= 0 ? 'Paid' : (bPaid > 0 ? 'Partial' : 'Pending'));
    return `<li>${esc(formatDisplayDate(b.date))} · <strong>${esc(b.title || b.description || 'Invoice')}</strong> — Total: ${esc(formatINR(b.amount))}, Paid: ${esc(formatINR(b.paid))}, Balance: ${esc(formatINR(isVoided ? 0 : bBal))} (${esc(st)})</li>`;
  }).join('') || '<li class="text-muted">No invoices recorded</li>';

  const doc = state.doctor || {};
  const clinicHeader = doc.clinicName || doc.name || 'Dentagram Dental Clinic';
  const docName = doc.name ? (doc.name.startsWith('Dr') ? doc.name : `Dr. ${doc.name}`) : 'Attending Dentist';
  const docQual = String(doc.qualification || '').trim();
  const docReg = String(doc.registrationNo || doc.regNo || doc.dentalRegNo || '').trim();
  const docSub = `${docName}${docQual ? ` · ${docQual}` : ''}${docReg ? ` · Reg. No: ${docReg}` : ''}`;
  const rawAddr = String(doc.address || '').trim();
  const rawCity = String(doc.city || '').trim();
  const rawState = String(doc.state || '').trim();
  const addrParts = [];
  if (rawAddr) addrParts.push(rawAddr);
  if (rawCity && !rawAddr.toLowerCase().includes(rawCity.toLowerCase())) addrParts.push(rawCity);
  if (rawState && !rawAddr.toLowerCase().includes(rawState.toLowerCase())) addrParts.push(rawState);
  const clinicAddr = addrParts.join(', ');
  const clinicPhone = String(doc.phone || '').trim();
  const ageVal = computePatientAgeYears(p);
  const ageGender = `${ageVal !== null ? `${ageVal} yrs / ` : ''}${formatGenderLabel(p.gender)}`;
  const printDate = formatDisplayDate(getClinicAnchorDateDDMMYYYY());
  const allergyBanner = allergyAlerts.length
    ? `<div class="alert alert-warning py-2 px-3 mb-3 small"><strong>Allergies / Medical Alerts:</strong> ${esc(allergyAlerts.join(', '))}</div>`
    : '<div class="small text-muted mb-3"><strong>Allergies / Medical Alerts:</strong> None reported</div>';
  return `<div class="card p-4 ui-print-sheet">
    <div class="d-flex justify-content-between align-items-start border-bottom pb-2 mb-3" style="gap:12px;">
      <div>
        <h2 class="h5 m-0">${esc(clinicHeader)}</h2>
        <div class="small font-weight-bold text-muted">${esc(docSub)}</div>
        ${clinicAddr || clinicPhone ? `<div class="small text-muted">${esc([clinicAddr, clinicPhone ? `Tel: ${clinicPhone}` : ''].filter(Boolean).join(' · '))}</div>` : ''}
        <div class="small text-muted mt-1" style="font-variant-numeric:tabular-nums;"><strong>Patient:</strong> ${esc(p.fullName)} (${esc(ageGender)}) · File #${esc(p.fileNumber)} · ${esc(p.mobile || '—')} · Branch: ${esc(p.locationName || 'Main Clinic')} · Date: ${esc(printDate)}</div>
      </div>
      <button type="button" class="btn btn-sm btn-primary ui-print-hide js-print-case-paper" onclick="if(window.uiPrintCasePaper){window.uiPrintCasePaper(this);}else{window.print();}">Print</button>
    </div>
    ${allergyBanner}
    <h6>Clinical Examination</h6><ul class="mb-3">${examHtml}</ul>
    <h6>Dental Findings</h6><ul class="mb-3">${condHtml}</ul>
    <h6>Procedures</h6><ul class="mb-3">${procHtml}</ul>
    <h6>Prescriptions</h6><ul class="mb-3">${rxHtml}</ul>
    ${noteHtml ? `<h6>Clinical Notes</h6><ul class="mb-3">${noteHtml}</ul>` : ''}
    <h6>Billing Summary</h6>
    <div class="small mb-2 tabular-nums"><strong>Billed:</strong> ${esc(formatINR(totalBilled))} &middot; <strong>Paid:</strong> ${esc(formatINR(totalPaid))} &middot; <strong>Balance Due:</strong> ${esc(formatINR(totalDue))}</div>
    <ul class="mb-0 tabular-nums">${billRowsHtml}</ul>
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
  const procRows = procs.map((x) => `<tr><td data-label="Date">${esc(resolveProcedureDisplayDate(x, notes, p.addedDate))}</td><td data-label="Tooth">Tooth #${esc(x.teeth)}</td><td data-label="Procedure">${esc(x.name)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(x.total))}</td><td data-label="Notes">${esc(x.notes || '')}</td></tr>`).join('');
  const noteRows = notes.map((n) => `<li class="list-group-item"><strong>${esc(formatDisplayDate(n.date))}:</strong> ${esc(n.note)}</li>`).join('');
  return `<div class="card p-3">
    <h2 class="h5 mb-3">Consultation History — ${esc(p.fullName)}</h2>
    ${procRows ? `<div class="table-responsive mb-3" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Tooth</th><th>Procedure</th><th>Amount</th><th>Notes</th></tr></thead><tbody>${procRows}</tbody></table></div>` : ''}
    ${noteRows ? `<h3 class="h6">Clinical Notes</h3><ul class="list-group list-group-flush">${noteRows}</ul>` : ''}
  </div>`;
}

function buildSettingsTableFragment(key) {
  const schema = SETTINGS_SCHEMAS[key] || SETTINGS_SCHEMAS.fees;
  const rows = state[schema.stateKey] || [];
  const isLastAdminLocked = key === 'users' && rows.length <= 1;
  const thead = schema.cols.map(([h]) => `<th>${esc(h)}</th>`).join('') + '<th style="width:140px;">Action</th>';
  const tbody = rows.map((row, idx) => {
    const rowId = row.id !== undefined ? String(row.id) : String(idx);
    const cells = schema.cols.map(([h, f]) => {
      const rawVal = row[f] ?? '';
      if (f === 'status' && rawVal) {
        const stLower = String(rawVal).toLowerCase();
        const stCls = /inactive|deact|closed/i.test(stLower) ? 'ui-status-cancelled' : (/half|pending/i.test(stLower) ? 'ui-status-waiting' : 'ui-status-confirmed');
        return `<td data-label="${esc(h)}"><span class="ui-status ${stCls}">${esc(rawVal)}</span></td>`;
      }
      if (key === 'fees' && f === 'amount' && String(rawVal).trim() !== '') {
        const cleanedAmt = String(rawVal).replace(/^\s*(?:₹|Rs\.?|\$|€|£|¥|A\$|C\$|S\$|NZ\$|RM|CHF|AED|SAR|د\.إ|﷼|R)\s*/i, '').replace(/,/g, '').trim();
        const numAmt = Number(cleanedAmt);
        const feeDisplay = Number.isFinite(numAmt) && cleanedAmt !== ''
          ? formatINR(numAmt)
          : `${activeCurrencySymbol}${String(rawVal).trim()}`;
        return `<td data-label="${esc(h)}" class="tabular-nums">${esc(feeDisplay)}</td>`;
      }
      const displayVal = String(rawVal).trim() === '' ? '—' : rawVal;
      return `<td data-label="${esc(h)}">${esc(displayVal)}</td>`;
    }).join('');
    const rowJson = esc(JSON.stringify({ id: rowId, ...Object.fromEntries(schema.cols.map(([, f]) => [f, row[f] ?? ''])) }));
    const deleteBtn = isLastAdminLocked
      ? `<button type="button" class="btn btn-xs btn-outline-secondary" disabled title="At least one clinic administrator is required" aria-label="Protected — cannot delete last clinic administrator">Protected</button>`
      : `<button type="button" class="btn btn-xs btn-outline-danger" hx-post="/settings/${encodeURIComponent(key)}/delete" hx-vals='${esc(JSON.stringify({ id: rowId }))}' hx-confirm="Are you sure you want to delete this setting entry?" hx-target="#settingsTableContainer" hx-swap="innerHTML" data-ui-toast="Entry removed">Delete</button>`;
    return `<tr>${cells}<td data-label="Action"><div class="d-inline-flex" style="gap:8px;"><button type="button" class="btn btn-xs btn-outline-secondary js-settings-edit" data-row="${rowJson}">Edit</button>${deleteBtn}</div></td></tr>`;
  }).join('') || `<tr><td colspan="${schema.cols.length + 1}" data-label="Settings" class="text-center text-muted">No entries configured yet.</td></tr>`;

  return `<div class="table-responsive" tabindex="0"><table class="table table-hover table-bordered mb-0 ui-responsive-cards"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`;
}

function renderSettingsSubPage(key, readPage) {
  const resolvedKey = SETTINGS_SCHEMAS[key] ? key : 'fees';
  const schema = SETTINGS_SCHEMAS[resolvedKey];
  const reqFields = SETTINGS_REQUIRED_FIELDS[resolvedKey] || (schema.cols[0] ? [schema.cols[0][1]] : []);
  const fieldColCls = schema.cols.length >= 5 ? 'col-md-3 col-lg-2' : `col-md-${schema.cols.length <= 3 ? 4 : 3}`;
  const submitColCls = schema.cols.length >= 5 ? 'col-md-3 col-lg-2 ml-auto' : 'col-md-2';
  const inputs = schema.cols.map(([label, field]) => {
    const colCls = (resolvedKey === 'users' && field === 'role') ? 'col-md-4 col-lg-3' : fieldColCls;
    return `
    <div class="${colCls} mb-2">
      <label for="add_${esc(field)}" class="small text-muted mb-1">${esc(label)}</label>
      ${renderSettingsFieldControl('add', label, field, '', reqFields.includes(field), resolvedKey)}
    </div>`;
  }).join('');
  const editInputs = schema.cols.map(([label, field]) => `
    <div class="form-group mb-2">
      <label for="edit_${esc(field)}" class="small text-muted mb-1">${esc(label)}</label>
      ${renderSettingsFieldControl('edit', label, field, '', reqFields.includes(field), resolvedKey)}
    </div>`).join('');

  const body = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom" style="gap:8px;">
      <h1 class="h4 m-0"><i class="${esc(schema.icon)} mr-2" style="color:var(--ui-teal);" aria-hidden="true"></i>${esc(schema.title)}</h1>
      <a href="/home/settings" class="btn btn-sm btn-outline-secondary">Back to Settings</a>
    </div>
    <form class="mb-3 p-3" style="background:var(--ui-surface-subtle);border-radius:8px;" hx-post="/settings/${encodeURIComponent(resolvedKey)}/add" hx-target="#settingsTableContainer" hx-swap="innerHTML" data-ui-reset="1" data-ui-toast="Entry added">
      <div class="form-row align-items-end">
        ${inputs}
        <div class="${submitColCls} mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Entry</button></div>
      </div>
    </form>
    <div id="settingsTableContainer">${buildSettingsTableFragment(resolvedKey)}</div>
  </div></div>
  <div id="settingsEditModal" class="ui-modal-backdrop" data-ui-modal="closed" aria-hidden="true">
    <div class="ui-confirm-dialog" style="width:100%;max-width:480px;" role="dialog" aria-modal="true" aria-labelledby="settingsEditTitle">
      <div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between">
        <span id="settingsEditTitle">Edit ${esc(schema.title)}</span>
        <button type="button" class="ui-modal-close" data-ui-modal-close="1" aria-label="Close edit dialog">&times;</button>
      </div>
      <form id="settingsEditForm" class="p-3" hx-post="/settings/${encodeURIComponent(resolvedKey)}/update" hx-target="#settingsTableContainer" hx-swap="innerHTML" data-ui-close-modal="#settingsEditModal" data-ui-toast="Entry updated">
        <input type="hidden" id="edit_id" name="id" value="">
        ${editInputs}
        <div class="d-flex justify-content-end mt-3" style="gap:8px;">
          <button type="button" class="btn btn-sm btn-outline-secondary" data-ui-modal-close="1">Cancel</button>
          <button type="submit" class="btn btn-sm btn-primary">Save Changes</button>
        </div>
      </form>
    </div>
  </div>
  <script>
    (function(){
      document.addEventListener('click', function(e){
        var btn = e.target && e.target.closest ? e.target.closest('.js-settings-edit') : null;
        if (!btn) return;
        try {
          var row = JSON.parse(btn.getAttribute('data-row') || '{}');
          var idEl = document.getElementById('edit_id');
          if (idEl) idEl.value = row.id || '';
          Object.keys(row).forEach(function(k){
            if (k === 'id') return;
            var inp = document.getElementById('edit_' + k);
            if (inp) inp.value = row[k] == null ? '' : String(row[k]);
          });
          if (window.uiOpenModal) window.uiOpenModal('#settingsEditModal', btn);
        } catch(err) {}
      });
    })();
  </script>`;

  return injectIntoSettingsShell(readPage, body, schema.title, (state.doctor && state.doctor.clinicName) || 'Dentagram');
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
    <div class="ui-alert ui-alert-info mb-3">
      <strong>SMS &amp; WhatsApp SMS Integration — Coming Soon:</strong> Live external SMS and WhatsApp dispatch will activate once the clinic messaging API key is connected. Messages submitted below are saved in your patient communication log.
    </div>
    <form class="mb-4" hx-post="/patient/sendcommunication" hx-swap="none" data-ui-reset="1" data-ui-refresh-get="/patientconnect/smshistorydetail?patientid=${encodeURIComponent(p.id)}" data-ui-refresh-target="#commLogsWrap" data-ui-toast="Communication note saved (SMS/WhatsApp delivery coming soon)">
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <input type="hidden" name="name" value="${esc(p.fullName)}">
      <input type="hidden" name="mobile" value="${esc(p.mobile)}">
      <div class="form-row align-items-center">
        <div class="col-md-3 mb-2 mb-md-0">
          <label for="commChannelSelect" class="sr-only">Channel</label>
          <select id="commChannelSelect" name="type" class="form-control">
            <option value="SMS">SMS (Coming Soon)</option>
            <option value="WhatsApp SMS">WhatsApp SMS (Coming Soon)</option>
            <option value="Internal Note">Internal Communication Log</option>
          </select>
        </div>
        <div class="col-md-9">
          <div class="input-group">
            <label for="commMessageInput" class="sr-only">Reminder message</label>
            <input id="commMessageInput" name="message" class="form-control" placeholder="Type reminder note..." required>
            <div class="input-group-append"><button class="btn btn-primary" type="submit">Log Message</button></div>
          </div>
        </div>
      </div>
    </form>
    <div id="commLogsWrap">${buildPatientCommunicationFragment(p.id)}</div>
  </div>`;
}

function buildExpensesTableHtml(includeOobBadge = false) {
  const list = state.expensesList || [];
  const totalExp = store.roundCurrency(list.reduce((s, e) => s + Number(e.amount || 0), 0));
  const badgeOob = includeOobBadge
    ? `<span id="expenseTotalBadge" hx-swap-oob="outerHTML" class="badge badge-info" style="font-size:14px;font-variant-numeric:tabular-nums;">Total Logged Expenses: ${esc(formatINR(totalExp))}</span>`
    : '';
  const rows = list.map((e) => `<tr>
    <td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(e.date))}</td>
    <td data-label="Category">${esc(e.category)}</td>
    <td data-label="Vendor">${esc(e.vendor)}</td>
    <td data-label="Amount" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatINR(e.amount))}</strong></td>
    <td data-label="Mode">${esc(e.mode)}</td>
    <td data-label="Notes">${esc(e.notes || '')}</td>
    <td data-label="Action" style="white-space:nowrap;">
      <button type="button" class="btn btn-xs btn-outline-secondary mr-1 js-exp-edit" data-id="${esc(e.id)}" data-date="${esc(e.date)}" data-category="${esc(e.category)}" data-vendor="${esc(e.vendor)}" data-amount="${esc(e.amount)}" data-mode="${esc(e.mode)}" data-notes="${esc(e.notes || '')}">Edit</button>
      <button type="button" class="btn btn-xs btn-outline-danger" data-undo-delete="/expense/delete" data-undo-id="${esc(e.id)}" data-undo-target="#expenseTableWrap" data-undo-toast="Expense deleted" data-undo-sync="expense" data-ui-self-confirm="1">Delete</button>
    </td>
  </tr>`).join('') || '<tr><td colspan="7" class="text-center text-muted ui-empty-row">No expenses logged yet.</td></tr>';
  return `${badgeOob}<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th><th>Notes</th><th style="width:130px;">Action</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function buildInventoryTableHtml() {
  const list = state.inventoryList || [];
  const rows = list.map((it) => {
    const qty = Number(it.stock || 0);
    const low = qty <= Number(it.reorderLevel || 5);
    const stText = qty <= 0 ? 'Out of Stock' : (low ? 'Low Stock' : 'In Stock');
    const stCls = qty <= 0 ? 'ui-status-cancelled' : (low ? 'ui-status-waiting' : 'ui-status-confirmed');
    return `<tr>
      <td data-label="SKU" style="font-variant-numeric:tabular-nums;">${esc(it.sku)}</td>
      <td data-label="Item"><strong>${esc(it.name)}</strong></td>
      <td data-label="Category">${esc(it.category)}</td>
      <td data-label="Available" style="font-variant-numeric:tabular-nums;">${esc(qty)} ${esc(it.unit || 'Units')}</td>
      <td data-label="Status"><span class="ui-status ${stCls}">${esc(stText)}</span></td>
      <td data-label="Action" style="white-space:nowrap;">
        <div class="d-inline-flex" style="gap:4px;">
          <button type="button" class="btn btn-xs btn-outline-secondary" hx-post="/inventory/update" hx-vals='${esc(JSON.stringify({ id: it.id, delta: -1 }))}' hx-target="#inventoryTableWrap" hx-swap="innerHTML" data-ui-toast="Stock updated" title="Decrease stock by 1">&minus;1</button>
          <button type="button" class="btn btn-xs btn-outline-secondary" hx-post="/inventory/update" hx-vals='${esc(JSON.stringify({ id: it.id, delta: 1 }))}' hx-target="#inventoryTableWrap" hx-swap="innerHTML" data-ui-toast="Stock updated" title="Increase stock by 1">+1</button>
          <button type="button" class="btn btn-xs btn-outline-secondary js-inv-edit" data-id="${esc(it.id)}" data-sku="${esc(it.sku || '')}" data-name="${esc(it.name)}" data-category="${esc(it.category)}" data-stock="${esc(qty)}" data-unit="${esc(it.unit || 'Boxes')}" data-reorder="${esc(it.reorderLevel || 5)}">Edit</button>
          <button type="button" class="btn btn-xs btn-outline-danger" data-undo-delete="/inventory/delete" data-undo-id="${esc(it.id)}" data-undo-target="#inventoryTableWrap" data-undo-toast="Inventory item deleted" data-ui-self-confirm="1">Delete</button>
        </div>
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" class="text-center text-muted ui-empty-row">No inventory items recorded.</td></tr>';
  return `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Available</th><th>Status</th><th style="width:190px;">Action</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderProfileSubPage(section, readPage) {
  const counts = getStateCounts();
  let title = 'Doctor & Clinic Profile';
  let content = '';
  const clinicTitle = (state.doctor && state.doctor.clinicName) || 'Dentagram';

  if (section === 'usage') {
    title = 'Clinic Usage, Collections & Backup';
    const txRows = (state.walletTransactions || []).map((t) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(t.date)}</td><td data-label="Product">${esc(t.product)}</td><td data-label="Type">${esc(t.type)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(t.amount))}</td><td data-label="Status"><span class="badge badge-success">${esc(t.status)}</span></td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Wallet History" class="text-center text-muted">No wallet transactions yet.</td></tr>';
    content = `
      <div class="row mb-4" style="font-variant-numeric:tabular-nums;">
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Patients</div><div id="usagePatientsCount" class="h4 m-0">${counts.patients}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Appointments</div><div id="usageAppointmentsCount" class="h4 m-0">${counts.appointments}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Total Collected</div><div id="usageCollectedVal" class="h4 m-0 text-success">${esc(formatINR(state.totalCollected || 0))}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Pending Balance</div><div id="usagePendingVal" class="h4 m-0">${esc(formatINR(state.totalPending || 0))}</div></div></div>
      </div>
      <div class="card p-3 mb-4">
        <div class="d-flex flex-wrap justify-content-between align-items-start" style="gap:12px;">
          <div>
            <h2 class="h6 mb-1">Isolated Clinic Data Backup &amp; Recovery</h2>
            <p class="small text-muted mb-3">Exports only your own doctor account&rsquo;s patients, appointments, clinical records, and billing.</p>
            <div class="d-flex flex-wrap" style="gap:8px;">
              <a href="/api/local-store" download="dentagram-clinic-backup.json" class="btn btn-sm btn-primary">Download JSON Backup</a>
              <a href="/report/export.csv" download="patients-export.csv" class="btn btn-sm btn-outline-secondary">Export Patients CSV</a>
            </div>
          </div>
          <div class="pt-1">
            <button type="button" class="btn btn-sm btn-outline-danger" hx-post="/api/local-store/clear-patients" hx-confirm="Permanently clear all patient records, appointments, notes, and bills under your doctor account? Clinic settings remain intact." hx-swap="none" data-ui-toast="All patient data cleared" data-ui-zero-ids="usagePatientsCount,usageAppointmentsCount" data-ui-zero-inr-ids="usageCollectedVal,usagePendingVal" data-ui-sync="clear-patients">Clear All Patient Data</button>
          </div>
        </div>
      </div>
      <div class="card p-3 mb-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2" style="gap:8px;">
          <h2 class="h6 m-0">SMS &amp; WhatsApp messaging gateway</h2>
          <span class="ui-pill-quiet">Coming soon</span>
        </div>
        <p class="small text-muted mb-0">Live SMS and WhatsApp SMS integration is coming soon in the next Dentagram release. Once your API keys are connected, automated reminders and billing alerts will send directly from here.</p>
      </div>
      <h2 class="h6 mb-2">Messaging Wallet &amp; Credit History (Preview)</h2>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Amount</th><th>Status</th></tr></thead><tbody>${txRows}</tbody></table></div>`;
  } else if (section === 'expenses') {
    title = 'Clinic Expenses Ledger';
    const totalExp = store.roundCurrency((state.expensesList || []).reduce((s, e) => s + Number(e.amount || 0), 0));
    const todayExpDate = getClinicAnchorDateDDMMYYYY();
    content = `
      <div class="mb-3"><span id="expenseTotalBadge" class="badge badge-info" style="font-size:14px;font-variant-numeric:tabular-nums;">Total Logged Expenses: ${esc(formatINR(totalExp))}</span></div>
      <datalist id="expCategoryPresets">
        <option value="Dental Consumables"></option>
        <option value="Lab Fees"></option>
        <option value="Clinic Rent &amp; Utilities"></option>
        <option value="Staff Salaries"></option>
        <option value="Equipment &amp; Maintenance"></option>
        <option value="Sterilization &amp; PPE"></option>
        <option value="Marketing &amp; Printing"></option>
        <option value="Clinic Operations"></option>
      </datalist>
      <form class="mb-3 p-3" style="background:var(--ui-surface-subtle);border-radius:8px;" hx-post="/expense/add" hx-target="#expenseTableWrap" hx-swap="innerHTML" data-ui-reset="1" data-ui-toast="Expense saved" data-ui-sync="expense">
        <div class="form-row align-items-end">
          <div class="col-6 col-md-2 mb-2"><label for="expDate" class="small text-muted mb-1">Date</label><input id="expDate" name="date" class="form-control form-control-sm tabular-nums" value="${esc(todayExpDate)}" placeholder="DD/MM/YYYY" required></div>
          <div class="col-6 col-md-3 mb-2"><label for="expCat" class="small text-muted mb-1">Category</label><input id="expCat" name="category" list="expCategoryPresets" class="form-control form-control-sm" placeholder="Dental Consumables" required></div>
          <div class="col-12 col-md-3 mb-2"><label for="expVendor" class="small text-muted mb-1">Vendor</label><input id="expVendor" name="vendor" class="form-control form-control-sm" placeholder="Supplier name" required></div>
          <div class="col-6 col-md-2 mb-2"><label for="expAmt" class="small text-muted mb-1">Amount (${esc(activeCurrencySymbol)})</label><input id="expAmt" name="amount" type="number" min="0.01" step="0.01" class="form-control form-control-sm tabular-nums" placeholder="1500" required></div>
          <div class="col-6 col-md-2 mb-2"><label for="expMode" class="small text-muted mb-1">Mode</label><select id="expMode" name="mode" class="form-control form-control-sm"><option>UPI</option><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></div>
        </div>
        <div class="form-row align-items-end">
          <div class="col-12 col-md-10 mb-2"><label for="expNotes" class="small text-muted mb-1">Notes (Optional)</label><input id="expNotes" name="notes" class="form-control form-control-sm" placeholder="Invoice #, item summary, or remarks"></div>
          <div class="col-12 col-md-2 mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Expense</button></div>
        </div>
      </form>
      <div id="expenseTableWrap">${buildExpensesTableHtml(false)}</div>
      <div id="expenseInlineEdit" class="card p-3 mt-3" style="display:none;background:var(--ui-surface-subtle);">
        <div class="small font-weight-bold mb-2">Edit Expense Entry</div>
        <div id="expenseEditErr" class="alert alert-danger d-none py-1 px-2 small mb-2" role="alert"></div>
        <form id="expenseEditForm" novalidate>
          <input type="hidden" id="editExpId" name="id">
          <div class="form-row align-items-end">
            <div class="col-6 col-md-2 mb-2"><label for="editExpDate" class="small text-muted mb-1">Date</label><input id="editExpDate" name="date" class="form-control form-control-sm tabular-nums" placeholder="DD/MM/YYYY" required></div>
            <div class="col-6 col-md-3 mb-2"><label for="editExpCat" class="small text-muted mb-1">Category</label><input id="editExpCat" name="category" list="expCategoryPresets" class="form-control form-control-sm" required></div>
            <div class="col-12 col-md-3 mb-2"><label for="editExpVendor" class="small text-muted mb-1">Vendor</label><input id="editExpVendor" name="vendor" aria-label="Vendor" class="form-control form-control-sm" required></div>
            <div class="col-6 col-md-2 mb-2"><label for="editExpAmt" class="small text-muted mb-1">Amount (${esc(activeCurrencySymbol)})</label><input id="editExpAmt" name="amount" type="number" min="0.01" step="0.01" class="form-control form-control-sm tabular-nums" required></div>
            <div class="col-6 col-md-2 mb-2"><label for="editExpMode" class="small text-muted mb-1">Mode</label><select id="editExpMode" name="mode" class="form-control form-control-sm"><option>UPI</option><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></div>
          </div>
          <div class="form-row align-items-end">
            <div class="col-12 col-md-10 mb-2"><label for="editExpNotes" class="small text-muted mb-1">Notes</label><input id="editExpNotes" name="notes" class="form-control form-control-sm" placeholder="Remarks"></div>
            <div class="col-12 col-md-2 mb-2 d-flex" style="gap:4px;"><button type="submit" class="btn btn-sm btn-primary flex-fill">Save</button><button type="button" id="cancelExpEditBtn" class="btn btn-sm btn-outline-secondary">Cancel</button></div>
          </div>
        </form>
      </div>
      <script>
        (function(){
          var wrap = document.getElementById('expenseTableWrap');
          var box = document.getElementById('expenseInlineEdit');
          var form = document.getElementById('expenseEditForm');
          var errBox = document.getElementById('expenseEditErr');
          if (!wrap || !box || !form) return;
          function showExpErr(msg) {
            if (errBox) { errBox.textContent = msg; errBox.classList.remove('d-none'); }
            if (window.uiNotify) window.uiNotify(msg, 'error');
          }
          function clearExpErr() {
            if (errBox) { errBox.textContent = ''; errBox.classList.add('d-none'); }
          }
          wrap.addEventListener('click', function(e){
            var btn = e.target.closest('.js-exp-edit');
            if (!btn) return;
            clearExpErr();
            document.getElementById('editExpId').value = btn.getAttribute('data-id') || '';
            document.getElementById('editExpDate').value = btn.getAttribute('data-date') || '';
            document.getElementById('editExpCat').value = btn.getAttribute('data-category') || '';
            document.getElementById('editExpVendor').value = btn.getAttribute('data-vendor') || '';
            document.getElementById('editExpAmt').value = btn.getAttribute('data-amount') || '0';
            document.getElementById('editExpMode').value = btn.getAttribute('data-mode') || 'UPI';
            document.getElementById('editExpNotes').value = btn.getAttribute('data-notes') || '';
            box.style.display = 'block';
            document.getElementById('editExpCat').focus();
          });
          document.getElementById('cancelExpEditBtn').addEventListener('click', function(){ clearExpErr(); box.style.display = 'none'; });
          form.addEventListener('submit', function(e){
            e.preventDefault();
            clearExpErr();
            var data = Object.fromEntries(new FormData(form).entries());
            var amtNum = Number(data.amount);
            if (!Number.isFinite(amtNum) || amtNum <= 0) {
              showExpErr('Expense amount must be greater than zero.');
              return;
            }
            fetch('/expense/update', { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin', body: JSON.stringify(data) })
              .then(function(r){
                return r.text().then(function(txt){
                  if (!r.ok) {
                    var msg = 'Could not update expense.';
                    try { var j = JSON.parse(txt); if (j && (j.error || j.message)) msg = j.error || j.message; } catch (_) { if (txt && txt.trim() && txt.trim().charAt(0) !== '<') msg = txt.trim(); }
                    throw new Error(msg);
                  }
                  return txt;
                });
              })
              .then(function(html){
                box.style.display = 'none';
                var tmp = document.createElement('div');
                tmp.innerHTML = html;
                var oobBadge = tmp.querySelector('#expenseTotalBadge');
                if (oobBadge) {
                  var curBadge = document.getElementById('expenseTotalBadge');
                  if (curBadge) curBadge.outerHTML = oobBadge.outerHTML;
                  oobBadge.remove();
                }
                wrap.innerHTML = tmp.innerHTML;
                if (window.htmx) window.htmx.process(wrap);
                if (window.uiNotify) window.uiNotify('Expense updated', 'success');
              })
              .catch(function(err){
                showExpErr((err && err.message) || 'Could not update expense.');
              });
          });
        })();
      </script>`;
  } else if (section === 'inventory') {
    title = 'Clinic Inventory & Stock';
    content = `
      <datalist id="invCategoryPresets">
        <option value="Restorative"></option>
        <option value="Endodontics"></option>
        <option value="Consumables"></option>
        <option value="Sterilization &amp; PPE"></option>
        <option value="Anesthetics"></option>
        <option value="Impression Materials"></option>
        <option value="Orthodontics"></option>
        <option value="Surgical"></option>
      </datalist>
      <datalist id="invUnitPresets">
        <option value="Boxes"></option>
        <option value="Packs"></option>
        <option value="Syringes"></option>
        <option value="Bottles"></option>
        <option value="Pieces"></option>
        <option value="Units"></option>
        <option value="Kits"></option>
      </datalist>
      <form class="mb-3 p-3" style="background:var(--ui-surface-subtle);border-radius:8px;" hx-post="/inventory/add" hx-target="#inventoryTableWrap" hx-swap="innerHTML" data-ui-reset="1" data-ui-toast="Inventory item added">
        <div class="form-row align-items-end">
          <div class="col-6 col-md-2 mb-2"><label for="invSku" class="small text-muted mb-1">SKU (Optional)</label><input id="invSku" name="sku" class="form-control form-control-sm tabular-nums" placeholder="Auto e.g. INV-001"></div>
          <div class="col-12 col-md-3 mb-2"><label for="invName" class="small text-muted mb-1">Item Name</label><input id="invName" name="name" class="form-control form-control-sm" placeholder="e.g. Composite Syringe" required></div>
          <div class="col-6 col-md-2 mb-2"><label for="invCat" class="small text-muted mb-1">Category</label><input id="invCat" name="category" list="invCategoryPresets" class="form-control form-control-sm" placeholder="e.g. Restorative"></div>
          <div class="col-6 col-md-1 mb-2"><label for="invStock" class="small text-muted mb-1">Qty</label><input id="invStock" name="stock" type="number" min="0" class="form-control form-control-sm tabular-nums" value="" placeholder="10" required></div>
          <div class="col-6 col-md-1 mb-2"><label for="invUnit" class="small text-muted mb-1">Unit</label><input id="invUnit" name="unit" list="invUnitPresets" class="form-control form-control-sm" value="" placeholder="Boxes"></div>
          <div class="col-6 col-md-1 mb-2"><label for="invReorder" class="small text-muted mb-1">Reorder</label><input id="invReorder" name="reorderLevel" type="number" min="0" class="form-control form-control-sm tabular-nums" value="" placeholder="5"></div>
          <div class="col-12 col-md-2 mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Stock</button></div>
        </div>
      </form>
      <div id="inventoryTableWrap">${buildInventoryTableHtml()}</div>
      <div id="inventoryInlineEdit" class="card p-3 mt-3" style="display:none;background:var(--ui-surface-subtle);">
        <div class="small font-weight-bold mb-2">Edit Inventory Item</div>
        <form id="inventoryEditForm" class="form-row align-items-end">
          <input type="hidden" id="editInvId" name="id">
          <div class="col-6 col-md-2 mb-2"><label for="editInvSku" class="small text-muted mb-1">SKU</label><input id="editInvSku" name="sku" class="form-control form-control-sm tabular-nums"></div>
          <div class="col-12 col-md-3 mb-2"><label for="editInvName" class="small text-muted mb-1">Item Name</label><input id="editInvName" name="name" class="form-control form-control-sm" required></div>
          <div class="col-6 col-md-2 mb-2"><label for="editInvCat" class="small text-muted mb-1">Category</label><input id="editInvCat" name="category" list="invCategoryPresets" class="form-control form-control-sm"></div>
          <div class="col-4 col-md-1 mb-2"><label for="editInvStock" class="small text-muted mb-1">Qty</label><input id="editInvStock" name="stock" type="number" min="0" class="form-control form-control-sm tabular-nums" required></div>
          <div class="col-4 col-md-1 mb-2"><label for="editInvUnit" class="small text-muted mb-1">Unit</label><input id="editInvUnit" name="unit" list="invUnitPresets" class="form-control form-control-sm"></div>
          <div class="col-4 col-md-1 mb-2"><label for="editInvReorder" class="small text-muted mb-1">Reorder</label><input id="editInvReorder" name="reorderLevel" type="number" min="0" class="form-control form-control-sm tabular-nums"></div>
          <div class="col-12 col-md-2 mb-2 d-flex" style="gap:4px;"><button type="submit" class="btn btn-sm btn-primary flex-fill">Save</button><button type="button" id="cancelInvEditBtn" class="btn btn-sm btn-outline-secondary">Cancel</button></div>
        </form>
      </div>
      <script>
        (function(){
          var wrap = document.getElementById('inventoryTableWrap');
          var box = document.getElementById('inventoryInlineEdit');
          var form = document.getElementById('inventoryEditForm');
          if (!wrap || !box || !form) return;
          wrap.addEventListener('click', function(e){
            var btn = e.target.closest('.js-inv-edit');
            if (!btn) return;
            document.getElementById('editInvId').value = btn.getAttribute('data-id') || '';
            document.getElementById('editInvSku').value = btn.getAttribute('data-sku') || '';
            document.getElementById('editInvName').value = btn.getAttribute('data-name') || '';
            document.getElementById('editInvCat').value = btn.getAttribute('data-category') || '';
            document.getElementById('editInvStock').value = btn.getAttribute('data-stock') || '0';
            document.getElementById('editInvUnit').value = btn.getAttribute('data-unit') || 'Boxes';
            document.getElementById('editInvReorder').value = btn.getAttribute('data-reorder') || '5';
            box.style.display = 'block';
            document.getElementById('editInvName').focus();
          });
          document.getElementById('cancelInvEditBtn').addEventListener('click', function(){ box.style.display = 'none'; });
          form.addEventListener('submit', function(e){
            e.preventDefault();
            var data = Object.fromEntries(new FormData(form).entries());
            fetch('/inventory/update', { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin', body: JSON.stringify(data) })
              .then(function(r){
                return r.text().then(function(txt){
                  if (!r.ok) {
                    var msg = 'Could not update inventory item.';
                    try { var j = JSON.parse(txt); if (j && (j.error || j.message)) msg = j.error || j.message; } catch (_) { if (txt && txt.trim() && txt.trim().charAt(0) !== '<') msg = txt.trim(); }
                    throw new Error(msg);
                  }
                  return txt;
                });
              })
              .then(function(html){
                box.style.display = 'none';
                wrap.innerHTML = html;
                if (window.htmx) window.htmx.process(wrap);
                if (window.uiNotify) window.uiNotify('Inventory updated', 'success');
              })
              .catch(function(err){
                if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update inventory item.', 'error');
              });
          });
        })();
      </script>`;
  } else {
    title = 'Doctor & Clinic Profile';
    const d = state.doctor || {};
    const b1 = (d.locations && d.locations[0] && d.locations[0].name) || 'Main Clinic';
    const b2 = (d.locations && d.locations[1] && d.locations[1].name) || '';
    const specs = ['General Dentistry', 'Endodontics', 'Orthodontics', 'Prosthodontics', 'Periodontics', 'Oral & Maxillofacial Surgery', 'Pediatric Dentistry', 'Implantology', 'Cosmetic Dentistry'];
    const specOpts = specs.map((s) => `<option value="${esc(s)}"${String(d.specialization || 'General Dentistry') === s ? ' selected' : ''}>${esc(s)}</option>`).join('');
    content = `
      <div class="d-flex flex-wrap align-items-center justify-content-between mb-3 p-3 rounded border" style="background:var(--ui-surface-subtle);gap:8px;">
        <div>
          <div class="font-weight-bold" style="color:var(--ui-ink);">${esc(d.name || 'Doctor')} <span class="ui-pill-quiet ml-2">Login ID: ${esc(d.loginId || d.userId || '')}</span></div>
          <div class="small text-muted">${esc(d.clinicName || 'Dentagram Dental Clinic')} &middot; Isolated Multi-Tenant Workspace</div>
        </div>
        <div class="d-flex flex-wrap" style="gap:6px;">
          <a href="/home/usage" class="btn btn-sm btn-outline-secondary">Usage &amp; Backup</a>
        </div>
      </div>

      <div id="profileSaveAlert" class="mb-3" style="display:none;" role="status"></div>

      <form id="doctorProfileForm" class="card p-3 mb-4">
        <h2 class="h6 font-weight-bold mb-3 pb-2 border-bottom">Edit Doctor &amp; Clinic Information</h2>
        <div class="form-row">
          <div class="col-md-6 mb-3">
            <label for="profDoctorName" class="small font-weight-bold mb-1">Doctor Full Name *</label>
            <input id="profDoctorName" name="doctorName" type="text" class="form-control form-control-sm" value="${esc(d.name || '')}" maxlength="100" required>
          </div>
          <div class="col-md-6 mb-3">
            <label for="profClinicName" class="small font-weight-bold mb-1">Clinic / Practice Name *</label>
            <input id="profClinicName" name="clinicName" type="text" class="form-control form-control-sm" value="${esc(d.clinicName || '')}" maxlength="120" required>
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-4 mb-3">
            <label for="profQualification" class="small font-weight-bold mb-1">Qualification / Degree</label>
            <input id="profQualification" name="qualification" type="text" class="form-control form-control-sm" value="${esc(d.qualification || '')}" placeholder="e.g. BDS, MDS" maxlength="100">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profRegNo" class="small font-weight-bold mb-1">Dental Reg. No.</label>
            <input id="profRegNo" name="registrationNo" type="text" class="form-control form-control-sm" value="${esc(d.registrationNo || '')}" placeholder="e.g. DCI-12345" maxlength="60">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profSpec" class="small font-weight-bold mb-1">Specialization</label>
            <select id="profSpec" name="specialization" class="form-control form-control-sm">${specOpts}</select>
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-4 mb-3">
            <label for="profPhone" class="small font-weight-bold mb-1">Phone</label>
            <input id="profPhone" name="phone" type="tel" class="form-control form-control-sm tabular-nums" value="${esc(d.phone || '')}" maxlength="20">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profEmail" class="small font-weight-bold mb-1">Email</label>
            <input id="profEmail" name="email" type="email" class="form-control form-control-sm" value="${esc(d.email || '')}" maxlength="120">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profCurrency" class="small font-weight-bold mb-1">Clinic Currency</label>
            <select id="profCurrency" name="currencyCode" class="form-control form-control-sm">${renderCurrencyOptionsHtml(d.currencyCode || activeCurrencyCode)}</select>
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-6 mb-3">
            <label for="profBranch1" class="small font-weight-bold mb-1">Primary Branch / Location *</label>
            <input id="profBranch1" name="branch1Name" type="text" class="form-control form-control-sm" value="${esc(b1)}" maxlength="120" required>
          </div>
          <div class="col-md-6 mb-3">
            <label for="profBranch2" class="small font-weight-bold mb-1">Second Branch (Optional)</label>
            <input id="profBranch2" name="branch2Name" type="text" class="form-control form-control-sm" value="${esc(b2)}" maxlength="120" placeholder="Leave blank if single clinic">
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-4 mb-3">
            <label for="profCity" class="small font-weight-bold mb-1">City</label>
            <input id="profCity" name="city" type="text" class="form-control form-control-sm" value="${esc(d.city || '')}" maxlength="60">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profState" class="small font-weight-bold mb-1">State</label>
            <input id="profState" name="state" type="text" class="form-control form-control-sm" value="${esc(d.state || '')}" maxlength="60">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profAddress" class="small font-weight-bold mb-1">Clinic Address</label>
            <input id="profAddress" name="address" type="text" class="form-control form-control-sm" value="${esc(d.address || '')}" maxlength="200">
          </div>
        </div>
        <div class="d-flex justify-content-end">
          <button type="submit" class="btn btn-sm btn-primary px-4">Save Clinic Profile</button>
        </div>
      </form>

      <form id="doctorPasswordForm" class="card p-3 mb-4">
        <h2 class="h6 font-weight-bold mb-3 pb-2 border-bottom">Change Account Password</h2>
        <div id="pwSaveAlert" class="mb-2" style="display:none;" role="status"></div>
        <div class="form-row">
          <div class="col-md-4 mb-2">
            <label for="curPw" class="small font-weight-bold mb-1">Current Password *</label>
            <input id="curPw" name="currentPassword" type="password" class="form-control form-control-sm" autocomplete="current-password" required>
          </div>
          <div class="col-md-4 mb-2">
            <label for="nxtPw" class="small font-weight-bold mb-1">New Password (min 8 chars) *</label>
            <input id="nxtPw" name="newPassword" type="password" class="form-control form-control-sm" minlength="8" maxlength="128" autocomplete="new-password" required>
          </div>
          <div class="col-md-4 mb-2">
            <label for="cfmPw" class="small font-weight-bold mb-1">Confirm New Password *</label>
            <input id="cfmPw" name="confirmPassword" type="password" class="form-control form-control-sm" minlength="8" maxlength="128" autocomplete="new-password" required>
          </div>
        </div>
        <div class="d-flex justify-content-end mt-2">
          <button type="submit" class="btn btn-sm btn-outline-primary px-4">Update Password</button>
        </div>
      </form>

      <div class="card p-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-1" style="gap:8px;">
          <h2 class="h6 m-0" style="font-weight:600;">SMS &amp; WhatsApp messaging (Optional Add-on)</h2>
        </div>
        <p class="small text-muted m-0">Direct SMS reminders and WhatsApp Business API notifications are optional add-ons that activate once messaging API keys are connected.</p>
      </div>

      <script>
        (function(){
          var pf = document.getElementById('doctorProfileForm');
          var pa = document.getElementById('profileSaveAlert');
          if (pf) pf.addEventListener('submit', function(e){
            e.preventDefault();
            var btn = pf.querySelector('button[type="submit"]');
            if (btn && btn.disabled) return;
            if (btn) btn.disabled = true;
            var data = Object.fromEntries(new FormData(pf).entries());
            var phoneInp = document.getElementById('profPhone');
            if (phoneInp) phoneInp.removeAttribute('aria-invalid');
            fetch('/api/profile/update', { method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, credentials:'same-origin', cache:'no-store', body: JSON.stringify(data) })
              .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok, status: r.status, data: d }; }); })
              .then(function(wrap){
                var res = wrap.data || {};
                var isOk = Boolean(wrap.ok && res.ok);
                pa.className = isOk ? 'ui-alert ui-alert-success mb-3' : 'ui-error-banner mb-3';
                pa.setAttribute('role', isOk ? 'status' : 'alert');
                pa.textContent = isOk ? 'Profile updated! Applying clinic branding...' : (res.error || 'Could not update profile.');
                pa.style.display = 'block';
                if (isOk) {
                  if (window.dentagramSync) window.dentagramSync.notify('profile');
                  setTimeout(function(){ window.location.reload(); }, 450);
                } else {
                  if (phoneInp && /phone/i.test(String(res.error || ''))) {
                    phoneInp.setAttribute('aria-invalid', 'true');
                    try { phoneInp.focus(); } catch (_) {}
                  }
                  try { pa.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
                  if (btn) btn.disabled = false;
                }
              }).catch(function(){
                pa.className = 'ui-error-banner mb-3';
                pa.setAttribute('role', 'alert');
                pa.textContent = 'Could not update profile. Please check your connection and retry.';
                pa.style.display = 'block';
                if (btn) btn.disabled = false;
              });
          });
          var pwf = document.getElementById('doctorPasswordForm');
          var pwa = document.getElementById('pwSaveAlert');
          if (pwf) pwf.addEventListener('submit', function(e){
            e.preventDefault();
            var btn = pwf.querySelector('button[type="submit"]');
            if (btn && btn.disabled) return;
            if (btn) btn.disabled = true;
            var data = Object.fromEntries(new FormData(pwf).entries());
            fetch('/api/profile/password', { method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, credentials:'same-origin', cache:'no-store', body: JSON.stringify(data) })
              .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok, status: r.status, data: d }; }); })
              .then(function(wrap){
                var res = wrap.data || {};
                var isOk = Boolean(wrap.ok && res.ok);
                pwa.className = isOk ? 'ui-alert ui-alert-success mb-2' : 'ui-error-banner mb-2';
                pwa.setAttribute('role', isOk ? 'status' : 'alert');
                pwa.textContent = isOk ? 'Password updated securely.' : (res.error || 'Could not update password.');
                pwa.style.display = 'block';
                if (isOk) pwf.reset();
                else try { pwa.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
              }).catch(function(){
                pwa.className = 'ui-error-banner mb-2';
                pwa.setAttribute('role', 'alert');
                pwa.textContent = 'Could not update password. Please retry.';
                pwa.style.display = 'block';
              }).finally(function(){ if (btn) btn.disabled = false; });
          });
        })();
      </script>`;
  }

  const showBackToAccount = section !== 'inventory' && section !== 'expenses';
  const body = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom" style="gap:8px;">
      <h1 class="h4 m-0">${esc(title)}</h1>
      ${showBackToAccount ? '<a href="/home/profileview" class="btn btn-sm btn-outline-secondary">Back to Account</a>' : ''}
    </div>
    ${content}
  </div></div>`;
  const profileSectionActiveKey = section === 'inventory'
    ? 'inventory'
    : section === 'expenses'
      ? 'expenses'
      : (section === 'usage' || section === 'paymenthistory')
        ? 'profile'
        : '';
  return injectIntoSettingsShell(readPage, body, title, clinicTitle, profileSectionActiveKey);
}

function buildReportModuleHtml(moduleName, readPartial, range = {}) {
  const m = String(moduleName || 'patient').toLowerCase();
  const printBtn = `<button type="button" class="btn btn-sm btn-outline-secondary ui-print-hide" onclick="window.print()">Print</button>`;

  if (m.includes('patient') && !m.includes('checkin')) {
    let html = readPartial('report_patient.html');
    html = html
      .replace(/From Date Created/g, 'From Added Date')
      .replace(/To Date Created/g, 'To Added Date');
    html = html.replace(
      '<div class="cardHeadingText">Report Results</div>',
      `<div class="d-flex justify-content-between align-items-center"><div class="cardHeadingText">Report Results</div><div class="d-inline-flex" style="gap:6px;"><button type="button" class="btn btn-xs btn-outline-secondary ui-print-hide" onclick="window.print()">Print</button></div></div>`
    );
    html = html.replace('<div class="table-responsive">', '<div class="table-responsive" tabindex="0">');
    html = html.replace(
      '$("#GenerateReport").click(function (e) {',
      'Generatereport();\n        $("#GenerateReport").click(function (e) {'
    );
    return html;
  }

  if (m.includes('followup')) {
    const followups = (state.consultations || []).filter((co) => co && String(co.followupDate || '').trim());
    const rows = followups.map((co) => {
      const p = findPatient(co.patientId);
      const pName = co.patientName || (p && p.fullName) || co.patientId || 'Patient';
      const mobile = co.mobile || (p && p.mobile) || '—';
      const locName = co.locationName || (p && p.locationName) || 'Main Clinic';
      const alertHtml = renderPatientAlertBadgeHtml(co.patientId);
      const hasScheduledAppt = (state.appointments || []).some((a) =>
        String(a.patientId) === String(co.patientId) &&
        String(a.date || '') === String(co.followupDate || '') &&
        String(a.status || '').toLowerCase() !== 'cancelled'
      );
      const statusChip = hasScheduledAppt
        ? apptStatusChip('Scheduled')
        : '<span class="ui-status ui-status-waiting">Follow-Up Due</span>';
      const fDigits = store.normalizePhone(mobile === '—' ? '' : mobile);
      const fWaDigits = fDigits.length === 10 ? `91${fDigits}` : fDigits;
      const fWaLink = fDigits.length >= 10
        ? `<a href="https://wa.me/${fWaDigits}?text=${encodeURIComponent(`Hi ${pName}, friendly reminder for your dental follow-up due on ${formatDisplayDate(co.followupDate)}.`)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-success" aria-label="WhatsApp recall for ${esc(pName)}" title="Send WhatsApp recall"><i class="fab fa-whatsapp" aria-hidden="true"></i></a>`
        : '';
      return `<tr>
        <td data-label="Follow-Up Date" style="font-variant-numeric:tabular-nums;"><strong>${esc(formatDisplayDate(co.followupDate))}</strong></td>
        <td data-label="Patient"><a href="/patient/detail?patientid=${encodeURIComponent(co.patientId)}" style="font-weight:600;">${esc(pName)}</a>${alertHtml}</td>
        <td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(mobile)}</td>
        <td data-label="Branch">${esc(locName)}</td>
        <td data-label="Consultation Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(co.date))}</td>
        <td data-label="Status">${statusChip}</td>
        <td data-label="Action" class="ui-print-hide"><div class="d-inline-flex" style="gap:4px;"><a href="/dental/consultation?patientid=${encodeURIComponent(co.patientId)}" class="btn btn-sm btn-outline-primary">Consult</a>${fWaLink}</div></td>
      </tr>`;
    }).join('')
      || '<tr><td colspan="7" data-label="Follow-Ups" class="text-center text-muted">No consultation follow-up dates recorded for the selected filters.</td></tr>';
    return `<div class="card p-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;"><h2 class="h5 m-0">Follow-Ups Report (${followups.length})</h2><div class="d-inline-flex" style="gap:6px;">${printBtn}</div></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Follow-Up Date</th><th>Patient</th><th>Mobile</th><th>Branch</th><th>Consultation Date</th><th>Status</th><th class="ui-print-hide">Action</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('appointment')) {
    const rows = state.appointments.map((a) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(a.date))}</td><td data-label="Time" style="font-variant-numeric:tabular-nums;">${esc(formatTime12h(a.time))}</td><td data-label="Patient"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}">${esc(a.title)}</a></td><td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(a.mobile)}</td><td data-label="Branch">${esc(a.locationName)}</td><td data-label="Treatment">${esc(a.treatment || 'Consultation')}</td><td data-label="Status">${apptStatusChip(getEffectiveAppointmentStatus(a))}</td></tr>`).join('')
      || '<tr><td colspan="7" data-label="Appointments" class="text-center text-muted">No appointments recorded for the selected filters.</td></tr>';
    return `<div class="card p-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;"><h2 class="h5 m-0">Appointment Report (${state.appointments.length})</h2><div class="d-inline-flex" style="gap:6px;">${printBtn}</div></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Time</th><th>Patient</th><th>Mobile</th><th>Branch</th><th>Treatment</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('billing') || m.includes('financial') || m.includes('payment')) {
    const allBills = [];
    for (const [pid, bills] of Object.entries(state.patientBills || {})) {
      const p = findPatient(pid);
      if (p && p.active === false) continue;
      for (const b of bills || []) {
        allBills.push({ ...b, patientId: pid, patientName: p ? p.fullName : pid });
      }
    }
    const activeBills = allBills.filter((b) => String(b.status || '').toLowerCase() !== 'voided');
    const pendingBillsCount = activeBills.filter((b) => Number(b.balance || 0) > 0).length;
    const totalAmt = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.amount || 0)), 0));
    const totalPaid = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.paid || 0)), 0));
    const totalDue = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
    const rows = allBills.map((b) => {
      const isVoided = String(b.status || '').toLowerCase() === 'voided';
      const balNum = isVoided ? 0 : Math.max(0, Number(b.balance || 0));
      const bPt = findPatient(b.patientId);
      const bDigits = store.normalizePhone((bPt && bPt.mobile) || '');
      const bWaDigits = bDigits.length === 10 ? `91${bDigits}` : bDigits;
      const bWaLink = !isVoided && balNum > 0 && bDigits.length >= 10
        ? `<a href="https://wa.me/${bWaDigits}?text=${encodeURIComponent(`Hi ${b.patientName}, friendly reminder regarding your pending balance of ${formatINR(balNum)} for ${b.title || 'dental treatment'}. Please let us know if you have any questions.`)}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success" aria-label="WhatsApp due reminder for ${esc(b.patientName)}" title="Send WhatsApp due reminder"><i class="fab fa-whatsapp" aria-hidden="true"></i></a>`
        : '';
      const payBtn = !isVoided && balNum > 0
        ? `<div class="d-inline-flex align-items-center" style="gap:4px;"><button type="button" class="btn btn-xs btn-outline-primary js-billing-quick-pay" data-bill-id="${esc(b.id)}" data-patient-id="${esc(b.patientId)}" data-patient-name="${esc(b.patientName)}" data-bill-title="${esc(b.title)}" data-balance="${esc(balNum)}">Pay</button>${bWaLink}</div>`
        : `<span class="small text-muted">${isVoided ? 'Voided' : 'Settled'}</span>`;
      return `<tr class="js-billing-ledger-row" data-balance="${esc(balNum)}" data-voided="${isVoided ? '1' : '0'}"${isVoided ? ' style="opacity:0.65;"' : ''}>
        <td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(b.date))}</td>
        <td data-label="Patient"><a href="/patient/detail?patientid=${encodeURIComponent(b.patientId)}">${esc(b.patientName)}</a></td>
        <td data-label="Description">${esc(b.title)}${isVoided ? ` <span class="badge badge-danger">Voided</span>${b.voidReason ? ` <small class="text-muted">(${esc(b.voidReason)})</small>` : ''}` : ''}</td>
        <td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(isVoided ? 0 : b.amount))}</td>
        <td data-label="Paid" style="font-variant-numeric:tabular-nums;">${esc(formatINR(isVoided ? 0 : b.paid))}</td>
        <td data-label="Balance" style="font-variant-numeric:tabular-nums;">${esc(formatINR(balNum))}</td>
        <td data-label="Mode">${esc(isVoided ? 'Voided' : (b.mode || 'Pending'))}</td>
        <td data-label="Action" class="ui-print-hide">${payBtn}</td>
      </tr>`;
    }).join('')
      || '<tr><td colspan="8" data-label="Billing" class="text-center text-muted">No billing invoices found for the selected filters.</td></tr>';
    return `<div class="card p-3" id="billingLedgerCard">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-2" style="gap:8px;">
        <h2 class="h5 m-0">Billing &amp; Financial Report (${activeBills.length} ${activeBills.length === 1 ? 'Invoice' : 'Invoices'})</h2>
        <div class="d-flex flex-wrap align-items-center ui-print-hide" style="gap:6px;">
          <button type="button" id="billingNewInvoiceBtn" class="btn btn-sm btn-primary">+ New Invoice</button>
          <button type="button" id="billingRecordPaymentBtn" class="btn btn-sm btn-outline-primary">+ Record Payment</button>
          <button type="button" id="billingPendingOnlyBtn" class="btn btn-sm btn-outline-secondary" aria-pressed="false" data-pending-only="0">Pending Dues (${pendingBillsCount})</button>
          ${printBtn}
        </div>
      </div>
      <div class="d-flex flex-wrap align-items-center mb-3" style="gap:8px;font-variant-numeric:tabular-nums;">
        <span class="badge badge-info">Billed: ${esc(formatINR(totalAmt))}</span>
        <span class="badge badge-success">Collected: ${esc(formatINR(totalPaid))}</span>
        <span class="badge badge-warning">Pending: ${esc(formatINR(totalDue))}</span>
      </div>
      <div class="table-responsive" tabindex="0"><table id="billingLedgerTable" class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Patient</th><th>Description</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Mode</th><th class="ui-print-hide">Action</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('lab')) {
    const todayDt = parseDDMMYYYY(getClinicAnchorDateDDMMYYYY());
    const todayUtc = todayDt && !Number.isNaN(todayDt.getTime()) ? Date.UTC(todayDt.getFullYear(), todayDt.getMonth(), todayDt.getDate()) : NaN;
    const rows = state.labOrders.map((o) => {
      const noteText = [o.cost > 0 ? `Cost: ${formatINR(o.cost)}` : '', o.message || ''].filter(Boolean).join(' · ');
      const dueCell = o.dueDate ? esc(formatDisplayDate(o.dueDate)) : '—';
      const stLow = String(o.status || '').toLowerCase();
      let isOverdue = false;
      if (o.dueDate && Number.isFinite(todayUtc) && !/received|delivered|completed|cancelled/.test(stLow)) {
        const dueDt = parseDDMMYYYY(normalizeDateDDMMYYYY(o.dueDate));
        if (dueDt && !Number.isNaN(dueDt.getTime())) {
          isOverdue = Date.UTC(dueDt.getFullYear(), dueDt.getMonth(), dueDt.getDate()) < todayUtc;
        }
      }
      const overdueBadge = isOverdue ? ' <span class="ui-status ui-status-cancelled ml-1">Overdue</span>' : '';
      return `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(o.date))}</td><td data-label="Due Date" style="font-variant-numeric:tabular-nums;">${dueCell}${overdueBadge}</td><td data-label="Patient">${esc(o.patientName)}</td><td data-label="Lab">${esc(o.labName)}</td><td data-label="Order">${esc(o.title)}</td><td data-label="Status">${apptStatusChip(o.status)}</td><td data-label="Notes">${esc(noteText || '—')}</td></tr>`;
    }).join('')
      || '<tr><td colspan="7" data-label="Lab Orders" class="text-center text-muted">No lab orders recorded.</td></tr>';
    return `<div class="card p-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;"><h2 class="h5 m-0">Dental Lab Orders Report (${state.labOrders.length})</h2><div class="d-inline-flex" style="gap:6px;">${printBtn}</div></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Due Date</th><th>Patient</th><th>Lab</th><th>Order</th><th>Status</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('expense')) {
    const totalExp = store.roundCurrency((state.expensesList || []).reduce((s, e) => s + Number(e.amount || 0), 0));
    const rows = (state.expensesList || []).map((e) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(formatDisplayDate(e.date))}</td><td data-label="Category">${esc(e.category)}</td><td data-label="Vendor">${esc(e.vendor)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;">${esc(formatINR(e.amount))}</td><td data-label="Mode">${esc(e.mode)}</td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Expenses" class="text-center text-muted">No expenses logged yet.</td></tr>';
    return `<div class="card p-3"><div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;"><h2 class="h5 m-0">Clinic Expense Report (Total: ${esc(formatINR(totalExp))})</h2><div class="d-inline-flex" style="gap:6px;">${printBtn}</div></div><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  if (m.includes('inventory')) {
    const rows = (state.inventoryList || []).map((i) => `<tr><td data-label="SKU">${esc(i.sku)}</td><td data-label="Item">${esc(i.name)}</td><td data-label="Category">${esc(i.category)}</td><td data-label="Stock" style="font-variant-numeric:tabular-nums;">${esc(i.stock)} ${esc(i.unit || '')}</td><td data-label="Status">${esc(i.status)}</td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Inventory" class="text-center text-muted">No inventory items recorded.</td></tr>';
    return `<div class="card p-3"><div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;"><h2 class="h5 m-0">Inventory Stock Report</h2><div class="d-inline-flex" style="gap:6px;">${printBtn}</div></div><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Stock</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  if (m.includes('checkin')) {
    const rows = state.checkins.map((c) => `<tr><td data-label="Patient">${esc(c.patientName)}</td><td data-label="Mobile" style="font-variant-numeric:tabular-nums;">${esc(c.mobile)}</td><td data-label="Check-In Time" style="font-variant-numeric:tabular-nums;">${esc(formatTime12h(c.time))}</td><td data-label="Doctor">${esc(c.doctorName)}</td></tr>`).join('')
      || '<tr><td colspan="4" data-label="Check-Ins" class="text-center text-muted">No active check-ins.</td></tr>';
    return `<div class="card p-3"><h2 class="h5 mb-3">Patient Check-In Report</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Patient</th><th>Mobile</th><th>Check-In Time</th><th>Doctor</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  // Consultation / Referral default summary
  const rows = state.dentalProcedures.map((pr) => {
    const p = findPatient(pr.patientId);
    return `<tr><td data-label="Patient">${esc(p ? p.fullName : pr.patientId)}</td><td data-label="Tooth" style="font-variant-numeric:tabular-nums;">#${esc(pr.teeth)}</td><td data-label="Procedure">${esc(pr.name)}</td><td data-label="Net Cost" style="font-variant-numeric:tabular-nums;">${esc(formatINR(pr.total))}</td><td data-label="Notes">${esc(pr.notes || '')}</td></tr>`;
  }).join('') || '<tr><td colspan="5" data-label="Procedures" class="text-center text-muted">No consultation procedures recorded.</td></tr>';
  return `<div class="card p-3"><div class="d-flex flex-wrap justify-content-between align-items-center mb-3" style="gap:8px;"><h2 class="h5 m-0">Clinical Consultation &amp; Procedures Report (${state.dentalProcedures.length})</h2><div class="d-inline-flex" style="gap:6px;">${printBtn}</div></div><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Patient</th><th>Tooth</th><th>Procedure</th><th>Net Cost</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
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
            ${hasLink && v.duration ? `<span class="small text-muted" style="font-variant-numeric:tabular-nums;">${esc(v.duration)}</span>` : ''}
          </div>
          <h3 class="h6 mb-2" style="color:var(--ui-ink);font-weight:600;">${esc(v.title)}</h3>
          <p class="small text-muted mb-3">${esc(v.summary || '')}</p>
        </div>
        <div class="d-flex justify-content-between align-items-center pt-2 border-top">
          <span class="small" style="color:${hasLink ? 'var(--ui-ok)' : 'var(--ui-ink-secondary)'};">${hasLink ? 'Embed link ready' : 'Clinic education guide'}</span>
          <button type="button" class="btn btn-xs btn-outline-danger" hx-post="/home/videos/delete" hx-vals='${esc(JSON.stringify({ id: v.id }))}' hx-target="#youtubevideo" hx-swap="innerHTML" data-ui-toast="Topic removed">Remove</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderClinicalPanelHtml({ patient, title, formId, actionUrl, submitLabel, fieldsHtml, headers, rows, emptyTitle, emptyDesc, extraHtml = '', formDataAttrs = '' }) {
  if (!patient) return buildNoPatientSelectedHtml(title.toLowerCase());
  const onsubmit = `(function(f,e){e.preventDefault();var fb=f.querySelector('.ui-clinical-feedback');if(fb){fb.className='ui-clinical-feedback';fb.textContent='';}var isBillForm=Boolean(f.id&&f.id.indexOf('uiAddBillForm_')===0);if(isBillForm){var descEl=f.querySelector('#billDesc');var totEl=f.querySelector('#billTotal');var paidEl=f.querySelector('#billPaid');var descVal=String(descEl?descEl.value:'').trim();var totRaw=String(totEl?totEl.value:'').trim();var tot=Number(totRaw);var paidRaw=(paidEl&&String(paidEl.value||'').trim()!=='')?Number(paidEl.value):0;var errTxt='';if(!descVal){errTxt='Please enter an invoice description.';}else if(!totRaw||!Number.isFinite(tot)||tot<=0){errTxt='Invoice total must be greater than zero.';}else if(!Number.isFinite(paidRaw)||paidRaw<0){errTxt='Initial paid amount cannot be negative.';}else if(paidRaw>tot){errTxt='Paid amount cannot exceed invoice total.';}if(errTxt){if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent=errTxt;}else if(window.uiNotify){window.uiNotify(errTxt,'error');}return false;}}var sb=f.querySelector('button[type="submit"]');if(sb&&sb.disabled)return false;if(sb){sb.disabled=true;sb.setAttribute('aria-busy','true');}var fd=new FormData(f),b={},multiNames={};f.querySelectorAll('input[type=checkbox][data-multi-checkbox]').forEach(function(cb){multiNames[cb.name]=true;if(!Array.isArray(b[cb.name]))b[cb.name]=[];if(cb.checked)b[cb.name].push(cb.value);});fd.forEach(function(v,k){if(multiNames[k])return;if(f.elements[k]&&f.elements[k].type==='checkbox'){b[k]=f.elements[k].checked;}else{b[k]=v;}});f.querySelectorAll('input[type=checkbox]').forEach(function(cb){if(!multiNames[cb.name])b[cb.name]=cb.checked;});fetch(f.action,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return {};}).then(function(d){return {ok:r.ok,data:d};});}).then(function(res){if(!res.ok||(res.data&&res.data.ok===false)){throw new Error((res.data&&res.data.error)||'Could not save.');}var d=res.data;var msg=(d&&d.message)||'Saved.';if(isBillForm||!fb){if(window.uiNotify)window.uiNotify(msg,'success');}else{fb.className='ui-clinical-feedback alert alert-success mt-2 py-2 px-3';fb.textContent=msg;}if(window.dentagramSync)window.dentagramSync.notify('clinical');if(typeof GetTimelineView==='function'&&typeof flagA!=='undefined'){try{GetTimelineView(flagA);}catch(ex){}}if(typeof GetBillingDetail==='function'){try{GetBillingDetail('${esc(patient.id)}');}catch(ex){}}try{f.dispatchEvent(new CustomEvent('ui:clinical-saved',{bubbles:true,detail:{actionUrl:f.action,message:msg,data:d}}));}catch(ex){}}).catch(function(err){var emsg=window.uiFormatFriendlyError?window.uiFormatFriendlyError(err,'Could not save.'):((err&&err.message)||'Could not save.');if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent=emsg;}else if(window.uiNotify){window.uiNotify(emsg,'error');}if(sb){sb.disabled=false;sb.removeAttribute('aria-busy');}});return false;})(this,event)`;
  const novalidateAttr = formId && formId.startsWith('uiAddBillForm_') ? ' novalidate' : '';
  const extraFormAttrs = formDataAttrs ? ` ${formDataAttrs}` : '';
  const formBlock = formId ? `<form id="${esc(formId)}" action="${esc(actionUrl)}" method="post"${novalidateAttr}${extraFormAttrs} onsubmit="${esc(onsubmit)}" class="mt-2">
    <input type="hidden" name="patientId" value="${esc(patient.id)}">
    ${fieldsHtml}
    <div class="d-flex align-items-center justify-content-end mt-2" style="gap:8px;">
      <button type="submit" class="btn btn-sm btn-primary">${esc(submitLabel || 'Save')}</button>
    </div>
    <div class="ui-clinical-feedback" role="status" aria-live="polite"></div>
  </form>` : '';
  return `<div class="ui-clinical-modal-panel">
    <div class="d-flex flex-wrap align-items-center justify-content-between pb-2 mb-3 border-bottom small text-muted">
      <span><strong style="color:var(--ui-ink);">${esc(patient.fullName)}</strong> &middot; File #${esc(patient.fileNumber)}</span>
    </div>
    ${formBlock}
    ${extraHtml || renderClinicalTableHtml(headers, rows, emptyTitle, emptyDesc)}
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
    rows: items.map((e) => [esc(formatDisplayDate(e.date)), esc(e.chiefComplaint || '—'), esc(e.oralExam || '—'), esc(e.diagnosis || '—'), esc(e.treatmentPlan || '—')]),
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
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procName">Procedure</label><input id="procName" name="name" list="uiProcMaster" class="form-control form-control-sm" required placeholder="Root Canal / Scaling"><datalist id="uiProcMaster">${opts}</datalist></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procTeeth">Tooth / Quad (FDI, e.g. 11–48)</label><input id="procTeeth" name="teeth" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 16 or Q1"><small class="form-text text-muted" style="font-size:11px;">FDI: 11–18 UR · 21–28 UL · 31–38 LL · 41–48 LR</small></div>
    </div><div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procCost">Fee (${esc(activeCurrencyCode)})</label><input id="procCost" name="cost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 1000" required></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procDisc">Discount</label><input id="procDisc" name="discount" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="0"></div>
    </div>`,
    headers: ['Tooth', 'Procedure', 'Cost', 'Net Total', 'Notes'],
    rows: items.map((pr) => [esc(`#${pr.teeth || '—'}`), `<strong>${esc(pr.name)}</strong>`, esc(formatINR(pr.cost)), esc(formatINR(pr.total)), esc(pr.notes || '—')]),
    emptyTitle: 'No procedures logged', emptyDesc: 'Select a clinical procedure from the catalog above to record it.'
  });
}

function buildPrescriptionPanelHtml(patientId) {
  return buildUnifiedRxHtml(patientId, 'patient');
}

function buildBillPanelHtml(patientId, invoiceType = 'op') {
  return buildUnifiedBillingLedgerHtml(patientId, { context: 'patient', invoiceType });
}

function buildPatientNotesPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.notes.filter((n) => n.patientId === p.id) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Clinical Notes', formId: 'uiAddPatientNoteForm', actionUrl: '/patient/getpatientnotes', submitLabel: 'Save Note',
    fieldsHtml: `<div class="form-row">
      <div class="col-sm-4 mb-2"><label class="small mb-1" for="noteArch">Category / Arch</label><select id="noteArch" name="arch" class="form-control form-control-sm" style="min-width:136px;"><option value="General">General</option><option value="Upper">Upper Arch</option><option value="Lower">Lower Arch</option><option value="Follow-up">Follow-up</option></select></div>
      <div class="col-sm-8 mb-2"><label class="small mb-1" for="noteText">Clinical Note</label><textarea id="noteText" name="note" rows="2" required class="form-control form-control-sm" placeholder="Enter chart notes..."></textarea></div>
    </div>`,
    headers: ['Date', 'Category', 'Clinical Note'],
    rows: items.map((n) => [esc(formatDisplayDate(n.date)), esc(n.arch || 'General'), esc(n.note || n.text)]),
    emptyTitle: 'No notes recorded', emptyDesc: 'Add clinical progress notes above.'
  });
}

function buildLabOrderPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.labOrders.filter((o) => String(o.patientId) === String(p.id)) : state.labOrders;
  const labs = (state.suppliersList || []).map((l) => `<option value="${esc(l.name)}">${esc(l.name)}</option>`).join('');
  const patientFiles = p ? (state.patientFiles[p.id] || []) : [];
  const fileCheckboxesHtml = patientFiles.length
    ? `<div class="ui-lab-file-picker-grid mt-1" data-xray-gallery="1">${patientFiles.map((f) => {
        const isLegacy = f.isLegacyRef !== undefined ? Boolean(f.isLegacyRef) : !f.r2Key;
        const cat = f.category || (f.kind === 'report' ? 'Report' : 'Radiograph');
        const toothBadge = f.tooth ? `<span class="badge ui-badge ui-badge-teal tabular-nums">#${esc(f.tooth)}</span>` : '';
        const contentUrl = f.contentUrl || `/api/files/${encodeURIComponent(f.id)}/content`;
        const thumbUrl = f.thumbUrl || (f.hasThumb ? `/api/files/${encodeURIComponent(f.id)}/thumb` : contentUrl);
        const downloadUrl = f.downloadUrl || `/api/files/${encodeURIComponent(f.id)}/content?download=1`;
        const previewBtn = !isLegacy
          ? `<button type="button" class="btn btn-xs btn-outline-secondary js-xray-open ml-auto" data-file-id="${esc(f.id)}" data-content-url="${esc(contentUrl)}" data-thumb-url="${esc(thumbUrl)}" data-download-url="${esc(downloadUrl)}" data-title="${esc(f.title || f.fileName || '')}" data-category="${esc(cat)}" data-tooth="${esc(f.tooth || '')}" data-mime-type="${esc(f.mimeType || '')}" data-file-name="${esc(f.fileName || '')}" data-date="${esc(formatDisplayDate(f.date))}" data-notes="${esc(f.notes || '')}" aria-label="Preview ${esc(f.title || f.fileName || 'file')}">View</button>`
          : '';
        return `<div class="ui-lab-file-pick-item d-flex align-items-center p-2 border rounded mb-0" style="gap:8px;background:var(--ui-surface);">
          <label class="ui-lab-file-pick-label d-flex align-items-center mb-0 flex-grow-1" style="gap:8px;cursor:pointer;min-width:0;">
            <input type="checkbox" name="fileIds" value="${esc(f.id)}" data-multi-checkbox="1">
            <span class="small" style="min-width:0;flex:1 1 auto;">
              <strong class="d-block text-truncate">${esc(f.title || f.fileName || 'Untitled')}</strong>
              <span class="text-muted">${esc(cat)}</span> ${toothBadge}
            </span>
          </label>
          ${previewBtn}
        </div>`;
      }).join('')}</div>`
    : `<div class="small text-muted py-1">No radiographs or files uploaded for this patient yet.</div>`;
  return renderClinicalPanelHtml({
    patient: p || { id: '', fullName: 'Clinic Lab Desk', fileNumber: 'ALL' }, title: 'Add Patient Lab Order', formId: 'uiAddLabOrderForm', actionUrl: '/patient/addpatientlaborder', submitLabel: 'Save Lab Order',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labPartner">Lab Partner</label><input id="labPartner" name="labName" list="uiLabsMaster" class="form-control form-control-sm" required value="${esc((state.suppliersList && state.suppliersList[0] && state.suppliersList[0].name) || 'Dentcare Dental Lab')}"><datalist id="uiLabsMaster">${labs}</datalist></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labWork">Prosthesis / Work</label><input id="labWork" name="title" class="form-control form-control-sm" required placeholder="Zirconia Crown / Model"></div>
    </div><div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labTooth">Tooth (FDI)</label><input id="labTooth" name="tooth" class="form-control form-control-sm tabular-nums" placeholder="e.g. 16, 36"></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labCost">Cost</label><input id="labCost" name="cost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="0"></div>
    </div><div class="mb-2"><label class="small mb-1" for="labNotes">Shade &amp; Instructions</label><input id="labNotes" name="notes" class="form-control form-control-sm" placeholder="e.g., Shade A2, check bite clearance"></div>
    <div class="mb-2">
      <div class="d-flex justify-content-between align-items-center">
        <span class="small font-weight-bold" style="color:var(--ui-ink);">Allot X-Rays / Files</span>
        <span class="small text-muted tabular-nums">${patientFiles.length} available</span>
      </div>
      ${fileCheckboxesHtml}
    </div>`,
    headers: ['Date', 'Lab Partner', 'Work &amp; Tooth', 'Cost &amp; Notes', 'Allotted X-Rays', 'Status'],
    rows: items.map((o) => {
      const workHtml = `<strong>${esc(o.title)}</strong>${o.tooth ? ` <span class="badge ui-badge ui-badge-teal ml-1 tabular-nums">#${esc(o.tooth)}</span>` : ''}`;
      const costVal = Number(o.cost || 0);
      const notesParts = [];
      if (costVal > 0) notesParts.push(`<div class="tabular-nums font-weight-bold">${esc(formatINR(costVal))}</div>`);
      if (o.message) notesParts.push(`<div class="small text-muted">${esc(o.message)}</div>`);
      const costNotesHtml = notesParts.join('') || '<span class="text-muted">—</span>';
      const afList = Array.isArray(o.allottedFiles) ? o.allottedFiles : [];
      const chipsHtml = afList.length
        ? `<div class="d-flex flex-wrap" style="gap:4px;" data-xray-gallery="1">${afList.map((af) => {
            const cat = af.category || 'File';
            const contentUrl = af.contentUrl || `/api/files/${encodeURIComponent(af.id)}/content`;
            const thumbUrl = af.thumbUrl || (af.hasThumb ? `/api/files/${encodeURIComponent(af.id)}/thumb` : contentUrl);
            const downloadUrl = af.downloadUrl || `/api/files/${encodeURIComponent(af.id)}/content?download=1`;
            const label = `${cat}${af.tooth ? ' #' + af.tooth : ''}`;
            return `<button type="button" class="ui-lab-file-chip js-xray-open" data-file-id="${esc(af.id)}" data-content-url="${esc(contentUrl)}" data-thumb-url="${esc(thumbUrl)}" data-download-url="${esc(downloadUrl)}" data-title="${esc(af.title || af.fileName || label)}" data-category="${esc(cat)}" data-tooth="${esc(af.tooth || '')}" data-mime-type="${esc(af.mimeType || '')}" data-file-name="${esc(af.fileName || '')}" title="${esc(af.title || af.fileName || label)}"><i class="fas ${af.mimeType === 'application/pdf' ? 'fa-file-pdf' : 'fa-x-ray'}" aria-hidden="true"></i><span>${esc(label)}</span></button>`;
          }).join('')}</div>`
        : '<span class="text-muted small">—</span>';
      return [esc(formatDisplayDate(o.date)), esc(o.labName), workHtml, costNotesHtml, chipsHtml, apptStatusChip(o.status)];
    }),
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
    rows: items.map((v) => [esc(formatDisplayDate(v.date)), esc(v.bp || '—'), esc(v.pulse || '—'), esc(v.temp || '—'), esc(v.spo2 || '—')]),
    emptyTitle: 'No vitals logged', emptyDesc: 'Record blood pressure, pulse, temperature, or SpO2 above.'
  });
}

function formatFileSizeBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  return `${(n / (1024 * 1024)).toFixed(2).replace(/\.00$/, '')} MB`;
}

function buildRadiographsGalleryHtml(patientId, items = [], isReport = false) {
  const pid = String(patientId || '');
  if (!items.length) {
    return `<div id="pdFilesGallery" class="ui-xray-grid mt-3" data-patient-id="${esc(pid)}" data-r2-gallery="1" data-xray-gallery="1">
      <div class="ui-empty-state py-4" style="grid-column:1 / -1;">
        <p class="ui-empty-state-title mb-1">${isReport ? 'No diagnostic reports uploaded yet' : 'No radiographs or files uploaded yet'}</p>
        <p class="ui-empty-state-desc mb-0">Upload OPGs, IOPA X-rays, intraoral photos, or lab PDFs above to preview in the Dental Darkroom viewer and allot to lab cases.</p>
      </div>
    </div>`;
  }
  const cards = items.map((f) => {
    const isLegacy = f.isLegacyRef !== undefined ? Boolean(f.isLegacyRef) : !f.r2Key;
    const mime = String(f.mimeType || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(String(f.fileName || ''));
    const isImage = !isLegacy && !isPdf && (mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(String(f.fileName || '')));
    const contentUrl = f.contentUrl || `/api/files/${encodeURIComponent(f.id)}/content`;
    const thumbUrl = f.thumbUrl || (f.hasThumb ? `/api/files/${encodeURIComponent(f.id)}/thumb` : contentUrl);
    const downloadUrl = f.downloadUrl || `/api/files/${encodeURIComponent(f.id)}/content?download=1`;
    const cat = f.category || (f.kind === 'report' ? 'Report' : (isPdf ? 'Lab PDF' : 'Radiograph'));
    const toothVal = String(f.tooth || '').trim();
    const sizeTxt = Number(f.sizeBytes || 0) > 0 ? formatFileSizeBytes(f.sizeBytes) : '';
    const dateTxt = formatDisplayDate(f.date);
    const title = f.title || f.fileName || (isLegacy ? 'Untitled File' : 'Radiograph');
    const resolvedMime = mime || (isPdf ? 'application/pdf' : (isImage ? 'image/png' : ''));
    const dataAttrs = `data-file-id="${esc(f.id)}" data-content-url="${esc(contentUrl)}" data-thumb-url="${esc(thumbUrl)}" data-download-url="${esc(downloadUrl)}" data-title="${esc(title)}" data-category="${esc(cat)}" data-tooth="${esc(toothVal)}" data-mime-type="${esc(resolvedMime)}" data-file-name="${esc(f.fileName || '')}" data-date="${esc(dateTxt)}" data-notes="${esc(f.notes || '')}" data-size-bytes="${esc(String(f.sizeBytes || 0))}"`;

    let thumbInner = '';
    if (isImage) {
      thumbInner = `<img src="${esc(thumbUrl)}" alt="${esc(title)}" loading="lazy" decoding="async">`;
    } else if (isPdf) {
      thumbInner = `<div class="ui-xray-thumb-placeholder ui-xray-thumb-pdf"><i class="far fa-file-pdf" aria-hidden="true"></i><span>PDF Document</span></div>`;
    } else {
      thumbInner = `<div class="ui-xray-thumb-placeholder"><i class="far fa-file-alt" aria-hidden="true"></i><span>${isLegacy ? 'Reference Only' : 'Clinical File'}</span></div>`;
    }

    const thumbBadges = `<span class="ui-xray-modality">${esc(cat)}</span>${toothVal ? `<span class="ui-xray-tooth-badge tabular-nums">#${esc(toothVal)}</span>` : ''}`;
    const viewBtn = !isLegacy
      ? `<button type="button" class="btn btn-xs btn-outline-primary js-xray-open" ${dataAttrs}>View</button>`
      : '';
    const dlLink = !isLegacy
      ? `<a href="${esc(downloadUrl)}" class="btn btn-xs btn-outline-secondary" download="${esc(f.fileName || 'radiograph')}">Download</a>`
      : '';
    const allotLink = `<a href="/lab/laboratory?patientId=${encodeURIComponent(pid)}&amp;fileId=${encodeURIComponent(f.id)}" class="btn btn-xs btn-outline-primary">Allot to Lab</a>`;
    const delBtn = `<button type="button" class="btn btn-xs btn-outline-danger js-file-delete" data-ui-self-confirm="1" data-file-id="${esc(f.id)}" data-patient-id="${esc(pid)}" data-file-title="${esc(f.title || f.fileName || 'this file')}">Delete</button>`;

    const thumbWrap = !isLegacy
      ? `<button type="button" class="ui-xray-thumb-box js-xray-open" ${dataAttrs} aria-label="Open ${esc(title)} in darkroom viewer">${thumbInner}${thumbBadges}</button>`
      : `<div class="ui-xray-thumb-box" style="cursor:default;">${thumbInner}${thumbBadges}</div>`;

    return `<article class="ui-xray-card" data-patient-id="${esc(pid)}" ${dataAttrs}>
      ${thumbWrap}
      <div class="ui-xray-card-body">
        <h3 class="ui-xray-card-title m-0" title="${esc(title)}">${esc(title)}</h3>
        <div class="ui-xray-card-meta tabular-nums">
          ${dateTxt ? `<span>${esc(dateTxt)}</span>` : ''}
          ${sizeTxt ? `<span>${esc(sizeTxt)}</span>` : ''}
          ${isLegacy ? `<span class="badge badge-secondary" title="Metadata reference only">Reference Only</span>` : ''}
        </div>
        ${f.notes ? `<div class="ui-xray-card-notes">${esc(f.notes)}</div>` : ''}
        <div class="ui-xray-card-actions">
          ${viewBtn}
          ${dlLink}
          ${allotLink}
          ${delBtn}
        </div>
      </div>
    </article>`;
  }).join('');
  return `<div id="pdFilesGallery" class="ui-xray-grid mt-3" data-patient-id="${esc(pid)}" data-r2-gallery="1" data-xray-gallery="1">${cards}</div>`;
}

function buildFileReportPanelHtml(patientId, kind = 'file') {
  const p = findPatient(resolvePatientId(patientId, ''));
  if (!p) return buildNoPatientSelectedHtml(kind === 'report' ? 'patient reports' : 'patient files & radiographs');
  const isReport = kind === 'report';
  const normKind = isReport ? 'report' : 'file';
  const items = (state.patientFiles[p.id] || []).filter((f) => (isReport ? f.kind === 'report' : f.kind !== 'report'));
  const r2Enabled = Boolean((state && state.r2Enabled) || (env && env.CLINIC_FILES));
  const quotaBytes = Number((state && state.fileQuotaBytes) || 250 * 1024 * 1024);
  const hasClinicUsage = state
    && state.fileUsageBytes !== undefined
    && state.fileUsageBytes !== null
    && state.fileUsageBytes !== ''
    && Number.isFinite(Number(state.fileUsageBytes));
  const usedBytes = hasClinicUsage
    ? Math.max(0, Number(state.fileUsageBytes))
    : Object.values((state && state.patientFiles) || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.reduce((s, f) => s + Number((f && f.sizeBytes) || 0), 0) : 0), 0);

  const categories = ['OPG', 'IOPA / RVG', 'Bitewing', 'CBCT', 'Intraoral Photo', 'Lab PDF', 'Report'];
  const defaultCat = isReport ? 'Report' : 'IOPA / RVG';
  const catOptions = categories.map((c) => `<option value="${esc(c)}"${c === defaultCat ? ' selected' : ''}>${esc(c)}</option>`).join('');
  const uploadUrl = `/api/patients/${encodeURIComponent(p.id)}/files`;
  const listUrl = uploadUrl;
  const legacyActionUrl = isReport ? '/patient/addpatientreport' : '/patient/addpatientfile';
  const formId = `uiAddFileForm_${normKind}`;
  const inputId = `r2FileInput_${normKind}`;

  const quotaOrNoticeHtml = r2Enabled
    ? `<div class="d-flex flex-wrap align-items-center justify-content-between mb-2" style="gap:8px;">
        <span class="small text-muted">Encrypted Cloudflare R2 storage &middot; PNG, JPEG, WebP, PDF</span>
        <span class="badge ui-badge ui-badge-teal tabular-nums" data-r2-quota-pill="1">Storage: ${esc(formatFileSizeBytes(usedBytes))} / ${esc(formatFileSizeBytes(quotaBytes))}</span>
      </div>`
    : `<div class="alert alert-warning py-2 px-3 mb-2 small" role="note">
        <strong>Reference Log Only:</strong> Cloud R2 binary storage (<code>CLINIC_FILES</code>) is not enabled in this environment. You can still record title, file reference, and notes below.
      </div>`;

  const galleryHtml = buildRadiographsGalleryHtml(p.id, items, isReport);

  const legacyOnsubmit = r2Enabled ? '' : ` onsubmit="${esc(`(function(f,e){e.preventDefault();var fb=f.querySelector('.ui-clinical-feedback');if(fb){fb.className='ui-clinical-feedback';fb.textContent='';}var sb=f.querySelector('button[type="submit"]');if(sb&&sb.disabled)return false;if(sb){sb.disabled=true;}var fd=new FormData(f),b={};fd.forEach(function(v,k){if(typeof v==='string')b[k]=v;});fetch(f.action,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return {};}).then(function(d){return {ok:r.ok,data:d};});}).then(function(res){if(!res.ok||(res.data&&res.data.ok===false)){throw new Error((res.data&&res.data.error)||'Could not save.');}var msg=(res.data&&res.data.message)||'Saved.';if(fb){fb.className='ui-clinical-feedback alert alert-success mt-2 py-2 px-3';fb.textContent=msg;}if(window.dentagramSync)window.dentagramSync.notify('clinical');try{f.dispatchEvent(new CustomEvent('ui:clinical-saved',{bubbles:true,detail:{actionUrl:f.action,message:msg,data:res.data}}));}catch(ex){}}).catch(function(err){var emsg=(err&&err.message)||'Could not save.';if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent=emsg;}if(sb){sb.disabled=false;}});return false;})(this,event)`)}"`;

  return `<div class="ui-clinical-modal-panel">
    <div class="d-flex flex-wrap align-items-center justify-content-between pb-2 mb-3 border-bottom small text-muted">
      <span><strong style="color:var(--ui-ink);">${esc(p.fullName)}</strong> &middot; File #${esc(p.fileNumber)}</span>
      <span class="tabular-nums">${items.length} ${items.length === 1 ? (isReport ? 'report' : 'file') : (isReport ? 'reports' : 'files')}</span>
    </div>
    <div data-r2-uploader="1" data-patient-id="${esc(p.id)}" data-kind="${esc(normKind)}" data-upload-url="${esc(uploadUrl)}" data-list-url="${esc(listUrl)}" data-r2-enabled="${r2Enabled ? '1' : '0'}">
      ${quotaOrNoticeHtml}
      <form id="${esc(formId)}" action="${esc(r2Enabled ? uploadUrl : legacyActionUrl)}" method="post" enctype="multipart/form-data" data-r2-uploader-form="${r2Enabled ? '1' : '0'}"${legacyOnsubmit} class="mt-2">
        <input type="hidden" name="patientId" value="${esc(p.id)}">
        <input type="hidden" name="kind" value="${esc(normKind)}">
        <div class="ui-dropzone mb-2" tabindex="0" role="button" aria-label="Drop radiograph image or PDF here, or press Enter to choose a file"${r2Enabled ? '' : ' aria-disabled="true"'}>
          <input id="${esc(inputId)}" name="file" type="file" class="sr-only ui-dropzone-input" accept="image/png,image/jpeg,image/webp,application/pdf"${r2Enabled ? '' : ' disabled'}>
          <div class="ui-dropzone-inner">
            <i class="fas fa-cloud-upload-alt ui-dropzone-icon" aria-hidden="true"></i>
            <div class="ui-dropzone-text">
              <strong>Drag &amp; drop X-ray, OPG, or PDF here</strong>
              <span class="small text-muted d-block">PNG, JPEG, WebP, PDF &middot; up to 20 MB</span>
            </div>
            <label for="${esc(inputId)}" class="btn btn-sm btn-outline-primary ui-dropzone-browse mb-0">Choose File</label>
          </div>
          <div class="ui-dropzone-selected small text-muted mt-1 d-none"></div>
        </div>
        <div class="form-row">
          <div class="col-md-4 mb-2">
            <label class="small mb-1" for="fileCategory">Modality / Category</label>
            <select id="fileCategory" name="category" class="form-control form-control-sm">${catOptions}</select>
          </div>
          <div class="col-md-3 mb-2">
            <label class="small mb-1" for="fileTooth">FDI Tooth</label>
            <input id="fileTooth" name="tooth" class="form-control form-control-sm tabular-nums" placeholder="16, 36-37, Full Arch" maxlength="40">
          </div>
          <div class="col-md-5 mb-2">
            <label class="small mb-1" for="fileTitle">Title *</label>
            <input id="fileTitle" name="title" class="form-control form-control-sm" required placeholder="${isReport ? 'OPG / CBC Report' : 'IOPA X-Ray #16'}">
          </div>
        </div>
        <div class="form-row">
          ${r2Enabled ? '' : `<div class="col-md-5 mb-2"><label class="small mb-1" for="fileName">File Reference</label><input id="fileName" name="fileName" class="form-control form-control-sm" placeholder="scan-16.png"></div>`}
          <div class="${r2Enabled ? 'col-md-12' : 'col-md-7'} mb-2">
            <label class="small mb-1" for="fileNotes">Clinical Notes</label>
            <input id="fileNotes" name="notes" class="form-control form-control-sm" placeholder="Periapical finding, bone level, or lab summary">
          </div>
        </div>
        <div class="ui-upload-progress d-none mt-1" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Upload progress">
          <div class="ui-upload-progress-bar" style="width:0%"></div>
        </div>
        <div class="ui-upload-status small text-muted mt-1" aria-live="polite" role="status"></div>
        <div class="d-flex align-items-center justify-content-end mt-2" style="gap:8px;">
          <button type="submit" class="btn btn-sm btn-primary">${r2Enabled ? (isReport ? 'Upload Report' : 'Upload &amp; Save') : (isReport ? 'Save Report Entry' : 'Save Reference Entry')}</button>
        </div>
        <div class="ui-clinical-feedback" role="status" aria-live="polite"></div>
      </form>
      ${galleryHtml}
    </div>
  </div>`;
}

function buildSendMessagePanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.communicationsList.filter((c) => !c.patientId || String(c.patientId) === String(p.id)) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Send Patient Message (SMS & WhatsApp Coming Soon)', formId: 'uiSendPatientMsgForm', actionUrl: '/patient/sendmessage', submitLabel: 'Save Log Locally',
    fieldsHtml: `<div class="ui-alert ui-alert-info mb-2 small"><strong>SMS &amp; WhatsApp SMS — Coming Soon:</strong> Live SMS and WhatsApp dispatch will activate once your API key is connected. Messages saved here are logged in the patient chart.</div>
    <div class="form-row">
      <div class="col-md-3 mb-2"><label class="small mb-1" for="msgType">Channel</label><select id="msgType" name="type" class="form-control form-control-sm"><option value="SMS">SMS (Coming Soon)</option><option value="WhatsApp SMS">WhatsApp SMS (Coming Soon)</option><option value="Email">Email Note</option></select></div>
      <div class="col-md-9 mb-2"><label class="small mb-1" for="msgBody">Message</label><textarea id="msgBody" name="message" rows="2" required class="form-control form-control-sm" placeholder="Appointment reminder or post-op care note"></textarea></div>
    </div>`,
    headers: ['Date', 'Type', 'Message', 'Status'],
    rows: items.map((m) => [esc(m.date), esc(m.type || 'SMS'), esc(m.message), apptStatusChip(m.status || 'Saved Locally')]),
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
      <div class="col-md-4 mb-2"><label class="small mb-1" for="archTeeth_${normArch}">Tooth Numbers</label><input id="archTeeth_${normArch}" name="teeth" class="form-control form-control-sm tabular-nums" placeholder="${normArch === 'Upper' ? 'e.g. 16, 11, 26' : 'e.g. 36, 46'}"></div>
      <div class="col-md-8 mb-2"><label class="small mb-1" for="archNote_${normArch}">${normArch} Arch Observation</label><textarea id="archNote_${normArch}" name="note" rows="2" required class="form-control form-control-sm" placeholder="Enter ${normArch.toLowerCase()} arch finding or chart note"></textarea></div>
    </div>`,
    headers: ['Date', 'Teeth', 'Note', 'Action'],
    rows: items.map((n) => [
      esc(formatDisplayDate(n.date)),
      esc(n.teeth || 'All'),
      esc(n.note || n.text),
      `<button type="button" class="btn btn-xs btn-outline-danger js-arch-note-delete" data-note-id="${esc(n.id)}" data-patient-id="${esc(p ? p.id : '')}" data-arch="${esc(normArch)}" data-consultation-id="${esc(cid)}" data-ui-self-confirm="1">Delete</button>`
    ]),
    emptyTitle: `No ${normArch.toLowerCase()} arch notes`, emptyDesc: `Record findings specific to the ${normArch.toLowerCase()} dental arch above.`
  });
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
  const ageMax = hasMax ? Math.min(120, Number(params.ageMax) || 120) : 120;
  const ageFilterActive = (hasMin && ageMin > 0) || (hasMax && ageMax < 120);

  let cutoffDays = null;
  if (dateRaw === '1' || dateRaw === '30' || dateRaw === '30d' || dateRaw === '1m') cutoffDays = 30;
  else if (dateRaw === '3' || dateRaw === '90' || dateRaw === '90d' || dateRaw === '3m') cutoffDays = 90;
  else if (dateRaw === '12' || dateRaw === '365' || dateRaw === '365d' || dateRaw === '12m' || dateRaw === '1y') cutoffDays = 365;
  const nowMs = Date.now();

  let latestApptByPatient = null;
  if (cutoffDays !== null) {
    latestApptByPatient = new Map();
    for (const a of state.appointments || []) {
      if (String(a.status || '').toLowerCase() === 'cancelled') continue;
      const ms = parsePatientActivityDateMs(a.date);
      if (!ms) continue;
      const key = String(a.patientId);
      const prev = latestApptByPatient.get(key) || 0;
      if (ms > prev) latestApptByPatient.set(key, ms);
    }
  }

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

  let skippedNoPhone = 0;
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
      const baseMs = parsePatientActivityDateMs(p.lastVisitDate || p.addedDate) || 0;
      const apptMs = latestApptByPatient.get(String(p.id)) || 0;
      const latestMs = Math.max(baseMs, apptMs);
      if (!latestMs || (nowMs - latestMs) > cutoffDays * 86400000) return false;
    }
    if (String(p.mobile || '').replace(/\D/g, '').length < 7) {
      skippedNoPhone += 1;
      return false;
    }
    return true;
  });

  return {
    patients: matched,
    skippedNoPhone,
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

  return {
    formatTime12h,
    buildClinicSlotsForDate,
    getTokenColor: (varName, fallbackRgb = 'rgb(11, 100, 102)') => getTokenColor(varName, fallbackRgb, tokensCss),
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
    buildExpensesTableHtml,
    buildInventoryTableHtml,
    renderProfileSubPage,
    buildReportModuleHtml,
    buildVideosListHtml,
    buildSocialCardsHtml,
    generateSocialImageSvg: (title, category, kind = '') => generateSocialImageSvg(title, category, kind, tokensCss, state.doctor)
  };
}

module.exports = {
  createViews,
  formatTime12h,
  buildClinicSlotsForDate,
  getTokenColor,
  SETTINGS_SCHEMAS,
  SOCIAL_POSTERS,
  PATIENT_CONNECT_PRESETS,
  apptStatusChip,
  buildDayScrollHtml: buildDayScrollHtmlStatic,
  buildSocialCardsHtml,
  generateSocialImageSvg,
  renderClinicalTableHtml
};
