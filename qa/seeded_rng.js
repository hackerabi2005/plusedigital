/**
 * Deterministic PRNG (Mulberry32) + South Indian Clinic Data Generator
 * + Section 3.3 Hostile / Boundary Input Classes.
 *
 * Seeded by RUN_SEED (default 205663609) & RUN_TAG (default 'jzj6c').
 * Uses Node crypto.randomBytes ONLY for in-memory random test passwords.
 */
const crypto = require('crypto');

const DEFAULT_RUN_SEED = 205663609;

function createRng(seed = Number(process.env.RUN_SEED || DEFAULT_RUN_SEED)) {
  const initialSeed = Number.isFinite(Number(seed)) ? (Number(seed) >>> 0) : DEFAULT_RUN_SEED;
  let state = initialSeed || DEFAULT_RUN_SEED;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min, max) {
    if (max < min) [min, max] = [max, min];
    return Math.floor(next() * (max - min + 1)) + min;
  }

  function pick(arr) {
    if (!arr || !arr.length) return undefined;
    return arr[int(0, arr.length - 1)];
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function bool(prob = 0.5) {
    return next() < prob;
  }

  function phone(prefix = '98') {
    let s = String(prefix || '98');
    while (s.length < 10) s += String(int(0, 9));
    return s.slice(0, 10);
  }

  function money(min, max, allowPaise = true) {
    const raw = min + next() * (max - min);
    return allowPaise ? Math.round(raw * 100) / 100 : Math.round(raw);
  }

  function randomPassword(length = 20) {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const syms = '!@#$%^&*';
    const all = upper + lower + digits + syms;
    const len = Math.max(16, Math.min(24, length));
    const bytes = crypto.randomBytes(len);
    const chars = [
      upper[bytes[0] % upper.length],
      lower[bytes[1] % lower.length],
      digits[bytes[2] % digits.length],
      syms[bytes[3] % syms.length]
    ];
    for (let i = 4; i < len; i++) {
      chars.push(all[bytes[i] % all.length]);
    }
    return shuffle(chars).join('');
  }

  return {
    seed: initialSeed,
    next,
    int,
    pick,
    shuffle,
    bool,
    phone,
    money,
    randomPassword
  };
}

const FIRST_NAMES = [
  'Karthikeyan', 'Meenakshi', 'Sundar', 'Lakshmi', 'Vignesh', 'Priyadharshini',
  'Senthil', 'Anitha', 'Prakash', 'Divya', 'Saravanan', 'Kavya',
  'Balaji', 'Nandhini', 'Murugan', 'Revathi', 'Dinesh', 'Shruthi',
  'Raghav', 'Janani', 'Deepak', 'Aishwarya', 'Harish', 'Swathi',
  'Aravind', 'Keerthana', 'Sivakumar', 'Bhavani', 'Manikandan', 'Vaishnavi'
];

const LAST_NAMES = [
  'Subramanian', 'Natarajan', 'Krishnamurthy', 'Venkatesh', 'Ranganathan',
  'Balasubramanian', 'Sundaram', 'Pillai', 'Gounder', 'Chettiar', 'Iyer',
  'Menon', 'Nair', 'Reddy', 'Gowda', 'Kulkarni', 'Rajagopal', 'Anandan'
];

const SOUTH_INDIAN_LOCALITIES = [
  { city: 'Coimbatore', area: 'RS Puram', state: 'Tamil Nadu', pin: '641002' },
  { city: 'Coimbatore', area: 'Peelamedu', state: 'Tamil Nadu', pin: '641004' },
  { city: 'Coimbatore', area: 'Gandhipuram', state: 'Tamil Nadu', pin: '641012' },
  { city: 'Coimbatore', area: 'Saibaba Colony', state: 'Tamil Nadu', pin: '641011' },
  { city: 'Coimbatore', area: 'Race Course', state: 'Tamil Nadu', pin: '641018' },
  { city: 'Chennai', area: 'Adyar', state: 'Tamil Nadu', pin: '600020' },
  { city: 'Madurai', area: 'Anna Nagar', state: 'Tamil Nadu', pin: '625020' },
  { city: 'Kochi', area: 'Edappally', state: 'Kerala', pin: '682024' },
  { city: 'Bengaluru', area: 'Indiranagar', state: 'Karnataka', pin: '560038' },
  { city: 'Hyderabad', area: 'Jubilee Hills', state: 'Telangana', pin: '500033' }
];

