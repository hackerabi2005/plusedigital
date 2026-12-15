/**
 * Shared in-memory Run State & Record Synchronizer across Phases 0.5 - 14.
 * Passwords live ONLY in state.creds (in RAM) and are automatically scrubbed
 * by sanitizeNoSecrets before any file write or JSON dump.
 */
const crypto = require('crypto');
const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  RUN_SEED,
  RUN_TAG,
  istNow,
  loadHandoffCreds,
  ShadowLedger,
  ensureDir,
  writeJson
} = require('../lib');
const rec = require('./records');

function createLocalRng(seed = RUN_SEED) {
  let s = (Number(seed) >>> 0) || 205663609;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => Math.floor(next() * (max - min + 1)) + min;
  const pick = (arr) => arr[int(0, arr.length - 1)];
  const randomPassword = (len = 20) => {
    const u = 'ABCDEFGHJKLMNPQRSTUVWXYZ', l = 'abcdefghijkmnopqrstuvwxyz', d = '23456789', sym = '!@#$%^&*';
    const all = u + l + d + sym;
    const b = crypto.randomBytes(len);
    const chars = [u[b[0] % u.length], l[b[1] % l.length], d[b[2] % d.length], sym[b[3] % sym.length]];
    for (let i = 4; i < len; i++) chars.push(all[b[i] % all.length]);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = int(0, i);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  };
  return { seed: s, next, int, pick, randomPassword };
}

