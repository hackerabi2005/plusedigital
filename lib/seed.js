function createSeedData(doctorProfile = null) {
  const docName = (doctorProfile && (doctorProfile.doctorName || doctorProfile.name)) || 'Doctor';
  const clinicName = (doctorProfile && doctorProfile.clinicName) || 'Dentagram Dental Clinic';
  const docEmail = (doctorProfile && doctorProfile.email) || '';
  const docPhone = (doctorProfile && doctorProfile.phone) || '';
  const docId = (doctorProfile && (doctorProfile.id || doctorProfile.userId)) || 'doc-default';
  const loginId = (doctorProfile && doctorProfile.loginId) || '';
  const branches = Array.isArray(doctorProfile && doctorProfile.locations) && doctorProfile.locations.length
    ? doctorProfile.locations
    : [{ id: 'loc-1', code: 'LOC-01', name: 'Main Clinic', city: (doctorProfile && doctorProfile.city) || '', phone: docPhone, status: 'Primary Active' }];

  return {
    doctor: {
      userId: String(docId),
      loginId: String(loginId),
      name: String(docName),
      clinicName: String(clinicName),
      qualification: String((doctorProfile && doctorProfile.qualification) || ''),
      registrationNo: String((doctorProfile && doctorProfile.registrationNo) || ''),
      specialization: String((doctorProfile && doctorProfile.specialization) || 'General Dentistry'),
      email: String(docEmail),
      phone: String(docPhone),
      address: String((doctorProfile && doctorProfile.address) || ''),
      city: String((doctorProfile && doctorProfile.city) || ''),
      state: String((doctorProfile && doctorProfile.state) || ''),
      locations: branches.map((b, i) => ({
        id: String(b.id || `loc-${i + 1}`),
        name: String(b.name || 'Main Clinic'),
        city: String(b.city || ''),
        phone: String(b.phone || '')
      }))
    },
    patients: [],
    legacyPatientIdMap: {},
    checkins: [],
    appointments: [],
    blockedSlots: [],
    dentalConditions: [],
    dentalProcedures: [],
    prescriptions: [],
    notes: [],
    clinicalExams: [],
    consultations: [],
    labOrders: [],
    communicationsList: [],
    paymentRequests: [],
    patientBills: {},
    patientConditions: {},
    patientLabs: {},
    patientFiles: {},
    patientConsents: {},
    patientEstimates: {},
    patientVitals: {},
    walletBalance: 0,
    walletTransactions: [],
    supportTickets: [],
    expensesList: [],
    inventoryList: [],
    users: [
      { id: String(docId), name: String(docName), role: 'Doctor / Clinic Admin', email: String(docEmail), mobile: String(docPhone), status: 'Active' }
    ],
    locationsList: branches.map((b, i) => ({
      id: String(b.id || `loc-${i + 1}`),
      code: String(b.code || `LOC-0${i + 1}`),
      name: String(b.name || 'Main Clinic'),
      city: String(b.city || ''),
      phone: String(b.phone || ''),
      status: i === 0 ? 'Primary Active' : 'Active Branch'
    })),
    feesList: [
      { id: 1, name: 'General Dental Consultation', code: 'CON-01', amount: '₹500', tax: '0%', status: 'Active' },
      { id: 2, name: 'Specialist Consultation (Endo/Ortho)', code: 'CON-02', amount: '₹800', tax: '0%', status: 'Active' },
      { id: 3, name: 'Follow-up / Review Visit', code: 'CON-03', amount: '₹300', tax: '0%', status: 'Active' },
      { id: 4, name: 'Emergency Tooth Relief Visit', code: 'CON-04', amount: '₹1,000', tax: '0%', status: 'Active' }
    ],
    appointmentTimingsList: [
      { id: 1, day: 'Monday to Saturday', slot1: '09:00 AM - 01:00 PM', slot2: '04:00 PM - 08:30 PM', slotDuration: '15 Mins', status: 'Open' },
      { id: 2, day: 'Sunday', slot1: '10:00 AM - 01:00 PM (Prior Appointment Only)', slot2: 'Closed', slotDuration: '30 Mins', status: 'Half Day' }
    ],
    consentsList: [
      { id: 1, title: 'General Dental Treatment Informed Consent', code: 'CONS-GEN', languages: 'English, Regional', version: 'v2.1', status: 'Active' },
      { id: 2, title: 'Root Canal Treatment (RCT) Agreement', code: 'CONS-RCT', languages: 'English, Regional', version: 'v1.4', status: 'Active' },
      { id: 3, title: 'Orthodontic / Clear Aligner Consent Form', code: 'CONS-ORTHO', languages: 'English', version: 'v2.0', status: 'Active' },
      { id: 4, title: 'Surgical Extraction & Minor Oral Surgery Consent', code: 'CONS-SURG', languages: 'English, Regional', version: 'v1.8', status: 'Active' }
    ],
    groupsList: [
      { id: 1, name: 'Regular Patients', count: 0, discount: '0%', status: 'Active' },
      { id: 2, name: 'Orthodontic / Braces Patients', count: 0, discount: '5%', status: 'Active' },
      { id: 3, name: 'Implant Care Club', count: 0, discount: '10%', status: 'Active' },
      { id: 4, name: 'Pediatric Dental Care', count: 0, discount: '0%', status: 'Active' }
    ],
    proceduresMasterList: [
      { id: 1, code: 'RCT-01', name: 'Root Canal Treatment (Single Sitting)', category: 'Endodontics', cost: '₹3,500', status: 'Active' },
      { id: 2, code: 'SCL-01', name: 'Full Mouth Ultrasonic Scaling & Polishing', category: 'Periodontics', cost: '₹1,200', status: 'Active' },
      { id: 3, code: 'CRN-01', name: 'Zirconia / Ceramic Dental Crown', category: 'Prosthodontics', cost: '₹6,000', status: 'Active' },
      { id: 4, code: 'FIL-01', name: 'Light-Cure Composite Tooth Filling', category: 'Restorative', cost: '₹1,000', status: 'Active' },
      { id: 5, code: 'EXT-01', name: 'Simple Tooth Extraction', category: 'Oral Surgery', cost: '₹800', status: 'Active' },
      { id: 6, code: 'IMP-01', name: 'Titanium Dental Implant (Osseointegrated)', category: 'Implantology', cost: '₹28,000', status: 'Active' }
    ],
    medicalConditionsMaster: [
      { id: 1, name: 'Diabetes Mellitus (Type 2)', alertLevel: 'High', flag: 'Monitor Blood Glucose before surgery', status: 'Active' },
      { id: 2, name: 'Hypertension', alertLevel: 'High', flag: 'Avoid Epinephrine retraction cords if BP > 160/100', status: 'Active' },
      { id: 3, name: 'Penicillin Allergy', alertLevel: 'Critical', flag: 'Do NOT prescribe Amoxicillin / Augmentin', status: 'Active' },
      { id: 4, name: 'Bleeding Disorders / Anticoagulant Therapy', alertLevel: 'Critical', flag: 'Check INR before surgical extraction', status: 'Active' },
      { id: 5, name: 'Asthma', alertLevel: 'Medium', flag: 'Patient must carry inhaler to every visit', status: 'Active' },
      { id: 6, name: 'Pregnancy', alertLevel: 'Critical', flag: 'Avoid Tetracyclines, Fluoroquinolones, NSAIDs & elective radiographs', status: 'Active' },
      { id: 7, name: 'Lactation / Breastfeeding', alertLevel: 'High', flag: 'Verify drug excretion safety in breast milk before prescribing', status: 'Active' },
      { id: 8, name: 'Infectious Condition (HBV / HCV / HIV / TB)', alertLevel: 'Critical', flag: 'Strict universal barrier & sterilization precautions', status: 'Active' }
    ],
    remediesMasterList: [
      { id: 1, name: 'Tab. Amoxicillin 500mg', generic: 'Amoxicillin Trihydrate', defaultDosage: '1-0-1 for 5 days after food', category: 'Antibiotic' },
      { id: 2, name: 'Tab. Zerodol-SP', generic: 'Aceclofenac + Paracetamol + Serratiopeptidase', defaultDosage: '1-0-1 for 3 days after food', category: 'Analgesic / Anti-inflammatory' },
      { id: 3, name: 'Hexidine Mouthwash (0.2%)', generic: 'Chlorhexidine Gluconate', defaultDosage: '10ml rinse twice daily for 7 days', category: 'Antiseptic Mouthwash' },
      { id: 4, name: 'Tab. Pantocid 40mg', generic: 'Pantoprazole', defaultDosage: '1-0-0 empty stomach for 5 days', category: 'Antacid / PPI' }
    ],
    suppliersList: [
      { id: 1, name: 'Dentcare Lab', contactPerson: 'Lab Desk', phone: '', email: 'lab-orders@example.com', city: '', category: 'Crown & Bridge Lab' },
      { id: 2, name: 'Precision Dental Craft Lab', contactPerson: 'Lab Coordinator', phone: '', email: 'ceramic-lab@example.com', city: '', category: 'Ceramic & Zirconia Lab' },
      { id: 3, name: 'Prime Ortho Dental Depot', contactPerson: 'Supply Desk', phone: '', email: 'dental-depot@example.com', city: '', category: 'Dental Materials & Consumables' }
    ],
    referralsList: [
      { id: 1, name: 'Oral & Maxillofacial Surgery Desk', specialty: 'Oral & Maxillofacial Surgeon', hospital: 'Specialist Referral Unit', phone: '' },
      { id: 2, name: 'Orthodontics & Dentofacial Desk', specialty: 'Orthodontist & Dentofacial Orthopedics', hospital: 'Specialist Referral Unit', phone: '' }
    ],
    packageRemediesList: [
      { id: 1, name: 'Post-RCT Care Kit', items: 'Tab. Zerodol-SP, Tab. Amoxicillin 500mg, Hexidine Mouthwash', indications: 'Post root canal obturation pain and infection control' },
      { id: 2, name: 'Post-Extraction Healing Bundle', items: 'Tab. Paracetamol 650mg, Hexidine 0.2% Rinse, Sterile Gauze', indications: 'Post surgical extraction' }
    ],
    videos: [
      { id: 'vid-1', title: 'Root Canal Treatment (RCT) Explained', category: 'Endodontics', summary: 'Step-by-step walkthrough of how single-sitting root canal therapy removes infection and saves the natural tooth.', duration: '3:45', embedUrl: '' },
      { id: 'vid-2', title: 'Proper Tooth Brushing & Flossing Technique', category: 'Oral Hygiene', summary: 'Modified Bass brushing method and daily interdental flossing guide for plaque control.', duration: '2:50', embedUrl: '' },
      { id: 'vid-3', title: 'Dental Implants: Restoring Missing Teeth', category: 'Implantology', summary: 'Overview of titanium implant placement, osseointegration timeline, and final crown fitting.', duration: '4:10', embedUrl: '' },
      { id: 'vid-4', title: 'Ultrasonic Scaling & Gum Health', category: 'Periodontics', summary: 'Why routine six-month professional scaling prevents gingivitis, bleeding gums, and bone loss.', duration: '2:35', embedUrl: '' },
      { id: 'vid-5', title: 'Orthodontic Braces vs. Clear Aligners', category: 'Orthodontics', summary: 'Comparing ceramic braces, metal brackets, and removable clear aligners for teen and adult alignment.', duration: '4:00', embedUrl: '' },
      { id: 'vid-6', title: 'Zirconia & Ceramic Dental Crowns', category: 'Prosthodontics', summary: 'How custom tooth-colored crowns protect root-canal-treated and fractured teeth.', duration: '3:15', embedUrl: '' },
      { id: 'vid-7', title: 'Post-Extraction Care Instructions', category: 'Oral Surgery', summary: 'Essential first-24-hour recovery instructions to protect the healing clot and avoid dry socket.', duration: '2:20', embedUrl: '' },
      { id: 'vid-8', title: 'Understanding Tooth Sensitivity', category: 'Preventive Care', summary: 'Common causes of hot and cold sensitivity and desensitizing treatment options.', duration: '2:45', embedUrl: '' },
      { id: 'vid-9', title: 'Pediatric Cavity Prevention & Sealants', category: 'Pediatric Dentistry', summary: 'Protecting children’s permanent molars with pit-and-fissure sealants and fluoride.', duration: '3:05', embedUrl: '' },
      { id: 'vid-10', title: 'Wisdom Tooth Impaction & Extraction', category: 'Oral Surgery', summary: 'Signs of impacted third molars and when surgical removal is recommended.', duration: '3:50', embedUrl: '' },
      { id: 'vid-11', title: 'Tooth-Colored Composite Fillings', category: 'Restorative', summary: 'How light-cure composite resin restores decayed teeth invisibly in one visit.', duration: '2:30', embedUrl: '' },
      { id: 'vid-12', title: 'Dental Bridges for Single-Tooth Gaps', category: 'Prosthodontics', summary: 'Replacing one or two missing teeth using fixed porcelain-fused or zirconia bridges.', duration: '3:10', embedUrl: '' },
      { id: 'vid-13', title: 'Managing Gum Disease (Periodontitis)', category: 'Periodontics', summary: 'Early warning signs of periodontal pockets and deep cleaning protocols.', duration: '3:40', embedUrl: '' },
      { id: 'vid-14', title: 'Night Guards for Teeth Grinding (Bruxism)', category: 'Preventive Care', summary: 'Protecting enamel and jaw joints from nocturnal clenching with custom occlusal splints.', duration: '2:40', embedUrl: '' },
      { id: 'vid-15', title: 'Safe In-Office Teeth Whitening', category: 'Cosmetic Dentistry', summary: 'What to expect during clinician-supervised whitening and how to maintain results.', duration: '3:00', embedUrl: '' },
      { id: 'vid-16', title: 'Caring for Removable Dentures', category: 'Prosthodontics', summary: 'Daily cleaning, overnight soaking, and periodic relining for comfortable dentures.', duration: '2:55', embedUrl: '' },
      { id: 'vid-17', title: 'Diabetes & Oral Health Connection', category: 'Preventive Care', summary: 'How glycemic control impacts gum healing and pre-procedure dental precautions.', duration: '3:25', embedUrl: '' },
      { id: 'vid-18', title: 'Dental Emergencies: Knocked-Out or Chipped Tooth', category: 'Oral Surgery', summary: 'Immediate first-aid steps before reaching the clinic for traumatic dental injuries.', duration: '2:50', embedUrl: '' }
    ]
  };
}

module.exports = {
  ...createSeedData(),
  createSeedData
};