const ALLERGIES_POOL = ['', '', '', 'Penicillin', 'Amoxicillin', 'Sulfa', 'NSAID / Ibuprofen', 'Latex', 'Lidocaine'];
const MEDICAL_HISTORY_POOL = ['', '', '', 'Type 2 Diabetes', 'Hypertension', 'Diabetes, Warfarin', 'Asthma', 'Bleeding disorder', 'Pregnancy (2nd trimester)'];

const TREATMENTS = [
  'Root Canal Treatment', 'Dental Scaling & Polishing', 'Composite Filling',
  'Crown Preparation', 'Tooth Extraction', 'Orthodontic Checkup',
  'Implant Consultation', 'Pediatric Fluoride Varnish', 'Zirconia Crown Cementation',
  'Wisdom Tooth Impaction Surgery'
];

const SLOTS = [
  '09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '02:00 PM', '02:30 PM', '03:00 PM', '03:30 PM',
  '04:00 PM', '04:30 PM', '05:00 PM', '05:30 PM', '06:00 PM', '06:30 PM',
  '07:00 PM', '07:30 PM', '08:00 PM', '08:30 PM'
];

/**
 * Section 3.3 Hostile & Boundary Input Classes.
 * Separated into safe multilingual/boundary inputs vs local-only security payloads.
 */
const BOUNDARY_CLASSES = {
  names: {
    tamil: ['கார்த்திகேயன் சுப்பிரமணியன்', 'மீனாட்சி சுந்தரம்', 'ஸ்ரீதர் பாலசுப்பிரமணியன்'],
    hindi: ['राजेश कुमार शर्मा', 'प्रिया पटेल'],
    malayalam: ['അനന്തകൃഷ്ണൻ നായർ', 'ലക്ഷ്മി മേനോൻ'],
    telugu: ['వెంకటేశ్వర రావు', 'సాయి లక్ష్మి'],
    kannada: ['ಸಿದ್ಧಾರ್ಥ್ ಗೌಡ', 'ಅನುಷಾ ರಾವ್'],
    arabicRtl: ['محمد العتيبي', 'فاطمة الزهراء \u202Eدكتور\u202C'],
    cjk: ['田中太郎', '김민수', '王伟'],
    emoji: ['Anitha 😊🦷', 'Dr. Karthik 🌟🏥', 'Baby Aarav 👶✨'],
    zwc: ['Senthil\u200BKumar', 'Divya\u200C\u200DNair', '\uFEFFRaghav'],
    combining: ['Jose\u0301 De\u0302vi\u0323', 'A\u0300\u0301\u0302\u0303\u0308nitha', 'க்ஷ\u0BCDரீ'],
    punctuationSafe: ["O'Brien-Natarajan", 'Dr. S. K. Iyer (Sr.)', 'M/s Sri Murugan & Sons'],
    whitespaceEdge: ['   Karthik   ', 'Priya\tLakshmi', '  ']
  },
  phones: {
    valid10Digit: ['9842212345', '9443056789', '8056123456', '7358901234'],
    plus91: ['+919842212345', '+91 98422 12345', '+91-94430-56789'],
    leadingZero: ['09842212345', '04222541234', '0422-2541234'],
    spaced: ['98422 12345', '9842 212 345'],
    invalidBoundary: ['', '12345', '0000000000', '984221234567890', 'abc-def-ghij', '+91']
  },
  money: {
    paise: [0.01, 0.05, 0.5, 12.34, 99.95, 1499.99],
    subPaisaBoundary: [0.001, 0.004, 100.005],
    lakh: [100000, 125000.5, 250000.75, 999999.99],
    crore: [10000000, 12345678.9, 50000000],
    zeroAndNegative: [0, -0.01, -100, -100000],
    nonNumericStrings: ['', 'NaN', 'Infinity', '-Infinity', '1,00,000.50', '₹500', 'abc']
  },
  dates: {
    leapValid: ['29/02/2024', '29/02/2028', '29/02/2032'],
    leapInvalid: ['29/02/2025', '29/02/2026', '29/02/1900', '29/02/2100'],
    monthEndValid: ['31/01/2026', '28/02/2026', '31/03/2026', '30/04/2026', '31/12/2026'],
    monthEndInvalid: ['31/02/2026', '31/04/2026', '31/06/2026', '32/01/2026', '00/01/2026', '15/13/2026'],
    istMidnightBoundary: [
      { label: '00:01 IST (prev day 18:31 UTC)', isoUtc: '2026-12-11T18:31:00.000Z', expectedIstDmy: '12/12/2026' },
      { label: '05:29 IST (prev day 23:59 UTC)', isoUtc: '2026-12-11T23:59:00.000Z', expectedIstDmy: '12/12/2026' },
      { label: '23:59 IST (18:29 UTC)', isoUtc: '2026-12-12T18:29:00.000Z', expectedIstDmy: '12/12/2026' },
      { label: 'Year-end 23:59 IST', isoUtc: '2026-12-31T18:29:00.000Z', expectedIstDmy: '31/12/2026' }
    ],
    rangeBoundary: ['01/01/2020', '31/12/2035', '01/01/1900', '01/01/2099']
  },
  counts: {
    valid: [0, 1, 2, 10, 50, 250],
    boundary: [-1, 1.5, 999999, Number.MAX_SAFE_INTEGER, NaN]
  },
  longText: {
    len256: 'கார்த்திக் '.repeat(26).slice(0, 256),
    len1024: 'Root canal follow-up & scaling notes — RS Puram clinic. '.repeat(20).slice(0, 1024),
    len4096: 'Patient reports sensitivity on lower right molar #46; advised OPG & warm saline rinse. '.repeat(50).slice(0, 4096),
    overCap20k: 'LONG_NOTE_OVERFLOW_'.repeat(1100),
    multiline: 'Line 1: Chief complaint — toothache\nLine 2: Allergies: Penicillin\tSeverity: High\r\nLine 3: தமிழ் குறிப்பு'
  },
  // Local-only hostile security vectors (never run against live unless explicitly intended)
  localSecurityPayloads: {
    xss: ['<script>window.__xss=1</script>', '<img src=x onerror=alert(1)>', '" onmouseover="alert(1)"'],
    sqli: ["' OR '1'='1", "'; DROP TABLE patients; --", '1 UNION SELECT null,null--'],
    csvFormula: ['=CMD|"/C calc"!A0', '+1+1', '-1+1', '@SUM(1+1)', '\t=1+1', '\r=1+1'],
    scriptUrls: ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)'],
    templateAndPath: ['{{7*7}}', '${7*7}', '../../etc/passwd', 'note<script>.pdf']
  }
};

