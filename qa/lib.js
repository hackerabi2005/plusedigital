/**
 * Dentagram QA Shared Library (Rung 2 Live & Insurance Suite Helpers)
 * NEVER writes, logs, prints, or persists any password or secret.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DEFAULT_BASE_URL = process.env.BASE_URL || 'https://pulse-digital-clinic.pulse-clinic-in.workers.dev';
const DEFAULT_REPORT_DIR = process.env.REPORT_FOLDER || 'C:\\Users\\Abish\\Desktop\\Dentagram-QA-Full';
const RUN_SEED = Number(process.env.RUN_SEED || 205663609);
const RUN_TAG = process.env.RUN_TAG || 'jzj6c';
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function istNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(new Date());
  const m = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day} ${m.hour}:${m.minute}:${m.second} IST`;
}

function istDateOffset(days = 0) {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  ist.setUTCDate(ist.getUTCDate() + days);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = ist.getUTCFullYear();
  const mon = MONTHS_SHORT[ist.getUTCMonth()];
  return {
    dmy: `${dd}/${mm}/${yyyy}`,
    iso: `${yyyy}-${mm}-${dd}`,
    display: `${dd} ${mon} ${yyyy}`
  };
}

function formatDisplayDate(dmy) {
  const m = String(dmy || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return String(dmy || '');
  const idx = parseInt(m[2], 10) - 1;
  return `${m[1]} ${MONTHS_SHORT[idx] || m[2]} ${m[3]}`;
}

function roundCurrency(n) {
  const num = Number(n || 0);
  return Number.isFinite(num) ? Math.round((num + Number.EPSILON) * 100) / 100 : 0;
}

function formatINR(n) {
  const val = roundCurrency(n);
  return '₹' + val.toLocaleString('en-IN', {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  });
}

function parseMoneyText(txt) {
  const cleaned = String(txt || '').replace(/[₹,\s]/g, '');
  const m = cleaned.match(/-?\d+(?:\.\d+)?/);
  return m ? roundCurrency(parseFloat(m[0])) : 0;
}

/**
 * Reads ADMIN_PASSWORD, DG-1001, and DG-1002 passwords from env vars or HANDOFF_CREDENTIALS.local.md
 * strictly in-memory. Never prints or writes them anywhere.
 */
function loadHandoffCreds() {
  const out = {
    adminPassword: process.env.ADMIN_PASSWORD || '',
    dg1001Password: process.env.DG1001_PASSWORD || '',
    dg1002Password: process.env.DG1002_PASSWORD || ''
  };
  if (out.adminPassword && out.dg1001Password && out.dg1002Password) return out;
  const credFile = path.resolve(__dirname, '..', 'HANDOFF_CREDENTIALS.local.md');
  if (!fs.existsSync(credFile)) return out;
  const lines = fs.readFileSync(credFile, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const cols = line.split('|').map(c => c.trim().replace(/^`|`$/g, ''));
    if (cols.length < 5) continue;
    const role = cols[1] || '';
    const loginId = cols[3] || '';
    const pw = cols[4] || '';
    if (!out.adminPassword && /Admin Portal/i.test(role) && pw) out.adminPassword = pw;
    if (!out.dg1001Password && loginId === 'DG-1001' && pw) out.dg1001Password = pw;
    if (!out.dg1002Password && loginId === 'DG-1002' && pw) out.dg1002Password = pw;
  }
  return out;
}

function normalizeEndpoint(rawUrl, baseUrl = DEFAULT_BASE_URL) {
  try {
    const u = new URL(rawUrl, baseUrl);
    if (u.origin !== new URL(baseUrl).origin) return `EXTERNAL:${u.origin}${u.pathname}`;
    const p = u.pathname.replace(/\/\d+(?=\/|$)/g, '/<id>');
    const keys = [...new Set([...u.searchParams.keys()])].sort();
    return keys.length ? `${p}?${keys.join('&')}` : p;
  } catch {
    return String(rawUrl || '');
  }
}

