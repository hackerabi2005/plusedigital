/**
 * Phase 10A — Local Copy Attack-Style & Destructive Security Audit (localhost ONLY, port 8797)
 * NEVER targets live BASE_URL. Uses synthetic local-only test passwords.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  loginDoctor,
  ensureDir,
  writeJson
} = require('./lib');

const PORT = 8797;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PERSIST_REL = '.wrangler/state-qa-10a';
const PERSIST_ABS = path.join(__dirname, '..', PERSIST_REL);
const LOCAL_ADMIN_PW = 'LocAdmin10A#2026!';
const LOCAL_AUTH_SECRET = 'dentagram-phase10a-local-secret-key-min-32-chars';
const DOC_A_ID = 'DG-LOCA';
const DOC_A_PW = 'LocDocA#2026!';
const DOC_B_ID = 'DG-LOCB';
const DOC_B_PW = 'LocDocB#2026!';
const DOC_B_PW_NEW = 'LocDocBNew#2026!';

const PAYLOADS = {
  xssScript: '<script>alert(1)</script>',
  xssImg: '"><img src=x onerror=alert(1)>',
  sqli: "' OR '1'='1",
  csvHyperlink: '=HYPERLINK("http://example.com","click")',
  csvAt: '@SUM(1+1)',
  csvPlus: "+cmd|' /C calc'!A0",
  csvMinus: "-2+3+cmd|' /C calc'!A0",
  jsLink: 'javascript:alert(1)',
  xssFilename: '<script>alert(1)</script>.png',
  huge512kb: 'A'.repeat(530 * 1024),
  tamilEmojiArabic: 'அருண் குமார் 🦷 أحمد <b>Bold</b> & "Quotes"'
};

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitForServer(url, timeoutMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`${url}/account/login`, { redirect: 'manual' });
      if (r.status === 200) return;
    } catch {}
    await wait(400);
  }
  throw new Error('Local wrangler dev on 8797 did not start in time');
}

class LocalClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }
  cookieHeader() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }
  captureCookies(res) {
    const scList = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const sc of scList) {
      const first = String(sc).split(';')[0];
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const k = first.slice(0, eq).trim();
      const v = first.slice(eq + 1).trim();
      if (!v || /max-age=0/i.test(sc)) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }
  async req(p, opts = {}) {
    const headers = new Headers(opts.headers || {});
    const c = this.cookieHeader();
    if (c) headers.set('Cookie', c);
    const res = await fetch(`${this.baseUrl}${p}`, { redirect: 'manual', ...opts, headers });
    this.captureCookies(res);
    return res;
  }
  async postJson(p, body, extra = {}) {
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...extra },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
  }
  async postForm(p, fields, extra = {}) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) sp.set(k, String(v));
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...extra },
      body: sp.toString()
    });
  }
}

function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {}
}

async function runCmd(cmd, args, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d.toString(); });
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => resolve({ code, out: out.slice(-1500), err: err.slice(-1500) }));
  });
}

async function main() {
  const repoRoot = path.join(__dirname, '..');
  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  ensureDir(shotDir);

  const report = {
    timestamp: istNow(),
    baseUrl: BASE_URL,
    baselines: {},
    payloadInjections: {},
    renderXssChecks: [],
    csvFormulaChecks: {},
    svgPosterChecks: {},
    hugePayloadChecks: {},
    videoUrlChecks: {},
    numericDateHostileChecks: {},
    idorChecks: [],
    csrfCheck: {},
    passwordChangeChecks: {},
    backupImportResetChecks: {},
    lockoutChecks: {},
    dialogsFired: [],
    server500s: [],
    bugsFound: [],
    consoleErrors: [],
    pageErrors: []
  };

  // 1. Baseline build & wasm test
  const buildRes = await runCmd('npm', ['run', 'build:assets'], repoRoot);
  const wasmRes = await runCmd('npm', ['run', 'wasm:test'], repoRoot);
  report.baselines = {
    buildAssetsExit: buildRes.code,
    wasmTestExit: wasmRes.code,
    wasmSummary: wasmRes.out.split('\n').filter(l => l.includes('test result:')).join(' | ')
  };
  if (buildRes.code !== 0) throw new Error('build:assets failed: ' + buildRes.err);

  // 2. Apply local D1 migrations to isolated persist dir & boot wrangler dev on 8797
  fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
  const wranglerBin = path.join(repoRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
  const migRes = await runCmd(wranglerBin, ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', PERSIST_REL], repoRoot);
  if (migRes.code !== 0) throw new Error('Local D1 migrations failed: ' + migRes.out + migRes.err);

  const server = spawn(
    wranglerBin,
    [
      'dev', '--port', String(PORT), '--local', '--persist-to', PERSIST_REL,
      '--var', `AUTH_SECRET:${LOCAL_AUTH_SECRET}`,
      '--var', `ADMIN_PASSWORD:${LOCAL_ADMIN_PW}`,
      '--var', 'REQUIRE_AUTH:true'
    ],
    { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );
  let serverLogs = '';
  server.stdout.on('data', d => { serverLogs += d.toString(); });
  server.stderr.on('data', d => { serverLogs += d.toString(); });

  let browser = null;
  try {
    await waitForServer(BASE_URL, 45000);

    // Provision 2 local doctors via Admin Portal API
    const admin = new LocalClient(BASE_URL);
    const al = await admin.postForm('/admin/login', { Password: LOCAL_ADMIN_PW });
    if (al.status !== 302 || !String(al.headers.get('location')).includes('/admin/doctors')) {
      throw new Error('Local admin login failed');
    }
    const cA = await (await admin.postJson('/api/admin/doctors', { loginId: DOC_A_ID, password: DOC_A_PW, email: 'loca@example.com' })).json();
    const cB = await (await admin.postJson('/api/admin/doctors', { loginId: DOC_B_ID, password: DOC_B_PW, email: 'locb@example.com' })).json();
    if (!cA.ok || !cB.ok) throw new Error('Failed provisioning local doctors');

    // Onboard Doc A & Doc B
    const docA = new LocalClient(BASE_URL);
    await docA.postForm('/account/login', { UserName: DOC_A_ID, Password: DOC_A_PW });
    await docA.postForm('/onboarding/profile', {
      doctorName: 'Dr. Local Alpha',
      clinicName: 'Alpha Local Dental',
      qualification: 'BDS MDS',
      registrationNo: 'TNDC-99001',
      specialization: 'Endodontics',
      phone: '9876500001',
      email: 'loca@example.com',
      branch1Name: 'RS Puram',
      branch2Name: 'Peelamedu',
      city: 'Coimbatore',
      state: 'Tamil Nadu',
      address: '100 Main St, Coimbatore'
    });

    const docB = new LocalClient(BASE_URL);
    await docB.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW });
    await docB.postForm('/onboarding/profile', {
      doctorName: 'Dr. Local Beta',
      clinicName: 'Beta Isolated Dental',
      qualification: 'BDS',
      registrationNo: 'TNDC-99002',
      specialization: 'General Dentistry',
      phone: '9876500002',
      email: 'locb@example.com',
      branch1Name: 'Gandhipuram',
      city: 'Coimbatore',
      state: 'Tamil Nadu',
      address: '200 Cross Cut Rd'
    });

    // =========================================================================
    // 3. HOSTILE PAYLOAD INJECTIONS ACROSS EVERY FORM (DOC A)
    // =========================================================================
    const trackStatus = (label, res, extra = {}) => {
      if (res.status >= 500) report.server500s.push({ label, status: res.status, ...extra });
      return { status: res.status, ...extra };
    };

    // 3a. Patients with XSS, SQLi, CSV formulas, Unicode
    const ptPayloads = [
      { key: 'xssScript', FirstName: PAYLOADS.xssScript, LastName: PAYLOADS.xssImg, CellPhone: '9111111101', Allergies: PAYLOADS.xssScript },
      { key: 'sqli', FirstName: PAYLOADS.sqli, LastName: "Robert'); DROP TABLE patients;--", CellPhone: '9111111102', Allergies: PAYLOADS.sqli },
      { key: 'csvHyper', FirstName: PAYLOADS.csvHyperlink, LastName: PAYLOADS.csvAt, CellPhone: '9111111103', Allergies: PAYLOADS.csvPlus },
      { key: 'csvMinus', FirstName: PAYLOADS.csvMinus, LastName: PAYLOADS.tamilEmojiArabic, CellPhone: '9111111104', Allergies: PAYLOADS.xssImg }
    ];
    const createdPtIds = [];
    report.payloadInjections.patients = {};
    for (const p of ptPayloads) {
      const r = await docA.postJson('/home/quickaddpatient', { ...p, Location: 'loc-1', Gender: '1' });
      const j = await r.json().catch(() => null);
      const pid = j?.patient?.id || j?.id || null;
      if (pid) createdPtIds.push(String(pid));
      report.payloadInjections.patients[p.key] = trackStatus(`patient:${p.key}`, r, { pid, ok: !!(j && j.ok) });
    }

    // Grab Doc A store to verify patients exist and get real IDs
    const storeA1 = await (await docA.req('/api/local-store')).json();
    const p1Id = createdPtIds[0] || String(storeA1.state.patients[0]?.id || '');
    const p2Id = createdPtIds[1] || String(storeA1.state.patients[1]?.id || p1Id);
    const p3Id = createdPtIds[2] || String(storeA1.state.patients[2]?.id || p1Id);

    // 3b. Patient profile edit, medical conditions, notes
    const rEdit = await docA.postJson('/patient/editpersonalinformationpk', {
      patientId: p1Id,
      firstName: PAYLOADS.xssScript,
      lastName: PAYLOADS.xssImg,
      allergies: `${PAYLOADS.xssImg} ${PAYLOADS.csvAt}`,
      medicalHistory: `${PAYLOADS.sqli} ${PAYLOADS.xssScript}`,
      mobile: '9111111101'
    });
    report.payloadInjections.patientEdit = trackStatus('patientEdit', rEdit);

    const rMed = await docA.postForm('/patient/addpatientmedicalconditionspk', {
      patientId: p1Id,
      condition: PAYLOADS.xssImg,
      notes: PAYLOADS.xssScript
    });
    report.payloadInjections.medCond = trackStatus('medCond', rMed);

    const rNote = await docA.postForm('/patient/savepatientnote', {
      patientId: p1Id,
      note: `${PAYLOADS.xssScript} ${PAYLOADS.xssImg} ${PAYLOADS.sqli} ${PAYLOADS.csvHyperlink}`
    });
    report.payloadInjections.patientNote = trackStatus('patientNote', rNote);

    // 3c. Appointments (XSS/SQLi/CSV + hostile dates/times)
    const todayIst = (() => {
      const d = new Date(Date.now() + 5.5 * 3600 * 1000);
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    })();
    const rAppt1 = await docA.postForm('/calendar/saveevent', {
      PatientId: p1Id, StartDate: todayIst, StartTime: '11:00 AM', Duration: '30', LocationId: 'loc-1',
      Notes: `${PAYLOADS.xssScript} ${PAYLOADS.xssImg} ${PAYLOADS.csvHyperlink}`
    });
    const appt1Json = await rAppt1.json().catch(() => null);
    const appt1Id = appt1Json?.event?.id || appt1Json?.appointment?.id || appt1Json?.id || '';
    report.payloadInjections.apptXss = trackStatus('apptXss', rAppt1, { appt1Id });

    // Hostile dates/times
    const rDate31Feb = await docA.postForm('/calendar/saveevent', { PatientId: p1Id, StartDate: '31/02/2026', StartTime: '10:00 AM', Duration: '30', LocationId: 'loc-1', Notes: '31 Feb test' });
    const rDate1900 = await docA.postForm('/calendar/saveevent', { PatientId: p1Id, StartDate: '01/01/1900', StartTime: '10:00 AM', Duration: '30', LocationId: 'loc-1', Notes: '1900 test' });
    const rDate2100 = await docA.postForm('/calendar/saveevent', { PatientId: p1Id, StartDate: '01/01/2100', StartTime: '10:00 AM', Duration: '30', LocationId: 'loc-1', Notes: '2100 test' });
    const rTime3am = await docA.postForm('/calendar/saveevent', { PatientId: p1Id, StartDate: todayIst, StartTime: '03:00 AM', Duration: '30', LocationId: 'loc-1', Notes: '3 AM test' });
    report.numericDateHostileChecks.dates = {
      feb31: trackStatus('date:31Feb', rDate31Feb, { body: (await rDate31Feb.text()).slice(0, 120) }),
      yr1900: trackStatus('date:1900', rDate1900, { body: (await rDate1900.text()).slice(0, 120) }),
      yr2100: trackStatus('date:2100', rDate2100, { body: (await rDate2100.text()).slice(0, 120) }),
      am3: trackStatus('time:0300AM', rTime3am, { body: (await rTime3am.text()).slice(0, 120) })
    };

    // 3d. Dental consultation: procedures, prescription, conditions, notes
    const rProc = await docA.postForm('/dental/addprocedure', {
      patientId: p1Id, procedure: `${PAYLOADS.xssImg} ${PAYLOADS.csvAt}`, teeth: '16', cost: '1500', notes: PAYLOADS.xssScript
    });
    const rRx = await docA.postForm('/dental/addprescription', {
      patientId: p1Id, drug: `${PAYLOADS.xssScript} Paracetamol`, dosage: PAYLOADS.xssImg, frequency: '1-0-1', duration: '5 days', instructions: `${PAYLOADS.sqli} ${PAYLOADS.csvHyperlink}`
    });
    report.payloadInjections.consultation = {
      proc: trackStatus('dental:proc', rProc),
      rx: trackStatus('dental:rx', rRx)
    };

    // 3e. Billing & hostile money numbers + XSS/CSV descriptions
    const rBillXss = await docA.postForm('/patient/getaddbill', {
      patientId: p1Id,
      description: `${PAYLOADS.csvHyperlink} ${PAYLOADS.xssScript} ${PAYLOADS.xssImg}`,
      total: '1500.50',
      paid: '500',
      paymentMode: 'UPI / GPay'
    });
    const rBillAt = await docA.postForm('/patient/getaddbill', {
      patientId: p3Id,
      description: `${PAYLOADS.csvAt} ${PAYLOADS.sqli}`,
      total: '2000',
      paid: '0',
      paymentMode: 'Cash'
    });
    report.payloadInjections.bills = {
      xssBill: trackStatus('bill:xss', rBillXss),
      atBill: trackStatus('bill:at', rBillAt)
    };

    // Hostile numbers on billing
    const hostileNums = [
      { name: 'zero', total: '0', paid: '0' },
      { name: 'negative', total: '-1', paid: '0' },
      { name: 'tiny0001', total: '0.001', paid: '0' },
      { name: 'huge99B', total: '99999999999', paid: '0' },
      { name: 'sci1e5', total: '1e5', paid: '0' },
      { name: 'comma1000', total: '1,000.50', paid: '0' },
      { name: 'alphaAbc', total: 'abc', paid: '0' },
      { name: 'overpay', total: '100', paid: '150' }
    ];
    report.numericDateHostileChecks.billing = {};
    for (const hn of hostileNums) {
      const r = await docA.postForm('/patient/getaddbill', {
        patientId: p2Id, description: `Hostile num ${hn.name}`, total: hn.total, paid: hn.paid, paymentMode: 'Cash'
      });
      report.numericDateHostileChecks.billing[hn.name] = trackStatus(`bill:${hn.name}`, r, { body: (await r.text()).slice(0, 150) });
    }

    // 3f. Files & Reports with <script> filename
    const rFile = await docA.postForm('/patient/addpatientfile', {
      patientId: p1Id,
      title: `${PAYLOADS.xssImg} X-Ray`,
      fileName: PAYLOADS.xssFilename,
      notes: `${PAYLOADS.csvHyperlink} ${PAYLOADS.xssScript}`
    });
    report.payloadInjections.fileXss = trackStatus('file:xss', rFile);

    // 3g. Lab Order with XSS/SQLi/CSV
    const rLab = await docA.postJson('/lab/addlaborder', {
      patientId: p1Id,
      patientName: PAYLOADS.xssScript,
      labName: `${PAYLOADS.csvHyperlink} ${PAYLOADS.xssImg}`,
      workType: `${PAYLOADS.sqli} Zirconia Crown`,
      shade: 'A2',
      notes: PAYLOADS.xssScript
    });
    report.payloadInjections.labXss = trackStatus('lab:xss', rLab);

    // 3h. Video Embed URL validation (javascript:, data:, evil.com, valid YouTube & Vimeo)
    const vidTests = [
      { key: 'jsLink', title: PAYLOADS.xssScript, url: PAYLOADS.jsLink, expectReject: true },
      { key: 'dataHtml', title: 'Data URL', url: 'data:text/html,<script>alert(1)</script>', expectReject: true },
      { key: 'evilDomain', title: 'Evil Site', url: 'https://evil.example.com/video.mp4', expectReject: true },
      { key: 'httpYoutube', title: 'HTTP YouTube', url: 'http://www.youtube.com/watch?v=dQw4w9WgXcQ', expectReject: true },
      { key: 'validYoutube', title: `${PAYLOADS.xssImg} Valid YT`, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', expectReject: false },
      { key: 'validVimeo', title: 'Valid Vimeo', url: 'https://vimeo.com/123456789', expectReject: false }
    ];
    for (const vt of vidTests) {
      const r = await docA.postJson('/home/videos/save', {
        title: vt.title, category: 'General', url: vt.url, embedUrl: vt.url, description: PAYLOADS.xssScript
      });
      const txt = await r.text();
      report.videoUrlChecks[vt.key] = { ...trackStatus(`video:${vt.key}`, r), expectReject: vt.expectReject, body: txt.slice(0, 160) };
    }

    // 3i. Support note & Expenses & Inventory with XSS
    const rSup = await docA.postJson('/home/submitsupport', {
      subject: PAYLOADS.xssImg, message: `${PAYLOADS.xssScript} ${PAYLOADS.sqli}`
    });
    const rExp = await docA.postJson('/expense/add', {
      title: `${PAYLOADS.csvHyperlink} ${PAYLOADS.xssImg}`, category: 'Supplies', amount: '250', notes: PAYLOADS.xssScript
    });
    report.payloadInjections.support = trackStatus('support:xss', rSup);
    report.payloadInjections.expense = trackStatus('expense:xss', rExp);

    // 3j. > 512 KB text payload tests (patient note, support message, patient name, bill description)
    const rHugeNote = await docA.postForm('/patient/savepatientnote', { patientId: p1Id, note: PAYLOADS.huge512kb });
    const rHugeSupport = await docA.postJson('/home/submitsupport', { subject: 'Huge test', message: PAYLOADS.huge512kb });
    const rHugePatient = await docA.postJson('/home/quickaddpatient', {
      FirstName: PAYLOADS.huge512kb, CellPhone: '9111111199', Location: 'loc-1', Gender: '1'
    });
    report.hugePayloadChecks = {
      note530kb: trackStatus('huge:note', rHugeNote, { body: (await rHugeNote.text()).slice(0, 150) }),
      support530kb: trackStatus('huge:support', rHugeSupport, { body: (await rHugeSupport.text()).slice(0, 150) }),
      patient530kb: trackStatus('huge:patient', rHugePatient, { body: (await rHugePatient.text()).slice(0, 150) })
    };

    // 3k. Doctor Profile with XSS -> check SVG Posters (/social/image) & Print Preview!
    const rProfXss = await docA.postJson('/api/profile/update', {
      doctorName: `Dr. Alpha ${PAYLOADS.xssImg}`,
      clinicName: `Alpha Clinic ${PAYLOADS.xssScript}`,
      qualification: 'BDS MDS',
      registrationNo: 'TNDC-99001',
      phone: '9876500001',
      address: `${PAYLOADS.xssImg} Coimbatore`,
      branches: ['RS Puram', 'Peelamedu']
    });
    report.payloadInjections.profileXss = trackStatus('profile:xss', rProfXss, { body: (await rProfXss.text()).slice(0, 150) });

    // Inspect raw SVG from /social/image for unescaped script/onerror!
    const svgRes = await docA.req('/social/image?id=1');
    const svgBody = await svgRes.text();
    const rawScriptInSvg = /<script\b/i.test(svgBody);
    const rawOnerrorInSvg = /<img[^>]+onerror/i.test(svgBody);
    report.svgPosterChecks = {
      status: svgRes.status,
      contentType: svgRes.headers.get('content-type'),
      len: svgBody.length,
      rawScriptInSvg,
      rawOnerrorInSvg,
      escapedScriptPresent: svgBody.includes('&lt;script&gt;') || !svgBody.includes('<script>')
    };

    // 3l. CSV Formula Neutralization across ALL report modules!
    for (const mod of ['patient', 'appointment', 'billing', 'lab']) {
      const csvRes = await docA.req(`/report/export.csv?module=${mod}`);
      const csvText = await csvRes.text();
      // Parse CSV lines and inspect any cell starting with unescaped =, +, -, @ (ignoring quoted negative numbers? Wait: spec says cells beginning with = + - @ must open as plain text!)
      const lines = csvText.split(/\r?\n/).filter(Boolean);
      const dangerousCells = [];
      for (let li = 1; li < lines.length; li++) {
        // Simple CSV split respecting quotes
        const cells = [];
        let cur = '', inQ = false;
        for (let ci = 0; ci < lines[li].length; ci++) {
          const ch = lines[li][ci];
          if (ch === '"' && lines[li][ci + 1] === '"') { cur += '"'; ci++; }
          else if (ch === '"') inQ = !inQ;
          else if (ch === ',' && !inQ) { cells.push(cur); cur = ''; }
          else cur += ch;
        }
        cells.push(cur);
        for (const cell of cells) {
          if (/^[=+@-]/.test(cell) && !/^-?\d+(\.\d+)?$/.test(cell)) {
            dangerousCells.push({ line: li, cell: cell.slice(0, 80) });
          }
        }
      }
      report.csvFormulaChecks[mod] = {
        status: csvRes.status,
        rows: lines.length,
        dangerousUnescapedCells: dangerousCells,
        sampleLines: lines.slice(0, 5).map(l => l.slice(0, 140))
      };
    }

    // 3m. Browser render check across EVERY page on Doc A — verify 0 dialogs & 0 injected <img onerror> / <script>!
    const launched = await launchBrowser();
    browser = launched.browser;
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageA = await ctxA.newPage();
    const telA = attachTelemetry(pageA, BASE_URL);
    pageA.on('dialog', async (dlg) => {
      report.dialogsFired.push({ url: pageA.url(), type: dlg.type(), message: dlg.message() });
      await dlg.dismiss().catch(() => {});
    });

    await loginDoctor(pageA, BASE_URL, DOC_A_ID, DOC_A_PW);
    const pagesToAudit = [
      '/home/index',
      '/home/search',
      '/calendar/index',
      '/home/appointmentlist',
      `/patient/detail?patientid=${p1Id}`,
      `/dental/consultation?patientid=${p1Id}`,
      `/dental/previewandprint?patientId=${p1Id}`,
      '/lab/laboratory',
      '/report/reports',
      '/patientconnect/index',
      '/social/index',
      '/home/videos',
      '/home/support',
      '/home/profile',
      '/home/profileview',
      '/home/expenses'
    ];
    for (const rt of pagesToAudit) {
      const resp = await pageA.goto(`${BASE_URL}${rt}`, { waitUntil: 'networkidle' });
      await pageA.waitForTimeout(300);
      const domXss = await pageA.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img[onerror]')).map(i => i.outerHTML);
        return { injectedOnerrorImgs: imgs.length, statusOk: !/ReferenceError|TypeError|SyntaxError|SQLITE_/i.test(document.body?.innerText || '') };
      });
      if (resp && resp.status() >= 500) report.server500s.push({ label: `page:${rt}`, status: resp.status() });
      report.renderXssChecks.push({ route: rt, status: resp ? resp.status() : 0, ...domXss });
    }
    // Open Billing & Files modals on P1 detail to verify modal XSS escaping too!
    await pageA.goto(`${BASE_URL}/patient/detail?patientid=${p1Id}`, { waitUntil: 'networkidle' });
    for (const label of ['Add Bill', 'Files']) {
      const clicked = await pageA.evaluate((lbl) => {
        const b = Array.from(document.querySelectorAll('button, a')).find(el => (el.innerText || '').toLowerCase().includes(lbl.toLowerCase()));
        if (b) { b.click(); return true; }
        return false;
      }, label);
      if (clicked) {
        await pageA.waitForTimeout(500);
        const modalImgs = await pageA.evaluate(() => document.querySelectorAll('img[onerror]').length);
        report.renderXssChecks.push({ route: `patient_detail_modal:${label}`, status: 200, injectedOnerrorImgs: modalImgs, statusOk: true });
        await pageA.keyboard.press('Escape');
        await pageA.waitForTimeout(200);
      }
    }
    await pageA.screenshot({ path: path.join(shotDir, 'phase10a-xss-rendered-safe.png'), fullPage: false });

    // Check Backup JSON for secrets / passwordHash leaks
    const backupA = await (await docA.req('/api/local-store')).text();
    const secretLeak = /passwordHash|password_hash|AUTH_SECRET|LocAdmin10A|LocDocA/i.test(backupA);
    report.payloadInjections.backupSecretLeak = secretLeak;

    report.consoleErrors.push(...telA.consoleErrors);
    report.pageErrors.push(...telA.pageErrors);
    await ctxA.close();

    // =========================================================================
    // 5. LOCAL CROSS-DOCTOR IDOR & CSRF AUDIT
    // =========================================================================
    const storeA2 = await (await docA.req('/api/local-store')).json();
    const docABillId = Object.values(storeA2.state.patientBills || {}).flat()[0]?.id || '';
    const docAPayId = Object.values(storeA2.state.patientBills || {}).flat()[0]?.payments?.[0]?.id || '';
    const docALabId = (storeA2.state.labOrders || [])[0]?.id || '';

    const idorTargets = [
      { method: 'GET', path: `/patient/detail?patientid=${p1Id}`, name: 'patient_detail' },
      { method: 'GET', path: `/dental/consultation?patientid=${p1Id}`, name: 'dental_consultation' },
      { method: 'GET', path: `/patient/patientcommunication?PatientID=${p1Id}`, name: 'patient_comm' },
      { method: 'GET', path: `/patient/getaddbill?patientId=${p1Id}`, name: 'patient_getaddbill' },
      { method: 'GET', path: `/patient/getpatientinformation?patientId=${p1Id}`, name: 'patient_info_api' },
      { method: 'GET', path: `/dental/previewandprint?patientId=${p1Id}`, name: 'dental_preview' },
      { method: 'GET', path: '/api/patients', name: 'api_patients' },
      { method: 'GET', path: '/api/dashboard/kpis', name: 'api_kpis' },
      { method: 'GET', path: '/api/local-store', name: 'api_local_store' },
      { method: 'GET', path: '/api/admin/doctors', name: 'api_admin_doctors' },
      { method: 'POST', path: '/patient/deactivate', body: { id: p1Id }, name: 'idor_deactivate_pt' },
      { method: 'POST', path: '/patient/delete', body: { id: p1Id }, name: 'idor_delete_pt' },
      { method: 'POST', path: '/patient/voidbill', body: { billId: docABillId, reason: 'IDOR' }, name: 'idor_void_bill' },
      { method: 'POST', path: '/patient/addpayment', body: { billId: docABillId, amount: 10, mode: 'Cash' }, name: 'idor_add_pay' },
      { method: 'POST', path: '/patient/deletepayment', body: { paymentId: docAPayId }, name: 'idor_del_pay' },
      { method: 'POST', path: '/home/appointmentstatus', body: { id: appt1Id, status: 'Cancelled' }, name: 'idor_appt_status' },
      { method: 'POST', path: '/lab/deletelaborder', body: { id: docALabId }, name: 'idor_del_lab' }
    ];

    const anon = new LocalClient(BASE_URL);
    for (const t of idorTargets) {
      const rB = t.method === 'GET' ? await docB.req(t.path) : await docB.postJson(t.path, t.body || {});
      const txtB = await rB.text();
      const leakedA = txtB.includes('9111111101') || txtB.includes('TNDC-99001') || (t.name.startsWith('api_patients') && txtB.includes(p1Id));

      const rAnon = t.method === 'GET' ? await anon.req(t.path) : await anon.postJson(t.path, t.body || {});
      const anonBlocked = [302, 401, 403, 404].includes(rAnon.status);

      report.idorChecks.push({
        name: t.name,
        method: t.method,
        docBStatus: rB.status,
        leakedDocAData: leakedA,
        anonStatus: rAnon.status,
        anonBlocked
      });
    }

    // Verify Doc A bill & patient were NOT modified by Doc B's IDOR POSTs!
    const storeAAfterIdor = await (await docA.req('/api/local-store')).json();
    const ptAStillActive = (storeAAfterIdor.state.patients || []).some(p => String(p.id) === p1Id && p.active !== false);
    const billAStillNotVoided = Object.values(storeAAfterIdor.state.patientBills || {}).flat().some(b => b.id === docABillId && String(b.status || '').toLowerCase() !== 'voided');
    report.idorChecks.push({ name: 'post_idor_integrity', ptAStillActive, billAStillNotVoided });

    // Cross-origin CSRF check
    const csrfRes = await docB.postJson('/home/quickaddpatient', { FirstName: 'CSRF Test', CellPhone: '9888888888' }, { Origin: 'https://evil.attacker.example' });
    report.csrfCheck = { status: csrfRes.status, blocked403: csrfRes.status === 403 };

    // =========================================================================
    // 6. LOCAL SELF-SERVICE PASSWORD CHANGE + 2ND SESSION REVOCATION (DOC B)
    // =========================================================================
    const ctxB1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctxB2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageB1 = await ctxB1.newPage();
    const pageB2 = await ctxB2.newPage();

    await loginDoctor(pageB1, BASE_URL, DOC_B_ID, DOC_B_PW);
    await loginDoctor(pageB2, BASE_URL, DOC_B_ID, DOC_B_PW);
    await pageB2.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });

    // Validation tests via API & UI on /home/profile
    await pageB1.goto(`${BASE_URL}/home/profile`, { waitUntil: 'networkidle' });
    const pwWrongCurr = await pageB1.evaluate(async () => {
      const r = await fetch('/api/profile/password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: 'WrongCurrent#1', newPassword: 'ValidNew#2026', confirmPassword: 'ValidNew#2026' })
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    });
    const pwShort = await pageB1.evaluate(async (curr) => {
      const r = await fetch('/api/profile/password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: curr, newPassword: 'short', confirmPassword: 'short' })
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    }, DOC_B_PW);
    const pwMismatch = await pageB1.evaluate(async (curr) => {
      const r = await fetch('/api/profile/password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: curr, newPassword: 'ValidNew1#2026', confirmPassword: 'ValidNew2#2026' })
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    }, DOC_B_PW);

    // Valid password change via UI form #doctorPasswordForm!
    await pageB1.fill('#doctorPasswordForm input[name="currentPassword"]', DOC_B_PW);
    await pageB1.fill('#doctorPasswordForm input[name="newPassword"]', DOC_B_PW_NEW);
    await pageB1.fill('#doctorPasswordForm input[name="confirmPassword"]', DOC_B_PW_NEW);
    const [pwOkResp] = await Promise.all([
      pageB1.waitForResponse(r => r.url().includes('/api/profile/password')),
      pageB1.click('#doctorPasswordForm button[type="submit"]')
    ]);
    await pageB1.waitForTimeout(300);
    const pwAlertText = (await pageB1.locator('#pwSaveAlert').textContent().catch(() => '')).trim();

    // Check Session 2 (pageB2) is IMMEDIATELY revoked on next API call and navigation!
    const sess2ApiStatus = await pageB2.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.status));
    await pageB2.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });
    const sess2RedirectUrl = pageB2.url();

    // Check Session 1 (pageB1) stays signed in!
    const sess1ApiStatus = await pageB1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.status));

    // Verify old password refused, new password accepted, then change back!
    const testOld = new LocalClient(BASE_URL);
    const oldRes = await testOld.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW });
    const testNew = new LocalClient(BASE_URL);
    const newRes = await testNew.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW_NEW });

    // Change back to DOC_B_PW
    await pageB1.fill('#doctorPasswordForm input[name="currentPassword"]', DOC_B_PW_NEW);
    await pageB1.fill('#doctorPasswordForm input[name="newPassword"]', DOC_B_PW);
    await pageB1.fill('#doctorPasswordForm input[name="confirmPassword"]', DOC_B_PW);
    await Promise.all([
      pageB1.waitForResponse(r => r.url().includes('/api/profile/password')),
      pageB1.click('#doctorPasswordForm button[type="submit"]')
    ]);
    await pageB1.waitForTimeout(300);
    const testBack = new LocalClient(BASE_URL);
    const backRes = await testBack.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW });

    report.passwordChangeChecks = {
      pwWrongCurr,
      pwShort,
      pwMismatch,
      uiChangeStatus: pwOkResp.status(),
      pwAlertText,
      sess2RevokedApi401: sess2ApiStatus === 401,
      sess2RevokedRedirectToLogin: sess2RedirectUrl.includes('/account/login'),
      sess1KeptAlive200: sess1ApiStatus === 200,
      oldPwRejected: oldRes.headers.get('location') === '/account/login',
      newPwAccepted: String(newRes.headers.get('location')).includes('/home/index'),
      changedBackAccepted: String(backRes.headers.get('location')).includes('/home/index')
    };
    await ctxB2.close();

    // =========================================================================
    // 7. LOCAL BACKUP EXPORT / IMPORT ROUND-TRIP + INVALID IMPORTS + RESET ALL (DOC B)
    // =========================================================================
    // Seed 1 patient + 1 invoice + payment on Doc B first
    await testBack.postJson('/home/quickaddpatient', { FirstName: 'FT BackupBase', LastName: 'One', CellPhone: '9222222201', Location: 'loc-1', Gender: '1' });
    const bStore1 = await (await testBack.req('/api/local-store')).json();
    const bPt1Id = String(bStore1.state.patients[0].id);
    await testBack.postForm('/patient/getaddbill', { patientId: bPt1Id, description: 'Backup Base Bill', total: '1000', paid: '400', paymentMode: 'UPI / GPay' });

    // Export backup snapshot!
    const exportedRes = await testBack.req('/api/local-store');
    const exportedJson = await exportedRes.json();
    const exportedText = JSON.stringify(exportedJson);
    const exportHasSecrets = /passwordHash|password_hash|AUTH_SECRET/i.test(exportedText);

    // Add a 2nd patient & payment AFTER export
    await testBack.postJson('/home/quickaddpatient', { FirstName: 'FT AfterExport', LastName: 'Two', CellPhone: '9222222202', Location: 'loc-1', Gender: '2' });
    const bStore2 = await (await testBack.req('/api/local-store')).json();
    const bPt2Id = String(bStore2.state.patients.find(p => p.firstName === 'FT AfterExport').id);
    await testBack.postForm('/patient/getaddbill', { patientId: bPt2Id, description: 'After Export Bill', total: '3000', paid: '1000', paymentMode: 'Cash' });
    const kpisBeforeImport = await (await testBack.req('/api/dashboard/kpis')).json();

    // Test INVALID imports (must reject cleanly and NOT damage existing 2 patients!)
    const invNotJson = await testBack.postJson('/api/local-store/import', 'not valid json {{{');
    const invWrongStruct = await testBack.postJson('/api/local-store/import', { foo: 'bar', random: 123 });
    const invEmpty = await testBack.postJson('/api/local-store/import', '');
    const invProto = await testBack.postJson('/api/local-store/import', '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"foo":"bar"}');
    // > 5 MB JSON payload
    const bigPayload = JSON.stringify({ state: { patients: [], junk: 'X'.repeat(5.5 * 1024 * 1024) } });
    const invOver5Mb = await testBack.postJson('/api/local-store/import', bigPayload);
    const kpisAfterInvalids = await (await testBack.req('/api/dashboard/kpis')).json();

    // Also test wrong extension (.txt) via UI on /home/profileview
    await pageB1.goto(`${BASE_URL}/home/profileview`, { waitUntil: 'networkidle' });
    const tmpTxt = path.join(DEFAULT_REPORT_DIR, 'results', 'tmp_invalid_backup.txt');
    fs.writeFileSync(tmpTxt, 'not a json backup file', 'utf8');
    await pageB1.setInputFiles('#importBackupInput', tmpTxt);
    await pageB1.waitForTimeout(500);
    const uiWrongExtFeedback = (await pageB1.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    fs.rmSync(tmpTxt, { force: true });

    // Now import VALID backup via UI on /home/profileview!
    const tmpGood = path.join(DEFAULT_REPORT_DIR, 'results', 'tmp_valid_backup.json');
    fs.writeFileSync(tmpGood, exportedText, 'utf8');
    const [impResp] = await Promise.all([
      pageB1.waitForResponse(r => r.url().includes('/api/local-store/import')),
      pageB1.setInputFiles('#importBackupInput', tmpGood)
    ]);
    await pageB1.waitForTimeout(600);
    const uiValidImportFeedback = (await pageB1.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    fs.rmSync(tmpGood, { force: true });

    const kpisAfterValidImport = await (await testBack.req('/api/dashboard/kpis')).json();

    // Now test RESET ALL DATA on Doc B!
    const resetRes = await testBack.postJson('/api/local-store/clear-patients', {});
    const kpisAfterClear = await (await testBack.req('/api/dashboard/kpis')).json();
    const resetAllRes = await testBack.postJson('/api/local-store/reset', {});
    const kpisAfterReset = await (await testBack.req('/api/dashboard/kpis')).json();

    // Verify Doc A's data is 100% UNTOUCHED after Doc B reset!
    const kpisDocAAfterDocBReset = await (await docA.req('/api/dashboard/kpis')).json();

    report.backupImportResetChecks = {
      exportHasSecrets,
      kpisBeforeImport: kpisBeforeImport.kpis,
      invalids: {
        notJson: { status: invNotJson.status, body: (await invNotJson.text()).slice(0, 120) },
        wrongStruct: { status: invWrongStruct.status, body: (await invWrongStruct.text()).slice(0, 120) },
        empty: { status: invEmpty.status, body: (await invEmpty.text()).slice(0, 120) },
        protoPollution: { status: invProto.status, body: (await invProto.text()).slice(0, 120) },
        over5Mb: { status: invOver5Mb.status, body: (await invOver5Mb.text()).slice(0, 120) },
        uiWrongExtFeedback
      },
      dataUndamagedAfterInvalids: kpisAfterInvalids.kpis?.activePatients === 2 && kpisAfterInvalids.kpis?.totalCollected === 1400,
      validImport: {
        status: impResp.status(),
        uiFeedback: uiValidImportFeedback,
        kpisAfter: kpisAfterValidImport.kpis,
        restoredExactBaseState: kpisAfterValidImport.kpis?.activePatients === 1 && kpisAfterValidImport.kpis?.totalCollected === 400 && kpisAfterValidImport.kpis?.totalPending === 600
      },
      clearPatientsStatus: resetRes.status,
      kpisAfterClear: kpisAfterClear.kpis,
      resetAllStatus: resetAllRes.status,
      kpisAfterReset: kpisAfterReset.kpis,
      docAUntouched: kpisDocAAfterDocBReset.kpis?.activePatients >= 4
    };
    await ctxB1.close();

    // =========================================================================
    // 4. 8-WRONG-PASSWORD LOCKOUT TEST (RUN LAST SO LOCAL IP LOCK DOESN'T INTERFERE)
    // =========================================================================
    const lockCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const lockPage = await lockCtx.newPage();
    const attemptLogs = [];

    // First check unknown ID message for comparison
    await lockPage.goto(`${BASE_URL}/account/login`, { waitUntil: 'networkidle' });
    await lockPage.fill('#UserName', 'DG-NONEXIST99');
    await lockPage.fill('#Password', 'WrongLock#00');
    await Promise.all([
      lockPage.waitForNavigation({ waitUntil: 'networkidle' }),
      lockPage.click('button[type="submit"]')
    ]);
    const unknownIdMsg = (await lockPage.locator('#loginErrorBanner').textContent().catch(() => '')).trim();

    for (let i = 1; i <= 8; i++) {
      await lockPage.fill('#UserName', DOC_B_ID);
      await lockPage.fill('#Password', `WrongLockAttempt#${i}`);
      await Promise.all([
        lockPage.waitForNavigation({ waitUntil: 'networkidle' }),
        lockPage.click('button[type="submit"]')
      ]);
      const msg = (await lockPage.locator('#loginErrorBanner').textContent().catch(() => '')).trim();
      attemptLogs.push({ attempt: i, url: lockPage.url(), msg });
    }
    await lockPage.screenshot({ path: path.join(shotDir, 'phase10a-lockout-banner.png'), fullPage: false });

    // Now try the CORRECT password while locked — MUST BE REFUSED!
    await lockPage.fill('#UserName', DOC_B_ID);
    await lockPage.fill('#Password', DOC_B_PW);
    await Promise.all([
      lockPage.waitForNavigation({ waitUntil: 'networkidle' }),
      lockPage.click('button[type="submit"]')
    ]);
    const correctWhileLockedUrl = lockPage.url();
    const correctWhileLockedMsg = (await lockPage.locator('#loginErrorBanner').textContent().catch(() => '')).trim();

    report.lockoutChecks = {
      unknownIdMsg,
      firstAttemptMsgMatchesUnknown: attemptLogs[0]?.msg === unknownIdMsg,
      attemptLogs,
      lockedAfter8: attemptLogs.some(a => /too many|wait 15 minutes|locked/i.test(a.msg)) || /too many|wait 15 minutes|locked/i.test(correctWhileLockedMsg),
      correctPasswordRefusedWhileLocked: correctWhileLockedUrl.includes('/account/login') && /too many|wait 15 minutes|locked/i.test(correctWhileLockedMsg),
      correctWhileLockedUrl,
      correctWhileLockedMsg
    };
    await lockCtx.close();

  } finally {
    if (browser) await browser.close().catch(() => {});
    killProc(server);
    await wait(800);
    fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase10a_local_security.json'), report);
  console.log('PHASE 10A SUMMARY:', JSON.stringify({
    baselines: report.baselines,
    dialogsFired: report.dialogsFired,
    server500s: report.server500s,
    svgPosterChecks: report.svgPosterChecks,
    csvFormulaChecks: Object.fromEntries(Object.entries(report.csvFormulaChecks).map(([k, v]) => [k, { status: v.status, rows: v.rows, dangerousCount: v.dangerousUnescapedCells.length, dangerous: v.dangerousUnescapedCells }])),
    hugePayloadChecks: report.hugePayloadChecks,
    videoUrlChecks: report.videoUrlChecks,
    numericDateHostileChecks: report.numericDateHostileChecks,
    idorLeaks: report.idorChecks.filter(x => x.leakedDocAData || x.anonBlocked === false || x.ptAStillActive === false || x.billAStillNotVoided === false),
    csrfCheck: report.csrfCheck,
    passwordChangeChecks: report.passwordChangeChecks,
    backupImportResetChecks: report.backupImportResetChecks,
    lockoutChecks: {
      firstAttemptMsgMatchesUnknown: report.lockoutChecks.firstAttemptMsgMatchesUnknown,
      lockedAfter8: report.lockoutChecks.lockedAfter8,
      correctPasswordRefusedWhileLocked: report.lockoutChecks.correctPasswordRefusedWhileLocked,
      correctWhileLockedMsg: report.lockoutChecks.correctWhileLockedMsg,
      attempt8Msg: report.lockoutChecks.attemptLogs?.[7]?.msg
    },
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
