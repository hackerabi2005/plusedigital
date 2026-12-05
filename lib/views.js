const { state, formatDisplayDate, formatINR, formatDDMMYYYY, escapeHtml: esc } = require('./store');

const STATUS_CLASS = {
  confirmed: 'ui-status ui-status-confirmed',
  waiting: 'ui-status ui-status-waiting',
  'in chair': 'ui-status ui-status-inchair',
  completed: 'ui-status ui-status-done',
  cancelled: 'ui-status ui-status-cancelled'
};

const apptStatusChip = (status) => {
  const label = status || 'Confirmed';
  return `<span class="${STATUS_CLASS[label.toLowerCase()] || STATUS_CLASS.confirmed}">${label}</span>`;
};

function buildDayScrollHtml(startOffset = 0) {
  const base = new Date(2026, 9, 24);
  base.setDate(base.getDate() + startOffset);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const ds = formatDDMMYYYY(d);
    const active = i === 0 ? ' active' : '';
    html += `<div class="col-2 DayScrollItem${active}" data-appointmentdate="${ds}" hx-get="/home/getappointmenttimings?date=${encodeURIComponent(ds)}" hx-target=".AppointmentTimeSection" hx-swap="innerHTML" style="cursor:pointer;text-align:center;">
      <div class="daySpan">${days[d.getDay()]}</div>
      <div class="dateSpan">${String(d.getDate()).padStart(2, '0')}</div>
      <div class="monthSpan" style="font-size:10px;opacity:0.8;">${months[d.getMonth()]}</div>
    </div>`;
  }
  return html;
}

function buildAppointmentTimingsHtml(dateStr, readPartial) {
  let html = readPartial('appointment_timings.html');
  const norm = dateStr || '24/10/2026';
  const booked = new Set(state.appointments.filter((a) => a.date === norm).map((a) => a.time.toUpperCase()));
  html = html.replace(/data-appointmentdate="[^"]*"/g, `data-appointmentdate="${norm}"`);
  for (const t of booked) {
    html = html.replace(new RegExp(`(NoAppointment[^>]*>${t})`, 'gi'), (m) => m.replace('NoAppointment', 'HasAppointment'));
  }
  return html;
}

function buildPopoverHtml(dateStr, timeStr) {
  const norm = dateStr || '24/10/2026';
  const t = (timeStr || '').trim();
  const appt = state.appointments.find((a) => a.date === norm && a.time.toUpperCase() === t.toUpperCase());
  if (appt) {
    return `<div style="padding:10px;width:280px;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--ui-line);padding-bottom:6px;margin-bottom:8px;">
        <a href="/patient/detail?patientid=${esc(appt.patientId)}" style="font-weight:700;color:var(--ui-teal);font-size:15px;">${esc(appt.title)}</a>
        ${apptStatusChip(appt.status)}
      </div>
      <div style="font-size:13px;color:var(--ui-ink-secondary);line-height:1.6;">
        <div><i class="far fa-clock mr-1"></i> ${esc(appt.time)} (${esc(appt.duration)} mins)</div>
        <div><i class="fas fa-mobile-alt mr-1"></i> ${esc(appt.mobile)}</div>
        <div><i class="fas fa-user-md mr-1"></i> ${esc(appt.doctorName)}</div>
        <div><i class="fas fa-tooth mr-1"></i> ${esc(appt.treatment || 'Consultation')}</div>
      </div>
      <div style="margin-top:10px;display:flex;gap:6px;">
        <a href="/dental/consultation?patientid=${appt.patientId}" class="btn btn-sm btn-primary flex-fill">Start Consultation</a>
        <a href="/patient/detail?patientid=${appt.patientId}" class="btn btn-sm btn-outline-secondary">Profile</a>
      </div>
    </div>`;
  }
  return `<div style="padding:10px;width:240px;">
    <div style="font-weight:600;margin-bottom:6px;">Slot Available — ${t || 'Open'}</div>
    <div style="font-size:12px;color:var(--ui-muted);margin-bottom:4px;">Date: ${formatDisplayDate(norm)}</div>
    <div style="font-size:12px;color:var(--ui-ink-secondary);margin-bottom:8px;">Dr. Naveena Ramnath</div>
    <button type="button" class="btn btn-sm btn-primary btn-block" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook({date:'${norm}',time:'${t}'});">Book Appointment</button>
  </div>`;
}

