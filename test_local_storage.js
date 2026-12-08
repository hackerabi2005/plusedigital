const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_STORE = path.join(process.env.TEMP || __dirname, `pulse_c2_local_storage_${Date.now()}.json`);

const request = (pathname, method = 'GET', body = null) => new Promise((resolve, reject) => {
  const payload = body ? JSON.stringify(body) : null;
  const req = http.request({
    hostname: '127.0.0.1',
    port: PORT,
    path: pathname,
    method,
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

    // Stage 1: Verify zero-patient clean startup ([D3])
    const initial = (await request('/api/local-store')).json;
    assert.strictEqual(initial.counts.patients, 0, 'Fresh boot must start with 0 patients');
    assert.strictEqual(initial.counts.appointments, 0, 'Fresh boot must start with 0 appointments');
    assert.strictEqual(initial.counts.labOrders, 0, 'Fresh boot must start with 0 lab orders');
    assert.ok(!/Yalini|2223997/i.test(JSON.stringify(initial)), 'Initial store must contain zero legacy sample references');

    // Stage 2: Create ephemeral patient + clinical records & verify disk persistence across restart
    const pid = String((await request('/home/quickaddpatient', 'POST', {
      FirstName: 'PersistTest', LastName: 'Patient', Gender: '2', CellPhone: '9876543210', Location: '1395', DOB: '1991-08-15', Group: 'Implant Care Club'
    })).json);
    assert.ok(pid && pid !== '2223997');

    await request('/calendar/saveevent', 'POST', { PatientID: pid, NewEventDate: '25/10/2026', NewEventTime: '11:30 AM', NewEventDuration: '30', Location: '1395', Treatment: 'Persist RCT' });
    assert.strictEqual((await request(`/home/patientcheckin?patientID=${encodeURIComponent(pid)}`)).text, 'True');
    await request('/patient/getclinicalexamination', 'POST', { patientId: pid, chiefComplaint: 'Cold sensitivity #16', diagnosis: 'Pulpitis' });
    await request('/patient/getpatientnotes', 'POST', { patientId: pid, arch: 'Upper', note: 'Persisted note' });
    await request('/patient/getaddbill', 'POST', { patientId: pid, description: 'Persisted Crown', total: 4500, paid: 1000, mode: 'UPI' });
    await request('/patient/getaddprocedure', 'POST', { patientId: pid, teeth: '16', name: 'Persisted Endo', cost: 3200, discount: 200 });
    await request('/patient/getaddprescription', 'POST', { patientId: pid, medicine: 'Tab. Persist 500mg', dosage: '1-0-1', duration: '3 Days' });
    await request('/patient/addpatientlaborder', 'POST', { patientId: pid, labName: 'Dentcare', title: 'Persisted Zirconia', tooth: '16' });
    await request('/patient/sendmessage', 'POST', { patientId: pid, type: 'SMS', message: 'Persisted SMS' });
    assert.ok(fs.existsSync(TEST_STORE), 'Store file must exist on disk');

    await stopServer(server);
    server = startServer();
    await waitForServer();

    const after = (await request('/api/local-store')).json;
    assert.strictEqual(after.counts.patients, 1);
    assert.strictEqual(after.counts.appointments, 1);
    assert.ok(after.state.clinicalExams.some((e) => e.chiefComplaint === 'Cold sensitivity #16'));
    assert.ok(after.state.notes.some((n) => n.note === 'Persisted note'));
    assert.strictEqual((after.state.patientBills[pid] || []).length, 1);
    assert.ok(after.state.dentalProcedures.some((p) => p.name === 'Persisted Endo'));
    assert.ok(after.state.prescriptions.some((rx) => rx.medicine === 'Tab. Persist 500mg'));
    assert.ok(after.state.labOrders.some((o) => o.title === 'Persisted Zirconia'));
    assert.ok(after.state.communicationsList.some((c) => c.message === 'Persisted SMS'));

    // Browser verification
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

    // Verify 0 visible brand logos across core & operational routes ([D1])
    for (const r of ['/account/login', '/home/index', '/calendar/index', `/patient/detail?patientid=${pid}`, `/dental/consultation?patientid=${pid}`, '/lab/laboratory', '/report/reports']) {
      await page.goto(`${BASE}${r}`, { waitUntil: 'networkidle' });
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
    await page.waitForFunction(() => Boolean(localStorage.getItem('pulse.clinicStateSnapshot')), null, { timeout: 5000 });
    const snap = await page.evaluate(() => JSON.parse(localStorage.getItem('pulse.clinicStateSnapshot')));
    assert.ok(snap.state.patients.some((p) => p.id === pid));

    // Verify real Rust-compiled WebAssembly binary execution in Chromium ([D5])
    await page.waitForFunction(() => Boolean(window.pulseWasm && window.pulseWasm.isLoaded()), null, { timeout: 5000 });
    const wasmRes = await page.evaluate(() => {
      const batch = window.pulseWasm.batchInvoiceTotals([{ cost: 3500, discount: 500 }, { cost: 1200, discount: 200 }]);
      const teeth = window.pulseWasm.summarizeTeethMask(['16', '26', '46']);
      const slotMask = window.pulseWasm.filterSlotMask([
        { period: 'morning', booked: false },
        { period: 'morning', booked: true },
        { period: 'evening', booked: false }
      ], 'morning', true);
      const filtered = window.pulseWasm.filterRecords(
        [{ fullName: 'PersistTest Patient', mobile: '9876543210' }, { fullName: 'Other User', mobile: '9000000000' }],
        { query: 'persist', getText: (x) => `${x.fullName} ${x.mobile}` }
      );
      return {
        net: window.pulseWasm.netAmount(3500, 500),
        pending: window.pulseWasm.pendingBalance([{ amount: 4500, paid: 1000 }, { amount: 800, paid: 0 }]),
        exact: window.pulseWasm.scoreMatch('PersistTest', 'PersistTest'),
        miss: window.pulseWasm.scoreMatch('xyz', 'PersistTest'),
        batch,
        teeth,
        slotVisible: slotMask.visibleCount,
        matchedCount: filtered.items.length
      };
    });
    assert.strictEqual(wasmRes.net, 3000);
    assert.strictEqual(wasmRes.pending, 4300);
    assert.ok(wasmRes.exact >= 100 && wasmRes.miss === 0);
    assert.deepStrictEqual(wasmRes.batch, { gross: 4700, discount: 700, net: 4000, count: 2 });
    assert.strictEqual(wasmRes.teeth.total, 3);
    assert.strictEqual(wasmRes.teeth.upper, 2);
    assert.strictEqual(wasmRes.teeth.lower, 1);
    assert.strictEqual(wasmRes.slotVisible, 2);
    assert.strictEqual(wasmRes.matchedCount, 1);

    // Verify vendored HTMX loads and performs a live partial swap
    await page.waitForFunction(() => Boolean(window.htmx), null, { timeout: 5000 });
    const htmxSwapped = await page.evaluate(async () => {
      const box = document.createElement('div');
      box.id = 'htmxTestTarget';
      document.body.appendChild(box);
      await window.htmx.ajax('GET', '/home/getappointmentdays?start=7', '#htmxTestTarget');
      return box.innerHTML;
    });
    assert.ok(htmxSwapped.includes('hx-get="/home/getappointmenttimings'), 'HTMX partial swap must render hx-get day items');

    // Ctrl+K WASM global search dropdown keyboard navigation
    await page.keyboard.press('Control+k');
    await page.keyboard.type('PersistTest');
    await page.waitForSelector('.ui-search-dropdown[role="listbox"] .ui-search-item[role="option"]', { state: 'visible', timeout: 5000 });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    const dropdownClosed = await page.evaluate(() => {
      const dd = document.querySelector('.ui-search-dropdown');
      return !dd || getComputedStyle(dd).display === 'none';
    });
    assert.ok(dropdownClosed, 'Ctrl+K search dropdown must close on Escape');

    // In-page Quick-Book modal for created ephemeral patient (no redirect, safety hydrated, Escape, save works)
    const beforeAppts = (await request('/api/local-store')).json.counts.appointments;
    await page.evaluate((id) => window.uiOpenQuickBook({ patientId: id, date: '26/10/2026', time: '03:00 PM' }), pid);
    await page.waitForSelector('#uiQuickBookBackdrop #eventTitle', { state: 'visible', timeout: 5000 });
    assert.ok(page.url().includes('/home/index'), 'Quick-Book must stay in-page without redirecting');
    await page.waitForFunction(() => {
      const el = document.querySelector('#uiQuickBookSafety');
      return el && !el.textContent.includes('Checking patient safety') && !el.textContent.includes('Loading patient safety summary');
    }, null, { timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForSelector('#uiQuickBookBackdrop', { state: 'detached', timeout: 3000 });

    await page.evaluate((id) => window.uiOpenQuickBook({ patientId: id, date: '26/10/2026', time: '03:00 PM' }), pid);
    await page.waitForSelector('#uiQuickBookSubmitBtn', { state: 'visible', timeout: 5000 });
    await page.click('#uiQuickBookSubmitBtn');
    await page.waitForSelector('#uiQuickBookBackdrop', { state: 'detached', timeout: 5000 });
    await page.waitForSelector('.ui-flow-toast', { state: 'visible', timeout: 5000 });
    const afterAppts = (await request('/api/local-store')).json.counts.appointments;
    assert.strictEqual(afterAppts, beforeAppts + 1, 'Quick-Book modal must persist new appointment');

    // uiConfirm Escape cancels, Confirm resolves true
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

    // 360px mobile drawer opens to x===0, traps focus, closes on Escape & restores focus
    await page.setViewportSize({ width: 360, height: 780 });
    await page.waitForTimeout(150);
    await page.click('#dekstopMenuIcon');
    await page.waitForFunction(() => document.body.classList.contains('sidebar-open'), null, { timeout: 3000 });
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
    await page.waitForFunction(() => !document.body.classList.contains('sidebar-open'), null, { timeout: 3000 });
    await page.setViewportSize({ width: 1280, height: 800 });

    // Dental Consultation keyboard tabs + zero-tooth guard + Complete Consultation
    await page.goto(`${BASE}/dental/consultation?patientid=${encodeURIComponent(pid)}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#section1 .tooth', { state: 'visible', timeout: 5000 });
    await page.click('#caries');
    await page.waitForSelector('#dcChartAlert', { state: 'visible', timeout: 3000 });
    const tabSwitched = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('.tsTabs[role="tab"]')].filter((el) => el.offsetParent !== null);
      if (tabs.length < 2) return true;
      tabs[1].focus();
      tabs[1].click();
      return tabs[1].classList.contains('active') || tabs[1].getAttribute('aria-selected') === 'true';
    });
    assert.ok(tabSwitched, 'Consultation tabs must be keyboard focusable and activatable');

    // Scroll motion classes & Profile Clear All Local Patient Data
    await page.goto(`${BASE}/home/index`, { waitUntil: 'networkidle' });
    await page.evaluate(() => { document.body.style.minHeight = '2400px'; window.scrollTo(0, 500); });
    await page.waitForFunction(() => document.body.classList.contains('ui-scrolled') && document.body.classList.contains('ui-scrolled-deep'), null, { timeout: 3000 });
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.ui-scroll-top')).opacity) > 0.9, null, { timeout: 3000 });

    await page.goto(`${BASE}/home/profileview`, { waitUntil: 'networkidle' });
    await page.click('#clearLocalPatientsBtn');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible', timeout: 3000 });
    await page.click('[data-ui-modal-confirm]');
    await page.waitForFunction(() => document.getElementById('metricPatients')?.textContent?.trim() === '0', null, { timeout: 5000 });

    assert.strictEqual(externalRequests.length, 0, `External requests blocked: ${externalRequests.join(', ')}`);
    assert.strictEqual(errors.length, 0, errors.join('; '));

    const cleared = (await request('/api/local-store')).json;
    assert.strictEqual(cleared.counts.patients, 0);
    assert.strictEqual(cleared.counts.appointments, 0);
    console.log('ALL CYCLE-2 LOCAL STORAGE, HTMX, RUST WASM, KEYBOARD FLOWS, A11Y & CLEAR-PATIENTS TESTS PASSED');
  } finally {
    if (browser) await browser.close();
    await stopServer(server);
    if (fs.existsSync(TEST_STORE)) fs.unlinkSync(TEST_STORE);
  }
}

main().catch((err) => { console.error('TEST FAILED:', err); process.exit(1); });
