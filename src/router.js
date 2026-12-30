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
  '/patient/refundpayment',
  '/patient/editbill',
  '/patient/voidbill',
  '/patient/deletebill',
  '/patient/delete',
  '/patient/deletepatientfile',
  '/patient/updateestimate',
  '/patient/saveconsent',
  '/patient/saveannotations',

  // Waitlist & CSV Import & Billing Settings
  '/waitlist/add',
  '/waitlist/update',
  '/waitlist/delete',
  '/api/import/csv',
  '/settings/billing/save',
  '/inventory/meta',

  // Dental chairside mutations
  '/dental/deleteestimate',
  '/dental/editprescription',
  '/dental/deleteprescription',
  '/dental/addprocedure',
  '/dental/updateprocedure',
  '/dental/deleteprocedure',
  '/dental/addprescription',
  '/dental/applypackage',
  '/dental/rxkits/save',
  '/dental/rxkits/delete',
  '/dental/completeconsultation',
  '/dental/reopenconsultation',
  '/dental/deletearchnote',
  '/dental/patientdentaldetailconditions',
  '/dental/updatecondition',
  '/dental/deletecondition',
  '/dental/perio/save',
  '/dental/addendum/save',
  '/dental/procedure/stage',
  '/dental/note/lock',

  // Billing / Wallet / Schedules / EOD / Presentation
  '/patient/wallet/add',
  '/patient/wallet/apply',
  '/patient/schedule/save',
  '/patient/schedule/pay',
  '/patient/creditnote',
  '/patient/estimate/approve-to-procedures',
  '/billing/eod/close',

  // First-party aggregate telemetry, clinic logo/signature delete, staff & family links
  // (GET/POST/DELETE /api/clinic-logo and /api/clinic-signature handled directly)
  '/api/events',
  '/api/clinic-logo/delete',
  '/api/clinic-signature/delete',
  '/api/staff/save',
  '/api/staff/delete',
  '/api/staff/toggle',
  '/api/patients/family/link',

  // Lab, inventory links/deduction & compliance mutations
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
  '/inventory/link/save',
  '/inventory/link/delete',
  '/inventory/deduct',
  '/compliance/sterilization/save',
  '/compliance/sterilization/delete',
  '/compliance/waste/save',
  '/compliance/waste/delete',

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

const MUTATING_POST_ONLY_PATTERNS = [
  /^\/settings\/[a-z]+\/(?:update|delete)$/
];

function isPostOnlyRoute(pathname) {
  if (MUTATING_POST_ONLY_PATHS.has(pathname)) return true;
  return MUTATING_POST_ONLY_PATTERNS.some((re) => re.test(pathname));
}

module.exports = {
  MUTATING_POST_ONLY_PATHS,
  MUTATING_POST_ONLY_PATTERNS,
  isPostOnlyRoute
};
