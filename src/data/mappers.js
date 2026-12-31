const store = require('../../lib/store');
const { safeJsonParse } = require('./core');

function rowToDoctorAccount(r) {
  if (!r) return null;
  const branches = safeJsonParse(r.branches_json, []);
  const normalizedBranches = Array.isArray(branches) && branches.length
    ? branches.map((b, i) => ({
        id: String(b.id || `loc-${i + 1}`),
        code: String(b.code || `LOC-0${i + 1}`),
        name: String(b.name || 'Main Clinic'),
        city: String(b.city || r.city || ''),
        phone: String(b.phone || r.phone || ''),
        status: String(b.status || (i === 0 ? 'Primary Active' : 'Active Branch'))
      }))
    : [{
        id: 'loc-1',
        code: 'LOC-01',
        name: r.address ? String(r.address) : (r.clinic_name ? `${r.clinic_name} — Main` : 'Main Clinic'),
        city: String(r.city || ''),
        phone: String(r.phone || ''),
        status: 'Primary Active'
      }];
  const currencyObj = r.currency_json ? safeJsonParse(r.currency_json, null) : null;
  const currencyCode = store.normalizeCurrencyCode(
    (currencyObj && currencyObj.code) || r.currency_code || store.DEFAULT_CURRENCY_CODE
  );
  const currencyRates = (currencyObj && currencyObj.rates && typeof currencyObj.rates === 'object') ? currencyObj.rates : {};
  const rawDial = r.dial_code_json ? safeJsonParse(r.dial_code_json, '') : (r.dial_code || '');
  const dialCode = String(rawDial || '').replace(/\D/g, '').slice(0, 4) || '91';
  return {
    id: String(r.id),
    loginId: String(r.login_id),
    email: String(r.email || ''),
    role: String(r.role || 'doctor'),
    status: String(r.status || 'Active'),
    tokenVersion: Number(r.token_version || 1),
    dialCode,
    profileCompleted: Boolean(r.profile_completed),
    doctorName: String(r.doctor_name || ''),
    clinicName: String(r.clinic_name || ''),
    qualification: String(r.qualification || ''),
    registrationNo: String(r.registration_no || ''),
    specialization: String(r.specialization || 'General Dentistry'),
    phone: String(r.phone || ''),
    address: String(r.address || ''),
    city: String(r.city || ''),
    state: String(r.state || ''),
    currencyCode,
    currencyRates,
    clinicLogoEtag: String(r.clinic_logo_etag || '').trim(),
    branches: normalizedBranches,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
    lastLoginAt: String(r.last_login_at || '')
  };
}

function accountToDoctorMeta(acc) {
  if (!acc) return store.createMinimalState().doctor;
  const displayName = acc.doctorName || acc.loginId || 'Doctor';
  const displayClinic = acc.clinicName || (acc.doctorName ? `${acc.doctorName} Dental Clinic` : 'Dentagram Clinic');
  const curMeta = store.getCurrencyMeta(acc.currencyCode || store.DEFAULT_CURRENCY_CODE);
  return {
    userId: acc.id,
    loginId: acc.loginId,
    name: displayName,
    clinicName: displayClinic,
    qualification: acc.qualification || '',
    registrationNo: acc.registrationNo || '',
    specialization: acc.specialization || 'General Dentistry',
    email: acc.email || '',
    phone: acc.phone || '',
    address: acc.address || '',
    city: acc.city || '',
    state: acc.state || '',
    currencyCode: curMeta.code,
    currencySymbol: curMeta.symbol,
    currencyRates: (acc.currencyRates && typeof acc.currencyRates === 'object') ? acc.currencyRates : {},
    dialCode: String(acc.dialCode || '').replace(/\D/g, '').slice(0, 4) || '91',
    hasClinicLogo: Boolean(acc.clinicLogoEtag),
    clinicLogoEtag: String(acc.clinicLogoEtag || '').trim(),
    clinicLogoUrl: acc.clinicLogoEtag ? `/api/clinic-logo?v=${encodeURIComponent(String(acc.clinicLogoEtag).trim())}` : '',
    profileCompleted: Boolean(acc.profileCompleted),
    locations: (acc.branches || []).map((b) => ({
      id: String(b.id),
      name: String(b.name),
      city: String(b.city || ''),
      phone: String(b.phone || '')
    }))
  };
}

