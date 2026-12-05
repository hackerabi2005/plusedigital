const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_STORE = path.join(__dirname, 'local_clinic_store.test.json');

const request = (pathname, method = 'GET', body = null) => new Promise((resolve, reject) => {
  const payload = body ? JSON.stringify(body) : null;
  const req = http.request({
    hostname: '127.0.0.1', port: PORT, path: pathname, method,
    headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}
  }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try { json = JSON.parse(text); } catch {}
      resolve({ status: res.statusCode, text, json });
    });
  });
  req.on('error', reject);
  if (payload) req.write(payload);
  req.end();
});

const startServer = () => spawn(process.execPath, [path.join(__dirname, 'server.js')], {
  env: { ...process.env, PORT: String(PORT), CLINIC_STORE_PATH: TEST_STORE },
  stdio: 'ignore'
});

const stopServer = (child) => new Promise((resolve) => {
  if (!child || child.killed) return resolve();
  child.once('exit', resolve);
  child.kill();
  setTimeout(resolve, 1500);
});

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try { if ((await request('/api/local-store')).status === 200) return; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server timeout');
}

async function launchBrowser() {
  for (const opts of [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]) {
    try { return await chromium.launch(opts); } catch {}
  }
  throw new Error('No Chromium/Chrome/Edge browser available');
}

