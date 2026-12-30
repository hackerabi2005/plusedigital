const {
  esc,
  formatDisplayDate,
  parsePatientActivityDateMs,
  ALERT_BADGE,
  apptStatusChip,
  computePatientAgeYears,
  formatGenderLabel,
  formatGenderShort,
  resolveProcedureDisplayDate,
  stripSamplePatientLiterals
} = require('./helpers');

function isSafePngDataUrl(raw) {
  return typeof raw === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(raw) && raw.length <= 210000;
}

function formatConsentSignedDate(raw, { includeTime = false } = {}) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const d = new Date(s);
  if (!Number.isFinite(d.getTime())) return s;
  try {
    const opts = includeTime
      ? { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }
      : { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' };
    const formatted = d.toLocaleString('en-IN', opts).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
    return includeTime ? `${formatted} IST` : formatted;
  } catch {
    return s.slice(0, 10);
  }
}

function buildConsentSavedPreviewHtml(c, { compact = false } = {}) {
  if (!c || !isSafePngDataUrl(c.signatureData)) return '';
  const signedDate = formatConsentSignedDate(c.signedAt, { includeTime: !compact });
  const signer = String(c.signedName || 'Patient').trim() || 'Patient';
  return `<div class="ui-sig-saved${compact ? ' ui-sig-saved--compact' : ''}">
    <div class="ui-sig-saved-img-wrap">
      <img src="${esc(c.signatureData)}" alt="Signature by ${esc(signer)}" class="ui-sig-saved-img">
    </div>
    <div class="ui-sig-saved-meta tabular-nums">
      <span class="badge ui-chip ui-chip-ok"><i class="fas fa-check mr-1" aria-hidden="true"></i>Signed</span>
      <span class="ui-sig-saved-by">${esc(signer)}</span>
      ${signedDate ? `<span class="ui-sig-saved-date">${esc(signedDate)}</span>` : ''}
    </div>
  </div>`;
}

function buildSignedConsentPanelHtml(patient, consent) {
  if (!patient) {
    return `<div class="ui-empty-note ui-p-note">Select a patient to view or sign consents.</div>`;
  }
  const c = consent || {};
  const hasSig = isSafePngDataUrl(c.signatureData);
  const hasActiveConsent = Boolean(hasSig || c.treatmentConsent || c.photoConsent || c.smsConsent || c.emailConsent || String(c.notes || '').trim());
  const chk = (name, label) => `<label class="ui-sig-consent-chk"><input type="checkbox" name="${esc(name)}"${c[name] ? ' checked' : ''}> <span>${esc(label)}</span></label>`;
  const defaultSigner = String(c.signedName || patient.fullName || '').trim();
  const todayLabel = formatConsentSignedDate(new Date().toISOString());
  const previewHtml = hasSig ? buildConsentSavedPreviewHtml(c) : '';

  return `<form id="uiSaveConsentForm" class="ui-sig-form" data-patient-id="${esc(patient.id)}" data-has-signature="${hasSig ? '1' : '0'}" data-signed-at="${esc(c.signedAt || '')}" data-signed-name="${esc(c.signedName || '')}" novalidate>
    <div class="mb-2" id="pdConsentTemplateWrap">
      <div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-1 mb-1">
        <label class="small font-weight-semibold mb-0" for="pdConsentTemplateSelect">Consent Template</label>
        <span class="small text-muted" id="pdConsentTemplateMeta">Loading clinic templates...</span>
      </div>
      <select id="pdConsentTemplateSelect" class="form-control form-control-sm" aria-describedby="pdConsentTemplateMeta">
        <option value="">Standard Dental Informed Consent (Default)</option>
      </select>
      <div id="pdConsentTemplateBody" class="small text-muted mt-1 p-2 border rounded ui-bg-subtle">
        I authorize the clinic and attending dentist to perform the proposed dental examination, diagnostic radiographs, and treatment explained to me, including associated risks, benefits, and alternatives.
      </div>
    </div>
    <div class="d-flex flex-wrap ui-gap-2 pb-2 mb-2 border-bottom">
      ${chk('treatmentConsent', 'Treatment Consent')}
      ${chk('photoConsent', 'Clinical Photo Consent')}
      ${chk('smsConsent', 'SMS / Reminder Consent')}
      ${chk('emailConsent', 'Email Consent')}
    </div>
    <div class="mb-3">
      <label class="small font-weight-semibold mb-1" for="consentNotes">Consent Notes</label>
      <input id="consentNotes" name="notes" class="form-control form-control-sm" value="${esc(c.notes || '')}" maxlength="500" placeholder="Procedure explained / verbal or written confirmation">
    </div>
    ${hasSig ? `
      <div class="mb-3" id="pdConsentSavedWrap">
        <div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-1 mb-1">
          <span class="small font-weight-semibold">Signed Consent on File</span>
          <div class="d-inline-flex flex-wrap ui-gap-1">
            <button type="button" class="btn btn-xs btn-outline-primary js-pd-print-consent" id="pdConsentPrintBtn"><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Consent</button>
            <button type="button" class="btn btn-xs btn-outline-secondary" id="pdConsentResignBtn">Re-sign</button>
            <button type="button" class="btn btn-xs btn-outline-danger" id="pdConsentClearSavedBtn">Remove Signature</button>
          </div>
        </div>
        ${previewHtml}
      </div>
    ` : ''}
    <div id="pdConsentPadSection" class="${hasSig ? 'd-none' : ''}">
      <div class="mb-2">
        <label class="small font-weight-semibold mb-1" for="pdConsentSignerName">Signer Name <span class="text-danger">*</span></label>
        <input id="pdConsentSignerName" name="signedName" class="form-control form-control-sm" value="${esc(defaultSigner)}" maxlength="120" placeholder="Full name of patient or guardian" aria-describedby="pdConsentSignerErr">
        <div id="pdConsentSignerErr" class="ui-sig-field-err d-none" role="alert"></div>
      </div>
      <div class="mb-2">
        <div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-1 mb-1">
          <span class="small font-weight-semibold">Patient / Guardian Signature</span>
          <span class="small text-muted tabular-nums">Date: ${esc(todayLabel)}</span>
        </div>
        <div class="ui-sig-pad-wrap" id="pdSigPadWrap">
          <canvas id="pdSigCanvas" class="ui-sig-canvas" aria-label="Draw patient or guardian signature"></canvas>
          <div class="ui-sig-placeholder" id="pdSigPlaceholder" aria-hidden="true">
            <span class="ui-sig-baseline"></span>
            <span class="ui-sig-placeholder-text">Sign here</span>
          </div>
        </div>
        <div id="pdSigCanvasErr" class="ui-sig-field-err d-none" role="alert"></div>
        <div class="d-flex flex-wrap align-items-center ui-gap-2 mt-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="pdSigUndoBtn" disabled><i class="fas fa-undo mr-1" aria-hidden="true"></i>Undo</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" id="pdSigClearBtn" disabled><i class="fas fa-trash-alt mr-1" aria-hidden="true"></i>Clear</button>
          ${hasSig ? '<button type="button" class="btn btn-sm btn-outline-secondary" id="pdConsentCancelResignBtn">Cancel Re-sign</button>' : ''}
        </div>
      </div>
      <div class="mb-3">
        <label class="ui-sig-agree-label" for="pdConsentAgree">
          <input type="checkbox" id="pdConsentAgree" name="agreed" aria-describedby="pdConsentAgreeErr">
          <span>I have read and agree to the selected consent terms and authorize treatment documentation.</span>
        </label>
        <div id="pdConsentAgreeErr" class="ui-sig-field-err d-none" role="alert"></div>
      </div>
    </div>
    <div id="pdConsentFeedback" class="ui-clinical-feedback" role="status" aria-live="polite"></div>
    <div class="d-flex flex-wrap justify-content-end ui-gap-2 mt-2">
      <button type="button" class="btn btn-sm btn-outline-secondary js-pd-print-consent${hasActiveConsent && !hasSig ? '' : ' d-none'}" id="pdConsentPrintDraftBtn"><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Consent</button>
      <button type="submit" class="btn btn-sm btn-primary" id="pdConsentSaveBtn"><i class="fas fa-check mr-1" aria-hidden="true"></i>Save Consent &amp; Signature</button>
    </div>
  </form>`;
}