function rowToPatient(r) {
  return {
    id: String(r.id),
    fileNumber: String(r.file_number || ''),
    title: String(r.title || ''),
    firstName: String(r.first_name || ''),
    lastName: String(r.last_name || ''),
    fullName: String(r.full_name || ''),
    gender: String(r.gender || '1'),
    mobile: String(r.mobile || ''),
    email: String(r.email || ''),
    locationId: String(r.location_id || 'loc-1'),
    locationName: String(r.location_name || store.resolveLocationName(r.location_id)),
    addedDate: String(r.added_date || ''),
    avatar: String(r.avatar || (r.first_name ? String(r.first_name)[0].toUpperCase() : '')),
    color: String(r.color || 'var(--ui-teal)'),
    active: r.active !== 0 && r.active !== false,
    dob: String(r.dob || ''),
    age: r.age === null || r.age === undefined ? undefined : Number(r.age),
    maritalStatus: String(r.marital_status || ''),
    children: Number(r.children || 0),
    phone: String(r.phone || ''),
    fax: String(r.fax || ''),
    address1: String(r.address1 || ''),
    address2: String(r.address2 || ''),
    country: String(r.country || 'India'),
    state: String(r.state || ''),
    city: String(r.city || ''),
    region: String(r.region || ''),
    zip: String(r.zip || ''),
    group: String(r.patient_group || 'Regular Patients'),
    patientGroup: String(r.patient_group || 'Regular Patients'),
    note: String(r.note || ''),
    referredBy: String(r.referred_by || ''),
    allergies: String(r.allergies || ''),
    medicalHistory: String(r.medical_history || ''),
    bloodGroup: String(r.blood_group || ''),
    occupation: String(r.occupation || ''),
    emergencyContact: String(r.emergency_contact || ''),
    notes: String(r.notes || ''),
    lastVisitDate: String(r.last_visit_date || ''),
    householdId: String(r.household_id || ''),
    version: Number(r.version || 1)
  };
}

function rowToAppointment(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    title: String(r.title || ''),
    mobile: String(r.mobile || ''),
    doctorId: String(r.doctor_id || ''),
    doctorName: String(r.doctor_name || ''),
    locationId: String(r.location_id || 'loc-1'),
    locationName: String(r.location_name || store.resolveLocationName(r.location_id)),
    date: String(r.date || ''),
    time: String(r.time || ''),
    duration: Number(r.duration || 15),
    status: String(r.status || 'Confirmed'),
    treatment: String(r.treatment || 'Consultation'),
    consultationCode: String(r.consultation_code || 'dental'),
    cancelReason: String(r.cancel_reason || ''),
    appointmentType: String(r.appointment_type || ''),
    chairLabel: String(r.chair_label || '')
  };
}

function rowToCheckin(r) {
  return {
    checkInId: String(r.check_in_id),
    appointmentId: String(r.appointment_id || ''),
    patientId: String(r.patient_id),
    patientName: String(r.patient_name || ''),
    mobile: String(r.mobile || ''),
    doctorId: String(r.doctor_id || ''),
    doctorName: String(r.doctor_name || ''),
    time: String(r.time || ''),
    checkinDate: String(r.checkin_date || ''),
    consultationCode: String(r.consultation_code || 'dental')
  };
}

function rowToBlockedSlot(r) {
  return {
    id: String(r.id),
    startDate: String(r.start_date || ''),
    endDate: String(r.end_date || ''),
    startTime: String(r.start_time || ''),
    endTime: String(r.end_time || ''),
    userId: String(r.user_id || ''),
    title: String(r.title || 'Blocked Time')
  };
}

function rowToDentalCondition(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    consultationId: String(r.consultation_id || ''),
    arch: String(r.arch || ''),
    teeth: String(r.teeth || ''),
    conditionId: String(r.condition_id || ''),
    conditionName: String(r.condition_name || ''),
    surfaces: String(r.surfaces || ''),
    note: String(r.note || ''),
    date: String(r.date || '')
  };
}

