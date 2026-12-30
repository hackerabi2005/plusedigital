/* ui/flows/rx-india-data.js — Indian dental drug catalog, pediatric mg/kg helper, 9-language Rx/post-op translations, SOAP macros, multi-visit stage templates & expanded drug safety engine */

var INDIA_DRUGS = [
  // Antibiotics
  { key: 'amoxicillin_500', name: 'Cap. Amoxicillin 500mg', generic: 'Amoxicillin Trihydrate', form: 'Capsule', strength: '500mg', classTags: ['penicillin', 'antibiotic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'amoxicillin', notes: 'Common brand: Mox / Novamox' },
  { key: 'amoxicillin_250', name: 'Cap. Amoxicillin 250mg', generic: 'Amoxicillin Trihydrate', form: 'Capsule', strength: '250mg', classTags: ['penicillin', 'antibiotic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'amoxicillin' },
  { key: 'amoxicillin_susp', name: 'Syr. Amoxicillin 125mg/5ml', generic: 'Amoxicillin Trihydrate', form: 'Syrup', strength: '125mg/5ml', classTags: ['penicillin', 'antibiotic', 'pediatric'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'amoxicillin', notes: 'Use weight-based mL dosing' },
  { key: 'amox_clav_625', name: 'Tab. Augmentin 625 Duo', generic: 'Amoxicillin 500mg + Clavulanic Acid 125mg', form: 'Tablet', strength: '625mg', classTags: ['penicillin', 'beta_lactam', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'amox_clav' },
  { key: 'moxikind_cv_625', name: 'Tab. Moxikind-CV 625', generic: 'Amoxicillin 500mg + Clavulanic Acid 125mg', form: 'Tablet', strength: '625mg', classTags: ['penicillin', 'beta_lactam', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'amox_clav' },
  { key: 'clavam_625', name: 'Tab. Clavam 625', generic: 'Amoxicillin 500mg + Clavulanic Acid 125mg', form: 'Tablet', strength: '625mg', classTags: ['penicillin', 'beta_lactam', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'amox_clav' },
  { key: 'augmentin_susp', name: 'Syr. Augmentin Duo 228.5mg/5ml', generic: 'Amoxicillin 200mg + Clavulanic Acid 28.5mg / 5ml', form: 'Syrup', strength: '228.5mg/5ml', classTags: ['penicillin', 'beta_lactam', 'antibiotic', 'pediatric'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'amox_clav' },
  { key: 'metronidazole_400', name: 'Tab. Flagyl 400mg', generic: 'Metronidazole', form: 'Tablet', strength: '400mg', classTags: ['nitroimidazole', 'antibiotic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'metronidazole', notes: 'Avoid alcohol during therapy & 48h after' },
  { key: 'metrogyl_400', name: 'Tab. Metrogyl 400mg', generic: 'Metronidazole', form: 'Tablet', strength: '400mg', classTags: ['nitroimidazole', 'antibiotic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'metronidazole', notes: 'Avoid alcohol during therapy & 48h after' },
  { key: 'metronidazole_susp', name: 'Syr. Flagyl 200mg/5ml', generic: 'Metronidazole Benzoate', form: 'Syrup', strength: '200mg/5ml', classTags: ['nitroimidazole', 'antibiotic', 'pediatric'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'metronidazole' },
  { key: 'ornidazole_500', name: 'Tab. Ornida 500mg', generic: 'Ornidazole', form: 'Tablet', strength: '500mg', classTags: ['nitroimidazole', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5 },
  { key: 'tinidazole_500', name: 'Tab. Tiniba 500mg', generic: 'Tinidazole', form: 'Tablet', strength: '500mg', classTags: ['nitroimidazole', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'azithromycin_500', name: 'Tab. Azee 500mg', generic: 'Azithromycin', form: 'Tablet', strength: '500mg', classTags: ['macrolide', 'antibiotic'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 3, notes: 'Penicillin-allergy alternative' },
  { key: 'clindamycin_300', name: 'Cap. Dalacin C 300mg', generic: 'Clindamycin Hydrochloride', form: 'Capsule', strength: '300mg', classTags: ['lincosamide', 'antibiotic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, notes: 'Take with plenty of water; penicillin-allergy option' },
  { key: 'cefixime_200', name: 'Tab. Taxim-O 200mg', generic: 'Cefixime', form: 'Tablet', strength: '200mg', classTags: ['cephalosporin', 'beta_lactam', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'cefixime' },
  { key: 'cefixime_susp', name: 'Syr. Taxim-O 50mg/5ml', generic: 'Cefixime', form: 'Syrup', strength: '50mg/5ml', classTags: ['cephalosporin', 'beta_lactam', 'antibiotic', 'pediatric'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5, pedKey: 'cefixime' },
  { key: 'cephalexin_500', name: 'Cap. Phexin 500mg', generic: 'Cephalexin', form: 'Capsule', strength: '500mg', classTags: ['cephalosporin', 'beta_lactam', 'antibiotic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5 },
  { key: 'doxycycline_100', name: 'Cap. Doxy-1 L-DR 100mg', generic: 'Doxycycline Hyclate', form: 'Capsule', strength: '100mg', classTags: ['tetracycline', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5, notes: 'Space 2 hrs from milk/antacids/calcium' },
  { key: 'oflox_ornida', name: 'Tab. O2', generic: 'Ofloxacin 200mg + Ornidazole 500mg', form: 'Tablet', strength: '200/500mg', classTags: ['fluoroquinolone', 'nitroimidazole', 'antibiotic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 5 },

  // Analgesics & Anti-inflammatory
  { key: 'zerodol_sp', name: 'Tab. Zerodol-SP', generic: 'Aceclofenac 100mg + Paracetamol 325mg + Serratiopeptidase 15mg', form: 'Tablet', strength: '100/325/15mg', classTags: ['nsaid', 'paracetamol', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'zerodol_p', name: 'Tab. Zerodol-P', generic: 'Aceclofenac 100mg + Paracetamol 325mg', form: 'Tablet', strength: '100/325mg', classTags: ['nsaid', 'paracetamol', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'zerodol_100', name: 'Tab. Zerodol 100mg', generic: 'Aceclofenac', form: 'Tablet', strength: '100mg', classTags: ['nsaid', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'ibuprofen_400', name: 'Tab. Brufen 400mg', generic: 'Ibuprofen', form: 'Tablet', strength: '400mg', classTags: ['nsaid', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3, pedKey: 'ibuprofen' },
  { key: 'ibugesic_susp', name: 'Syr. Ibugesic Plus', generic: 'Ibuprofen 100mg + Paracetamol 162.5mg / 5ml', form: 'Syrup', strength: '100mg/5ml', classTags: ['nsaid', 'paracetamol', 'analgesic', 'pediatric'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3, pedKey: 'ibuprofen' },
  { key: 'ketorol_dt', name: 'Tab. Ketorol-DT 10mg', generic: 'Ketorolac Tromethamine', form: 'Dispersible Tablet', strength: '10mg', classTags: ['nsaid', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3, notes: 'Dissolve in half glass water; max 5 days' },
  { key: 'combiflam', name: 'Tab. Combiflam', generic: 'Ibuprofen 400mg + Paracetamol 325mg', form: 'Tablet', strength: '400/325mg', classTags: ['nsaid', 'paracetamol', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'diclofenac_50', name: 'Tab. Voveran 50mg', generic: 'Diclofenac Sodium', form: 'Tablet', strength: '50mg', classTags: ['nsaid', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'dolo_650', name: 'Tab. Dolo 650mg', generic: 'Paracetamol', form: 'Tablet', strength: '650mg', classTags: ['paracetamol', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3, pedKey: 'paracetamol' },
  { key: 'crocin_500', name: 'Tab. Crocin 500mg', generic: 'Paracetamol', form: 'Tablet', strength: '500mg', classTags: ['paracetamol', 'analgesic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 3, pedKey: 'paracetamol' },
  { key: 'calpol_susp', name: 'Syr. Calpol 250mg/5ml', generic: 'Paracetamol', form: 'Syrup', strength: '250mg/5ml', classTags: ['paracetamol', 'analgesic', 'pediatric'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3, pedKey: 'paracetamol' },
  { key: 'ultracet', name: 'Tab. Ultracet', generic: 'Tramadol 37.5mg + Paracetamol 325mg', form: 'Tablet', strength: '37.5/325mg', classTags: ['opioid', 'paracetamol', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3, notes: 'Short-term severe pain; may cause drowsiness' },
  { key: 'nucoxia_90', name: 'Tab. Nucoxia 90mg', generic: 'Etoricoxib', form: 'Tablet', strength: '90mg', classTags: ['nsaid', 'cox2', 'analgesic'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'meftal_forte', name: 'Tab. Meftal-Forte', generic: 'Mefenamic Acid 500mg + Paracetamol 325mg', form: 'Tablet', strength: '500/325mg', classTags: ['nsaid', 'paracetamol', 'analgesic'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'piroxicam_dt', name: 'Tab. Dolonex-DT 20mg', generic: 'Piroxicam', form: 'Dispersible Tablet', strength: '20mg', classTags: ['nsaid', 'analgesic'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'chymoral_forte', name: 'Tab. Chymoral Forte', generic: 'Trypsin + Chymotrypsin', form: 'Tablet', strength: '100000 AU', classTags: ['enzyme'], defaultDosage: '1-1-1', defaultFood: 'Before Food', defaultDays: 5, notes: 'Swallow whole 30 min before meals' },

  // Antacids / PPIs
  { key: 'pantocid_40', name: 'Tab. Pantocid 40mg', generic: 'Pantoprazole', form: 'Tablet', strength: '40mg', classTags: ['ppi', 'antacid'], defaultDosage: '1-0-0', defaultFood: 'Before Food', defaultDays: 5, notes: 'Take 30 min before breakfast' },
  { key: 'pan_d', name: 'Cap. Pan-D', generic: 'Pantoprazole 40mg + Domperidone 30mg', form: 'Capsule', strength: '40/30mg', classTags: ['ppi', 'antacid'], defaultDosage: '1-0-0', defaultFood: 'Before Food', defaultDays: 5 },
  { key: 'razo_20', name: 'Tab. Razo 20mg', generic: 'Rabeprazole Sodium', form: 'Tablet', strength: '20mg', classTags: ['ppi', 'antacid'], defaultDosage: '1-0-0', defaultFood: 'Before Food', defaultDays: 5 },
  { key: 'omee_20', name: 'Cap. Omez 20mg', generic: 'Omeprazole', form: 'Capsule', strength: '20mg', classTags: ['ppi', 'antacid'], defaultDosage: '1-0-0', defaultFood: 'Before Food', defaultDays: 5 },
  { key: 'famotidine_20', name: 'Tab. Famocid 20mg', generic: 'Famotidine', form: 'Tablet', strength: '20mg', classTags: ['h2ra', 'antacid'], defaultDosage: '1-0-1', defaultFood: 'Before Food', defaultDays: 5 },

  // Mouthwashes, Topicals & Preventive
  { key: 'hexidine_mw', name: 'Hexidine 0.2% Mouthwash', generic: 'Chlorhexidine Gluconate 0.2%', form: 'Mouthwash', strength: '0.2%', classTags: ['antiseptic', 'topical'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 7, notes: 'Rinse 10ml for 30s; do not dilute or swallow' },
  { key: 'hexigel', name: 'Hexigel Oral Gel', generic: 'Chlorhexidine Gluconate 1% w/w', form: 'Gel', strength: '1%', classTags: ['antiseptic', 'topical'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 7, notes: 'Apply gently to affected gums' },
  { key: 'betadine_gargle', name: 'Betadine 2% Gargle', generic: 'Povidone-Iodine 2%', form: 'Gargle', strength: '2%', classTags: ['antiseptic', 'topical'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5, notes: 'Dilute equal parts warm water & gargle' },
  { key: 'mucopain_gel', name: 'Mucopain Oral Gel', generic: 'Benzocaine 20%', form: 'Gel', strength: '20%', classTags: ['topical', 'anaesthetic'], defaultDosage: 'SOS', defaultFood: 'Before Food', defaultDays: 5, notes: 'Apply thinly over ulcer/sore spot' },
  { key: 'lignocaine_viscous', name: 'Xylocaine 2% Viscous', generic: 'Lignocaine Hydrochloride 2%', form: 'Solution', strength: '2%', classTags: ['lidocaine', 'topical', 'anaesthetic'], defaultDosage: 'SOS', defaultFood: 'Before Food', defaultDays: 3, notes: 'Swish briefly & spit; avoid eating until numbness settles' },
  { key: 'amefluor', name: 'Amefluor Toothpaste', generic: 'Amine Fluoride', form: 'Paste', strength: '1000 ppm F', classTags: ['fluoride', 'topical'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 30, notes: 'Spit out, do not rinse immediately' },
  { key: 'duraphat', name: 'Colgate Duraphat 5% Varnish', generic: 'Sodium Fluoride 5% w/w', form: 'Varnish', strength: '22600 ppm F', classTags: ['fluoride', 'topical'], defaultDosage: 'SOS', defaultFood: 'After Food', defaultDays: 1, notes: 'In-office application; soft diet for 4 hrs' },
  { key: 'shy_nm', name: 'Shy-NM Desensitizing Paste', generic: 'NovaMin + Potassium Nitrate', form: 'Paste', strength: '5%', classTags: ['topical'], defaultDosage: '1-0-1', defaultFood: 'After Food', defaultDays: 30 },

  // Steroids, Hemostatics, Antifungals, Antivirals & Supplements
  { key: 'wysolone_10', name: 'Tab. Wysolone 10mg', generic: 'Prednisolone', form: 'Tablet', strength: '10mg', classTags: ['steroid'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'dexamethasone_4', name: 'Tab. Decadron 4mg', generic: 'Dexamethasone', form: 'Tablet', strength: '4mg', classTags: ['steroid'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'medrol_4', name: 'Tab. Medrol 4mg', generic: 'Methylprednisolone', form: 'Tablet', strength: '4mg', classTags: ['steroid'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 3 },
  { key: 'pause_500', name: 'Tab. Pause 500mg', generic: 'Tranexamic Acid', form: 'Tablet', strength: '500mg', classTags: ['hemostatic'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 3, notes: 'Post-extraction bleeding control' },
  { key: 'shelcal_500', name: 'Tab. Shelcal 500mg', generic: 'Elemental Calcium 500mg + Vitamin D3', form: 'Tablet', strength: '500mg', classTags: ['calcium', 'supplement'], defaultDosage: '0-1-0', defaultFood: 'After Food', defaultDays: 30 },
  { key: 'becosules', name: 'Cap. Becosules Z', generic: 'Vitamin B-Complex + Vitamin C + Zinc', form: 'Capsule', strength: 'Standard', classTags: ['supplement'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 15 },
  { key: 'limcee_500', name: 'Tab. Limcee 500mg', generic: 'Vitamin C (Ascorbic Acid)', form: 'Chewable Tablet', strength: '500mg', classTags: ['supplement'], defaultDosage: '1-0-0', defaultFood: 'After Food', defaultDays: 15 },
  { key: 'candid_paint', name: 'Candid Mouth Paint', generic: 'Clotrimazole 1% w/v', form: 'Paint', strength: '1%', classTags: ['antifungal', 'topical'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 7, notes: 'Apply locally inside mouth after meals' },
  { key: 'acyclovir_400', name: 'Tab. Zovirax 400mg', generic: 'Acyclovir', form: 'Tablet', strength: '400mg', classTags: ['antiviral'], defaultDosage: '1-1-1', defaultFood: 'After Food', defaultDays: 5 }
];

var PEDIATRIC_DRUGS = {
  amoxicillin: {
    label: 'Amoxicillin Suspension',
    mgPerKgPerDose: 15,
    dosesPerDay: 3,
    frequency: 'Every 8 hours (1-1-1)',
    maxSingleDoseMg: 500,
    maxDailyMg: 1500,
    mgPer5Ml: 125,
    strengthLabel: '125 mg / 5 ml'
  },
  amox_clav: {
    label: 'Amoxicillin + Clavulanate Duo Suspension',
    mgPerKgPerDose: 15,
    dosesPerDay: 2,
    frequency: 'Every 12 hours (1-0-1)',
    maxSingleDoseMg: 500,
    maxDailyMg: 1000,
    mgPer5Ml: 200,
    strengthLabel: '228.5 mg / 5 ml (200 mg amox)'
  },
  ibuprofen: {
    label: 'Ibuprofen Suspension',
    mgPerKgPerDose: 10,
    dosesPerDay: 3,
    frequency: 'Every 8 hours after food (SOS/1-1-1)',
    maxSingleDoseMg: 400,
    maxDailyMg: 1200,
    mgPer5Ml: 100,
    strengthLabel: '100 mg / 5 ml'
  },
  paracetamol: {
    label: 'Paracetamol Suspension',
    mgPerKgPerDose: 15,
    dosesPerDay: 4,
    frequency: 'Every 6 hours (SOS / max 4 doses/day)',
    maxSingleDoseMg: 500,
    maxDailyMg: 2000,
    mgPer5Ml: 250,
    strengthLabel: '250 mg / 5 ml'
  },
  metronidazole: {
    label: 'Metronidazole Suspension',
    mgPerKgPerDose: 7.5,
    dosesPerDay: 3,
    frequency: 'Every 8 hours after food (1-1-1)',
    maxSingleDoseMg: 400,
    maxDailyMg: 1200,
    mgPer5Ml: 200,
    strengthLabel: '200 mg / 5 ml'
  },
  cefixime: {
    label: 'Cefixime Suspension',
    mgPerKgPerDose: 4,
    dosesPerDay: 2,
    frequency: 'Every 12 hours (1-0-1)',
    maxSingleDoseMg: 200,
    maxDailyMg: 400,
    mgPer5Ml: 50,
    strengthLabel: '50 mg / 5 ml'
  }
};

function resolvePediatricKey(raw) {
  var s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (PEDIATRIC_DRUGS[s]) return s;
  if (/augmentin|amox.*clav|clav|moxikind[- ]?cv/.test(s)) return 'amox_clav';
  if (/amox|novamox|cipmox|\bmox\b/.test(s)) return 'amoxicillin';
  if (/ibuprofen|brufen|ibugesic/.test(s)) return 'ibuprofen';
  if (/paracetamol|dolo|crocin|calpol/.test(s)) return 'paracetamol';
  if (/metronid|flagyl|metrogyl/.test(s)) return 'metronidazole';
  if (/cefix|taxim/.test(s)) return 'cefixime';
  return '';
}

function calcPediatricDose(drugKey, weightKg) {
  var key = resolvePediatricKey(drugKey);
  var spec = key ? PEDIATRIC_DRUGS[key] : null;
  var wt = Number(weightKg);
  if (!spec) return { ok: false, error: 'Pediatric rule unavailable for this medicine.' };
  if (!Number.isFinite(wt) || wt <= 0 || wt > 120) {
    return { ok: false, error: 'Enter a valid weight between 1 and 120 kg.' };
  }
  var rawMg = wt * spec.mgPerKgPerDose;
  var dailyCapPerDose = spec.maxDailyMg / spec.dosesPerDay;
  var capMg = Math.min(spec.maxSingleDoseMg, dailyCapPerDose);
  var capped = rawMg > capMg;
  var doseMg = Math.round(Math.min(rawMg, capMg) * 10) / 10;
  var perDoseMl = Math.round((doseMg / spec.mgPer5Ml) * 5 * 10) / 10;
  return {
    ok: true,
    drugKey: key,
    drug: spec.label,
    weightKg: wt,
    doseMg: doseMg,
    perDoseMl: perDoseMl,
    strengthLabel: spec.strengthLabel,
    frequency: spec.frequency,
    dosesPerDay: spec.dosesPerDay,
    maxDailyMg: spec.maxDailyMg,
    capped: capped,
    note: capped ? ('Capped at adult single dose (' + doseMg + ' mg)') : (spec.mgPerKgPerDose + ' mg/kg per dose')
  };
}

var LANGUAGES = {
  en: { label: 'English', nativeLabel: 'English', morning: 'Morning', afternoon: 'Afternoon', night: 'Night', sos: 'As needed (SOS)', afterFood: 'After Food', beforeFood: 'Before Food', emptyStomach: 'Empty Stomach', atNight: 'At Night', applyLocally: 'Apply locally', rinse: 'Rinse gently', days: 'days', tabs: 'tabs', totalQty: 'Total', take: 'Take', everyDay: 'daily' },
  ta: { label: 'Tamil', nativeLabel: 'தமிழ்', morning: 'காலை', afternoon: 'மதியம்', night: 'இரவு', sos: 'தேவைப்பட்டால் மட்டும்', afterFood: 'சாப்பாட்டிற்குப் பிறகு', beforeFood: 'சாப்பாட்டிற்கு முன்', emptyStomach: 'வெறும் வயிற்றில்', atNight: 'இரவு நேரத்தில்', applyLocally: 'வெளிப்புறமாகப் பூசவும்', rinse: 'மெதுவாக வாயைக் கொப்பளிக்கவும்', days: 'நாட்கள்', tabs: 'மாத்திரைகள்', totalQty: 'மொத்தம்', take: 'எடுத்துக்கொள்ளவும்', everyDay: 'தினமும்' },
  hi: { label: 'Hindi', nativeLabel: 'हिन्दी', morning: 'सुबह', afternoon: 'दोपहर', night: 'रात', sos: 'जरूरत पड़ने पर', afterFood: 'खाने के बाद', beforeFood: 'खाने से पहले', emptyStomach: 'खाली पेट', atNight: 'रात में', applyLocally: 'स्थानीय रूप से लगाएं', rinse: 'धीरे से कुल्ला करें', days: 'दिन', tabs: 'गोलियां', totalQty: 'कुल', take: 'लें', everyDay: 'रोज़ाना' },
  te: { label: 'Telugu', nativeLabel: 'తెలుగు', morning: 'ఉదయం', afternoon: 'మధ్యాహ్నం', night: 'రాత్రి', sos: 'అవసరమైనప్పుడు', afterFood: 'భోజనం తర్వాత', beforeFood: 'భోజనానికి ముందు', emptyStomach: 'ఖాళీ కడుపుతో', atNight: 'రాత్రి పూట', applyLocally: 'బాహ్యంగా రాసుకోండి', rinse: 'మెల్లగా పుక్కిలించండి', days: 'రోజులు', tabs: 'మాత్రలు', totalQty: 'మొత్తం', take: 'తీసుకోండి', everyDay: 'రోజువారీ' },
  kn: { label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', morning: 'ಬೆಳಿಗ್ಗೆ', afternoon: 'ಮಧ್ಯಾಹ್ನ', night: 'ರಾತ್ರಿ', sos: 'ಅಗತ್ಯವಿದ್ದಾಗ ಮಾತ್ರ', afterFood: 'ಊಟದ ನಂತರ', beforeFood: 'ಊಟಕ್ಕೆ ಮುಂಚೆ', emptyStomach: 'ಖಾಲಿ ಹೊಟ್ಟೆಯಲ್ಲಿ', atNight: 'ರಾತ್ರಿ ವೇಳೆ', applyLocally: 'ಬಾಧಿತ ಭಾಗಕ್ಕೆ ಹಚ್ಚಿ', rinse: 'ಮೃದುವಾಗಿ ಬಾಯಿ ಮುಕ್ಕಳಿಸಿ', days: 'ದಿನಗಳು', tabs: 'ಮಾತ್ರೆಗಳು', totalQty: 'ಒಟ್ಟು', take: 'ತೆಗೆದುಕೊಳ್ಳಿ', everyDay: 'ಪ್ರತಿದಿನ' },
  ml: { label: 'Malayalam', nativeLabel: 'മലയാളം', morning: 'രാവിലെ', afternoon: 'ഉച്ചയ്ക്ക്', night: 'രാത്രി', sos: 'ആവശ്യത്തിന് മാത്രം', afterFood: 'ഭക്ഷണത്തിന് ശേഷം', beforeFood: 'ഭക്ഷണത്തിന് മുമ്പ്', emptyStomach: 'വെറും വയറ്റിൽ', atNight: 'രാത്രിയിൽ', applyLocally: 'ഭാഗത്ത് പുരട്ടുക', rinse: 'മൃദുവായി വായ കഴുകുക', days: 'ദിവസം', tabs: 'ഗുളികകൾ', totalQty: 'ആകെ', take: 'കഴിക്കുക', everyDay: 'ദിവസവും' },
  mr: { label: 'Marathi', nativeLabel: 'मराठी', morning: 'सकाळी', afternoon: 'दुपारी', night: 'रात्री', sos: 'गरज असल्यास', afterFood: 'जेवणानंतर', beforeFood: 'जेवणापूर्वी', emptyStomach: 'रिकाम्या पोटी', atNight: 'रात्री', applyLocally: 'लावावे', rinse: 'हलके गुळण्या कराव्यात', days: 'दिवस', tabs: 'गोळ्या', totalQty: 'एकूण', take: 'घ्या', everyDay: 'दररोज' },
  gu: { label: 'Gujarati', nativeLabel: 'ગુજરાતી', morning: 'સવારે', afternoon: 'બપોરે', night: 'રાત્રે', sos: 'જરૂર પડે ત્યારે', afterFood: 'જમ્યા પછી', beforeFood: 'જમ્યા પહેલા', emptyStomach: 'ખાલી પેટે', atNight: 'રાત્રે', applyLocally: 'લગાવવું', rinse: 'હળવા કોગળા કરવા', days: 'દિવસ', tabs: 'ગોળીઓ', totalQty: 'કુલ', take: 'લો', everyDay: 'દરરોજ' },
  bn: { label: 'Bengali', nativeLabel: 'বাংলা', morning: 'সকালে', afternoon: 'দুপুরে', night: 'রাতে', sos: 'প্রয়োজনে', afterFood: 'খাবারের পর', beforeFood: 'খাবারের আগে', emptyStomach: 'খালি পেটে', atNight: 'রাতে', applyLocally: 'লাগান', rinse: 'হালকা কুলি করুন', days: 'দিন', tabs: 'ট্যাবলেট', totalQty: 'মোট', take: 'খান', everyDay: 'প্রতিদিন' }
};

function formatDosageTranslation(opts) {
  var cfg = opts || {};
  var lang = String(cfg.lang || 'en').toLowerCase();
  var dict = LANGUAGES[lang] || LANGUAGES.en;
  var doseStr = String(cfg.dosage || '').trim();
  var foodStr = String(cfg.food || '').trim().toLowerCase();
  var medStr = String(cfg.medicine || '').trim().toLowerCase();
  var durRaw = String(cfg.durationDays != null ? cfg.durationDays : (cfg.duration || '')).trim();
  var durNumMatch = durRaw.match(/\d+/);
  var durDays = durNumMatch ? parseInt(durNumMatch[0], 10) : 0;

  var parts = [];
  if (/sos|need|prn/i.test(doseStr)) {
    parts.push(dict.sos);
  } else {
    var man = doseStr.match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$/);
    if (man) {
      if (Number(man[1]) > 0) parts.push(dict.morning + ' ' + man[1]);
      if (Number(man[2]) > 0) parts.push(dict.afternoon + ' ' + man[2]);
      if (Number(man[3]) > 0) parts.push(dict.night + ' ' + man[3]);
    } else if (doseStr) {
      parts.push(doseStr);
    }
  }
  if (/mouthwash|gargle/.test(medStr)) parts.push(dict.rinse);
  else if (/gel|paint|varnish|paste|ointment/.test(medStr)) parts.push(dict.applyLocally);

  if (/empty/.test(foodStr)) parts.push(dict.emptyStomach);
  else if (/before/.test(foodStr)) parts.push(dict.beforeFood);
  else if (/night|bed/.test(foodStr)) parts.push(dict.atNight);
  else if (/after/.test(foodStr)) parts.push(dict.afterFood);

  if (durDays > 0) parts.push(durDays + ' ' + dict.days);
  return parts.join(' · ');
}

var POST_OP_GUIDES = {
  extraction: {
    en: {
      title: 'Tooth Extraction — Post-Care',
      items: [
        'Bite gently on the gauze pad for 30–45 minutes to stop bleeding.',
        'Do not spit, rinse forcefully, use straws, smoke, or drink alcohol for 24 hours.',
        'Eat cool, soft foods on the opposite side for 2–3 days; avoid hot or spicy foods.',
        'After 24 hours, rinse gently with warm salt water 2–3 times daily.',
        'Call the clinic immediately for heavy bleeding, worsening swelling after day 3, fever, or severe pain.'
      ]
    },
    ta: {
      title: 'பல் பிடுங்கிய பின் பராமரிப்பு',
      items: [
        'இரத்தப்போக்கு நிற்க காஸ் துணியை 30–45 நிமிடங்கள் மெதுவாகக் கடித்து வைத்திருக்கவும்.',
        '24 மணி நேரத்திற்குத் துப்பவோ, வேகமாகக் கொப்பளிக்கவோ, ஸ்ட்ரா பயன்படுத்தவோ, புகைப்பிடிக்கவோ வேண்டாம்.',
        '2–3 நாட்களுக்கு எதிர் பக்கத்தில் குளிர்ந்த, மென்மையான உணவுகளைச் சாப்பிடவும்; சூடான, காரமான உணவுகளைத் தவிர்க்கவும்.',
        '24 மணி நேரத்திற்குப் பிறகு தினமும் 2–3 முறை வெதுவெதுப்பான உப்பு நீரில் மெதுவாகக் கொப்பளிக்கவும்.',
        'அதிக இரத்தப்போக்கு, காய்ச்சல், கடுமையான வலி அல்லது வீக்கம் அதிகமானால் உடனடியாக மருத்துவமனையைத் தொடர்பு கொள்ளவும்.'
      ]
    },
    hi: {
      title: 'दाँत निकालने के बाद देखभाल',
      items: [
        'रक्तस्राव रोकने के लिए 30–45 मिनट तक गॉज़ पैड को धीरे से दबाकर रखें।',
        '24 घंटे तक थूकें नहीं, जोर से कुल्ला न करें, स्ट्रॉ, धूम्रपान या शराब से बचें।',
        '2–3 दिन तक दूसरी तरफ से ठंडा व नरम भोजन लें; गर्म व मसालेदार भोजन से बचें।',
        '24 घंटे बाद दिन में 2–3 बार गुनगुने नमक के पानी से हल्के कुल्ले करें।',
        'तेज रक्तस्राव, बुखार, असहनीय दर्द या 3 दिन बाद बढ़ती सूजन पर तुरंत क्लिनिक से संपर्क करें।'
      ]
    },
    te: {
      title: 'పన్ను తీసిన తర్వాత జాగ్రత్తలు',
      items: [
        'రక్తస్రావం ఆగడానికి 30–45 నిమిషాలు గాజ్ ప్యాడ్‌ను మెల్లగా కొరికి పట్టుకోండి.',
        '24 గంటల పాటు ఉమ్మివేయవద్దు, గట్టిగా పుక్కిలించవద్దు, స్ట్రా లేదా ధూమపానం వాడవద్దు.',
        '2–3 రోజులు మరొక వైపు చల్లని, మృదువైన ఆహారం తీసుకోండి; వేడి, కారం వద్దు.',
        '24 గంటల తర్వాత రోజుకు 2–3 సార్లు గోరువెచ్చని ఉప్పు నీటితో మెల్లగా పుక్కిలించండి.',
        'అధిక రక్తస్రావం, జ్వరం, తీవ్రమైన నొప్పి లేదా వాపు పెరిగితే వెంటనే క్లినిక్‌ను సంప్రదించండి.'
      ]
    },
    kn: {
      title: 'ಹಲ್ಲು ತೆಗೆದ ನಂತರದ ಆರೈಕೆ',
      items: [
        'ರಕ್ತಸ್ರಾವ ನಿಲ್ಲಲು 30–45 ನಿಮಿಷ ಗಾಜ್ ಪ್ಯಾಡ್‌ನ್ನು ಮೃದುವಾಗಿ ಕಚ್ಚಿ ಹಿಡಿಯಿರಿ.',
        '24 ಗಂಟೆಗಳವರೆಗೆ ಉಗುಳಬೇಡಿ, ಜೋರಾಗಿ ಮುಕ್ಕಳಿಸಬೇಡಿ, ಸ್ಟ್ರಾ ಅಥವಾ ಧೂಮಪಾನ ಬೇಡ.',
        '2–3 ದಿನಗಳ ಕಾಲ ವಿರುದ್ಧ ಬದಿಯಿಂದ ತಣ್ಣನೆಯ ಮೃದು ಆಹಾರ ಸೇವಿಸಿ; ಬಿಸಿ/ಖಾರ ತಪ್ಪಿಸಿ.',
        '24 ಗಂಟೆಯ ನಂತರ ದಿನಕ್ಕೆ 2–3 ಬಾರಿ ಬೆಚ್ಚಗಿನ ಉಪ್ಪು ನೀರಿನಿಂದ ಮೃದುವಾಗಿ ಮುಕ್ಕಳಿಸಿ.',
        'ಅಧಿಕ ರಕ್ತಸ್ರಾವ, ಜ್ವರ, ತೀವ್ರ ನೋವು ಅಥವಾ ಊತ ಹೆಚ್ಚಾದರೆ ತಕ್ಷಣ ಕ್ಲಿನಿಕ್‌ನ್ನು ಸಂಪರ್ಕಿಸಿ.'
      ]
    },
    ml: {
      title: 'പല്ല് പറിച്ച ശേഷമുള്ള പരിചരണം',
      items: [
        'രക്തസ്രാവം നിലയ്ക്കാൻ 30–45 മിനിറ്റ് ഗാസ് പാഡ് മൃദുവായി കടിച്ചു പിടിക്കുക.',
        '24 മണിക്കൂർ തുപ്പുകയോ ശക്തമായി കഴുകുകയോ സ്ട്രോ ഉപയോഗിക്കുകയോ പുകവലിക്കുകയോ ചെയ്യരുത്.',
        '2–3 ദിവസം മറുവശത്ത് തണുത്ത, മൃദുവായ ഭക്ഷണം കഴിക്കുക; ചൂടും എരിവും ഒഴിവാക്കുക.',
        '24 മണിക്കൂറിന് ശേഷം ദിവസം 2–3 തവണ ചെറുചൂടുള്ള ഉപ്പുവെള്ളത്തിൽ മൃദുവായി കഴുകുക.',
        'അമിത രക്തസ്രാവം, പനി, കഠിനമായ വേദന അല്ലെങ്കിൽ നീർക്കെട്ട് കൂടിയാൽ ഉടൻ ക്ലിനിക്കിൽ വിളിക്കുക.'
      ]
    },
    mr: {
      title: 'दात काढल्यानंतरची काळजी',
      items: [
        'रक्तस्त्राव थांबण्यासाठी ३०–४५ मिनिटे गॉझ पॅड हलके दाबून धरा.',
        '२४ तास थुंकू नका, जोरात गुळण्या करू नका, स्ट्रॉ व धूम्रपान टाळा.',
        '२–३ दिवस दुसऱ्या बाजूने थंड व मऊ अन्न घ्या; गरम व तिखट टाळा.',
        '२४ तासांनंतर दिवसातून २–३ वेळा कोमट मिठाच्या पाण्याने हलक्या गुळण्या करा.',
        'जास्त रक्तस्त्राव, ताप, तीव्र वेदना किंवा सूज वाढल्यास लगेच क्लिनिकशी संपर्क साधा.'
      ]
    },
    gu: {
      title: 'દાંત કઢાવ્યા પછીની સંભાળ',
      items: [
        'લોહી બંધ થાય તે માટે 30–45 મિનિટ ગૉઝ પેડ હળવેથી દબાવી રાખો.',
        '24 કલાક થૂંકશો નહીં, જોરથી કોગળા કરશો નહીં, સ્ટ્રો કે ધૂમ્રપાન ટાળો.',
        '2–3 દિવસ બીજી બાજુથી ઠંડો અને નરમ ખોરાક લો; ગરમ કે તીખું ટાળો.',
        '24 કલાક પછી દિવસમાં 2–3 વાર હૂંફાળા મીઠાના પાણીથી હળવા કોગળા કરો.',
        'વધુ લોહી, તાવ, તીવ્ર દુખાવો કે સોજો વધે તો તરત ક્લિનિકનો સંપર્ક કરો.'
      ]
    },
    bn: {
      title: 'দাঁত তোলার পর যত্ন',
      items: [
        'রক্তপাত বন্ধ করতে ৩০–৪৫ মিনিট গজ প্যাড আলতো করে কামড়ে ধরুন।',
        '২৪ ঘণ্টা থুতু ফেলবেন না, জোরে কুলি করবেন না, স্ট্র বা ধূমপান এড়িয়ে চলুন।',
        '২–৩ দিন অন্য পাশে ঠান্ডা ও নরম খাবার খান; গরম ও ঝাল এড়িয়ে চলুন।',
        '২৪ ঘণ্টা পর দিনে ২–৩ বার হালকা গরম লবণ পানিতে আস্তে কুলি করুন।',
        'অতিরিক্ত রক্তপাত, জ্বর, তীব্র ব্যথা বা ফোলা বাড়লে অবিলম্বে ক্লিনিকে যোগাযোগ করুন।'
      ]
    }
  },
  rct: {
    en: {
      title: 'Root Canal Treatment (RCT) — Post-Care',
      items: [
        'Avoid chewing or hot drinks until numbness wears off completely.',
        'Do not chew hard, crunchy, or sticky foods on that side until the final crown is fitted.',
        'Brush gently twice daily and take prescribed medicines on time.',
        'Mild biting soreness for 2–3 days is normal; call for severe pain, swelling, or a loose filling.'
      ]
    },
    ta: {
      title: 'ரூட் கனால் சிகிச்சைக்குப் பின் பராமரிப்பு',
      items: [
        'மரத்துப்போன உணர்வு முழுவதுமாக மறையும் வரை சாப்பிடவோ சூடான பானம் குடிக்கவோ வேண்டாம்.',
        'நிரந்தர கிரவுன் பொருத்தும் வரை அந்தப் பக்கத்தில் கடினமான, ஒட்டும் உணவுகளை மென்று சாப்பிட வேண்டாம்.',
        'தினமும் இருமுறை மெதுவாகப் பல் துலக்கி, மருந்துகளை சரியான நேரத்திற்கு எடுத்துக்கொள்ளவும்.',
        '2–3 நாட்கள் லேசான வலி சாதாரணம்; கடும் வலி, வீக்கம் அல்லது தற்காலிக அடைப்பு தளர்ந்தால் அழைக்கவும்.'
      ]
    },
    hi: {
      title: 'रूट कैनाल (RCT) के बाद देखभाल',
      items: [
        'सुन्नपन पूरी तरह उतरने तक कुछ न चबाएं और न ही गर्म पेय लें।',
        'फाइनल क्राउन लगने तक उस दाँत पर सख्त या चिपचिपा भोजन न चबाएं।',
        'दिन में दो बार धीरे से ब्रश करें और दी गई दवाएं समय पर लें।',
        '2–3 दिन हल्का दर्द सामान्य है; तेज दर्द, सूजन या भराव ढीला होने पर संपर्क करें।'
      ]
    },
    te: {
      title: 'రూట్ కెనాల్ (RCT) తర్వాత జాగ్రత్తలు',
      items: [
        'మత్తు పూర్తిగా తగ్గే వరకు నమలకండి లేదా వేడి పానీయాలు తీసుకోకండి.',
        'శాశ్వత క్రౌన్ పెట్టే వరకు ఆ వైపు గట్టి లేదా అంటుకునే ఆహారం తినకండి.',
        'రోజుకు రెండుసార్లు మెల్లగా బ్రష్ చేసి, మందులను సమయానికి వేసుకోండి.',
        '2–3 రోజులు స్వల్ప నొప్పి సాధారణం; తీవ్రమైన నొప్పి లేదా వాపు ఉంటే క్లినిక్‌ను సంప్రదించండి.'
      ]
    },
    kn: {
      title: 'ರೂಟ್ ಕೆನಾಲ್ (RCT) ನಂತರದ ಆರೈಕೆ',
      items: [
        'ಮರವಿಕೆ ಸಂಪೂರ್ಣ ಹೋಗುವವರೆಗೆ ಅಗಿಯಬೇಡಿ ಅಥವಾ ಬಿಸಿ ಪಾನೀಯ ಕುಡಿಯಬೇಡಿ.',
        'ಶಾಶ್ವತ ಕ್ರೌನ್ ಹಾಕುವವರೆಗೆ ಆ ಬದಿಯಲ್ಲಿ ಗಟ್ಟಿ ಅಥವಾ ಅಂಟಿಕೊಳ್ಳುವ ಆಹಾರ ತಿನ್ನಬೇಡಿ.',
        'ದಿನಕ್ಕೆ ಎರಡು ಬಾರಿ ಮೃದುವಾಗಿ ಬ್ರಷ್ ಮಾಡಿ, ಔಷಧಗಳನ್ನು ಸರಿಯಾದ ಸಮಯಕ್ಕೆ ತೆಗೆದುಕೊಳ್ಳಿ.',
        '2–3 ದಿನ ಸಣ್ಣ ನೋವು ಸಹಜ; ತೀವ್ರ ನೋವು, ಊತ ಅಥವಾ ಫಿಲ್ಲಿಂಗ್ ಸಡಿಲವಾದರೆ ಸಂಪರ್ಕಿಸಿ.'
      ]
    },
    ml: {
      title: 'റൂട്ട് കനാൽ (RCT) ശേഷമുള്ള പരിചരണം',
      items: [
        'മരവിപ്പ് പൂർണ്ണമായും മാറുന്നതുവരെ ചവയ്ക്കുകയോ ചൂടുള്ള പാനീയങ്ങൾ കുടിക്കുകയോ ചെയ്യരുത്.',
        'സ്ഥിരമായ ക്രൗൺ വയ്ക്കുന്നതുവരെ ആ ഭാഗത്ത് കടുപ്പമുള്ളതോ ഒട്ടിപ്പിടിക്കുന്നതോ ആയ ഭക്ഷണം ഒഴിവാക്കുക.',
        'ദിവസവും രണ്ടുതവണ മൃദുവായി ബ്രഷ് ചെയ്ത്, മരുന്നുകൾ കൃത്യസമയത്ത് കഴിക്കുക.',
        '2–3 ദിവസം ചെറിയ വേദന സാധാരണമാണ്; കഠിന വേദനയോ നീർക്കെട്ടോ ഉണ്ടെങ്കിൽ വിളിക്കുക.'
      ]
    },
    mr: {
      title: 'रूट कॅनाल (RCT) नंतरची काळजी',
      items: [
        'बधिरपणा पूर्ण जाईपर्यंत काहीही चावू नका किंवा गरम पेय घेऊ नका.',
        'पक्की कॅप बसवेपर्यंत त्या बाजूने कडक किंवा चिकट पदार्थ खाऊ नका.',
        'दिवसातून दोनदा हळुवार ब्रश करा आणि दिलेली औषधे वेळेवर घ्या.',
        '२–३ दिवस सौम्य दुखणे सामान्य आहे; तीव्र वेदना किंवा सूज असल्यास संपर्क साधा.'
      ]
    },
    gu: {
      title: 'રૂટ કેનાલ (RCT) પછીની સંભાળ',
      items: [
        'જડપણું સંપૂર્ણ ઉતરે ત્યાં સુધી ચાવવું કે ગરમ પીવું નહીં.',
        'પાકું ક્રાઉન બેસે ત્યાં સુધી તે બાજુ કઠણ કે ચીકણો ખોરાક ન ખાવો.',
        'દિવસમાં બે વાર હળવેથી બ્રશ કરો અને દવા સમયસર લો.',
        '2–3 દિવસ હળવો દુખાવો સામાન્ય છે; તીવ્ર દુખાવો કે સોજો હોય તો ક્લિનિકનો સંપર્ક કરો.'
      ]
    },
    bn: {
      title: 'রুট ক্যানাল (RCT) পর যত্ন',
      items: [
        'অবশ ভাব পুরোপুরি না কাটা পর্যন্ত চিবোবেন না বা গরম পানীয় খাবেন না।',
        'স্থায়ী ক্রাউন বসানো পর্যন্ত ওই পাশে শক্ত বা আঠালো খাবার খাবেন না।',
        'দিনে দুবার আলতোভাবে ব্রাশ করুন এবং ওষুধ সময়মতো খান।',
        '২–৩ দিন হালকা ব্যথা স্বাভাবিক; তীব্র ব্যথা বা ফোলা হলে ক্লিনিকে জানান।'
      ]
    }
  },
  scaling: {
    en: {
      title: 'Scaling & Cleaning — Post-Care',
      items: [
        'Mild gum soreness or brief cold sensitivity is normal for 1–2 days.',
        'Avoid very hot, icy, acidic, or staining foods/drinks for the rest of today.',
        'Brush gently twice daily with a soft brush and rinse with warm salt water if sore.',
        'Schedule routine cleaning every 6 months; call if bleeding lasts past 3 days.'
      ]
    },
    ta: {
      title: 'பல் சுத்தம் செய்த பின் பராமரிப்பு',
      items: [
        '1–2 நாட்களுக்கு ஈறுகளில் லேசான வலி அல்லது குளிர் கூச்சம் சாதாரணம்.',
        'இன்று மிகவும் சூடான, குளிர்ந்த, புளிப்பான அல்லது கறை பிடிக்கும் உணவுகளைத் தவிர்க்கவும்.',
        'மென்மையான பிரஷ் கொண்டு தினமும் இருமுறை துலக்கி, வலி இருந்தால் உப்பு நீரில் கொப்பளிக்கவும்.',
        '6 மாதங்களுக்கு ஒருமுறை சுத்தம் செய்யவும்; 3 நாட்களுக்கு மேல் இரத்தம் வந்தால் அழைக்கவும்.'
      ]
    },
    hi: {
      title: 'स्केलिंग और क्लीनिंग के बाद देखभाल',
      items: [
        '1–2 दिन मसूड़ों में हल्की तकलीफ या ठंडा लगने की संवेदनशीलता सामान्य है।',
        'आज बहुत गर्म, ठंडे, खट्टे या रंग छोड़ने वाले पेय/खाद्य पदार्थों से बचें।',
        'मुलायम ब्रश से दिन में दो बार ब्रश करें व जरूरत हो तो गुनगुने नमक पानी से कुल्ला करें।',
        'हर 6 महीने में नियमित सफाई कराएं; 3 दिन से अधिक रक्तस्राव होने पर संपर्क करें।'
      ]
    },
    te: {
      title: 'స్కేలింగ్ తర్వాత జాగ్రత్తలు',
      items: [
        '1–2 రోజులు చిగుళ్ళలో స్వల్ప నొప్పి లేదా చల్లటి సున్నితత్వం సాధారణం.',
        'ఈరోజు బాగా వేడి, చల్లని, పుల్లని లేదా రంగు అంటుకునే ఆహారాలు తీసుకోకండి.',
        'మృదువైన బ్రష్‌తో రోజుకు రెండుసార్లు బ్రష్ చేయండి; గోరువెచ్చని ఉప్పు నీటితో పుక్కిలించండి.',
        'ప్రతి 6 నెలలకు క్లీనింగ్ చేయించుకోండి; 3 రోజుల తర్వాత రక్తస్రావం ఉంటే కాల్ చేయండి.'
      ]
    },
    kn: {
      title: 'ಸ್ಕೇಲಿಂಗ್ ನಂತರದ ಆರೈಕೆ',
      items: [
        '1–2 ದಿನ ವಸಡಿನಲ್ಲಿ ಸಣ್ಣ ನೋವು ಅಥವಾ ತಂಪು ಸೂಕ್ಷ್ಮತೆ ಸಹಜ.',
        'ಇಂದು ಅತಿ ಬಿಸಿ, ತಣ್ಣನೆ, ಹುಳಿ ಅಥವಾ ಕಲೆ ಆಗುವ ಆಹಾರ/ಪಾನೀಯಗಳನ್ನು ತಪ್ಪಿಸಿ.',
        'ಮೃದು ಬ್ರಶ್‌ನಿಂದ ದಿನಕ್ಕೆ ಎರಡು ಬಾರಿ ಬ್ರಶ್ ಮಾಡಿ, ಬೆಚ್ಚಗಿನ ಉಪ್ಪು ನೀರಿನಿಂದ ಮುಕ್ಕಳಿಸಿ.',
        'ಪ್ರತಿ 6 ತಿಂಗಳಿಗೊಮ್ಮೆ ಸ್ವಚ್ಛತೆ ಮಾಡಿಸಿ; 3 ದಿನದ ನಂತರವೂ ರಕ್ತ ಬಂದರೆ ಸಂಪರ್ಕಿಸಿ.'
      ]
    },
    ml: {
      title: 'സ്കെയിലിംഗ് ശേഷമുള്ള പരിചരണം',
      items: [
        '1–2 ദിവസം മോണയിൽ ചെറിയ വേദനയോ തണുപ്പ് തട്ടുന്നതോ സാധാരണമാണ്.',
        'ഇന്ന് അമിത ചൂടുള്ളതോ തണുത്തതോ പുളിയുള്ളതോ ആയ ഭക്ഷണം ഒഴിവാക്കുക.',
        'മൃദുവായ ബ്രഷ് കൊണ്ട് രണ്ടുതവണ ബ്രഷ് ചെയ്യുക; വേദനയുണ്ടെങ്കിൽ ഉപ്പുവെള്ളത്തിൽ കഴുകുക.',
        '6 മാസം കൂടുമ്പോൾ ക്ലീനിംഗ് നടത്തുക; 3 ദിവസത്തിന് ശേഷവും രക്തം വന്നാൽ വിളിക്കുക.'
      ]
    },
    mr: {
      title: 'स्केलिंगनंतरची काळजी',
      items: [
        '१–२ दिवस हिरड्यांमध्ये सौम्य संवेदनशीलता किंवा थंड लागणे सामान्य आहे.',
        'आज खूप गरम, थंड, आंबट किंवा डाग पाडणारे पदार्थ टाळा.',
        'मऊ ब्रशने दिवसातून दोनदा ब्रश करा आणि गरज असल्यास कोमट मिठाच्या पाण्याने गुळण्या करा.',
        'दर ६ महिन्यांनी साफसफाई करा; ३ दिवसांपेक्षा जास्त रक्त आल्यास संपर्क साधा.'
      ]
    },
    gu: {
      title: 'સ્કેલિંગ પછીની સંભાળ',
      items: [
        '1–2 દિવસ પેઢાંમાં હળવો દુખાવો કે ઠંડું લાગવું સામાન્ય છે.',
        'આજે ખૂબ ગરમ, ઠંડો, ખાટો કે ડાઘ પડે તેવો ખોરાક ટાળો.',
        'નરમ બ્રશથી દિવસમાં બે વાર બ્રશ કરો અને હૂંફાળા મીઠાના પાણીથી કોગળા કરો.',
        'દર 6 મહિને સફાઈ કરાવો; 3 દિવસથી વધુ લોહી આવે તો સંપર્ક કરો.'
      ]
    },
    bn: {
      title: 'স্কেলিং ও ক্লিনিংয়ের পর যত্ন',
      items: [
        '১–২ দিন মাড়িতে হালকা ব্যথা বা ঠান্ডা লাগার শিরশিরানি স্বাভাবিক।',
        'আজ খুব গরম, ঠান্ডা, টক বা দাগ পড়ে এমন খাবার/পানীয় এড়িয়ে চলুন।',
        'নরম ব্রাশ দিয়ে দিনে দুবার ব্রাশ করুন এবং হালকা লবণ পানিতে কুলি করুন।',
        'প্রতি ৬ মাসে নিয়মিত ক্লিনিং করান; ৩ দিনের বেশি রক্তপাত হলে জানান।'
      ]
    }
  },
  crown: {
    en: {
      title: 'Crown / Bridge — Post-Care',
      items: [
        'Avoid hard or sticky foods for 24 hours after final cementation so cement sets fully.',
        'With a temporary crown, slide floss out sideways instead of pulling straight up.',
        'Brush twice daily and clean carefully around the crown margins.',
        'Call the clinic if your bite feels high, crown feels loose, or sensitivity persists.'
      ]
    },
    ta: {
      title: 'கிரவுன் / பிரிட்ஜ் பராமரிப்பு',
      items: [
        'நிரந்தர கிரவுன் பொருத்திய 24 மணி நேரத்திற்கு கடினமான, ஒட்டும் உணவுகளைத் தவிர்க்கவும்.',
        'தற்காலிக கிரவுன் இருந்தால் ஃப்ளாஸை நேராக இழுக்காமல் பக்கவாட்டில் எடுக்கவும்.',
        'தினமும் இருமுறை பல் துலக்கி கிரவுன் ஓரங்களைச் சுத்தமாக வைக்கவும்.',
        'கடிக்கும் போது உயரமாகத் தெரிந்தாலோ கிரவுன் தளர்ந்தாலோ மருத்துவமனையை அழைக்கவும்.'
      ]
    },
    hi: {
      title: 'क्राउन / ब्रिज के बाद देखभाल',
      items: [
        'पक्का क्राउन लगने के 24 घंटे तक सख्त या चिपचिपा भोजन न खाएं।',
        'अस्थायी क्राउन होने पर फ्लॉस को ऊपर खींचने के बजाय किनारे से निकालें।',
        'दिन में दो बार ब्रश करें और क्राउन के किनारों की अच्छे से सफाई करें।',
        'काटने में ऊंचा लगे, क्राउन ढीला लगे या संवेदनशीलता रहे तो क्लिनिक को कॉल करें।'
      ]
    },
    te: {
      title: 'క్రౌన్ / బ్రిడ్జి తర్వాత జాగ్రత్తలు',
      items: [
        'శాశ్వత క్రౌన్ వేసిన 24 గంటల వరకు గట్టి లేదా అంటుకునే ఆహారాలు తీసుకోకండి.',
        'తాత్కాలిక క్రౌన్ ఉన్నప్పుడు ఫ్లాస్‌ను పైకి లాగకుండా పక్కకు తీయండి.',
        'రోజుకు రెండుసార్లు బ్రష్ చేసి, క్రౌన్ అంచుల వద్ద శుభ్రంగా ఉంచండి.',
        'కొరికేటప్పుడు ఎత్తుగా అనిపించినా లేదా క్రౌన్ వదులుగా ఉన్నా క్లినిక్‌ను సంప్రదించండి.'
      ]
    },
    kn: {
      title: 'ಕ್ರೌನ್ / ಬ್ರಿಡ್ಜ್ ನಂತರದ ಆರೈಕೆ',
      items: [
        'ಶಾಶ್ವತ ಕ್ರೌನ್ ಹಾಕಿದ 24 ಗಂಟೆ ಗಟ್ಟಿ ಅಥವಾ ಅಂಟಿಕೊಳ್ಳುವ ಆಹಾರವನ್ನು ತಪ್ಪಿಸಿ.',
        'ತಾತ್ಕಾಲಿಕ ಕ್ರೌನ್ ಇದ್ದರೆ ಫ್ಲಾಸ್‌ನ್ನು ಮೇಲಕ್ಕೆ ಎಳೆಯದೆ ಪಕ್ಕಕ್ಕೆ ತೆಗೆಯಿರಿ.',
        'ದಿನಕ್ಕೆ ಎರಡು ಬಾರಿ ಬ್ರಶ್ ಮಾಡಿ ಕ್ರೌನ್ ಅಂಚುಗಳನ್ನು ಸ್ವಚ್ಛವಾಗಿಡಿ.',
        'ಕಚ್ಚುವಾಗ ಎತ್ತರ ಅನಿಸಿದರೆ ಅಥವಾ ಕ್ರೌನ್ ಸಡಿಲವಾದರೆ ಕ್ಲಿನಿಕ್‌ನ್ನು ಸಂಪರ್ಕಿಸಿ.'
      ]
    },
    ml: {
      title: 'ക്രൗൺ / ബ്രിഡ്ജ് പരിചരണം',
      items: [
        'സ്ഥിരമായ ക്രൗൺ വച്ച ശേഷം 24 മണിക്കൂർ കടുപ്പമുള്ളതും ഒട്ടിപ്പിടിക്കുന്നതുമായ ഭക്ഷണം ഒഴിവാക്കുക.',
        'താൽക്കാലിക ക്രൗൺ ഉള്ളപ്പോൾ ഫ്ലോസ് മുകളിലേക്ക് വലിക്കാതെ വശത്തേക്ക് മാറ്റുക.',
        'ദിവസവും രണ്ടുതവണ ബ്രഷ് ചെയ്ത് ക്രൗൺ അരികുകൾ വൃത്തിയാക്കുക.',
        'കടിക്കുമ്പോൾ ഉയരം തോന്നിയാലോ ക്രൗൺ അയഞ്ഞാലോ ക്ലിനിക്കിൽ വിളിക്കുക.'
      ]
    },
    mr: {
      title: 'क्राउन / ब्रिज नंतरची काळजी',
      items: [
        'पक्की कॅप बसवल्यावर २४ तास कडक किंवा चिकट पदार्थ खाऊ नका.',
        'तात्पुरती कॅप असल्यास फ्लॉस वर ओढण्याऐवजी बाजूने काढा.',
        'दिवसातून दोनदा ब्रश करून कॅपच्या कडा स्वच्छ ठेवा.',
        'चावताना उंच वाटल्यास किंवा कॅप सैल झाल्यास क्लिनिकशी संपर्क साधा.'
      ]
    },
    gu: {
      title: 'ક્રાઉન / બ્રિજ પછીની સંભાળ',
      items: [
        'પાકું ક્રાઉન બેસાડ્યા પછી 24 કલાક કઠણ કે ચીકણો ખોરાક ટાળો.',
        'કામચલાઉ ક્રાઉન હોય ત્યારે ફ્લોસ ઉપર ખેંચવાને બદલે બાજુથી કાઢો.',
        'દિવસમાં બે વાર બ્રશ કરીને ક્રાઉનની કિનારીઓ સાફ રાખો.',
        'ચાવવામાં ઊંચું લાગે કે ક્રાઉન ઢીલું પડે તો ક્લિનિકનો સંપર્ક કરો.'
      ]
    },
    bn: {
      title: 'ক্রাউন / ব্রিজের পর যত্ন',
      items: [
        'স্থায়ী ক্রাউন বসানোর ২৪ ঘণ্টা পর্যন্ত শক্ত বা আঠালো খাবার খাবেন না।',
        'অস্থায়ী ক্রাউন থাকলে ফ্লস ওপরের দিকে না টেনে পাশ দিয়ে বের করুন।',
        'দিনে দুবার ব্রাশ করুন এবং ক্রাউনের চারপাশ পরিষ্কার রাখুন।',
        'কামড়াতে উঁচু লাগলে বা ক্রাউন ঢিলা মনে হলে ক্লিনিকে যোগাযোগ করুন।'
      ]
    }
  },
  implant: {
    en: {
      title: 'Dental Implant — Post-Care',
      items: [
        'Keep gauze in place for 30 minutes and apply a cold compress for the first 24 hours.',
        'Eat soft, cool foods for 5–7 days; avoid chewing directly over the implant site.',
        'Rinse gently with warm salt water or prescribed mouthwash starting after 24 hours.',
        'Avoid smoking strictly during healing; report heavy bleeding, fever, or loosening immediately.'
      ]
    },
    ta: {
      title: 'டென்டல் இம்ப்ளாண்ட் பராமரிப்பு',
      items: [
        '30 நிமிடங்கள் காஸ் வைத்திருக்கவும்; முதல் 24 மணி நேரம் குளிர் ஒத்தடம் கொடுக்கவும்.',
        '5–7 நாட்களுக்கு மென்மையான உணவுகளைச் சாப்பிடவும்; இம்ப்ளாண்ட் பகுதியில் மெல்ல வேண்டாம்.',
        '24 மணி நேரத்திற்குப் பின் வெதுவெதுப்பான உப்பு நீர் அல்லது பரிந்துரைத்த மவுத்வாஷ் பயன்படுத்தவும்.',
        'குணமாகும் வரை புகைப்பிடிக்கக் கூடாது; அதிக இரத்தம், காய்ச்சல் அல்லது தளர்வு இருந்தால் உடனே அழைக்கவும்.'
      ]
    },
    hi: {
      title: 'डेंटल इम्प्लांट के बाद देखभाल',
      items: [
        '30 मिनट गॉज़ रखें और पहले 24 घंटे चेहरे पर ठंडी सिकाई करें।',
        '5–7 दिन नरम व ठंडा भोजन लें; इम्प्लांट वाली जगह पर सीधे न चबाएं।',
        '24 घंटे बाद गुनगुने नमक पानी या दिए गए माउथवॉश से हल्के कुल्ले करें।',
        'ठीक होने के दौरान धूम्रपान पूरी तरह बंद रखें; तेज रक्तस्राव या बुखार होने पर तुरंत कॉल करें।'
      ]
    },
    te: {
      title: 'డెంటల్ ఇంప్లాంట్ తర్వాత జాగ్రత్తలు',
      items: [
        '30 నిమిషాలు గాజ్ ఉంచి, మొదటి 24 గంటలు చల్లని కాపడం పెట్టండి.',
        '5–7 రోజులు మృదువైన ఆహారం తీసుకోండి; ఇంప్లాంట్ ప్రదేశంలో నేరుగా నమలకండి.',
        '24 గంటల తర్వాత గోరువెచ్చని ఉప్పు నీరు లేదా మౌత్‌వాష్‌తో మెల్లగా పుక్కిలించండి.',
        'మానే వరకు ధూమపానం మానండి; అధిక రక్తస్రావం లేదా జ్వరం ఉంటే వెంటనే కాల్ చేయండి.'
      ]
    },
    kn: {
      title: 'ಡೆಂಟಲ್ ಇಂಪ್ಲಾಂಟ್ ನಂತರದ ಆರೈಕೆ',
      items: [
        '30 ನಿಮಿಷ ಗಾಜ್ ಇಟ್ಟು ಮೊದಲ 24 ಗಂಟೆ ತಂಪು ಒತ್ತಡ ನೀಡಿ.',
        '5–7 ದಿನ ಮೃದು ಆಹಾರ ಸೇವಿಸಿ; ಇಂಪ್ಲಾಂಟ್ ಜಾಗದಲ್ಲಿ ನೇರವಾಗಿ ಅಗಿಯಬೇಡಿ.',
        '24 ಗಂಟೆಯ ನಂತರ ಬೆಚ್ಚಗಿನ ಉಪ್ಪು ನೀರು ಅಥವಾ ಮೌತ್‌ವಾಶ್‌ನಿಂದ ಮೃದುವಾಗಿ ಮುಕ್ಕಳಿಸಿ.',
        'ಗುಣವಾಗುವವರೆಗೆ ಧೂಮಪಾನ ಬೇಡ; ಅಧಿಕ ರಕ್ತಸ್ರಾವ ಅಥವಾ ಜ್ವರವಿದ್ದರೆ ತಕ್ಷಣ ಸಂಪರ್ಕಿಸಿ.'
      ]
    },
    ml: {
      title: 'ഡെന്റൽ ഇംപ്ലാന്റ് പരിചരണം',
      items: [
        '30 മിനിറ്റ് ഗാസ് വയ്ക്കുക; ആദ്യ 24 മണിക്കൂർ തണുത്ത ഒത്തടം നൽകുക.',
        '5–7 ദിവസം മൃദുവായ ഭക്ഷണം കഴിക്കുക; ഇംപ്ലാന്റ് ഭാഗത്ത് നേരിട്ട് ചവയ്ക്കരുത്.',
        '24 മണിക്കൂറിന് ശേഷം ഉപ്പുവെള്ളത്തിലോ നിർദേശിച്ച മൗത്ത്‌വാഷിലോ മൃദുവായി കഴുകുക.',
        'ഉണങ്ങുന്നതുവരെ പുകവലി ഒഴിവാക്കുക; രക്തസ്രാവമോ പനിയോ ഉണ്ടെങ്കിൽ ഉടൻ വിളിക്കുക.'
      ]
    },
    mr: {
      title: 'डेंटल इम्प्लांट नंतरची काळजी',
      items: [
        '३० मिनिटे गॉझ ठेवा आणि पहिले २४ तास थंड शेक द्या.',
        '५–७ दिवस मऊ अन्न घ्या; इम्प्लांटच्या जागेवर थेट चावू नका.',
        '२४ तासांनंतर कोमट मिठाचे पाणी किंवा माउथवॉशने हलक्या गुळण्या करा.',
        'बरे होईपर्यंत धूम्रपान टाळा; जास्त रक्तस्त्राव किंवा ताप असल्यास लगेच संपर्क साधा.'
      ]
    },
    gu: {
      title: 'ડેન્ટલ ઇમ્પ્લાન્ટ પછીની સંભાળ',
      items: [
        '30 મિનિટ ગૉઝ રાખો અને પ્રથમ 24 કલાક ઠંડો શેક આપો.',
        '5–7 દિવસ નરમ ખોરાક લો; ઇમ્પ્લાન્ટવાળી જગ્યાએ સીધું ચાવવું નહીં.',
        '24 કલાક પછી હૂંફાળા મીઠાના પાણી કે માઉથવોશથી હળવા કોગળા કરો.',
        'રૂઝ આવે ત્યાં સુધી ધૂમ્રપાન ટાળો; વધુ લોહી કે તાવ આવે તો તરત સંપર્ક કરો.'
      ]
    },
    bn: {
      title: 'ডেন্টাল ইমপ্ল্যান্টের পর যত্ন',
      items: [
        '৩০ মিনিট গজ রাখুন এবং প্রথম ২৪ ঘণ্টা ঠান্ডা সেঁক দিন।',
        '৫–৭ দিন নরম খাবার খান; ইমপ্ল্যান্টের জায়গায় সরাসরি চিবোবেন না।',
        '২৪ ঘণ্টা পর হালকা লবণ পানি বা মাউথওয়াশ দিয়ে আস্তে কুলি করুন।',
        'পুরো সেরে না ওঠা পর্যন্ত ধূমপান বন্ধ রাখুন; অতিরিক্ত রক্তপাত বা জ্বর হলে জানান।'
      ]
    }
  },
  ortho: {
    en: {
      title: 'Braces / Orthodontics — Care Guide',
      items: [
        'Mild tooth tightness for 2–4 days after adjustments is normal; use soft foods.',
        'Avoid hard nuts, popcorn, ice, sticky toffees, and biting whole apples directly.',
        'Brush after every meal using an orthodontic brush and clean around brackets.',
        'Use ortho wax for poking wires and call the clinic for any loose bracket.'
      ]
    },
    ta: {
      title: 'பிரேசஸ் / ஆர்த்தோடோன்டிக் பராமரிப்பு',
      items: [
        'சீரமைப்பிற்குப் பின் 2–4 நாட்கள் லேசான இறுக்கம் சாதாரணம்; மென்மையான உணவுகளைச் சாப்பிடவும்.',
        'கடினமான கொட்டை, ஐஸ், பாப்கார்ன், ஒட்டும் மிட்டாய்களைத் தவிர்க்கவும்.',
        'ஒவ்வொரு உணவிற்குப் பின்னரும் கிளிப்புகளைச் சுற்றி நன்றாகப் பல் துலக்கவும்.',
        'கம்பி குத்தினால் ஆர்த்தோ மெழுகு பயன்படுத்தவும்; கிளிப் தளர்ந்தால் மருத்துவமனையை அழைக்கவும்.'
      ]
    },
    hi: {
      title: 'ब्रेसेस / ऑर्थोडॉन्टिक्स देखभाल',
      items: [
        'टाइट करने के 2–4 दिन बाद हल्का खिंचाव सामान्य है; नरम भोजन लें।',
        'सख्त मेवे, पॉपकॉर्न, बर्फ, चिपचिपी टॉफी व सीधे पूरा सेब काटने से बचें।',
        'हर भोजन के बाद ऑर्थो ब्रश से ब्रैकेट्स के आसपास अच्छे से सफाई करें।',
        'तार चुभने पर ऑर्थो वैक्स लगाएं और ब्रैकेट ढीला होने पर क्लिनिक से संपर्क करें।'
      ]
    },
    te: {
      title: 'బ్రేసెస్ / ఆర్థోడాంటిక్స్ జాగ్రత్తలు',
      items: [
        'అడ్జస్ట్‌మెంట్ తర్వాత 2–4 రోజులు స్వల్ప ఒత్తిడి సాధారణం; మృదువైన ఆహారం తీసుకోండి.',
        'గట్టి గింజలు, పాప్‌కార్న్, ఐస్ మరియు అంటుకునే చాక్లెట్లు తినకండి.',
        'ప్రతి భోజనం తర్వాత బ్రాకెట్ల చుట్టూ ఆర్థో బ్రష్‌తో శుభ్రంగా తోముకోండి.',
        'వైర్ గుచ్చుకుంటే ఆర్థో వ్యాక్స్ వాడండి; బ్రాకెట్ ఊడితే క్లినిక్‌ను సంప్రదించండి.'
      ]
    },
    kn: {
      title: 'ಬ್ರೇಸಸ್ / ಆರ್ಥೋಡಾಂಟಿಕ್ ಆರೈಕೆ',
      items: [
        'ಅಡ್ಜಸ್ಟ್‌ಮೆಂಟ್ ನಂತರ 2–4 ದಿನ ಸಣ್ಣ ಬಿಗಿಭಾವ ಸಹಜ; ಮೃದು ಆಹಾರ ಸೇವಿಸಿ.',
        'ಗಟ್ಟಿ ಬೀಜ, ಪಾಪ್‌ಕಾರ್ನ್, ಐಸ್ ಮತ್ತು ಅಂಟಿಕೊಳ್ಳುವ ಸಿಹಿಗಳನ್ನು ತಪ್ಪಿಸಿ.',
        'ಪ್ರತಿ ಊಟದ ನಂತರ ಬ್ರಾಕೆಟ್‌ಗಳ ಸುತ್ತಲೂ ಮೃದುವಾಗಿ ಬ್ರಶ್ ಮಾಡಿ.',
        'ತಂತಿ ಚುಚ್ಚಿದರೆ ಆರ್ಥೋ ವ್ಯಾಕ್ಸ್ ಹಚ್ಚಿ; ಬ್ರಾಕೆಟ್ ಸಡಿಲವಾದರೆ ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ.'
      ]
    },
    ml: {
      title: 'ബ്രേസസ് / ഓർത്തോഡോണ്ടിക് പരിചരണം',
      items: [
        'ക്രമീകരണത്തിന് ശേഷം 2–4 ദിവസം ചെറിയ പിടുത്തം സാധാരണമാണ്; മൃദുവായ ഭക്ഷണം കഴിക്കുക.',
        'കടുപ്പമുള്ള നട്സ്, പോപ്‌കോൺ, ഐസ്, ഒട്ടിപ്പിടിക്കുന്ന മിഠായികൾ എന്നിവ ഒഴിവാക്കുക.',
        'ഓരോ ഭക്ഷണത്തിനും ശേഷം ബ്രാക്കറ്റുകൾക്ക് ചുറ്റും നന്നായി ബ്രഷ് ചെയ്യുക.',
        'വയർ കുത്തുന്നുണ്ടെങ്കിൽ ഓർത്തോ വാക്സ് ഉപയോഗിക്കുക; ബ്രാക്കറ്റ് അയഞ്ഞാൽ വിളിക്കുക.'
      ]
    },
    mr: {
      title: 'ब्रेसेस / ऑर्थोडॉन्टिक्स काळजी',
      items: [
        'तार कडक केल्यानंतर २–४ दिवस थोडा ताण येणे सामान्य आहे; मऊ अन्न घ्या.',
        'कडक दाणे, पॉपकॉर्न, बर्फ व चिकट चॉकलेट्स टाळा.',
        'प्रत्येक जेवणानंतर ब्रॅकेट्सभोवती ऑर्थो ब्रशने स्वच्छ करा.',
        'तार टोचल्यास ऑर्थो वॅक्स वापरा; ब्रॅकेट सैल झाल्यास क्लिनिकशी संपर्क साधा.'
      ]
    },
    gu: {
      title: 'બ્રેસીસ / ઓર્થોડોન્ટિક્સ સંભાળ',
      items: [
        'એડજસ્ટમેન્ટ પછી 2–4 દિવસ હળવું ખેંચાણ સામાન્ય છે; નરમ ખોરાક લો.',
        'કઠણ બદામ, પોપકોર્ન, બરફ અને ચીકણી ચોકલેટ ટાળો.',
        'દરેક ભોજન પછી બ્રેકેટ્સની આસપાસ ઓર્થો બ્રશથી સફાઈ કરો.',
        'વાયર વાગે તો ઓર્થો વેક્સ લગાવો; બ્રેકેટ ઢીલું પડે તો ક્લિનિકનો સંપર્ક કરો.'
      ]
    },
    bn: {
      title: 'ব্রেসেস / অর্থোডন্টিক্স যত্ন',
      items: [
        'অ্যাডজাস্টমেন্টের পর ২–৪ দিন হালকা টান লাগা স্বাভাবিক; নরম খাবার খান।',
        'শক্ত বাদাম, পপকর্ন, বরফ এবং আঠালো চকলেট এড়িয়ে চলুন।',
        'প্রতিবার খাওয়ার পর ব্র্যাকেটের চারপাশ অর্থো ব্রাশ দিয়ে পরিষ্কার করুন।',
        'তার খোঁচালে অর্থো ওয়াক্স ব্যবহার করুন; ব্র্যাकेट ঢিলা হলে ক্লিনিকে জানান।'
      ]
    }
  }
};

function getPostOpGuide(key, lang) {
  var procKey = POST_OP_GUIDES[key] ? key : 'extraction';
  var pack = POST_OP_GUIDES[procKey];
  var langCode = String(lang || 'en').toLowerCase();
  return pack[langCode] || pack.en;
}

var SOAP_MACROS = [
  { key: 'rct_pulpitis', label: 'RCT / Irreversible Pulpitis', chiefComplaint: 'Severe spontaneous throbbing pain radiating to jaw/ear, worsens at night and on hot intake.', oralExam: 'Deep carious lesion approximating pulp; tender on vertical percussion; lingering cold/heat response; no fluctuant swelling.', diagnosis: 'Symptomatic irreversible pulpitis with symptomatic apical periodontitis.', treatmentPlan: 'Root canal treatment (RCT) followed by core build-up and full-coverage crown.', defaultFollowUpDays: 5 },
  { key: 'extraction_pericoronitis', label: 'Extraction / Pericoronitis', chiefComplaint: 'Pain and mild difficulty chewing in lower back tooth region for 3 days.', oralExam: 'Partially impacted / grossly destructed tooth with inflamed operculum / tender gingiva; mild trismus absent.', diagnosis: 'Chronic pericoronitis / non-restorable tooth indicated for extraction.', treatmentPlan: 'Extraction under local anesthesia, hemostasis with gauze, analgesics & post-op care.', defaultFollowUpDays: 7 },
  { key: 'scaling_routine', label: 'Routine Scaling', chiefComplaint: 'Routine dental check-up and mild gum bleeding while brushing.', oralExam: 'Generalized supragingival and subgingival calculus with mild plaque-induced gingivitis; no mobility.', diagnosis: 'Chronic generalized plaque-induced gingivitis.', treatmentPlan: 'Full-mouth ultrasonic scaling and polishing; oral hygiene instructions; 6-month recall.', defaultFollowUpDays: 180 },
  { key: 'crown_prep', label: 'Crown Prep', chiefComplaint: 'Post-RCT visit for permanent crown placement.', oralExam: 'Core build-up intact, asymptomatic on percussion, adequate interocclusal clearance.', diagnosis: 'Post-endodontically restored tooth requiring full-coverage crown.', treatmentPlan: 'Tooth preparation, gingival retraction, impression/scan, shade selection, temporary crown.', defaultFollowUpDays: 7 },
  { key: 'acute_abscess', label: 'Acute Abscess', chiefComplaint: 'Severe swelling and throbbing pain since 2 days with difficulty biting.', oralExam: 'Localized fluctuant vestibular swelling, Grade I tenderness/mobility, deep caries.', diagnosis: 'Acute periapical abscess.', treatmentPlan: 'Drainage / emergency access opening, antibiotic & analgesic cover, warm saline rinses.', defaultFollowUpDays: 3 },
  { key: 'deep_caries_filling', label: 'Deep Caries Filling', chiefComplaint: 'Food lodgement and brief sweet/cold sensitivity.', oralExam: 'Deep occlusal/proximal caries without pulp exposure; non-tender on percussion.', diagnosis: 'Deep dental caries (reversible pulpitis).', treatmentPlan: 'Selective caries removal, pulp capping liner if needed, composite resin restoration.', defaultFollowUpDays: 14 },
  { key: 'pediatric_pulpitis', label: 'Pediatric Pulpitis', chiefComplaint: 'Child reports toothache while eating and waking up at night.', oralExam: 'Deep carious primary molar with mild gingival tenderness; cooperative child.', diagnosis: 'Irreversible pulpitis in primary tooth.', treatmentPlan: 'Pulpectomy / pulpotomy followed by stainless steel crown; weight-based analgesia.', defaultFollowUpDays: 7 },
  { key: 'ortho_adjustment', label: 'Ortho Adjustment', chiefComplaint: 'Routine orthodontic review and wire tightening visit.', oralExam: 'Brackets intact, oral hygiene fair, arch alignment progressing as planned.', diagnosis: 'Ongoing comprehensive orthodontic treatment.', treatmentPlan: 'Archwire change / elastic ligature placement; hygiene reinforcement; 4-week review.', defaultFollowUpDays: 28 }
];

var STAGE_TEMPLATES = {
  rct: ['Access Opening', 'Working Length & Canals', 'BMP', 'Intracanal Medicament', 'Obturation', 'Core Build-up'],
  crown: ['Tooth Prep', 'Impression / Scan', 'Shade Selection', 'Temporary Crown', 'Try-In', 'Final Cementation'],
  implant: ['CBCT / Plan', 'Fixture Placement', 'Healing Abutment', 'Impression / Scan', 'Prosthesis Delivery'],
  ortho: ['Bonding', 'Wire Sequence', 'Elastics', 'Debonding', 'Retainer']
};

function getStageTemplateForProcedure(name) {
  var s = String(name || '').toLowerCase();
  if (/\brct\b|root\s*canal|endo|pulpectomy/.test(s)) return { key: 'rct', stages: STAGE_TEMPLATES.rct.slice() };
  if (/crown|bridge|cap|veneer|onlay/.test(s)) return { key: 'crown', stages: STAGE_TEMPLATES.crown.slice() };
  if (/implant|abutment/.test(s)) return { key: 'implant', stages: STAGE_TEMPLATES.implant.slice() };
  if (/ortho|braces|aligner|retainer/.test(s)) return { key: 'ortho', stages: STAGE_TEMPLATES.ortho.slice() };
  return null;
}

var SAFETY_CLASS_RE = {
  penicillin: /penicillin|amoxicill|amoxycill|amox|ampicill|augmentin|amoxyclav|co-amoxiclav|beta[- ]?lactam|cephalosporin|cefixime|cephalexin|cloxacill|piperacill|clavulan|tazobactam|cefadroxil|cefuroxime|cefazolin|cefpodoxime|ceftriaxone|\bmox\b|moxikind|novamox|cipmox|moxclav|clavam|blumox|almox|mega[- ]?cv/i,
  nsaid: /nsaid|ibuprofen|ketorol|diclofenac|aceclofenac|aspirin|naproxen|piroxicam|mefenamic|combiflam|zerodol|etoricoxib|celecoxib|indomethacin|lornoxicam|brufen|voveran|ecosprin|disprin|nucoxia|meftal|diclomol|hifenac|enzoflam|nimesulide|nise|dolonex/i,
  aspirin: /aspirin|ecosprin|disprin/i,
  sulfa: /sulfa|sulfonamide|cotrimoxazole|bactrim|septran|sulfamethoxazole/i,
  lidocaine: /lidocaine|lignocaine|xylocaine|articaine|bupivacaine|mepivacaine|local anaes|local anes/i,
  adrenaline: /epinephrine|adrenaline|lignocaine\s+with\s+adrenaline|lidocaine\s+with\s+adrenaline|xylocaine\s+with\s+adrenaline/i,
  anticoagulant: /warfarin|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|acenocoumarol|acitrom|anticoagulant|antiplatelet|blood[- ]?thinner/i,
  steroid: /prednisolone|dexamethasone|methylprednisolone|hydrocortisone|wysolone|decadron|medrol/i,
  metronidazole: /metronidazole|flagyl|metrogyl|ornidazole|ornida|tinidazole|tiniba/i,
  paracetamol: /paracetamol|acetaminophen|dolo|crocin|calpol|zerodol[- ]?p|zerodol[- ]?sp|combiflam|ultracet|meftal[- ]?forte/i,
  amoxClav: /augmentin|amoxyclav|moxikind[- ]?cv|clavam|co-amoxiclav|clavulan/i,
  tetracycline: /doxycycline|tetracycline|minocycline|doxy[- ]?1/i,
  fluoroquinolone: /ciprofloxacin|levofloxacin|ofloxacin|\bo2\b|moxifloxacin/i,
  antacidMineral: /antacid|calcium|shelcal|iron|ferrous|sucralfate|magnesium|aluminium|aluminum/i,
  xray: /x[- ]?ray|radiograph|iopa|opg|cbct|bitewing|periapical/i,
  tramadol: /tramadol|ultracet/i,
  ssri: /ssri|sertraline|fluoxetine|escitalopram|paroxetine|citalopram|venlafaxine/i,
  methotrexate: /methotrexate/i,
  alcohol: /alcohol|ethanol|disulfiram/i
};

function normalizeToArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map(function (x) { return String(x && typeof x === 'object' ? (x.name || x.label || x.title || x.medicine || '') : x).trim(); }).filter(Boolean);
  }
  return String(val).split(/[,;\n\u00B7|]+/).map(function (x) { return x.trim(); }).filter(Boolean);
}

function evaluateRxSafety(opts) {
  var cfg = opts || {};
  var med = String(cfg.med || '').trim();
  if (!med) return { hits: [], labels: [], kinds: [] };
  var vl = med.toLowerCase();
  var histItems = normalizeToArray(cfg.medicalHistory).concat(normalizeToArray(cfg.allergies));
  var histText = histItems.join(' | ').toLowerCase();
  var existingMeds = normalizeToArray(cfg.existingMeds);
  var existingText = existingMeds.join(' | ').toLowerCase();
  var isPregnant = Boolean(cfg.isPregnant) || /pregnan|lactat|breast\s*feed/.test(histText);

  var hits = [];
  var seen = Object.create(null);
  function add(label, kind, severity) {
    if (!label || seen[label]) return;
    seen[label] = true;
    hits.push({ label: label, kind: kind || 'interaction', severity: severity || 'warn' });
  }

  // 1. Allergies
  if (/penicillin|amoxicill|amoxycill|amox|ampicill|augmentin|amoxyclav|co-amoxiclav|beta[- ]?lactam|cephalosporin|cefixime|cephalexin/.test(histText) && SAFETY_CLASS_RE.penicillin.test(vl)) {
    add('Penicillin / Beta-lactam allergy', 'allergy', 'critical');
  }
  if (/nsaid|aspirin|ibuprofen|ketorol|diclofenac|aceclofenac|naproxen|piroxicam|mefenamic/.test(histText) && SAFETY_CLASS_RE.nsaid.test(vl)) {
    add('NSAID / Aspirin allergy', 'allergy', 'critical');
  }
  if (/sulfa|sulfonamide|cotrimoxazole/.test(histText) && SAFETY_CLASS_RE.sulfa.test(vl)) {
    add('Sulfonamide allergy', 'allergy', 'critical');
  }
  if (/lidocaine|lignocaine|local anaes|local anes|articaine|bupivacaine/.test(histText) && SAFETY_CLASS_RE.lidocaine.test(vl)) {
    add('Local anaesthetic allergy', 'allergy', 'critical');
  }

  // 2. Medical condition rules (Indian clinical standards)
  if (/asthma|bronchospasm|copd/.test(histText) && (SAFETY_CLASS_RE.nsaid.test(vl) || SAFETY_CLASS_RE.aspirin.test(vl))) {
    add('Asthma / Aspirin-NSAID bronchospasm risk (prefer Paracetamol)', 'condition', 'critical');
  }
  if (/peptic\s*ulcer|gastric\s*ulcer|\bgi\s*bleed|gastritis|\bgerd\b|duodenal\s*ulcer|acid\s*peptic/.test(histText) && (SAFETY_CLASS_RE.nsaid.test(vl) || SAFETY_CLASS_RE.steroid.test(vl))) {
    add('Peptic Ulcer / GI Bleed risk with NSAID or steroid', 'condition', 'critical');
  }
  if (/renal|kidney|\bckd\b|dialysis|nephro/.test(histText) && SAFETY_CLASS_RE.nsaid.test(vl)) {
    add('Renal / Kidney disease: avoid NSAIDs & check antibiotic dose', 'condition', 'critical');
  }
  if (/hepatic|liver|cirrhosis|hepatitis|jaundice|fatty\s*liver/.test(histText)) {
    if (SAFETY_CLASS_RE.paracetamol.test(vl) || SAFETY_CLASS_RE.metronidazole.test(vl) || SAFETY_CLASS_RE.amoxClav.test(vl)) {
      add('Hepatic / Liver disease caution (limit Paracetamol / adjust Metronidazole or Amox-Clav)', 'condition', 'warn');
    }
  }
  if (/warfarin|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|acenocoumarol|acitrom|anticoagulant|antiplatelet|blood[- ]?thinner|bleeding disorder|hemophilia|haemophilia|thrombocytopenia/.test(histText) && (SAFETY_CLASS_RE.nsaid.test(vl) || SAFETY_CLASS_RE.metronidazole.test(vl) || SAFETY_CLASS_RE.anticoagulant.test(vl))) {
    add('Bleeding / Anticoagulant interaction', 'interaction', 'critical');
  }
  if (isPregnant) {
    if (SAFETY_CLASS_RE.tetracycline.test(vl) || SAFETY_CLASS_RE.nsaid.test(vl) || SAFETY_CLASS_RE.fluoroquinolone.test(vl)) {
      add('Pregnancy / Lactation contraindication', 'pregnancy', 'critical');
    }
    if (SAFETY_CLASS_RE.metronidazole.test(vl)) {
      add('Pregnancy / Lactation 1st-trimester caution (Metronidazole)', 'pregnancy', 'warn');
    }
    if (SAFETY_CLASS_RE.xray.test(vl)) {
      add('Pregnancy X-ray alert: avoid elective radiographs; use lead apron & thyroid collar if urgent', 'pregnancy', 'critical');
    }
  }
  if (/diabet/.test(histText) && SAFETY_CLASS_RE.steroid.test(vl)) {
    add('Diabetes / Systemic corticosteroid interaction (hyperglycemia risk)', 'interaction', 'warn');
  }
  if (/hypertens|\bbp\b|high\s*blood\s*pressure/.test(histText)) {
    if (SAFETY_CLASS_RE.nsaid.test(vl)) add('Hypertension / NSAID interaction (BP elevation risk)', 'interaction', 'warn');
    if (SAFETY_CLASS_RE.adrenaline.test(vl)) add('Hypertension / Adrenaline vasoconstrictor caution (monitor BP / limit dose)', 'interaction', 'warn');
  }

  // 3. Drug-drug interactions (across active meds & current prescription)
  if ((SAFETY_CLASS_RE.metronidazole.test(vl) && SAFETY_CLASS_RE.anticoagulant.test(existingText)) ||
      (SAFETY_CLASS_RE.anticoagulant.test(vl) && SAFETY_CLASS_RE.metronidazole.test(existingText))) {
    add('Drug interaction: Metronidazole + Warfarin/Anticoagulant (INR elevation / bleeding risk)', 'interaction', 'critical');
  }
  if (SAFETY_CLASS_RE.nsaid.test(vl) && existingMeds.some(function (em) { return em && em.toLowerCase() !== vl && SAFETY_CLASS_RE.nsaid.test(em.toLowerCase()); })) {
    add('Duplicate NSAID alert: another NSAID is already on this prescription', 'interaction', 'warn');
  }
  if ((SAFETY_CLASS_RE.antacidMineral.test(vl) && (SAFETY_CLASS_RE.tetracycline.test(existingText) || SAFETY_CLASS_RE.fluoroquinolone.test(existingText))) ||
      ((SAFETY_CLASS_RE.tetracycline.test(vl) || SAFETY_CLASS_RE.fluoroquinolone.test(vl)) && SAFETY_CLASS_RE.antacidMineral.test(existingText))) {
    add('Drug interaction: Calcium/Antacid reduces absorption of Tetracycline/Fluoroquinolone (space 2 hrs)', 'interaction', 'warn');
  }
  if ((SAFETY_CLASS_RE.penicillin.test(vl) || SAFETY_CLASS_RE.nsaid.test(vl)) && SAFETY_CLASS_RE.methotrexate.test(existingText + ' ' + histText)) {
    add('Drug interaction: Amoxicillin/NSAID + Methotrexate (toxicity risk)', 'interaction', 'critical');
  }
  if ((SAFETY_CLASS_RE.tramadol.test(vl) && SAFETY_CLASS_RE.ssri.test(existingText + ' ' + histText)) ||
      (SAFETY_CLASS_RE.ssri.test(vl) && SAFETY_CLASS_RE.tramadol.test(existingText))) {
    add('Drug interaction: Tramadol + SSRI (serotonin syndrome risk)', 'interaction', 'critical');
  }
  if (SAFETY_CLASS_RE.metronidazole.test(vl) && SAFETY_CLASS_RE.alcohol.test(existingText + ' ' + histText)) {
    add('Metronidazole + Alcohol caution (disulfiram reaction)', 'interaction', 'warn');
  }

  // 4. Direct keyword match against recorded allergy/alert list
  histItems.forEach(function (a) {
    var toks = String(a).toLowerCase().split(/[^a-z0-9]+/).filter(function (t) {
      return t.length >= 4 && !/^(allergy|allergies|history|none|mild|high|severe|therapy|disorder|bleeding|disease|chronic|acute|controlled|uncontrolled)$/.test(t);
    });
    if (toks.some(function (t) { return vl.indexOf(t) !== -1; })) {
      var k = /pregnan|lactat|breast\s*feed/i.test(a) ? 'pregnancy' : (/warfarin|clopidogrel|anticoagulant|diabet|hypertens/i.test(a) ? 'interaction' : 'allergy');
      add('Matches recorded alert: ' + a, k, k === 'allergy' ? 'critical' : 'warn');
    }
  });

  var kinds = [];
  hits.forEach(function (h) { if (kinds.indexOf(h.kind) === -1) kinds.push(h.kind); });
  return {
    hits: hits,
    labels: hits.map(function (h) { return h.label; }),
    kinds: kinds
  };
}

export var DentagramIndiaData = {
  INDIA_DRUGS: INDIA_DRUGS,
  INDIAN_DRUGS: INDIA_DRUGS,
  PEDIATRIC_DRUGS: PEDIATRIC_DRUGS,
  LANGUAGES: LANGUAGES,
  POST_OP_GUIDES: POST_OP_GUIDES,
  SOAP_MACROS: SOAP_MACROS,
  STAGE_TEMPLATES: STAGE_TEMPLATES,
  calcPediatricDose: calcPediatricDose,
  formatDosageTranslation: formatDosageTranslation,
  getPostOpGuide: getPostOpGuide,
  getStageTemplateForProcedure: getStageTemplateForProcedure,
  evaluateRxSafety: evaluateRxSafety
};

if (typeof window !== 'undefined') {
  window.DentagramIndiaData = DentagramIndiaData;
}
