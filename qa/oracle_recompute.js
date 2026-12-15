/**
 * Dentagram M3 Backup Oracle — Independent Backup JSON Recompute & Reconciliation
 *
 * Reads a Dentagram backup JSON export (/api/local-store format or raw state)
 * and independently recomputes:
 *   - Active / inactive / total patient counts
 *   - Total billed, total collected, today collected, pending balance, voided amount
 *   - Refunded & deleted / orphaned record handling
 *   - Per-patient balances
 *   - Per-branch totals
 *   - Appointment counts by status (overall & today IST) + check-ins count
 *   - Internal ledger consistency checks
 *
 * CLI:
 *   node qa/oracle_recompute.js --input <backup.json> [--expected <kpis.json>] [--today DD/MM/YYYY] [--out <out.json>]
 *   node qa/oracle_recompute.js --self-test
 *   node qa/oracle_recompute.js --self-test-fail
 */
const fs = require('fs');
const path = require('path');

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONEY_EPS = 0.015;

function roundCurrency(n) {
  const num = Number(n || 0);
  return Number.isFinite(num) ? Math.round((num + Number.EPSILON) * 100) / 100 : 0;
}

function istTodayDmy(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const m = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${m.day}/${m.month}/${m.year}`;
}

function formatDisplayDate(dmy) {
  const m = String(dmy || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return String(dmy || '');
  const idx = parseInt(m[2], 10) - 1;
  return `${m[1]} ${MONTHS_SHORT[idx] || m[2]} ${m[3]}`;
}

function normalizeDateDmy(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (m) return `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}`;
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/);
  if (m) {
    const idx = MONTHS_SHORT.findIndex(x => x.toLowerCase() === m[2].slice(0, 3).toLowerCase());
    if (idx >= 0) return `${m[1].padStart(2, '0')}/${String(idx + 1).padStart(2, '0')}/${m[3]}`;
  }
  return s;
}

function extractState(rawJson) {
  if (!rawJson || typeof rawJson !== 'object' || Array.isArray(rawJson)) {
    throw new Error('Backup JSON must be an object');
  }
  const st = (rawJson.state && typeof rawJson.state === 'object' && !Array.isArray(rawJson.state))
    ? rawJson.state
    : rawJson;
  if (!Array.isArray(st.patients) || !Array.isArray(st.appointments)) {
    throw new Error('Invalid Dentagram backup format: patients[] and appointments[] are required');
  }
  return st;
}

function recomputeBackup(rawJson, options = {}) {
  const state = extractState(rawJson);
  const todayDmy = normalizeDateDmy(options.todayDmy || istTodayDmy());
  const todayDisplay = formatDisplayDate(todayDmy);

  const locations = Array.isArray(state.locationsList) ? state.locationsList : [];
  const branchNameById = new Map();
  for (const loc of locations) {
    if (loc && loc.id !== undefined) {
      branchNameById.set(String(loc.id), String(loc.name || loc.id));
    }
  }

  const patientsById = new Map();
  const perPatient = {};
  const perBranch = {};

  function ensureBranch(locId, locName = '') {
    const id = String(locId || 'loc-1');
    if (!perBranch[id]) {
      perBranch[id] = {
        locationId: id,
        branchName: branchNameById.get(id) || locName || id,
        activePatients: 0,
        inactivePatients: 0,
        appointmentCount: 0,
        todayAppointments: 0,
        totalBilled: 0,
        totalCollected: 0,
        todayCollected: 0,
        pendingBalance: 0,
        voidedAmount: 0,
        refundedAmount: 0
      };
    }
    return perBranch[id];
  }

  for (const loc of locations) {
    ensureBranch(loc.id, loc.name);
  }

  let activePatients = 0;
  let inactivePatients = 0;
  let deletedPatients = 0;

  for (const p of state.patients || []) {
    if (!p || p.id === undefined) continue;
    if (p.deleted === true || String(p.status || '').toLowerCase() === 'deleted') {
      deletedPatients++;
      continue;
    }
    const pid = String(p.id);
    const isActive = p.active !== false && p.active !== 0;
    const locId = String(p.locationId || 'loc-1');
    const locName = String(p.locationName || '');
    const fullName = String(p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim() || pid);

    patientsById.set(pid, {
      id: pid,
      name: fullName,
      active: isActive,
      locationId: locId,
      locationName: locName
    });

    const br = ensureBranch(locId, locName);
    if (isActive) {
      activePatients++;
      br.activePatients++;
    } else {
      inactivePatients++;
      br.inactivePatients++;
    }

    perPatient[pid] = {
      patientId: pid,
      name: fullName,
      active: isActive,
      locationId: locId,
      billCount: 0,
      voidedCount: 0,
      deletedCount: 0,
      refundedCount: 0,
      totalBilled: 0,
      totalCollected: 0,
      pendingBalance: 0,
      voidedAmount: 0,
      refundedAmount: 0
    };
  }

  // Appointments by status & today active appointments
  const appointmentsByStatus = {};
  const todayAppointmentsByStatus = {};
  const orphanedAppointments = [];
  const checkedInApptIds = new Set();
  const checkedInApptEntries = [];
  let todayAppointmentsActive = 0;
  let totalAppointments = 0;

  for (const a of state.appointments || []) {
    if (!a) continue;
    if (a.deleted === true || String(a.status || '').toLowerCase() === 'deleted') continue;
    totalAppointments++;

    const pid = String(a.patientId || '');
    const pt = patientsById.get(pid);
    if (pid && !pt) orphanedAppointments.push(String(a.id || ''));

    const rawStatus = String(a.status || 'Confirmed').trim() || 'Confirmed';
    const normStatus = rawStatus;
    appointmentsByStatus[normStatus] = (appointmentsByStatus[normStatus] || 0) + 1;

    const aDate = normalizeDateDmy(a.date || '');
    const isToday = aDate === todayDmy;
    if (isToday) {
      todayAppointmentsByStatus[normStatus] = (todayAppointmentsByStatus[normStatus] || 0) + 1;
    }

    const locId = String(a.locationId || pt?.locationId || 'loc-1');
    const br = ensureBranch(locId, a.locationName || pt?.locationName || '');
    br.appointmentCount++;

    const isCancelled = rawStatus.toLowerCase() === 'cancelled';
    const isPatientActive = !pt || pt.active;
    if (isToday && !isCancelled && isPatientActive) {
      todayAppointmentsActive++;
      br.todayAppointments++;
      if (rawStatus.toLowerCase() === 'checked in' && a.id) {
        checkedInApptIds.add(String(a.id));
        checkedInApptEntries.push({ appointmentId: String(a.id), patientId: pid });
      }
    }
  }

  // Check-ins count (matching mergeCheckedInAppointmentsIntoCheckins for today IST)
  const checkinKeys = new Set();
  const orphanedCheckins = [];
  for (const c of state.checkins || []) {
    if (!c) continue;
    const pid = String(c.patientId || '');
    const pt = patientsById.get(pid);
    if (pid && !pt) orphanedCheckins.push(String(c.checkInId || c.id || pid));
    if (pt && !pt.active) continue;
    const cDate = normalizeDateDmy(c.checkinDate || c.date || '');
    if (cDate && cDate !== todayDmy) continue;
    const aid = String(c.appointmentId || '');
    checkinKeys.add(aid ? `a:${aid}` : `p:${pid}`);
  }
  for (const ca of checkedInApptEntries) {
    checkinKeys.add(`a:${ca.appointmentId}`);
  }

  // Bills & Payments & Refunds & Deleted handling
  let totalBilled = 0;
  let totalCollected = 0;
  let todayCollected = 0;
  let pendingBalance = 0;
  let voidedAmount = 0;
  let voidedCount = 0;
  let voidedPriorPaid = 0;
  let refundedAmount = 0;
  let refundCount = 0;
  let deletedBillsAmount = 0;
  let deletedBillsCount = 0;
  let inactivePatientsBilled = 0;
  let inactivePatientsCollected = 0;
  let inactivePatientsPending = 0;
  let activeBillCount = 0;

  const anomalies = {
    billBalanceMismatches: [],
    overpaidBills: [],
    paymentSumMismatches: [],
    orphanedBills: [],
    orphanedAppointments,
    orphanedCheckins
  };

  const billsMap = state.patientBills && typeof state.patientBills === 'object' ? state.patientBills : {};
  for (const [mapPid, list] of Object.entries(billsMap)) {
    const bills = Array.isArray(list) ? list : [];
    for (const b of bills) {
      if (!b) continue;
      const pid = String(b.patientId || mapPid || '');
      const pt = patientsById.get(pid);
      if (pid && !pt) {
        anomalies.orphanedBills.push({ billId: String(b.id || ''), patientId: pid, amount: roundCurrency(b.amount || 0) });
      }
      if (!perPatient[pid]) {
        perPatient[pid] = {
          patientId: pid,
          name: pt?.name || `(orphan:${pid})`,
          active: !pt || pt.active,
          locationId: pt?.locationId || 'loc-1',
          billCount: 0,
          voidedCount: 0,
          deletedCount: 0,
          refundedCount: 0,
          totalBilled: 0,
          totalCollected: 0,
          pendingBalance: 0,
          voidedAmount: 0,
          refundedAmount: 0
        };
      }
      const pRec = perPatient[pid];
      const locId = String(b.locationId || pt?.locationId || 'loc-1');
      const br = ensureBranch(locId, pt?.locationName || '');

      const statusLower = String(b.status || '').trim().toLowerCase();
      const amount = roundCurrency(b.amount !== undefined ? b.amount : (b.total || 0));
      const paid = roundCurrency(b.paid || 0);
      const rawBal = b.balance !== undefined && b.balance !== null ? roundCurrency(b.balance) : roundCurrency(Math.max(0, amount - paid));

      // Deleted bill handling
      if (b.deleted === true || statusLower === 'deleted') {
        deletedBillsCount++;
        deletedBillsAmount = roundCurrency(deletedBillsAmount + amount);
        pRec.deletedCount++;
        continue;
      }

      // Refunded bill / negative refund entry handling
      if (statusLower === 'refunded' || String(b.type || '').toLowerCase() === 'refund' || amount < 0) {
        const refAmt = roundCurrency(Math.abs(b.refundAmount !== undefined ? b.refundAmount : (amount < 0 ? amount : paid)));
        refundCount++;
        refundedAmount = roundCurrency(refundedAmount + refAmt);
        pRec.refundedCount++;
        pRec.refundedAmount = roundCurrency(pRec.refundedAmount + refAmt);
        br.refundedAmount = roundCurrency(br.refundedAmount + refAmt);
        continue;
      }

      // Voided bill handling
      if (b.voided === true || statusLower === 'voided') {
        voidedCount++;
        voidedAmount = roundCurrency(voidedAmount + amount);
        if (paid > 0) voidedPriorPaid = roundCurrency(voidedPriorPaid + paid);
        pRec.voidedCount++;
        pRec.voidedAmount = roundCurrency(pRec.voidedAmount + amount);
        br.voidedAmount = roundCurrency(br.voidedAmount + amount);
        continue;
      }

      // Inspect bill_payments[] if present
      let billToday = 0;
      const pays = Array.isArray(b.payments) ? b.payments : [];
      if (pays.length > 0) {
        let sumPays = 0;
        let sumTodayPays = 0;
        for (const pay of pays) {
          if (!pay || pay.deleted === true) continue;
          const pAmt = roundCurrency(pay.amount || 0);
          if (String(pay.type || '').toLowerCase() === 'refund' || pAmt < 0) {
            const ref = roundCurrency(Math.abs(pAmt));
            refundCount++;
            refundedAmount = roundCurrency(refundedAmount + ref);
            pRec.refundedCount++;
            pRec.refundedAmount = roundCurrency(pRec.refundedAmount + ref);
            sumPays = roundCurrency(sumPays - ref);
            continue;
          }
          sumPays = roundCurrency(sumPays + pAmt);
          const payDate = normalizeDateDmy(pay.date || pay.paidDate || '');
          if (payDate === todayDmy || String(pay.date || '') === todayDisplay) {
            sumTodayPays = roundCurrency(sumTodayPays + pAmt);
          }
        }
        if (Math.abs(sumPays - paid) > MONEY_EPS) {
          anomalies.paymentSumMismatches.push({
            billId: String(b.id || ''),
            patientId: pid,
            storedPaid: paid,
            sumPayments: sumPays
          });
        }
        billToday = roundCurrency(Math.min(Math.max(0, paid), sumTodayPays));
      } else {
        const bDate = normalizeDateDmy(b.date || '');
        if (bDate === todayDmy || String(b.date || '') === todayDisplay) {
          billToday = roundCurrency(Math.max(0, paid));
        }
      }

      const expectedBal = roundCurrency(Math.max(0, amount - paid));
      if (paid > amount + MONEY_EPS) {
        anomalies.overpaidBills.push({ billId: String(b.id || ''), patientId: pid, amount, paid });
      }
      if (Math.abs(rawBal - expectedBal) > MONEY_EPS) {
        anomalies.billBalanceMismatches.push({
          billId: String(b.id || ''),
          patientId: pid,
          storedBalance: rawBal,
          expectedBalance: expectedBal
        });
      }

      pRec.billCount++;
      pRec.totalBilled = roundCurrency(pRec.totalBilled + amount);
      pRec.totalCollected = roundCurrency(pRec.totalCollected + paid);
      pRec.pendingBalance = roundCurrency(pRec.pendingBalance + expectedBal);

      const isPatientActive = !pt || pt.active;
      if (!isPatientActive) {
        inactivePatientsBilled = roundCurrency(inactivePatientsBilled + amount);
        inactivePatientsCollected = roundCurrency(inactivePatientsCollected + paid);
        inactivePatientsPending = roundCurrency(inactivePatientsPending + expectedBal);
        continue;
      }

      activeBillCount++;
      totalBilled = roundCurrency(totalBilled + amount);
      totalCollected = roundCurrency(totalCollected + paid);
      todayCollected = roundCurrency(todayCollected + billToday);
      pendingBalance = roundCurrency(pendingBalance + expectedBal);

      br.totalBilled = roundCurrency(br.totalBilled + amount);
      br.totalCollected = roundCurrency(br.totalCollected + paid);
      br.todayCollected = roundCurrency(br.todayCollected + billToday);
      br.pendingBalance = roundCurrency(br.pendingBalance + expectedBal);
    }
  }

  // Wallet refunds (if present in backup)
  for (const tx of state.walletTransactions || []) {
    if (!tx) continue;
    const tType = String(tx.type || '').toLowerCase();
    const amt = roundCurrency(tx.amount || 0);
    if (tType === 'refund' || amt < 0) {
      refundCount++;
      refundedAmount = roundCurrency(refundedAmount + Math.abs(amt));
    }
  }

  return {
    todayDmy,
    summary: {
      activePatients,
      inactivePatients,
      deletedPatients,
      totalPatients: activePatients + inactivePatients,
      todayAppointments: todayAppointmentsActive,
      totalAppointments,
      checkinsCount: checkinKeys.size,
      activeBillCount,
      totalBilled,
      totalCollected,
      todayCollected,
      pendingBalance,
      totalPending: pendingBalance,
      voidedAmount,
      voidedCount,
      voidedPriorPaid,
      refundedAmount,
      refundCount,
      deletedBillsAmount,
      deletedBillsCount,
      inactivePatientsBilled,
      inactivePatientsCollected,
      inactivePatientsPending
    },
    appointmentsByStatus,
    todayAppointmentsByStatus,
    perPatient,
    perBranch,
    anomalies
  };
}

function compareWithExpected(recomputed, expectedInput) {
  const exp = (expectedInput && expectedInput.kpis) ? expectedInput.kpis : (expectedInput || {});
  const s = recomputed.summary;
  const mismatches = [];
  const checkedFields = [];

  const checkNum = (field, actualVal, expectedVal, isMoney = false) => {
    if (expectedVal === undefined || expectedVal === null) return;
    checkedFields.push(field);
    const a = isMoney ? roundCurrency(actualVal) : Number(actualVal);
    const e = isMoney ? roundCurrency(expectedVal) : Number(expectedVal);
    const tol = isMoney ? MONEY_EPS : 0;
    if (!Number.isFinite(e) || Math.abs(a - e) > tol) {
      mismatches.push({
        field,
        expected: e,
        recomputed: a,
        delta: roundCurrency(a - e)
      });
    }
  };

  checkNum('activePatients', s.activePatients, exp.activePatients, false);
  checkNum('inactivePatients', s.inactivePatients, exp.inactivePatients, false);
  checkNum('todayAppointments', s.todayAppointments, exp.todayAppointments, false);
  checkNum('checkinsCount', s.checkinsCount, exp.checkinsCount, false);
  checkNum('totalBilled', s.totalBilled, exp.totalBilled, true);
  checkNum('totalCollected', s.totalCollected, exp.totalCollected, true);
  checkNum('todayCollected', s.todayCollected, exp.todayCollected, true);
  checkNum('pendingBalance', s.pendingBalance, exp.pendingBalance !== undefined ? exp.pendingBalance : exp.totalPending, true);
  checkNum('voidedAmount', s.voidedAmount, exp.voidedAmount, true);
  checkNum('refundedAmount', s.refundedAmount, exp.refundedAmount, true);
  checkNum('deletedBillsCount', s.deletedBillsCount, exp.deletedBillsCount, false);

  if (exp.appointmentsByStatus && typeof exp.appointmentsByStatus === 'object') {
    for (const [status, expCount] of Object.entries(exp.appointmentsByStatus)) {
      checkedFields.push(`appointmentsByStatus.${status}`);
      const actualCount = Number(recomputed.appointmentsByStatus[status] || 0);
      if (actualCount !== Number(expCount)) {
        mismatches.push({
          field: `appointmentsByStatus.${status}`,
          expected: Number(expCount),
          recomputed: actualCount,
          delta: actualCount - Number(expCount)
        });
      }
    }
  }

  if (exp.perBranch && typeof exp.perBranch === 'object') {
    for (const [locId, expBr] of Object.entries(exp.perBranch)) {
      const actBr = recomputed.perBranch[locId];
      if (!actBr) {
        checkedFields.push(`perBranch.${locId}`);
        mismatches.push({ field: `perBranch.${locId}`, expected: expBr, recomputed: null, delta: null });
        continue;
      }
      checkNum(`perBranch.${locId}.totalCollected`, actBr.totalCollected, expBr.totalCollected, true);
      checkNum(`perBranch.${locId}.pendingBalance`, actBr.pendingBalance, expBr.pendingBalance, true);
      checkNum(`perBranch.${locId}.totalBilled`, actBr.totalBilled, expBr.totalBilled, true);
    }
  }

  return {
    ok: mismatches.length === 0,
    checkedFields,
    mismatches
  };
}

function buildSelfTestFixture(todayDmy = '12/12/2026') {
  return {
    ok: true,
    version: 2,
    state: {
      locationsList: [
        { id: 'loc-1', name: 'RS Puram' },
        { id: 'loc-2', name: 'Peelamedu' }
      ],
      patients: [
        { id: 'p1', fullName: 'Karthik Subramanian', active: true, locationId: 'loc-1' },
        { id: 'p2', fullName: 'Meenakshi Sundaram', active: true, locationId: 'loc-2' },
        { id: 'p3', fullName: 'Inactive Patient', active: false, locationId: 'loc-1' }
      ],
      appointments: [
        { id: 'a1', patientId: 'p1', date: todayDmy, status: 'Confirmed', locationId: 'loc-1' },
        { id: 'a2', patientId: 'p2', date: todayDmy, status: 'Checked In', locationId: 'loc-2' },
        { id: 'a3', patientId: 'p1', date: todayDmy, status: 'Cancelled', locationId: 'loc-1' },
        { id: 'a4', patientId: 'p2', date: '10/12/2026', status: 'Completed', locationId: 'loc-2' },
        { id: 'a5', patientId: 'p3', date: todayDmy, status: 'Confirmed', locationId: 'loc-1' } // inactive excluded from todayAppointments
      ],
      checkins: [
        { checkInId: 'c1', patientId: 'p1', appointmentId: 'a1', checkinDate: todayDmy }
      ],
      patientBills: {
        p1: [
          {
            id: 'b1', date: '10/12/2026', amount: 1500.50, paid: 1000.25, balance: 500.25, status: 'Partial',
            payments: [
              { id: 'pay1', date: '10/12/2026', amount: 400.00 },
              { id: 'pay2', date: todayDmy, amount: 600.25 }
            ]
          },
          { id: 'b2', date: todayDmy, amount: 500.00, paid: 0, balance: 0, status: 'Voided' },
          { id: 'b3', date: todayDmy, amount: 250.00, paid: 250.00, balance: 0, status: 'Refunded' }
        ],
        p2: [
          { id: 'b4', date: todayDmy, amount: 2000.00, paid: 2000.00, balance: 0, status: 'Paid' },
          { id: 'b5', date: todayDmy, amount: 300.00, paid: 0, balance: 300.00, status: 'Deleted', deleted: true }
        ],
        p3: [
          { id: 'b6', date: todayDmy, amount: 900.00, paid: 450.00, balance: 450.00, status: 'Partial' }
        ]
      }
    }
  };
}

function runSelfTest(injectWrong = false) {
  const todayDmy = '12/12/2026';
  const fixture = buildSelfTestFixture(todayDmy);
  const recomputed = recomputeBackup(fixture, { todayDmy });

  const exactExpected = {
    activePatients: 2,
    inactivePatients: 1,
    todayAppointments: 2,
    checkinsCount: 2,
    totalBilled: 3500.50,
    totalCollected: 3000.25,
    todayCollected: 2600.25,
    pendingBalance: 500.25,
    voidedAmount: 500.00,
    refundedAmount: 250.00,
    deletedBillsCount: 1,
    appointmentsByStatus: {
      Confirmed: 2,
      'Checked In': 1,
      Cancelled: 1,
      Completed: 1
    },
    perBranch: {
      'loc-1': { totalBilled: 1500.50, totalCollected: 1000.25, pendingBalance: 500.25 },
      'loc-2': { totalBilled: 2000.00, totalCollected: 2000.00, pendingBalance: 0 }
    }
  };

  if (!injectWrong) {
    const cmp = compareWithExpected(recomputed, exactExpected);
    return {
      mode: 'self-test',
      ok: cmp.ok,
      checkedFields: cmp.checkedFields.length,
      mismatches: cmp.mismatches,
      recomputedSummary: recomputed.summary,
      appointmentsByStatus: recomputed.appointmentsByStatus
    };
  }

  // Rule 4 Negative Self-Test: inject deliberately wrong expectations
  const wrongExpected = {
    ...exactExpected,
    activePatients: 99,
    totalCollected: 3001.25,
    pendingBalance: 400.25,
    voidedAmount: 0,
    appointmentsByStatus: { ...exactExpected.appointmentsByStatus, Completed: 7 }
  };
  const cmp = compareWithExpected(recomputed, wrongExpected);
  return {
    mode: 'self-test-fail',
    ok: cmp.ok,
    caughtDeliberateMismatch: !cmp.ok && cmp.mismatches.length >= 5,
    mismatchCount: cmp.mismatches.length,
    mismatches: cmp.mismatches
  };
}

function parseCliArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--self-test') args.selfTest = true;
    else if (a === '--self-test-fail') args.selfTestFail = true;
    else if (a.startsWith('--input=')) args.input = a.slice(8);
    else if (a === '--input' && argv[i + 1]) args.input = argv[++i];
    else if (a.startsWith('--expected=')) args.expected = a.slice(11);
    else if (a === '--expected' && argv[i + 1]) args.expected = argv[++i];
    else if (a.startsWith('--today=')) args.today = a.slice(8);
    else if (a === '--today' && argv[i + 1]) args.today = argv[++i];
    else if (a.startsWith('--out=')) args.out = a.slice(6);
    else if (a === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (!a.startsWith('--')) args._.push(a);
  }
  if (!args.input && args._.length) args.input = args._[0];
  return args;
}

if (require.main === module) {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.selfTest) {
    const res = runSelfTest(false);
    if (args.out) {
      fs.mkdirSync(path.dirname(args.out), { recursive: true });
      fs.writeFileSync(args.out, JSON.stringify(res, null, 2), 'utf8');
    }
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  }
  if (args.selfTestFail) {
    const res = runSelfTest(true);
    if (args.out) {
      fs.mkdirSync(path.dirname(args.out), { recursive: true });
      fs.writeFileSync(args.out, JSON.stringify(res, null, 2), 'utf8');
    }
    console.log(JSON.stringify(res, null, 2));
    // Negative self-test proves the oracle FAILS (non-zero exit) when given wrong expectations
    process.exit(res.ok ? 0 : 1);
  }
  if (!args.input) {
    console.error('Usage: node qa/oracle_recompute.js --input <backup.json> [--expected <kpis.json>] [--today DD/MM/YYYY] [--out <out.json>] | --self-test | --self-test-fail');
    process.exit(2);
  }
  const raw = JSON.parse(fs.readFileSync(path.resolve(args.input), 'utf8'));
  const recomputed = recomputeBackup(raw, { todayDmy: args.today });
  let comparison = null;
  if (args.expected) {
    const expObj = fs.existsSync(args.expected)
      ? JSON.parse(fs.readFileSync(path.resolve(args.expected), 'utf8'))
      : JSON.parse(args.expected);
    comparison = compareWithExpected(recomputed, expObj);
  }
  const output = { recomputed, comparison };
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(output, null, 2), 'utf8');
  }
  console.log(JSON.stringify(output, null, 2));
  if (comparison && !comparison.ok) process.exit(1);
}

module.exports = {
  roundCurrency,
  istTodayDmy,
  formatDisplayDate,
  normalizeDateDmy,
  extractState,
  recomputeBackup,
  compareWithExpected,
  buildSelfTestFixture,
  runSelfTest
};
