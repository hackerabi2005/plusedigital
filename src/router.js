// Centralized POST-only route registry for strictly-mutating endpoints.
// Do NOT add dual GET-panel / POST-save endpoints here.
const MUTATING_POST_ONLY_PATHS = new Set([
  // Pre-auth logout routes (also enforced explicitly before auth gate)
  '/account/logoff',
  '/admin/logout',

  // Home / Queue / Appointments / Bills
  '/home/patientcheckin',
  '/home/patientcheckout',
  '/home/patientremovecheckin',
  '/home/deletepatientqueue',
  '/home/appointmentstatus',
  '/home/updatebill',

  // Calendar mutations
  '/calendar/saveevent',
  '/calendar/deleteevent',
  '/calendar/blockevent',
  '/calendar/deleteblockevent',
  '/calendar/unblockevent',

  // Patient mutations
  '/patient/sendcommunication',
  '/patient/payment',
  '/patient/savepatientnote',
  '/patient/savebill',
  '/patient/saveestimate',
  '/patient/activateestimate',
  '/patient/estimate/convert',
  '/patient/deactivate',
  '/patient/deactivatepatient',
  '/patient/activate',
  '/patient/editprescription',
  '/patient/deleteprescription',
  '/patient/updateprocedure',
  '/patient/deleteprocedure',
  '/patient/applypackage',
  '/patient/savepatientlaborder',
  '/patient/addpatienttoqueue',
  '/patient/updatepatientactive',
  '/patient/addpatientmedicalconditionspk',
  '/patient/editpersonalinformationpk',
  '/patient/editcontactdetailpk',
  '/patient/editotherinformationpk',
  '/patient/emailconsent',
  '/patient/addpayment',
  '/patient/editpayment',
  '/patient/editbill',
  '/patient/voidbill',
  '/patient/deletebill',
  '/patient/delete',
  '/patient/deletepatientfile',

  // Dental chairside mutations
  '/dental/deleteestimate',
  '/dental/editprescription',
  '/dental/deleteprescription',
  '/dental/addprocedure',
  '/dental/updateprocedure',
  '/dental/deleteprocedure',
  '/dental/addprescription',
  '/dental/applypackage',
  '/dental/completeconsultation',
  '/dental/deletearchnote',
  '/dental/patientdentaldetailconditions',
  '/dental/deletecondition',

  // Lab mutations
  '/lab/quickaddpatient',
  '/lab/addlaborder',
  '/lab/addlab',
  '/lab/updatepartner',
  '/lab/deletepartner',
  '/lab/updatelaborder',
  '/lab/allotfiles',
  '/lab/unallotfile',
  '/lab/updatelaborderstatus',
  '/lab/deletelaborder',

  // Patient Connect / Expenses / Inventory / Videos / Support
  '/patientconnect/addcredit',
  '/patientconnect/sendbulkpatientmessage',
  '/expense/add',
  '/expense/update',
  '/expense/delete',
  '/inventory/add',
  '/inventory/update',
  '/inventory/delete',
  '/home/submitsupport',
  '/home/videos/save',
  '/home/videos/delete'
]);

module.exports = {
  MUTATING_POST_ONLY_PATHS
};