async function launchBrowser(extra = {}) {
  const preferred = extra.channel
    ? [{ headless: true, ...extra }]
    : [
        { headless: true, channel: 'chrome', ...extra },
        { headless: true, channel: 'msedge', ...extra },
        { headless: true, ...extra }
      ];
  for (const opts of preferred) {
    try {
      const browser = await chromium.launch(opts);
      return { browser, channel: opts.channel || 'bundled-chromium' };
    } catch {}
  }
  throw new Error('No Chromium/Chrome/Edge browser executable found');
}

function attachTelemetry(page, baseUrl = DEFAULT_BASE_URL) {
  const data = {
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    endpoints: new Map(),
    responses: []
  };

  page.on('console', (msg) => {
    const t = msg.type();
    const txt = msg.text();
    if (t === 'error') data.consoleErrors.push({ time: istNow(), url: page.url(), text: txt });
    else if (t === 'warning' && /content security policy|csp/i.test(txt)) {
      data.consoleWarnings.push({ time: istNow(), url: page.url(), text: txt });
    }
  });
  page.on('pageerror', (err) => {
    data.pageErrors.push({ time: istNow(), url: page.url(), message: String((err && err.message) || err) });
  });
  page.on('requestfailed', (req) => {
    const errText = req.failure() ? req.failure().errorText : 'failed';
    data.failedRequests.push({
      time: istNow(),
      method: req.method(),
      url: req.url(),
      error: errText
    });
  });
  page.on('response', (res) => {
    const req = res.request();
    const status = res.status();
    const headers = res.headers();
    const ep = normalizeEndpoint(res.url(), baseUrl);
    const key = `${req.method()} ${ep}`;
    if (!data.endpoints.has(key)) {
      data.endpoints.set(key, {
        method: req.method(),
        endpoint: ep,
        statuses: new Set(),
        cacheControls: new Set(),
        contentTypes: new Set(),
        securityHeaders: new Set()
      });
    }
    const entry = data.endpoints.get(key);
    entry.statuses.add(status);
    if (headers['cache-control']) entry.cacheControls.add(headers['cache-control']);
    if (headers['content-type']) entry.contentTypes.add(headers['content-type'].split(';')[0]);
    const secBits = [];
    if (headers['content-security-policy']) secBits.push('CSP');
    if (headers['x-frame-options']) secBits.push(`XFO:${headers['x-frame-options']}`);
    if (headers['x-content-type-options']) secBits.push(`XCTO:${headers['x-content-type-options']}`);
    if (headers['strict-transport-security']) secBits.push('HSTS');
    if (headers['referrer-policy']) secBits.push(`RP:${headers['referrer-policy']}`);
    if (secBits.length) entry.securityHeaders.add(secBits.join(','));

    if (status >= 400) {
      data.failedRequests.push({
        time: istNow(),
        method: req.method(),
        url: res.url(),
        status
      });
    }
    data.responses.push({
      method: req.method(),
      url: res.url(),
      endpoint: ep,
      status,
      cacheControl: headers['cache-control'] || '',
      csp: headers['content-security-policy'] || '',
      xfo: headers['x-frame-options'] || '',
      xcto: headers['x-content-type-options'] || '',
      referrerPolicy: headers['referrer-policy'] || '',
      hsts: headers['strict-transport-security'] || '',
      contentType: headers['content-type'] || ''
    });
  });

  data.serializeEndpoints = () =>
    Array.from(data.endpoints.values()).map(e => ({
      method: e.method,
      endpoint: e.endpoint,
      statuses: [...e.statuses],
      cacheControls: [...e.cacheControls],
      contentTypes: [...e.contentTypes],
      securityHeaders: [...e.securityHeaders]
    }));

  return data;
}