function rowToDentalProcedure(r) {
  const hasCatalogCost = r.catalog_cost !== undefined && r.catalog_cost !== null && r.catalog_cost !== '';
  const hasGstRate = r.gst_rate !== undefined && r.gst_rate !== null && r.gst_rate !== '';
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    teeth: String(r.teeth || '16'),
    name: String(r.name || ''),
    cost: store.roundCurrency(r.cost || 0),
    discount: store.roundCurrency(r.discount || 0),
    total: store.roundCurrency(r.total || 0),
    notes: String(r.notes || ''),
    catalogCost: hasCatalogCost ? store.roundCurrency(r.catalog_cost) : null,
    priceOverrideReason: String(r.price_override_reason || ''),
    priceOverrideBy: String(r.price_override_by || ''),
    sourceConditionId: String(r.source_condition_id || ''),
    billingUnit: String(r.billing_unit || 'tooth'),
    stages: safeJsonParse(r.stages_json, []),
    doctorId: String(r.doctor_id || ''),
    hsnSac: String(r.hsn_sac || ''),
    gstRate: hasGstRate ? Number(r.gst_rate) : null
  };
}

function rowToPrescription(r) {
  const hasDurDays = r.duration_days !== undefined && r.duration_days !== null && r.duration_days !== '';
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    medicine: String(r.medicine || ''),
    dosage: String(r.dosage || ''),
    duration: String(r.duration || ''),
    instruction: String(r.instruction || ''),
    date: String(r.date || ''),
    qty: String(r.qty || ''),
    mAN: String(r.m_a_n || ''),
    foodTiming: String(r.food_timing || ''),
    durationDays: hasDurDays ? Number(r.duration_days) : null
  };
}

function rowToNote(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    consultationId: String(r.consultation_id || ''),
    arch: String(r.arch || 'General'),
    teeth: String(r.teeth || ''),
    title: String(r.title || ''),
    note: String(r.note || ''),
    date: String(r.date || ''),
    createdAt: String(r.created_at || '')
  };
}

function rowToExam(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    date: String(r.date || ''),
    chiefComplaint: String(r.chief_complaint || ''),
    oralExam: String(r.oral_exam || ''),
    diagnosis: String(r.diagnosis || ''),
    treatmentPlan: String(r.treatment_plan || ''),
    notes: String(r.notes || ''),
    bp: String(r.bp || ''),
    pulse: String(r.pulse || ''),
    temp: String(r.temp || ''),
    lockedAt: String(r.locked_at || '')
  };
}

function rowToConsultation(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    patientName: String(r.patient_name || ''),
    date: String(r.date || ''),
    followupDate: String(r.followup_date || ''),
    selectChart: String(r.select_chart || 'adult'),
    status: String(r.status || 'Completed'),
    completedAt: String(r.completed_at || '')
  };
}

function rowToLabOrder(r) {
  return {
    id: String(r.id),
    labId: String(r.lab_id || '1'),
    labName: String(r.lab_name || ''),
    date: String(r.date || ''),
    dueDate: String(r.due_date || ''),
    patientId: r.patient_id ? String(r.patient_id) : undefined,
    patientName: String(r.patient_name || ''),
    title: String(r.title || ''),
    tooth: String(r.tooth || ''),
    cost: Number(r.cost || 0),
    status: String(r.status || 'Ordered'),
    message: String(r.message || ''),
    shade: String(r.shade || ''),
    material: String(r.material || ''),
    procedureId: String(r.procedure_id || ''),
    remakeReason: String(r.remake_reason || ''),
    remakeCount: Number(r.remake_count || 0),
    history: safeJsonParse(r.history_json, []),
    allottedFiles: []
  };
}

function rowToCommunication(r) {
  return {
    id: String(r.id),
    patientId: r.patient_id ? String(r.patient_id) : undefined,
    date: String(r.date || ''),
    type: String(r.type || 'SMS'),
    lang: r.lang ? String(r.lang) : undefined,
    recipient: String(r.recipient || ''),
    recipientIds: safeJsonParse(r.recipient_ids_json, undefined),
    message: String(r.message || ''),
    status: String(r.status || 'SMS Coming Soon (Saved Locally)')
  };
}

function rowToPaymentRequest(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    date: String(r.date || ''),
    amount: Number(r.amount || 0),
    status: String(r.status || ''),
    notes: String(r.notes || '')
  };
}

function rowToWalletTx(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    product: String(r.product || ''),
    amount: Number(r.amount || 0),
    type: String(r.type || 'Credit'),
    status: String(r.status || 'Completed')
  };
}

function rowToSupportTicket(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    name: String(r.name || ''),
    email: String(r.email || ''),
    subject: String(r.subject || ''),
    message: String(r.message || ''),
    status: String(r.status || '')
  };
}

