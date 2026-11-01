const http = require('http');

const endpoints = [
  { url: '/report/patientreportresult?draw=1&start=0&length=10', name: 'Patient Report DataTables', method: 'GET' },
  { url: '/home/patientsearch?term=Yalini', name: 'Patient Search Autocomplete', method: 'GET' },
  { url: '/calendar/getdiaryevents', name: 'Calendar Diary Events', method: 'GET' },
  { url: '/home/todayappointments', name: 'Today Appointments Partial', method: 'GET' },
  { url: '/home/todaycheckins', name: 'Today Checkins Partial', method: 'GET' },
  { url: '/dental/previewandprint', name: 'Dental Preview & Print Case Sheet', method: 'GET' },
  { url: '/patient/detail?patientid=2223997', name: 'Patient Detail Full Page', method: 'GET' },
  { url: '/dental/consultation?patientid=2223997', name: 'Dental Consultation Workspace', method: 'GET' },
  { url: '/report/showpatientnotes?FirstName=Yalini&filenumber=7241&Mobile=7548801024', name: 'Show Patient Clinical Notes', method: 'GET' },
  { url: '/patient/patientcommunication?patientid=2223997', name: 'Patient Communication Subpage', method: 'GET' },
  { url: '/patient/getbillinginformation', name: 'Patient Billing Details', method: 'GET' },
  { url: '/patient/getpersonalinformation', name: 'Patient Personal Details', method: 'GET' },
  { url: '/patient/getcontactdetail', name: 'Patient Contact Details', method: 'GET' },
  { url: '/home/getappointmentdetailspopover?date=24/10/2026&time=10:30%20AM', name: 'Appointment Details Popover', method: 'GET' },
  { url: '/Home/GetPatientPendingBill?name=Yalini', name: 'Patient Pending Bill', method: 'POST', body: JSON.stringify('Yalini') },
  { url: '/patient/sendcommunication', name: 'Direct SMS Send API', method: 'POST', body: JSON.stringify({ name: 'Ms. Yalini', mobile: '7548801024', message: 'Test probe' }) },
  { url: '/dental/patientdentaldetailconditions', name: 'Dental Condition Update', method: 'POST', body: JSON.stringify({ dentalConditionID: '1', teethNumbers: '16', CreateDateTime: '24/10/2026' }) }
];

function testEndpoint(ep) {
  return new Promise((resolve) => {
    const parsed = new URL('http://localhost:3000' + ep.url);
    const opts = {
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      method: ep.method,
      headers: {
        'User-Agent': 'Security-Probe/1.0'
      }
    };
    if (ep.body) {
      opts.headers['Content-Type'] = 'application/json';
      opts.headers['Content-Length'] = Buffer.byteLength(ep.body);
    }
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          name: ep.name,
          url: ep.url,
          method: ep.method,
          statusCode: res.statusCode,
          headers: res.headers,
          length: data.length,
          snippet: data.slice(0, 200).replace(/\r?\n|\r/g, ' ')
        });
      });
    });
    req.on('error', (err) => resolve({ name: ep.name, url: ep.url, method: ep.method, error: err.message }));
    if (ep.body) req.write(ep.body);
    req.end();
  });
}

async function run() {
  console.log('=== UNPROMPTED / UNAUTHENTICATED ENDPOINT ACCESS AUDIT ===\n');
  for (const ep of endpoints) {
    const res = await testEndpoint(ep);
    if (res.error) {
      console.log(`[ERR] ${res.method} ${res.url}: ${res.error}`);
    } else {
      console.log(`[HTTP ${res.statusCode}] ${res.method} ${res.url} (${res.name}) - ${res.length} bytes`);
      console.log(`   Headers: content-type="${res.headers['content-type']}", cache-control="${res.headers['cache-control'] || 'NONE'}"`);
      console.log(`   Snippet: ${res.snippet}`);
    }
  }
}

run();
