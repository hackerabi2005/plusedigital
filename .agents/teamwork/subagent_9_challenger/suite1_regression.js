const http = require('http');

const BASE_URL = 'http://localhost:3000';

const PAGES = [
  { name: 'Login Gateway', path: '/account/login', expectedStatus: 200 },
  { name: 'Logoff Redirect', path: '/account/logoff', expectedStatus: 302 },
  { name: 'Main Clinic Dashboard', path: '/home/index', expectedStatus: 200 },
  { name: 'Calendar / Diary', path: '/calendar/index', expectedStatus: 200 },
  { name: 'Dental Consultation', path: '/dental/consultation?patientid=2223997', expectedStatus: 200 },
  { name: 'Patient Detail EMR', path: '/patient/detail?patientid=2223997', expectedStatus: 200 },
  { name: 'Appointment List Register', path: '/home/appointmentlist', expectedStatus: 200 },
  { name: 'Dental Laboratory', path: '/lab/laboratory', expectedStatus: 200 },
  { name: 'Patient Connect Campaigns', path: '/patientconnect/index', expectedStatus: 200 },
  { name: 'Clinical & Financial Reports', path: '/report/reports', expectedStatus: 200 },
  { name: 'Social Media Hub', path: '/social/index', expectedStatus: 200 },
  { name: 'Patient Education Videos', path: '/home/videos', expectedStatus: 200 },
  { name: 'Practice Master Settings', path: '/home/settings', expectedStatus: 200 },
  { name: 'Global Search', path: '/home/search', expectedStatus: 200 },
  { name: 'Doctor Profile View', path: '/home/profileview', expectedStatus: 200 },
  { name: 'Support & Ticketing', path: '/home/support', expectedStatus: 200 },
  { name: 'Knowledge Base & FAQ', path: '/home/faq', expectedStatus: 200 }
];

const PARTIALS = [
  { name: 'alertdetails.html', path: '/home/getalertdetails' },
  { name: 'appointment_timings.html', path: '/home/getappointmenttimings?date=24/10/2026' },
  { name: 'bookappointment.html', path: '/calendar/bookappointment?patientid=2223997' },
  { name: 'dc_section1.html', path: '/dental/conditions' },
  { name: 'dc_section6.html', path: '/dental/consultationhistory' },
  { name: 'getdoctor.html', path: '/home/getdoctor' },
  { name: 'home_dayscroll.html', path: '/home/getappointmentdays?start=0' },
  { name: 'home_recentactivity.html', path: '/home/getrecentactivity' },
  { name: 'lab_divlab.html', path: '/lab/getlabs' },
  { name: 'lab_divlaborder.html', path: '/lab/laborders' },
  { name: 'lab_menulab.html', path: '/lab/labs' },
  { name: 'patientqueue.html', path: '/home/getpatientqueue' },
  { name: 'pd_MedicalCondition.html', path: '/patient/getmedicalconditionlist' },
  { name: 'pd_PatientDetailsAccordions.html', path: '/patient/getpatientinformation?patientid=2223997' },
  { name: 'pd_billingDetail.html', path: '/patient/getbillinginformation' },
  { name: 'pd_consent.html', path: '/patient/getconsentlist' },
  { name: 'pd_contactDetail.html', path: '/patient/getcontactdetail' },
  { name: 'pd_divid.html', path: '/patient/gettimelineview' },
  { name: 'pd_otherInfo.html', path: '/patient/getotherinformation' },
  { name: 'pd_personalDetail.html', path: '/patient/getpersonalinformation' },
  { name: 'report_patient.html', path: '/report/patientreport' },
  { name: 'todayappointments.html', path: '/home/todayappointments' },
  { name: 'todaycheckins.html', path: '/home/todaycheckins' },
  { name: 'videos_list.html', path: '/home/getvideos' }
];

function checkEndpoint(endpoint) {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.get(BASE_URL + endpoint.path, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        const duration = Date.now() - start;
        const expected = endpoint.expectedStatus || 200;
        const pass = res.statusCode === expected;
        resolve({
          name: endpoint.name,
          path: endpoint.path,
          statusCode: res.statusCode,
          expectedStatus: expected,
          durationMs: duration,
          contentLength: body.length,
          contentType: res.headers['content-type'] || '',
          pass,
          error: pass ? null : `Unexpected status ${res.statusCode}`
        });
      });
    });
    req.on('error', (err) => {
      resolve({
        name: endpoint.name,
        path: endpoint.path,
        statusCode: 0,
        expectedStatus: endpoint.expectedStatus || 200,
        durationMs: Date.now() - start,
        contentLength: 0,
        contentType: '',
        pass: false,
        error: err.message
      });
    });
  });
}

(async () => {
  console.log('=== SUITE 1: REGRESSION CHECKS (16 PAGES & 24 PARTIALS) ===');
  
  console.log('\n--- Auditing Pages ---');
  const pageResults = [];
  for (const page of PAGES) {
    const res = await checkEndpoint(page);
    pageResults.push(res);
    console.log(`[${res.pass ? 'PASS' : 'FAIL'}] ${res.name.padEnd(28)} | ${res.path.padEnd(45)} | ${res.statusCode} | ${res.durationMs}ms | ${res.contentLength} bytes`);
  }

  console.log('\n--- Auditing Partials ---');
  const partialResults = [];
  for (const partial of PARTIALS) {
    const res = await checkEndpoint(partial);
    partialResults.push(res);
    console.log(`[${res.pass ? 'PASS' : 'FAIL'}] ${res.name.padEnd(32)} | ${res.path.padEnd(50)} | ${res.statusCode} | ${res.durationMs}ms | ${res.contentLength} bytes`);
  }

  const pagePass = pageResults.filter(r => r.pass).length;
  const partialPass = partialResults.filter(r => r.pass).length;

  console.log(`\nPages: ${pagePass}/${pageResults.length} PASSED`);
  console.log(`Partials: ${partialPass}/${partialResults.length} PASSED`);
  
  const fs = require('fs');
  fs.writeFileSync(__dirname + '/suite1_results.json', JSON.stringify({ pageResults, partialResults }, null, 2));
})();