async function controlCensus(page) {
  return page.evaluate(() => {
    const sel = 'a[href],button,input,select,textarea,summary,[role=button],[tabindex],[hx-get],[hx-post],[hx-put],[hx-delete],[onclick]';
    const els = Array.from(document.querySelectorAll(sel));
    const visible = els.filter(el => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    });
    const labels = visible.slice(0, 60).map(el => ({
      tag: el.tagName,
      id: el.id || '',
      type: el.getAttribute('type') || '',
      text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || '').replace(/\s+/g, ' ').trim().slice(0, 40)
    }));
    return {
      total: els.length,
      visible: visible.length,
      title: document.title,
      url: location.pathname + location.search,
      labels,
      assets: [...document.querySelectorAll('link[href],script[src]')]
        .map(e => e.getAttribute('href') || e.getAttribute('src'))
        .filter(u => u && u.includes('?v='))
    };
  });
}

async function loginAdmin(page, baseUrl, adminPassword) {
  if (!adminPassword) throw new Error('ADMIN_PASSWORD is required');
  await page.goto(`${baseUrl}/admin/login`, { waitUntil: 'networkidle' });
  await page.fill('#adminPassword', adminPassword);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle' }),
    page.click('button[type="submit"]')
  ]);
  if (!page.url().includes('/admin/doctors')) {
    throw new Error(`Admin login failed; landed on ${page.url()}`);
  }
}

async function loginDoctor(page, baseUrl, loginId, password) {
  if (!loginId || !password) throw new Error('Doctor loginId and password are required');
  await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
  await page.fill('#UserName', loginId);
  await page.fill('#Password', password);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle' }),
    page.click('button[type="submit"]')
  ]);
  return page.url();
}

async function readDomKpis(page) {
  return page.evaluate(() => {
    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const parseMoney = (s) => {
      const m = String(s || '').replace(/[₹,\s]/g, '').match(/-?\d+(?:\.\d+)?/);
      return m ? Math.round(parseFloat(m[0]) * 100) / 100 : 0;
    };
    const activeEl = document.querySelector('[data-kpi="activePatients"]');
    const apptsEl = document.querySelector('[data-kpi="todayAppointments"]');
    const collEl = document.querySelector('[data-kpi="totalCollected"]');
    const todayCollEl = document.querySelector('[data-kpi="todayCollected"]');
    const pendEl = document.querySelector('[data-kpi="totalPending"]');
    const checkinBadge = document.querySelector('.todayCheckInCount');
    return {
      activePatientsText: clean(activeEl?.textContent),
      activePatients: parseInt(clean(activeEl?.textContent), 10) || 0,
      todayAppointmentsText: clean(apptsEl?.textContent),
      todayAppointments: parseInt(clean(apptsEl?.textContent), 10) || 0,
      totalCollectedText: clean(collEl?.textContent),
      totalCollected: parseMoney(collEl?.textContent),
      todayCollectedText: clean(todayCollEl?.textContent),
      todayCollected: parseMoney(todayCollEl?.textContent),
      totalPendingText: clean(pendEl?.textContent),
      totalPending: parseMoney(pendEl?.textContent),
      checkinBadge: parseInt(clean(checkinBadge?.textContent), 10) || 0
    };
  });
}

/**
 * Shadow Ledger for independent client-side arithmetic verification.
 * Computes expected clinic counts & INR totals BEFORE reading screen/API.
 */
class ShadowLedger {
  constructor(accountId, todayDmy = istDateOffset(0).dmy) {
    this.accountId = accountId;
    this.todayDmy = todayDmy;
    this.todayDisplay = formatDisplayDate(todayDmy);
    this.patients = new Map(); // id -> { id, active, locationId, name }
    this.appointments = new Map(); // id -> { id, patientId, date, status, locationId }
    this.checkins = new Map(); // key -> { id, patientId, appointmentId, date, locationId }
    this.bills = new Map(); // billId -> { id, patientId, amount, paid, voided, date, locationId, payments: [{ id, amount, date }] }
  }

  upsertPatient(p) {
    const id = String(p.id);
    this.patients.set(id, {
      id,
      active: p.active !== false && p.active !== 0,
      locationId: String(p.locationId || 'loc-1'),
      name: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim()
    });
  }

  deletePatient(id) {
    const pid = String(id);
    this.patients.delete(pid);
    for (const [aid, a] of this.appointments) if (a.patientId === pid) this.appointments.delete(aid);
    for (const [cid, c] of this.checkins) if (c.patientId === pid) this.checkins.delete(cid);
    for (const [bid, b] of this.bills) if (b.patientId === pid) this.bills.delete(bid);
  }