function rowToExpense(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    category: String(r.category || ''),
    vendor: String(r.vendor || ''),
    amount: Number(r.amount || 0),
    mode: String(r.mode || ''),
    notes: String(r.notes || '')
  };
}

function rowToInventory(r) {
  return {
    id: String(r.id),
    sku: String(r.sku || ''),
    name: String(r.name || ''),
    category: String(r.category || ''),
    stock: Number(r.stock || 0),
    unit: String(r.unit || 'Units'),
    reorderLevel: Number(r.reorder_level || 5),
    unitCost: Number(r.unit_cost || 0),
    batchNo: String(r.batch_no || ''),
    expiryDate: String(r.expiry_date || ''),
    supplierName: String(r.supplier_name || ''),
    status: String(r.status || 'In Stock')
  };
}

function rowToVideo(r) {
  return {
    id: String(r.id),
    title: String(r.title || ''),
    category: String(r.category || ''),
    summary: String(r.summary || ''),
    duration: String(r.duration || '3:00'),
    embedUrl: String(r.embed_url || '')
  };
}

function rowToBill(r) {
  const amount = store.roundCurrency(r.amount || 0);
  const paid = store.roundCurrency(r.paid || 0);
  const rawStatus = String(r.status || '').trim();
  const isVoid = rawStatus.toLowerCase() === 'voided';
  const balance = isVoid ? 0 : store.roundCurrency(Math.max(0, r.balance !== undefined && r.balance !== null ? Number(r.balance) : (amount - paid)));
  const statusStr = isVoid ? 'Voided' : (balance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending'));
  return {
    id: String(r.id),
    billNo: String(r.bill_no || ''),
    date: String(r.date || ''),
    title: String(r.title || ''),
    description: String(r.description || r.title || ''),
    amount,
    paid,
    balance,
    mode: String(r.mode || ''),
    notes: String(r.notes || ''),
    invoiceType: String(r.invoice_type || 'op'),
    status: statusStr,
    subtotal: r.subtotal !== null && r.subtotal !== undefined ? store.roundCurrency(r.subtotal) : amount,
    discountAmount: store.roundCurrency(r.discount_amount || 0),
    taxRate: Number(r.tax_rate || 0),
    taxComponents: safeJsonParse(r.tax_components_json, {}),
    dueDate: String(r.due_date || ''),
    terms: String(r.terms || ''),
    voidReason: String(r.void_reason || ''),
    voidedAt: String(r.voided_at || ''),
    fyLabel: String(r.fy_label || ''),
    lineItems: safeJsonParse(r.line_items_json, []),
    creditNoteNo: String(r.credit_note_no || ''),
    creditNoteAmount: store.roundCurrency(r.credit_note_amount || 0),
    creditNoteReason: String(r.credit_note_reason || ''),
    payments: []
  };
}

function rowToBillPayment(r) {
  return {
    id: String(r.id),
    billId: String(r.bill_id || ''),
    patientId: String(r.patient_id || ''),
    date: String(r.date || ''),
    amount: store.roundCurrency(r.amount || 0),
    refundAmount: store.roundCurrency(r.refund_amount || 0),
    refundReason: String(r.refund_reason || ''),
    refundedAt: String(r.refunded_at || ''),
    mode: String(r.mode || 'UPI / GPay'),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at || '')
  };
}

function attachPaymentsToBills(bills, paymentRows) {
  const byBill = new Map();
  for (const r of paymentRows || []) {
    const p = r && r.billId !== undefined ? r : rowToBillPayment(r);
    if (!p.billId) continue;
    if (!byBill.has(p.billId)) byBill.set(p.billId, []);
    byBill.get(p.billId).push(p);
  }
  return (bills || []).map((b) => ({ ...b, payments: byBill.get(String(b.id)) || [] }));
}

