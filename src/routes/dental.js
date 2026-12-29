const store = require('../../lib/store');
const shell = require('../../lib/shell');
const sec = require('../security');
const db = require('../db');
const mut = require('../mutations');
const {
  TOKENS_CSS,
  TENANT_FILE_QUOTA_BYTES,
  esc,
  createViews,
  readPage,
  readPartial,
  sendHtml,
  sendPartialHtml,
  sendJson,
  methodNotAllowed,
  parseBody,
  isJsonRequest,
  getRawPatientId,
  parseStrictMoney,
  validateVitalsInput,
  attachKpiHeader
} = require('./shared');

const PRICE_OVERRIDE_ROLES = new Set(['doctor', 'admin', 'owner', 'clinic_admin', 'doctor / clinic admin']);
function isPriceOverrideAuthorized(role) {
  const norm = String(role || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return PRICE_OVERRIDE_ROLES.has(norm);
}

const DENTAL_CONDITION_MAP = {
  '1': 'Caries', '2': 'Fracture', '3': 'Mobility', '4': 'Root Stump', '5': 'Missing Tooth',
  '6': 'Abrasion', '7': 'Attrition', '8': 'Impacted', '9': 'Supra Erupted', '10': 'Periapical Abscess',
  '11': 'Filled', '12': 'RCT', '13': 'Crown', '14': 'Implant'
};

const { normalizeSurfaces } = require('../data/clinical');

async function attachConditionSurfaces(d1, tenantId, patientId, conditions) {
  if (!patientId || !Array.isArray(conditions) || !conditions.length) return;
  const rows = (await d1.prepare(
    `SELECT id, surfaces FROM dental_conditions WHERE tenant_id = ? AND patient_id = ?`
  ).bind(tenantId, String(patientId)).all()).results || [];
  const byId = new Map();
  for (const r of rows) {
    byId.set(String(r.id), normalizeSurfaces(r.surfaces || ''));
  }
  for (const c of conditions) {
    if (c && c.id !== undefined) c.surfaces = byId.get(String(c.id)) || '';
  }
}

async function handleDentalRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, parsedUrl, pathname, query, method, activeKey, finish }) {
  const activeDoctorId = String((doctorAccount && doctorAccount.id) || tenantId);
  const activeDoctorName = String((doctorMeta && doctorMeta.name) || (doctorAccount && doctorAccount.doctorName) || '');

  if (pathname === '/dental/consultation') {
    const requestedPid = getRawPatientId(query);
    const [{ state, pid }, fileUsageBytes, doctorRxKits] = await Promise.all([
      db.loadPatientWithTables(d1, tenantId, requestedPid, {
        doctorMeta,
        catalogs: ['remediesMasterList', 'proceduresMasterList'],
        tables: ['dental_conditions', 'dental_procedures', 'prescriptions', 'clinical_exams', 'notes', 'patient_bills', 'bill_payments', 'patient_estimates', 'patient_conditions', 'patient_files']
      }),
      db.getTenantFileUsageBytes(d1, tenantId),
      db.listDoctorRxKits(d1, tenantId, activeDoctorId)
    ]);
    if (requestedPid && (!pid || !(state.patients || []).some((pt) => pt.id === pid))) {
      return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, doctorMeta), 404, activeKey, doctorMeta));
    }
    await attachConditionSurfaces(d1, tenantId, pid, state.dentalConditions);
    state.packageRemediesList = doctorRxKits;
    state.fileUsageBytes = fileUsageBytes;
    state.fileQuotaBytes = TENANT_FILE_QUOTA_BYTES;
    const views = createViews(state, TOKENS_CSS, env);
    const tabs = [
      views.customizePatientPage(readPartial('dc_section1.html'), pid),
      views.buildProceduresHtml(pid),
      views.buildPrescriptionsHtml(pid),
      views.buildBillingHtml(pid),
      views.buildPreviewAndPrintHtml(pid),
      views.buildConsultationHistoryHtml(pid)
    ];
    let html = readPage('dental_consultation.html');
    const canEditPrice = isPriceOverrideAuthorized(doctorAccount.role);
    html = html.replace('id="dcWorkspace"', `id="dcWorkspace" data-can-edit-price="${canEditPrice ? '1' : '0'}"`);
    tabs.forEach((content, i) => {
      html = html.replace(
        new RegExp(`(<div id="section${i + 1}"[^>]*>)\\s*<\\/div>`),
        (_, openTag) => `${openTag}${content}</div>`
      );
    });
    return finish(sendHtml(views.customizePatientPage(html, pid), 200, activeKey, doctorMeta));
  }

  if (pathname === '/dental/consultationhistory') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['dental_conditions', 'dental_procedures', 'prescriptions', 'clinical_exams', 'notes']
    });
    await attachConditionSurfaces(d1, tenantId, pid, state.dentalConditions);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildConsultationHistoryHtml(pid)));
  }

  if (pathname === '/patient/getaddprocedure') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const procName = sec.clampString(body.name || 'Consultation', 160);
      const catRows = (await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC`).bind(tenantId).all()).results || [];
      const match = catRows.map((r) => db.safeJsonParse(r.data_json, {})).find((p) => String(p.name || '').trim().toLowerCase() === procName.toLowerCase());
      const rawCatCost = match ? Number(String(match.cost || '').replace(/[^\d.]/g, '')) : Number.NaN;
      const matchedCatalogCost = (Number.isFinite(rawCatCost) && rawCatCost >= 0) ? store.roundCurrency(rawCatCost) : null;
      const teethStr = sec.clampString(body.teeth || '16', 40) || '16';
      const toothList = teethStr.split(/[,\s]+/).map((t) => t.trim()).filter(Boolean);
      const parsedCount = Number(body.toothCount || 0);
      const toothCount = (Number.isFinite(parsedCount) && parsedCount >= 1) ? Math.floor(parsedCount) : Math.max(1, toothList.length);
      const expectedCatalogTotal = matchedCatalogCost !== null ? store.roundCurrency(matchedCatalogCost * toothCount) : null;
      const hasClientCost = body.cost !== undefined && String(body.cost).trim() !== '';
      let cost;
      if (hasClientCost) {
        const costCheck = parseStrictMoney(body.cost, 'Procedure cost', { allowZero: true });
        if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
        const matchesCatalog = matchedCatalogCost !== null && (costCheck.value === matchedCatalogCost || costCheck.value === expectedCatalogTotal);
        if (!matchesCatalog && !isPriceOverrideAuthorized(doctorAccount.role)) {
          return finish(sendJson({ ok: false, error: 'Only an authorized doctor or clinic admin may override catalog procedure pricing.' }, 403));
        }
        cost = costCheck.value;
      } else if (expectedCatalogTotal !== null) {
        cost = expectedCatalogTotal;
      } else {
        return finish(sendJson({ ok: false, error: 'Procedure cost is required when not listed in the clinic fee catalog.' }, 400));
      }
      let discount = 0;
      if (body.discount !== undefined && String(body.discount).trim() !== '') {
        const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true });
        if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
        discount = Math.min(cost, discCheck.value);
      }
      const isOverride = matchedCatalogCost !== null && cost !== matchedCatalogCost;
      const procedure = {
        id: db.newId(),
        patientId: patient.id,
        teeth: sec.clampString(body.teeth || '16', 40) || '16',
        name: procName,
        cost,
        discount,
        total: store.roundCurrency(Math.max(0, cost - discount)),
        notes: sec.clampString(body.notes || `Added ${store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))}`, 500),
        catalogCost: matchedCatalogCost,
        priceOverrideReason: isOverride ? sec.clampString(body.overrideReason || body.priceOverrideReason || 'Authorized override', 240) : '',
        priceOverrideBy: isOverride ? sec.clampString(doctorAccount.loginId || doctorAccount.id || '', 80) : ''
      };
      const items = await mut.saveProcedure(d1, tenantId, procedure, 'list');
      return finish(sendJson({ ok: true, message: 'Procedure saved.', procedure, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['proceduresMasterList'],
      tables: ['dental_procedures']
    });
    const items = patient ? (state.dentalProcedures || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', catalog: state.proceduresMasterList, items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildProcedurePanelHtml(patient ? patient.id : '')));
  }

  if (pathname === '/patient/getaddprescription') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const medicine = sec.clampString(body.medicine || body.drugName || '', 160);
      if (!medicine) return finish(sendJson({ ok: false, error: 'Medicine name is required' }, 400));
      const prescription = {
        id: db.newId(),
        patientId: patient.id,
        medicine,
        dosage: sec.clampString(body.dosage || '1-0-1', 80),
        duration: sec.clampString(body.duration || '5 Days', 60),
        instruction: sec.clampString(body.instruction || body.instructions || 'After Food', 160),
        date: store.getClinicTodayDDMMYYYY(env)
      };
      const items = await mut.savePrescription(d1, tenantId, prescription, 'list');
      return finish(sendJson({ ok: true, message: 'Prescription saved.', prescription, items }));
    }
    const [{ state, patient }, doctorRxKits] = await Promise.all([
      db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
        doctorMeta,
        catalogs: ['remediesMasterList'],
        tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
      }),
      db.listDoctorRxKits(d1, tenantId, activeDoctorId)
    ]);
    state.packageRemediesList = doctorRxKits;
    const items = patient ? (state.prescriptions || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', catalog: state.medicinesMasterList, kits: doctorRxKits, items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPrescriptionPanelHtml(patient ? patient.id : '')));
  }

  if (pathname === '/patient/deleteprescription' || pathname === '/dental/deleteprescription') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.prescriptionId || body.rxId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Prescription ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deletePrescription(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Prescription not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const [{ state, pid }, doctorRxKits] = await Promise.all([
        db.loadPatientWithTables(d1, tenantId, patient.id, {
          doctorMeta,
          catalogs: ['remediesMasterList'],
          tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
        }),
        db.listDoctorRxKits(d1, tenantId, activeDoctorId)
      ]);
      state.packageRemediesList = doctorRxKits;
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/deleteprescription' ? v.buildPrescriptionsHtml(pid) : v.buildPrescriptionPanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Prescription deleted.' }));
  }

  if (pathname === '/patient/editprescription' || pathname === '/dental/editprescription') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.prescriptionId || body.rxId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Prescription ID is required.' }, 400));
    const medicine = sec.clampString(body.medicine || body.drugName || '', 160);
    if (!medicine) return finish(sendJson({ ok: false, error: 'Medicine name is required.' }, 400));
    const updated = await mut.updatePrescription(d1, tenantId, id, {
      medicine,
      dosage: body.dosage !== undefined ? sec.clampString(body.dosage, 80) : undefined,
      duration: body.duration !== undefined ? sec.clampString(body.duration, 60) : undefined,
      instruction: (body.instruction !== undefined || body.instructions !== undefined)
        ? sec.clampString(body.instruction ?? body.instructions ?? '', 160)
        : undefined
    });
    if (!updated) return finish(sendJson({ ok: false, error: 'Prescription not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const [{ state, pid }, doctorRxKits] = await Promise.all([
        db.loadPatientWithTables(d1, tenantId, updated.patientId, {
          doctorMeta,
          catalogs: ['remediesMasterList'],
          tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
        }),
        db.listDoctorRxKits(d1, tenantId, activeDoctorId)
      ]);
      state.packageRemediesList = doctorRxKits;
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/editprescription' ? v.buildPrescriptionsHtml(pid) : v.buildPrescriptionPanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, message: 'Prescription updated.', prescription: updated }));
  }

  if (pathname === '/dental/rxkits' && method === 'GET') {
    const kits = await db.listDoctorRxKits(d1, tenantId, activeDoctorId);
    return finish(sendJson({ ok: true, doctorId: activeDoctorId, doctorName: activeDoctorName, kits, items: kits }));
  }

  if (pathname === '/dental/rxkits/save' && method === 'POST') {
    const body = await parseBody(request);
    const kitId = sec.clampString(body.id || body.kitId || '', 80);
    const name = sec.clampString(body.name || '', 120);
    if (!name) return finish(sendJson({ ok: false, error: 'Kit name is required.' }, 400));
    const rawMeds = body.medicines !== undefined ? body.medicines : body.items;
    const parsedMeds = db.parseRxKitItems(rawMeds);
    if (!parsedMeds.length) return finish(sendJson({ ok: false, error: 'Add at least one medicine to the kit.' }, 400));
    const saved = await mut.saveDoctorRxKit(d1, tenantId, {
      id: kitId || undefined,
      doctorId: activeDoctorId,
      doctorName: activeDoctorName,
      name,
      medicines: parsedMeds,
      indications: sec.clampString(body.indications || '', 240)
    });
    if (!saved) return finish(sendJson({ ok: false, error: 'Could not save kit for this doctor.' }, 403));
    const kits = await db.listDoctorRxKits(d1, tenantId, activeDoctorId);
    return finish(sendJson({ ok: true, message: `Saved "${saved.name}" to your Quick Apply Kits.`, kit: saved, kits, items: kits }));
  }

  if (pathname === '/dental/rxkits/delete' && method === 'POST') {
    const body = await parseBody(request);
    const kitId = sec.clampString(body.id || body.kitId || '', 80);
    if (!kitId) return finish(sendJson({ ok: false, error: 'Kit ID is required.' }, 400));
    const deleted = await mut.deleteDoctorRxKit(d1, tenantId, kitId, activeDoctorId);
    if (!deleted) return finish(sendJson({ ok: false, error: 'Kit not found for this doctor.' }, 404));
    const kits = await db.listDoctorRxKits(d1, tenantId, activeDoctorId);
    return finish(sendJson({ ok: true, deletedId: kitId, message: 'Quick Apply Kit deleted.', kits, items: kits }));
  }

  if ((pathname === '/patient/applypackage' || pathname === '/dental/applypackage') && method === 'POST') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 400));
    const pkgId = sec.clampString(body.packageId || body.pkgId || body.kitId || body.id || '', 80);
    if (!pkgId) return finish(sendJson({ ok: false, error: 'Quick Apply Kit ID is required.' }, 400));
    const kit = await db.getDoctorRxKitById(d1, tenantId, pkgId, activeDoctorId);
    if (!kit) return finish(sendJson({ ok: false, error: 'Quick Apply Kit not found for your doctor profile.' }, 404));
    const today = store.getClinicTodayDDMMYYYY(env);
    let addedCount = 0;
    for (const entry of (kit.medicines || []).slice(0, 20)) {
      if (!entry || !entry.medicine) continue;
      await mut.savePrescription(d1, tenantId, {
        id: db.newId(),
        patientId: patient.id,
        medicine: sec.clampString(entry.medicine, 160),
        dosage: sec.clampString(entry.dosage || '1-0-1', 80),
        duration: sec.clampString(entry.duration || '5 Days', 60),
        instruction: sec.clampString(entry.instruction || 'After Food', 160),
        date: today
      });
      addedCount++;
    }
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const [{ state, pid }, doctorRxKits] = await Promise.all([
        db.loadPatientWithTables(d1, tenantId, patient.id, {
          doctorMeta,
          catalogs: ['remediesMasterList'],
          tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
        }),
        db.listDoctorRxKits(d1, tenantId, activeDoctorId)
      ]);
      state.packageRemediesList = doctorRxKits;
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/applypackage' ? v.buildPrescriptionsHtml(pid) : v.buildPrescriptionPanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, message: `Applied ${kit.name || 'kit'} (${addedCount} medicines).`, addedCount }));
  }

  if (pathname === '/dental/completeconsultation') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    const consultationId = sec.clampString(body.consultationID || body.consultationId || db.newId(), 80);
    const rawFollowup = sec.clampString(body.followupDate || body.followDate || '', 30);
    const followupDate = rawFollowup ? store.normalizeDateDDMMYYYY(rawFollowup, env) : '';
    const rec = {
      id: consultationId,
      patientId: patient ? patient.id : '',
      patientName: patient ? patient.fullName : '',
      date: store.normalizeDateDDMMYYYY(body.consultationDate || store.getClinicTodayDDMMYYYY(env), env),
      followupDate,
      selectChart: sec.clampString(body.selectChart || 'adult', 20),
      status: 'Completed',
      completedAt: new Date().toISOString()
    };
    const targetApptId = sec.clampString(body.appointmentId || body.appointmentID || '', 80);
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    await mut.completeConsultation(d1, tenantId, rec, targetApptId, patient ? patient.id : '', env);
    const curPid = rec.patientId || '';
    const [kpis, nextCheckin, nextApptsRes] = await Promise.all([
      db.loadDashboardKpisOnly(d1, tenantId, todayStr),
      d1.prepare(
        `SELECT c.patient_id AS id, COALESCE(NULLIF(p.full_name, ''), c.patient_name) AS name, COALESCE(NULLIF(p.mobile, ''), c.mobile) AS mobile
         FROM checkins c
         LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
         WHERE c.tenant_id = ? AND c.checkin_date = ? AND c.patient_id != ? AND (p.id IS NULL OR p.active != 0)
         ORDER BY c.rowid ASC LIMIT 1`
      ).bind(tenantId, todayStr, curPid).first(),
      d1.prepare(
        `SELECT a.patient_id AS id, COALESCE(NULLIF(p.full_name, ''), a.title) AS name, COALESCE(NULLIF(p.mobile, ''), a.mobile) AS mobile, a.date, a.time
         FROM appointments a
         LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         WHERE a.tenant_id = ? AND a.date = ? AND a.patient_id != ?
           AND lower(a.status) NOT IN ('completed', 'cancelled', 'no-show', 'no show')
           AND (p.id IS NULL OR p.active != 0)
         ORDER BY a.rowid ASC`
      ).bind(tenantId, todayStr, curPid).all()
    ]);
    let nextPatient = null;
    if (nextCheckin && nextCheckin.id) {
      nextPatient = {
        id: String(nextCheckin.id),
        name: String(nextCheckin.name || 'Patient'),
        mobile: String(nextCheckin.mobile || '')
      };
    } else {
      const upcoming = (nextApptsRes.results || []).filter((r) => r && r.id).sort(store.compareAppointmentsChronological);
      if (upcoming[0]) {
        nextPatient = {
          id: String(upcoming[0].id),
          name: String(upcoming[0].name || 'Patient'),
          mobile: String(upcoming[0].mobile || '')
        };
      }
    }
    return finish(attachKpiHeader(sendJson({ ok: true, consultationId, patientId: rec.patientId, date: rec.date, status: 'Completed', followupDate, nextPatient, kpis }), kpis));
  }

  if (pathname === '/dental/reopenconsultation') {
    const body = await parseBody(request);
    const consultationId = sec.clampString(body.consultationID || body.consultationId || '', 80);
    const appointmentId = sec.clampString(body.appointmentID || body.appointmentId || '', 80);
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    if (!consultationId && !appointmentId && !patient) {
      return finish(sendJson({ ok: false, error: 'consultationId, appointmentId, or patientId is required.' }, 400));
    }
    const res = await mut.reopenConsultation(d1, tenantId, {
      consultationId,
      patientId: patient ? patient.id : '',
      appointmentId
    }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Completed consultation not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, ...res, kpis }), kpis));
  }

  if (pathname === '/dental/patientdentalnotesupper' || pathname === '/dental/patientdentalnoteslower') {
    const arch = pathname.endsWith('upper') ? 'Upper' : 'Lower';
    if (method === 'POST') {
      const body = await parseBody(request);
      const consultationId = sec.clampString(body.consultationID || body.consultationId || '', 80);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const noteText = sec.clampString(body.note || body.notes || body.text || '', 2000);
      const teeth = sec.clampString(body.teeth || '', 80);
      if (!noteText && !teeth) return finish(sendJson({ ok: false, error: `${arch} arch note is required` }, 400));
      const today = store.getClinicTodayDDMMYYYY(env);
      const rec = {
        id: db.newId(),
        patientId: patient.id,
        consultationId,
        arch,
        teeth,
        note: noteText,
        date: today,
        createdAt: new Date().toISOString()
      };
      const condRec = (teeth || body.conditionName) ? {
        id: `archnote_${rec.id}`,
        patientId: patient.id,
        consultationId,
        arch,
        teeth: teeth || arch,
        conditionName: sec.clampString(body.conditionName || `${arch} Arch Note`, 120),
        note: noteText,
        date: today
      } : null;
      const notes = await mut.saveArchNoteAndCondition(d1, tenantId, rec, condRec);
      return finish(sendJson({ ok: true, message: `${arch} arch note saved.`, arch, consultationId, patientId: patient.id, note: rec, notes }));
    }
    const consultationId = sec.clampString(query.consultationID || query.consultationId || '', 80);
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['notes'], notesArch: arch });
    const items = patient ? state.notes : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, arch, consultationId, patientId: patient ? patient.id : '', notes: items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalArchNotesPanelHtml(patient ? patient.id : '', consultationId, arch)));
  }

  if (pathname === '/dental/deletearchnote') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.noteId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Arch note ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deleteArchNote(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Arch note not found.' }, 404));
    const rawArch = String(body.arch || '').trim().toLowerCase();
    const normArch = rawArch === 'lower' ? 'Lower' : 'Upper';
    const consultationId = sec.clampString(body.consultationID || body.consultationId || '', 80);
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const { state } = await db.loadPatientWithTables(d1, tenantId, patient.id, { doctorMeta, tables: ['notes'], notesArch: normArch });
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalArchNotesPanelHtml(patient.id, consultationId, normArch)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Arch note deleted.' }));
  }

  if (pathname === '/dental/conditions') {
    if (method === 'POST') { await parseBody(request); return finish(sendJson(true)); }
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['patient_bills', 'patient_conditions']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).customizePatientPage(readPartial('dc_section1.html'), pid)));
  }

  if (pathname === '/dental/getdentalconditions') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['dental_conditions'] });
    await attachConditionSurfaces(d1, tenantId, pid, state.dentalConditions);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalConditionsHtml(pid)));
  }

  if (pathname === '/dental/clinicalexam') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const vitalsCheck = validateVitalsInput({ bp: body.bp, pulse: body.pulse, temp: body.temp }, { requireAtLeastOne: false });
      if (!vitalsCheck.ok) return finish(sendJson({ ok: false, error: vitalsCheck.error }, 400));
      const examId = sec.clampString(body.examId || body.id || '', 80);
      const exam = {
        id: db.newId(),
        examId,
        patientId: patient.id,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        chiefComplaint: sec.clampString(body.chiefComplaint || body.complaint || '', 500),
        oralExam: sec.clampString(body.oralExam || body.findings || '', 1000),
        diagnosis: sec.clampString(body.diagnosis || '', 500),
        treatmentPlan: sec.clampString(body.treatmentPlan || body.plan || '', 1000),
        notes: body.notes !== undefined ? sec.clampString(body.notes, 1000) : undefined,
        bp: body.bp !== undefined ? vitalsCheck.values.bp : undefined,
        pulse: body.pulse !== undefined ? vitalsCheck.values.pulse : undefined,
        temp: body.temp !== undefined ? vitalsCheck.values.temp : undefined
      };
      const saved = await mut.saveClinicalExam(d1, tenantId, exam, 'detail');
      const resp = sendJson({
        ok: true,
        message: saved.updated ? 'Clinical examination updated.' : 'Clinical examination saved.',
        examId: saved.id,
        updated: saved.updated,
        exam: saved.exam,
        items: saved.items
      });
      resp.headers.set('X-Exam-Id', saved.id);
      return finish(resp);
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['clinical_exams']
    });
    const items = patient ? (state.clinicalExams || []) : [];
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildClinicalExamPanelHtml(patient ? patient.id : '')));
    }
    const todayRaw = store.getClinicTodayDDMMYYYY(env);
    const todayDisplay = store.formatDisplayDate(todayRaw);
    const currentExam = items.find((e) => {
      const raw = String(e.date || '').trim();
      return raw === todayRaw || store.formatDisplayDate(raw) === todayDisplay;
    }) || null;
    return finish(sendJson({
      ok: true,
      patientId: patient ? patient.id : '',
      today: todayDisplay,
      examId: currentExam ? currentExam.id : '',
      exam: currentExam,
      items
    }));
  }

  if (pathname === '/dental/patientdentaldetailconditions') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, body.patientID || body.patientId || body.patientid);
    if (!patient) return finish(sendJson(false, 404));
    const cid = sec.clampString(body.dentalConditionID || '1', 20);
    const teeth = sec.clampString(String(body.teethNumbers || '').replace(/,+$/, ''), 120);
    const surfaces = normalizeSurfaces(body.surfaces);
    if (cid === '0') {
      const explicit = body.confirmClearAll === true || body.confirmClearAll === '1' || body.explicitClearAll === true;
      if (!explicit) {
        return finish(sendJson({ ok: false, error: 'Explicit confirmation required to remove all dental conditions.' }, 400));
      }
      await mut.clearDentalConditions(d1, tenantId, patient.id, { explicitClearAll: true });
      return finish(sendJson({ ok: true, cleared: true }));
    }
    if (!teeth) {
      return finish(sendJson({ ok: true, id: '', ids: [] }));
    }
    const condRec = {
      id: db.newId(),
      patientId: patient.id,
      consultationId: sec.clampString(body.consultationID || body.consultationId || '', 80),
      teeth,
      surfaces,
      conditionId: cid,
      conditionName: DENTAL_CONDITION_MAP[cid] || 'Caries',
      date: store.normalizeDateDDMMYYYY(body.CreateDateTime || store.getClinicTodayDDMMYYYY(env), env)
    };
    const createdId = await mut.saveDentalCondition(d1, tenantId, condRec);
    return finish(sendJson({ ok: true, id: createdId, ids: [createdId], condition: condRec }));
  }

  if (pathname === '/dental/updatecondition' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.conditionRecordId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Condition ID is required.' }, 400));
    const teeth = sec.clampString(String(body.teeth || body.teethNumbers || '').replace(/,+$/, ''), 120);
    if (!teeth) return finish(sendJson({ ok: false, error: 'Tooth number is required.' }, 400));
    const cid = sec.clampString(body.conditionId || body.dentalConditionID || '', 20);
    const conditionName = sec.clampString(
      (cid && DENTAL_CONDITION_MAP[cid]) || body.conditionName || '',
      120
    );
    const updated = await mut.updateDentalCondition(d1, tenantId, id, {
      teeth,
      conditionId: cid || undefined,
      conditionName: conditionName || undefined,
      surfaces: body.surfaces !== undefined ? normalizeSurfaces(body.surfaces) : undefined,
      note: body.note !== undefined ? sec.clampString(body.note, 500) : undefined
    });
    if (!updated) return finish(sendJson({ ok: false, error: 'Condition not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, updated.patientId, { doctorMeta, tables: ['dental_conditions'] });
      await attachConditionSurfaces(d1, tenantId, pid, state.dentalConditions);
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalConditionsHtml(pid)));
    }
    return finish(sendJson({ ok: true, message: 'Dental condition updated.', condition: updated }));
  }

  if (pathname === '/dental/deletecondition' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.conditionId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Condition ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deleteDentalCondition(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Condition not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, { doctorMeta, tables: ['dental_conditions'] });
      await attachConditionSurfaces(d1, tenantId, pid, state.dentalConditions);
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalConditionsHtml(pid)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Condition removed.' }));
  }

  if (pathname === '/dental/getteethimage') {
    const cleaned = db.cleanRawPid(query.patientID || query.patientid);
    const t = String(query.teethNumber || '18').replace(/[^0-9]/g, '') || '18';
    const cls = ['1', '2', '5', '6'].includes(t[0]) ? 'upper' : 'lower';
    const sub = ['5', '6', '7', '8'].includes(t[0]) ? 'normal/pediatric' : 'normal';
    let hasCond = false;
    if (cleaned) {
      const rows = await d1.prepare(
        `SELECT teeth FROM dental_conditions WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL}`
      ).bind(tenantId, tenantId, cleaned, cleaned).all();
      hasCond = (rows.results || []).some((c) => String(c.teeth || '').split(',').map((x) => x.trim()).includes(t));
    }
    return finish(sendPartialHtml(`<img src="/Content/images/dental/${sub}/${esc(t)}.svg" class="${cls}${hasCond ? ' ui-tooth-flagged' : ''}" alt="Tooth ${esc(t)}">`));
  }

  if (pathname === '/dental/addprocedure') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    if (body.name !== undefined && !String(body.name).trim()) {
      return finish(sendJson({ ok: false, error: 'Procedure name is required.' }, 400));
    }
    const procName = sec.clampString(String(body.name || '').trim() || 'Consultation', 160);
    const catRows = (await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC`).bind(tenantId).all()).results || [];
    const match = catRows.map((r) => db.safeJsonParse(r.data_json, {})).find((p) => String(p.name || '').trim().toLowerCase() === procName.toLowerCase());
    const rawCatCost = match ? Number(String(match.cost || '').replace(/[^\d.]/g, '')) : Number.NaN;
    const matchedCatalogCost = (Number.isFinite(rawCatCost) && rawCatCost >= 0) ? store.roundCurrency(rawCatCost) : null;
    const teethStr = sec.clampString(body.teeth || '16', 40) || '16';
    const toothList = teethStr.split(/[,\s]+/).map((t) => t.trim()).filter(Boolean);
    const parsedCount = Number(body.toothCount || 0);
    const toothCount = (Number.isFinite(parsedCount) && parsedCount >= 1) ? Math.floor(parsedCount) : Math.max(1, toothList.length);
    const expectedCatalogTotal = matchedCatalogCost !== null ? store.roundCurrency(matchedCatalogCost * toothCount) : null;
    const hasClientCost = body.cost !== undefined && String(body.cost).trim() !== '';
    let cost;
    if (hasClientCost) {
      const costCheck = parseStrictMoney(body.cost, 'Procedure cost', { allowZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      const matchesCatalog = matchedCatalogCost !== null && (costCheck.value === matchedCatalogCost || costCheck.value === expectedCatalogTotal);
      if (!matchesCatalog && !isPriceOverrideAuthorized(doctorAccount.role)) {
        return finish(sendJson({ ok: false, error: 'Only an authorized doctor or clinic admin may override catalog procedure pricing.' }, 403));
      }
      cost = costCheck.value;
    } else if (expectedCatalogTotal !== null) {
      cost = expectedCatalogTotal;
    } else {
      return finish(sendJson({ ok: false, error: 'Procedure cost is required when not listed in the clinic fee catalog.' }, 400));
    }
    let discount = 0;
    if (body.discount !== undefined && String(body.discount).trim() !== '') {
      const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true });
      if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
      discount = Math.min(cost, discCheck.value);
    }
    const total = store.roundCurrency(Math.max(0, cost - discount));
    const notes = sec.clampString(body.notes || `Added ${store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))}`, 500);
    const isOverride = hasClientCost && matchedCatalogCost !== null && cost !== matchedCatalogCost;
    const count = await mut.saveProcedure(d1, tenantId, {
      id: db.newId(),
      patientId: patient.id,
      teeth: sec.clampString(body.teeth || '16', 40) || '16',
      name: procName,
      cost,
      discount,
      total,
      notes,
      catalogCost: matchedCatalogCost,
      priceOverrideReason: isOverride ? sec.clampString(body.overrideReason || body.priceOverrideReason || 'Authorized override', 240) : '',
      priceOverrideBy: isOverride ? sec.clampString(doctorAccount.loginId || doctorAccount.id || '', 80) : ''
    }, 'count');
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, { doctorMeta, catalogs: ['proceduresMasterList'], tables: ['dental_procedures'] });
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildProceduresHtml(pid)));
    }
    return finish(sendJson({ ok: true, patientId: patient.id, count }));
  }

  if ((pathname === '/dental/updateprocedure' || pathname === '/patient/updateprocedure') && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.procedureId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Procedure ID is required.' }, 400));
    const name = sec.clampString(body.name || '', 160);
    if (!name) return finish(sendJson({ ok: false, error: 'Procedure name is required.' }, 400));
    const catRows = (await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC`).bind(tenantId).all()).results || [];
    const match = catRows.map((r) => db.safeJsonParse(r.data_json, {})).find((p) => String(p.name || '').trim().toLowerCase() === name.toLowerCase());
    const rawCatCost = match ? Number(String(match.cost || '').replace(/[^\d.]/g, '')) : Number.NaN;
    const matchedCatalogCost = (Number.isFinite(rawCatCost) && rawCatCost >= 0) ? store.roundCurrency(rawCatCost) : null;
    let cost;
    if (body.cost !== undefined && String(body.cost).trim() !== '') {
      const costCheck = parseStrictMoney(body.cost, 'Procedure cost', { allowZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      if (matchedCatalogCost !== null && costCheck.value !== matchedCatalogCost && !isPriceOverrideAuthorized(doctorAccount.role)) {
        return finish(sendJson({ ok: false, error: 'Only an authorized doctor or clinic admin may override catalog procedure pricing.' }, 403));
      }
      cost = costCheck.value;
    }
    let discount;
    if (body.discount !== undefined && String(body.discount).trim() !== '') {
      const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true });
      if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
      discount = discCheck.value;
    }
    const isOverride = cost !== undefined && matchedCatalogCost !== null && cost !== matchedCatalogCost;
    const isResetToCatalog = cost !== undefined && matchedCatalogCost !== null && cost === matchedCatalogCost;
    const overrideAuditFields = isOverride
      ? {
          priceOverrideReason: sec.clampString(body.overrideReason || body.priceOverrideReason || 'Authorized override', 240),
          priceOverrideBy: sec.clampString(doctorAccount.loginId || doctorAccount.id || '', 80)
        }
      : (isResetToCatalog ? { priceOverrideReason: '', priceOverrideBy: '' } : {});
    const updated = await mut.updateProcedure(d1, tenantId, id, {
      teeth: body.teeth !== undefined ? sec.clampString(body.teeth, 40) : undefined,
      name,
      cost,
      discount,
      notes: body.notes !== undefined ? sec.clampString(body.notes, 500) : undefined,
      catalogCost: matchedCatalogCost !== null ? matchedCatalogCost : undefined,
      ...overrideAuditFields
    });
    if (!updated) return finish(sendJson({ ok: false, error: 'Procedure not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, updated.patientId, {
        doctorMeta,
        catalogs: ['proceduresMasterList'],
        tables: ['dental_procedures']
      });
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/updateprocedure' ? v.buildProceduresHtml(pid) : v.buildProcedurePanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, message: 'Procedure updated.', procedure: updated }));
  }

  if ((pathname === '/dental/deleteprocedure' || pathname === '/patient/deleteprocedure') && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.procedureId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Procedure ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deleteProcedure(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Procedure not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
        doctorMeta,
        catalogs: ['proceduresMasterList'],
        tables: ['dental_procedures']
      });
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/deleteprocedure' ? v.buildProceduresHtml(pid) : v.buildProcedurePanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Procedure deleted.' }));
  }

  if (pathname === '/dental/addprescription') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const medicine = sec.clampString(body.medicine || '', 160);
    if (!medicine) return finish(sendJson({ ok: false, error: 'Medicine name is required.' }, 400));
    const count = await mut.savePrescription(d1, tenantId, {
      id: db.newId(),
      patientId: patient.id,
      medicine,
      dosage: sec.clampString(body.dosage || '1-0-1', 80),
      duration: sec.clampString(body.duration || '5 Days', 60),
      instruction: sec.clampString(body.instruction || 'After Food', 160),
      date: store.getClinicTodayDDMMYYYY(env)
    }, 'count');
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const [{ state, pid }, doctorRxKits] = await Promise.all([
        db.loadPatientWithTables(d1, tenantId, patient.id, {
          doctorMeta,
          catalogs: ['remediesMasterList'],
          tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
        }),
        db.listDoctorRxKits(d1, tenantId, activeDoctorId)
      ]);
      state.packageRemediesList = doctorRxKits;
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPrescriptionsHtml(pid)));
    }
    return finish(sendJson({ ok: true, patientId: patient.id, count }));
  }

  if (pathname === '/dental/procedures') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['proceduresMasterList'],
      tables: ['dental_procedures']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildProceduresHtml(pid)));
  }
  if (pathname === '/dental/prescriptionremedies') {
    const [{ state, pid }, doctorRxKits] = await Promise.all([
      db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
        doctorMeta,
        catalogs: ['remediesMasterList'],
        tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
      }),
      db.listDoctorRxKits(d1, tenantId, activeDoctorId)
    ]);
    state.packageRemediesList = doctorRxKits;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPrescriptionsHtml(pid)));
  }
  if (pathname === '/dental/billing') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['dental_procedures', 'patient_bills', 'bill_payments', 'patient_estimates']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildBillingHtml(pid)));
  }
  if (pathname === '/dental/previewandprint') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      meta: true,
      doctorMeta,
      tables: ['dental_conditions', 'dental_procedures', 'prescriptions', 'patient_conditions', 'clinical_exams', 'notes', 'patient_bills', 'bill_payments']
    });
    await attachConditionSurfaces(d1, tenantId, pid, state.dentalConditions);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPreviewAndPrintHtml(pid)));
  }

  return null;
}

module.exports = {
  isPriceOverrideAuthorized,
  handleDentalRoutes
};