  upsertAppointment(a) {
    const id = String(a.id);
    this.appointments.set(id, {
      id,
      patientId: String(a.patientId),
      date: String(a.date || this.todayDmy),
      status: String(a.status || 'Confirmed'),
      locationId: String(a.locationId || 'loc-1')
    });
  }

  upsertCheckin(c) {
    const key = String(c.appointmentId || c.checkInId || c.id || c.patientId);
    this.checkins.set(key, {
      key,
      patientId: String(c.patientId),
      appointmentId: String(c.appointmentId || ''),
      date: String(c.checkinDate || c.date || this.todayDmy),
      locationId: String(c.locationId || '')
    });
  }

  removeCheckinByAppointmentOrPatient(appointmentId, patientId) {
    for (const [k, c] of this.checkins) {
      if ((appointmentId && c.appointmentId === String(appointmentId)) || (!appointmentId && c.patientId === String(patientId))) {
        this.checkins.delete(k);
      }
    }
  }

  addBill(b) {
    const id = String(b.id);
    const amount = roundCurrency(b.amount || b.total || 0);
    const paid = roundCurrency(b.paid || 0);
    const date = String(b.date || this.todayDmy);
    const payments = Array.isArray(b.payments)
      ? b.payments.map(p => ({ id: String(p.id), amount: roundCurrency(p.amount), date: String(p.date || p.paidDate || date) }))
      : (paid > 0 ? [{ id: `init-${id}`, amount: paid, date }] : []);
    this.bills.set(id, {
      id,
      patientId: String(b.patientId),
      amount,
      paid,
      voided: !!b.voided || String(b.status || '').toLowerCase() === 'voided',
      date,
      locationId: String(b.locationId || ''),
      payments
    });
  }

  addPayment(billId, payment) {
    const b = this.bills.get(String(billId));
    if (!b || b.voided) return;
    const amt = roundCurrency(payment.amount);
    b.payments.push({ id: String(payment.id), amount: amt, date: String(payment.date || this.todayDmy) });
    b.paid = roundCurrency(b.payments.reduce((s, p) => s + p.amount, 0));
  }

  editPayment(billId, paymentId, newAmount, newDate) {
    const b = this.bills.get(String(billId));
    if (!b) return;
    const p = b.payments.find(x => x.id === String(paymentId));
    if (p) {
      p.amount = roundCurrency(newAmount);
      if (newDate) p.date = String(newDate);
    }
    b.paid = roundCurrency(b.payments.reduce((s, x) => s + x.amount, 0));
  }

  deletePayment(billId, paymentId) {
    const b = this.bills.get(String(billId));
    if (!b) return;
    b.payments = b.payments.filter(x => x.id !== String(paymentId));
    b.paid = roundCurrency(b.payments.reduce((s, x) => s + x.amount, 0));
  }

  voidBill(billId) {
    const b = this.bills.get(String(billId));
    if (b) b.voided = true;
  }

  deleteBill(billId) {
    this.bills.delete(String(billId));
  }

  syncFromStore(storeState) {
    this.patients.clear();
    this.appointments.clear();
    this.checkins.clear();
    this.bills.clear();
    for (const p of storeState.patients || []) this.upsertPatient(p);
    for (const a of storeState.appointments || []) this.upsertAppointment(a);
    for (const c of storeState.checkins || []) {
      const d = String(c.checkinDate || c.date || '');
      if (!d || d === this.todayDmy || d === this.todayDisplay) this.upsertCheckin(c);
    }
    for (const [pid, list] of Object.entries(storeState.patientBills || {})) {
      for (const b of list || []) {
        this.addBill({ ...b, patientId: pid });
      }
    }
  }