function rowToFile(r) {
  const id = String(r.id);
  const r2Key = String(r.r2_key || '');
  const thumbR2Key = String(r.thumb_r2_key || '');
  return {
    id,
    patientId: String(r.patient_id || ''),
    kind: String(r.kind || 'file'),
    date: String(r.date || ''),
    title: String(r.title || ''),
    fileName: String(r.file_name || ''),
    notes: String(r.notes || ''),
    mimeType: String(r.mime_type || 'application/octet-stream'),
    uploadedAt: String(r.uploaded_at || ''),
    r2Key,
    thumbR2Key,
    sizeBytes: Number(r.size_bytes || 0),
    sha256: String(r.sha256 || ''),
    category: String(r.category || ''),
    tooth: String(r.tooth || ''),
    hasBinary: Boolean(r2Key),
    hasThumb: Boolean(thumbR2Key),
    contentUrl: `/api/files/${encodeURIComponent(id)}/content`,
    thumbUrl: `/api/files/${encodeURIComponent(id)}/thumb`,
    downloadUrl: `/api/files/${encodeURIComponent(id)}/content?download=1`,
    annotations: safeJsonParse(r.annotations_json, []),
    isLegacyRef: !r2Key
  };
}

function rowToAllottedFile(r) {
  const id = String(r.id);
  const r2Key = String(r.r2_key || '');
  const thumbR2Key = String(r.thumb_r2_key || '');
  return {
    id,
    patientId: String(r.patient_id || ''),
    title: String(r.title || ''),
    fileName: String(r.file_name || ''),
    category: String(r.category || ''),
    tooth: String(r.tooth || ''),
    mimeType: String(r.mime_type || 'application/octet-stream'),
    sizeBytes: Number(r.size_bytes || 0),
    hasBinary: Boolean(r2Key),
    hasThumb: Boolean(thumbR2Key),
    contentUrl: `/api/files/${encodeURIComponent(id)}/content`,
    thumbUrl: `/api/files/${encodeURIComponent(id)}/thumb`,
    downloadUrl: `/api/files/${encodeURIComponent(id)}/content?download=1`
  };
}

function attachAllottedFilesToLabOrders(orders, joinRows) {
  const byOrder = new Map();
  for (const r of joinRows || []) {
    const oid = String(r.lab_order_id || '');
    if (!oid) continue;
    if (!byOrder.has(oid)) byOrder.set(oid, []);
    byOrder.get(oid).push(rowToAllottedFile(r));
  }
  return (orders || []).map((ord) => {
    ord.allottedFiles = byOrder.get(String(ord.id)) || [];
    return ord;
  });
}

function rowToConsent(r) {
  return {
    treatmentConsent: r.treatment_consent === null ? undefined : Boolean(r.treatment_consent),
    photoConsent: r.photo_consent === null ? undefined : Boolean(r.photo_consent),
    smsConsent: r.sms_consent === null ? undefined : Boolean(r.sms_consent),
    emailConsent: r.email_consent === null ? undefined : Boolean(r.email_consent),
    notes: String(r.notes || ''),
    email: String(r.email || ''),
    emailSentAt: String(r.email_sent_at || ''),
    updatedAt: String(r.updated_at || ''),
    signatureData: String(r.signature_data || ''),
    signedAt: String(r.signed_at || ''),
    signedName: String(r.signed_name || '')
  };
}

function rowToEstimate(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    name: String(r.name || ''),
    total: Number(r.total || 0),
    active: r.active !== 0 && r.active !== false,
    items: safeJsonParse(r.items_json, []),
    status: String(r.status || 'Proposed'),
    acceptedAt: String(r.accepted_at || ''),
    optionGroup: String(r.option_group || ''),
    optionLabel: String(r.option_label || ''),
    isRecommended: Boolean(r.is_recommended),
    warrantyText: String(r.warranty_text || ''),
    timelineText: String(r.timeline_text || ''),
    createdAt: String(r.created_at || '')
  };
}

function rowToVital(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    bp: String(r.bp || ''),
    pulse: String(r.pulse || ''),
    temp: String(r.temp || ''),
    spo2: String(r.spo2 || ''),
    weight: String(r.weight || ''),
    height: String(r.height || ''),
    rbs: String(r.rbs || ''),
    recordedAt: String(r.recorded_at || '')
  };
}

function rowToClinicalNoteAddendum(r) {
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

function rowToProcedureInventoryLink(r) {
  return {
    id: String(r.id),
    procedureName: String(r.procedure_name || ''),
    inventoryId: String(r.inventory_id || ''),
    qtyPerUse: Number(r.qty_per_use || 1)
  };
}

function rowToSterilizationLog(r) {
  return {
    id: String(r.id),
    logDate: String(r.log_date || ''),
    cycleNo: String(r.cycle_no || ''),
    tempC: String(r.temp_c || ''),
    durationMin: String(r.duration_min || ''),
    pressurePsi: String(r.pressure_psi || ''),
    indicatorStatus: String(r.indicator_status || 'Pass'),
    operatorName: String(r.operator_name || ''),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at || '')
  };
}