function generateSouthIndianPatient(rng, idx = 1, branches = [{ id: 'loc-1', name: 'RS Puram' }]) {
  const first = rng.pick(FIRST_NAMES);
  const last = rng.pick(LAST_NAMES);
  const gender = rng.bool(0.5) ? '2' : '1';
  const title = gender === '2' ? (rng.bool(0.6) ? 'Ms.' : 'Mrs.') : 'Mr.';
  const loc = rng.pick(SOUTH_INDIAN_LOCALITIES);
  const br = branches[idx % branches.length] || { id: 'loc-1', name: 'RS Puram' };
  const prefix = rng.pick(['98', '94', '97', '99', '90', '80', '73']);
  return {
    title,
    firstName: first,
    lastName: last,
    fullName: `${first} ${last}`,
    gender,
    mobile: rng.phone(prefix),
    age: String(rng.int(5, 78)),
    city: loc.city,
    address: `${rng.int(1, 240)}, ${loc.area}, ${loc.city} - ${loc.pin}`,
    state: loc.state,
    locationId: br.id,
    locationName: br.name,
    allergies: rng.pick(ALLERGIES_POOL),
    medicalHistory: rng.pick(MEDICAL_HISTORY_POOL)
  };
}

function getAllBoundaryNames() {
  const { names } = BOUNDARY_CLASSES;
  return [
    ...names.tamil,
    ...names.hindi,
    ...names.malayalam,
    ...names.telugu,
    ...names.kannada,
    ...names.arabicRtl,
    ...names.cjk,
    ...names.emoji,
    ...names.zwc,
    ...names.combining,
    ...names.punctuationSafe
  ];
}

