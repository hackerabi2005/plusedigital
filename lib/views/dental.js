const {
  store,
  esc,
  formatDisplayDate,
  parsePatientActivityDateMs,
  apptStatusChip,
  resolveProcedureDisplayDate,
  formatFileSizeBytes
} = require('./helpers');

function createDentalViews(ctx) {
  const {
    state,
    env,
    activeCurrencyCode,
    formatINR,
    resolvePatientId,
    findPatient,
    getClinicAnchorDateDDMMYYYY,
    buildNoPatientSelectedHtml,
    renderClinicalPanelHtml
  } = ctx;

function getConditionColorClass(conditionName, conditionId) {
  const n = String(conditionName || '').toLowerCase();
  const cid = String(conditionId || '');
  if (n.includes('caries') || n.includes('decay') || cid === '1') return 'ui-tooth-caries';
  if (n.includes('fractur') || n.includes('crack') || cid === '2') return 'ui-tooth-fracture';
  if (n.includes('mobil') || cid === '3') return 'ui-tooth-mobility';
  if (n.includes('stump') || n.includes('root stump') || cid === '4') return 'ui-tooth-rootstump';
  if (n.includes('missing') || n.includes('extract') || cid === '5') return 'ui-tooth-missing';
  if (n.includes('abrasion') || cid === '6') return 'ui-tooth-abrasion';
  if (n.includes('attrition') || cid === '7') return 'ui-tooth-attrition';
  if (n.includes('impact') || cid === '8') return 'ui-tooth-impacted';
  if (n.includes('supra') || cid === '9') return 'ui-tooth-supraerupted';
  if (n.includes('abscess') || n.includes('periapical') || cid === '10') return 'ui-tooth-abscess';
  if (n.includes('fill') || cid === '11') return 'ui-tooth-dentin';
  if (n.includes('rct') || n.includes('root canal') || n.includes('endo') || cid === '12') return 'ui-tooth-rct';
  if (n.includes('crown') || cid === '13') return 'ui-tooth-crown';
  if (n.includes('implant') || cid === '14') return 'ui-tooth-implant';
  return 'ui-tooth-caries';
}

function buildDentalConditionsHtml(patientId) {
  const pid = resolvePatientId(patientId);
  if (!pid || !findPatient(pid)) {
    return '<div class="text-muted small mt-2">Select a patient to chart dental conditions.</div>';
  }
  const list = state.dentalConditions.filter((c) => c.patientId === pid);
  if (!list.length) {
    return '<div class="text-muted small mt-2">No dental conditions charted for this patient yet.</div>';
  }
  const rows = list.map((c) => {
    const condCls = getConditionColorClass(c.conditionName, c.conditionId);
    const surf = String(c.surfaces || '').trim().toUpperCase().replace(/[^MODBLI]/g, '');
    const toothLabel = `#${c.teeth}${surf ? ` ${surf}` : ''}`;
    return `<tr data-cond-id="${esc(c.id)}" data-tooth="${esc(c.teeth)}" data-surfaces="${esc(surf)}" data-cond-cls="${esc(condCls)}">
      <td class="ui-tabular-nums" data-label="Tooth / Surface">
        <span class="d-inline-flex align-items-center flex-wrap ui-gap-1">
          <strong>${esc(toothLabel)}</strong>
          <button type="button" class="btn btn-xs btn-outline-secondary js-cond-edit" data-cond-id="${esc(c.id)}" data-patient-id="${esc(pid)}" data-tooth="${esc(c.teeth)}" data-surfaces="${esc(surf)}" data-condition-id="${esc(c.conditionId || '')}" data-condition-name="${esc(c.conditionName || '')}" aria-label="Edit condition for ${esc(toothLabel)}">Edit</button>
        </span>
      </td>
      <td data-label="Dental Condition"><span class="badge badge-info ui-cond-badge ${esc(condCls)}">${esc(c.conditionName)}</span></td>
      <td class="ui-tabular-nums" data-label="Date">${esc(formatDisplayDate(c.date))}</td>
      <td class="ui-nowrap" data-label="Action">
        <button type="button" class="btn btn-xs btn-outline-danger js-cond-delete" hx-post="/dental/deletecondition" hx-vals='${esc(JSON.stringify({ id: c.id, patientId: pid }))}' hx-target="closest .ui-dental-cond-wrap" hx-swap="innerHTML" hx-confirm="Remove ${esc(c.conditionName)} on ${esc(toothLabel)}?" data-cond-id="${esc(c.id)}" data-tooth="${esc(c.teeth)}" data-ui-sync="clinical" data-ui-event="condition_delete">Delete</button>
      </td>
    </tr>`;
  }).join('');
  return `<div class="ui-dental-cond-wrap"><div class="js-cond-inline-editor mt-2 ui-d-none"></div><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mt-2 mb-0 ui-responsive-cards"><thead><tr><th>Tooth / Surface</th><th>Dental Condition</th><th>Date</th><th class="ui-w-90">Action</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function billingUnitLabel(unit) {
  const u = String(unit || 'tooth').toLowerCase();
  if (u === 'quadrant') return 'Per Quadrant';
  if (u === 'arch') return 'Per Arch';
  if (u === 'visit') return 'Per Visit';
  if (u === 'package') return 'Flat Package';
  return 'Per Tooth';
}

function buildProcedureStageSummary(stages) {
  const arr = Array.isArray(stages) ? stages : [];
  if (!arr.length) return '';
  const doneCnt = arr.filter((s) => s && s.done).length;
  const nextStep = arr.find((s) => s && !s.done);
  const label = nextStep
    ? `Visit ${doneCnt} of ${arr.length} done — next: ${nextStep.label}`
    : `All ${arr.length} visits done`;
  return `<div class="mt-1"><span class="badge badge-light border ui-stage-summary-chip tabular-nums">${esc(label)}</span></div>`;
}

function buildProceduresHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const pat = pid ? findPatient(pid) : null;
  if (!pid || !pat) return buildNoPatientSelectedHtml('dental procedures');
  const list = state.dentalProcedures.filter((p) => p.patientId === pid);
  const catalogOpts = (state.proceduresMasterList || []).map((pr) => {
    const costNum = String(pr.cost || '').replace(/[^\d.]/g, '') || '0';
    const bUnit = String(pr.billingUnit || pr.billing_unit || 'tooth').toLowerCase();
    const hsn = String(pr.hsnSac || pr.hsn_sac || '999312');
    const gst = pr.gstRate !== undefined && pr.gstRate !== null && pr.gstRate !== '' ? String(pr.gstRate) : '';
    return `<option value="${esc(pr.name)}" data-cost="${esc(costNum)}" data-billing-unit="${esc(bUnit)}" data-hsn-sac="${esc(hsn)}" data-gst-rate="${esc(gst)}">${esc(pr.name)} (${esc(formatINR(Number(costNum) || 0))} / ${esc(bUnit)})</option>`;
  }).join('');
  const rows = list.map((p) => {
    const bUnit = String(p.billingUnit || 'tooth');
    const unitTag = bUnit !== 'tooth' ? ` <span class="badge badge-light border ml-1">${esc(billingUnitLabel(bUnit))}</span>` : '';
    const stageJson = esc(JSON.stringify(Array.isArray(p.stages) ? p.stages : []));
    const stageChip = buildProcedureStageSummary(p.stages);
    return `<tr data-proc-id="${esc(p.id)}" data-billing-unit="${esc(bUnit)}" data-source-cond-id="${esc(p.sourceConditionId || '')}">
    <td class="ui-tabular-nums" data-label="Tooth">${esc(p.teeth)}</td>
    <td data-label="Procedure"><strong>${esc(p.name)}</strong>${unitTag}${stageChip}</td>
    <td class="ui-tabular-nums" data-label="Cost">${esc(formatINR(p.cost))}</td>
    <td class="ui-tabular-nums" data-label="Discount">${esc(formatINR(p.discount || 0))}</td>
    <td class="ui-tabular-nums" data-label="Total"><strong>${esc(formatINR(p.total))}</strong></td>
    <td data-label="Notes">${esc(p.notes || '')}</td>
    <td class="ui-nowrap" data-label="Action">
      <span class="d-inline-flex flex-wrap ui-gap-1">
        <button type="button" class="btn btn-xs btn-outline-primary js-proc-stages" data-proc-id="${esc(p.id)}" data-proc-name="${esc(p.name || '')}" data-proc-teeth="${esc(p.teeth || '')}" data-stages="${stageJson}">Stages</button>
        <button type="button" class="btn btn-xs btn-outline-secondary js-proc-edit" data-proc-id="${esc(p.id)}" data-patient-id="${esc(pid)}" data-teeth="${esc(p.teeth || '')}" data-name="${esc(p.name || '')}" data-cost="${esc(p.cost || 0)}" data-discount="${esc(p.discount || 0)}" data-notes="${esc(p.notes || '')}" data-billing-unit="${esc(bUnit)}" data-doctor-id="${esc(p.doctorId || '')}" data-hsn-sac="${esc(p.hsnSac || '999312')}" data-gst-rate="${esc(p.gstRate !== null && p.gstRate !== undefined ? p.gstRate : '')}" data-proc-teeth="${esc(p.teeth || '')}" data-proc-name="${esc(p.name || '')}" data-proc-cost="${esc(p.cost || 0)}" data-proc-discount="${esc(p.discount || 0)}" data-proc-notes="${esc(p.notes || '')}">Edit</button>
        <button type="button" class="btn btn-xs btn-outline-danger js-proc-delete" data-proc-id="${esc(p.id)}" data-proc-name="${esc(p.name || '')}" hx-post="/dental/deleteprocedure" hx-vals='${esc(JSON.stringify({ id: p.id, patientId: pid }))}' hx-target="#section2" hx-swap="innerHTML" hx-confirm="Delete procedure ${esc(p.name)}?" data-ui-sync="clinical">Delete</button>
      </span>
    </td>
  </tr>`;
  }).join('')
    || '<tr><td colspan="7" class="text-center text-muted ui-empty-row">No procedures added for this patient</td></tr>';
  const procPresets = [
    { name: 'Consultation', cost: 300 },
    { name: 'Scaling & Polishing', cost: 1500 },
    { name: 'Composite Filling', cost: 1200 },
    { name: 'Root Canal Therapy', cost: 4500 },
    { name: 'Extraction', cost: 1000 },
    { name: 'Zirconia Crown', cost: 6500 },
    { name: 'IOPA X-Ray', cost: 300 }
  ];
  const procQuickChipsHtml = procPresets.map((pr) => {
    const matched = (state.proceduresMasterList || []).find((m) => String(m.name || '').toLowerCase() === pr.name.toLowerCase());
    const costNum = matched && Number(String(matched.cost || '').replace(/[^\d.]/g, '')) > 0
      ? Number(String(matched.cost || '').replace(/[^\d.]/g, ''))
      : pr.cost;
    const bUnit = (matched && (matched.billingUnit || matched.billing_unit)) || 'tooth';
    return `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-proc-quick-chip" data-proc-name="${esc(pr.name)}" data-proc-cost="${esc(costNum)}" data-billing-unit="${esc(bUnit)}">${esc(pr.name)}</button>`;
  }).join('');
  const printBillBtnHtml = list.length
    ? `<button type="button" class="btn btn-sm btn-outline-primary js-print-procedures-bill" data-patient-id="${esc(pid)}" data-patient-name="${esc(pat.fullName || '')}" data-patient-file="${esc(pat.fileNumber || '')}" data-patient-mobile="${esc(pat.mobile || '')}"><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Bill / Invoice</button>`
    : '';
  return `<div class="card p-3" data-proc-workspace="consultation" data-patient-id="${esc(pid)}">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2"><h2 class="h5 m-0">Dental Procedures</h2>${printBillBtnHtml}</div>
    <div class="d-flex flex-wrap align-items-center mb-3 ui-proc-quick-row ui-gap-1" aria-label="One-tap common procedures"><span class="small text-muted mr-1">Quick Add:</span>${procQuickChipsHtml}</div>
    <form class="form-row align-items-end mb-3" hx-post="/dental/addprocedure" hx-target="#section2" hx-swap="innerHTML" data-ui-toast="Procedure added" data-ui-sync="clinical">
      <input type="hidden" name="patientId" value="${esc(pid)}">
      <div class="col-md-2 mb-2 mb-md-0"><label for="procTooth" class="small text-muted mb-1" title="FDI Two-Digit Notation (11–48)">Tooth # (FDI)</label><input name="teeth" id="procTooth" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 16 (11–48)"></div>
      <div class="col-md-3 mb-2 mb-md-0"><label for="procName" class="small text-muted mb-1">Procedure</label><input name="name" id="procName" list="dcProcCatalog" class="form-control form-control-sm" placeholder="e.g. Composite Filling" value="" required><datalist id="dcProcCatalog">${catalogOpts}</datalist></div>
      <div class="col-md-2 mb-2 mb-md-0"><label for="procBillingUnit" class="small text-muted mb-1">Fee Unit</label><select name="billingUnit" id="procBillingUnit" class="form-control form-control-sm"><option value="tooth">Per Tooth</option><option value="quadrant">Per Quadrant</option><option value="arch">Per Arch</option><option value="visit">Per Visit</option><option value="package">Flat Package</option></select></div>
      <div class="col-md-2 mb-2 mb-md-0"><label for="procCost" class="small text-muted mb-1">Cost (${esc(activeCurrencyCode)})</label><input name="cost" id="procCost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 1500" required></div>
      <div class="col-md-2 mb-2 mb-md-0"><label for="procHsnSac" class="small text-muted mb-1">SAC / GST%</label><div class="d-flex ui-gap-1"><input name="hsnSac" id="procHsnSac" class="form-control form-control-sm tabular-nums" value="999312" placeholder="999312" aria-label="HSN or SAC code"><input name="gstRate" id="procGstRate" type="number" min="0" max="28" step="0.5" class="form-control form-control-sm tabular-nums" placeholder="0%" aria-label="GST rate percent"></div></div>
      <div class="col-md-1"><button type="submit" class="btn btn-sm btn-primary btn-block">Add</button></div>
    </form>
    <div class="js-proc-inline-editor mb-3 ui-d-none"></div>
    <div class="js-proc-stage-drawer mb-3 ui-d-none"></div>
    <div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards"><thead><tr><th>Tooth</th><th>Procedure</th><th>Cost</th><th>Discount</th><th>Total</th><th>Notes</th><th class="ui-w-128">Action</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function getPatientAllergyAlertList(p) {
  if (!p) return [];
  const seen = new Set();
  const out = [];
  const pushAlert = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    const base = key.replace(/\s+allergy$/i, '').trim();
    const existingIdx = out.findIndex((item) => item.toLowerCase().replace(/\s+allergy$/i, '').trim() === base);
    if (existingIdx >= 0) {
      if (/\ballergy$/i.test(clean) && !/\ballergy$/i.test(out[existingIdx])) {
        seen.add(key);
        out[existingIdx] = clean;
      }
      return;
    }
    seen.add(key);
    out.push(clean);
  };
  const CLINICAL_ALERT_RE = /(allerg|penicillin|amoxicill|amoxycill|ampicill|augmentin|amoxyclav|beta[- ]?lactam|sulfa|nsaid|aspirin|ibuprofen|ketorol|diclofenac|aceclofenac|naproxen|piroxicam|mefenamic|lidocaine|lignocaine|warfarin|anticoagulant|antiplatelet|blood[- ]?thinner|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|bleeding|hemophilia|haemophilia|pregnan|lactat|breastfeed)/i;

  const conds = state.patientConditions[p.id] || state.patientConditions[String(p.id)] || [];
  for (const c of conds) {
    if (c && c.name) pushAlert(c.name);
    if (c && c.flag && CLINICAL_ALERT_RE.test(String(c.flag))) pushAlert(c.flag);
  }

  for (const field of [p.allergies, p.medicalAlerts, p.medicalHistory, p.medicalConditions]) {
    if (Array.isArray(field)) {
      for (const item of field) {
        if (item && typeof item === 'object') {
          pushAlert(item.name || item.label || item.title || '');
        } else {
          for (const part of String(item || '').split(/[,;\n]+/)) pushAlert(part);
        }
      }
    } else {
      const extra = field ? String(field).trim() : '';
      if (extra) {
        if (extra.startsWith('[')) {
          try {
            const parsed = JSON.parse(extra);
            if (Array.isArray(parsed)) {
              for (const item of parsed) pushAlert(item && typeof item === 'object' ? (item.name || item.label || item.title || '') : item);
              continue;
            }
          } catch {}
        }
        for (const part of extra.split(/[,;\n]+/)) pushAlert(part);
      }
    }
  }

  const pidStr = String(p.id);
  for (const ex of (state.clinicalExams || [])) {
    if (!ex || String(ex.patientId) !== pidStr) continue;
    for (const txt of [ex.chiefComplaint, ex.oralExam, ex.diagnosis, ex.treatmentPlan, ex.notes]) {
      const raw = String(txt || '').trim();
      if (!raw || !CLINICAL_ALERT_RE.test(raw)) continue;
      for (const seg of raw.split(/[,;\n.]+/)) {
        if (CLINICAL_ALERT_RE.test(seg)) pushAlert(seg);
      }
    }
  }
  for (const n of (state.notes || [])) {
    if (!n || String(n.patientId) !== pidStr) continue;
    const raw = String(n.note || n.text || '').trim();
    if (!raw || !CLINICAL_ALERT_RE.test(raw)) continue;
    for (const seg of raw.split(/[,;\n.]+/)) {
      if (CLINICAL_ALERT_RE.test(seg)) pushAlert(seg);
    }
  }
  return out;
}

function getCombinedAlertsForItem(patientId, extraAlerts = null) {
  const seen = new Set();
  const out = [];
  const push = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  const p = findPatient(patientId);
  if (p) {
    for (const item of getPatientAllergyAlertList(p)) push(item);
  }
  const addFrom = (val) => {
    if (!val) return;
    if (Array.isArray(val)) {
      for (const x of val) {
        if (x && typeof x === 'object') push(x.name || x.label || x.title || '');
        else push(x);
      }
      return;
    }
    const s = String(val).trim();
    if (!s) return;
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) { addFrom(parsed); return; }
      } catch {}
    }
    for (const part of s.split(/[,;\n]+/)) push(part);
  };
  addFrom(extraAlerts);
  const pid = resolvePatientId(patientId, '');
  const conds = (pid && state && state.patientConditions && (state.patientConditions[pid] || state.patientConditions[String(pid)])) || [];
  for (const c of conds) {
    if (c && c.name) push(c.name);
  }
  const isCrit = conds.some((c) => /high|critical|severe/i.test(String(c.alertLevel || '')))
    || out.some((a) => /penicillin|warfarin|anticoagulant|bleeding|anaphyl|hbv|hiv|hepatitis|diabet|hypertens|pregnan/i.test(String(a)));
  return { alerts: out, isCrit };
}

function renderPatientAlertBadgeHtml(patientId, extraAlerts = null, extraCls = '') {
  const { alerts, isCrit } = getCombinedAlertsForItem(patientId, extraAlerts);
  if (!alerts.length) return '';
  const cls = isCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high';
  const label = alerts.join(', ');
  return `<div class="mt-1"><span class="${cls}${extraCls ? ' ' + extraCls : ''} ui-wrap-normal ui-leading-snug ui-text-left" title="Medical / Allergy Alert: ${esc(label)}"><i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ${esc(label)}</span></div>`;
}

function buildRxAllergyHelperHtml(p, inputId, warnId) {
  const alerts = getPatientAllergyAlertList(p);
  const alertsJson = esc(JSON.stringify(alerts));
  const bannerHtml = alerts.length
    ? `<div class="alert alert-warning py-2 px-3 mb-2 small" role="status" data-rx-allergies="${alertsJson}" data-rx-warn-target="${esc(warnId)}" data-rx-input-id="${esc(inputId)}">
      <strong><i class="fas fa-exclamation-triangle mr-1" aria-hidden="true"></i>Patient Medical / Allergy Alert:</strong> ${esc(alerts.join(', '))}
    </div>`
    : `<div class="d-none" data-rx-allergies="[]" data-rx-warn-target="${esc(warnId)}" data-rx-input-id="${esc(inputId)}"></div>`;
  return `${bannerHtml}
    <div id="${esc(warnId)}" class="alert alert-danger py-2 px-3 mb-2 small d-none" role="alert"></div>`;
}

function buildClinicalAjaxOnsubmit(patientId) {
  return `(function(f,e){if(e.defaultPrevented)return false;e.preventDefault();var fb=f.querySelector('.ui-clinical-feedback');if(fb){fb.className='ui-clinical-feedback';fb.textContent='';}var isBillForm=Boolean(f.id&&f.id.indexOf('uiAddBillForm_')===0);if(isBillForm){var descEl=f.querySelector('#billDesc,.js-bill-init-desc');var totEl=f.querySelector('#billTotal,.js-bill-init-total');var paidEl=f.querySelector('#billPaid,.js-bill-init-paid');var descVal=String(descEl?descEl.value:'').trim();var totRaw=String(totEl?totEl.value:'').trim();var tot=Number(totRaw);var paidRaw=(paidEl&&String(paidEl.value||'').trim()!=='')?Number(paidEl.value):0;var errTxt='';if(!descVal){errTxt='Please enter an invoice description.';}else if(!totRaw||!Number.isFinite(tot)||tot<=0){errTxt='Invoice total must be greater than zero.';}else if(!Number.isFinite(paidRaw)||paidRaw<0){errTxt='Initial paid amount cannot be negative.';}else if(paidRaw>tot){errTxt='Paid amount cannot exceed invoice total.';}if(errTxt){if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent=errTxt;}else if(window.uiNotify){window.uiNotify(errTxt,'error');}return false;}}var sb=f.querySelector('button[type="submit"]');if(sb&&sb.disabled)return false;if(sb){sb.disabled=true;sb.setAttribute('aria-busy','true');}var fd=new FormData(f),b={},multiNames={};f.querySelectorAll('input[type=checkbox][data-multi-checkbox]').forEach(function(cb){multiNames[cb.name]=true;if(!Array.isArray(b[cb.name]))b[cb.name]=[];if(cb.checked)b[cb.name].push(cb.value);});fd.forEach(function(v,k){if(multiNames[k])return;if(f.elements[k]&&f.elements[k].type==='checkbox'){b[k]=f.elements[k].checked;}else{b[k]=v;}});f.querySelectorAll('input[type=checkbox]').forEach(function(cb){if(!multiNames[cb.name])b[cb.name]=cb.checked;});if(isBillForm&&!b.mode){var mEl=f.querySelector('select[name="mode"]');b.mode=(mEl&&mEl.value)||'Pending';}fetch(f.action,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify(b)}).then(function(r){return r.json().catch(function(){return {};}).then(function(d){return {ok:r.ok,data:d};});}).then(function(res){if(!res.ok||(res.data&&res.data.ok===false)){throw new Error((res.data&&res.data.error)||'Could not save.');}var d=res.data;var msg=(d&&d.message)||'Saved.';if(isBillForm||!fb){if(window.uiNotify)window.uiNotify(msg,'success');}else{fb.className='ui-clinical-feedback alert alert-success mt-2 py-2 px-3';fb.textContent=msg;}if(window.dentagramSync)window.dentagramSync.notify(isBillForm?'billing':'clinical');if(typeof GetTimelineView==='function'&&typeof flagA!=='undefined'){try{GetTimelineView(flagA);}catch(ex){}}if(typeof GetBillingDetail==='function'){try{GetBillingDetail('${esc(patientId)}');}catch(ex){}}try{f.dispatchEvent(new CustomEvent('ui:clinical-saved',{bubbles:true,detail:{actionUrl:f.action,message:msg,data:d}}));}catch(ex){}}).catch(function(err){var emsg=window.uiFormatFriendlyError?window.uiFormatFriendlyError(err,'Could not save.'):((err&&err.message)||'Could not save.');if(fb){fb.className='ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';fb.textContent=emsg;}else if(window.uiNotify){window.uiNotify(emsg,'error');}}).finally(function(){if(sb){sb.disabled=false;sb.removeAttribute('aria-busy');}});return false;})(this,event)`;
}

function buildUnifiedRxHtml(patientId, context = 'consultation') {
  const pid = resolvePatientId(patientId, '');
  const p = pid ? findPatient(pid) : null;
  if (!p) return buildNoPatientSelectedHtml('prescriptions');
  const isConsult = context === 'consultation';
  const items = (state.prescriptions || []).filter((r) => String(r.patientId) === String(p.id));
  const masterOpts = (state.medicinesMasterList || state.remediesMasterList || [])
    .map((m) => `<option value="${esc(m.name)}">${esc(m.name)}${(m.dosage || m.defaultDosage) ? ` (${esc(m.dosage || m.defaultDosage)})` : ''}</option>`)
    .join('');
  const pkgList = state.packageRemediesList || [];
  const alertsJson = esc(JSON.stringify(getPatientAllergyAlertList(p)));
  const medInputId = isConsult ? 'rxMedConsult' : 'rxMed';
  const doseInputId = isConsult ? 'rxDoseConsult' : 'rxDosage';
  const durInputId = isConsult ? 'rxDurConsult' : 'rxDur';
  const instInputId = isConsult ? 'rxInstConsult' : 'rxInst';
  const warnId = isConsult ? 'rxAllergyWarnConsult' : 'rxAllergyWarnModal';
  const allergyBlock = buildRxAllergyHelperHtml(p, medInputId, warnId);

  const docNameRaw = String((state.doctor && state.doctor.name) || '').trim();
  const docKitLabel = docNameRaw ? `${docNameRaw}'s Quick Apply Kits:` : 'My Quick Apply Kits:';
  const pkgBarHtml = `<div class="d-flex flex-wrap align-items-center justify-content-between mb-3 p-2 rounded border ui-bg-subtle ui-gap-2">
        <div class="d-flex flex-wrap align-items-center ui-gap-2">
          <label for="rxPkgSelect_${esc(context)}" class="small font-weight-bold mb-0 text-muted text-nowrap"><i class="fas fa-boxes mr-1" aria-hidden="true"></i>${esc(docKitLabel)}</label>
          <select id="rxPkgSelect_${esc(context)}" class="form-control form-control-sm ui-filter-select-190 js-rx-pkg-select">
            <option value="">${pkgList.length ? 'Select your quick-apply kit...' : 'No personal kits yet'}</option>
            ${pkgList.map((k) => {
              const medNames = Array.isArray(k.medicines) ? k.medicines.map((m) => m.medicine).filter(Boolean).join(', ') : String(k.items || '');
              return `<option value="${esc(k.id)}" data-medicines="${esc(medNames)}">${esc(k.name)}${k.items ? ` — ${esc(String(k.items).slice(0, 60))}` : ''}</option>`;
            }).join('')}
          </select>
          <button type="button" class="btn btn-xs btn-outline-primary js-rx-apply-pkg" data-rx-context="${esc(context)}" data-patient-id="${esc(p.id)}" data-select-id="rxPkgSelect_${esc(context)}" data-endpoint="${isConsult ? '/dental/applypackage' : '/patient/applypackage'}"${pkgList.length ? '' : ' disabled'}>Apply Kit</button>
        </div>
        <button type="button" class="btn btn-xs btn-outline-secondary js-rx-manage-kits" data-rx-context="${esc(context)}" data-patient-id="${esc(p.id)}"><i class="fas fa-plus mr-1" aria-hidden="true"></i>Create / Manage My Kits</button>
      </div>
      <div class="js-rx-kit-builder mb-3 ui-d-none"></div>`;

  const commonDentalRx = [
    { name: 'Amoxicillin 500mg', dose: '1-1-1', dur: '5 Days', inst: 'After Food' },
    { name: 'Ibuprofen 400mg', dose: '1-0-1', dur: '3 Days', inst: 'After Food' },
    { name: 'Paracetamol 650mg', dose: '1-0-1', dur: '3 Days', inst: 'After Food' },
    { name: 'Metronidazole 400mg', dose: '1-1-1', dur: '5 Days', inst: 'After Food' },
    { name: 'Pantoprazole 40mg', dose: '1-0-0', dur: '5 Days', inst: 'Before Food' },
    { name: 'Chlorhexidine 0.2% Mouthwash', dose: '1-0-1', dur: '7 Days', inst: 'After Food' }
  ];
  const hasPenicillinAllergy = getPatientAllergyAlertList(p).some((a) => /penicillin|amoxicill|amoxycill|ampicill|augmentin|amoxyclav|beta[- ]?lactam/i.test(String(a)));
  const quickRxChipsHtml = `<div class="d-flex flex-wrap align-items-center mb-3 ui-rx-quick-bar ui-gap-1-5" aria-label="Common dental prescriptions">
    <span class="small text-muted font-weight-bold mr-1">Quick Prescriptions:</span>
    ${commonDentalRx.map((q) => {
      const warnPen = hasPenicillinAllergy && /amoxicillin|amoxycillin|augmentin|amoxyclav|ampicillin|penicillin/i.test(q.name);
      const cls = warnPen ? 'btn btn-xs btn-outline-danger ui-rx-chip js-rx-quick-med' : 'btn btn-xs btn-outline-secondary ui-rx-chip js-rx-quick-med';
      const titleAttr = warnPen ? ' title="Caution: documented Penicillin allergy"' : '';
      const iconHtml = warnPen ? '<i class="fas fa-exclamation-triangle mr-1" aria-hidden="true"></i>' : '';
      return `<button type="button" class="${cls}"${titleAttr} data-ui-action="fill-rx-chip" data-rx-med-id="${esc(medInputId)}" data-rx-dose-id="${esc(doseInputId)}" data-rx-dur-id="${esc(durInputId)}" data-rx-inst-id="${esc(instInputId)}" data-rx-med="${esc(q.name)}" data-rx-dose="${esc(q.dose)}" data-rx-dur="${esc(q.dur)}" data-rx-inst="${esc(q.inst)}">${iconHtml}${esc(q.name)}</button>`;
    }).join('')}
  </div>`;
  const lastRxItem = items.length ? items[items.length - 1] : null;
  const copyLastRxBtnHtml = lastRxItem
    ? `<button type="button" class="btn btn-sm btn-outline-primary js-rx-copy-last" data-ui-action="fill-rx-chip" data-rx-med-id="${esc(medInputId)}" data-rx-dose-id="${esc(doseInputId)}" data-rx-dur-id="${esc(durInputId)}" data-rx-inst-id="${esc(instInputId)}" data-rx-med="${esc(lastRxItem.medicine || lastRxItem.drugName || '')}" data-rx-dose="${esc(lastRxItem.dosage || '')}" data-rx-dur="${esc(lastRxItem.duration || '')}" data-rx-inst="${esc(lastRxItem.instruction || lastRxItem.instructions || '')}"><i class="far fa-copy mr-1" aria-hidden="true"></i>Copy Last Prescription</button>`
    : `<button type="button" class="btn btn-sm btn-outline-secondary" disabled title="No previous prescription on file for this patient"><i class="far fa-copy mr-1" aria-hidden="true"></i>Copy Last Prescription</button>`;

  const doseChips = ['1-0-1', '1-1-1', '0-0-1', '1-0-0', 'SOS']
    .map((v) => `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-chip" data-rx-target="${esc(doseInputId)}" data-rx-val="${esc(v)}">${esc(v)}</button>`).join('');
  const durChips = ['3 Days', '5 Days', '7 Days', '10 Days']
    .map((v) => `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-chip" data-rx-target="${esc(durInputId)}" data-rx-val="${esc(v)}">${esc(v)}</button>`).join('');
  const instChips = ['After Food', 'Before Food', 'At Night', 'SOS']
    .map((v) => `<button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-chip" data-rx-target="${esc(instInputId)}" data-rx-val="${esc(v)}">${esc(v)}</button>`).join('');
  const latestVitals = (state.patientVitals && state.patientVitals[p.id] && state.patientVitals[p.id][0]) || null;
  const patWeight = latestVitals && latestVitals.weight ? String(latestVitals.weight).replace(/[^\d.]/g, '') : '';
  const langSelectId = `rxLangSelect_${context}`;
  const langOptions = [
    ['en', 'English'], ['ta', 'Tamil (தமிழ்)'], ['hi', 'Hindi (हिन्दी)'],
    ['te', 'Telugu (తెలుగు)'], ['kn', 'Kannada (ಕನ್ನಡ)'], ['ml', 'Malayalam (മലയാളം)'],
    ['mr', 'Marathi (मराठी)'], ['gu', 'Gujarati (ગુજરાતી)'], ['bn', 'Bengali (বাংলা)']
  ].map(([code, lbl]) => `<option value="${esc(code)}">${esc(lbl)}</option>`).join('');

  const rows = items.map((r) => `<tr data-rx-row-id="${esc(r.id)}" data-rx-qty="${esc(r.qty || '')}" data-rx-man="${esc(r.mAN || r.dosage || '')}" data-rx-food="${esc(r.foodTiming || r.instruction || '')}" data-rx-days="${esc(r.durationDays || '')}">
    <td data-label="Medicine"><strong>${esc(r.medicine || r.drugName)}</strong>${r.qty ? ` <span class="badge badge-light border ui-rx-qty-pill tabular-nums ml-1">Qty ${esc(r.qty)}</span>` : ''}</td>
    <td data-label="Dosage" class="tabular-nums">${esc(r.dosage || r.mAN || '—')}</td>
    <td data-label="Duration">${esc(r.duration || '—')}</td>
    <td data-label="Instruction">${esc(r.instruction || r.foodTiming || r.instructions || '—')}</td>
    <td class="ui-nowrap" data-label="Actions">
      <span class="d-inline-flex ui-gap-1">
        <button type="button" class="btn btn-xs btn-outline-secondary js-rx-edit" data-rx-context="${esc(context)}" data-patient-id="${esc(p.id)}" data-rx-id="${esc(r.id)}" data-rx-medicine="${esc(r.medicine || r.drugName || '')}" data-rx-dosage="${esc(r.dosage || '')}" data-rx-duration="${esc(r.duration || '')}" data-rx-instruction="${esc(r.instruction || r.instructions || '')}">Edit</button>
        <button type="button" class="btn btn-xs btn-outline-danger js-rx-delete" data-rx-context="${esc(context)}" data-patient-id="${esc(p.id)}" data-rx-id="${esc(r.id)}" data-rx-medicine="${esc(r.medicine || r.drugName || '')}" data-ui-self-confirm="1">Delete</button>
      </span>
    </td>
  </tr>`).join('')
    || '<tr><td colspan="5" class="text-center text-muted ui-empty-row">No prescriptions recorded for this patient</td></tr>';

  const formAttrs = isConsult
    ? `id="uiAddPrescriptionForm_consult" class="js-unified-rx-form mb-3" hx-post="/dental/addprescription" hx-target="#section3" hx-swap="innerHTML" data-ui-toast="Prescription added" data-ui-sync="clinical" data-rx-context="consultation" data-rx-allergies="${alertsJson}" data-rx-warn-target="${esc(warnId)}"`
    : `id="uiAddPrescriptionForm" class="ui-clinical-form js-unified-rx-form mb-3" action="/patient/getaddprescription" method="post" data-action="/patient/getaddprescription" data-rx-context="patient" data-rx-allergies="${alertsJson}" data-rx-warn-target="${esc(warnId)}" data-ui-clinical-submit="1" data-patient-id="${esc(p.id)}"`;

  return `<div class="card p-3 ui-rx-workspace" data-rx-workspace="${esc(context)}" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}" data-patient-mobile="${esc(p.mobile || '')}" data-patient-weight="${esc(patWeight)}">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">
      <h2 class="h5 m-0">Prescriptions <span class="badge ui-badge ui-badge-teal tabular-nums ml-1">${items.length}</span></h2>
      <div class="d-inline-flex flex-wrap align-items-center ui-gap-1-5">
        <label for="${esc(langSelectId)}" class="sr-only">Prescription print language</label>
        <select id="${esc(langSelectId)}" class="form-control form-control-sm ui-rx-lang-select js-rx-lang-select" data-rx-lang-select="1">${langOptions}</select>
        <button type="button" class="btn btn-sm btn-outline-secondary js-rx-ped-helper" data-patient-weight="${esc(patWeight)}"><i class="fas fa-weight mr-1" aria-hidden="true"></i>Pediatric Dose</button>
        ${copyLastRxBtnHtml}
        <button type="button" class="btn btn-sm btn-outline-success js-rx-wa-send" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}" data-patient-mobile="${esc(p.mobile || '')}"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>WhatsApp</button>
        <button type="button" class="btn btn-sm btn-outline-primary js-rx-share-pdf" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}"><i class="fas fa-file-pdf mr-1" aria-hidden="true"></i>Share PDF</button>
        <button type="button" class="btn btn-sm btn-outline-secondary js-rx-print" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}"><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Prescription</button>
      </div>
    </div>
    <div class="js-rx-ped-panel mb-2 ui-d-none"></div>
    ${allergyBlock}
    ${pkgBarHtml}
    ${quickRxChipsHtml}
    <form ${formAttrs}>
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <input type="hidden" name="patientID" value="${esc(p.id)}">
      <input type="hidden" name="mAN" class="js-rx-man-hidden" value="">
      <input type="hidden" name="foodTiming" class="js-rx-food-hidden" value="">
      <input type="hidden" name="durationDays" class="js-rx-days-hidden" value="">
      <input type="hidden" name="qty" class="js-rx-qty-hidden" value="">
      <div class="form-row">
        <div class="col-12 col-md-4 mb-2">
          <label for="${esc(medInputId)}" class="small text-muted mb-1">Medicine (Brand or Generic)</label>
          <input name="medicine" id="${esc(medInputId)}" list="uiRxMaster" class="form-control form-control-sm" placeholder="Search brand or generic..." value="" autocomplete="off" required>
          <datalist id="uiRxMaster">${masterOpts}</datalist>
        </div>
        <div class="col-12 col-md-8 mb-2">
          <div class="ui-rx-grid">
            <div>
              <label for="${esc(doseInputId)}" class="small text-muted mb-1">Morning-Afternoon-Night</label>
              <div class="ui-rx-man-group mb-1" role="group" aria-label="Morning Afternoon Night dosage toggle">
                <button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-man-btn" data-slot="0" aria-pressed="false">M</button>
                <button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-man-btn" data-slot="1" aria-pressed="false">A</button>
                <button type="button" class="btn btn-xs btn-outline-secondary ui-rx-chip js-rx-man-btn" data-slot="2" aria-pressed="false">N</button>
              </div>
              <input name="dosage" id="${esc(doseInputId)}" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 1-0-1">
              <div class="ui-rx-chip-row mt-1 ui-rx-chip-group">${doseChips}</div>
            </div>
            <div>
              <label for="${esc(durInputId)}" class="small text-muted mb-1">Duration</label>
              <input name="duration" id="${esc(durInputId)}" class="form-control form-control-sm" value="" placeholder="e.g. 5 Days">
              <div class="ui-rx-chip-row mt-1 ui-rx-chip-group">${durChips}</div>
              <div class="mt-1"><span class="badge badge-light border ui-rx-qty-pill tabular-nums js-rx-qty-preview">Qty: —</span></div>
            </div>
            <div>
              <label for="${esc(instInputId)}" class="small text-muted mb-1">Food Timing / Instruction</label>
              <input name="instruction" id="${esc(instInputId)}" class="form-control form-control-sm" value="" placeholder="e.g. After Food">
              <div class="ui-rx-chip-row mt-1 ui-rx-chip-group">${instChips}</div>
            </div>
          </div>
        </div>
      </div>
      <div class="d-flex justify-content-end mt-1">
        <button type="submit" class="btn btn-sm btn-primary">Add Prescription</button>
      </div>
      <div class="ui-clinical-feedback" role="status" aria-live="polite"></div>
    </form>
    <div class="js-rx-inline-editor mb-3 ui-d-none"></div>
    <div class="table-responsive" tabindex="0"><table class="table table-bordered table-sm mb-0 ui-responsive-cards"><thead><tr><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instruction</th><th class="ui-w-128">Actions</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function buildPrescriptionsHtml(patientId) {
  return buildUnifiedRxHtml(patientId, 'consultation');
}

function buildConsultationHistoryHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('consultation history');
  const exams = (state.clinicalExams || []).filter((x) => String(x.patientId) === String(p.id));
  const conds = (state.dentalConditions || []).filter((x) => String(x.patientId) === String(p.id));
  const procs = (state.dentalProcedures || []).filter((x) => String(x.patientId) === String(p.id));
  const rxList = (state.prescriptions || []).filter((x) => String(x.patientId) === String(p.id));
  const notes = (state.notes || []).filter((x) => String(x.patientId) === String(p.id));
  if (!exams.length && !conds.length && !procs.length && !rxList.length && !notes.length) {
    return `<div class="card p-4 text-center text-muted">No prior consultation history recorded for ${esc(p.fullName)}.</div>`;
  }
  const byDate = new Map();
  const bucket = (rawDate) => {
    const label = formatDisplayDate(rawDate) || formatDisplayDate(p.addedDate) || 'Recent Visit';
    const ts = parsePatientActivityDateMs(rawDate) || parsePatientActivityDateMs(label) || 0;
    if (!byDate.has(label)) byDate.set(label, { date: label, ts, exams: [], conds: [], procs: [], rx: [], notes: [] });
    return byDate.get(label);
  };
  exams.forEach((e) => bucket(e.date).exams.push(e));
  conds.forEach((c) => bucket(c.date).conds.push(c));
  procs.forEach((pr) => bucket(resolveProcedureDisplayDate(pr, notes, p.addedDate, state)).procs.push(pr));
  rxList.forEach((r) => bucket(r.date).rx.push(r));
  notes.forEach((n) => bucket(n.date).notes.push(n));

  const sortedVisits = Array.from(byDate.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const addendumsAll = Array.isArray(state.clinicalNoteAddendums) ? state.clinicalNoteAddendums : [];
  const cardsHtml = sortedVisits.map((v, idx) => {
    const examBlock = v.exams.map((e) => {
      const exAdds = addendumsAll.filter((a) => String(a.examId) === String(e.id));
      const lockBadge = e.isLocked ? '<span class="ui-note-locked-badge ml-1"><i class="fas fa-lock mr-1" aria-hidden="true"></i>Locked</span>' : '';
      const addHtml = exAdds.length
        ? `<ul class="list-unstyled small mt-1 mb-0 pl-2 border-left">${exAdds.map((a) => `<li><strong>Addendum</strong> <span class="text-muted tabular-nums">(${esc(a.authorName || 'Doctor')} · ${esc(String(a.createdAt || '').slice(0, 16).replace('T', ' '))})</span>: ${esc(a.noteText)}</li>`).join('')}</ul>`
        : '';
      return `<div class="small mb-2">${lockBadge}${e.chiefComplaint ? `<strong>Complaint:</strong> ${esc(e.chiefComplaint)} ` : ''}${e.diagnosis ? `<strong>Diagnosis:</strong> ${esc(e.diagnosis)}` : ''}${e.treatmentPlan ? `<div class="text-muted">Plan: ${esc(e.treatmentPlan)}</div>` : ''}${addHtml}</div>`;
    }).join('');
    const condBlock = v.conds.length ? `<div class="mb-2 d-flex flex-wrap ui-gap-1">${v.conds.map((c) => {
      const surf = String(c.surfaces || '').trim().toUpperCase().replace(/[^MODBLI]/g, '');
      return `<span class="badge badge-light border tabular-nums">#${esc(c.teeth)}${surf ? ` ${esc(surf)}` : ''} ${esc(c.conditionName || '')}</span>`;
    }).join('')}</div>` : '';
    const procBlock = v.procs.length ? `<ul class="list-unstyled small mb-2">${v.procs.map((pr) => `<li class="py-1 border-top d-flex justify-content-between"><span><strong>#${esc(pr.teeth || '—')}</strong> ${esc(pr.name)}</span><strong class="tabular-nums">${esc(formatINR(pr.total))}</strong></li>`).join('')}</ul>` : '';
    const rxBlock = v.rx.length ? `<div class="small text-muted mb-1"><strong>Prescriptions:</strong> ${v.rx.map((r) => `${esc(r.medicine || r.drugName)} (${esc(r.dosage || '—')})`).join(' · ')}</div>` : '';
    const noteBlock = v.notes.length ? `<div class="small text-muted">${v.notes.map((n) => esc(n.note || n.text)).join(' · ')}</div>` : '';
    return `<details class="card mb-2" ${idx === 0 ? 'open' : ''}>
      <summary class="card-header py-2 px-3 d-flex flex-wrap align-items-center justify-content-between ui-cursor-pointer ui-list-none-bare">
        <strong class="small tabular-nums">${esc(v.date)}</strong>
        <span class="small text-muted tabular-nums">${v.conds.length} cond · ${v.procs.length} proc · ${v.rx.length} ${v.rx.length === 1 ? 'prescription' : 'prescriptions'}</span>
      </summary>
      <div class="p-3">${examBlock}${condBlock}${procBlock}${rxBlock}${noteBlock}</div>
    </details>`;
  }).join('');
  return `<div class="card p-3">
    <h2 class="h5 mb-3">Consultation History — ${esc(p.fullName)}</h2>
    ${cardsHtml}
  </div>`;
}

function buildClinicalExamPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? (state.clinicalExams || []).filter((x) => x.patientId === p.id) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Clinical Examination', formId: 'uiClinicalExamForm', actionUrl: '/patient/getclinicalexamination', submitLabel: 'Save Examination',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examChiefComplaint">Chief Complaint</label><input id="examChiefComplaint" name="chiefComplaint" class="form-control form-control-sm" required placeholder="e.g., Pain in lower right molar"></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examDiagnosis">Provisional Diagnosis</label><input id="examDiagnosis" name="diagnosis" class="form-control form-control-sm" placeholder="e.g., Symptomatic pulpitis #46"></div>
    </div><div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examFindings">Oral &amp; Extraoral Findings</label><textarea id="examFindings" name="oralExam" rows="2" class="form-control form-control-sm" placeholder="Soft tissue, percussion, mobility, occlusion"></textarea></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="examPlan">Treatment Plan</label><textarea id="examPlan" name="treatmentPlan" rows="2" class="form-control form-control-sm" placeholder="Recommended procedures"></textarea></div>
    </div>`,
    headers: ['Date', 'Chief Complaint', 'Findings', 'Diagnosis', 'Plan'],
    rows: items.map((e) => [esc(formatDisplayDate(e.date)), esc(e.chiefComplaint || '—'), esc(e.oralExam || '—'), esc(e.diagnosis || '—'), esc(e.treatmentPlan || '—')]),
    emptyTitle: 'No clinical examinations recorded', emptyDesc: 'Record the initial chief complaint and intraoral findings above.'
  });
}

function buildProcedurePanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.dentalProcedures.filter((x) => x.patientId === p.id) : [];
  const opts = (state.proceduresMasterList || []).map((pr) => {
    const costNum = String(pr.cost || '').replace(/[^\d.]/g, '') || '0';
    return `<option value="${esc(pr.name)}" data-cost="${esc(costNum)}">${esc(pr.name)} (${esc(formatINR(Number(costNum) || 0))})</option>`;
  }).join('');
  return renderClinicalPanelHtml({
    patient: p, title: 'Procedures', formId: 'uiAddProcedureForm', actionUrl: '/patient/getaddprocedure', submitLabel: 'Add Procedure',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procName">Procedure</label><input id="procName" name="name" list="uiProcMaster" class="form-control form-control-sm" required placeholder="Root Canal / Scaling"><datalist id="uiProcMaster">${opts}</datalist></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procTeeth">Tooth / Quad (FDI, e.g. 11–48)</label><input id="procTeeth" name="teeth" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 16 or Q1"><small class="form-text text-muted ui-fs-12">FDI: 11–18 UR · 21–28 UL · 31–38 LL · 41–48 LR</small></div>
    </div><div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procCost">Fee (${esc(activeCurrencyCode)})</label><input id="procCost" name="cost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 1000" required></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="procDisc">Discount</label><input id="procDisc" name="discount" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="0"></div>
    </div>`,
    headers: ['Tooth', 'Procedure', 'Cost', 'Net Total', 'Notes', 'Action'],
    rows: items.map((pr) => [
      esc(`#${pr.teeth || '—'}`),
      `<strong>${esc(pr.name)}</strong>`,
      esc(formatINR(pr.cost)),
      esc(formatINR(pr.total)),
      esc(pr.notes || '—'),
      `<span class="d-inline-flex ui-gap-1"><button type="button" class="btn btn-xs btn-outline-secondary js-proc-edit" data-proc-id="${esc(pr.id)}" data-patient-id="${esc(p ? p.id : '')}" data-teeth="${esc(pr.teeth || '')}" data-name="${esc(pr.name || '')}" data-cost="${esc(pr.cost || 0)}" data-discount="${esc(pr.discount || 0)}" data-notes="${esc(pr.notes || '')}" data-proc-teeth="${esc(pr.teeth || '')}" data-proc-name="${esc(pr.name || '')}" data-proc-cost="${esc(pr.cost || 0)}" data-proc-discount="${esc(pr.discount || 0)}" data-proc-notes="${esc(pr.notes || '')}">Edit</button><button type="button" class="btn btn-xs btn-outline-danger js-proc-delete" data-proc-id="${esc(pr.id)}" data-proc-name="${esc(pr.name || '')}">Delete</button></span>`
    ]),
    emptyTitle: 'No procedures logged', emptyDesc: 'Select a clinical procedure from the catalog above to record it.'
  });
}