function createRunState() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const reportDir = process.env.REPORT_FOLDER || DEFAULT_REPORT_DIR;
  const shotDir = path.join(reportDir, 'screenshots');
  const resultsDir = path.join(reportDir, 'results');
  ensureDir(shotDir);
  ensureDir(resultsDir);

  const rng = createLocalRng(RUN_SEED);
  const handoff = loadHandoffCreds();

  // In-memory credentials ONLY — never written to disk
  const creds = {
    adminPassword: handoff.adminPassword,
    dg1001Password: handoff.dg1001Password,
    dg1002Password: handoff.dg1002Password,
    A: { id: `DG-A-${RUN_TAG}`, pw: process.env.QA_A_PW || rng.randomPassword(20) },
    B: { id: `DG-B-${RUN_TAG}`, pw: process.env.QA_B_PW || rng.randomPassword(20) },
    C: { id: `DG-C-${RUN_TAG}`, pw: process.env.QA_C_PW || rng.randomPassword(20) },
    D: { id: `DG-D-${RUN_TAG}`, pw: process.env.QA_D_PW || rng.randomPassword(20) }
  };

  const getSecrets = () => [
    creds.adminPassword,
    creds.dg1001Password,
    creds.dg1002Password,
    creds.A.pw,
    creds.B.pw,
    creds.C.pw,
    creds.D.pw,
    creds.D.tempPw || '',
    creds.C.tempPw || ''
  ].filter(Boolean);

  const shadowA = new ShadowLedger(creds.A.id);

  const state = {
    baseUrl,
    reportDir,
    shotDir,
    resultsDir,
    rng,
    creds,
    getSecrets,
    shadowA,
    accountsData: {
      A: { patients: [], appointments: [], bills: [], branches: [] },
      B: { patients: [], branches: [] },
      C: { patients: [], branches: [] },
      D: {}
    },
    coverageRows: new Map(), // screen -> row
    siteMap: new Map(), // url -> entry
    frontier: new Set(),
    networkMap: new Map(), // "METHOD endpoint" -> entry
    freshnessRows: [],
    storageRows: [],
    invariantMatrix: {
      'INV-01': { id: 'INV-01', description: 'Active patients count matches Shadow Ledger & API', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-02': { id: 'INV-02', description: 'Total collected <= Total billed (active non-voided)', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-03': { id: 'INV-03', description: 'Today collected <= Total collected & matches Shadow', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-04': { id: 'INV-04', description: 'Pending balance == Total billed - Total collected >= 0', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-05': { id: 'INV-05', description: 'No invoice has negative balance or paid > amount', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-06': { id: 'INV-06', description: 'Today appointments excludes Cancelled & deactivated patients', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-07': { id: 'INV-07', description: 'Today check-ins <= Today appointments + walk-ins & matches badge', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-08': { id: 'INV-08', description: 'No duplicate active appointments on same branch+date+time', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-09': { id: 'INV-09', description: 'DOM KPI strip matches /api/dashboard/kpis exactly', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' },
      'INV-10': { id: 'INV-10', description: 'No NaN/undefined/null text leakage in KPI metrics', seeded: 'PENDING', clinicDay: 'PENDING', voidsEdits: 'PENDING', randomWalk: 'PENDING', final: 'PENDING', bugId: 'None' }
    },
    ledgerSections: [],
    valueMapRows: [
      { metric: 'Active Patients', screens: '/home/index, /api/dashboard/kpis, /home/search, /admin/doctors', formula: 'COUNT(patients WHERE tenant_id AND active = 1)' },
      { metric: 'Today Appointments', screens: '/home/index, /api/dashboard/kpis, /home/todayappointments, /home/appointmentlist', formula: 'COUNT(appointments WHERE date=todayIST AND status!=Cancelled AND patient active=1)' },
      { metric: 'Check-Ins Today', screens: '/home/index (.todayCheckInCount), /home/todaycheckins, /api/dashboard/kpis', formula: 'Unique check-ins dated todayIST merged with Checked In appointments (active=1)' },
      { metric: 'Total Collected', screens: '/home/index, /api/dashboard/kpis, /report/reports, /admin/doctors', formula: 'SUM(patient_bills.paid) WHERE status!=Voided AND patient active=1' },
      { metric: 'Today Collected', screens: '/home/index, /api/dashboard/kpis, /report/reports', formula: 'SUM(MIN(b.paid, SUM(bill_payments.amount dated todayIST))) + legacy today bills' },
      { metric: 'Pending Balance', screens: '/home/index, /api/dashboard/kpis, /patient/detail, /report/reports', formula: 'SUM(MAX(0, b.balance)) WHERE status!=Voided AND patient active=1' },
      { metric: '15-Day Activity Chart', screens: '/home/index (#activityChart), /api/dashboard/activity', formula: '15-day IST series of appointments, checkins & collections' }
    ],
    faultRows: [],
    dataLedgerRows: [],
    demoChanges: [],
    bugs: []
  };

  state.addSite = (name, url, how, parent, tested = 'YES') => {
    state.siteMap.set(url, { name, url, how, parent, tested });
    state.frontier.delete(url);
  };

  state.ingestTelemetry = (tel, screenName, triggerHint = 'Navigation/UI') => {
    if (!tel) return;
    for (const ep of tel.serializeEndpoints()) {
      if (ep.endpoint.startsWith('EXTERNAL:')) continue;
      const key = `${ep.method} ${ep.endpoint}`;
      const prev = state.networkMap.get(key);
      if (!prev) {
        state.networkMap.set(key, {
          method: ep.method,
          endpoint: ep.endpoint,
          trigger: triggerHint,
          screen: screenName,
          statuses: ep.statuses.join(', '),
          cacheControl: ep.cacheControls.join(' | ') || 'default',
          securityHeaders: ep.securityHeaders.join(' | ') || 'none'
        });
      } else {
        const stSet = new Set([...prev.statuses.split(', ').filter(Boolean), ...ep.statuses.map(String)]);
        const scrSet = new Set([...prev.screen.split(', ').filter(Boolean), screenName]);
        const ccSet = new Set([...prev.cacheControl.split(' | ').filter(x => x && x !== 'default'), ...ep.cacheControls]);
        const shSet = new Set([...prev.securityHeaders.split(' | ').filter(x => x && x !== 'none'), ...ep.securityHeaders]);
        prev.statuses = [...stSet].join(', ');
        prev.screen = [...scrSet].slice(0, 4).join(', ');
        prev.cacheControl = [...ccSet].join(' | ') || 'default';
        prev.securityHeaders = [...shSet].join(' | ') || 'none';
      }
    }
  };

  state.updateCoverage = (screen, url, flags = {}, census = '') => {
    const prev = state.coverageRows.get(screen) || { screen, url };
    const cols = ['L', 'C', 'F', 'D', 'S', 'N', 'R', 'A', 'X', 'P', 'E', 'V', 'I', 'B', 'Q'];
    for (const c of cols) {
      if (flags[c] !== undefined) prev[c] = flags[c];
      else if (prev[c] === undefined) prev[c] = 'N/A';
    }
    if (census) prev.census = census;
    else if (!prev.census) prev.census = '0/0';
    state.coverageRows.set(screen, prev);
  };

  state.recordInvariantStage = (stageKey, invResult) => {
    for (const chk of invResult.checks || []) {
      if (state.invariantMatrix[chk.id]) {
        state.invariantMatrix[chk.id][stageKey] = chk.ok ? 'PASS' : 'FAIL';
      }
    }
  };

  state.addBug = (bug) => {
    const id = `BUG-${String(state.bugs.length + 1).padStart(3, '0')}`;
    const entry = { id, ...bug };
    state.bugs.push(entry);
    return entry;
  };

  const stateSnapFile = path.join(resultsDir, 'live_state.json');

  const saveStateSnapshot = () => {
    const payload = {
      coverageRows: Array.from(state.coverageRows.entries()),
      siteMap: Array.from(state.siteMap.entries()),
      frontier: Array.from(state.frontier),
      networkMap: Array.from(state.networkMap.entries()),
      freshnessRows: state.freshnessRows,
      storageRows: state.storageRows,
      invariantMatrix: state.invariantMatrix,
      ledgerSections: state.ledgerSections,
      valueMapRows: state.valueMapRows,
      faultRows: state.faultRows,
      dataLedgerRows: state.dataLedgerRows,
      demoChanges: state.demoChanges,
      bugs: state.bugs
    };
    const clean = rec.sanitizeNoSecrets(JSON.stringify(payload, null, 2), getSecrets());
    require('fs').writeFileSync(stateSnapFile, clean, 'utf8');
  };

  const loadStateSnapshot = () => {
    const fs = require('fs');
    if (!fs.existsSync(stateSnapFile)) return false;
    const raw = JSON.parse(fs.readFileSync(stateSnapFile, 'utf8'));
    if (Array.isArray(raw.coverageRows)) state.coverageRows = new Map(raw.coverageRows);
    if (Array.isArray(raw.siteMap)) state.siteMap = new Map(raw.siteMap);
    if (Array.isArray(raw.frontier)) state.frontier = new Set(raw.frontier);
    if (Array.isArray(raw.networkMap)) state.networkMap = new Map(raw.networkMap);
    if (Array.isArray(raw.freshnessRows)) state.freshnessRows = raw.freshnessRows;
    if (Array.isArray(raw.storageRows)) state.storageRows = raw.storageRows;
    if (raw.invariantMatrix) state.invariantMatrix = raw.invariantMatrix;
    if (Array.isArray(raw.ledgerSections)) state.ledgerSections = raw.ledgerSections;
    if (Array.isArray(raw.valueMapRows)) state.valueMapRows = raw.valueMapRows;
    if (Array.isArray(raw.faultRows)) state.faultRows = raw.faultRows;
    if (Array.isArray(raw.dataLedgerRows)) state.dataLedgerRows = raw.dataLedgerRows;
    if (Array.isArray(raw.demoChanges)) state.demoChanges = raw.demoChanges;
    if (Array.isArray(raw.bugs)) state.bugs = raw.bugs;
    return true;
  };

  state.saveStateSnapshot = saveStateSnapshot;
  state.loadStateSnapshot = loadStateSnapshot;

  state.syncAllRecords = (phaseLabel = '', checkpointStatus = '', checkpointSummary = '') => {
    const secrets = getSecrets();
    if (phaseLabel) {
      rec.updateProgressCheckpoint(phaseLabel, checkpointStatus, checkpointSummary, secrets);
    }
    rec.writeCoverageMatrix(Array.from(state.coverageRows.values()), secrets);
    rec.writeSiteMap(Array.from(state.siteMap.values()), Array.from(state.frontier), secrets);
    rec.writeNetworkLedger(Array.from(state.networkMap.values()), secrets);
    rec.writeFreshnessMatrix(state.freshnessRows, secrets);
    rec.writeStorageLedger(state.storageRows, secrets);
    rec.writeInvariantsRegister(Object.values(state.invariantMatrix), secrets);
    rec.writeShadowLedgerMd(state.ledgerSections, secrets);
    rec.writeValueMap(state.valueMapRows, secrets);
    rec.writeFaultsMatrix(state.faultRows, secrets);
    rec.writeDataLedger(state.dataLedgerRows, secrets);
    rec.writeDemoChanges(state.demoChanges, secrets);
    rec.writeBugsMd(state.bugs, secrets);
    saveStateSnapshot();
  };

  state.savePhaseResult = (filename, data) => {
    const cleanStr = rec.sanitizeNoSecrets(JSON.stringify(data, null, 2), getSecrets());
    writeJson(path.join(resultsDir, filename), JSON.parse(cleanStr));
  };

  return state;
}

module.exports = { createRunState };
