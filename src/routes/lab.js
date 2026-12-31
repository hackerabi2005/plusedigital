const store = require('../../lib/store');
const { apptStatusChip } = require('../../lib/views');
const sec = require('../security');
const db = require('../db');
const mut = require('../mutations');
const { listInventory, updateInventory } = require('../data/inventory');
const {
  TOKENS_CSS,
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
  normalizeGenderCode,
  defaultTitleForGender,
  getActorMeta,
  hasPermission,
  canModifyCatalogOrLogo
} = require('./shared');
const { handleMultipartPatientFileUpload } = require('./ops');

function isLabOrderOverdue(order, todayDt) {
  if (!order || !todayDt) return false;
  const st = String(order.status || '').trim().toLowerCase();
  if (st === 'fitted' || st === 'delivered' || st === 'received' || st === 'ready' || st === 'completed' || st === 'cancelled') return false;
  const due = String(order.dueDate || '').trim();
  if (!due) return false;
  const dueDt = store.parseDDMMYYYY(due);
  if (!dueDt || Number.isNaN(dueDt.getTime())) return false;
  return dueDt.getTime() < todayDt.getTime();
}

async function hydrateLabDueDates(d1, tenantId, orders) {
  if (!Array.isArray(orders) || !orders.length) return orders;
  if (orders.every((o) => !o || o.dueDate !== undefined)) return orders;
  try {
    const res = await d1.prepare(`SELECT id, due_date FROM lab_orders WHERE tenant_id = ?`).bind(tenantId).all();
    const map = new Map();
    for (const r of res.results || []) map.set(String(r.id), String(r.due_date || ''));
    for (const o of orders) {
      if (o && o.id !== undefined && o.dueDate === undefined) {
        o.dueDate = map.get(String(o.id)) || '';
      }
    }
  } catch {
    for (const o of orders) {
      if (o && o.dueDate === undefined) o.dueDate = '';
    }
  }
  return orders;
}

function computeInventorySummary(items, todayDt) {
  let lowStockCount = 0;
  let expiring30Count = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let totalStockValue = 0;
  const baseMs = todayDt && !Number.isNaN(todayDt.getTime())
    ? new Date(todayDt.getFullYear(), todayDt.getMonth(), todayDt.getDate()).getTime()
    : Date.now();
  for (const it of items || []) {
    const qty = Math.max(0, Number(it.stock || 0));
    const reorder = Number(it.reorderLevel ?? 5);
    if (qty <= reorder) lowStockCount += 1;
    const unitCost = Math.max(0, Number(it.unitCost || 0));
    totalStockValue += qty * unitCost;
    const rawExp = String(it.expiryDate || '').trim();
    if (rawExp) {
      const isoM = rawExp.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const expDt = isoM
        ? new Date(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3]))
        : store.parseDDMMYYYY(rawExp);
      if (expDt && !Number.isNaN(expDt.getTime())) {
        const diffDays = Math.floor((new Date(expDt.getFullYear(), expDt.getMonth(), expDt.getDate()).getTime() - baseMs) / 86400000);
        if (diffDays < 0) expiredCount += 1;
        else if (diffDays <= 30) { expiring30Count += 1; expiringSoonCount += 1; }
        else if (diffDays <= 60) expiringSoonCount += 1;
      }
    }
  }
  return {
    totalItems: (items || []).length,
    lowStockCount,
    expiring30Count,
    expiringSoonCount,
    expiredCount,
    expiringTotalCount: expiringSoonCount + expiredCount,
    totalStockValue: store.roundCurrency(totalStockValue)
  };
}