function buildPrescriptionPanelHtml(patientId) {
  return buildUnifiedRxHtml(patientId, 'patient');
}

function buildPatientNotesPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.notes.filter((n) => n.patientId === p.id) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Clinical Notes', formId: 'uiAddPatientNoteForm', actionUrl: '/patient/getpatientnotes', submitLabel: 'Save Note',
    fieldsHtml: `<div class="form-row">
      <div class="col-sm-4 mb-2"><label class="small mb-1" for="noteArch">Category / Arch</label><select id="noteArch" name="arch" class="form-control form-control-sm ui-min-w-136"><option value="General">General</option><option value="Upper">Upper Arch</option><option value="Lower">Lower Arch</option><option value="Follow-up">Follow-up</option></select></div>
      <div class="col-sm-8 mb-2"><label class="small mb-1" for="noteText">Clinical Note</label><textarea id="noteText" name="note" rows="2" required class="form-control form-control-sm" placeholder="Enter chart notes..."></textarea></div>
    </div>`,
    headers: ['Date', 'Category', 'Clinical Note'],
    rows: items.map((n) => [esc(formatDisplayDate(n.date)), esc(n.arch || 'General'), esc(n.note || n.text)]),
    emptyTitle: 'No notes recorded', emptyDesc: 'Add clinical progress notes above.'
  });
}

function buildVitalsPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? (state.patientVitals[p.id] || []) : [];
  const isBpHigh = (raw) => {
    const m = String(raw || '').match(/^(\d+)\s*\/\s*(\d+)/);
    return Boolean(m && (Number(m[1]) > 140 || Number(m[2]) > 90));
  };
  const isRbsHigh = (raw) => {
    const n = Number(String(raw || '').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n > 200;
  };
  return renderClinicalPanelHtml({
    patient: p, title: 'Patient Vitals', formId: 'uiAddVitalsForm', actionUrl: '/patient/addpatientvitals1', submitLabel: 'Save Vitals',
    fieldsHtml: `<div class="form-row">
      <div class="col-6 col-md-4 mb-2"><label class="small mb-1" for="vitBp">BP (mmHg)</label><input id="vitBp" name="bp" class="form-control form-control-sm tabular-nums" placeholder="120/80"></div>
      <div class="col-6 col-md-4 mb-2"><label class="small mb-1" for="vitRbs">RBS (mg/dL)</label><input id="vitRbs" name="rbs" type="number" min="20" max="900" step="1" class="form-control form-control-sm tabular-nums" placeholder="e.g. 110"></div>
      <div class="col-6 col-md-4 mb-2"><label class="small mb-1" for="vitSpo2">SpO2 (%)</label><input id="vitSpo2" name="spo2" class="form-control form-control-sm tabular-nums" placeholder="99"></div>
      <div class="col-6 col-md-4 mb-2"><label class="small mb-1" for="vitPulse">Pulse (/min)</label><input id="vitPulse" name="pulse" class="form-control form-control-sm tabular-nums" placeholder="72"></div>
      <div class="col-6 col-md-4 mb-2"><label class="small mb-1" for="vitWeight">Weight (kg)</label><input id="vitWeight" name="weight" type="number" min="0.5" max="500" step="0.1" class="form-control form-control-sm tabular-nums" placeholder="e.g. 65"></div>
      <div class="col-6 col-md-4 mb-2"><label class="small mb-1" for="vitTemp">Temp (°F)</label><input id="vitTemp" name="temp" class="form-control form-control-sm tabular-nums" placeholder="98.6"></div>
    </div>`,
    headers: ['Date', 'BP', 'RBS', 'SpO2', 'Pulse', 'Weight', 'Temp'],
    rows: items.map((v) => [
      esc(formatDisplayDate(v.date)),
      v.bp ? `<span class="${isBpHigh(v.bp) ? 'ui-dc-vital-chip is-alert' : 'tabular-nums'}">${esc(v.bp)}${isBpHigh(v.bp) ? ' !' : ''}</span>` : '—',
      v.rbs ? `<span class="${isRbsHigh(v.rbs) ? 'ui-dc-vital-chip is-alert' : 'tabular-nums'}">${esc(v.rbs)}${isRbsHigh(v.rbs) ? ' !' : ''}</span>` : '—',
      esc(v.spo2 || '—'),
      esc(v.pulse || '—'),
      esc(v.weight ? `${v.weight} kg` : '—'),
      esc(v.temp || '—')
    ]),
    emptyTitle: '', emptyDesc: '',
    extraHtml: items.length ? '' : '<div class="ui-vitals-empty-sentinel"></div>'
  });
}

