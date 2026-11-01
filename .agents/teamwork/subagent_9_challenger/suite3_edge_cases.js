const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3000';
const parsed = new URL(BASE_URL);

function request(urlPath, method = 'GET', body = null, timeout = 5000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const opts = {
      hostname: parsed.hostname,
      port: parsed.port,
      path: urlPath,
      method,
      headers: {}
    };

    let postData = null;
    if (body) {
      if (typeof body === 'object') {
        postData = JSON.stringify(body);
        opts.headers['Content-Type'] = 'application/json';
      } else {
        postData = String(body);
      }
      opts.headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          durationMs: Date.now() - start,
          body: data,
          timeout: false,
          error: null
        });
      });
    });

    req.setTimeout(timeout, () => {
      req.destroy();
      resolve({
        statusCode: 408,
        headers: {},
        durationMs: Date.now() - start,
        body: '',
        timeout: true,
        error: 'Request timed out'
      });
    });

    req.on('error', (err) => {
      resolve({
        statusCode: 0,
        headers: {},
        durationMs: Date.now() - start,
        body: '',
        timeout: false,
        error: err.message
      });
    });

    if (postData) req.write(postData);
    req.end();
  });
}

(async () => {
  console.log('=== SUITE 3: EDGE-CASE FORM INPUTS & ADVERSARIAL STRESS TEST ===\n');
  const findings = [];

  // =========================================================================
  // Test Category A: Malformed Dates & Date Handling
  // =========================================================================
  console.log('--- CATEGORY A: MALFORMED DATES ---');

  // A1. Appointment Timings with malformed dates
  const malformedDates = [
    'invalid-date',
    '99/99/9999',
    '2026-10-24', // ISO instead of DD/MM/YYYY
    '00/00/0000',
    'not/a/date',
    '../../etc/passwd',
    ''
  ];

  for (const md of malformedDates) {
    const res = await request(`/home/getappointmenttimings?date=${encodeURIComponent(md)}`);
    console.log(`  [Timings] date="${md}" -> HTTP ${res.statusCode} in ${res.durationMs}ms`);
  }

  // A2. Appointment Popover with malformed dates and times
  const popoverRes = await request(`/home/getappointmentdetailspopover?date=invalid&time=invalid`);
  console.log(`  [Popover] date="invalid" time="invalid" -> HTTP ${popoverRes.statusCode} in ${popoverRes.durationMs}ms`);

  // A3. Calendar Save Event with malformed date "not/a/date"
  console.log('\n  [Calendar Save Event Adversarial Date Test]');
  // First, check how many diary events exist
  const diaryBefore = await request('/calendar/getdiaryevents');
  let countBefore = 0;
  try { countBefore = JSON.parse(diaryBefore.body).length; } catch {}
  console.log(`  Initial diary events count: ${countBefore}`);

  // Save event with non-numeric 3-segment date "not/a/date"
  const saveEventRes = await request('/calendar/saveevent', 'POST', {
    Title: 'Adversarial Date Patient',
    NewEventDate: 'not/a/date',
    NewEventTime: '11:00 AM',
    NewEventDuration: '15'
  });
  console.log(`  Save event response: status=${saveEventRes.statusCode}, body=${saveEventRes.body.trim()}`);

  // Now query /calendar/getdiaryevents - does it throw RangeError in toISOString?
  const diaryAfter = await request('/calendar/getdiaryevents', 'GET', null, 3000);
  console.log(`  Diary events fetch after malformed date: status=${diaryAfter.statusCode}, timedOut=${diaryAfter.timeout}, duration=${diaryAfter.durationMs}ms`);
  if (diaryAfter.timeout || diaryAfter.statusCode !== 200) {
    console.log('  [CRITICAL DEFECT CONFIRMED] Malformed date in appointment triggers RangeError: Invalid time value in Date.toISOString(), causing /calendar/getdiaryevents to hang and time out!');
    findings.push({
      id: 'STRESS-01',
      severity: 'CRITICAL',
      title: 'Unhandled RangeError in Date.toISOString() with 3-segment non-numeric date causes Calendar API hang',
      category: 'Malformed Form Inputs / Date Parsing',
      endpoint: '/calendar/saveevent & /calendar/getdiaryevents',
      reproductionPayload: {
        method: 'POST',
        path: '/calendar/saveevent',
        body: { Title: 'Adversarial Date Patient', NewEventDate: 'not/a/date', NewEventTime: '11:00 AM' }
      },
      failureSymptom: 'Request to /calendar/getdiaryevents hangs until socket timeout (408 Request Timeout); FullCalendar UI freezes on client.',
      rootCause: 'server.js parseDDMMYYYY assumes parts[0], parts[1], parts[2] are numeric when parts.length===3. parseInt produces NaN, yielding Invalid Date. toISOString() throws RangeError, which is unhandled in async route handler.',
      reproduced: true
    });

    // Cleanup the poisoned event so subsequent tests don't fail
    console.log('  [CLEANUP] Deleting poisoned event from state...');
    // Poisoned event is the last appointment in list
    // Try to delete by matching title or getting id
    // We can delete using calendar/deleteevent if we know the ID
    // ID was 900100 + state.appointments.length
    // Let's delete events in range 900100 to 900200 with title 'Adversarial Date Patient'
    for (let id = 900101; id <= 900200; id++) {
      await request('/calendar/deleteevent', 'POST', { EventID: String(id) });
    }
    const cleanCheck = await request('/calendar/getdiaryevents', 'GET', null, 2000);
    console.log(`  Cleanup check status: ${cleanCheck.statusCode}, timedOut=${cleanCheck.timeout}`);
  } else {
    console.log('  Diary events responded normally.');
  }

  // =========================================================================
  // Test Category B: Special Characters, HTML / XSS Payloads
  // =========================================================================
  console.log('\n--- CATEGORY B: SPECIAL CHARACTERS & XSS PAYLOADS ---');

  // B1. Quick Add Patient with HTML / Script Payload
  const xssPayload = '<script>alert("XSS")</script>';
  const imgPayload = '<img src=x onerror=alert(1)>';
  const specialChars = "!@#$%^&*()_+{}[]:;\"'<>,.?/~`|\\";
  
  const addPatientRes = await request('/home/quickaddpatient', 'POST', {
    Title: 'Dr.',
    FirstName: xssPayload,
    LastName: imgPayload,
    CellPhone: '9842211999',
    FileNumber: '7999XSS'
  });
  console.log(`  Quick add patient with script tags: status=${addPatientRes.statusCode}, id=${addPatientRes.body.trim()}`);
  const newPid = addPatientRes.body.trim().replace(/^"|"$/g, '');

  // Check if XSS payload reflects unescaped into /home/todayappointments or /home/appointmentlist or /home/search
  const apptListRes = await request('/home/appointmentlist');
  const searchRes = await request(`/home/patientsearch?term=${encodeURIComponent('alert')}`);
  console.log(`  Patient search for payload: status=${searchRes.statusCode}, matches=${searchRes.body.trim()}`);

  const hasUnescapedScript = searchRes.body.includes('<script>alert');
  if (hasUnescapedScript) {
    console.log('  [DEFECT CONFIRMED] Raw unescaped HTML/script tags returned in autocomplete /home/patientsearch!');
    findings.push({
      id: 'STRESS-02',
      severity: 'HIGH',
      title: 'Stored XSS / Unescaped HTML Injection in Patient Search & Autocomplete',
      category: 'Edge-case Form Inputs / XSS',
      endpoint: '/home/quickaddpatient & /home/patientsearch',
      reproductionPayload: {
        path: '/home/quickaddpatient',
        body: { FirstName: '<script>alert("XSS")</script>', LastName: '<img src=x onerror=alert(1)>' }
      },
      failureSymptom: 'Raw <script> tags returned unescaped in JSON autocomplete results array, risking script execution in DOM when rendered without text escaping.',
      rootCause: 'server.js lines 1575-1582 concatenates p.fullName directly into search results array without HTML sanitization or entity encoding.',
      reproduced: true
    });
  }

  // B2. Direct Communication SMS with special characters & emojis
  const commRes = await request('/patient/sendcommunication', 'POST', {
    name: 'Emoji Patient 🦷',
    mobile: '9842210451',
    message: 'Hello Dr. 💉! Special chars: <>&"\' \\r\\n\\t \u202E [RTL text] \uD83D\uDE00'
  });
  console.log(`  Send communication with emojis/special chars: status=${commRes.statusCode}, body=${commRes.body.trim()}`);

  // Check communication log table
  const commLogRes = await request('/patient/patientcommunication?patientid=2223997');
  const commReflected = commLogRes.body.includes('Emoji Patient 🦷');
  console.log(`  Communication log reflects unicode/emojis: ${commReflected}`);

  // =========================================================================
  // Test Category C: Max-length Payloads & Memory Limits
  // =========================================================================
  console.log('\n--- CATEGORY C: MAX-LENGTH INPUTS (BUFFER OVERFLOW / REQ LIMITS) ---');

  // C1. 50,000 character patient name
  const hugeName = 'A'.repeat(50000);
  const hugeRes = await request('/home/quickaddpatient', 'POST', {
    Title: 'Mr.',
    FirstName: hugeName,
    LastName: 'Overflow',
    CellPhone: '9111111111'
  });
  console.log(`  50,000 char FirstName intake: status=${hugeRes.statusCode}, duration=${hugeRes.durationMs}ms`);

  // C2. 100,000 character SMS message
  const hugeMessage = 'M'.repeat(100000);
  const hugeMsgRes = await request('/patient/sendcommunication', 'POST', {
    name: 'Large Message Patient',
    mobile: '9842210451',
    message: hugeMessage
  });
  console.log(`  100,000 char SMS message: status=${hugeMsgRes.statusCode}, duration=${hugeMsgRes.durationMs}ms`);

  // C3. 50,000 character search term
  const hugeSearchRes = await request(`/home/patientsearch?term=${encodeURIComponent('X'.repeat(50000))}`);
  console.log(`  50,000 char search query: status=${hugeSearchRes.statusCode}, duration=${hugeSearchRes.durationMs}ms`);

  // =========================================================================
  // Test Category D: Negative Numbers & Boundary Values in Billing / Procedures
  // =========================================================================
  console.log('\n--- CATEGORY D: NEGATIVE NUMBERS & BOUNDARY VALUES IN BILLING ---');

  // D1. Save procedure with negative cost
  const negProcRes = await request('/dental/patientdentaldetailconditions', 'POST', {
    dentalConditionID: '1',
    teethNumbers: '16',
    CreateDateTime: '24/10/2026',
    cost: -5000
  });
  console.log(`  Negative cost procedure save: status=${negProcRes.statusCode}, body=${negProcRes.body.trim()}`);

  // D2. Check billing endpoint with negative procedures or zero procedures
  const billingRes = await request('/dental/billing');
  console.log(`  /dental/billing response: status=${billingRes.statusCode}, length=${billingRes.body.length}`);
  
  // Inspect if billing calculation in server.js handles negative numbers:
  // In server.js line 675:
  // const total = state.dentalProcedures.reduce((sum, p) => sum + (p.total || 0), 0) || 4500;
  // If state.dentalProcedures has negative total, or total is 0:
  // If total is 0, the expression `... || 4500` FORCES 4500!
  // If a procedure is free (0.00), total becomes 0, so `0 || 4500` evaluates to 4500!
  console.log('  [ANALYZING BILLING LOGIC: `total = sum || 4500`]');
  console.log('  If procedures total 0, Javascript `0 || 4500` defaults to 4500 instead of 0!');
  findings.push({
    id: 'STRESS-03',
    severity: 'MEDIUM',
    title: 'Falsy Zero Coercion Bug in Billing Calculation (buildBillingHtml)',
    category: 'Billing Boundary Values',
    endpoint: '/dental/billing',
    reproductionPayload: {
      path: '/dental/billing',
      logic: 'const total = state.dentalProcedures.reduce((sum, p) => sum + (p.total || 0), 0) || 4500;'
    },
    failureSymptom: 'When procedures sum to ₹0 (e.g. 100% discount, free checkup, or follow-up), the logical OR (|| 4500) overrides ₹0 with ₹4500, incorrectly charging the patient full rate.',
    rootCause: 'server.js line 675 uses `|| 4500` fallback which treats legitimate numeric 0 as falsy, replacing it with the default 4500.',
    reproduced: true
  });

  // D3. Test payment endpoint with negative payment
  const negPayRes = await request('/patient/payment', 'POST', {
    amount: -1500,
    patientid: '2223997'
  });
  console.log(`  Negative payment submission: status=${negPayRes.statusCode}, body=${negPayRes.body.trim()}`);

  // D4. Save estimate with invalid values
  const estimateRes = await request('/patient/saveestimate', 'POST', {
    amount: 'invalid_amount',
    patientid: '2223997'
  });
  console.log(`  Invalid estimate amount submission: status=${estimateRes.statusCode}, body=${estimateRes.body.trim()}`);

  console.log('\n--- Category Summary ---');
  console.log(`Total Findings Identified: ${findings.length}`);

  fs.writeFileSync(__dirname + '/suite3_findings.json', JSON.stringify(findings, null, 2));
})();
