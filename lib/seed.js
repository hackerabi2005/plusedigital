module.exports = {
  doctor: {
    userId: '17472',
    name: 'Dr. Naveena Ramnath',
    email: 'drnaveenaramnath@gmail.com',
    locations: [
      { id: '1396', name: 'Band lane, ooty' },
      { id: '1395', name: ' Vaiyapuri Nagar,Kurumbpalayam' }
    ]
  },
  patients: [
    { id: '2223997', title: 'Ms.', firstName: 'Yalini', lastName: '', fullName: 'Ms.  Yalini', gender: '2', mobile: '7548801024', email: 'yalini@patient.com', fileNumber: '7241', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '24/10/2026', avatar: 'Y', color: 'rgb(203, 127, 217)' },
    { id: '2223851', title: 'Mr.', firstName: 'Abrahamthomas', lastName: '', fullName: 'Mr. Abrahamthomas', gender: '1', mobile: '9842210451', email: 'abraham@patient.com', fileNumber: '7240', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '23/10/2026', avatar: 'A', color: 'rgb(165, 118, 224)' },
    { id: '2223790', title: 'Mr.', firstName: 'Ramkumar', lastName: '', fullName: 'Mr. Ramkumar', gender: '1', mobile: '9843055120', email: '', fileNumber: '7239', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '22/10/2026', avatar: 'R', color: 'rgb(245, 96, 145)' },
    { id: '2223712', title: 'Mr.', firstName: 'Rithikyogesh', lastName: '', fullName: 'Mr. Rithikyogesh', gender: '1', mobile: '9789412365', email: '', fileNumber: '7238', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '21/10/2026', avatar: 'R', color: 'rgb(245, 96, 145)' },
    { id: '2223645', title: 'Mr.', firstName: 'Sudhakar', lastName: '', fullName: 'Mr. Sudhakar', gender: '1', mobile: '9443211890', email: '', fileNumber: '7237', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '20/10/2026', avatar: 'S', color: 'rgb(96, 182, 245)' },
    { id: '2223598', title: 'Mr.', firstName: 'Yadvik', lastName: '', fullName: 'Mr. Yadvik', gender: '1', mobile: '9944123098', email: '', fileNumber: '7236', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '19/10/2026', avatar: 'Y', color: 'rgb(203, 127, 217)' },
    { id: '2223510', title: 'Mr.', firstName: 'Revathi', lastName: '', fullName: 'Mr. Revathi', gender: '2', mobile: '9629811450', email: '', fileNumber: '7235', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '18/10/2026', avatar: 'R', color: 'rgb(245, 96, 145)' },
    { id: '2223442', title: 'Mrs.', firstName: 'Susheela', lastName: '', fullName: 'Mrs. Susheela', gender: '2', mobile: '9486122340', email: '', fileNumber: '7234', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '17/10/2026', avatar: 'S', color: 'rgb(96, 182, 245)' },
    { id: '2223389', title: 'Mr.', firstName: 'Ramesh', lastName: '', fullName: 'Mr. Ramesh', gender: '1', mobile: '9894011223', email: '', fileNumber: '7233', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '16/10/2026', avatar: 'R', color: 'rgb(245, 96, 145)' },
    { id: '2223310', title: 'Mr.', firstName: 'Ramadas. K', lastName: '', fullName: 'Mr. Ramadas. K', gender: '1', mobile: '9442155678', email: '', fileNumber: '7232', locationId: '1395', locationName: ' Vaiyapuri Nagar,Kurumbpalayam', addedDate: '15/10/2026', avatar: 'R', color: 'rgb(245, 96, 145)' }
  ],
  legacyPatientIdMap: {
    '2223994': '2223851', '2223989': '2223790', '2221629': '2223712',
    '2221623': '2223645', '2221621': '2223598', '2221614': '2223510',
    '2219027': '2223442', '2218986': '2223389', '2218574': '2223310'
  },
  checkins: [
    { checkInId: '1281426', patientId: '2223997', patientName: 'Ms.  Yalini', mobile: '7548801024', doctorId: '17472', doctorName: 'Dr. Naveena Ramnath', time: '11:33 PM', consultationCode: 'dental' }
  ],
  appointments: [
    { id: '900101', patientId: '2223997', title: 'Ms. Yalini', mobile: '7548801024', doctorId: '17472', doctorName: 'Dr. Naveena Ramnath', locationId: '1395', locationName: 'Vaiyapuri Nagar, Kurumbpalayam', date: '24/10/2026', time: '11:30 AM', duration: 30, status: 'Confirmed', treatment: 'Root Canal Treatment (RCT), Scaling', consultationCode: 'dental' },
    { id: '900102', patientId: '2223851', title: 'Mr. Abrahamthomas', mobile: '9840123456', doctorId: '17472', doctorName: 'Dr. Naveena Ramnath', locationId: '1395', locationName: 'Band Lane, Ooty', date: '24/10/2026', time: '02:15 PM', duration: 15, status: 'Waiting', treatment: 'Consultation', consultationCode: 'dental' },
    { id: '900103', patientId: '2223790', title: 'Mr. Ramkumar S', mobile: '9443217890', doctorId: '17472', doctorName: 'Dr. Naveena Ramnath', locationId: '1395', locationName: 'Band Lane, Ooty', date: '24/10/2026', time: '04:00 PM', duration: 15, status: 'In Chair', treatment: 'Consultation', consultationCode: 'dental' }
  ],
  dentalConditions: [
    { id: 1, teeth: '16, 26', conditionId: '1', conditionName: 'Caries', date: '24/10/2026' }
  ],
  dentalProcedures: [
    { id: 1, teeth: '16', name: 'Root Canal Treatment (RCT)', cost: 3500, discount: 0, total: 3500, notes: 'Single sitting RCT' },
    { id: 2, teeth: 'All', name: 'Full Mouth Ultrasonic Scaling', cost: 1200, discount: 200, total: 1000, notes: 'Prophylaxis completed' }
  ],
  prescriptions: [
    { id: 1, medicine: 'Tab. Amoxicillin 500mg', dosage: '1-0-1', duration: '5 Days', instruction: 'After Food' },
    { id: 2, medicine: 'Tab. Zerodol-SP', dosage: '1-0-1', duration: '3 Days', instruction: 'After Food' },
    { id: 3, medicine: 'Hexidine Mouthwash (0.2%)', dosage: '10ml rinse', duration: '7 Days', instruction: 'Twice daily after brushing' }
  ],
  notes: [
    { id: 1, date: '24/10/2026', note: 'Patient reported tenderness on tooth 16 during mastication. Cold test positive. Indicated single-sitting RCT.' }
  ],
  users: [
    { id: '17472', name: 'Dr. Naveena Ramnath', role: 'Doctor / Clinic Admin', email: 'drnaveenaramnath@gmail.com', mobile: '9842210451', status: 'Active' },
    { id: '17473', name: 'Dr. K. Ramadas (Consultant)', role: 'Endodontist', email: 'ramadas@mydigitalclinic.net', mobile: '9442155678', status: 'Active' },
    { id: '17474', name: 'Mrs. Priya Suresh', role: 'Dental Assistant / Receptionist', email: 'priya@mydigitalclinic.net', mobile: '9789412365', status: 'Active' }
  ],
  locationsList: [
    { id: '1395', code: 'LOC-01', name: 'Vaiyapuri Nagar, Kurumbpalayam', city: 'Coimbatore', phone: '+91 98422 10451', status: 'Primary Active' },
    { id: '1396', code: 'LOC-02', name: 'Band lane, ooty', city: 'Ooty', phone: '+91 98430 55120', status: 'Active Branch' }
  ],
  feesList: [
    { id: 1, name: 'General Dental Consultation', code: 'CON-01', amount: '₹500', tax: '0%', status: 'Active' },
    { id: 2, name: 'Specialist Consultation (Endo/Ortho)', code: 'CON-02', amount: '₹800', tax: '0%', status: 'Active' },
    { id: 3, name: 'Follow-up / Review Visit', code: 'CON-03', amount: '₹300', tax: '0%', status: 'Active' },
    { id: 4, name: 'Emergency Tooth Relief Visit', code: 'CON-04', amount: '₹1,000', tax: '0%', status: 'Active' }
  ],
  appointmentTimingsList: [
    { day: 'Monday to Saturday', slot1: '09:00 AM - 01:00 PM', slot2: '04:00 PM - 08:30 PM', slotDuration: '15 Mins', status: 'Open' },
    { day: 'Sunday', slot1: '10:00 AM - 01:00 PM (Prior Appointment Only)', slot2: 'Closed', slotDuration: '30 Mins', status: 'Half Day' }
  ],
  consentsList: [
    { id: 1, title: 'General Dental Treatment Informed Consent', code: 'CONS-GEN', languages: 'English, Tamil', version: 'v2.1', status: 'Active' },
    { id: 2, title: 'Root Canal Treatment (RCT) Agreement', code: 'CONS-RCT', languages: 'English, Tamil', version: 'v1.4', status: 'Active' },
    { id: 3, title: 'Orthodontic / Clear Aligner Consent Form', code: 'CONS-ORTHO', languages: 'English', version: 'v2.0', status: 'Active' },
    { id: 4, title: 'Surgical Extraction & Minor Oral Surgery Consent', code: 'CONS-SURG', languages: 'English, Tamil', version: 'v1.8', status: 'Active' }
  ],
  groupsList: [
    { id: 1, name: 'Regular Patients', count: 48, discount: '0%', status: 'Active' },
    { id: 2, name: 'Orthodontic / Braces Patients', count: 14, discount: '5%', status: 'Active' },
    { id: 3, name: 'Implant Care Club', count: 9, discount: '10%', status: 'Active' },
    { id: 4, name: 'Pediatric Dental Care', count: 22, discount: '0%', status: 'Active' }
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
    { id: 5, name: 'Asthma', alertLevel: 'Medium', flag: 'Patient must carry inhaler to every visit', status: 'Active' }
  ],
  remediesMasterList: [
    { id: 1, name: 'Tab. Amoxicillin 500mg', generic: 'Amoxicillin Trihydrate', defaultDosage: '1-0-1 for 5 days after food', category: 'Antibiotic' },
    { id: 2, name: 'Tab. Zerodol-SP', generic: 'Aceclofenac + Paracetamol + Serratiopeptidase', defaultDosage: '1-0-1 for 3 days after food', category: 'Analgesic / Anti-inflammatory' },
    { id: 3, name: 'Hexidine Mouthwash (0.2%)', generic: 'Chlorhexidine Gluconate', defaultDosage: '10ml rinse twice daily for 7 days', category: 'Antiseptic Mouthwash' },
    { id: 4, name: 'Tab. Pantocid 40mg', generic: 'Pantoprazole', defaultDosage: '1-0-0 empty stomach for 5 days', category: 'Antacid / PPI' }
  ],
  suppliersList: [
    { id: 1, name: 'Apex Dental Craft Lab', contactPerson: 'Mr. Saravanan', phone: '+91 94433 88120', city: 'Coimbatore', category: 'Ceramic & Zirconia Lab' },
    { id: 2, name: 'Prime Ortho Dental Depot', contactPerson: 'Ms. Meenakshi', phone: '+91 98410 44210', city: 'Chennai', category: 'Dental Materials & Consumables' },
    { id: 3, name: 'Kavitha Surgical Instruments', contactPerson: 'Mr. R. Mani', phone: '+91 98944 12390', city: 'Coimbatore', category: 'Surgical Autoclave & Handpieces' }
  ],
  referralsList: [
    { id: 1, name: 'Dr. Senthil Kumar (MDS)', specialty: 'Oral & Maxillofacial Surgeon', hospital: 'Coimbatore Smile Centre', phone: '+91 98422 77110' },
    { id: 2, name: 'Dr. Ananya Natarajan (MDS)', specialty: 'Orthodontist & Dentofacial Orthopedics', hospital: 'Nilgiris Dental Care', phone: '+91 98940 55230' }
  ],
  packageRemediesList: [
    { id: 1, name: 'Post-RCT Care Kit', items: 'Tab. Zerodol-SP, Tab. Amoxicillin 500mg, Hexidine Mouthwash', indications: 'Post root canal obturation pain and infection control' },
    { id: 2, name: 'Post-Extraction Healing Bundle', items: 'Tab. Paracetamol 650mg, Hexidine 0.2% Rinse, Sterile Gauze', indications: 'Post surgical extraction' }
  ],
  communicationsList: [
    { id: 1, date: '24 Oct 2026 10:35 AM', type: 'SMS', recipient: 'Ms. Yalini (7548801024)', message: 'Dear Yalini, your appointment with Dr. Naveena Ramnath is confirmed for 24 Oct 2026 at 10:30 AM.', status: 'Delivered' },
    { id: 2, date: '24 Oct 2026 11:45 AM', type: 'SMS', recipient: 'Ms. Yalini (7548801024)', message: 'Dear Yalini, bill #INV-7241 for ₹4,500 has been generated. Thank you for visiting Dr. Naveena Ramnath Clinic.', status: 'Delivered' },
    { id: 3, date: '23 Oct 2026 04:32 PM', type: 'SMS', recipient: 'Mr. Abrahamthomas (9842210451)', message: 'Dear Abrahamthomas, your appointment reminder for 24 Oct 2026 at 04:30 PM.', status: 'Delivered' }
  ],
  labOrders: [
    { id: '101', labId: '3422', labName: 'Dentcare', date: '24/10/2026', patientName: 'Ms. Yalini', title: 'Zirconia Crown - Upper Right #16', status: 'Pending', message: 'Shade A2, standard margin fit' },
    { id: '102', labId: '3422', labName: 'Dentcare', date: '22/10/2026', patientName: 'Mr. Abrahamthomas', title: 'Complete Acrylic Denture (Upper & Lower)', status: 'Received', message: 'Gingival shade 2, medium tooth mold' },
    { id: '103', labId: '3422', labName: 'Dentcare', date: '23/10/2026', patientName: 'Mr. Ramkumar S', title: 'PFM Bridge (3-unit #24-#26)', status: 'Pending', message: 'Porcelain fused to metal, shade B1' },
    { id: '104', labId: '3422', labName: 'Dentcare', date: '24/10/2026', patientName: 'Ms. Yalini', title: 'Night Guard / Occlusal Splint', status: 'New', message: 'Soft-hard dual laminate upper arch' }
  ],
  patientBills: {},
  patientConditions: {}
};