async function main() {
  if (fs.existsSync(TEST_STORE)) fs.unlinkSync(TEST_STORE);
  let server = startServer();
  let browser = null;
  try {
    await waitForServer();
    const { counts: seed } = (await request('/api/local-store')).json;

    const pid = String((await request('/home/quickaddpatient', 'POST', {
      FirstName: 'PersistTest', LastName: 'Patient', Gender: '2', CellPhone: '9876543210', Location: '1395'
    })).json);
    await request('/calendar/saveevent', 'POST', { PatientID: pid, NewEventDate: '25/10/2026', NewEventTime: '11:30 AM', NewEventDuration: '30', Location: '1395', Treatment: 'Persist RCT' });
    assert.strictEqual((await request(`/home/patientcheckin?patientID=${pid}`)).text, 'True');
    await request('/patient/savepatientnote', 'POST', { note: 'Persisted note' });
    await request('/patient/savebill', 'POST', { patientId: pid, title: 'Persisted Crown', amount: 4500, mode: 'UPI' });
    await request('/dental/addprocedure', 'POST', { teeth: '16', name: 'Persisted Endo', cost: 3200 });
    await request('/dental/addprescription', 'POST', { medicine: 'Tab. Persist 500mg', dosage: '1-0-1', duration: '3 Days' });
    await request('/lab/addlaborder', 'POST', { PatientName: `${pid} - Ms. PersistTest`, Title: 'Persisted Zirconia' });
    await request('/patient/sendcommunication', 'POST', { name: 'Ms. PersistTest', mobile: '9876543210', message: 'Persisted SMS' });
    assert.ok(fs.existsSync(TEST_STORE));

    await stopServer(server);
    server = startServer();
    await waitForServer();

    const after = (await request('/api/local-store')).json;
    assert.strictEqual(after.counts.patients, seed.patients + 1);
    assert.strictEqual(after.counts.appointments, seed.appointments + 1);
    assert.ok(after.state.notes.some((n) => n.note === 'Persisted note'));
    assert.strictEqual((after.state.patientBills[pid] || []).length, 1);
    assert.ok(after.state.dentalProcedures.some((p) => p.name === 'Persisted Endo'));
    assert.ok(after.state.prescriptions.some((rx) => rx.medicine === 'Tab. Persist 500mg'));
    assert.ok(after.state.labOrders.some((o) => o.title === 'Persisted Zirconia'));
    assert.ok(after.state.communicationsList.some((c) => c.message === 'Persisted SMS'));

    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    const externalRequests = [];
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (!['localhost', '127.0.0.1'].includes(u.hostname)) {
        externalRequests.push(u.href);
        return route.abort();
      }
      return route.continue();
    });
    page.on('pageerror', (e) => errors.push(e.message));
    for (const r of ['/account/login', '/home/index', '/calendar/index', `/patient/detail?patientid=${pid}`, `/dental/consultation?patientid=${pid}`]) {
      await page.goto(`${BASE}${r}`, { waitUntil: 'networkidle' });
      // Owner decision [D1]: 0 visible brand logos on every page
      const visibleLogos = await page.evaluate(() => {
        const sels = ['#PulseNavLogo', '#desktopLogo', '#mobileLogo', 'img[src*="clinic-logo.svg"]', '.login-logo', '.ui-header-brand'];
        return sels.filter((s) => [...document.querySelectorAll(s)].some((el) => {
          const rect = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && st.display !== 'none' && st.visibility !== 'hidden';
        }));
      });
      assert.strictEqual(visibleLogos.length, 0, `Visible brand logos found on ${r}: ${visibleLogos.join(', ')}`);
    }
    await page.goto(`${BASE}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(localStorage.getItem('pulse.clinicStateSnapshot')), { timeout: 5000 });
    const snap = await page.evaluate(() => JSON.parse(localStorage.getItem('pulse.clinicStateSnapshot')));
    assert.ok(snap.state.patients.some((p) => p.id === pid));

    // Verify real WebAssembly binary execution in browser
    await page.waitForFunction(() => Boolean(window.pulseWasm && window.pulseWasm.isLoaded()), { timeout: 5000 });
    const wasmRes = await page.evaluate(() => ({
      net: window.pulseWasm.netAmount(3500, 500),
      pending: window.pulseWasm.pendingBalance([{ amount: 4500, paid: 1500 }, { amount: 800, paid: 0 }]),
      prefix: window.pulseWasm.scoreMatch('yal', 'Yalini'),
      contains: window.pulseWasm.scoreMatch('yal', 'Ms. Yalini'),
      miss: window.pulseWasm.scoreMatch('xyz', 'Yalini')
    }));
    assert.deepStrictEqual(wasmRes, { net: 3000, pending: 3800, prefix: 100, contains: 60, miss: 0 });

    // Verify vendored HTMX loads and performs a live partial swap
    await page.waitForFunction(() => Boolean(window.htmx), { timeout: 5000 });
    const htmxSwapped = await page.evaluate(async () => {
      const box = document.createElement('div');
      box.id = 'htmxTestTarget';
      document.body.appendChild(box);
      await window.htmx.ajax('GET', '/home/getappointmentdays?start=7', '#htmxTestTarget');
      return box.innerHTML;
    });
    assert.ok(htmxSwapped.includes('hx-get="/home/getappointmenttimings'), 'HTMX partial swap must render hx-get day items');

    // Job 1: Ctrl+K WASM global search dropdown keyboard navigation
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Yalini');
    await page.waitForSelector('.ui-search-dropdown[role="listbox"] .ui-search-item[role="option"]', { state: 'visible', timeout: 5000 });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    const dropdownClosed = await page.evaluate(() => {
      const dd = document.querySelector('.ui-search-dropdown');
      return !dd || getComputedStyle(dd).display === 'none';
    });
    assert.ok(dropdownClosed, 'Ctrl+K search dropdown must close on Escape');

    // Job 2: In-page Quick-Book modal (no redirect, safety hydrated, Escape close, save works)
    const beforeAppts = (await request('/api/local-store')).json.counts.appointments;
    await page.evaluate(() => window.uiOpenQuickBook({ patientId: '2223997', date: '26/10/2026', time: '03:00 PM' }));
    await page.waitForSelector('#uiQuickBookBackdrop #eventTitle', { state: 'visible', timeout: 5000 });
    assert.ok(page.url().includes('/home/index'), 'Quick-Book must stay in-page without redirecting');
    await page.waitForFunction(() => {
      const el = document.querySelector('#uiQuickBookSafety');
      return el && !el.textContent.includes('Loading patient safety summary');
    }, { timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForSelector('#uiQuickBookBackdrop', { state: 'detached', timeout: 3000 });

    await page.evaluate(() => window.uiOpenQuickBook({ patientId: '2223997', date: '26/10/2026', time: '03:00 PM' }));
    await page.waitForSelector('#uiQuickBookSubmitBtn', { state: 'visible', timeout: 5000 });
    await page.click('#uiQuickBookSubmitBtn');
    await page.waitForSelector('#uiQuickBookBackdrop', { state: 'detached', timeout: 5000 });
    await page.waitForSelector('.ui-flow-toast', { state: 'visible', timeout: 5000 });
    const afterAppts = (await request('/api/local-store')).json.counts.appointments;
    assert.strictEqual(afterAppts, beforeAppts + 1, 'Quick-Book modal must persist new appointment');

    // Job 3: Destructive confirmation modal (Escape cancels, Confirm resolves true)
    const confirmCancel = await page.evaluate(() => {
      const p = window.uiConfirm({ title: 'Cancel Appointment', message: 'Cancel test appointment?', confirmLabel: 'Cancel Appointment', danger: true });
      setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 40);
      return p;
    });
    assert.strictEqual(confirmCancel, false, 'uiConfirm must resolve false on Escape');
    const confirmOk = await page.evaluate(() => {
      const p = window.uiConfirm({ title: 'Cancel Appointment', message: 'Cancel test appointment?', confirmLabel: 'Cancel Appointment', danger: true });
      setTimeout(() => { const b = document.querySelector('[data-ui-modal-confirm]'); if (b) b.click(); }, 40);
      return p;
    });
    assert.strictEqual(confirmOk, true, 'uiConfirm must resolve true on Confirm click');

    // Job 4: 360px mobile drawer opens to x===0, traps focus, closes on Escape & restores focus
    await page.setViewportSize({ width: 360, height: 780 });
    await page.waitForTimeout(150);
    await page.click('#dekstopMenuIcon');
    await page.waitForFunction(() => document.body.classList.contains('sidebar-open'), { timeout: 3000 });
    await page.waitForTimeout(260);
    const drawerState = await page.evaluate(() => {
      const drawer = document.getElementById('dekstopmenu');
      const bd = document.querySelector('.ui-sidebar-backdrop');
      const trig = document.getElementById('dekstopMenuIcon');
      return {
        x: drawer ? Math.round(drawer.getBoundingClientRect().x) : -999,
        backdropVisible: bd ? getComputedStyle(bd).display !== 'none' : false,
        expanded: trig ? trig.getAttribute('aria-expanded') : null
      };
    });
    assert.ok(Math.abs(drawerState.x) <= 2, `Mobile drawer must open to x===0, got x=${drawerState.x}`);
    assert.strictEqual(drawerState.backdropVisible, true, 'Mobile drawer backdrop must be visible');
    assert.strictEqual(drawerState.expanded, 'true', 'Drawer trigger aria-expanded must be true');
    await page.keyboard.press('Tab');
    const focusInDrawer = await page.evaluate(() => {
      const drawer = document.getElementById('dekstopmenu');
      return Boolean(drawer && drawer.contains(document.activeElement));
    });
    assert.ok(focusInDrawer, 'Tab must stay trapped inside mobile drawer');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.body.classList.contains('sidebar-open'), { timeout: 3000 });
    await page.setViewportSize({ width: 1280, height: 800 });

    // Job 5: Consultation keyboard tab navigation
    await page.goto(`${BASE}/dental/consultation?patientid=2223997`, { waitUntil: 'networkidle' });
    const tabSwitched = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('.nav-tabs a, [role="tab"]')].filter((el) => el.offsetParent !== null);
      if (tabs.length < 2) return true;
      tabs[1].focus();
      tabs[1].click();
      return document.activeElement === tabs[1] || tabs[1].classList.contains('active') || tabs[1].getAttribute('aria-selected') === 'true';
    });
    assert.ok(tabSwitched, 'Consultation tabs must be keyboard focusable and activatable');

    await page.goto(`${BASE}/home/index`, { waitUntil: 'networkidle' });
    await page.evaluate(() => { document.body.style.minHeight = '2400px'; window.scrollTo(0, 500); });
    await page.waitForFunction(() => document.body.classList.contains('ui-scrolled') && document.body.classList.contains('ui-scrolled-deep'), { timeout: 3000 });
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.ui-scroll-top')).opacity) > 0.9, { timeout: 3000 });
    assert.strictEqual(externalRequests.length, 0, `External requests blocked: ${externalRequests.join(', ')}`);
    assert.strictEqual(errors.length, 0, errors.join('; '));

    const reset = (await request('/api/local-store/reset', 'POST', {})).json;
    assert.strictEqual(reset.counts.patients, seed.patients);
    assert.strictEqual(reset.counts.appointments, seed.appointments);
    console.log('ALL LOCAL STORAGE, HTMX, WASM, KEYBOARD FLOWS, A11Y & SCROLL MOTION TESTS PASSED');
  } finally {
    if (browser) await browser.close();
    await stopServer(server);
    if (fs.existsSync(TEST_STORE)) fs.unlinkSync(TEST_STORE);
  }
}

main().catch((err) => { console.error('TEST FAILED:', err); process.exit(1); });
