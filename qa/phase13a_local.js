/**
 * Phase 13A — Local Security, Hostile Inputs, Lockout, Isolation, Password & Backup Audit
 * Runs strictly against an isolated local Wrangler dev server on port 8795
 * with --persist-to .wrangler/state-qa13a (migrations 0001-0007).
 * NEVER targets live BASE_URL. Uses synthetic local-only passwords.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  istNow,
  launchBrowser,
  attachTelemetry,
  loginDoctor,
  ensureDir,
  writeJson
} = require('./lib');

const PORT = 8795;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PERSIST_REL = '.wrangler/state-qa13a';
const PERSIST_ABS = path.join(__dirname, '..', PERSIST_REL);
const REPORT_DIR = process.env.REPORT_FOLDER || 'C:\\Users\\Abish\\Desktop\\Dentagram-QA-Full';

const LOCAL_ADMIN_PW = 'LocAdmin13A#2026!';
const LOCAL_AUTH_SECRET = 'dentagram-phase13a-local-secret-key-min-32-chars';
const DOC_A_ID = 'DG-L13A';
const DOC_A_PW = 'LocDocA13A#2026!';
const DOC_B_ID = 'DG-L13B';
const DOC_B_PW = 'LocDocB13A#2026!';
const DOC_B_PW_NEW = 'LocDocBNew13A#2026!';

const PAYLOADS = {
  xssScript: '<script>alert(1)</script>',
  xssEvent: '" onmouseover="alert(1)" <svg onload=alert(1)>',
  xssImg: '"><img src=x onerror=alert(1)>',
  attrQuote: '" autofocus onfocus="alert(1)" \' onfocus=\'alert(1)\'',
  sqli: "' OR '1'='1; DROP TABLE patients;--",
  csvHyper: '=HYPERLINK("http://example.com","click")',
  csvPlus: "+cmd|' /C calc'!A0",
  csvMinus: "-2+3+cmd|' /C calc'!A0",
  csvAt: '@SUM(1+1)',
  jsUrl: 'javascript:alert(1)',
  dataUrl: 'data:text/html,<script>alert(1)</script>',
  vbUrl: 'vbscript:msgbox(1)',
  tmplTokens: '{{7*7}} ${7*7} <%= 7*7 %>',
  pathTravFile: '../../etc/passwd',
  winTravFile: '..\\..\\win.ini',
  markupFile: '<script>alert(1)</script>.png',
  huge530kb: 'A'.repeat(530 * 1024),
  safeSet: 'அருண் குமார் 🦷 أحمد & "Quotes"'
};

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForServer(url, timeoutMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`${url}/account/login`, { redirect: 'manual' });
      if (r.status === 200) return;
    } catch {}
    await wait(400);
  }
  throw new Error(`Local wrangler dev on ${PORT} did not start in time`);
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
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { out += d.toString(); });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('close', (code) => resolve({ code, out: out.slice(-2000), err: err.slice(-2000) }));
  });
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

function parseCsvLine(line) {
  const cells = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
    else if (ch === '"') inQ = !inQ;
    else if (ch === ',' && !inQ) { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}

async function main() {
  const repoRoot = path.join(__dirname, '..');
  const shotDir = path.join(REPORT_DIR, 'screenshots');
  ensureDir(shotDir);
  ensureDir(path.join(REPORT_DIR, 'results'));

  const report = {
    timestamp: istNow(),
    baseUrl: BASE_URL,
    persistDir: PERSIST_REL,
    migrationsApplied: [],
    hostileInputs: {},
    numericDateHostileChecks: {},
    videoUrlChecks: {},
    hugeBodyChecks: {},
    filenameSanitizationChecks: {},
    svgPosterChecks: {},
    csvFormulaChecks: {},
    renderXssChecks: [],
    backupSecretLeak: null,
    idorChecks: [],
    csrfCheck: {},
    passwordChangeChecks: {},
    backupImportResetChecks: {},
    lockoutChecks: {},
    dialogsFired: [],
    server500s: [],
    consoleErrors: [],
    pageErrors: [],
    bugsDetected: []
  };

  // Fresh isolated D1 state & apply migrations 0001-0007
  fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
  const wranglerBin = path.join(repoRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
  const migRes = await runCmd(
    wranglerBin,
    ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', PERSIST_REL],
    repoRoot
  );
  if (migRes.code !== 0) {
    throw new Error(`D1 migrations failed: ${migRes.out}\n${migRes.err}`);
  }
  report.migrationsApplied = (migRes.out.match(/000\d_[^\s│]+/g) || []);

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
  server.stdout.on('data', (d) => { serverLogs += d.toString().slice(-4000); });
  server.stderr.on('data', (d) => { serverLogs += d.toString().slice(-4000); });

  let browser = null;
  try {
    await waitForServer(BASE_URL, 45000);

    // Provision Doc A & Doc B via Admin Portal
    const admin = new LocalClient(BASE_URL);
    const al = await admin.postForm('/admin/login', { Password: LOCAL_ADMIN_PW });
    if (al.status !== 302 || !String(al.headers.get('location')).includes('/admin/doctors')) {
      throw new Error(`Local admin login failed: status=${al.status}`);
    }
    const cA = await (await admin.postJson('/api/admin/doctors', { loginId: DOC_A_ID, password: DOC_A_PW, email: 'l13a@example.com' })).json();
    const cB = await (await admin.postJson('/api/admin/doctors', { loginId: DOC_B_ID, password: DOC_B_PW, email: 'l13b@example.com' })).json();
    if (!cA.ok || !cB.ok) throw new Error('Failed provisioning local doctors A & B');

    const docA = new LocalClient(BASE_URL);
    await docA.postForm('/account/login', { UserName: DOC_A_ID, Password: DOC_A_PW });
    await docA.postForm('/onboarding/profile', {
      doctorName: 'Dr. Local Alpha13A',
      clinicName: 'Alpha13A Dental',
      qualification: 'BDS MDS',
      registrationNo: 'TNDC-13A01',
      specialization: 'Endodontics',
      phone: '9876513001',
      email: 'l13a@example.com',
      branch1Name: 'RS Puram',
      branch2Name: 'Peelamedu',
      city: 'Coimbatore',
      state: 'Tamil Nadu',
      address: '100 Main St'
    });

    const docB = new LocalClient(BASE_URL);
    await docB.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW });
    await docB.postForm('/onboarding/profile', {
      doctorName: 'Dr. Local Beta13B',
      clinicName: 'Beta13B Dental',
      qualification: 'BDS',
      registrationNo: 'TNDC-13B02',
      specialization: 'General Dentistry',
      phone: '9876513002',
      email: 'l13b@example.com',
      branch1Name: 'Gandhipuram',
      city: 'Coimbatore',
      state: 'Tamil Nadu',
      address: '200 Cross Cut Rd'
    });

    const track = (label, res, extra = {}) => {
      if (res.status >= 500) report.server500s.push({ label, status: res.status, ...extra });
      return { status: res.status, ...extra };
    };

    // =========================================================================
    // 1. HOSTILE INPUTS + SAFE SET ON ALL FORMS
    // =========================================================================
    const ptPayloads = [
      { key: 'xssScript', FirstName: PAYLOADS.xssScript, LastName: PAYLOADS.xssImg, CellPhone: '9111113001', Allergies: PAYLOADS.xssEvent },
      { key: 'attrQuote', FirstName: PAYLOADS.attrQuote, LastName: PAYLOADS.tmplTokens, CellPhone: '9111113002', Allergies: PAYLOADS.attrQuote },
      { key: 'sqli', FirstName: PAYLOADS.sqli, LastName: "Robert'); DROP TABLE patients;--", CellPhone: '9111113003', Allergies: PAYLOADS.sqli },
      { key: 'csvHyperPlus', FirstName: PAYLOADS.csvHyper, LastName: PAYLOADS.csvPlus, CellPhone: '9111113004', Allergies: PAYLOADS.csvAt },
      { key: 'csvMinusSafe', FirstName: PAYLOADS.csvMinus, LastName: PAYLOADS.safeSet, CellPhone: '9111113005', Allergies: PAYLOADS.safeSet }
    ];
    report.hostileInputs.patients = {};
    const createdPtIds = [];
    for (const p of ptPayloads) {
      const r = await docA.postJson('/home/quickaddpatient', { ...p, Location: 'loc-1', Gender: '1' });
      const j = await r.json().catch(() => null);
      const pid = (typeof j === 'string' || typeof j === 'number') ? String(j) : (j?.patient?.id || j?.id || null);
      if (pid) createdPtIds.push(String(pid));
      report.hostileInputs.patients[p.key] = track(`patient:${p.key}`, r, { pid, ok: Boolean(pid) });
    }

    const storeA1 = await (await docA.req('/api/local-store')).json();
    const p1Id = createdPtIds[0] || String(storeA1.state.patients[0]?.id || '');
    const p2Id = createdPtIds[1] || String(storeA1.state.patients[1]?.id || p1Id);
    const p3Id = createdPtIds[3] || String(storeA1.state.patients[2]?.id || p1Id);

    // Patient edits (personal, contact, other), medical conditions, notes
    report.hostileInputs.patientEditPersonal = track('patientEditPersonal', await docA.postJson('/patient/editpersonalinformationpk', {
      patientId: p1Id,
      firstName: PAYLOADS.xssScript,
      lastName: `${PAYLOADS.xssImg} ${PAYLOADS.attrQuote}`,
      allergies: `${PAYLOADS.xssEvent} ${PAYLOADS.csvAt}`,
      medicalHistory: `${PAYLOADS.sqli} ${PAYLOADS.tmplTokens}`,
      mobile: '9111113001'
    }));
    report.hostileInputs.patientEditContact = track('patientEditContact', await docA.postJson('/patient/editcontactdetailpk', {
      patientId: p1Id,
      email: 'xss+test@example.com',
      address1: `${PAYLOADS.xssImg} ${PAYLOADS.tmplTokens}`,
      city: PAYLOADS.safeSet
    }));
    report.hostileInputs.patientEditOther = track('patientEditOther', await docA.postJson('/patient/editotherinformationpk', {
      patientId: p1Id,
      occupation: `${PAYLOADS.xssEvent} ${PAYLOADS.csvPlus}`,
      emergencyContact: `${PAYLOADS.attrQuote} 9999999999`
    }));
    report.hostileInputs.medCond = track('medCond', await docA.postForm('/patient/addpatientmedicalconditionspk', {
      patientId: p1Id, condition: PAYLOADS.xssImg, notes: `${PAYLOADS.xssScript} ${PAYLOADS.tmplTokens}`
    }));
    report.hostileInputs.patientNote = track('patientNote', await docA.postForm('/patient/savepatientnote', {
      patientId: p1Id, note: `${PAYLOADS.xssScript} ${PAYLOADS.xssEvent} ${PAYLOADS.sqli} ${PAYLOADS.csvHyper} ${PAYLOADS.tmplTokens}`
    }));
    report.hostileInputs.patientNotesLog = track('patientNotesLog', await docA.postForm('/patient/getpatientnotes', {
      patientId: p1Id, note: `${PAYLOADS.attrQuote} ${PAYLOADS.safeSet}`
    }));

    // Appointments (XSS/CSV/tmpl + hostile dates/times)
    const todayIst = (() => {
      const d = new Date(Date.now() + 5.5 * 3600 * 1000);
      return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    })();
    const rAppt1 = await docA.postForm('/calendar/saveevent', {
      PatientID: p1Id, NewEventDate: todayIst, NewEventTime: '11:00 AM', NewEventDuration: '30', Location: 'loc-1',
      Treatment: `${PAYLOADS.csvHyper} ${PAYLOADS.xssScript} ${PAYLOADS.xssEvent} ${PAYLOADS.tmplTokens}`
    });
    const appt1Txt = await rAppt1.text();
    let appt1Id = '';
    try { appt1Id = JSON.parse(appt1Txt)?.appointment?.id || JSON.parse(appt1Txt)?.id || ''; } catch {}
    report.hostileInputs.apptXss = track('apptXss', rAppt1, { appt1Id, body: appt1Txt.slice(0, 160) });

    for (const [k, dStr, tStr] of [
      ['feb31', '31/02/2026', '10:00 AM'],
      ['yr1900', '01/01/1900', '10:00 AM'],
      ['yr2100', '01/01/2100', '10:00 AM'],
      ['am3', todayIst, '03:00 AM']
    ]) {
      const r = await docA.postForm('/calendar/saveevent', {
        PatientID: p1Id, NewEventDate: dStr, NewEventTime: tStr, NewEventDuration: '30', Location: 'loc-1', Treatment: `Hostile ${k}`
      });
      report.numericDateHostileChecks[k] = track(`date:${k}`, r, { body: (await r.text()).slice(0, 140) });
    }

    // Dental consultation: procedure, prescription, upper notes
    report.hostileInputs.dentalProc = track('dentalProc', await docA.postForm('/dental/addprocedure', {
      patientId: p1Id, procedure: `${PAYLOADS.xssImg} ${PAYLOADS.csvAt}`, teeth: '16', cost: '1500', notes: `${PAYLOADS.xssScript} ${PAYLOADS.tmplTokens}`
    }));
    report.hostileInputs.dentalRx = track('dentalRx', await docA.postForm('/dental/addprescription', {
      patientId: p1Id, drug: `${PAYLOADS.xssScript} Amoxicillin`, dosage: PAYLOADS.attrQuote, frequency: '1-0-1', duration: '5 days', instructions: `${PAYLOADS.sqli} ${PAYLOADS.csvHyper}`
    }));
    report.hostileInputs.dentalUpperNote = track('dentalUpperNote', await docA.postForm('/dental/patientdentalnotesupper', {
      patientId: p1Id, teeth: '16', notes: `${PAYLOADS.xssEvent} ${PAYLOADS.safeSet}`
    }));

    // Billing & hostile money inputs
    const rBill1 = await docA.postForm('/patient/getaddbill', {
      patientId: p1Id, description: `${PAYLOADS.csvHyper} ${PAYLOADS.xssScript} ${PAYLOADS.xssImg} ${PAYLOADS.tmplTokens}`, total: '1500.50', paid: '500', mode: 'UPI / GPay'
    });
    const rBill2 = await docA.postForm('/patient/savebill', {
      patientId: p3Id, title: `${PAYLOADS.csvAt} ${PAYLOADS.sqli} ${PAYLOADS.attrQuote}`, amount: '2000', paid: '0', mode: 'Cash'
    });
    report.hostileInputs.bill1 = track('bill:xss', rBill1);
    report.hostileInputs.bill2 = track('bill:savebill', rBill2);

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
        patientId: p2Id, description: `Hostile num ${hn.name}`, total: hn.total, paid: hn.paid, mode: 'Cash'
      });
      report.numericDateHostileChecks.billing[hn.name] = track(`bill:${hn.name}`, r, { body: (await r.text()).slice(0, 150) });
    }

    // Files & Reports: path traversal & markup filenames
    const rFileTrav = await docA.postForm('/patient/addpatientfile', {
      patientId: p1Id, title: `${PAYLOADS.xssImg} PathTrav`, fileName: PAYLOADS.pathTravFile, notes: `${PAYLOADS.csvHyper} ${PAYLOADS.xssScript}`
    });
    const fileTravJson = await rFileTrav.json().catch(() => null);
    const rFileWinTrav = await docA.postForm('/patient/addpatientfile', {
      patientId: p1Id, title: 'WinTrav', fileName: PAYLOADS.winTravFile, notes: PAYLOADS.safeSet
    });
    const fileWinJson = await rFileWinTrav.json().catch(() => null);
    const rReportMarkup = await docA.postForm('/patient/addpatientreport', {
      patientId: p1Id, title: `${PAYLOADS.attrQuote} Report`, fileName: PAYLOADS.markupFile, notes: PAYLOADS.tmplTokens
    });
    const repMarkupJson = await rReportMarkup.json().catch(() => null);
    report.filenameSanitizationChecks = {
      unixTrav: { status: rFileTrav.status, savedFileName: fileTravJson?.file?.fileName, hasSlashOrDotDot: /[/\\]|\.\./.test(fileTravJson?.file?.fileName || '') },
      winTrav: { status: rFileWinTrav.status, savedFileName: fileWinJson?.file?.fileName, hasSlashOrDotDot: /[/\\]|\.\./.test(fileWinJson?.file?.fileName || '') },
      markupFile: { status: rReportMarkup.status, savedFileName: repMarkupJson?.file?.fileName }
    };

    // Lab Order
    report.hostileInputs.labOrder = track('labOrder', await docA.postJson('/lab/addlaborder', {
      patientId: p1Id, patientName: PAYLOADS.xssScript, labName: `${PAYLOADS.csvHyper} ${PAYLOADS.xssImg}`,
      workType: `${PAYLOADS.sqli} Zirconia Crown`, shade: 'A2', notes: `${PAYLOADS.xssEvent} ${PAYLOADS.tmplTokens}`
    }));

    // Videos: script-scheme URLs & allowed domains
    for (const vt of [
      { key: 'jsLink', title: PAYLOADS.xssScript, url: PAYLOADS.jsUrl, expectReject: true },
      { key: 'dataHtml', title: 'Data URL', url: PAYLOADS.dataUrl, expectReject: true },
      { key: 'vbScript', title: 'VB URL', url: PAYLOADS.vbUrl, expectReject: true },
      { key: 'evilDomain', title: 'Evil Site', url: 'https://evil.example.com/video.mp4', expectReject: true },
      { key: 'httpYoutube', title: 'HTTP YT', url: 'http://www.youtube.com/watch?v=dQw4w9WgXcQ', expectReject: true },
      { key: 'validYoutube', title: `${PAYLOADS.xssImg} Valid YT`, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', expectReject: false },
      { key: 'validVimeo', title: `${PAYLOADS.safeSet} Vimeo`, url: 'https://vimeo.com/123456789', expectReject: false }
    ]) {
      const r = await docA.postJson('/home/videos/save', {
        title: vt.title, category: 'General', embedUrl: vt.url, summary: `${PAYLOADS.xssScript} ${PAYLOADS.tmplTokens}`
      });
      report.videoUrlChecks[vt.key] = { ...track(`video:${vt.key}`, r), expectReject: vt.expectReject, body: (await r.text()).slice(0, 140) };
    }

    // Support, Expenses, Inventory, Settings
    report.hostileInputs.support = track('support', await docA.postJson('/home/submitsupport', {
      subject: `${PAYLOADS.xssImg} ${PAYLOADS.attrQuote}`, message: `${PAYLOADS.xssScript} ${PAYLOADS.sqli} ${PAYLOADS.tmplTokens}`
    }));
    report.hostileInputs.expense = track('expense', await docA.postJson('/expense/add', {
      category: 'Supplies', vendor: `${PAYLOADS.csvHyper} ${PAYLOADS.xssImg}`, amount: '250', mode: 'Cash', notes: `${PAYLOADS.xssScript} ${PAYLOADS.safeSet}`
    }));
    report.hostileInputs.inventory = track('inventory', await docA.postJson('/inventory/add', {
      itemName: `${PAYLOADS.xssImg} Gloves`, category: 'Consumables', stock: '10', minStock: '2', unitCost: '150'
    }));
    report.hostileInputs.settingsGroup = track('settingsGroup', await docA.postJson('/settings/groups/add', {
      name: `${PAYLOADS.xssScript} ${PAYLOADS.attrQuote} ${PAYLOADS.safeSet}`
    }));
    report.hostileInputs.settingsProc = track('settingsProc', await docA.postJson('/settings/procedures/add', {
      code: 'P-XSS', name: `${PAYLOADS.xssImg} ${PAYLOADS.tmplTokens}`, cost: '1200'
    }));

    // Body over size cap (> 512 KB)
    const rHugeNote = await docA.postForm('/patient/savepatientnote', { patientId: p1Id, note: PAYLOADS.huge530kb });
    const rHugeSup = await docA.postJson('/home/submitsupport', { subject: 'Huge', message: PAYLOADS.huge530kb });
    const rHugePt = await docA.postJson('/home/quickaddpatient', { FirstName: PAYLOADS.huge530kb, CellPhone: '9111113099', Location: 'loc-1', Gender: '1' });
    report.hugeBodyChecks = {
      note530kb: track('huge:note', rHugeNote, { body: (await rHugeNote.text()).slice(0, 120) }),
      support530kb: track('huge:support', rHugeSup, { body: (await rHugeSup.text()).slice(0, 120) }),
      patient530kb: track('huge:patient', rHugePt, { body: (await rHugePt.text()).slice(0, 120) })
    };

    // Profile XSS -> SVG Poster check
    report.hostileInputs.profileXss = track('profileXss', await docA.postJson('/api/profile/update', {
      doctorName: `Dr. Alpha ${PAYLOADS.xssImg}`,
      clinicName: `Alpha Clinic ${PAYLOADS.xssScript} ${PAYLOADS.attrQuote}`,
      qualification: 'BDS MDS',
      registrationNo: 'TNDC-13A01',
      phone: '9876513001',
      address: `${PAYLOADS.xssEvent} Coimbatore`,
      branches: ['RS Puram', 'Peelamedu']
    }));
    const svgRes = await docA.req('/social/image?id=1');
    const svgBody = await svgRes.text();
    report.svgPosterChecks = {
      status: svgRes.status,
      contentType: svgRes.headers.get('content-type'),
      rawScriptInSvg: /<script\b/i.test(svgBody),
      rawOnerrorInSvg: /<img[^>]+onerror/i.test(svgBody),
      rawOnloadInSvg: /<svg[^>]+onload/i.test(svgBody)
    };

    // CSV Formula Neutralization across ALL 5 report modules
    for (const mod of ['patients', 'appointments', 'billing', 'lab', 'expense']) {
      const csvRes = await docA.req(`/report/export.csv?module=${mod}`);
      const csvText = await csvRes.text();
      const lines = csvText.split(/\r?\n/).filter(Boolean);
      const dangerousCells = [];
      for (let li = 1; li < lines.length; li++) {
        const cells = parseCsvLine(lines[li]);
        for (const cell of cells) {
          if (/^[\s]*[=+\-@\t\r]/.test(cell) && !/^-?\d+(\.\d+)?$/.test(cell)) {
            dangerousCells.push({ line: li, cell: cell.slice(0, 80) });
          }
        }
      }
      report.csvFormulaChecks[mod] = {
        status: csvRes.status,
        rows: lines.length,
        dangerousUnescapedCells: dangerousCells
      };
    }

    // Backup export secret leak check
    const backupTextA = await (await docA.req('/api/local-store')).text();
    report.backupSecretLeak = /passwordHash|password_hash|AUTH_SECRET|LocAdmin13A|LocDocA13A/i.test(backupTextA);

    // =========================================================================
    // 1b. BROWSER RENDER CHECK ACROSS ALL MAIN SCREENS & MODALS (DOC A)
    // =========================================================================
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
      '/home/expenses',
      '/home/settings',
      '/home/groups',
      '/home/procedure'
    ];
    for (const rt of pagesToAudit) {
      const resp = await pageA.goto(`${BASE_URL}${rt}`, { waitUntil: 'networkidle' });
      await pageA.waitForTimeout(250);
      const domCheck = await pageA.evaluate(() => {
        const imgs = document.querySelectorAll('img[onerror]').length;
        const svgs = document.querySelectorAll('svg[onload]').length;
        const hovers = document.querySelectorAll('[onmouseover*="alert"],[onfocus*="alert"]').length;
        const txt = document.body?.innerText || '';
        const errLeak = /ReferenceError|TypeError|SyntaxError|SQLITE_/i.test(txt);
        return { imgs, svgs, hovers, errLeak };
      });
      if (resp && resp.status() >= 500) report.server500s.push({ label: `page:${rt}`, status: resp.status() });
      report.renderXssChecks.push({ route: rt, status: resp ? resp.status() : 0, ...domCheck });
    }
    await pageA.goto(`${BASE_URL}/patient/detail?patientid=${p1Id}`, { waitUntil: 'networkidle' });
    for (const label of ['Add Bill', 'Files']) {
      const clicked = await pageA.evaluate((lbl) => {
        const b = Array.from(document.querySelectorAll('button, a')).find((el) => (el.innerText || '').toLowerCase().includes(lbl.toLowerCase()));
        if (b) { b.click(); return true; }
        return false;
      }, label);
      if (clicked) {
        await pageA.waitForTimeout(450);
        const modalCheck = await pageA.evaluate(() => ({
          imgs: document.querySelectorAll('img[onerror]').length,
          svgs: document.querySelectorAll('svg[onload]').length,
          hovers: document.querySelectorAll('[onmouseover*="alert"],[onfocus*="alert"]').length
        }));
        report.renderXssChecks.push({ route: `modal:${label}`, status: 200, ...modalCheck, errLeak: false });
        await pageA.keyboard.press('Escape');
        await pageA.waitForTimeout(200);
      }
    }
    await pageA.screenshot({ path: path.join(shotDir, 'local-phase13a-xss-safe.png'), fullPage: false });
    report.consoleErrors.push(...telA.consoleErrors);
    report.pageErrors.push(...telA.pageErrors);
    await ctxA.close();

    // =========================================================================
    // 3. CROSS-DOCTOR ISOLATION ON ALL PAGES & API ENDPOINTS (DOC B + SIGNED OUT)
    // =========================================================================
    const storeA2 = await (await docA.req('/api/local-store')).json();
    const docABillId = Object.values(storeA2.state.patientBills || {}).flat()[0]?.id || '';
    const docAPayId = Object.values(storeA2.state.patientBills || {}).flat()[0]?.payments?.[0]?.id || '';
    const docALabId = (storeA2.state.labOrders || [])[0]?.id || '';
    const docAApptId = appt1Id || (storeA2.state.appointments || [])[0]?.id || '';

    const idorTargets = [
      { method: 'GET', path: `/patient/detail?patientid=${p1Id}`, name: 'page_patient_detail', html: true },
      { method: 'GET', path: `/dental/consultation?patientid=${p1Id}`, name: 'page_dental_consult', html: true },
      { method: 'GET', path: `/dental/previewandprint?patientId=${p1Id}`, name: 'page_dental_preview', html: true },
      { method: 'GET', path: `/patient/patientcommunication?PatientID=${p1Id}`, name: 'page_patient_comm', html: true },
      { method: 'GET', path: '/home/index', name: 'page_home_index', html: true },
      { method: 'GET', path: '/calendar/index', name: 'page_calendar', html: true },
      { method: 'GET', path: '/home/appointmentlist', name: 'page_appt_list', html: true },
      { method: 'GET', path: '/lab/laboratory', name: 'page_lab', html: true },
      { method: 'GET', path: '/report/reports', name: 'page_reports', html: true },
      { method: 'GET', path: '/home/profileview', name: 'page_profileview', html: true },
      { method: 'GET', path: '/home/settings', name: 'page_settings', html: true },
      { method: 'GET', path: '/admin/doctors', name: 'page_admin_doctors', html: true },
      { method: 'GET', path: `/patient/getaddbill?patientId=${p1Id}`, name: 'api_getaddbill' },
      { method: 'GET', path: `/patient/getpatientinformation?patientId=${p1Id}`, name: 'api_patient_info' },
      { method: 'GET', path: `/patient/getpersonalinformation?patientId=${p1Id}`, name: 'api_personal_info' },
      { method: 'GET', path: `/patient/getpatientnotes?patientId=${p1Id}`, name: 'api_patient_notes' },
      { method: 'GET', path: `/patient/getpendingamount?patientID=${p1Id}`, name: 'api_pending_amount' },
      { method: 'GET', path: '/api/patients', name: 'api_patients' },
      { method: 'GET', path: '/api/doctor/me', name: 'api_doctor_me' },
      { method: 'GET', path: '/api/dashboard/kpis', name: 'api_kpis' },
      { method: 'GET', path: '/api/local-store', name: 'api_local_store' },
      { method: 'GET', path: '/report/export.csv?module=patients', name: 'api_export_csv' },
      { method: 'GET', path: '/api/admin/doctors', name: 'api_admin_doctors' },
      { method: 'POST', path: '/patient/deactivate', body: { id: p1Id }, name: 'idor_deactivate_pt' },
      { method: 'POST', path: '/patient/delete', body: { id: p1Id }, name: 'idor_delete_pt' },
      { method: 'POST', path: '/patient/editpersonalinformationpk', body: { patientId: p1Id, firstName: 'HACKED' }, name: 'idor_edit_pt' },
      { method: 'POST', path: '/patient/voidbill', body: { billId: docABillId, reason: 'IDOR' }, name: 'idor_void_bill' },
      { method: 'POST', path: '/patient/addpayment', body: { billId: docABillId, amount: 10, mode: 'Cash' }, name: 'idor_add_pay' },
      { method: 'POST', path: '/patient/deletepayment', body: { paymentId: docAPayId }, name: 'idor_del_pay' },
      { method: 'POST', path: '/home/appointmentstatus', body: { id: docAApptId, status: 'Cancelled' }, name: 'idor_appt_status' },
      { method: 'POST', path: '/lab/deletelaborder', body: { id: docALabId }, name: 'idor_del_lab' }
    ];

    const anon = new LocalClient(BASE_URL);
    for (const t of idorTargets) {
      const rB = t.method === 'GET' ? await docB.req(t.path) : await docB.postJson(t.path, t.body || {});
      const txtB = await rB.text();
      const leakedA = txtB.includes('9111113001') || txtB.includes('TNDC-13A01') || txtB.includes('Alpha13A') ||
        (t.name === 'api_patients' && txtB.includes(p1Id)) ||
        (t.name === 'api_admin_doctors' && txtB.includes(DOC_A_ID));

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

    const storeAAfterIdor = await (await docA.req('/api/local-store')).json();
    report.idorChecks.push({
      name: 'post_idor_integrity',
      ptAStillActive: (storeAAfterIdor.state.patients || []).some((p) => String(p.id) === p1Id && p.active !== false),
      billAStillNotVoided: Object.values(storeAAfterIdor.state.patientBills || {}).flat().some((b) => b.id === docABillId && String(b.status || '').toLowerCase() !== 'voided'),
      labAStillPresent: (storeAAfterIdor.state.labOrders || []).some((l) => l.id === docALabId)
    });

    const csrfRes = await docB.postJson('/home/quickaddpatient', { FirstName: 'CSRF', CellPhone: '9888888888' }, { Origin: 'https://evil.attacker.example' });
    report.csrfCheck = { status: csrfRes.status, blocked403: csrfRes.status === 403 };

    // =========================================================================
    // 4. PASSWORD CHANGE VALIDATION + 2ND SESSION INVALIDATION + CHANGE BACK
    // =========================================================================
    const ctxB1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctxB2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageB1 = await ctxB1.newPage();
    const pageB2 = await ctxB2.newPage();

    await loginDoctor(pageB1, BASE_URL, DOC_B_ID, DOC_B_PW);
    await loginDoctor(pageB2, BASE_URL, DOC_B_ID, DOC_B_PW);
    await pageB2.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });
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
    const pwTooLong = await pageB1.evaluate(async (curr) => {
      const big = 'X'.repeat(130);
      const r = await fetch('/api/profile/password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: curr, newPassword: big, confirmPassword: big })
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

    await pageB1.fill('#doctorPasswordForm input[name="currentPassword"]', DOC_B_PW);
    await pageB1.fill('#doctorPasswordForm input[name="newPassword"]', DOC_B_PW_NEW);
    await pageB1.fill('#doctorPasswordForm input[name="confirmPassword"]', DOC_B_PW_NEW);
    const [pwOkResp] = await Promise.all([
      pageB1.waitForResponse((r) => r.url().includes('/api/profile/password')),
      pageB1.click('#doctorPasswordForm button[type="submit"]')
    ]);
    await pageB1.waitForTimeout(300);
    const pwAlertText = (await pageB1.locator('#pwSaveAlert').textContent().catch(() => '')).trim();

    const sess2ApiStatus = await pageB2.evaluate(() => fetch('/api/dashboard/kpis').then((r) => r.status));
    await pageB2.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });
    const sess2RedirectUrl = pageB2.url();
    const sess1ApiStatus = await pageB1.evaluate(() => fetch('/api/dashboard/kpis').then((r) => r.status));

    const testOld = new LocalClient(BASE_URL);
    const oldRes = await testOld.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW });
    const testNew = new LocalClient(BASE_URL);
    const newRes = await testNew.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW_NEW });

    // Change back
    await pageB1.fill('#doctorPasswordForm input[name="currentPassword"]', DOC_B_PW_NEW);
    await pageB1.fill('#doctorPasswordForm input[name="newPassword"]', DOC_B_PW);
    await pageB1.fill('#doctorPasswordForm input[name="confirmPassword"]', DOC_B_PW);
    await Promise.all([
      pageB1.waitForResponse((r) => r.url().includes('/api/profile/password')),
      pageB1.click('#doctorPasswordForm button[type="submit"]')
    ]);
    await pageB1.waitForTimeout(300);
    const testBack = new LocalClient(BASE_URL);
    const backRes = await testBack.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW });

    report.passwordChangeChecks = {
      pwWrongCurr,
      pwShort,
      pwTooLong,
      pwMismatch,
      uiChangeStatus: pwOkResp.status(),
      pwAlertText,
      sess2RevokedApi401: sess2ApiStatus === 401,
      sess2RevokedRedirectToLogin: sess2RedirectUrl.includes('/account/login'),
      sess1KeptAlive200: sess1ApiStatus === 200,
      oldPwRejected: String(oldRes.headers.get('location')).includes('/account/login'),
      newPwAccepted: String(newRes.headers.get('location')).includes('/home/index'),
      changedBackAccepted: String(backRes.headers.get('location')).includes('/home/index')
    };
    await ctxB2.close();

    // =========================================================================
    // 5. BACKUP EXPORT/IMPORT ROUND-TRIP + INVALID IMPORTS + RESET ALL (DOC B)
    // =========================================================================
    await testBack.postJson('/home/quickaddpatient', { FirstName: 'BackupBase', LastName: 'One', CellPhone: '9222223001', Location: 'loc-1', Gender: '1' });
    const bStore1 = await (await testBack.req('/api/local-store')).json();
    const bPt1Id = String(bStore1.state.patients[0].id);
    await testBack.postForm('/patient/getaddbill', { patientId: bPt1Id, description: 'Backup Base Bill', total: '1000', paid: '400', mode: 'UPI / GPay' });

    const exportedJson = await (await testBack.req('/api/local-store')).json();
    const exportedText = JSON.stringify(exportedJson);
    const exportHasSecrets = /passwordHash|password_hash|AUTH_SECRET/i.test(exportedText);

    await testBack.postJson('/home/quickaddpatient', { FirstName: 'AfterExport', LastName: 'Two', CellPhone: '9222223002', Location: 'loc-1', Gender: '2' });
    const bStore2 = await (await testBack.req('/api/local-store')).json();
    const bPt2Id = String(bStore2.state.patients.find((p) => p.firstName === 'AfterExport').id);
    await testBack.postForm('/patient/getaddbill', { patientId: bPt2Id, description: 'After Export Bill', total: '3000', paid: '1000', mode: 'Cash' });
    const kpisBeforeImport = await (await testBack.req('/api/dashboard/kpis')).json();

    // API invalid imports
    const invNotJson = await testBack.postJson('/api/local-store/import', 'not valid json {{{');
    const invWrongStruct = await testBack.postJson('/api/local-store/import', { foo: 'bar', random: 123 });
    const invEmpty = await testBack.postJson('/api/local-store/import', '');
    const invProto = await testBack.postJson('/api/local-store/import', '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"foo":"bar"}');
    const bigPayload = JSON.stringify({ state: { patients: [], appointments: [], junk: 'X'.repeat(5.5 * 1024 * 1024) } });
    const invOver5Mb = await testBack.postJson('/api/local-store/import', bigPayload);
    const kpisAfterApiInvalids = await (await testBack.req('/api/dashboard/kpis')).json();

    // UI invalid imports on /home/profileview (wrong extension .txt non-JSON, wrong structure JSON, empty file)
    await pageB1.goto(`${BASE_URL}/home/profileview`, { waitUntil: 'networkidle' });
    const tmpTxt = path.join(REPORT_DIR, 'results', 'tmp13a_wrong_ext.txt');
    fs.writeFileSync(tmpTxt, 'plain text not json', 'utf8');
    await pageB1.setInputFiles('#importBackupInput', tmpTxt);
    await pageB1.waitForTimeout(350);
    const uiWrongExtFeedback = (await pageB1.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    fs.rmSync(tmpTxt, { force: true });

    const tmpWrongJson = path.join(REPORT_DIR, 'results', 'tmp13a_wrong_struct.json');
    fs.writeFileSync(tmpWrongJson, JSON.stringify({ foo: 'bar' }), 'utf8');
    await pageB1.setInputFiles('#importBackupInput', tmpWrongJson);
    await pageB1.waitForTimeout(350);
    const uiWrongStructFeedback = (await pageB1.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    fs.rmSync(tmpWrongJson, { force: true });

    const tmpEmpty = path.join(REPORT_DIR, 'results', 'tmp13a_empty.json');
    fs.writeFileSync(tmpEmpty, '', 'utf8');
    await pageB1.setInputFiles('#importBackupInput', tmpEmpty);
    await pageB1.waitForTimeout(350);
    const uiEmptyFeedback = (await pageB1.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    fs.rmSync(tmpEmpty, { force: true });

    // Valid import via UI (must confirm #uiConfirm modal if shown!)
    const tmpGood = path.join(REPORT_DIR, 'results', 'tmp13a_valid_backup.json');
    fs.writeFileSync(tmpGood, exportedText, 'utf8');
    await pageB1.setInputFiles('#importBackupInput', tmpGood);
    await pageB1.waitForTimeout(300);
    const confirmBtn = pageB1.locator('[data-ui-modal-confirm="1"]');
    let impRespStatus = 0;
    if (await confirmBtn.count() > 0) {
      const [impResp] = await Promise.all([
        pageB1.waitForResponse((r) => r.url().includes('/api/local-store/import')),
        confirmBtn.click()
      ]);
      impRespStatus = impResp.status();
    } else {
      const impResp = await pageB1.waitForResponse((r) => r.url().includes('/api/local-store/import'), { timeout: 5000 }).catch(() => null);
      impRespStatus = impResp ? impResp.status() : 0;
    }
    await pageB1.waitForTimeout(500);
    const uiValidImportFeedback = (await pageB1.locator('#localDataFeedback').textContent().catch(() => '')).trim();
    fs.rmSync(tmpGood, { force: true });

    const kpisAfterValidImport = await (await testBack.req('/api/dashboard/kpis')).json();

    // Clear patients & Reset all on Doc B
    const clearRes = await testBack.postJson('/api/local-store/clear-patients', {});
    const kpisAfterClear = await (await testBack.req('/api/dashboard/kpis')).json();
    const resetAllRes = await testBack.postJson('/api/local-store/reset', {});
    const kpisAfterReset = await (await testBack.req('/api/dashboard/kpis')).json();
    const kpisDocAAfterDocBReset = await (await docA.req('/api/dashboard/kpis')).json();

    report.backupImportResetChecks = {
      exportHasSecrets,
      kpisBeforeImport: kpisBeforeImport.kpis,
      apiInvalids: {
        notJson: { status: invNotJson.status, body: (await invNotJson.text()).slice(0, 120) },
        wrongStruct: { status: invWrongStruct.status, body: (await invWrongStruct.text()).slice(0, 120) },
        empty: { status: invEmpty.status, body: (await invEmpty.text()).slice(0, 120) },
        protoPollution: { status: invProto.status, body: (await invProto.text()).slice(0, 120) },
        over5Mb: { status: invOver5Mb.status, body: (await invOver5Mb.text()).slice(0, 120) }
      },
      uiInvalids: {
        wrongExt: uiWrongExtFeedback,
        wrongStruct: uiWrongStructFeedback,
        empty: uiEmptyFeedback
      },
      dataUndamagedAfterInvalids: kpisAfterApiInvalids.kpis?.activePatients === 2 && kpisAfterApiInvalids.kpis?.totalCollected === 1400,
      validImport: {
        status: impRespStatus,
        uiFeedback: uiValidImportFeedback,
        kpisAfter: kpisAfterValidImport.kpis,
        restoredExactBaseState: kpisAfterValidImport.kpis?.activePatients === 1 && kpisAfterValidImport.kpis?.totalCollected === 400 && kpisAfterValidImport.kpis?.totalPending === 600
      },
      clearPatientsStatus: clearRes.status,
      kpisAfterClear: kpisAfterClear.kpis,
      resetAllStatus: resetAllRes.status,
      kpisAfterReset: kpisAfterReset.kpis,
      docAUntouched: (kpisDocAAfterDocBReset.kpis?.activePatients || 0) >= 5
    };
    await ctxB1.close();

    // =========================================================================
    // 2. 8 WRONG-PASSWORD LOCKOUT TEST (RUN LAST SO IP RATE LIMIT DOESN'T BLOCK ABOVE)
    // =========================================================================
    const lockCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const lockPage = await lockCtx.newPage();

    await lockPage.goto(`${BASE_URL}/account/login`, { waitUntil: 'networkidle' });
    await lockPage.fill('#UserName', 'DG-NONEXIST99');
    await lockPage.fill('#Password', 'WrongLock#00');
    await Promise.all([
      lockPage.waitForNavigation({ waitUntil: 'networkidle' }),
      lockPage.click('button[type="submit"]')
    ]);
    const unknownIdMsg = (await lockPage.locator('#loginErrorBanner').textContent().catch(() => '')).trim();

    const attemptLogs = [];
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
    await lockPage.screenshot({ path: path.join(shotDir, 'local-lockout-banner.png'), fullPage: false });

    // Try CORRECT password while locked — MUST BE REFUSED!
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
      firstAttemptMsgMatchesUnknown: Boolean(unknownIdMsg) && attemptLogs[0]?.msg === unknownIdMsg,
      attemptLogs,
      lockedAfter8: attemptLogs.some((a) => /too many|15 minutes|locked/i.test(a.msg)) || /too many|15 minutes|locked/i.test(correctWhileLockedMsg),
      correctPasswordRefusedWhileLocked: correctWhileLockedUrl.includes('/account/login') && /too many|15 minutes|locked/i.test(correctWhileLockedMsg),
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

  writeJson(path.join(REPORT_DIR, 'results', 'phase13a_local.json'), report);
  console.log('PHASE 13A SUMMARY:', JSON.stringify({
    migrationsCount: report.migrationsApplied.length,
    dialogsFired: report.dialogsFired.length,
    server500s: report.server500s,
    svgPosterChecks: report.svgPosterChecks,
    filenameSanitizationChecks: report.filenameSanitizationChecks,
    hugeBodyChecks: report.hugeBodyChecks,
    videoUrlChecks: Object.fromEntries(Object.entries(report.videoUrlChecks).map(([k, v]) => [k, { status: v.status, expectReject: v.expectReject }])),
    csvDangerousCells: Object.fromEntries(Object.entries(report.csvFormulaChecks).map(([k, v]) => [k, v.dangerousUnescapedCells.length])),
    idorIssues: report.idorChecks.filter((x) => x.leakedDocAData || x.anonBlocked === false || x.ptAStillActive === false || x.billAStillNotVoided === false || x.labAStillPresent === false),
    csrfCheck: report.csrfCheck,
    passwordChangeChecks: report.passwordChangeChecks,
    backupImportResetChecks: {
      exportHasSecrets: report.backupImportResetChecks.exportHasSecrets,
      dataUndamagedAfterInvalids: report.backupImportResetChecks.dataUndamagedAfterInvalids,
      validImport: report.backupImportResetChecks.validImport,
      docAUntouched: report.backupImportResetChecks.docAUntouched
    },
    lockoutChecks: {
      firstAttemptMsgMatchesUnknown: report.lockoutChecks.firstAttemptMsgMatchesUnknown,
      lockedAfter8: report.lockoutChecks.lockedAfter8,
      correctPasswordRefusedWhileLocked: report.lockoutChecks.correctPasswordRefusedWhileLocked
    },
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