function rowToBiomedicalWasteLog(r) {
  return {
    id: String(r.id),
    logDate: String(r.log_date || ''),
    yellowKg: Number(r.yellow_kg || 0),
    redKg: Number(r.red_kg || 0),
    whiteKg: Number(r.white_kg || 0),
    blueKg: Number(r.blue_kg || 0),
    agencyName: String(r.agency_name || ''),
    receiptNo: String(r.receipt_no || ''),
    staffName: String(r.staff_name || ''),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at || '')
  };
}

function rowToPatientWalletTx(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    txType: String(r.tx_type || 'credit'),
    amount: store.roundCurrency(r.amount || 0),
    mode: String(r.mode || 'Cash'),
    reference: String(r.reference || ''),
    billId: String(r.bill_id || ''),
    notes: String(r.notes || ''),
    actorName: String(r.actor_name || ''),
    createdAt: String(r.created_at || '')
  };
}

function rowToPaymentSchedule(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    estimateId: String(r.estimate_id || ''),
    billId: String(r.bill_id || ''),
    title: String(r.title || ''),
    totalAmount: store.roundCurrency(r.total_amount || 0),
    installments: safeJsonParse(r.installments_json, []),
    status: String(r.status || 'Active'),
    createdAt: String(r.created_at || '')
  };
}

function rowToCashDrawerClosing(r) {
  return {
    id: String(r.id),
    closingDate: String(r.closing_date || ''),
    openingCash: store.roundCurrency(r.opening_cash || 0),
    cashIn: store.roundCurrency(r.cash_in || 0),
    upiIn: store.roundCurrency(r.upi_in || 0),
    cardIn: store.roundCurrency(r.card_in || 0),
    bankIn: store.roundCurrency(r.bank_in || 0),
    cashExpenses: store.roundCurrency(r.cash_expenses || 0),
    expectedCash: store.roundCurrency(r.expected_cash || 0),
    countedCash: store.roundCurrency(r.counted_cash || 0),
    variance: store.roundCurrency(r.variance || 0),
    denominations: safeJsonParse(r.denominations_json, {}),
    notes: String(r.notes || ''),
    closedBy: String(r.closed_by || ''),
    closedAt: String(r.closed_at || '')
  };
}

function rowToStaffAccount(r) {
  if (!r) return null;
  const parsedPerms = safeJsonParse(r.permissions_json, {});
  const permissions = (parsedPerms && typeof parsedPerms === 'object' && !Array.isArray(parsedPerms)) ? parsedPerms : {};
  return {
    id: String(r.id),
    email: String(r.email || ''),
    fullName: String(r.full_name || ''),
    role: String(r.role || 'receptionist'),
    commissionPct: Number(r.commission_pct || 0),
    isActive: r.is_active !== 0 && r.is_active !== false,
    tokenVersion: Number(r.token_version || 1),
    permissions,
    permissionsJson: JSON.stringify(permissions),
    createdAt: String(r.created_at || '')
  };
}

module.exports = {
  rowToDoctorAccount,
  accountToDoctorMeta,
  rowToPatient,
  rowToAppointment,
  rowToCheckin,
  rowToBlockedSlot,
  rowToDentalCondition,
  rowToDentalProcedure,
  rowToPrescription,
  rowToNote,
  rowToExam,
  rowToConsultation,
  rowToLabOrder,
  rowToCommunication,
  rowToPaymentRequest,
  rowToWalletTx,
  rowToSupportTicket,
  rowToExpense,
  rowToInventory,
  rowToVideo,
  rowToBill,
  rowToBillPayment,
  attachPaymentsToBills,
  rowToFile,
  rowToAllottedFile,
  attachAllottedFilesToLabOrders,
  rowToConsent,
  rowToEstimate,
  rowToVital,
  rowToClinicalNoteAddendum,
  rowToPerioChart,
  rowToProcedureInventoryLink,
  rowToSterilizationLog,
  rowToBiomedicalWasteLog,
  rowToPatientWalletTx,
  rowToPaymentSchedule,
  rowToCashDrawerClosing,
  rowToStaffAccount
};