function buildRadiographsGalleryHtml(patientId, items = [], isReport = false) {
  const pid = String(patientId || '');
  if (!items.length) {
    return `<div id="pdFilesGallery" class="ui-xray-grid mt-3" data-patient-id="${esc(pid)}" data-r2-gallery="1" data-xray-gallery="1">
      <div class="ui-empty-state py-4 ui-col-span-full">
        <p class="ui-empty-state-title mb-1">${isReport ? 'No diagnostic reports uploaded yet' : 'No X-rays or images uploaded yet'}</p>
        <p class="ui-empty-state-desc mb-0">Upload OPGs, IOPA X-rays, intraoral photos, or PDFs above to preview in the viewer.</p>
      </div>
    </div>`;
  }
  const cards = items.map((f) => {
    const isLegacy = f.isLegacyRef !== undefined ? Boolean(f.isLegacyRef) : !f.r2Key;
    const mime = String(f.mimeType || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(String(f.fileName || ''));
    const isImage = !isLegacy && !isPdf && (mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(String(f.fileName || '')));
    const contentUrl = f.contentUrl || `/api/files/${encodeURIComponent(f.id)}/content`;
    const thumbUrl = f.thumbUrl || (f.hasThumb ? `/api/files/${encodeURIComponent(f.id)}/thumb` : contentUrl);
    const downloadUrl = f.downloadUrl || `/api/files/${encodeURIComponent(f.id)}/content?download=1`;
    const cat = f.category || (f.kind === 'report' ? 'Report' : (isPdf ? 'Lab PDF' : 'Radiograph'));
    const toothVal = String(f.tooth || '').trim();
    const sizeTxt = Number(f.sizeBytes || 0) > 0 ? formatFileSizeBytes(f.sizeBytes) : '';
    const dateTxt = formatDisplayDate(f.date);
    const title = f.title || f.fileName || (isLegacy ? 'Untitled File' : 'Radiograph');
    const resolvedMime = mime || (isPdf ? 'application/pdf' : (isImage ? 'image/png' : ''));
    const dataAttrs = `data-file-id="${esc(f.id)}" data-content-url="${esc(contentUrl)}" data-thumb-url="${esc(thumbUrl)}" data-download-url="${esc(downloadUrl)}" data-title="${esc(title)}" data-category="${esc(cat)}" data-tooth="${esc(toothVal)}" data-mime-type="${esc(resolvedMime)}" data-file-name="${esc(f.fileName || '')}" data-date="${esc(dateTxt)}" data-notes="${esc(f.notes || '')}" data-size-bytes="${esc(String(f.sizeBytes || 0))}"`;

    let thumbInner = '';
    if (isImage) {
      thumbInner = `<img src="${esc(thumbUrl)}" alt="${esc(title)}" loading="lazy" decoding="async">`;
    } else if (isPdf) {
      thumbInner = `<div class="ui-xray-thumb-placeholder ui-xray-thumb-pdf"><i class="far fa-file-pdf" aria-hidden="true"></i><span>PDF Document</span></div>`;
    } else {
      thumbInner = `<div class="ui-xray-thumb-placeholder"><i class="far fa-file-alt" aria-hidden="true"></i><span>${isLegacy ? 'Reference Only' : 'Clinical File'}</span></div>`;
    }

    const thumbBadges = `<span class="ui-xray-modality">${esc(cat)}</span>${toothVal ? `<span class="ui-xray-tooth-badge tabular-nums">#${esc(toothVal)}</span>` : ''}`;
    const viewBtn = !isLegacy
      ? `<button type="button" class="btn btn-xs btn-outline-primary js-xray-open" ${dataAttrs}>View</button>`
      : '';
    const dlLink = !isLegacy
      ? `<a href="${esc(downloadUrl)}" class="btn btn-xs btn-outline-secondary" download="${esc(f.fileName || 'radiograph')}">Download</a>`
      : '';
    const delBtn = `<button type="button" class="btn btn-xs btn-outline-danger js-file-delete" data-ui-self-confirm="1" data-file-id="${esc(f.id)}" data-patient-id="${esc(pid)}" data-file-title="${esc(f.title || f.fileName || 'this file')}">Delete</button>`;

    const thumbWrap = !isLegacy
      ? `<button type="button" class="ui-xray-thumb-box js-xray-open" ${dataAttrs} aria-label="Open ${esc(title)} in viewer">${thumbInner}${thumbBadges}</button>`
      : `<div class="ui-xray-thumb-box ui-cursor-default">${thumbInner}${thumbBadges}</div>`;

    return `<article class="ui-xray-card" data-patient-id="${esc(pid)}" ${dataAttrs}>
      ${thumbWrap}
      <div class="ui-xray-card-body">
        <h3 class="ui-xray-card-title m-0" title="${esc(title)}">${esc(title)}</h3>
        <div class="ui-xray-card-meta tabular-nums">
          ${dateTxt ? `<span>${esc(dateTxt)}</span>` : ''}
          ${sizeTxt ? `<span>${esc(sizeTxt)}</span>` : ''}
        </div>
        ${f.notes ? `<div class="ui-xray-card-notes">${esc(f.notes)}</div>` : ''}
        <div class="ui-xray-card-actions">
          ${viewBtn}
          ${dlLink}
          ${delBtn}
        </div>
      </div>
    </article>`;
  }).join('');
  return `<div id="pdFilesGallery" class="ui-xray-grid mt-3" data-patient-id="${esc(pid)}" data-r2-gallery="1" data-xray-gallery="1">${cards}</div>`;
}

function buildFileReportPanelHtml(patientId, kind = 'file') {
  const p = findPatient(resolvePatientId(patientId, ''));
  if (!p) return buildNoPatientSelectedHtml(kind === 'report' ? 'patient reports' : 'X-rays and files');
  const isReport = kind === 'report';
  const normKind = isReport ? 'report' : 'file';
  const items = (state.patientFiles[p.id] || []).filter((f) => (isReport ? f.kind === 'report' : f.kind !== 'report'));
  const r2Enabled = true;
  const quotaBytes = Number((state && state.fileQuotaBytes) || 250 * 1024 * 1024);
  const hasClinicUsage = state
    && state.fileUsageBytes !== undefined
    && state.fileUsageBytes !== null
    && state.fileUsageBytes !== ''
    && Number.isFinite(Number(state.fileUsageBytes));
  const usedBytes = hasClinicUsage
    ? Math.max(0, Number(state.fileUsageBytes))
    : Object.values((state && state.patientFiles) || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.reduce((s, f) => s + Number((f && f.sizeBytes) || 0), 0) : 0), 0);

  const categories = ['OPG', 'IOPA / RVG', 'Bitewing', 'CBCT', 'Intraoral Photo', 'PDF', 'Report'];
  const defaultCat = isReport ? 'Report' : 'IOPA / RVG';
  const catOptions = categories.map((c) => `<option value="${esc(c)}"${c === defaultCat ? ' selected' : ''}>${esc(c)}</option>`).join('');
  const uploadUrl = `/api/patients/${encodeURIComponent(p.id)}/files`;
  const listUrl = uploadUrl;
  const formId = `uiAddFileForm_${normKind}`;
  const inputId = `r2FileInput_${normKind}`;

  const quotaOrNoticeHtml = `<div class="d-flex flex-wrap align-items-center justify-content-between mb-2 ui-gap-2">
        <span class="small text-muted">Encrypted clinic file storage &middot; PNG, JPEG, WebP, PDF</span>
        <span class="badge ui-badge ui-badge-teal tabular-nums" data-r2-quota-pill="1">Storage: ${esc(formatFileSizeBytes(usedBytes))} / ${esc(formatFileSizeBytes(quotaBytes))}</span>
      </div>`;

  const galleryHtml = buildRadiographsGalleryHtml(p.id, items, isReport);

  return `<div class="ui-clinical-modal-panel">
    <div class="d-flex flex-wrap align-items-center justify-content-between pb-2 mb-3 border-bottom small text-muted">
      <span><strong class="ui-text-ink">${esc(p.fullName)}</strong> &middot; File #${esc(p.fileNumber)}</span>
      <span class="tabular-nums">${items.length} ${items.length === 1 ? (isReport ? 'report' : 'X-ray') : (isReport ? 'reports' : 'X-rays')}</span>
    </div>
    <div data-r2-uploader="1" data-patient-id="${esc(p.id)}" data-kind="${esc(normKind)}" data-upload-url="${esc(uploadUrl)}" data-list-url="${esc(listUrl)}" data-r2-enabled="${r2Enabled ? '1' : '0'}">
      ${quotaOrNoticeHtml}
      <form id="${esc(formId)}" action="${esc(uploadUrl)}" method="post" enctype="multipart/form-data" data-r2-uploader-form="1" class="mt-2">
        <input type="hidden" name="patientId" value="${esc(p.id)}">
        <input type="hidden" name="kind" value="${esc(normKind)}">
        <div class="ui-dropzone mb-2" tabindex="0" role="button" aria-label="Drop X-ray image or PDF here, or press Enter to choose an image">
          <input id="${esc(inputId)}" name="file" type="file" class="sr-only ui-dropzone-input" accept="image/png,image/jpeg,image/webp,application/pdf">
          <div class="ui-dropzone-inner">
            <i class="fas fa-cloud-upload-alt ui-dropzone-icon" aria-hidden="true"></i>
            <div class="ui-dropzone-text">
              <strong>${isReport ? 'Drag &amp; drop diagnostic report or PDF here' : 'Drag &amp; drop X-ray image, OPG, or PDF here'}</strong>
              <span class="small text-muted d-block">PNG, JPEG, WebP, or PDF</span>
            </div>
            <label for="${esc(inputId)}" class="btn btn-sm btn-primary ui-dropzone-browse mb-0">${isReport ? 'Choose Report' : 'Choose X-Ray Image'}</label>
          </div>
          <div class="ui-dropzone-selected small text-muted mt-1 d-none"></div>
        </div>
        <div class="form-row align-items-end">
          <div class="col-md-5 mb-2">
            <label class="small mb-1" for="fileTitle">Title</label>
            <input id="fileTitle" name="title" class="form-control form-control-sm" placeholder="${isReport ? 'Auto-filled from file name (e.g. OPG Report)' : 'Auto-filled from file name (e.g. IOPA X-Ray)'}">
          </div>
          <div class="col-md-3 mb-2">
            <label class="small mb-1" for="fileTooth">Tooth #</label>
            <input id="fileTooth" name="tooth" type="text" class="form-control form-control-sm tabular-nums" placeholder="e.g. 46" maxlength="20">
          </div>
          <div class="col-md-4 mb-2">
            <button type="submit" class="btn btn-sm btn-primary btn-block">${isReport ? 'Upload Report' : 'Upload X-Ray'}</button>
          </div>
        </div>
        <details class="mt-1 mb-2">
          <summary class="small text-muted ui-cursor-pointer">Optional details (Category, Notes)</summary>
          <div class="form-row mt-2">
            <div class="col-md-4 mb-2">
              <label class="small mb-1" for="fileCategory">Category</label>
              <select id="fileCategory" name="category" class="form-control form-control-sm">${catOptions}</select>
            </div>
            <div class="col-md-8 mb-2">
              <label class="small mb-1" for="fileNotes">Notes</label>
              <input id="fileNotes" name="notes" class="form-control form-control-sm" placeholder="Optional clinical notes">
            </div>
          </div>
        </details>
        <div class="ui-upload-progress d-none mt-1" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Upload progress">
          <div class="ui-upload-progress-bar"></div>
        </div>
        <div class="ui-upload-status small text-muted mt-1" aria-live="polite" role="status"></div>
        <div class="ui-clinical-feedback" role="status" aria-live="polite"></div>
      </form>
      ${galleryHtml}
    </div>
  </div>`;
}

function buildSendMessagePanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.communicationsList.filter((c) => !c.patientId || String(c.patientId) === String(p.id)) : [];
  return renderClinicalPanelHtml({
    patient: p, title: 'Send Patient Message (SMS & WhatsApp Coming Soon)', formId: 'uiSendPatientMsgForm', actionUrl: '/patient/sendmessage', submitLabel: 'Save Log Locally',
    fieldsHtml: `<div class="ui-alert ui-alert-info mb-2 small"><strong>SMS &amp; WhatsApp SMS — Coming Soon:</strong> Live SMS and WhatsApp dispatch will activate once your API key is connected. Messages saved here are logged in the patient chart.</div>
    <div class="form-row">
      <div class="col-md-3 mb-2"><label class="small mb-1" for="msgType">Channel</label><select id="msgType" name="type" class="form-control form-control-sm"><option value="SMS">SMS (Coming Soon)</option><option value="WhatsApp SMS">WhatsApp SMS (Coming Soon)</option><option value="Email">Email Note</option></select></div>
      <div class="col-md-9 mb-2"><label class="small mb-1" for="msgBody">Message</label><textarea id="msgBody" name="message" rows="2" required class="form-control form-control-sm" placeholder="Appointment reminder or post-op care note"></textarea></div>
    </div>`,
    headers: ['Date', 'Type', 'Message', 'Status'],
    rows: items.map((m) => [esc(m.date), esc(m.type || 'SMS'), esc(m.message), apptStatusChip(m.status || 'Saved Locally')]),
    emptyTitle: 'No messages logged', emptyDesc: 'Compose a patient reminder or follow-up message above.'
  });
}

function buildConsentListPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const c = (p && state.patientConsents[p.id]) || {};
  const chk = (name, label) => `<label class="mr-3 small d-inline-flex align-items-center ui-gap-1-5"><input type="checkbox" name="${esc(name)}" ${c[name] ? 'checked' : ''}> ${esc(label)}</label>`;
  return renderClinicalPanelHtml({
    patient: p, title: 'Patient Consents', formId: 'uiEditConsentForm', actionUrl: '/patient/editconsentlist', submitLabel: 'Update Consents',
    fieldsHtml: `<div class="d-flex flex-wrap py-2">${chk('treatmentConsent', 'Treatment Consent')}${chk('photoConsent', 'Clinical Photo Consent')}${chk('smsConsent', 'SMS / Reminder Consent')}${chk('emailConsent', 'Email Consent')}</div>
      <div class="mb-2"><label class="small mb-1" for="consentNotes">Consent Notes</label><input id="consentNotes" name="notes" class="form-control form-control-sm" value="${esc(c.notes || '')}" placeholder="Signed on paper / verbal confirmation"></div>`,
    headers: [],
    rows: [],
    emptyTitle: '', emptyDesc: ''
  });
}

function buildOtherInfoPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const alertChips = [
    { label: 'Penicillin Allergy', target: 'oiAllergies' },
    { label: 'Latex Allergy', target: 'oiAllergies' },
    { label: 'NSAIDs Allergy', target: 'oiAllergies' },
    { label: 'Diabetes', target: 'oiMed' },
    { label: 'Hypertension', target: 'oiMed' },
    { label: 'Anticoagulant', target: 'oiMed' },
    { label: 'Pregnant', target: 'oiMed' }
  ].map((ch) => `<button type="button" class="btn btn-xs btn-outline-danger ui-rx-chip" data-oi-chip="${esc(ch.label)}" data-oi-target="${esc(ch.target)}">+ ${esc(ch.label)}</button>`).join('');
  return renderClinicalPanelHtml({
    patient: p, title: 'Medical History & Allergies', formId: 'uiEditOtherInfoForm', actionUrl: '/patient/editotherinformation', submitLabel: 'Save Medical History',
    fieldsHtml: p ? `<div class="d-flex flex-wrap align-items-center mb-2 ui-gap-1" aria-label="One-click clinical alert chips"><span class="small text-muted mr-1">Quick Add:</span>${alertChips}</div>
    <div class="form-row">
      <div class="col-md-5 mb-2"><label class="small mb-1" for="oiAllergies">Allergies</label><input id="oiAllergies" name="allergies" class="form-control form-control-sm" value="${esc(p.allergies || '')}" placeholder="None known"></div>
      <div class="col-md-5 mb-2"><label class="small mb-1" for="oiMed">Medical History</label><input id="oiMed" name="medicalHistory" class="form-control form-control-sm" value="${esc(p.medicalHistory || '')}" placeholder="Diabetes / Hypertension"></div>
      <div class="col-md-2 mb-2"><label class="small mb-1" for="oiBlood">Blood Group</label><input id="oiBlood" name="bloodGroup" class="form-control form-control-sm" value="${esc(p.bloodGroup || '')}" placeholder="O+"></div>
    </div>` : '',
    headers: [],
    rows: [],
    emptyTitle: '', emptyDesc: '',
    extraHtml: '<div class="ui-medhist-empty-sentinel"></div>'
  });
}