function buildSyntheticBackupState(rng, baseState = {}, count = 210) {
  const patients = [];
  const appointments = [];
  const patientBills = {};
  const branches = (baseState.locationsList && baseState.locationsList.length)
    ? baseState.locationsList.map(l => ({ id: l.id, name: l.name }))
    : [{ id: 'loc-1', name: 'RS Puram' }, { id: 'loc-2', name: 'Peelamedu' }];

  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const pad2 = n => String(n).padStart(2, '0');
  const fmtDmy = (d) => `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  const todayDmy = fmtDmy(ist);
  const doctorName = baseState.doctor?.name || 'Dr. QA Volume';
  const doctorId = baseState.doctor?.userId || '';

  for (let i = 1; i <= count; i++) {
    const id = String(3000000 + i);
    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    const fullName = `Vol${i} ${first} ${last}`;
    const br = branches[i % branches.length];
    const active = i % 15 !== 0;
    const mobile = `97${String(10000000 + i).slice(-8)}`;
    patients.push({
      id,
      fileNumber: `VOL-${String(i).padStart(4, '0')}`,
      title: i % 2 === 0 ? 'Ms.' : 'Mr.',
      firstName: `Vol${i} ${first}`,
      lastName: last,
      fullName,
      gender: i % 2 === 0 ? '2' : '1',
      mobile,
      age: String(rng.int(6, 76)),
      locationId: br.id,
      locationName: br.name,
      addedDate: todayDmy,
      active,
      allergies: i % 7 === 0 ? 'Penicillin' : '',
      medicalHistory: i % 11 === 0 ? 'Diabetes, Warfarin' : ''
    });

    const numAppts = i % 2 === 0 ? 2 : 1;
    for (let a = 0; a < numAppts; a++) {
      const offset = a === 0 ? rng.int(-10, 7) : rng.int(1, 14);
      const dt = new Date(ist.getTime() + offset * 86400000);
      const apptId = String(4000000 + i * 10 + a);
      const slot = SLOTS[(i + a * 3) % SLOTS.length];
      let status = 'Confirmed';
      if (offset < 0) status = a % 3 === 0 ? 'Completed' : (a % 3 === 1 ? 'Cancelled' : 'No-Show');
      appointments.push({
        id: apptId,
        patientId: id,
        title: fullName,
        mobile,
        doctorId,
        doctorName,
        locationId: br.id,
        locationName: br.name,
        date: fmtDmy(dt),
        time: slot,
        duration: 30,
        status,
        treatment: rng.pick(TREATMENTS),
        consultationCode: 'dental'
      });
    }

    const billId = `VOL-INV-${i}`;
    const amount = rng.money(250, 15000, true);
    const isVoided = i % 20 === 0;
    const paid = isVoided ? 0 : (i % 3 === 0 ? amount : Math.round(amount * 0.5 * 100) / 100);
    const balance = isVoided ? 0 : Math.round((amount - paid) * 100) / 100;
    const status = isVoided ? 'Voided' : (balance === 0 ? 'Paid' : 'Partial');
    patientBills[id] = [{
      id: billId,
      billNo: `VOL-${String(i).padStart(4, '0')}`,
      date: todayDmy,
      title: rng.pick(TREATMENTS),
      description: rng.pick(TREATMENTS),
      amount,
      paid,
      balance,
      mode: isVoided ? 'Voided' : rng.pick(['Cash', 'UPI', 'Card']),
      notes: isVoided ? 'Synthetic volume void' : 'Volume synthetic invoice',
      invoiceType: 'op',
      status
    }];
  }

  return {
    ...baseState,
    patients,
    appointments,
    checkins: [],
    patientBills
  };
}

module.exports = {
  DEFAULT_RUN_SEED,
  createRng,
  FIRST_NAMES,
  LAST_NAMES,
  SOUTH_INDIAN_LOCALITIES,
  ALLERGIES_POOL,
  MEDICAL_HISTORY_POOL,
  TREATMENTS,
  SLOTS,
  BOUNDARY_CLASSES,
  generateSouthIndianPatient,
  getAllBoundaryNames,
  buildSyntheticBackupState
};