  computeExpected(locationId = 'all') {
    const loc = (!locationId || locationId === 'all') ? '' : String(locationId);
    const activePts = Array.from(this.patients.values()).filter(p => p.active && (!loc || p.locationId === loc));
    const inactivePts = Array.from(this.patients.values()).filter(p => !p.active && (!loc || p.locationId === loc));
    const isPtActive = (pid) => {
      const p = this.patients.get(String(pid));
      return !p || p.active;
    };
    const isPtLoc = (pid, itemLoc) => {
      if (!loc) return true;
      const p = this.patients.get(String(pid));
      return (itemLoc || p?.locationId) === loc;
    };

    const todayAppts = Array.from(this.appointments.values()).filter(a =>
      a.date === this.todayDmy &&
      a.status.toLowerCase() !== 'cancelled' &&
      isPtActive(a.patientId) &&
      (!loc || a.locationId === loc)
    );

    const checkinSet = new Set();
    for (const c of this.checkins.values()) {
      if (c.date && c.date !== this.todayDmy && c.date !== this.todayDisplay) continue;
      if (!isPtActive(c.patientId)) continue;
      if (loc && !isPtLoc(c.patientId, c.locationId)) continue;
      checkinSet.add(c.appointmentId ? `a:${c.appointmentId}` : `p:${c.patientId}`);
    }
    for (const a of todayAppts) {
      if (a.status.toLowerCase() === 'checked in') checkinSet.add(`a:${a.id}`);
    }

    let totalBilled = 0;
    let totalCollected = 0;
    let todayCollected = 0;
    let pendingBalance = 0;
    let voidedAmount = 0;

    for (const b of this.bills.values()) {
      const p = this.patients.get(b.patientId);
      if (p && !p.active) continue;
      if (loc && p && p.locationId !== loc) continue;
      if (b.voided) {
        voidedAmount = roundCurrency(voidedAmount + b.amount);
        continue;
      }
      totalBilled = roundCurrency(totalBilled + b.amount);
      totalCollected = roundCurrency(totalCollected + b.paid);
      const bal = Math.max(0, roundCurrency(b.amount - b.paid));
      pendingBalance = roundCurrency(pendingBalance + bal);
      if (b.payments && b.payments.length) {
        const sumToday = b.payments
          .filter(pay => pay.date === this.todayDmy || pay.date === this.todayDisplay)
          .reduce((s, pay) => s + pay.amount, 0);
        todayCollected = roundCurrency(todayCollected + Math.min(Math.max(0, b.paid), sumToday));
      } else if (b.date === this.todayDmy || b.date === this.todayDisplay) {
        todayCollected = roundCurrency(todayCollected + b.paid);
      }
    }

    return {
      activePatients: activePts.length,
      inactivePatients: inactivePts.length,
      todayAppointments: todayAppts.length,
      checkinsCount: checkinSet.size,
      totalBilled,
      totalCollected,
      todayCollected,
      totalPending: pendingBalance,
      voidedAmount
    };
  }
}

/**
 * Checks INV-01 through INV-10 against Shadow Ledger + API KPIs + Store State + DOM.
 * Designed so negative self-tests can mutate inputs and verify failure detection.
 */