function buildTodayAppointmentsHtml(readPartial) {
  let html = readPartial('todayappointments.html');
  const rows = state.appointments.map((a) => `
    <tr class="PatientAppointmentRow" data-appointmentid="${a.id}" data-patientid="${a.patientId}">
      <td style="width:88px;"><strong>${a.time}</strong></td>
      <td><a href="/patient/detail?patientid=${a.patientId}" style="font-weight:600;color:var(--ui-ink);">${a.title}</a>
        <div style="font-size:12px;color:var(--ui-muted);">${a.treatment || 'Consultation'} · ${a.mobile}</div></td>
      <td style="width:110px;">${apptStatusChip(a.status)}</td>
      <td style="width:130px;text-align:right;">
        <a href="/dental/consultation?patientid=${a.patientId}" class="btn btn-xs btn-primary">Consult</a>
      </td>
    </tr>`).join('');
  const tableHtml = `<div class="card-header pt-2 pb-2 pr-3 pl-3"><div class="cardHeadingText">Scheduled Appointments (${state.appointments.length})</div></div><table class="table AppointmentListTable" id="AppointmentListTable"><tbody>${rows}</tbody></table>`;
  html = html.replace(/<div class="card-header[\s\S]*?<\/table>/i, tableHtml);
  html = html.replace('$(".todaysSchedule").html(\'0\');', `$(".todaysSchedule").html('${state.appointments.length}');`);
  return html;
}

function buildAppointmentListPage(isPartial, readPage) {
  const rows = state.appointments.map((a) => `
    <tr data-appointmentid="${a.id}" data-patientid="${a.patientId}">
      <td><strong>${formatDisplayDate(a.date)}</strong><br><span class="text-muted">${a.time} (${a.duration}m)</span></td>
      <td><a href="/patient/detail?patientid=${a.patientId}" style="font-weight:600;">${a.title}</a><br><small class="text-muted">${a.mobile}</small></td>
      <td>${a.doctorName}</td>
      <td>${a.locationName}</td>
      <td>${a.treatment || 'Consultation'}</td>
      <td>${apptStatusChip(a.status)}</td>
      <td>
        <a href="/dental/consultation?patientid=${a.patientId}" class="btn btn-sm btn-primary">Start</a>
        <button type="button" class="btn btn-sm btn-outline-danger ml-1" hx-post="/calendar/deleteevent" hx-vals='{"EventID":"${a.id}"}' hx-swap="none" hx-on::after-request="location.reload()">Cancel</button>
      </td>
    </tr>`).join('');
  const table = `<div class="card p-3"><div class="d-flex justify-content-between align-items-center mb-3"><h5 class="m-0">Appointments (${state.appointments.length})</h5><button type="button" class="btn btn-sm btn-primary" onclick="if(window.uiOpenQuickBook)window.uiOpenQuickBook()">+ Book Appointment</button></div><div class="table-responsive"><table class="table table-hover" id="AppointmentListTable"><thead><tr><th>Date & Time</th><th>Patient</th><th>Doctor</th><th>Location</th><th>Treatment</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  if (isPartial) return table;
  const page = readPage('appointment_list.html');
  if (page.includes('<div id="AppointmentList">')) {
    return page.replace(/<div id="AppointmentList"[^>]*>[\s\S]*?<\/div>/, `<div id="AppointmentList">${table}</div>`);
  }
  return page;
}

function customizePatientPage(html, patientId) {
  const p = state.patients.find((x) => x.id === String(patientId));
  if (!p) return html;
  return html
    .replace(/Ms\.\s+Yalini/g, p.fullName)
    .replace(/Yalini/g, p.firstName)
    .replace(/7548801024/g, p.mobile)
    .replace(/7241/g, p.fileNumber)
    .replace(/2223997/g, p.id);
}

function buildProceduresHtml() {
  const rows = state.dentalProcedures.map((p) => `<tr><td>${esc(p.teeth)}</td><td><strong>${esc(p.name)}</strong></td><td>${formatINR(p.cost)}</td><td>${formatINR(p.discount || 0)}</td><td><strong>${formatINR(p.total)}</strong></td><td>${esc(p.notes || '')}</td></tr>`).join('') || '<tr><td colspan="6" class="text-center text-muted">No procedures added</td></tr>';
  return `<div class="card p-3">
    <div class="d-flex justify-content-between align-items-center mb-3"><h5 class="m-0">Dental Procedures</h5></div>
    <form class="form-row mb-3" hx-post="/dental/addprocedure" hx-swap="none" hx-on::after-request="htmx.ajax('GET','/dental/procedures','#section2')">
      <div class="col-md-2"><input name="teeth" id="procTooth" class="form-control" value="16" placeholder="Tooth #"></div>
      <div class="col-md-5"><input name="name" id="procName" class="form-control" placeholder="Procedure name" value="Composite Filling"></div>
      <div class="col-md-3"><input name="cost" id="procCost" type="number" class="form-control" value="1500" placeholder="Cost (₹)"></div>
      <div class="col-md-2"><button type="submit" class="btn btn-primary btn-block">Add</button></div>
    </form>
    <div class="table-responsive"><table class="table table-bordered table-sm"><thead><tr><th>Tooth</th><th>Procedure</th><th>Cost</th><th>Discount</th><th>Total</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function buildPrescriptionsHtml() {
  const rows = state.prescriptions.map((r) => `<tr><td><strong>${esc(r.medicine)}</strong></td><td>${esc(r.dosage)}</td><td>${esc(r.duration)}</td><td>${esc(r.instruction)}</td></tr>`).join('') || '<tr><td colspan="4" class="text-center text-muted">No prescriptions</td></tr>';
  return `<div class="card p-3">
    <h5 class="mb-3">Prescriptions & Remedies</h5>
    <form class="form-row mb-3" hx-post="/dental/addprescription" hx-swap="none" hx-on::after-request="htmx.ajax('GET','/dental/prescriptionremedies','#section3')">
      <div class="col-md-4"><input name="medicine" id="rxMed" class="form-control" placeholder="Medicine" value="Tab. Amoxicillin 500mg"></div>
      <div class="col-md-2"><input name="dosage" id="rxDose" class="form-control" value="1-0-1"></div>
      <div class="col-md-2"><input name="duration" id="rxDur" class="form-control" value="5 Days"></div>
      <div class="col-md-2"><input name="instruction" id="rxInst" class="form-control" value="After Food"></div>
      <div class="col-md-2"><button type="submit" class="btn btn-primary btn-block">Add Rx</button></div>
    </form>
    <div class="table-responsive"><table class="table table-bordered table-sm"><thead><tr><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instruction</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

function buildBillingHtml(patientId) {
  const total = state.dentalProcedures.reduce((s, p) => s + (p.total || 0), 0);
  const rows = state.dentalProcedures.map((p) => `<tr data-cost="${p.cost}" data-total="${p.total}"><td>${p.teeth}</td><td>${p.name}</td><td>${formatINR(p.cost)}</td><td>${formatINR(p.discount || 0)}</td><td><strong>${formatINR(p.total)}</strong></td></tr>`).join('');
  return `<div class="card p-3">
    <div class="d-flex justify-content-between align-items-center mb-3"><h5 class="m-0">Consultation Billing</h5><span class="badge badge-success" style="font-size:14px;">Total: ${formatINR(total)}</span></div>
    <table class="table table-bordered table-sm"><thead><tr><th>Tooth</th><th>Procedure</th><th>Cost</th><th>Discount</th><th>Net</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="text-right"><button type="button" class="btn btn-primary btn-sm" hx-post="/patient/savebill" hx-vals='{"patientId":"${patientId || '2223997'}","title":"Dental Consultation","amount":${total},"mode":"UPI / GPay"}' hx-swap="none" hx-on::after-request="if(window.uiNotify)window.uiNotify('Invoice saved')">Generate Invoice</button></div>
  </div>`;
}

function buildPreviewAndPrintHtml(patientId) {
  const p = state.patients.find((x) => x.id === String(patientId)) || state.patients[0];
  const procs = state.dentalProcedures.map((x) => `<li>Tooth #${x.teeth}: ${x.name} (${formatINR(x.total)})</li>`).join('');
  const rxs = state.prescriptions.map((x) => `<li>${x.medicine} — ${x.dosage} × ${x.duration} (${x.instruction})</li>`).join('');
  return `<div class="card p-4">
    <div class="d-flex justify-content-between align-items-center border-bottom pb-2 mb-3">
      <div><h5 class="m-0">Dr. Naveena Ramnath Dental Clinic</h5><small class="text-muted">Patient: ${p.fullName} · File #${p.fileNumber} · ${p.mobile}</small></div>
      <button type="button" class="btn btn-sm btn-primary" onclick="window.print()">Print Summary</button>
    </div>
    <h6>Procedures</h6><ul>${procs}</ul>
    <h6>Prescriptions</h6><ul>${rxs}</ul>
  </div>`;
}

const SETTINGS_SCHEMAS = {
  users: { title: 'Clinic Users & Practitioners', icon: 'fas fa-users-cog', list: () => state.users, cols: [['Name', 'name'], ['Role', 'role'], ['Email', 'email'], ['Mobile', 'mobile'], ['Status', 'status']] },
  locations: { title: 'Clinic Locations & Branches', icon: 'fas fa-map-marker-alt', list: () => state.locationsList, cols: [['Code', 'code'], ['Branch Name', 'name'], ['City', 'city'], ['Phone', 'phone'], ['Status', 'status']] },
  fees: { title: 'Consultation Fees Schedule', icon: 'fas fa-money-bill-wave', list: () => state.feesList, cols: [['Code', 'code'], ['Fee Name', 'name'], ['Amount', 'amount'], ['Tax', 'tax'], ['Status', 'status']] },
  timings: { title: 'Doctor Timings & Schedule', icon: 'fas fa-calendar-alt', list: () => state.appointmentTimingsList, cols: [['Day', 'day'], ['Morning', 'slot1'], ['Evening', 'slot2'], ['Slot', 'slotDuration'], ['Status', 'status']] },
  consents: { title: 'Clinical Consent Templates', icon: 'fas fa-file-signature', list: () => state.consentsList, cols: [['Code', 'code'], ['Title', 'title'], ['Languages', 'languages'], ['Version', 'version'], ['Status', 'status']] },
  groups: { title: 'Patient Groups & Categories', icon: 'fas fa-layer-group', list: () => state.groupsList, cols: [['Group', 'name'], ['Patients', 'count'], ['Discount', 'discount'], ['Status', 'status']] },
  procedures: { title: 'Procedures & Pricing Catalog', icon: 'fas fa-tooth', list: () => state.proceduresMasterList, cols: [['Code', 'code'], ['Procedure', 'name'], ['Category', 'category'], ['Cost', 'cost'], ['Status', 'status']] },
  medical: { title: 'Medical Conditions Master', icon: 'fas fa-notes-medical', list: () => state.medicalConditionsMaster, cols: [['Condition', 'name'], ['Alert', 'alertLevel'], ['Clinical Flag', 'flag'], ['Status', 'status']] },
  suppliers: { title: 'Suppliers & Dental Labs', icon: 'fas fa-truck-loading', list: () => state.suppliersList, cols: [['Supplier', 'name'], ['Contact', 'contactPerson'], ['Phone', 'phone'], ['City', 'city'], ['Category', 'category']] },
  remedies: { title: 'Prescription Remedies Formulary', icon: 'fas fa-prescription-bottle-alt', list: () => state.remediesMasterList, cols: [['Medicine', 'name'], ['Generic', 'generic'], ['Default Dosage', 'defaultDosage'], ['Category', 'category']] },
  packageremedies: { title: 'Package Remedies & Kits', icon: 'fas fa-boxes', list: () => state.packageRemediesList, cols: [['Kit Name', 'name'], ['Items', 'items'], ['Indications', 'indications']] },
  referral: { title: 'Specialist Referral Directory', icon: 'fas fa-user-md', list: () => state.referralsList, cols: [['Doctor', 'name'], ['Specialty', 'specialty'], ['Hospital', 'hospital'], ['Phone', 'phone']] }
};

function renderSettingsSubPage(key, readPage) {
  const schema = SETTINGS_SCHEMAS[key] || SETTINGS_SCHEMAS.fees;
  const thead = schema.cols.map(([h]) => `<th>${h}</th>`).join('');
  const tbody = schema.list().map((row) => `<tr>${schema.cols.map(([, f]) => `<td>${row[f] ?? ''}</td>`).join('')}</tr>`).join('');
  const body = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">
    <div class="d-flex justify-content-between align-items-center mb-3 pb-2 border-bottom">
      <h1 class="h4 m-0"><i class="${schema.icon} mr-2" style="color:var(--ui-teal);"></i>${esc(schema.title)}</h1>
      <a href="/home/settings" class="btn btn-sm btn-outline-secondary">Back to Settings</a>
    </div>
    <div class="table-responsive"><table class="table table-hover table-bordered"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>
  </div></div>`;
  return readPage('settings.html').replace(/<!--new design start-->[\s\S]*?<!--new Design End-->/, body);
}

function buildPatientCommunicationHtml(patientId) {
  const p = state.patients.find((x) => x.id === String(patientId)) || state.patients[0];
  const rows = state.communicationsList.map((c) => `<tr><td>${esc(c.date)}</td><td><span class="badge badge-info">${esc(c.type)}</span></td><td>${esc(c.recipient)}</td><td>${esc(c.message)}</td><td><span class="badge badge-success">${esc(c.status)}</span></td></tr>`).join('');
  return `<h1 class="h4 mb-3">Patient Communication — ${esc(p.fullName)} (${esc(p.mobile)})</h1>
    <form class="mb-4" hx-post="/patient/sendcommunication" hx-swap="none" hx-on::after-request="location.reload()">
      <input type="hidden" name="name" value="${p.fullName}"><input type="hidden" name="mobile" value="${p.mobile}">
      <div class="input-group"><input name="message" class="form-control" placeholder="Type SMS reminder..." required><div class="input-group-append"><button class="btn btn-primary" type="submit">Send SMS</button></div></div>
    </form>
    <table class="table table-bordered table-sm" id="commLogsTable"><thead><tr><th>Date</th><th>Type</th><th>Recipient</th><th>Message</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function generateSocialImageSvg(title, category) {
  const safe = String(title || 'Pulse Dental Clinic').replace(/[<>&"]/g, '');
  const cat = String(category || 'Dental Care').replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="340" viewBox="0 0 600 340"><rect width="600" height="340" rx="16" fill="#0B6466"/><text x="36" y="72" fill="#E0F0EE" font-family="sans-serif" font-size="16" font-weight="600">${cat}</text><text x="36" y="140" fill="#FFFFFF" font-family="sans-serif" font-size="28" font-weight="700">${safe.slice(0, 38)}</text><text x="36" y="295" fill="#E0F0EE" font-family="sans-serif" font-size="14">Dr. Naveena Ramnath Dental Clinic</text></svg>`;
}

module.exports = {
  buildDayScrollHtml, buildAppointmentTimingsHtml, buildPopoverHtml,
  buildTodayAppointmentsHtml, buildAppointmentListPage, customizePatientPage,
  buildProceduresHtml, buildPrescriptionsHtml, buildBillingHtml, buildPreviewAndPrintHtml,
  renderSettingsSubPage, buildPatientCommunicationHtml, generateSocialImageSvg
};