async function handleLabRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, hasFileStorage, pathname, query, method, activeKey, finish }) {
  if (pathname === '/api/inventory' && method === 'GET') {
    const [items, supRes, linkRes] = await Promise.all([
      listInventory(d1, tenantId),
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all(),
      d1.prepare(`SELECT * FROM procedure_inventory_links WHERE tenant_id = ? ORDER BY procedure_name ASC, rowid ASC`).bind(tenantId).all()
    ]);
    const supPhoneByName = new Map();
    for (const r of supRes.results || []) {
      const s = db.safeJsonParse(r.data_json, {});
      const k = String(s.name || '').trim().toLowerCase();
      if (k && s.phone) supPhoneByName.set(k, String(s.phone).trim());
    }
    const enrichedItems = items.map((it) => ({
      ...it,
      supplierPhone: supPhoneByName.get(String(it.supplierName || '').trim().toLowerCase()) || ''
    }));
    const todayDt = store.parseDDMMYYYY(store.getClinicTodayDDMMYYYY(env));
    const summary = computeInventorySummary(enrichedItems, todayDt);
    const links = (linkRes.results || []).map(db.rowToProcedureInventoryLink);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = enrichedItems;
    const html = createViews(state, TOKENS_CSS, env).buildInventoryTableHtml();
    return finish(sendJson({ ok: true, items: enrichedItems, summary, links, html }));
  }

  if (pathname === '/inventory/link/save' && method === 'POST') {
    if (!canModifyCatalogOrLogo(getActorMeta(doctorAccount))) {
      return finish(sendJson({ ok: false, error: 'Only a clinic owner, doctor, or admin may link inventory to procedures.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80) || db.newId();
    const procedureName = sec.clampString(body.procedureName || body.procedure_name || '', 160);
    const inventoryId = sec.clampString(body.inventoryId || body.inventory_id || '', 80);
    const qtyNum = Number(body.qtyPerUse ?? body.qty_per_use ?? 1);
    const qtyPerUse = Number.isFinite(qtyNum) && qtyNum > 0 ? Math.min(1000, qtyNum) : 1;
    if (!procedureName || !inventoryId) {
      return finish(sendJson({ ok: false, error: 'Procedure name and inventory item are required.' }, 400));
    }
    const invExists = await d1.prepare(`SELECT id FROM inventory WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, inventoryId).first();
    if (!invExists) return finish(sendJson({ ok: false, error: 'Inventory item not found.' }, 404));
    await d1.prepare(
      `INSERT INTO procedure_inventory_links (tenant_id, id, procedure_name, inventory_id, qty_per_use)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET procedure_name = excluded.procedure_name, inventory_id = excluded.inventory_id, qty_per_use = excluded.qty_per_use`
    ).bind(tenantId, id, procedureName, inventoryId, qtyPerUse).run();
    const linksRes = await d1.prepare(`SELECT * FROM procedure_inventory_links WHERE tenant_id = ? ORDER BY procedure_name ASC, rowid ASC`).bind(tenantId).all();
    return finish(sendJson({ ok: true, id, links: (linksRes.results || []).map(db.rowToProcedureInventoryLink) }));
  }

  if (pathname === '/inventory/link/delete' && method === 'POST') {
    if (!canModifyCatalogOrLogo(getActorMeta(doctorAccount))) {
      return finish(sendJson({ ok: false, error: 'Only a clinic owner, doctor, or admin may remove inventory links.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Link ID is required.' }, 400));
    await d1.prepare(`DELETE FROM procedure_inventory_links WHERE tenant_id = ? AND id = ?`).bind(tenantId, id).run();
    return finish(sendJson({ ok: true, deletedId: id }));
  }

  if (pathname === '/inventory/deduct' && method === 'POST') {
    const body = await parseBody(request);
    const procName = sec.clampString(body.procedureName || body.procedure_name || '', 160);
    const qtyMult = Math.max(1, Math.min(100, Number(body.multiplier || body.qty || 1) || 1));
    const singleInvId = sec.clampString(body.inventoryId || body.inventory_id || '', 80);
    let deductions = [];
    if (singleInvId) {
      deductions = [{ inventoryId: singleInvId, qty: qtyMult }];
    } else if (procName) {
      const linkRes = await d1.prepare(
        `SELECT inventory_id, qty_per_use FROM procedure_inventory_links WHERE tenant_id = ? AND lower(procedure_name) = lower(?)`
      ).bind(tenantId, procName).all();
      deductions = (linkRes.results || []).map((r) => ({ inventoryId: String(r.inventory_id), qty: Math.max(0.01, Number(r.qty_per_use || 1) * qtyMult) }));
    }
    if (!deductions.length) {
      return finish(sendJson({ ok: false, error: 'No consumables linked to this procedure yet.' }, 404));
    }
    const stmts = deductions.map((d) =>
      d1.prepare(
        `UPDATE inventory
         SET stock = MAX(0, stock - ?),
             status = CASE WHEN MAX(0, stock - ?) <= 0 THEN 'Out of Stock' WHEN MAX(0, stock - ?) <= reorder_level THEN 'Low Stock' ELSE 'In Stock' END
         WHERE tenant_id = ? AND id = ?
         RETURNING id, name, stock, unit, status`
      ).bind(d.qty, d.qty, d.qty, tenantId, d.inventoryId)
    );
    stmts.push(db.touchSavedAtStmt(d1, tenantId));
    const res = await d1.batch(stmts);
    const updated = [];
    for (let i = 0; i < deductions.length; i++) {
      const row = res[i] && res[i].results && res[i].results[0];
      if (row) updated.push({ id: String(row.id), name: String(row.name), stock: Number(row.stock || 0), unit: String(row.unit || ''), status: String(row.status || ''), deducted: deductions[i].qty });
    }
    return finish(sendJson({ ok: true, deductedCount: updated.length, updated }));
  }

  if (pathname === '/lab/procedure-margin' && method === 'GET') {
    const [ordRes, procRes] = await d1.batch([
      d1.prepare(`SELECT id, patient_id, patient_name, title, tooth, lab_name, cost, status, material, shade, procedure_id, remake_count FROM lab_orders WHERE tenant_id = ? AND trim(COALESCE(procedure_id, '')) != '' ORDER BY rowid DESC`).bind(tenantId),
      d1.prepare(`SELECT id, patient_id, name, teeth, total FROM dental_procedures WHERE tenant_id = ?`).bind(tenantId)
    ]);
    const procById = new Map((procRes.results || []).map((p) => [String(p.id), p]));
    const items = (ordRes.results || []).map((o) => {
      const pr = procById.get(String(o.procedure_id));
      const patientFee = store.roundCurrency(pr ? Number(pr.total || 0) : 0);
      const labCost = store.roundCurrency(Number(o.cost || 0));
      return {
        orderId: String(o.id),
        procedureId: String(o.procedure_id || ''),
        patientName: String(o.patient_name || ''),
        title: String(o.title || ''),
        labName: String(o.lab_name || ''),
        material: String(o.material || ''),
        shade: String(o.shade || ''),
        status: String(o.status || ''),
        remakeCount: Number(o.remake_count || 0),
        patientFee,
        labCost,
        margin: store.roundCurrency(patientFee - labCost)
      };
    });
    const totalFee = store.roundCurrency(items.reduce((s, x) => s + x.patientFee, 0));
    const totalCost = store.roundCurrency(items.reduce((s, x) => s + x.labCost, 0));
    return finish(sendJson({ ok: true, count: items.length, totalFee, totalCost, totalMargin: store.roundCurrency(totalFee - totalCost), items }));
  }

  if (pathname === '/inventory/meta' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Inventory item ID is required.' }, 400));
    const items = await updateInventory(d1, tenantId, id, {
      unitCost: body.unitCost !== undefined ? body.unitCost : (body.unit_cost !== undefined ? body.unit_cost : body.cost),
      batchNo: body.batchNo !== undefined ? body.batchNo : (body.batch_no !== undefined ? body.batch_no : body.batch),
      expiryDate: body.expiryDate !== undefined ? body.expiryDate : (body.expiry_date !== undefined ? body.expiry_date : body.expiry),
      supplierName: body.supplierName !== undefined ? body.supplierName : (body.supplier_name !== undefined ? body.supplier_name : body.supplier)
    }, true);
    if (!items) return finish(sendJson({ ok: false, error: 'Inventory item not found.' }, 404));
    if (items.error) return finish(sendJson({ ok: false, error: items.error }, 400));
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = items;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildInventoryTableHtml()));
  }

  if (pathname === '/api/lab/orders' && method === 'GET') {
    const [orders, supRows, patRows] = await Promise.all([
      db.listLabOrdersWithFiles(d1, tenantId),
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all(),
      d1.prepare(`SELECT id, full_name, mobile, file_number, age, gender FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC`).bind(tenantId).all()
    ]);
    const todayDt = store.parseDDMMYYYY(store.getClinicTodayDDMMYYYY(env));
    const overdueCount = orders.filter((o) => isLabOrderOverdue(o, todayDt)).length;
    const partners = (supRows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const patients = (patRows.results || []).map((r) => ({
      id: String(r.id),
      fullName: String(r.full_name || ''),
      phone: String(r.mobile || ''),
      fileNumber: String(r.file_number || ''),
      age: r.age === null || r.age === undefined ? undefined : Number(r.age),
      gender: String(r.gender || '1')
    }));
    return finish(sendJson({ ok: true, r2Enabled: hasFileStorage, hasFileStorage, dialCode: doctorMeta.dialCode, overdueCount, orders, partners, patients }));
  }

  if (pathname === '/lab' || pathname === '/lab/laboratory') {
    const [ordCntRes, supCntRes] = await d1.batch([
      d1.prepare(`SELECT COUNT(*) AS cnt FROM lab_orders WHERE tenant_id = ?`).bind(tenantId),
      d1.prepare(`SELECT COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId)
    ]);
    const ordCnt = Number((ordCntRes.results && ordCntRes.results[0] && ordCntRes.results[0].cnt) || 0);
    const supCnt = Number((supCntRes.results && supCntRes.results[0] && supCntRes.results[0].cnt) || 0);
    const html = readPage('lab.html')
      .replace('id="labOrderCountBadge" class="badge ui-badge ui-badge-teal tabular-nums">0 orders<', `id="labOrderCountBadge" class="badge ui-badge ui-badge-teal tabular-nums">${ordCnt} ${ordCnt === 1 ? 'order' : 'orders'}<`)
      .replace('id="labPartnerCountBadge" class="small text-muted tabular-nums">0 partners<', `id="labPartnerCountBadge" class="small text-muted tabular-nums">${supCnt} ${supCnt === 1 ? 'partner' : 'partners'}<`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (pathname === '/patient/addpatientlaborder' || pathname === '/patient/savepatientlaborder') {
    if (pathname === '/patient/savepatientlaborder' && method !== 'POST') return finish(methodNotAllowed('POST'));
    if (method === 'POST') {
      const body = await parseBody(request);
      const params = body;
      const rawPid = getRawPatientId({}, body);
      const cleanedPid = db.cleanRawPid(rawPid);
      const patient = cleanedPid ? await db.getPatientRowByRawId(d1, tenantId, cleanedPid) : null;
      if (cleanedPid && !patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
      const patientName = patient ? patient.fullName : sec.clampString(params.patientName || params.PatientName || '', 120);
      if (!patient && !patientName) return finish(sendJson({ ok: false, error: 'Patient is required for lab order' }, 400));
      const costCheck = parseStrictMoney(params.cost, 'Lab order cost', { allowZero: true, allowEmptyZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      const rawFileIds = params.fileIds !== undefined ? params.fileIds : (params.allottedFileIds !== undefined ? params.allottedFileIds : body['fileIds[]']);
      const fileCheck = await mut.validatePatientFileIds(d1, tenantId, patient ? patient.id : '', rawFileIds);
      if (!fileCheck.ok) return finish(sendJson({ ok: false, error: fileCheck.error }, fileCheck.status || 400));

      const wantsHtml = pathname === '/patient/savepatientlaborder' && !isJsonRequest(request, query);
      const rawDue = sec.clampString(params.dueDate || params.due_date || params.DueDate || params.expectedDeliveryDate || '', 40);
      const normDue = rawDue ? store.normalizeDateDDMMYYYY(rawDue, env) : '';
      const saved = await mut.saveLabOrder(d1, tenantId, {
        id: db.newId(),
        labId: sec.clampString(params.labId || params.LabID || '1', 40),
        labName: sec.clampString(params.labName || params.LabName || 'Dentcare Lab', 120),
        date: store.normalizeDateDDMMYYYY(params.orderDate || store.getClinicTodayDDMMYYYY(env), env),
        patientId: patient ? patient.id : '',
        patientName,
        title: sec.clampString(params.title || params.workType || params.Title || 'Dental Prosthesis', 160),
        tooth: sec.clampString(params.tooth || '', 40),
        cost: costCheck.value,
        status: sec.clampString(params.status || params.OrderStatus || 'Ordered', 40),
        message: sec.clampString(params.notes || params.message || params.Message || '', 500),
        shade: sec.clampString(params.shade || params.Shade || '', 40),
        material: sec.clampString(params.material || params.Material || '', 60),
        procedureId: sec.clampString(params.procedureId || params.procedure_id || '', 80),
        remakeReason: sec.clampString(params.remakeReason || params.remake_reason || '', 240)
      }, wantsHtml ? null : (patient ? 'patient' : 'all'));
      saved.order.dueDate = normDue;
      if (normDue) {
        try {
          await d1.prepare(`UPDATE lab_orders SET due_date = ? WHERE tenant_id = ? AND id = ?`).bind(normDue, tenantId, String(saved.order.id)).run();
        } catch (_) {}
      }
      if (fileCheck.fileIds.length && patient) {
        const allotRes = await mut.syncLabOrderFiles(d1, tenantId, saved.order.id, patient.id, fileCheck.fileIds, sec.clampString(params.fileNotes || '', 500));
        if (allotRes.ok) saved.order.allottedFiles = allotRes.allottedFiles;
      }
      if (wantsHtml) return finish(sendPartialHtml('<div class="alert alert-success">Lab order saved.</div>'));
      const hydratedItems = await db.listLabOrdersWithFiles(d1, tenantId, { patientId: patient ? patient.id : '' });
      const hydratedOrder = hydratedItems.find((o) => o.id === saved.order.id) || saved.order;
      return finish(sendJson({ ok: true, message: 'Lab order saved.', order: hydratedOrder, items: hydratedItems }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['suppliersList'],
      tables: ['lab_orders', 'patient_files']
    });
    let items = state.labOrders;
    if (!patient) {
      items = await db.listLabOrdersWithFiles(d1, tenantId);
      state.labOrders = items;
    }
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildLabOrderPanelHtml(patient ? patient.id : '')));
  }

  if (pathname === '/lab/getlabs') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const trs = list.map((l) => `<tr><td data-label="Lab Name"><strong>${esc(l.name)}</strong></td><td data-label="Contact">${esc(l.contactPerson || '—')}</td><td data-label="Phone" class="ui-tabular-nums">${esc(l.phone || '—')}</td><td data-label="Email">${esc(l.email || '—')}</td><td data-label="Category">${esc(l.category || 'Dental Lab')}</td></tr>`).join('');
    return finish(sendPartialHtml(`<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Lab Name</th><th>Contact</th><th>Phone</th><th>Email</th><th>Category</th></tr></thead><tbody>${trs}</tbody></table></div>`));
  }
  if (pathname === '/lab/checkduplicatelab') {
    const name = String(query.LabName || query.labName || '').trim().toLowerCase();
    if (!name) return finish(sendJson(''));
    const rows = await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
    const dup = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, {})).find((l) => String(l.name || '').toLowerCase() === name);
    return finish(sendJson(dup ? dup.name : ''));
  }
  if (pathname === '/lab/laborders') {
    let html = readPartial('lab_divlaborder.html');
    const orders = await db.listLabOrdersWithFiles(d1, tenantId);
    const labRows = orders.length
      ? orders.map((o) => `<tr><td class="ui-d-none">${esc(o.labId)}</td><td class="ui-d-none">${esc(o.id)}</td><td data-label="Date" class="tabular-nums">${esc(store.formatDisplayDate(o.date))}</td><td data-label="Patient"><strong>${esc(o.patientName)}</strong></td><td data-label="Lab Partner">${esc(o.labName)}</td><td data-label="Order Title">${esc(o.title)}</td><td data-label="Status">${apptStatusChip(o.status)}</td><td class="ui-d-none">${esc(o.message)}</td></tr>`).join('')
      : `<tr><td colspan="5" data-label="Lab Orders" class="text-center text-muted py-3">No lab orders recorded yet.</td></tr>`;
    html = html.replace(/<tbody>[\s\S]*?<\/tbody>/i, `<tbody>${labRows}</tbody>`);
    return finish(sendPartialHtml(html));
  }
  if (pathname === '/lab/labnameautocomplete') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((l) => `${l.id}-${l.name}-${l.phone || ''}`)));
  }
  if (pathname === '/lab/quickaddpatient' && method === 'POST') {
    const body = await parseBody(request);
    let fn = sec.clampString(body.FirstName || body.firstName || '', 80);
    let ln = sec.clampString(body.LastName || body.lastName || '', 80);
    const rawFull = sec.clampString(body.fullName || body.FullName || body.name || '', 160);
    if (!fn && rawFull) {
      const parts = rawFull.split(/\s+/).filter(Boolean);
      fn = sec.clampString(parts[0] || '', 80);
      ln = sec.clampString(parts.slice(1).join(' '), 80);
    }
    const gender = normalizeGenderCode(body.gender !== undefined ? body.gender : body.Gender, '1');
    const title = sec.clampString(body.title || body.Title || defaultTitleForGender(gender), 20);
    const mobile = store.normalizePhone(body.phone || body.mobile || body.CellPhone || body.cellPhone || '');
    if (!fn || mobile.length !== 10) {
      return finish(sendJson({ ok: false, error: 'Enter patient name and a valid 10-digit mobile number.' }, 400));
    }
    const rawAge = body.age !== undefined ? body.age : body.Age;
    let ageVal = undefined;
    if (rawAge !== undefined && String(rawAge).trim() !== '') {
      const parsedAge = Number(String(rawAge).trim());
      if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 120) {
        return finish(sendJson({ ok: false, error: 'Patient age must be a valid number between 0 and 120.' }, 400));
      }
      ageVal = Math.floor(parsedAge);
    }
    const rawDob = sec.clampString(body.dob || body.DOB || '', 30);
    const normDob = rawDob ? store.normalizeDateDDMMYYYY(rawDob) : '';
    const forceDuplicate = store.parseBool(body.forceDuplicate, false);
    if (!forceDuplicate) {
      const dup = await d1.prepare(`SELECT id, full_name FROM patients WHERE tenant_id = ? AND mobile = ? LIMIT 1`).bind(tenantId, mobile).first();
      if (dup) {
        return finish(sendJson({
          ok: false,
          duplicate: true,
          error: `A patient (${dup.full_name}) with mobile ${mobile} already exists. Confirm to create anyway.`
        }, 409));
      }
    }
    const locRaw = sec.clampString(body.locationId || body.Location || '', 120);
    const locId = store.resolveLocationId(locRaw, doctorMeta.locations);
    const locName = store.resolveLocationName(locId, doctorMeta.locations);
    const allergies = sec.clampString(body.allergies || body.Allergies || '', 500);
    const fullName = rawFull || `${title} ${fn} ${ln}`.replace(/\s+/g, ' ').trim();
    const created = await db.insertPatient(d1, tenantId, {
      title,
      firstName: fn,
      lastName: ln,
      fullName,
      gender,
      mobile,
      email: sec.clampString(body.email || body.Email || '', 120),
      locationId: locId,
      locationName: locName,
      addedDate: store.getClinicTodayDDMMYYYY(env),
      avatar: fn[0].toUpperCase(),
      color: 'var(--ui-teal)',
      active: true,
      dob: normDob,
      age: ageVal,
      maritalStatus: '',
      children: 0,
      phone: '',
      fax: '',
      address1: '',
      address2: '',
      country: 'India',
      state: doctorMeta.state || '',
      city: doctorMeta.city || '',
      region: '',
      zip: '',
      group: 'Regular Patients',
      patientGroup: 'Regular Patients',
      allergies,
      medicalHistory: '',
      emergencyContact: '',
      note: '',
      referredBy: ''
    });
    return finish(sendJson({ ok: true, patient: { ...created, phone: created.mobile } }));
  }
  if (pathname === '/lab/addlab') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const labName = sec.clampString(body.LabName || body.name || '', 120);
    if (!labName) return finish(sendJson({ ok: false, error: 'Lab partner name is required.' }, 400));
    const labPhone = sec.clampString(body.LabContact || body.phone || '', 20);
    if (labPhone && labPhone.replace(/\D/g, '').length < 10) {
      return finish(sendJson({ ok: false, error: 'Please enter a valid lab phone number with at least 10 digits.' }, 400));
    }
    const supRows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
    const dupLab = (supRows.results || []).some((r) => {
      const obj = db.safeJsonParse(r.data_json, {});
      return String(obj.name || '').trim().toLowerCase() === labName.toLowerCase();
    });
    if (dupLab) return finish(sendJson({ ok: false, error: `Lab partner "${labName}" already exists.` }, 409));
    const partner = {
      id: db.newId(),
      name: labName,
      contactPerson: sec.clampString(body.ContactPerson || 'Lab Desk', 80),
      phone: labPhone,
      email: sec.clampString(body.LabEmail || body.email || '', 120),
      city: sec.clampString(body.City || doctorMeta.city || '', 60),
      category: sec.clampString(body.Category ?? body.category ?? '', 80) || 'Dental Lab'
    };
    await mut.saveSettingsEntry(d1, tenantId, 'suppliersList', partner);
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, partner }));
    return finish(sendPartialHtml(`<div class="alert alert-success">Dental lab ${esc(labName)} saved</div>`));
  }
  if (pathname === '/lab/updatepartner' && method === 'POST') {
    const body = await parseBody(request);
    const partnerId = sec.clampString(body.id || body.partnerId || body.labId || body.LabID || '', 80);
    if (!partnerId) return finish(sendJson({ ok: false, error: 'Lab partner ID is required.' }, 400));
    const labName = sec.clampString(body.LabName || body.name || '', 120);
    if (!labName) return finish(sendJson({ ok: false, error: 'Lab partner name is required.' }, 400));
    const labPhone = sec.clampString(body.LabContact || body.phone || '', 20);
    if (labPhone && labPhone.replace(/\D/g, '').length < 10) {
      return finish(sendJson({ ok: false, error: 'Please enter a valid lab phone number with at least 10 digits.' }, 400));
    }
    const supRows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
    const existingRow = (supRows.results || []).find((r) => String(r.id) === partnerId);
    if (!existingRow) return finish(sendJson({ ok: false, error: 'Lab partner not found.' }, 404));
    const dupLab = (supRows.results || []).some((r) => {
      if (String(r.id) === partnerId) return false;
      const obj = db.safeJsonParse(r.data_json, {});
      return String(obj.name || '').trim().toLowerCase() === labName.toLowerCase();
    });
    if (dupLab) return finish(sendJson({ ok: false, error: `Lab partner "${labName}" already exists.` }, 409));
    const existingObj = db.safeJsonParse(existingRow.data_json, { id: partnerId });
    const nextEntry = {
      ...existingObj,
      id: partnerId,
      name: labName,
      contactPerson: sec.clampString(body.ContactPerson ?? body.contactPerson ?? existingObj.contactPerson ?? 'Lab Desk', 80),
      phone: (body.LabContact !== undefined || body.phone !== undefined) ? labPhone : String(existingObj.phone || ''),
      email: sec.clampString(body.LabEmail ?? body.email ?? existingObj.email ?? '', 120),
      city: sec.clampString(body.City ?? body.city ?? existingObj.city ?? doctorMeta.city ?? '', 60),
      category: sec.clampString(body.Category ?? body.category ?? (existingObj.category || 'Dental Lab'), 80)
    };
    await d1.batch([
      d1.prepare(`UPDATE settings_items SET data_json = ? WHERE tenant_id = ? AND catalog = 'suppliersList' AND id = ?`).bind(JSON.stringify(nextEntry), tenantId, partnerId),
      d1.prepare(`UPDATE lab_orders SET lab_name = ? WHERE tenant_id = ? AND lab_id = ?`).bind(labName, tenantId, partnerId),
      db.touchSavedAtStmt(d1, tenantId)
    ]);
    return finish(sendJson({ ok: true, partner: nextEntry }));
  }
  if (pathname === '/lab/deletepartner' && method === 'POST') {
    const actor = getActorMeta(doctorAccount);
    if (!hasPermission(actor, 'catalog_edit') && !hasPermission(actor, 'inventory_manage')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete lab partners.' }, 403));
    }
    const body = await parseBody(request);
    const partnerId = sec.clampString(body.id || body.partnerId || body.labId || body.LabID || '', 80);
    if (!partnerId) return finish(sendJson({ ok: false, error: 'Lab partner ID is required.' }, 400));
    const deleted = await mut.deleteSettingsEntry(d1, tenantId, 'suppliersList', partnerId, false);
    if (!deleted) return finish(sendJson({ ok: false, error: 'Lab partner not found.' }, 404));
    return finish(sendJson({ ok: true, deletedId: partnerId }));
  }
  if (pathname === '/lab/addlaborder') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const rawPatient = sec.clampString(body.PatientName || body.patientName || '', 160);
    const explicitPid = body.PatientID ?? body.patientId ?? body.patientid;
    const cleanedExplicit = db.cleanRawPid(explicitPid);
    let pRow = null;
    if (cleanedExplicit) {
      pRow = await db.getPatientRowByRawId(d1, tenantId, cleanedExplicit);
      if (!pRow) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    } else if (rawPatient.includes(' - ')) {
      const prefixPid = db.cleanRawPid(rawPatient.split(' - ')[0].trim());
      if (prefixPid) pRow = await db.getPatientRowByRawId(d1, tenantId, prefixPid);
    }
    const pName = pRow ? String(pRow.fullName) : (rawPatient.includes(' - ') ? rawPatient.split(' - ').slice(1).join(' - ').trim() : rawPatient);
    if (!pName) return finish(sendJson({ ok: false, error: 'Patient is required for lab order' }, 400));
    const costCheck = parseStrictMoney(body.cost, 'Lab order cost', { allowZero: true, allowEmptyZero: true });
    if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
    const rawFileIds = body.fileIds !== undefined ? body.fileIds : (body.allottedFileIds !== undefined ? body.allottedFileIds : body['fileIds[]']);
    const fileCheck = await mut.validatePatientFileIds(d1, tenantId, pRow ? String(pRow.id) : '', rawFileIds);
    if (!fileCheck.ok) return finish(sendJson({ ok: false, error: fileCheck.error }, fileCheck.status || 400));

    const labName = sec.clampString(body.LabName || body.labName || 'Dentcare Lab', 120);
    let labId = sec.clampString(body.LabID || body.labId || '', 40);
    if (!labId) {
      const supRows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
      const matchedLab = (supRows.results || []).find((r) => {
        const obj = db.safeJsonParse(r.data_json, {});
        return String(obj.name || '').trim().toLowerCase() === labName.toLowerCase();
      });
      labId = matchedLab ? String(matchedLab.id) : '1';
    }
    const savedOrder = await mut.saveLabOrder(d1, tenantId, {
      labId,
      labName,
      date: store.normalizeDateDDMMYYYY(body.OrderDate || body.orderDate || store.getClinicTodayDDMMYYYY(env), env),
      patientId: pRow ? String(pRow.id) : '',
      patientName: pName,
      title: sec.clampString(body.Title || body.title || 'Dental Crown', 160),
      tooth: sec.clampString(body.tooth || body.Tooth || '', 40),
      cost: costCheck.value,
      status: sec.clampString(body.OrderStatus || body.status || 'Ordered', 40),
      message: sec.clampString(body.Message || body.message || body.notes || '', 500),
      shade: sec.clampString(body.shade || body.Shade || '', 40),
      material: sec.clampString(body.material || body.Material || '', 60),
      procedureId: sec.clampString(body.procedureId || body.procedure_id || '', 80),
      remakeReason: sec.clampString(body.remakeReason || body.remake_reason || '', 240)
    });
    const rawDue = sec.clampString(body.dueDate || body.due_date || body.DueDate || body.expectedDeliveryDate || '', 40);
    const normDue = rawDue ? store.normalizeDateDDMMYYYY(rawDue, env) : '';
    savedOrder.dueDate = normDue;
    if (normDue) {
      try {
        await d1.prepare(`UPDATE lab_orders SET due_date = ? WHERE tenant_id = ? AND id = ?`).bind(normDue, tenantId, String(savedOrder.id)).run();
      } catch (_) {}
    }
    if (fileCheck.fileIds.length && pRow) {
      const allotRes = await mut.syncLabOrderFiles(d1, tenantId, savedOrder.id, pRow.id, fileCheck.fileIds, sec.clampString(body.fileNotes || '', 500));
      if (allotRes.ok) savedOrder.allottedFiles = allotRes.allottedFiles;
    }
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, order: savedOrder }));
    return finish(sendPartialHtml('<div class="alert alert-success">Lab order saved successfully</div>'));
  }
  if (pathname === '/lab/updatelaborder' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.id || body.orderId || body.OrderID || '', 80);
    if (!orderId) return finish(sendJson({ ok: false, error: 'Order ID required' }, 400));
    const existingOrder = await d1.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, orderId).first();
    if (!existingOrder) return finish(sendJson({ ok: false, error: 'Lab order not found' }, 404));

    const hasTitle = body.Title !== undefined || body.title !== undefined;
    const rawTitle = body.Title !== undefined ? body.Title : body.title;
    const nextTitle = hasTitle ? sec.clampString(rawTitle ?? '', 160) : undefined;
    if (hasTitle && !nextTitle) {
      return finish(sendJson({ ok: false, error: 'Lab order title is required.' }, 400));
    }
    let nextCost = undefined;
    if (body.cost !== undefined) {
      const costCheck = parseStrictMoney(body.cost, 'Lab order cost', { allowZero: true, allowEmptyZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      nextCost = costCheck.value;
    }

    const rawPatient = sec.clampString(body.PatientName || body.patientName || '', 160);
    const explicitPid = body.PatientID ?? body.patientId ?? body.patientid;
    const cleanedExplicit = db.cleanRawPid(explicitPid);
    let pRow = null;
    if (cleanedExplicit) {
      pRow = await db.getPatientRowByRawId(d1, tenantId, cleanedExplicit);
      if (!pRow) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    } else if (rawPatient.includes(' - ')) {
      const prefixPid = db.cleanRawPid(rawPatient.split(' - ')[0].trim());
      if (prefixPid) pRow = await db.getPatientRowByRawId(d1, tenantId, prefixPid);
    }
    const pName = pRow ? String(pRow.fullName) : (rawPatient.includes(' - ') ? rawPatient.split(' - ').slice(1).join(' - ').trim() : rawPatient);
    const targetPatientId = pRow ? String(pRow.id) : String(existingOrder.patient_id || '');
    const hasFileIds = body.fileIds !== undefined || body.allottedFileIds !== undefined || body['fileIds[]'] !== undefined;
    const rawFileIds = body.fileIds !== undefined ? body.fileIds : (body.allottedFileIds !== undefined ? body.allottedFileIds : body['fileIds[]']);
    let fileCheck = { ok: true, fileIds: [] };
    if (hasFileIds) {
      fileCheck = await mut.validatePatientFileIds(d1, tenantId, targetPatientId, rawFileIds);
      if (!fileCheck.ok) return finish(sendJson({ ok: false, error: fileCheck.error }, fileCheck.status || 400));
    }

    const order = await mut.updateLabOrder(d1, tenantId, orderId, {
      labId: body.LabID !== undefined || body.labId !== undefined ? sec.clampString(body.LabID ?? body.labId ?? '', 40) : undefined,
      labName: body.LabName !== undefined || body.labName !== undefined ? sec.clampString(body.LabName ?? body.labName ?? '', 120) : undefined,
      patientId: pRow ? String(pRow.id) : undefined,
      patientName: (body.PatientName !== undefined || body.patientName !== undefined) ? pName : undefined,
      title: nextTitle,
      tooth: (body.tooth !== undefined || body.Tooth !== undefined) ? sec.clampString(body.tooth ?? body.Tooth ?? '', 40) : undefined,
      status: body.OrderStatus !== undefined || body.status !== undefined ? sec.clampString(body.OrderStatus ?? body.status ?? '', 40) : undefined,
      message: (body.Message !== undefined || body.message !== undefined || body.notes !== undefined) ? sec.clampString(body.Message ?? body.message ?? body.notes ?? '', 500) : undefined,
      cost: nextCost,
      shade: (body.shade !== undefined || body.Shade !== undefined) ? sec.clampString(body.shade ?? body.Shade ?? '', 40) : undefined,
      material: (body.material !== undefined || body.Material !== undefined) ? sec.clampString(body.material ?? body.Material ?? '', 60) : undefined,
      procedureId: (body.procedureId !== undefined || body.procedure_id !== undefined) ? sec.clampString(body.procedureId ?? body.procedure_id ?? '', 80) : undefined,
      remakeReason: (body.remakeReason !== undefined || body.remake_reason !== undefined) ? sec.clampString(body.remakeReason ?? body.remake_reason ?? '', 240) : undefined
    });
    if (!order) return finish(sendJson({ ok: false, error: 'Lab order not found' }, 404));
    if (order.error) return finish(sendJson({ ok: false, error: order.error }, 400));
    const hasDueDate = body.dueDate !== undefined || body.due_date !== undefined || body.DueDate !== undefined || body.expectedDeliveryDate !== undefined;
    if (hasDueDate) {
      const rawDue = sec.clampString(body.dueDate ?? body.due_date ?? body.DueDate ?? body.expectedDeliveryDate ?? '', 40);
      const normDue = rawDue ? store.normalizeDateDDMMYYYY(rawDue, env) : '';
      order.dueDate = normDue;
      try {
        await d1.prepare(`UPDATE lab_orders SET due_date = ? WHERE tenant_id = ? AND id = ?`).bind(normDue, tenantId, String(orderId)).run();
      } catch (_) {}
    } else {
      order.dueDate = String(existingOrder.due_date || '');
    }
    if (hasFileIds) {
      const allotRes = await mut.syncLabOrderFiles(d1, tenantId, orderId, targetPatientId, fileCheck.fileIds, sec.clampString(body.fileNotes || '', 500));
      if (!allotRes.ok) return finish(sendJson({ ok: false, error: allotRes.error }, allotRes.status || 400));
      order.allottedFiles = allotRes.allottedFiles;
    }
    return finish(sendJson({ ok: true, order }));
  }
  if (pathname === '/lab/allotfiles' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.orderId || body.id || body.labOrderId || body.OrderID || '', 80);
    if (!orderId) return finish(sendJson({ ok: false, error: 'Order ID is required.' }, 400));
    const rawFileIds = body.fileIds !== undefined ? body.fileIds : (body.allottedFileIds !== undefined ? body.allottedFileIds : body['fileIds[]']);
    const notes = sec.clampString(body.notes || '', 500);
    const res = await mut.syncLabOrderFiles(d1, tenantId, orderId, '', rawFileIds, notes);
    if (!res.ok) return finish(sendJson({ ok: false, error: res.error }, res.status || 400));
    return finish(sendJson({ ok: true, orderId: res.orderId, allottedFiles: res.allottedFiles }));
  }
  if (pathname === '/lab/unallotfile' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.orderId || body.id || body.labOrderId || body.OrderID || '', 80);
    const fileId = sec.clampString(body.fileId || '', 100);
    const res = await mut.unallotLabOrderFile(d1, tenantId, orderId, fileId);
    if (!res.ok) return finish(sendJson({ ok: false, error: res.error }, res.status || 404));
    return finish(sendJson({ ok: true, orderId: res.orderId, allottedFiles: res.allottedFiles }));
  }
  if (pathname === '/lab/updatelaborderstatus' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.id || body.orderId || body.OrderID || '', 80);
    const newStatus = sec.clampString(body.status || body.OrderStatus || 'Ordered', 40);
    const remakeReason = (body.remakeReason !== undefined || body.remake_reason !== undefined)
      ? sec.clampString(body.remakeReason ?? body.remake_reason ?? '', 240)
      : undefined;
    const order = await mut.updateLabOrderStatus(d1, tenantId, orderId, newStatus, remakeReason);
    if (!order) return finish(sendJson({ error: 'Lab order not found' }, 404));
    return finish(sendJson({ ok: true, order }));
  }
  if (pathname === '/lab/deletelaborder' && method === 'POST') {
    const actor = getActorMeta(doctorAccount);
    if (!hasPermission(actor, 'clinical_delete') && !hasPermission(actor, 'inventory_manage')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete lab orders.' }, 403));
    }
    const body = await parseBody(request);
    const orderId = sec.clampString(body.id || body.orderId || body.OrderID || '', 80);
    if (!orderId) return finish(sendJson({ ok: false, error: 'Order ID required' }, 400));
    await mut.deleteLabOrder(d1, tenantId, orderId);
    return finish(sendJson({ ok: true, deletedId: orderId }));
  }

  return null;
}

module.exports = {
  isLabOrderOverdue,
  hydrateLabDueDates,
  handleLabRoutes
};