function checkInvariants(shadow, apiKpis, storeState = null, domKpis = null) {
  const expected = shadow.computeExpected('all');
  const k = apiKpis?.kpis || apiKpis || {};
  const checks = [];

  const add = (id, desc, ok, detail) => {
    checks.push({ id, desc, ok: !!ok, detail });
  };

  add('INV-01', 'Active patients count matches Shadow Ledger & API',
    Number(k.activePatients) === expected.activePatients && (!domKpis || Number(domKpis.activePatients) === expected.activePatients),
    { expected: expected.activePatients, api: k.activePatients, dom: domKpis?.activePatients });

  add('INV-02', 'Total collected <= Total billed (active non-voided)',
    roundCurrency(k.totalCollected) <= roundCurrency(expected.totalBilled) + 0.01 && roundCurrency(k.totalCollected) === expected.totalCollected,
    { expectedCollected: expected.totalCollected, totalBilled: expected.totalBilled, apiCollected: k.totalCollected });

  add('INV-03', 'Today collected <= Total collected & matches Shadow',
    roundCurrency(k.todayCollected) <= roundCurrency(k.totalCollected) + 0.01 && roundCurrency(k.todayCollected) === expected.todayCollected,
    { expectedToday: expected.todayCollected, apiToday: k.todayCollected, apiTotal: k.totalCollected });

  add('INV-04', 'Pending balance == Total billed - Total collected (non-voided active) & >= 0',
    roundCurrency(k.totalPending) >= 0 && Math.abs(roundCurrency(k.totalPending) - expected.totalPending) < 0.02,
    { expectedPending: expected.totalPending, apiPending: k.totalPending });

  add('INV-05', 'No invoice has negative balance or paid > amount (non-voided)',
    (() => {
      if (!storeState) return true;
      for (const list of Object.values(storeState.patientBills || {})) {
        for (const b of list || []) {
          if (String(b.status || '').toLowerCase() === 'voided') continue;
          const amt = roundCurrency(b.amount || b.total);
          const paid = roundCurrency(b.paid);
          const bal = roundCurrency(b.balance);
          if (paid < -0.01 || bal < -0.01 || paid > amt + 0.01) return false;
        }
      }
      return true;
    })(),
    { checkedStore: !!storeState });

  add('INV-06', 'Today appointments matches Shadow Ledger (excludes Cancelled & deactivated)',
    Number(k.todayAppointments) === expected.todayAppointments && (!domKpis || Number(domKpis.todayAppointments) === expected.todayAppointments),
    { expected: expected.todayAppointments, api: k.todayAppointments, dom: domKpis?.todayAppointments });

  add('INV-07', 'Today check-ins <= Today appointments + walk-in checkins & matches Shadow',
    Number(k.checkinsCount) === expected.checkinsCount && (!domKpis || Number(domKpis.checkinBadge) === expected.checkinsCount),
    { expected: expected.checkinsCount, api: k.checkinsCount, domBadge: domKpis?.checkinBadge });

  add('INV-08', 'No duplicate active appointments on same branch+date+time',
    (() => {
      if (!storeState) return true;
      const seen = new Set();
      for (const a of storeState.appointments || []) {
        if (String(a.status || '').toLowerCase() === 'cancelled') continue;
        const key = `${a.locationId || 'loc-1'}|${a.date}|${a.time}`;
        if (seen.has(key)) return false;
        seen.add(key);
      }
      return true;
    })(),
    { checkedStore: !!storeState });

  add('INV-09', 'DOM KPI strip matches /api/dashboard/kpis exactly',
    !domKpis || (
      Number(domKpis.activePatients) === Number(k.activePatients) &&
      Number(domKpis.todayAppointments) === Number(k.todayAppointments) &&
      Math.abs(roundCurrency(domKpis.totalCollected) - roundCurrency(k.totalCollected)) < 0.02 &&
      Math.abs(roundCurrency(domKpis.todayCollected) - roundCurrency(k.todayCollected)) < 0.02 &&
      Math.abs(roundCurrency(domKpis.totalPending) - roundCurrency(k.totalPending)) < 0.02
    ),
    { domKpis, apiKpis: k });

  add('INV-10', 'No NaN/undefined/null text leakage in KPI metrics',
    !domKpis || ![domKpis.activePatientsText, domKpis.todayAppointmentsText, domKpis.totalCollectedText, domKpis.todayCollectedText, domKpis.totalPendingText]
      .some(t => /\b(NaN|undefined|null)\b/i.test(String(t || ''))),
    { domKpis });

  const failures = checks.filter(c => !c.ok);
  return {
    passed: failures.length === 0,
    total: checks.length,
    passedCount: checks.length - failures.length,
    failures,
    checks,
    expected
  };
}