function createPatientsViews(ctx, { getPatientAllergyAlertList }) {
  const {
    state,
    formatINR,
    resolvePatientId,
    findPatient,
    getPatientPendingAmount,
    getClinicAnchorDateDDMMYYYY,
    getEffectiveAppointmentStatus,
    buildNoPatientSelectedHtml
  } = ctx;

function buildSearchPageHtml(readPage) {
  return readPage('search.html');
}

function formatTimelineFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function buildDeactivatedPatientsHtml() {
  const inactive = state.patients.filter((p) => p.active === false);
  if (!inactive.length) {
    return `<div class="card p-3 mt-2"><div class="ui-empty-state" role="status"><p class="ui-empty-state-title">No deactivated patients</p><p class="ui-empty-state-desc">All registered patients are currently active.</p></div></div>`;
  }
  const rows = inactive.map((p) => `
    <tr>
      <td class="ui-tabular-nums" data-label="File #">${esc(p.fileNumber)}</td>
      <td data-label="Name"><a href="/patient/detail?patientid=${encodeURIComponent(p.id)}">${esc(p.fullName)}</a></td>
      <td class="ui-tabular-nums" data-label="Mobile">${esc(p.mobile)}</td>
      <td data-label="Location">${esc(p.locationName)}</td>
      <td data-label="Action">
        <button type="button" class="btn btn-sm btn-primary" hx-post="/patient/activate" hx-vals='${esc(JSON.stringify({ patientId: p.id }))}' hx-swap="none" data-ui-refresh-get="/home/getdeativatepatients" data-ui-refresh-target="#showDeactivate" data-ui-toast="Patient reactivated" data-ui-sync="patient">Reactivate</button>
      </td>
    </tr>`).join('');
  return `<div class="card p-3 mt-2"><h2 class="h6 mb-2">Deactivated Patients (${inactive.length})</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>File #</th><th>Name</th><th>Mobile</th><th>Location</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function buildPatientTimelineHtml(patientId, mode = 'all') {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('patient timeline');
  const items = [];

  if (mode !== 'sms') {
    for (const a of state.appointments.filter((x) => x.patientId === p.id)) {
      items.push({
        cls: 'appointmentlist1 PDCard',
        cat: 'appointment',
        rawDate: a.date,
        date: formatDisplayDate(a.date),
        badgeTone: 'teal',
        icon: 'far fa-calendar-check',
        title: 'Scheduled Appointment',
        chip: a.time,
        chipClass: 'ui-chip-mint',
        lines: [
          ['Doctor', a.doctorName],
          ['Location', a.locationName],
          ['Purpose', a.treatment || 'Consultation'],
          ['Status', getEffectiveAppointmentStatus(a)]
        ]
      });
    }

    const conds = state.dentalConditions.filter((c) => c.patientId === p.id);
    const procs = state.dentalProcedures.filter((pr) => pr.patientId === p.id);
    const pNotes = state.notes.filter((n) => n.patientId === p.id);
    for (const pr of procs) {
      const pDisp = resolveProcedureDisplayDate(pr, pNotes, p.addedDate, state);
      items.push({
        cls: 'procedurelist1 PDCard',
        cat: 'consultation',
        rawDate: pr.date || pDisp,
        date: pDisp,
        badgeTone: 'teal',
        icon: 'fas fa-stethoscope',
        title: pr.name,
        chip: formatINR(pr.total),
        chipClass: 'ui-chip-ok',
        lines: [
          ['Tooth', `#${pr.teeth}`],
          ['Notes', pr.notes || 'Recorded in chairside chart'],
          ['Doctor', state.doctor.name]
        ]
      });
    }
    for (const c of conds) {
      items.push({
        cls: 'procedurelist1 PDCard',
        cat: 'consultation',
        rawDate: c.date,
        date: formatDisplayDate(c.date),
        badgeTone: 'danger',
        icon: 'fas fa-medkit',
        title: `Dental Finding: ${c.conditionName}`,
        chip: `Tooth #${c.teeth}`,
        chipClass: 'ui-chip-mint',
        lines: [
          ['Condition', c.conditionName],
          ['Affected Teeth', c.teeth],
          ['Recorded By', state.doctor.name]
        ]
      });
    }

    for (const rx of (state.prescriptions || []).filter((x) => x.patientId === p.id)) {
      items.push({
        cls: 'procedurelist1 prescriptionlist1 PDCard',
        cat: 'consultation',
        rawDate: rx.date || p.addedDate,
        date: formatDisplayDate(rx.date || p.addedDate),
        badgeTone: 'teal',
        icon: 'fas fa-prescription-bottle-alt',
        title: `Prescription: ${rx.medicine}`,
        chip: rx.dosage || 'Prescription',
        chipClass: 'ui-chip-mint',
        lines: [
          ['Medicine', rx.medicine],
          ['Dosage & Duration', `${rx.dosage || '1-0-1'} · ${rx.duration || '5 Days'}`],
          ['Instruction', rx.instruction || 'After Food']
        ]
      });
    }

    for (const n of state.notes.filter((x) => x.patientId === p.id)) {
      items.push({
        cls: 'notelist1 PDCard',
        cat: 'consultation',
        rawDate: n.date,
        date: formatDisplayDate(n.date),
        badgeTone: 'teal',
        icon: 'far fa-sticky-note',
        title: 'Clinical Note',
        chip: 'Note',
        chipClass: 'ui-chip-mint',
        lines: [['Note', n.note]]
      });
    }

    for (const b of (state.patientBills[p.id] || [])) {
      const cleanBillNo = String(b.billNo || '').trim();
      const rawInv = String(b.id || '').trim();
      const shortInv = cleanBillNo || (`INV-${rawInv.replace(/[^0-9a-z]/gi, '').slice(-6) || '1001'}`);
      const isVoided = String(b.status || '').toLowerCase() === 'voided';
      items.push({
        cls: 'billingList1 PDCard',
        cat: 'billing',
        rawDate: b.date,
        date: formatDisplayDate(b.date),
        badgeTone: isVoided ? 'danger' : 'ok',
        icon: 'fas fa-file-alt',
        title: `Invoice #${shortInv}${isVoided ? ' (Voided)' : ''}`,
        chip: isVoided ? 'Voided' : (b.balance > 0 ? `Due: ${formatINR(b.balance)}` : `Paid: ${formatINR(b.paid)}`),
        chipClass: isVoided ? 'ui-chip-danger' : (b.balance > 0 ? 'ui-chip-mint' : 'ui-chip-ok'),
        lines: [
          ['Bill Item', b.title],
          ['Amount', `${formatINR(b.amount)} (Paid: ${formatINR(b.paid)})`],
          ['Mode of Payment', b.mode || 'Pending'],
          ...(isVoided && b.voidReason ? [['Void Reason', b.voidReason]] : [])
        ]
      });
    }

    const labList = (state.patientLabs && state.patientLabs[p.id])
      || (state.labOrders || []).filter((x) => String(x.patientId || '') === String(p.id));
    for (const ord of labList) {
      const st = String(ord.status || 'Ordered').trim();
      const stLow = st.toLowerCase();
      const isCancelled = stLow === 'cancelled' || stLow === 'canceled';
      const isDone = stLow === 'ready' || stLow === 'received' || stLow === 'fitted' || stLow === 'completed';
      items.push({
        cls: 'laborderlist1 PDCard',
        cat: 'lab',
        rawDate: ord.date || p.addedDate,
        date: formatDisplayDate(ord.date || p.addedDate),
        badgeTone: isCancelled ? 'danger' : (isDone ? 'ok' : 'teal'),
        icon: 'fas fa-flask',
        title: `Lab Order: ${ord.title || 'Prosthesis'}`,
        chip: st,
        chipClass: isCancelled ? 'ui-chip-danger' : (isDone ? 'ui-chip-ok' : 'ui-chip-mint'),
        lines: [
          ['Lab', ord.labName || 'Dental Lab'],
          ...(ord.tooth ? [['Tooth', `#${ord.tooth}`]] : []),
          ...(Number(ord.cost || 0) > 0 ? [['Cost', formatINR(ord.cost)]] : []),
          ...(ord.message ? [['Instructions', ord.message]] : [])
        ]
      });
    }

    for (const f of ((state.patientFiles && state.patientFiles[p.id]) || [])) {
      const mime = String(f.mimeType || '').toLowerCase();
      const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(String(f.fileName || ''));
      const catLabel = f.category || (f.kind === 'report' ? 'Report' : (isPdf ? 'PDF' : 'X-Ray'));
      const sizeTxt = formatTimelineFileSize(f.sizeBytes);
      const displayTitle = f.title || f.fileName || 'Clinical File';
      const dateTxt = formatDisplayDate(f.date || f.uploadedAt || p.addedDate);
      const hasFileContent = f.hasBinary !== false && Boolean(f.contentUrl);
      const actionHtml = hasFileContent
        ? `<button type="button" class="btn btn-xs btn-outline-primary js-xray-open" data-file-id="${esc(f.id)}" data-content-url="${esc(f.contentUrl)}" data-thumb-url="${esc(f.thumbUrl || f.contentUrl)}" data-download-url="${esc(f.downloadUrl || `${f.contentUrl}?download=1`)}" data-title="${esc(displayTitle)}" data-file-name="${esc(f.fileName || '')}" data-category="${esc(catLabel)}" data-tooth="${esc(f.tooth || '')}" data-mime-type="${esc(mime || (isPdf ? 'application/pdf' : 'image/png'))}" data-size-bytes="${esc(String(f.sizeBytes || 0))}" data-date="${esc(dateTxt)}" data-notes="${esc(f.notes || '')}">Open in Viewer</button>`
        : '';
      items.push({
        cls: 'filelist1 PDCard',
        cat: 'files',
        rawDate: f.date || f.uploadedAt || p.addedDate,
        date: dateTxt,
        badgeTone: 'teal',
        icon: isPdf ? 'far fa-file-pdf' : 'far fa-file-image',
        title: `${catLabel}: ${displayTitle}`,
        chip: f.tooth ? `Tooth #${f.tooth}` : catLabel,
        chipClass: 'ui-chip-mint',
        lines: [
          ['File', f.fileName || displayTitle],
          ...(sizeTxt ? [['Size', sizeTxt]] : []),
          ...(f.tooth ? [['Tooth', `#${f.tooth}`]] : []),
          ...(f.notes ? [['Notes', f.notes]] : [])
        ],
        actionHtml
      });
    }
  }

  const comms = state.communicationsList.filter(
    (c) => c.patientId === p.id || (p.mobile && String(c.recipient || '').includes(p.mobile))
  );
  for (const c of comms) {
    items.push({
      cls: 'PatientComm1 SMSDetail1 PDCard',
      cat: 'sms',
      rawDate: c.date,
      date: formatDisplayDate(c.date),
      badgeTone: 'teal',
      icon: 'fas fa-comments',
      title: `Patient Communication (${c.type || 'SMS'})`,
      chip: c.status || 'Delivered',
      chipClass: 'ui-chip-mint',
      lines: [
        ['Message', c.message],
        ['Recipient', c.recipient]
      ]
    });
  }

  if (!items.length) {
    return `<div class="card p-3">
      <div class="ui-empty-state" role="status">
        <p class="ui-empty-state-title mb-1">No ${mode === 'sms' ? 'SMS messages' : 'timeline records'} recorded yet</p>
        <p class="ui-empty-state-desc mb-2">No ${mode === 'sms' ? 'SMS logs' : 'chart entries'} recorded yet for <strong>${esc(p.fullName)}</strong>.</p>
        <div class="ui-empty-state-actions">
          ${mode === 'sms' ? `<a href="/patient/patientcommunication?PatientID=${encodeURIComponent(p.id)}" class="btn btn-sm btn-outline-secondary">Send SMS</a>` : ''}
          <a href="/dental/consultation?patientid=${encodeURIComponent(p.id)}" class="btn btn-sm btn-primary">Start Dental Consultation</a>
          <button type="button" class="btn btn-sm btn-outline-secondary js-pd-open-bills">Billing &amp; Estimates</button>
        </div>
      </div>
    </div>`;
  }

  const byDate = new Map();
  for (const it of items) {
    const dk = it.date || 'Recent Visit';
    const ts = parsePatientActivityDateMs(it.rawDate) || parsePatientActivityDateMs(dk) || 0;
    if (!byDate.has(dk)) byDate.set(dk, { dk, ts, grp: [] });
    const entry = byDate.get(dk);
    if (ts > entry.ts) entry.ts = ts;
    entry.grp.push(it);
  }
  const sortedGroups = Array.from(byDate.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const liHtml = sortedGroups.map(({ dk, grp }, idx) => {
    const clsSet = Array.from(new Set(grp.flatMap((it) => String(it.cls || '').split(/\s+/).filter(Boolean)))).join(' ');
    const cards = grp.map((it) => `
      <div class="${esc(it.cls)} ui-visit-entry py-2 border-top" data-entry-cat="${esc(it.cat || 'consultation')}">
        <div class="d-flex flex-wrap justify-content-between align-items-center ui-gap-1">
          <span class="timeline-title small font-weight-bold"><i class="${esc(it.icon)} mr-1 text-info" aria-hidden="true"></i>${esc(it.title)}</span>
          <span class="badge ui-chip ${esc(it.chipClass)} ui-tabular-nums">${esc(it.chip)}</span>
        </div>
        <div class="mt-1">
          ${it.lines.map(([k, v]) => `<div class="ui-fs-13 ui-text-secondary"><strong>${esc(k)}:</strong> ${esc(v)}</div>`).join('')}
          ${it.actionHtml ? `<div class="mt-2">${it.actionHtml}</div>` : ''}
        </div>
      </div>`).join('');
    return `
    <li class="${esc(clsSet)} ui-relative mb-2">
      <details class="timeline-panel card ui-visit-group" ${idx === 0 ? 'open' : ''}>
        <summary class="card-header py-2 px-3 d-flex flex-wrap justify-content-between align-items-center ui-cursor-pointer ui-list-none-bare">
          <span class="font-weight-bold small ui-tabular-nums"><i class="far fa-calendar-alt mr-1 text-info" aria-hidden="true"></i>${esc(dk)}</span>
          <span class="badge badge-light border ui-tabular-nums js-visit-entry-count">${grp.length} ${grp.length === 1 ? 'entry' : 'entries'}</span>
        </summary>
        <div class="card-body px-3 py-1">${cards}</div>
      </details>
    </li>`;
  }).join('');

  return `<ul class="timeline ui-timeline-list list-unstyled">${liHtml}</ul>`;
}

function buildPatientTableViewHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('patient table view');
  const rows = [];
  for (const a of state.appointments.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr data-category="appointment"><td data-label="Date">${esc(formatDisplayDate(a.date))} ${esc(a.time)}</td><td data-label="Category">Appointment</td><td data-label="Details">${esc(a.treatment || 'Consultation')}</td><td data-label="Status / Amount">${apptStatusChip(getEffectiveAppointmentStatus(a))}</td></tr>`);
  }
  const pNotesForTable = state.notes.filter((x) => x.patientId === p.id);
  for (const pr of state.dentalProcedures.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr data-category="consultation"><td data-label="Date">${esc(resolveProcedureDisplayDate(pr, pNotesForTable, p.addedDate, state))}</td><td data-label="Category">Procedure</td><td data-label="Details">Tooth #${esc(pr.teeth)} — ${esc(pr.name)}</td><td data-label="Status / Amount">${esc(formatINR(pr.total))}</td></tr>`);
  }
  for (const rx of (state.prescriptions || []).filter((x) => x.patientId === p.id)) {
    rows.push(`<tr data-category="consultation"><td data-label="Date">${esc(formatDisplayDate(rx.date || p.addedDate))}</td><td data-label="Category">Prescription</td><td data-label="Details">${esc(rx.medicine)} — ${esc(rx.dosage || '1-0-1')} × ${esc(rx.duration || '5 Days')} (${esc(rx.instruction || 'After Food')})</td><td data-label="Status / Amount">Prescribed</td></tr>`);
  }
  for (const b of (state.patientBills[p.id] || [])) {
    const isVoided = String(b.status || '').toLowerCase() === 'voided';
    const amtMeta = isVoided ? 'Voided' : (b.balance > 0 ? 'Due ' + esc(formatINR(b.balance)) : 'Paid');
    rows.push(`<tr data-category="billing"><td data-label="Date">${esc(formatDisplayDate(b.date))}</td><td data-label="Category">Invoice</td><td data-label="Details">${esc(b.title)}${isVoided && b.voidReason ? ' — ' + esc(b.voidReason) : ''}</td><td data-label="Status / Amount">${esc(formatINR(b.amount))} (${amtMeta})</td></tr>`);
  }
  for (const n of state.notes.filter((x) => x.patientId === p.id)) {
    rows.push(`<tr data-category="consultation"><td data-label="Date">${esc(formatDisplayDate(n.date))}</td><td data-label="Category">Clinical Note</td><td data-label="Details">${esc(n.note)}</td><td data-label="Status / Amount">Saved</td></tr>`);
  }
  const tableLabs = (state.patientLabs && state.patientLabs[p.id])
    || (state.labOrders || []).filter((x) => String(x.patientId || '') === String(p.id));
  for (const ord of tableLabs) {
    const details = [
      ord.title || 'Prosthesis',
      ord.tooth ? `Tooth #${ord.tooth}` : '',
      ord.labName ? `(${ord.labName})` : ''
    ].filter(Boolean).join(' · ');
    rows.push(`<tr data-category="lab"><td class="ui-tabular-nums" data-label="Date">${esc(formatDisplayDate(ord.date || p.addedDate))}</td><td data-label="Category">Lab Order</td><td data-label="Details">${esc(details)}</td><td class="ui-tabular-nums" data-label="Status / Amount">${apptStatusChip(ord.status || 'Ordered')}${Number(ord.cost || 0) > 0 ? ` <span class="ml-1">${esc(formatINR(ord.cost))}</span>` : ''}</td></tr>`);
  }
  for (const f of ((state.patientFiles && state.patientFiles[p.id]) || [])) {
    const mime = String(f.mimeType || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(String(f.fileName || ''));
    const catLabel = f.category || (f.kind === 'report' ? 'Report' : (isPdf ? 'PDF' : 'X-Ray'));
    const details = [f.title || f.fileName || 'Clinical File', f.tooth ? `Tooth #${f.tooth}` : ''].filter(Boolean).join(' · ');
    const sizeTxt = formatTimelineFileSize(f.sizeBytes);
    rows.push(`<tr data-category="files"><td class="ui-tabular-nums" data-label="Date">${esc(formatDisplayDate(f.date || f.uploadedAt || p.addedDate))}</td><td data-label="Category">${esc(catLabel)}</td><td data-label="Details">${esc(details)}</td><td class="ui-tabular-nums" data-label="Status / Amount">${esc(sizeTxt || 'Saved')}</td></tr>`);
  }
  if (!rows.length) {
    return `<div class="card p-4 text-center ui-text-muted">No records available for ${esc(p.fullName)}.</div>`;
  }
  return `<div class="card p-3"><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards" id="pdTableViewTable"><thead><tr><th>Date</th><th>Category</th><th>Details</th><th>Status / Amount</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
}

function buildPatientBillingHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return `<div class="ui-empty-note ui-p-note">No patient selected.</div>`;
  const bills = state.patientBills[p.id] || [];
  const pending = getPatientPendingAmount(p.id);
  if (!bills.length) {
    return `<div class="ui-empty-note ui-empty-note-banner">
      <span>No billing records found for ${esc(p.fullName)}.</span>
    </div>
    <button type="button" class="btn btn-sm btn-outline-primary btn-block js-pd-open-bills ui-wrap-normal">+ Add Invoice / Record Payment</button>`;
  }
  const items = bills.slice(0, 5).map((b) => {
    const isVoided = String(b.status || '').toLowerCase() === 'voided';
    return `
    <div class="ui-pd-bill-row${isVoided ? ' is-voided' : ''}">
      <div class="ui-min-w-0">
        <div class="ui-ellipsis-title">${esc(b.title)}${isVoided ? ' <span class="badge badge-danger">Voided</span>' : ''}</div>
        <div class="ui-fs-12 ui-text-muted ui-tabular-nums">${esc(formatDisplayDate(b.date))} · Paid ${esc(formatINR(b.paid))} · ${esc(b.mode || 'Pending')}</div>
      </div>
      <div class="text-right ui-tabular-nums ui-nowrap">
        <div class="ui-fw-600 ui-fs-13">${esc(formatINR(b.amount))}</div>
        <span class="${isVoided ? 'ui-pd-bill-bal--voided' : (b.balance > 0 ? 'ui-pd-bill-bal--due' : 'ui-pd-bill-bal--paid')}">${isVoided ? 'Voided' : (b.balance > 0 ? (Number(b.paid || 0) > 0 ? 'Partial · Due ' + esc(formatINR(b.balance)) : 'Pending · Due ' + esc(formatINR(b.balance))) : 'Paid')}</span>
      </div>
    </div>`;
  }).join('');
  return `<div class="ui-py-4px">
    ${pending > 0 ? `<div class="ui-allergy-banner">Pending Balance: ${esc(formatINR(pending))}</div>` : ''}
    ${items}
    <div class="mt-2">
      <button type="button" class="btn btn-sm btn-outline-primary btn-block js-pd-open-bills ui-wrap-normal">Manage Invoices &amp; Payments</button>
    </div>
  </div>`;
}

function buildPatientAccordionsHtml(patientId, section = 'all') {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('patient details');
  const conditions = state.patientConditions[p.id] || [];
  const rawGenderTrimmed = String(p.gender || '').trim().toLowerCase();
  const genderLabel = (rawGenderTrimmed === '1' || rawGenderTrimmed === '2' || rawGenderTrimmed === '3' || rawGenderTrimmed === 'male' || rawGenderTrimmed === 'female' || rawGenderTrimmed === 'other' || rawGenderTrimmed === 'm' || rawGenderTrimmed === 'f' || rawGenderTrimmed === 'o')
    ? formatGenderLabel(p.gender)
    : 'Unspecified';

  const condListHtml = conditions.length
    ? conditions.map((c) => {
      const badgeCls = ALERT_BADGE[String(c.alertLevel || 'medium').toLowerCase()] || ALERT_BADGE.medium;
      return `<div class="col-12 mb-2"><div class="${badgeCls}">
        <strong>${esc(c.name)}</strong> <span class="ui-fs-12 ui-fw-600">(${esc(c.alertLevel || 'Alert')})</span>
        ${c.flag ? `<div class="ui-fs-12 ui-mt-2px">${esc(c.flag)}</div>` : ''}
      </div></div>`;
    }).join('')
    : `<div class="ui-empty-note ui-empty-note-compact">No medical conditions recorded</div>`;

  const computedAge = computePatientAgeYears(p);
  const ageDisplay = computedAge !== null ? `${computedAge} yrs` : (p.age !== undefined && p.age !== null && String(p.age) !== '' ? `${p.age} yrs` : '--');
  const personalBody = `<div class="ui-fs-13" id="personalDetail">
    <div class="row py-1"><div class="col-5 text-muted">Title:</div><div class="col-7"><span id="title">${esc(p.title || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">First Name:</div><div class="col-7"><span id="firstname">${esc(p.firstName || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Last Name:</div><div class="col-7"><span id="lastname">${esc(p.lastName || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Gender:</div><div class="col-7"><span id="gender">${esc(genderLabel)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Age:</div><div class="col-7 ui-tabular-nums"><span id="patientAge">${esc(ageDisplay)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Date Of Birth:</div><div class="col-7 ui-tabular-nums"><span id="dob1">${esc(p.dob || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Guardian / Emergency:</div><div class="col-7"><span id="emergencyContact">${esc(p.emergencyContact || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Marital Status:</div><div class="col-7"><span id="maritalStatus">${esc(p.maritalStatus || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">No. Of Children:</div><div class="col-7 ui-tabular-nums"><span id="nochildren">${esc(String(p.children ?? 0))}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Patient Added:</div><div class="col-7 ui-tabular-nums"><span id="patientAdded">${esc(formatDisplayDate(p.addedDate))}</span></div></div>
    <input type="hidden" name="patientID" value="${esc(p.id)}">
  </div>`;

  const contactBody = `<div class="ui-fs-13" id="contactDetail">
    <div class="row py-1"><div class="col-5 text-muted">Mobile:</div><div class="col-7 ui-tabular-nums"><span id="CellPhone">${esc(p.mobile)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Email:</div><div class="col-7"><span id="email">${esc(p.email || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Phone:</div><div class="col-7 ui-tabular-nums"><span id="ph1">${esc(p.phone || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Address:</div><div class="col-7"><span id="address1">${esc(p.address1 || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">City / State:</div><div class="col-7"><span id="city">${esc([p.city, p.state].filter(Boolean).join(', ') || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Country:</div><div class="col-7"><span id="country">${esc(p.country || 'India')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Zip:</div><div class="col-7 ui-tabular-nums"><span id="zip">${esc(p.zip || '--')}</span></div></div>
  </div>`;

  const otherBody = `<div class="ui-fs-13" id="otherInfo">
    <div class="row py-1"><div class="col-5 text-muted">File Number:</div><div class="col-7 ui-tabular-nums"><span id="fname">${esc(p.fileNumber)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Clinic Location:</div><div class="col-7"><span id="location">${esc(p.locationName)}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Group:</div><div class="col-7"><span id="group">${esc(p.group || 'Regular Patients')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Note:</div><div class="col-7"><span id="Patientnote">${esc(p.note || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Referred By:</div><div class="col-7"><span id="referredBy">${esc(p.referredBy || '--')}</span></div></div>
    <div class="row py-1"><div class="col-5 text-muted">Status:</div><div class="col-7">${p.active === false ? '<span class="ui-status ui-status-cancelled">Deactivated</span>' : '<span class="ui-status ui-status-confirmed">Active</span>'}</div></div>
  </div>`;

  if (section === 'personal') return personalBody;
  if (section === 'contact') return contactBody;
  if (section === 'other') return otherBody;

  const condOptions = `<option value="">Select condition...</option>` + state.medicalConditionsMaster
    .map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
  const quickAllergyChips = ['Penicillin Allergy', 'Diabetes', 'Hypertension', 'Anticoagulant', 'Pregnant', 'Latex Allergy']
    .map((label) => {
      const matched = (state.medicalConditionsMaster || []).find((m) => String(m.name || '').toLowerCase().includes(label.toLowerCase().split(' ')[0]));
      const val = matched ? matched.id : label;
      return `<button type="button" class="btn btn-xs btn-outline-danger ui-rx-chip" hx-post="/patient/addpatientmedicalconditionspk" hx-vals='${esc(JSON.stringify({ PatientID: p.id, medicalConditionList: String(val) }))}' hx-target="#PatientDetailsAccordions" hx-swap="innerHTML" data-ui-toast="Alert added" data-ui-refresh-patient="1" data-ui-sync="clinical">+ ${esc(label)}</button>`;
    }).join('');

  const consent = (state.patientConsents && state.patientConsents[p.id]) || {};
  const consentPreviewHtml = buildConsentSavedPreviewHtml(consent, { compact: true });
  const hasActiveConsentRecord = Boolean(
    consentPreviewHtml ||
    consent.treatmentConsent ||
    consent.photoConsent ||
    consent.smsConsent ||
    consent.emailConsent ||
    String(consent.notes || '').trim()
  );
  const activeTemplateCount = Array.isArray(state.consentsList) ? state.consentsList.filter((t) => String((t && t.status) || 'Active').toLowerCase() !== 'inactive').length : 0;
  const emptyConsentSummary = activeTemplateCount > 0
    ? `Not signed yet. Available clinic templates: ${activeTemplateCount}.`
    : 'Not signed yet. Standard informed consent ready.';

  return `
  <div class="card mr-0 mb-2">
    <div id="PatientMedicalConditionAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between ui-cursor-pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientMedicalConditionDiv" aria-expanded="true" aria-controls="PatientMedicalConditionDiv">
        <div class="cardHeadingText d-inline">Medical History &amp; Allergies</div>
        <i class="fas fa-angle-down d-inline pull-right p-1 ui-fs-16" aria-hidden="true"></i>
      </div>
      <div id="PatientMedicalConditionDiv" class="collapse show pt-2 pb-2 pr-3 pl-3">
        <div id="MedicalCondition">
          <div id="medicalConditionList" class="row mx-0">${condListHtml}</div>
          <div class="d-flex flex-wrap align-items-center mt-2 mb-1 ui-gap-1" aria-label="One-click allergy and risk alerts">${quickAllergyChips}</div>
          <form class="mt-2" hx-post="/patient/addpatientmedicalconditionspk" hx-target="#PatientDetailsAccordions" hx-swap="innerHTML" data-ui-toast="Medical condition saved" data-ui-refresh-patient="1" data-ui-sync="clinical">
            <input type="hidden" name="PatientID" value="${esc(p.id)}">
            <select name="medicalConditionList" class="form-control form-control-sm w-100" aria-label="Add medical condition" required>${condOptions}</select>
            <div class="d-flex justify-content-end mt-2">
              <button type="submit" class="btn btn-sm btn-primary">Add Condition</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientPersonalDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between ui-cursor-pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientPersonalDetailDiv" aria-expanded="true" aria-controls="PatientPersonalDetailDiv">
        <div class="cardHeadingText d-inline">Personal Details</div>
        <i class="fas fa-angle-down p-1 ui-fs-16" aria-hidden="true"></i>
      </div>
      <div id="PatientPersonalDetailDiv" class="collapse show pt-2 pb-2 pr-3 pl-3">${personalBody}</div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientContactDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between ui-cursor-pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientContactDetailDiv" aria-expanded="false" aria-controls="PatientContactDetailDiv">
        <div class="cardHeadingText d-inline">Contact Details</div>
        <i class="fas fa-angle-down p-1 ui-fs-16" aria-hidden="true"></i>
      </div>
      <div id="PatientContactDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">${contactBody}</div>
    </div>
  </div>

  <div class="card mr-0 mb-2">
    <div id="PatientOtherDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between ui-cursor-pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientOtherDetailDiv" aria-expanded="false" aria-controls="PatientOtherDetailDiv">
        <div class="cardHeadingText d-inline">Other Information</div>
        <i class="fas fa-angle-down p-1 ui-fs-16" aria-hidden="true"></i>
      </div>
      <div id="PatientOtherDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">${otherBody}</div>
    </div>
  </div>

  <div class="card mr-0">
    <div id="PatientconsentDetailAccordion">
      <div class="card-header pt-2 pb-2 pr-3 pl-3 d-flex align-items-center justify-content-between ui-cursor-pointer" role="button" tabindex="0" data-toggle="collapse" data-target="#PatientconsentDetailDiv" aria-expanded="false" aria-controls="PatientconsentDetailDiv">
        <div class="cardHeadingText d-inline">Consents</div>
        <i class="fas fa-angle-down p-1 ui-fs-16" aria-hidden="true"></i>
      </div>
      <div id="PatientconsentDetailDiv" class="collapse pt-2 pb-2 pr-3 pl-3">
        ${consentPreviewHtml || `<div class="mb-2 ui-fs-13 ui-text-muted">${esc(emptyConsentSummary)}</div>`}
        <div class="d-flex flex-wrap align-items-center ui-gap-1 mt-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" id="pdBtnEditConsents">${consentPreviewHtml ? 'View / Re-sign Consents' : 'Manage &amp; Sign Consents'}</button>
          ${hasActiveConsentRecord ? `<button type="button" class="btn btn-sm btn-outline-primary js-pd-print-consent" id="pdAccordionPrintConsentBtn" data-signed-at="${esc(consent.signedAt || '')}" data-signed-name="${esc(consent.signedName || '')}" data-treatment="${consent.treatmentConsent ? '1' : '0'}" data-photo="${consent.photoConsent ? '1' : '0'}" data-sms="${consent.smsConsent ? '1' : '0'}" data-email="${consent.emailConsent ? '1' : '0'}" data-notes="${esc(consent.notes || '')}"><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Consent</button>` : ''}
        </div>
      </div>
    </div>
  </div>`;
}

function customizePatientPage(html, patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  let out = String(html || '');

  if (!p) {
    const emptyMain = `<main id="main-content" role="main" class="content-wrapper">
      <div class="container-fluid py-4">
        <div class="mb-3"><h1 class="ui-page-title h4 m-0">Patient Workspace</h1></div>
        ${buildNoPatientSelectedHtml('this patient chart')}
      </div>
    </main>`;
    out = out.replace(/<main\b[^>]*id="main-content"[^>]*>[\s\S]*?<\/main>/i, emptyMain);
    out = out.replace(/<script\b[^>]*>(?:(?!(?:<\/script>))[\s\S])*<\/script>/gi, (tag) => (
      /(?:GetTimelineView|GetPatientInformation|GetConditions|GetConsultationHistory|2223997|Yalini)/.test(tag) ? '' : tag
    ));
    return stripSamplePatientLiterals(out, null);
  }

  const avatarChar = encodeURIComponent(p.avatar || (p.firstName || 'P')[0].toUpperCase());
  const avatarText = esc((p.avatar || (p.firstName || 'P')[0] || 'P').toUpperCase());
  const pendingAmt = getPatientPendingAmount(p.id);
  const conds = state.patientConditions[p.id] || state.patientConditions[String(p.id)] || [];
  const alertNames = getPatientAllergyAlertList(p);
  const alertsJsonAttr = esc(JSON.stringify(alertNames));
  const hasAlert = alertNames.length > 0;
  const hasCrit = conds.some((c) => /high|critical|severe/i.test(String(c.alertLevel || '')))
    || alertNames.some((a) => /penicillin|warfarin|anticoagulant|bleeding|anaphyl/i.test(String(a)));
  const alertCls = hasAlert ? (hasCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high') : 'ui-alert-pill-clear';
  const alertHtml = hasAlert
    ? `<i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ${esc(alertNames.join(', '))}`
    : '<i class="fas fa-shield-alt" aria-hidden="true"></i> No known allergies';

  const ageYears = computePatientAgeYears(p);
  const gShort = formatGenderShort(p.gender);
  const demoParts = [];
  if (ageYears !== null) demoParts.push(`${ageYears}y`);
  if (gShort) demoParts.push(gShort);
  const ageGenderText = demoParts.length ? ` · ${demoParts.join(' · ')}` : '';

  out = out.replace(
    /<span id="PatientFirstName">[^<]*<\/span>\s*<span id="PatientLastName">[^<]*<\/span>\s*<span id="PatientFileNumber"([^>]*)>[^<]*<\/span>(?:\s*<span id="pdHeaderAgeGender"([^>]*)>[^<]*<\/span>)?/i,
    (_, fAttrs, agAttrs) => `<span id="PatientFirstName">${p.title ? `${esc(p.title)} ` : ''}${esc(p.firstName)}${p.lastName ? ' ' : ''}</span><span id="PatientLastName">${esc(p.lastName || '')}</span><span id="PatientFileNumber"${fAttrs || ''}> · #${esc(p.fileNumber)}</span>${agAttrs !== undefined ? `<span id="pdHeaderAgeGender"${agAttrs}>${esc(ageGenderText)}</span>` : ''}`
  );
  out = out.replace(/(<span id="pdPatientAvatar"[^>]*>)[^<]*(<\/span>)/i, `$1${avatarText}$2`);
  out = out.replace(/(<span id="dcPatientAvatar"[^>]*>)[^<]*(<\/span>)/i, `$1${avatarText}$2`);
  out = out.replace(/(<span id="pdHeaderMobile"[^>]*>)[^<]*(<\/span>)/i, `$1${esc(p.mobile || '--')}$2`);
  out = out.replace(/(<span id="dcHeaderMobile"[^>]*>)[^<]*(<\/span>)/i, `$1${esc(p.mobile || '--')}$2`);
  out = out.replace(/(<span id="pdHeaderLocation"[^>]*>)[^<]*(<\/span>)/i, `$1${esc(p.locationName || '--')}$2`);
  out = out.replace(/(<strong[^>]*id="pdHeaderPending"[^>]*>)[^<]*(<\/strong>)/i, `$1${esc(formatINR(pendingAmt))}$2`);
  out = out.replace(/(<strong[^>]*id="dcHeaderAdded"[^>]*>)[^<]*(<\/strong>)/i, `$1${esc(formatDisplayDate(p.addedDate) || '--')}$2`);
  out = out.replace(/(<span id="pdDeactivateLabel"[^>]*>)[^<]*(<\/span>)/i, `$1${p.active === false ? 'Reactivate Patient' : 'Deactivate Patient'}$2`);
  if (p.active === false) {
    out = out.replace(/(<button[^>]*id="btnDeactivatePatientAction"[^>]*class="[^"]*)btn-outline-danger/i, '$1btn-outline-success');
    if (!/id="pdDeactivateLabel"/i.test(out)) {
      out = out.replace(/(<span id="pdHeaderAllergyBanner"[^>]*>)/i, '<span id="pdDeactivateLabel" class="badge badge-warning mr-1">Deactivated — Reactivate Patient</span>$1');
    }
  }
  out = out.replace(/<span id="(pdHeaderAllergyBanner|dcHeaderAllergyBanner)"[^>]*>[\s\S]*?<\/span>/gi, (m, idName) =>
    `<span id="${idName}" class="${alertCls}" role="status" aria-live="polite" data-rx-allergies="${alertsJsonAttr}">${alertHtml}</span>`
  );
  const pdNoShowCount = Math.max(
    Number(p.noShowCount || 0),
    (state.appointments || []).filter((a) => String(a.patientId) === String(p.id) && /no[- ]?show/i.test(String(a.status || ''))).length
  );
  if (pdNoShowCount >= 2 && /id="pdHeaderAllergyBanner"/i.test(out)) {
    out = out.replace(/(<span id="pdHeaderAllergyBanner"[^>]*>[\s\S]*?<\/span>)/i, `$1 <span id="pdHeaderNoShowBadge" class="ui-badge ui-badge-warning ui-text-xs tabular-nums" title="${pdNoShowCount} previous no-shows"><i class="fas fa-user-times" aria-hidden="true"></i> ${pdNoShowCount} No-Shows</span>`);
  }
  out = out.replace(/%3EY%3C%2Ftext%3E/g, `%3E${avatarChar}%3C%2Ftext%3E`);
  out = out.replace(/value="\d{7}\.?"/g, `value="${esc(p.id)}"`);
  out = out.replace(/(Patient Added On:\s*(?:<\/span>\s*<span[^>]*>)?\s*)22 Oct 2026/gi, `$1${esc(formatDisplayDate(p.addedDate))}`);
  return stripSamplePatientLiterals(out, p);
}

  return {
    buildSearchPageHtml,
    buildDeactivatedPatientsHtml,
    buildPatientTimelineHtml,
    buildPatientTableViewHtml,
    buildPatientBillingHtml,
    buildPatientAccordionsHtml,
    customizePatientPage
  };
}

module.exports = { createPatientsViews, buildSignedConsentPanelHtml };