function buildDentalArchNotesPanelHtml(patientId, consultationId, arch) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const normArch = arch === 'Lower' ? 'Lower' : 'Upper';
  const cid = String(consultationId || '');
  const items = p ? state.notes.filter((n) => n.patientId === p.id && String(n.arch || '').toLowerCase() === normArch.toLowerCase()) : [];
  return renderClinicalPanelHtml({
    patient: p, title: `${normArch} Arch Teeth Notes`, formId: `uiArchNotesForm_${normArch}`, actionUrl: `/dental/patientdentalnotes${normArch.toLowerCase()}`, submitLabel: `Save ${normArch} Notes`,
    fieldsHtml: `<input type="hidden" name="consultationId" value="${esc(cid)}"><div class="form-row">
      <div class="col-md-4 mb-2"><label class="small mb-1" for="archTeeth_${normArch}">Tooth Numbers</label><input id="archTeeth_${normArch}" name="teeth" class="form-control form-control-sm tabular-nums" placeholder="${normArch === 'Upper' ? 'e.g. 16, 11, 26' : 'e.g. 36, 46'}"></div>
      <div class="col-md-8 mb-2"><label class="small mb-1" for="archNote_${normArch}">${normArch} Arch Observation</label><textarea id="archNote_${normArch}" name="note" rows="2" required class="form-control form-control-sm" placeholder="Enter ${normArch.toLowerCase()} arch finding or chart note"></textarea></div>
    </div>`,
    headers: ['Date', 'Teeth', 'Note', 'Action'],
    rows: items.map((n) => [
      esc(formatDisplayDate(n.date)),
      esc(n.teeth || 'All'),
      esc(n.note || n.text),
      `<button type="button" class="btn btn-xs btn-outline-danger js-arch-note-delete" data-note-id="${esc(n.id)}" data-patient-id="${esc(p ? p.id : '')}" data-arch="${esc(normArch)}" data-consultation-id="${esc(cid)}" data-ui-self-confirm="1">Delete</button>`
    ]),
    emptyTitle: `No ${normArch.toLowerCase()} arch notes`, emptyDesc: `Record findings specific to the ${normArch.toLowerCase()} dental arch above.`
  });
}

  return {
    getConditionColorClass,
    buildDentalConditionsHtml,
    buildProceduresHtml,
    getPatientAllergyAlertList,
    getCombinedAlertsForItem,
    renderPatientAlertBadgeHtml,
    buildRxAllergyHelperHtml,
    buildUnifiedRxHtml,
    buildPrescriptionsHtml,
    buildConsultationHistoryHtml,
    buildClinicalExamPanelHtml,
    buildProcedurePanelHtml,
    buildPrescriptionPanelHtml,
    buildPatientNotesPanelHtml,
    buildVitalsPanelHtml,
    buildRadiographsGalleryHtml,
    buildFileReportPanelHtml,
    buildSendMessagePanelHtml,
    buildConsentListPanelHtml,
    buildOtherInfoPanelHtml,
    buildDentalArchNotesPanelHtml
  };
}

module.exports = { createDentalViews };
