const store = require('../../lib/store');
const {
  requireTenantId,
  newId,
  safeJsonParse,
  touchSavedAtStmt
} = require('./core');
const {
  rowToExam,
  rowToDentalCondition,
  rowToDentalProcedure,
  rowToPrescription,
  rowToNote
} = require('./mappers');

const BILLING_UNITS = ['tooth', 'quadrant', 'arch', 'visit', 'package'];

function normalizeBillingUnit(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/^per[_\s-]+/, '');
  if (s === 'quad' || s === 'quadrant') return 'quadrant';
  if (s === 'arch') return 'arch';
  if (s === 'visit' || s === 'session') return 'visit';
  if (s === 'package' || s === 'flat' || s === 'flatpackage') return 'package';
  return 'tooth';
}

function calcProcedureTotal(unitCost, billingUnit, toothCount) {
  const u = Number(unitCost);
  if (!Number.isFinite(u) || u < 0) return 0;
  const unit = normalizeBillingUnit(billingUnit);
  const count = Math.max(1, Math.floor(Number(toothCount) || 1));
  return store.roundCurrency(unit === 'tooth' ? u * count : u);
}

function parseStagesJson(raw) {
  const arr = Array.isArray(raw) ? raw : safeJsonParse(raw, []);
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const s of arr.slice(0, 20)) {
    if (!s || typeof s !== 'object') continue;
    const label = String(s.label || s.name || '').trim().slice(0, 120);
    if (!label) continue;
    const item = {
      key: String(s.key || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `step_${out.length + 1}`).slice(0, 60),
      label,
      done: Boolean(s.done),
      date: String(s.date || '').trim().slice(0, 30),
      note: String(s.note || '').trim().slice(0, 240)
    };
    if (Array.isArray(s.canals) && s.canals.length) {
      item.canals = s.canals.slice(0, 8).map((c) => ({
        name: String((c && c.name) || '').trim().slice(0, 16),
        wl: String((c && c.wl) || '').trim().slice(0, 20),
        cone: String((c && c.cone) || '').trim().slice(0, 24)
      })).filter((c) => c.name);
    }
    out.push(item);
  }
  return out;
}

function enrichProcedureRow(r) {
  const base = rowToDentalProcedure(r);
  const gstRaw = r.gst_rate;
  const gstRate = (gstRaw === null || gstRaw === undefined || gstRaw === '')
    ? null
    : (Number.isFinite(Number(gstRaw)) ? Number(gstRaw) : null);
  return {
    ...base,
    sourceConditionId: String(r.source_condition_id || ''),
    billingUnit: normalizeBillingUnit(r.billing_unit || 'tooth'),
    stages: parseStagesJson(r.stages_json || '[]'),
    doctorId: String(r.doctor_id || ''),
    hsnSac: String(r.hsn_sac || ''),
    gstRate
  };
}

function enrichPrescriptionRow(r) {
  const base = rowToPrescription(r);
  const durRaw = r.duration_days;
  const durationDays = (durRaw === null || durRaw === undefined || durRaw === '')
    ? null
    : (Number.isFinite(Number(durRaw)) && Number(durRaw) > 0 ? Math.floor(Number(durRaw)) : null);
  return {
    ...base,
    qty: String(r.qty || ''),
    mAN: String(r.m_a_n || ''),
    foodTiming: String(r.food_timing || ''),
    durationDays
  };
}

function parseDateToIstMidnightMs(rawDate) {
  const s = String(rawDate || '').trim();
  if (!s) return Number.NaN;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]), m = Number(dmy[2]), y = Number(dmy[3]);
    return Date.UTC(y, m - 1, d, 0, 0, 0) - 5.5 * 3600 * 1000;
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const y = Number(iso[1]), m = Number(iso[2]), d = Number(iso[3]);
    return Date.UTC(y, m - 1, d, 0, 0, 0) - 5.5 * 3600 * 1000;
  }
  const monMap = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const dmon = s.match(/^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})$/);
  if (dmon && monMap[dmon[2].toLowerCase()] !== undefined) {
    return Date.UTC(Number(dmon[3]), monMap[dmon[2].toLowerCase()], Number(dmon[1]), 0, 0, 0) - 5.5 * 3600 * 1000;
  }
  return Number.NaN;
}

function getExamLockInfo(row, nowMs = Date.now()) {
  if (!row) return { locked: false, reason: '', lockedAt: '' };
  const manualLockedAt = String(row.locked_at || row.lockedAt || '').trim();
  if (manualLockedAt) return { locked: true, reason: 'manual', lockedAt: manualLockedAt };
  const examStartMs = parseDateToIstMidnightMs(row.date || '');
  if (Number.isFinite(examStartMs) && nowMs - examStartMs >= 48 * 3600 * 1000) {
    return { locked: true, reason: 'age_48h', lockedAt: new Date(examStartMs + 48 * 3600 * 1000).toISOString() };
  }
  return { locked: false, reason: '', lockedAt: '' };
}

function enrichExamRow(r) {
  const base = rowToExam(r);
  const lockInfo = getExamLockInfo(r);
  return {
    ...base,
    lockedAt: String(r.locked_at || ''),
    isLocked: lockInfo.locked,
    lockReason: lockInfo.reason
  };
}

function rowToAddendum(r) {
  return {
    id: String(r.id),
    examId: String(r.exam_id || ''),
    patientId: String(r.patient_id || ''),
    noteText: String(r.note_text || ''),
    authorId: String(r.author_id || ''),
    authorName: String(r.author_name || ''),
    createdAt: String(r.created_at || '')
  };
}

function rowToPerioChart(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    chartDate: String(r.chart_date || ''),
    data: safeJsonParse(r.data_json, {}),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at || '')
  };
}

