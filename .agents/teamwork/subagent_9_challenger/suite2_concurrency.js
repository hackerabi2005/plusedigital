const http = require('http');

const BASE_URL = 'http://localhost:3000';
const parsed = new URL(BASE_URL);

function makeRequest(path, method = 'GET', body = null, headers = {}) {
  return new Promise((resolve) => {
    const start = Date.now();
    const opts = {
      hostname: parsed.hostname,
      port: parsed.port,
      path,
      method,
      headers: { ...headers }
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
        const duration = Date.now() - start;
        resolve({
          statusCode: res.statusCode,
          duration,
          data,
          error: null
        });
      });
    });

    req.on('error', (err) => {
      resolve({
        statusCode: 0,
        duration: Date.now() - start,
        data: null,
        error: err.message
      });
    });

    if (postData) req.write(postData);
    req.end();
  });
}

function calculateStats(latencies) {
  if (latencies.length === 0) return { min: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    min: sorted[0],
    mean: +(sum / sorted.length).toFixed(2),
    p50: sorted[Math.floor(sorted.length * 0.50)],
    p95: sorted[Math.floor(sorted.length * 0.95)],
    p99: sorted[Math.floor(sorted.length * 0.99)],
    max: sorted[sorted.length - 1]
  };
}

async function runConcurrentBatch(name, requestFn, concurrencyCount) {
  console.log(`\nTesting ${name}: ${concurrencyCount} concurrent requests...`);
  const t0 = Date.now();
  const promises = [];
  for (let i = 0; i < concurrencyCount; i++) {
    promises.push(requestFn(i));
  }
  const results = await Promise.all(promises);
  const totalTimeMs = Date.now() - t0;
  
  const latencies = results.map(r => r.duration);
  const errors = results.filter(r => r.statusCode !== 200 || r.error);
  const errorRate = ((errors.length / concurrencyCount) * 100).toFixed(2);
  const throughput = ((concurrencyCount / totalTimeMs) * 1000).toFixed(2);
  const stats = calculateStats(latencies);

  console.log(`  -> Finished in ${totalTimeMs}ms (${throughput} req/sec)`);
  console.log(`  -> Errors: ${errors.length}/${concurrencyCount} (${errorRate}%)`);
  console.log(`  -> Latency: min=${stats.min}ms, mean=${stats.mean}ms, p50=${stats.p50}ms, p95=${stats.p95}ms, p99=${stats.p99}ms, max=${stats.max}ms`);

  return {
    name,
    concurrencyCount,
    totalTimeMs,
    throughputReqSec: +throughput,
    errorCount: errors.length,
    errorRatePct: +errorRate,
    stats,
    results
  };
}

(async () => {
  console.log('=== SUITE 2: HIGH CONCURRENCY STRESS TESTING ===');

  const suiteResults = [];

  // 1. Read appointments concurrently (100 parallel requests)
  const r1 = await runConcurrentBatch('GET /home/todayappointments', () => {
    return makeRequest('/home/todayappointments');
  }, 100);
  suiteResults.push(r1);

  // 2. Read calendar events concurrently (100 parallel requests)
  const r2 = await runConcurrentBatch('GET /calendar/getdiaryevents', () => {
    return makeRequest('/calendar/getdiaryevents');
  }, 100);
  suiteResults.push(r2);

  // 3. Search patients concurrently (100 parallel requests)
  const r3 = await runConcurrentBatch('GET /home/patientsearch?term=Yalini', () => {
    return makeRequest('/home/patientsearch?term=Yalini');
  }, 100);
  suiteResults.push(r3);

  // 4. Concurrent Patient Check-ins (50 concurrent requests for same patient to test race conditions)
  const r4 = await runConcurrentBatch('POST /home/patientcheckin (Race Condition Test)', (i) => {
    return makeRequest(`/home/patientcheckin?patientID=2223997&userID=17472`);
  }, 50);
  suiteResults.push(r4);

  // Check how many check-ins succeeded vs failed
  const checkinSuccesses = r4.results.filter(r => r.data && r.data.includes('True')).length;
  const checkinDuplicatesBlocked = r4.results.filter(r => r.data && r.data.includes('False')).length;
  console.log(`  [RACE CONDITION CHECK] Patient Check-in: ${checkinSuccesses} Allowed, ${checkinDuplicatesBlocked} Blocked as Duplicates`);

  // 5. Concurrent Patient Creation (50 simultaneous quick adds)
  const r5 = await runConcurrentBatch('POST /home/quickaddpatient (50 Concurrent Intake)', (i) => {
    return makeRequest('/home/quickaddpatient', 'POST', {
      FirstName: `StressTest${i}`,
      LastName: `Patient${i}`,
      CellPhone: `99999000${String(i).padStart(2, '0')}`,
      Gender: '1'
    });
  }, 50);
  suiteResults.push(r5);

  // Check for ID and FileNumber uniqueness across concurrent additions
  const returnedIds = r5.results.map(r => r.data ? r.data.trim().replace(/^"|"$/g, '') : null);
  const uniqueIds = new Set(returnedIds);
  console.log(`  [ID COLLISION CHECK] Generated ${returnedIds.length} IDs; Unique IDs: ${uniqueIds.size}`);
  const hasIdCollision = uniqueIds.size < returnedIds.length;
  if (hasIdCollision) {
    console.log(`  [DEFECT DETECTED] High concurrency generated duplicate patient IDs! ${returnedIds.length - uniqueIds.size} collisions!`);
  }

  // 6. Concurrent Appointment Booking (50 simultaneous calendar event saves)
  const r6 = await runConcurrentBatch('POST /calendar/saveevent (50 Concurrent Bookings)', (i) => {
    return makeRequest('/calendar/saveevent', 'POST', {
      Title: `Mr.  Ramkumar S`,
      UserID: '17472',
      Location: '1395',
      NewEventDate: '24/10/2026',
      NewEventTime: `${String(9 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')} AM`,
      NewEventDuration: '15',
      Treatment: `Stress Test Consultation #${i}`
    });
  }, 50);
  suiteResults.push(r6);

  // 7. High-concurrency Patient Detail with Full Partials (50 parallel reads)
  const r7 = await runConcurrentBatch('GET /patient/detail?patientid=2223997 (50 parallel reads)', () => {
    return makeRequest('/patient/detail?patientid=2223997');
  }, 50);
  suiteResults.push(r7);

  // 8. High-concurrency Dental Consultation (50 parallel reads)
  const r8 = await runConcurrentBatch('GET /dental/consultation?patientid=2223997 (50 parallel reads)', () => {
    return makeRequest('/dental/consultation?patientid=2223997');
  }, 50);
  suiteResults.push(r8);

  const fs = require('fs');
  // Strip raw response data for summary saving
  const summary = suiteResults.map(s => ({
    name: s.name,
    concurrencyCount: s.concurrencyCount,
    totalTimeMs: s.totalTimeMs,
    throughputReqSec: s.throughputReqSec,
    errorCount: s.errorCount,
    errorRatePct: s.errorRatePct,
    stats: s.stats
  }));
  fs.writeFileSync(__dirname + '/suite2_concurrency_summary.json', JSON.stringify({ summary, hasIdCollision, returnedIdsCount: returnedIds.length, uniqueIdsCount: uniqueIds.size }, null, 2));
  console.log('\nConcurrency stress test finished successfully. Summary saved.');
})();