async function scanAccessibility(page) {
  return page.evaluate(() => {
    const unlabeledInputs = Array.from(document.querySelectorAll('input:not([type=hidden]), select, textarea')).filter(el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || s.display === 'none' || s.visibility === 'hidden') return false;
      const id = el.id;
      const hasLabel = (id && !!document.querySelector(`label[for="${CSS.escape(id)}"]`)) ||
        !!el.closest('label') || !!el.getAttribute('aria-label') || !!el.getAttribute('aria-labelledby') || !!el.getAttribute('title');
      return !hasLabel;
    }).map(el => ({ id: el.id || '', name: el.name || '', type: el.type || el.tagName }));

    const unnamedButtons = Array.from(document.querySelectorAll('button, [role=button]')).filter(b => {
      const r = b.getBoundingClientRect();
      const s = getComputedStyle(b);
      if (r.width === 0 || r.height === 0 || s.display === 'none' || s.visibility === 'hidden') return false;
      const txt = (b.innerText || '').trim();
      return !txt && !b.getAttribute('aria-label') && !b.getAttribute('aria-labelledby') && !b.getAttribute('title');
    }).map(b => ({ id: b.id || '', cls: b.className || '' }));

    const missingAltImages = Array.from(document.querySelectorAll('img')).filter(img => {
      const r = img.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !img.hasAttribute('alt');
    }).map(img => img.getAttribute('src') || '');

    const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'))
      .filter(h => h.getBoundingClientRect().width > 0)
      .map(h => parseInt(h.tagName.slice(1), 10));
    let skippedHeadings = 0;
    for (let i = 1; i < headings.length; i++) {
      if (headings[i] - headings[i - 1] > 1) skippedHeadings++;
    }

    const hasMainLandmark = !!document.querySelector('main, [role=main]');
    return {
      url: location.pathname + location.search,
      unlabeledInputs,
      unnamedButtons,
      missingAltImages,
      skippedHeadings,
      hasMainLandmark
    };
  });
}

async function captureStorage(page, context, accountLabel, momentLabel, forbiddenSubstrings = []) {
  const cookies = await context.cookies();
  const cookieSummary = cookies.map(c => `${c.name}(httpOnly=${c.httpOnly},secure=${c.secure},sameSite=${c.sameSite})`);
  const clientStorage = await page.evaluate(async (forbidden) => {
    const lsKeys = Object.keys(localStorage);
    const ssKeys = Object.keys(sessionStorage);
    const lsBlob = lsKeys.map(k => `${k}:${localStorage.getItem(k)}`).join(' ');
    const ssBlob = ssKeys.map(k => `${k}:${sessionStorage.getItem(k)}`).join(' ');
    const leaks = forbidden.filter(sub => sub && (lsBlob.includes(sub) || ssBlob.includes(sub)));
    let idbNames = [];
    try { if (indexedDB.databases) idbNames = (await indexedDB.databases()).map(d => d.name); } catch {}
    let cacheNames = [];
    try { if (window.caches) cacheNames = await caches.keys(); } catch {}
    let swCount = 0;
    try { if (navigator.serviceWorker) swCount = (await navigator.serviceWorker.getRegistrations()).length; } catch {}
    return { lsKeys, ssKeys, leaks, idbNames, cacheNames, swCount };
  }, forbiddenSubstrings);
  return {
    account: accountLabel,
    moment: momentLabel,
    cookies: cookieSummary.join('; ') || 'none',
    localStorage: clientStorage.lsKeys.join(', ') || 'empty',
    sessionStorage: clientStorage.ssKeys.join(', ') || 'empty',
    indexedDB: clientStorage.idbNames.join(', ') || 'none',
    cacheSw: `caches=${clientStorage.cacheNames.length}, sw=${clientStorage.swCount}`,
    leakCheck: clientStorage.leaks.length ? `LEAK:${clientStorage.leaks.join(',')}` : 'CLEAN'
  };
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeJson(filePath, obj) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2), 'utf8');
}

module.exports = {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  RUN_SEED,
  RUN_TAG,
  istNow,
  istDateOffset,
  formatDisplayDate,
  roundCurrency,
  formatINR,
  parseMoneyText,
  loadHandoffCreds,
  normalizeEndpoint,
  launchBrowser,
  attachTelemetry,
  controlCensus,
  loginAdmin,
  loginDoctor,
  readDomKpis,
  ShadowLedger,
  checkInvariants,
  scanAccessibility,
  captureStorage,
  ensureDir,
  writeJson
};