async function saveClinicalExam(d1, tenantId, exam, returnList = false) {
  const tid = requireTenantId(tenantId);
  const pid = String(exam.patientId);
  const targetId = String(exam.examId || '').trim();
  let existing = null;
  if (targetId) {
    existing = await d1.prepare(
      `SELECT id, date, notes, bp, pulse, temp, locked_at, chief_complaint, oral_exam, diagnosis, treatment_plan FROM clinical_exams WHERE tenant_id = ? AND patient_id = ? AND id = ? LIMIT 1`
    ).bind(tid, pid, targetId).first();
    if (existing) {
      const lockInfo = getExamLockInfo(existing);
      if (lockInfo.locked) {
        return { locked: true, lockReason: lockInfo.reason, lockedAt: lockInfo.lockedAt, exam: enrichExamRow(existing) };
      }
    }
  }
  const resolvedId = existing ? String(existing.id) : String(exam.id || newId());
  const resolvedDate = existing ? String(existing.date || exam.date || '') : String(exam.date || '');
  const resolvedNotes = exam.notes !== undefined ? String(exam.notes || '') : String(existing ? existing.notes || '' : '');
  const resolvedBp = exam.bp !== undefined ? String(exam.bp || '') : String(existing ? existing.bp || '' : '');
  const resolvedPulse = exam.pulse !== undefined ? String(exam.pulse || '') : String(existing ? existing.pulse || '' : '');
  const resolvedTemp = exam.temp !== undefined ? String(exam.temp || '') : String(existing ? existing.temp || '' : '');

  const writeStmt = existing
    ? d1.prepare(
        `UPDATE clinical_exams
         SET chief_complaint = ?, oral_exam = ?, diagnosis = ?, treatment_plan = ?, notes = ?, bp = ?, pulse = ?, temp = ?
         WHERE tenant_id = ? AND patient_id = ? AND id = ?`
      ).bind(
        String(exam.chiefComplaint || ''), String(exam.oralExam || ''),
        String(exam.diagnosis || ''), String(exam.treatmentPlan || ''),
        resolvedNotes, resolvedBp, resolvedPulse, resolvedTemp,
        tid, pid, resolvedId
      )
    : d1.prepare(
        `INSERT INTO clinical_exams (tenant_id, id, patient_id, date, chief_complaint, oral_exam, diagnosis, treatment_plan, notes, bp, pulse, temp, locked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '')`
      ).bind(
        tid, resolvedId, pid, resolvedDate, String(exam.chiefComplaint || ''), String(exam.oralExam || ''),
        String(exam.diagnosis || ''), String(exam.treatmentPlan || ''),
        resolvedNotes, resolvedBp, resolvedPulse, resolvedTemp
      );

  const stmts = [writeStmt, touchSavedAtStmt(d1, tid)];
  const wantsDetail = returnList === 'detail';
  const wantsList = returnList === true || wantsDetail;
  if (wantsList) {
    stmts.push(d1.prepare(`SELECT * FROM clinical_exams WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, pid));
  }
  const res = await d1.batch(stmts);
  if (wantsDetail) {
    const items = (res[2].results || []).map(enrichExamRow);
    const savedExam = items.find((item) => item.id === resolvedId) || {
      id: resolvedId,
      patientId: pid,
      date: resolvedDate,
      chiefComplaint: String(exam.chiefComplaint || ''),
      oralExam: String(exam.oralExam || ''),
      diagnosis: String(exam.diagnosis || ''),
      treatmentPlan: String(exam.treatmentPlan || ''),
      notes: resolvedNotes,
      bp: resolvedBp,
      pulse: resolvedPulse,
      temp: resolvedTemp,
      lockedAt: '',
      isLocked: false,
      lockReason: ''
    };
    return { id: resolvedId, updated: Boolean(existing), locked: false, exam: savedExam, items };
  }
  return returnList ? (res[2].results || []).map(enrichExamRow) : null;
}

async function lockClinicalExam(d1, tenantId, examId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(examId || '').trim();
  if (!idStr) return null;
  const pid = String(patientId || '').trim();
  const nowIso = new Date().toISOString();
  const stmt = pid
    ? d1.prepare(`UPDATE clinical_exams SET locked_at = CASE WHEN locked_at = '' THEN ? ELSE locked_at END WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(nowIso, tid, idStr, pid)
    : d1.prepare(`UPDATE clinical_exams SET locked_at = CASE WHEN locked_at = '' THEN ? ELSE locked_at END WHERE tenant_id = ? AND id = ?`).bind(nowIso, tid, idStr);
  const res = await d1.batch([
    stmt,
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM clinical_exams WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr)
  ]);
  const row = res[2] && res[2].results && res[2].results[0];
  return row ? enrichExamRow(row) : null;
}

async function listClinicalAddendums(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  if (!pid) return [];
  const res = await d1.prepare(
    `SELECT * FROM clinical_note_addendums WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid ASC`
  ).bind(tid, pid).all();
  return (res.results || []).map(rowToAddendum);
}

async function saveClinicalAddendum(d1, tenantId, rec) {
  const tid = requireTenantId(tenantId);
  const id = String(rec.id || newId());
  const createdAt = String(rec.createdAt || new Date().toISOString());
  const res = await d1.batch([
    d1.prepare(
      `INSERT INTO clinical_note_addendums (tenant_id, id, exam_id, patient_id, note_text, author_id, author_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, id, String(rec.examId || ''), String(rec.patientId || ''), String(rec.noteText || ''),
      String(rec.authorId || ''), String(rec.authorName || 'Doctor'), createdAt
    ),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM clinical_note_addendums WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid ASC`).bind(tid, String(rec.patientId || ''))
  ]);
  const items = (res[2].results || []).map(rowToAddendum);
  const saved = items.find((a) => a.id === id) || {
    id, examId: String(rec.examId || ''), patientId: String(rec.patientId || ''),
    noteText: String(rec.noteText || ''), authorId: String(rec.authorId || ''),
    authorName: String(rec.authorName || 'Doctor'), createdAt
  };
  return { addendum: saved, items };
}

async function listPerioCharts(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  if (!pid) return [];
  const res = await d1.prepare(
    `SELECT * FROM perio_charts WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`
  ).bind(tid, pid).all();
  return (res.results || []).map(rowToPerioChart);
}

async function savePerioChart(d1, tenantId, rec) {
  const tid = requireTenantId(tenantId);
  const id = String(rec.id || newId());
  const createdAt = String(rec.createdAt || new Date().toISOString());
  const dataJson = typeof rec.data === 'string' ? rec.data : JSON.stringify(rec.data || {});
  const res = await d1.batch([
    d1.prepare(
      `INSERT INTO perio_charts (tenant_id, id, patient_id, chart_date, data_json, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         chart_date = excluded.chart_date,
         data_json = excluded.data_json,
         notes = excluded.notes`
    ).bind(tid, id, String(rec.patientId || ''), String(rec.chartDate || ''), dataJson, String(rec.notes || ''), createdAt),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM perio_charts WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(rec.patientId || ''))
  ]);
  const items = (res[2].results || []).map(rowToPerioChart);
  const saved = items.find((c) => c.id === id) || items[0] || null;
  return { chart: saved, items };
}

async function saveProcedure(d1, tenantId, proc, returnMode = null) {
  const tid = requireTenantId(tenantId);
  const catalogCostVal = (proc.catalogCost !== undefined && proc.catalogCost !== null && Number.isFinite(Number(proc.catalogCost)))
    ? store.roundCurrency(Number(proc.catalogCost))
    : null;
  const overrideReason = String(proc.priceOverrideReason || '');
  const overrideBy = String(proc.priceOverrideBy || '');
  const sourceConditionId = String(proc.sourceConditionId || '');
  const billingUnit = normalizeBillingUnit(proc.billingUnit || 'tooth');
  const stagesJson = JSON.stringify(parseStagesJson(proc.stages || []));
  const doctorId = String(proc.doctorId || '');
  const hsnSac = String(proc.hsnSac || '').trim();
  const gstRate = (proc.gstRate !== undefined && proc.gstRate !== null && proc.gstRate !== '' && Number.isFinite(Number(proc.gstRate)))
    ? Math.max(0, Math.min(28, Number(proc.gstRate)))
    : null;
  const stmts = [
    d1.prepare(
      `INSERT INTO dental_procedures (
         tenant_id, id, patient_id, teeth, name, cost, discount, total, notes,
         catalog_cost, price_override_reason, price_override_by,
         source_condition_id, billing_unit, stages_json, doctor_id, hsn_sac, gst_rate
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(proc.id), String(proc.patientId), String(proc.teeth), String(proc.name),
      Number(proc.cost || 0), Number(proc.discount || 0), Number(proc.total || 0), String(proc.notes || ''),
      catalogCostVal, overrideReason, overrideBy,
      sourceConditionId, billingUnit, stagesJson, doctorId, hsnSac, gstRate
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnMode === 'list') stmts.push(d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(proc.patientId)));
  else if (returnMode === 'count') stmts.push(d1.prepare(`SELECT COUNT(*) AS cnt FROM dental_procedures WHERE tenant_id = ? AND patient_id = ?`).bind(tid, String(proc.patientId)));
  const res = await d1.batch(stmts);
  if (returnMode === 'list') return (res[2].results || []).map(enrichProcedureRow);
  if (returnMode === 'count') return Number((res[2].results && res[2].results[0] && res[2].results[0].cnt) || 0);
  return null;
}

async function updateProcedure(d1, tenantId, procId, fields = {}) {
  const tid = requireTenantId(tenantId);
  const idStr = String(procId || '').trim();
  if (!idStr) return null;
  const ex = await d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!ex) return null;
  const name = String(fields.name !== undefined ? fields.name : ex.name || '').trim();
  if (!name) return null;
  const teeth = String(fields.teeth !== undefined ? fields.teeth : ex.teeth || '16').trim() || '16';
  const cost = fields.cost !== undefined ? store.roundCurrency(Math.max(0, Number(fields.cost || 0))) : store.roundCurrency(ex.cost || 0);
  const discount = fields.discount !== undefined ? store.roundCurrency(Math.min(cost, Math.max(0, Number(fields.discount || 0)))) : store.roundCurrency(Math.min(cost, Number(ex.discount || 0)));
  const total = store.roundCurrency(Math.max(0, cost - discount));
  const notes = fields.notes !== undefined ? String(fields.notes) : String(ex.notes || '');
  const catalogCostVal = fields.catalogCost !== undefined
    ? (fields.catalogCost === null || !Number.isFinite(Number(fields.catalogCost)) ? null : store.roundCurrency(Number(fields.catalogCost)))
    : (ex.catalog_cost === null || ex.catalog_cost === undefined ? null : store.roundCurrency(ex.catalog_cost));
  const overrideReason = fields.priceOverrideReason !== undefined ? String(fields.priceOverrideReason || '') : String(ex.price_override_reason || '');
  const overrideBy = fields.priceOverrideBy !== undefined ? String(fields.priceOverrideBy || '') : String(ex.price_override_by || '');
  const billingUnit = fields.billingUnit !== undefined ? normalizeBillingUnit(fields.billingUnit) : normalizeBillingUnit(ex.billing_unit || 'tooth');
  const stagesJson = fields.stages !== undefined ? JSON.stringify(parseStagesJson(fields.stages)) : String(ex.stages_json || '[]');
  const doctorId = fields.doctorId !== undefined ? String(fields.doctorId || '') : String(ex.doctor_id || '');
  const hsnSac = fields.hsnSac !== undefined ? String(fields.hsnSac || '').trim() : String(ex.hsn_sac || '');
  const gstRate = fields.gstRate !== undefined
    ? (fields.gstRate === null || fields.gstRate === '' || !Number.isFinite(Number(fields.gstRate)) ? null : Math.max(0, Math.min(28, Number(fields.gstRate))))
    : (ex.gst_rate === null || ex.gst_rate === undefined || ex.gst_rate === '' ? null : Number(ex.gst_rate));
  const res = await d1.batch([
    d1.prepare(`UPDATE dental_procedures SET teeth = ?, name = ?, cost = ?, discount = ?, total = ?, notes = ?, catalog_cost = ?, price_override_reason = ?, price_override_by = ?, billing_unit = ?, stages_json = ?, doctor_id = ?, hsn_sac = ?, gst_rate = ? WHERE tenant_id = ? AND id = ?`).bind(
      teeth, name, cost, discount, total, notes, catalogCostVal, overrideReason, overrideBy, billingUnit, stagesJson, doctorId, hsnSac, gstRate, tid, idStr
    ),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr)
  ]);
  const updated = res[2] && res[2].results && res[2].results[0];
  return updated ? enrichProcedureRow(updated) : null;
}

async function updateProcedureStages(d1, tenantId, procId, stages) {
  const tid = requireTenantId(tenantId);
  const idStr = String(procId || '').trim();
  if (!idStr) return null;
  const ex = await d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!ex) return null;
  const cleanStages = parseStagesJson(stages);
  const res = await d1.batch([
    d1.prepare(`UPDATE dental_procedures SET stages_json = ? WHERE tenant_id = ? AND id = ?`).bind(JSON.stringify(cleanStages), tid, idStr),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr)
  ]);
  const updated = res[2] && res[2].results && res[2].results[0];
  return updated ? enrichProcedureRow(updated) : null;
}

async function getLinkedProceduresForCondition(d1, tenantId, condId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(condId || '').trim();
  if (!idStr) return [];
  const pid = String(patientId || '').trim();
  const res = pid
    ? await d1.prepare(`SELECT id, teeth, name, total FROM dental_procedures WHERE tenant_id = ? AND source_condition_id = ? AND patient_id = ?`).bind(tid, idStr, pid).all()
    : await d1.prepare(`SELECT id, teeth, name, total FROM dental_procedures WHERE tenant_id = ? AND source_condition_id = ?`).bind(tid, idStr).all();
  return (res.results || []).map((r) => ({
    id: String(r.id),
    teeth: String(r.teeth || ''),
    name: String(r.name || ''),
    total: store.roundCurrency(r.total || 0)
  }));
}

async function deleteProcedure(d1, tenantId, procId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(procId || '').trim();
  if (!idStr) return false;
  const pid = String(patientId || '').trim();
  const delStmt = pid
    ? d1.prepare(`DELETE FROM dental_procedures WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM dental_procedures WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const res = await d1.batch([delStmt, touchSavedAtStmt(d1, tid)]);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

function computeRxQty(mAN, durationDays, explicitQty) {
  const qRaw = String(explicitQty !== undefined && explicitQty !== null ? explicitQty : '').trim();
  if (qRaw) return qRaw.slice(0, 40);
  const man = String(mAN || '').trim();
  const days = Number(durationDays);
  if (man && /^\d+(\.\d+)?-\d+(\.\d+)?-\d+(\.\d+)?$/.test(man) && Number.isFinite(days) && days > 0) {
    const perDay = man.split('-').reduce((sum, part) => sum + Number(part || 0), 0);
    if (perDay > 0) {
      const total = Math.round(perDay * days * 10) / 10;
      return String(total);
    }
  }
  return '';
}

async function savePrescription(d1, tenantId, rx, returnMode = null) {
  const tid = requireTenantId(tenantId);
  const mAN = String(rx.mAN || '').trim().slice(0, 24);
  const foodTiming = String(rx.foodTiming || '').trim().slice(0, 60);
  const durDaysNum = (rx.durationDays !== undefined && rx.durationDays !== null && rx.durationDays !== '' && Number.isFinite(Number(rx.durationDays)))
    ? Math.max(1, Math.min(365, Math.floor(Number(rx.durationDays))))
    : null;
  const qty = computeRxQty(mAN || rx.dosage, durDaysNum, rx.qty);
  const stmts = [
    d1.prepare(
      `INSERT INTO prescriptions (tenant_id, id, patient_id, medicine, dosage, duration, instruction, date, qty, m_a_n, food_timing, duration_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(rx.id), String(rx.patientId), String(rx.medicine), String(rx.dosage), String(rx.duration),
      String(rx.instruction), String(rx.date || ''), qty, mAN, foodTiming, durDaysNum
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnMode === 'list') stmts.push(d1.prepare(`SELECT * FROM prescriptions WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(rx.patientId)));
  else if (returnMode === 'count') stmts.push(d1.prepare(`SELECT COUNT(*) AS cnt FROM prescriptions WHERE tenant_id = ? AND patient_id = ?`).bind(tid, String(rx.patientId)));
  const res = await d1.batch(stmts);
  if (returnMode === 'list') return (res[2].results || []).map(enrichPrescriptionRow);
  if (returnMode === 'count') return Number((res[2].results && res[2].results[0] && res[2].results[0].cnt) || 0);
  return null;
}

async function updatePrescription(d1, tenantId, rxId, fields = {}) {
  const tid = requireTenantId(tenantId);
  const idStr = String(rxId || '').trim();
  if (!idStr) return null;
  const ex = await d1.prepare(`SELECT * FROM prescriptions WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!ex) return null;
  const medicine = String(fields.medicine !== undefined ? fields.medicine : ex.medicine || '').trim();
  if (!medicine) return null;
  const dosage = String(fields.dosage !== undefined ? fields.dosage : ex.dosage || '1-0-1');
  const duration = String(fields.duration !== undefined ? fields.duration : ex.duration || '5 Days');
  const instruction = String(fields.instruction !== undefined ? fields.instruction : ex.instruction || 'After Food');
  const mAN = fields.mAN !== undefined ? String(fields.mAN || '').trim().slice(0, 24) : String(ex.m_a_n || '');
  const foodTiming = fields.foodTiming !== undefined ? String(fields.foodTiming || '').trim().slice(0, 60) : String(ex.food_timing || '');
  const durationDays = fields.durationDays !== undefined
    ? (fields.durationDays === null || fields.durationDays === '' || !Number.isFinite(Number(fields.durationDays)) ? null : Math.max(1, Math.min(365, Math.floor(Number(fields.durationDays)))))
    : (ex.duration_days === null || ex.duration_days === undefined ? null : Number(ex.duration_days));
  const qty = fields.qty !== undefined ? computeRxQty(mAN || dosage, durationDays, fields.qty) : String(ex.qty || computeRxQty(mAN || dosage, durationDays, ''));
  const res = await d1.batch([
    d1.prepare(`UPDATE prescriptions SET medicine = ?, dosage = ?, duration = ?, instruction = ?, qty = ?, m_a_n = ?, food_timing = ?, duration_days = ? WHERE tenant_id = ? AND id = ?`).bind(
      medicine, dosage, duration, instruction, qty, mAN, foodTiming, durationDays, tid, idStr
    ),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM prescriptions WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr)
  ]);
  const updated = res[2] && res[2].results && res[2].results[0];
  return updated ? enrichPrescriptionRow(updated) : null;
}

async function deletePrescription(d1, tenantId, rxId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(rxId || '').trim();
  if (!idStr) return false;
  const pid = String(patientId || '').trim();
  const delStmt = pid
    ? d1.prepare(`DELETE FROM prescriptions WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM prescriptions WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const res = await d1.batch([delStmt, touchSavedAtStmt(d1, tid)]);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

async function saveNote(d1, tenantId, n, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO notes (tenant_id, id, patient_id, consultation_id, arch, teeth, title, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(n.id), String(n.patientId), String(n.consultationId || ''), String(n.arch || 'General'),
      String(n.teeth || ''), String(n.title || ''), String(n.note || ''), String(n.date || ''), String(n.createdAt || '')
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(n.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(rowToNote) : null;
}

async function saveArchNoteAndCondition(d1, tenantId, n, condRec) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO notes (tenant_id, id, patient_id, consultation_id, arch, teeth, title, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(n.id), String(n.patientId), String(n.consultationId || ''), String(n.arch || 'General'),
      String(n.teeth || ''), String(n.title || ''), String(n.note || ''), String(n.date || ''), String(n.createdAt || '')
    )
  ];
  if (condRec) {
    stmts.push(
      d1.prepare(`INSERT INTO dental_conditions (tenant_id, id, patient_id, consultation_id, arch, teeth, condition_id, condition_name, note, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        tid, String(condRec.id), String(condRec.patientId), String(condRec.consultationId || ''), String(condRec.arch || ''),
        String(condRec.teeth || ''), String(condRec.conditionId || ''), String(condRec.conditionName || ''), String(condRec.note || ''), String(condRec.date || '')
      )
    );
  }
  stmts.push(
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND patient_id = ? AND arch = ? COLLATE NOCASE ORDER BY rowid DESC`).bind(tid, String(n.patientId), String(n.arch))
  );
  const res = await d1.batch(stmts);
  const last = res[res.length - 1];
  return (last.results || []).map(rowToNote);
}

async function deleteArchNote(d1, tenantId, noteId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(noteId || '').trim();
  if (!idStr) return false;
  const pid = String(patientId || '').trim();
  const existingNote = pid
    ? await d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND id = ? AND patient_id = ? LIMIT 1`).bind(tid, idStr, pid).first()
    : await d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!existingNote) return false;

  const delStmt = pid
    ? d1.prepare(`DELETE FROM notes WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM notes WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const stmts = [delStmt];

  const rawArch = String(existingNote.arch || '').trim().toLowerCase();
  if (rawArch === 'upper' || rawArch === 'lower') {
    const normArch = rawArch === 'lower' ? 'Lower' : 'Upper';
    const notePid = String(existingNote.patient_id || '').trim();
    const expectedTeeth = String(existingNote.teeth || '').trim() || normArch;
    const expectedCondName = `${normArch} Arch Note`;
    const linkedCondId = `archnote_${idStr}`;
    stmts.push(
      d1.prepare(
        `DELETE FROM dental_conditions
         WHERE tenant_id = ?
           AND id = (
             SELECT id FROM dental_conditions
             WHERE tenant_id = ?
               AND patient_id = ?
               AND (
                 id = ?
                 OR (
                   consultation_id = ?
                   AND lower(arch) = lower(?)
                   AND teeth = ?
                   AND note = ?
                   AND date = ?
                   AND condition_id = ''
                   AND lower(condition_name) = lower(?)
                 )
               )
             ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, rowid DESC
             LIMIT 1
           )`
      ).bind(
        tid,
        tid,
        notePid,
        linkedCondId,
        String(existingNote.consultation_id || ''),
        normArch,
        expectedTeeth,
        String(existingNote.note || ''),
        String(existingNote.date || ''),
        expectedCondName,
        linkedCondId
      )
    );
  }

  stmts.push(touchSavedAtStmt(d1, tid));
  const res = await d1.batch(stmts);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

const VALID_SURFACES = ['M', 'O', 'D', 'B', 'L', 'I'];

function normalizeSurfaces(raw) {
  const tokens = Array.isArray(raw) ? raw.join('') : String(raw || '');
  const upper = tokens.toUpperCase();
  const out = [];
  for (const ch of VALID_SURFACES) {
    if (upper.indexOf(ch) !== -1) out.push(ch);
  }
  return out.join('');
}

async function saveDentalCondition(d1, tenantId, c) {
  const tid = requireTenantId(tenantId);
  const condId = String(c.id || newId());
  const surfaces = normalizeSurfaces(c.surfaces);
  await d1.batch([
    d1.prepare(`INSERT INTO dental_conditions (tenant_id, id, patient_id, consultation_id, arch, teeth, condition_id, condition_name, note, date, surfaces) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, condId, String(c.patientId), String(c.consultationId || ''), String(c.arch || ''), String(c.teeth || ''),
      String(c.conditionId || ''), String(c.conditionName || ''), String(c.note || ''), String(c.date || ''), surfaces
    ),
    touchSavedAtStmt(d1, tid)
  ]);
  return condId;
}

async function clearDentalConditions(d1, tenantId, pid, opts = {}) {
  if (!opts || opts.explicitClearAll !== true) {
    throw new Error('Explicit confirmation required to clear all dental conditions.');
  }
  const tid = requireTenantId(tenantId);
  await d1.batch([
    d1.prepare(`DELETE FROM dental_conditions WHERE tenant_id = ? AND patient_id = ?`).bind(tid, String(pid)),
    touchSavedAtStmt(d1, tid)
  ]);
}

async function updateDentalCondition(d1, tenantId, condId, fields = {}) {
  const tid = requireTenantId(tenantId);
  const idStr = String(condId || '').trim();
  if (!idStr) return null;
  const ex = await d1.prepare(`SELECT * FROM dental_conditions WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!ex) return null;
  const teeth = String(fields.teeth !== undefined ? fields.teeth : ex.teeth || '').replace(/,+$/, '').trim();
  if (!teeth) return null;
  const conditionId = fields.conditionId !== undefined ? String(fields.conditionId) : String(ex.condition_id || '');
  const conditionName = String(fields.conditionName !== undefined ? fields.conditionName : ex.condition_name || '').trim() || String(ex.condition_name || 'Caries');
  const note = fields.note !== undefined ? String(fields.note) : String(ex.note || '');
  const surfaces = fields.surfaces !== undefined ? normalizeSurfaces(fields.surfaces) : normalizeSurfaces(ex.surfaces || '');
  const res = await d1.batch([
    d1.prepare(`UPDATE dental_conditions SET teeth = ?, condition_id = ?, condition_name = ?, note = ?, surfaces = ? WHERE tenant_id = ? AND id = ?`).bind(
      teeth, conditionId, conditionName, note, surfaces, tid, idStr
    ),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM dental_conditions WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr)
  ]);
  const updated = res[2] && res[2].results && res[2].results[0];
  return updated ? { ...rowToDentalCondition(updated), surfaces: normalizeSurfaces(updated.surfaces || '') } : null;
}

async function deleteDentalCondition(d1, tenantId, condId, patientId = '', opts = {}) {
  const tid = requireTenantId(tenantId);
  const idStr = String(condId || '').trim();
  if (!idStr) return opts && opts.returnDetails ? { deleted: false, deletedLinkedProcedures: 0 } : false;
  const pid = String(patientId || '').trim();
  const delStmt = pid
    ? d1.prepare(`DELETE FROM dental_conditions WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM dental_conditions WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const stmts = [delStmt];
  const delLinked = Boolean(opts && opts.deleteLinkedProcedures);
  if (delLinked) {
    stmts.push(
      pid
        ? d1.prepare(`DELETE FROM dental_procedures WHERE tenant_id = ? AND source_condition_id = ? AND patient_id = ?`).bind(tid, idStr, pid)
        : d1.prepare(`DELETE FROM dental_procedures WHERE tenant_id = ? AND source_condition_id = ?`).bind(tid, idStr)
    );
  }
  stmts.push(touchSavedAtStmt(d1, tid));
  const res = await d1.batch(stmts);
  const deleted = Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
  const deletedLinkedProcedures = delLinked ? Number((res[1] && res[1].meta && res[1].meta.changes) || 0) : 0;
  if (opts && opts.returnDetails) return { deleted, deletedLinkedProcedures };
  return deleted;
}

async function completeConsultation(d1, tenantId, rec, targetApptId, pid, env = null) {
  const tid = requireTenantId(tenantId);
  const normDate = store.normalizeDateDDMMYYYY(rec.date || store.getClinicTodayDDMMYYYY(env), env);
  const stmts = [
    d1.prepare(
      `INSERT INTO consultations (tenant_id, id, patient_id, patient_name, date, followup_date, select_chart, status, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         patient_id = CASE WHEN excluded.patient_id != '' THEN excluded.patient_id ELSE consultations.patient_id END,
         patient_name = CASE WHEN excluded.patient_name != '' THEN excluded.patient_name ELSE consultations.patient_name END,
         date = CASE WHEN excluded.date != '' THEN excluded.date ELSE consultations.date END,
         followup_date = excluded.followup_date,
         select_chart = CASE WHEN excluded.select_chart != '' THEN excluded.select_chart ELSE consultations.select_chart END,
         status = excluded.status,
         completed_at = excluded.completed_at`
    ).bind(
      tid, String(rec.id), String(rec.patientId || ''), String(rec.patientName || ''), normDate,
      String(rec.followupDate || ''), String(rec.selectChart || 'adult'), String(rec.status || 'Completed'), String(rec.completedAt || '')
    )
  ];
  if (pid) {
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    let resolvedApptId = String(targetApptId || '').trim();
    if (!resolvedApptId) {
      const apptRows = await d1.prepare(
        `SELECT id, date, time, status FROM appointments
         WHERE tenant_id = ? AND patient_id = ?
           AND lower(status) NOT IN ('completed','cancelled','no-show','no show')
           AND (lower(status) = 'checked in' OR date = ?)
         ORDER BY CASE WHEN lower(status) = 'checked in' THEN 0 ELSE 1 END, rowid ASC`
      ).bind(tid, String(pid), todayStr).all();
      const sorted = (apptRows.results || []).slice().sort((a, b) => {
        const aChk = String(a.status || '').toLowerCase() === 'checked in' ? 0 : 1;
        const bChk = String(b.status || '').toLowerCase() === 'checked in' ? 0 : 1;
        if (aChk !== bChk) return aChk - bChk;
        return store.compareAppointmentsChronological(a, b);
      });
      if (sorted[0] && sorted[0].id) resolvedApptId = String(sorted[0].id);
    }
    if (resolvedApptId) {
      stmts.push(d1.prepare(`UPDATE appointments SET status = 'Completed' WHERE tenant_id = ? AND id = ? AND lower(status) != 'cancelled'`).bind(tid, resolvedApptId));
      stmts.push(d1.prepare(`DELETE FROM checkins WHERE tenant_id = ? AND (appointment_id = ? OR (appointment_id = '' AND patient_id = ? AND checkin_date = ?))`).bind(tid, resolvedApptId, String(pid), todayStr));
    } else {
      stmts.push(d1.prepare(`DELETE FROM checkins WHERE tenant_id = ? AND patient_id = ? AND checkin_date = ? AND appointment_id = ''`).bind(tid, String(pid), todayStr));
    }
  }
  stmts.push(touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
}

async function reopenConsultation(d1, tenantId, { consultationId = '', patientId = '', appointmentId = '' } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const cid = String(consultationId || '').trim();
  const pid = String(patientId || '').trim();
  const aid = String(appointmentId || '').trim();
  const todayStr = store.getClinicTodayDDMMYYYY(env);

  let row = null;
  if (cid) {
    row = await d1.prepare(`SELECT * FROM consultations WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, cid).first();
  }
  if (!row && pid) {
    row = await d1.prepare(
      `SELECT * FROM consultations WHERE tenant_id = ? AND patient_id = ? AND lower(status) = 'completed' ORDER BY completed_at DESC, rowid DESC LIMIT 1`
    ).bind(tid, pid).first();
  }

  const resolvedCid = row ? String(row.id) : cid;
  const resolvedPid = row ? String(row.patient_id || pid) : pid;

  let revertedApptId = '';
  let apptRow = null;
  if (aid) {
    apptRow = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, aid).first();
  } else if (resolvedPid) {
    apptRow = await d1.prepare(
      `SELECT * FROM appointments WHERE tenant_id = ? AND patient_id = ? AND date = ? AND lower(status) = 'completed' ORDER BY rowid DESC LIMIT 1`
    ).bind(tid, resolvedPid, todayStr).first();
  }

  if (!row && !apptRow) return null;

  const stmts = [];
  if (row) {
    stmts.push(
      d1.prepare(`UPDATE consultations SET status = 'In Progress', completed_at = '' WHERE tenant_id = ? AND id = ?`).bind(tid, resolvedCid)
    );
  }

  if (apptRow && String(apptRow.status || '').toLowerCase() === 'completed') {
    revertedApptId = String(apptRow.id);
    const nextApptStatus = String(apptRow.date || '') === todayStr ? 'Checked In' : 'Confirmed';
    stmts.push(
      d1.prepare(`UPDATE appointments SET status = ? WHERE tenant_id = ? AND id = ?`).bind(nextApptStatus, tid, revertedApptId)
    );
    if (nextApptStatus === 'Checked In' && String(apptRow.patient_id || resolvedPid)) {
      const targetPid = String(apptRow.patient_id || resolvedPid);
      stmts.push(
        d1.prepare(
          `INSERT OR IGNORE INTO checkins (tenant_id, check_in_id, patient_id, patient_name, mobile, doctor_id, doctor_name, time, consultation_code, appointment_id, checkin_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          tid, `reopen-${newId()}`, targetPid,
          String(apptRow.title || (row && row.patient_name) || 'Patient'),
          String(apptRow.mobile || ''),
          String(apptRow.doctor_id || ''),
          String(apptRow.doctor_name || ''),
          String(apptRow.time || ''),
          String(apptRow.consultation_code || 'dental'),
          revertedApptId,
          todayStr
        )
      );
    }
  }

  stmts.push(touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
  return {
    consultationId: resolvedCid,
    patientId: resolvedPid,
    appointmentId: revertedApptId,
    status: 'In Progress'
  };
}

function parseRxKitItems(raw) {
  let arr = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      const parsed = safeJsonParse(trimmed, null);
      if (Array.isArray(parsed)) arr = parsed;
    }
    if (!arr.length && trimmed) {
      arr = trimmed.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    }
  }
  const out = [];
  for (const entry of arr.slice(0, 20)) {
    if (entry && typeof entry === 'object') {
      const med = String(entry.medicine || entry.name || '').trim().slice(0, 160);
      if (!med) continue;
      out.push({
        medicine: med,
        dosage: String(entry.dosage || '1-0-1').trim().slice(0, 80) || '1-0-1',
        duration: String(entry.duration || '5 Days').trim().slice(0, 60) || '5 Days',
        instruction: String(entry.instruction || entry.instructions || 'After Food').trim().slice(0, 160) || 'After Food'
      });
    } else if (typeof entry === 'string') {
      const entryStr = entry.trim();
      if (!entryStr) continue;
      let medicine = entryStr;
      let dosage = '1-0-1';
      let duration = '5 Days';
      let instruction = 'After Food';
      const parenMatch = entryStr.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (parenMatch) {
        medicine = parenMatch[1].trim();
        const parts = parenMatch[2].trim().split(/\s*[x×]\s*|\s*,\s*/i).map((x) => x.trim()).filter(Boolean);
        if (parts[0]) dosage = parts[0];
        if (parts[1]) duration = parts[1];
        if (parts[2]) instruction = parts[2];
      }
      if (medicine) {
        out.push({
          medicine: medicine.slice(0, 160),
          dosage: dosage.slice(0, 80),
          duration: duration.slice(0, 60),
          instruction: instruction.slice(0, 160)
        });
      }
    }
  }
  return out;
}

function formatRxKitItemsSummary(medicines) {
  return (medicines || []).map((m) => {
    const meta = [m.dosage, m.duration, m.instruction].filter(Boolean).join(', ');
    return meta ? `${m.medicine} (${meta})` : m.medicine;
  }).join(', ');
}

function rowToDoctorRxKit(r) {
  const medicines = parseRxKitItems(r.items_json);
  return {
    id: String(r.id),
    doctorId: String(r.doctor_id || ''),
    doctorName: String(r.doctor_name || ''),
    name: String(r.name || ''),
    medicines,
    items: formatRxKitItemsSummary(medicines),
    indications: String(r.indications || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || '')
  };
}

async function listDoctorRxKits(d1, tenantId, doctorId) {
  const tid = requireTenantId(tenantId);
  const did = String(doctorId || tid).trim() || tid;
  const res = await d1.prepare(
    `SELECT * FROM doctor_rx_kits WHERE tenant_id = ? AND doctor_id = ? ORDER BY rowid ASC`
  ).bind(tid, did).all();
  return (res.results || []).map(rowToDoctorRxKit);
}

async function getDoctorRxKitById(d1, tenantId, kitId, doctorId) {
  const tid = requireTenantId(tenantId);
  const kid = String(kitId || '').trim();
  const did = String(doctorId || tid).trim() || tid;
  if (!kid) return null;
  const row = await d1.prepare(
    `SELECT * FROM doctor_rx_kits WHERE tenant_id = ? AND id = ? AND doctor_id = ? LIMIT 1`
  ).bind(tid, kid, did).first();
  return row ? rowToDoctorRxKit(row) : null;
}

async function saveDoctorRxKit(d1, tenantId, kit = {}) {
  const tid = requireTenantId(tenantId);
  const did = String(kit.doctorId || tid).trim() || tid;
  const idStr = String(kit.id || '').trim() || `rxkit_${newId()}`;
  const name = String(kit.name || '').trim().slice(0, 120);
  if (!name) return null;
  const medicines = parseRxKitItems(kit.medicines !== undefined ? kit.medicines : kit.items);
  if (!medicines.length) return null;
  const existing = await d1.prepare(
    `SELECT id, doctor_id, created_at FROM doctor_rx_kits WHERE tenant_id = ? AND id = ? LIMIT 1`
  ).bind(tid, idStr).first();
  if (existing && String(existing.doctor_id) !== did) return null;
  const now = new Date().toISOString();
  const createdAt = (existing && existing.created_at) ? String(existing.created_at) : now;
  const itemsJson = JSON.stringify(medicines);
  const doctorName = String(kit.doctorName || '').trim().slice(0, 120);
  const indications = String(kit.indications || '').trim().slice(0, 240);
  const res = await d1.batch([
    d1.prepare(
      `INSERT INTO doctor_rx_kits (tenant_id, id, doctor_id, doctor_name, name, items_json, indications, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         doctor_name = CASE WHEN excluded.doctor_name != '' THEN excluded.doctor_name ELSE doctor_rx_kits.doctor_name END,
         name = excluded.name,
         items_json = excluded.items_json,
         indications = excluded.indications,
         updated_at = excluded.updated_at`
    ).bind(tid, idStr, did, doctorName, name, itemsJson, indications, createdAt, now),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM doctor_rx_kits WHERE tenant_id = ? AND id = ? AND doctor_id = ? LIMIT 1`).bind(tid, idStr, did)
  ]);
  const saved = res[2] && res[2].results && res[2].results[0];
  return saved ? rowToDoctorRxKit(saved) : null;
}

async function deleteDoctorRxKit(d1, tenantId, kitId, doctorId) {
  const tid = requireTenantId(tenantId);
  const kid = String(kitId || '').trim();
  const did = String(doctorId || tid).trim() || tid;
  if (!kid) return false;
  const res = await d1.batch([
    d1.prepare(`DELETE FROM doctor_rx_kits WHERE tenant_id = ? AND id = ? AND doctor_id = ?`).bind(tid, kid, did),
    touchSavedAtStmt(d1, tid)
  ]);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

module.exports = {
  BILLING_UNITS,
  normalizeBillingUnit,
  calcProcedureTotal,
  parseStagesJson,
  enrichProcedureRow,
  enrichPrescriptionRow,
  getExamLockInfo,
  enrichExamRow,
  saveClinicalExam,
  lockClinicalExam,
  listClinicalAddendums,
  saveClinicalAddendum,
  listPerioCharts,
  savePerioChart,
  saveProcedure,
  updateProcedure,
  updateProcedureStages,
  getLinkedProceduresForCondition,
  deleteProcedure,
  savePrescription,
  updatePrescription,
  deletePrescription,
  saveNote,
  saveArchNoteAndCondition,
  deleteArchNote,
  saveDentalCondition,
  updateDentalCondition,
  clearDentalConditions,
  deleteDentalCondition,
  normalizeSurfaces,
  parseRxKitItems,
  rowToDoctorRxKit,
  listDoctorRxKits,
  getDoctorRxKitById,
  saveDoctorRxKit,
  deleteDoctorRxKit,
  completeConsultation,
  reopenConsultation
};
