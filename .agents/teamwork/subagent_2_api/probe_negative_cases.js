const http = require('http');

const testCases = [
  // 1. Missing query params
  { name: 'Odontogram missing tooth number', method: 'GET', path: '/dental/getteethimage' },
  { name: 'Odontogram non-numeric tooth', method: 'GET', path: '/dental/getteethimage?teethNumber=abc' },
  { name: 'Odontogram out-of-range tooth', method: 'GET', path: '/dental/getteethimage?teethNumber=99999' },
  { name: 'Appointment days negative start', method: 'GET', path: '/home/getappointmentdays?start=-10' },
  { name: 'Appointment days non-numeric start', method: 'GET', path: '/home/getappointmentdays?start=xyz' },
  { name: 'Appointment timings missing date', method: 'GET', path: '/home/getappointmenttimings' },
  { name: 'Appointment popover missing params', method: 'GET', path: '/home/getappointmentdetailspopover' },
  { name: 'Patient detail non-existent ID', method: 'GET', path: '/patient/detail?patientid=99999999' },
  { name: 'Patient detail malformed ID', method: 'GET', path: '/patient/detail?patientid=%3Cscript%3Ealert(1)%3C/script%3E' },
  { name: 'Patient search SQLi string', method: 'GET', path: "/home/patientsearch?term='%20OR%20'1'='1" },
  { name: 'Patient search empty term', method: 'GET', path: '/home/patientsearch?term=' },
  
  // 2. DataTables report pagination edge cases
  { name: 'Report invalid draw & negative length', method: 'GET', path: '/report/patientreportresult?draw=invalid&start=-5&length=-10' },
  { name: 'Report huge start offset', method: 'GET', path: '/report/patientreportresult?draw=1&start=999999&length=10' },

  // 3. POST endpoints with invalid/malformed JSON
  { name: 'Direct SMS invalid JSON', method: 'POST', path: '/patient/sendcommunication', rawBody: '{ broken json: ', contentType: 'application/json' },
  { name: 'Direct SMS empty body', method: 'POST', path: '/patient/sendcommunication', rawBody: '', contentType: 'application/json' },
  { name: 'Odontogram POST invalid body', method: 'POST', path: '/dental/patientdentaldetailconditions', rawBody: 'not-json', contentType: 'text/plain' },
  { name: 'Quick add patient empty body', method: 'POST', path: '/home/quickaddpatient', rawBody: '{}', contentType: 'application/json' },
  { name: 'Delete event invalid ID', method: 'POST', path: '/Calendar/DeleteEvent', rawBody: JSON.stringify({ EventID: 'non_existent_9999' }), contentType: 'application/json' },

  // 4. Directory Traversal / Static Asset boundary checks
  { name: 'Directory traversal forward slash', method: 'GET', path: '/public/../../server.js' },
  { name: 'Directory traversal backslash', method: 'GET', path: '/public/..%5C..%5Cserver.js' },
  { name: 'Static asset non-existent file', method: 'GET', path: '/assets/nonexistent_file_test.css' },
  { name: 'Method not supported (DELETE)', method: 'DELETE', path: '/home/users' }
];

function runTest(tc) {
  return new Promise((resolve) => {
    const opts = {
      hostname: 'localhost',
      port: 3000,
      path: tc.path,
      method: tc.method,
      headers: {
        'User-Agent': 'Negative-Tester/1.0'
      }
    };
    if (tc.rawBody !== undefined) {
      opts.headers['Content-Type'] = tc.contentType || 'application/json';
      opts.headers['Content-Length'] = Buffer.byteLength(tc.rawBody);
    }
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          name: tc.name,
          path: tc.path,
          method: tc.method,
          statusCode: res.statusCode,
          headers: res.headers,
          bodySnippet: data.slice(0, 120).replace(/\r?\n|\r/g, ' ')
        });
      });
    });
    req.on('error', (err) => resolve({ name: tc.name, path: tc.path, method: tc.method, error: err.message }));
    if (tc.rawBody !== undefined) req.write(tc.rawBody);
    req.end();
  });
}

async function runAll() {
  console.log('=== NEGATIVE TESTING & ROBUSTNESS AUDIT ===\n');
  for (const tc of testCases) {
    const res = await runTest(tc);
    const is500 = res.statusCode >= 500;
    const marker = is500 ? '🚨 [500 ERROR]' : (res.statusCode >= 400 ? '⚠️ [4xx CLIENT ERROR]' : '✓ [HANDLED]');
    console.log(`${marker} ${tc.method} ${tc.path} (${tc.name}) -> HTTP ${res.statusCode}`);
    if (res.error) console.log(`   Network error: ${res.error}`);
    if (res.bodySnippet) console.log(`   Snippet: ${res.bodySnippet}`);
  }
}

runAll();
