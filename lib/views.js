const {
  getTokenColor,
  apptStatusChip,
  computePatientAgeYears,
  renderClinicalTableHtml,
  createViewContext
} = require('./views/helpers');
const { formatTime12h, buildClinicSlotsForDate, buildDayScrollHtmlStatic, createHomeViews } = require('./views/home');
const { createPatientsViews } = require('./views/patients');
const { createDentalViews } = require('./views/dental');
const { createBillingViews } = require('./views/billing');
const { createLabViews } = require('./views/lab');
const { SETTINGS_SCHEMAS, injectIntoSettingsShell, createSettingsViews } = require('./views/settings');
const { createReportsViews } = require('./views/reports');
const {
  SOCIAL_POSTERS,
  PATIENT_CONNECT_PRESETS,
  buildSocialCardsHtml,
  generateSocialImageSvg,
  createMiscViews
} = require('./views/misc');

function createViews(state, tokensCss = '', env = null) {
  const ctx = createViewContext(state, tokensCss, env);
  const dental = createDentalViews(ctx);
  const home = createHomeViews(ctx, dental);
  const patients = createPatientsViews(ctx, dental);
  const billing = createBillingViews(ctx, dental);
  const lab = createLabViews(ctx);
  const settings = createSettingsViews(ctx);
  const reports = createReportsViews(ctx, {
    renderPatientAlertBadgeHtml: dental.renderPatientAlertBadgeHtml,
    buildExpensesTableHtml: billing.buildExpensesTableHtml,
    buildInventoryTableHtml: lab.buildInventoryTableHtml
  });
  const misc = createMiscViews(ctx);

  return {
    formatTime12h,
    buildClinicSlotsForDate,
    getTokenColor: (varName, fallbackRgb = 'rgb(11, 100, 102)') => getTokenColor(varName, fallbackRgb, tokensCss),
    SETTINGS_SCHEMAS,
    SOCIAL_POSTERS,
    PATIENT_CONNECT_PRESETS,
    computePatientAgeYears,
    filterAudiencePatients: misc.filterAudiencePatients,
    apptStatusChip,
    injectIntoSettingsShell,
    buildNoPatientSelectedHtml: ctx.buildNoPatientSelectedHtml,
    buildDayScrollHtml: home.buildDayScrollHtml,
    buildTodayBreakdown: home.buildTodayBreakdown,
    buildAppointmentTimingsHtml: home.buildAppointmentTimingsHtml,
    buildPopoverHtml: home.buildPopoverHtml,
    buildTodayAppointmentsHtml: home.buildTodayAppointmentsHtml,
    buildTodayCheckinsHtml: home.buildTodayCheckinsHtml,
    buildRecentActivityHtml: home.buildRecentActivityHtml,
    buildSearchPageHtml: patients.buildSearchPageHtml,
    buildDeactivatedPatientsHtml: patients.buildDeactivatedPatientsHtml,
    buildAppointmentListPage: home.buildAppointmentListPage,
    buildPatientTimelineHtml: patients.buildPatientTimelineHtml,
    buildPatientTableViewHtml: patients.buildPatientTableViewHtml,
    buildPatientBillingHtml: patients.buildPatientBillingHtml,
    buildPatientAccordionsHtml: patients.buildPatientAccordionsHtml,
    customizePatientPage: patients.customizePatientPage,
    buildDentalConditionsHtml: dental.buildDentalConditionsHtml,
    buildProceduresHtml: dental.buildProceduresHtml,
    buildPrescriptionsHtml: dental.buildPrescriptionsHtml,
    buildBillingHtml: billing.buildBillingHtml,
    buildUnifiedBillingLedgerHtml: billing.buildUnifiedBillingLedgerHtml,
    buildPreviewAndPrintHtml: billing.buildPreviewAndPrintHtml,
    buildConsultationHistoryHtml: dental.buildConsultationHistoryHtml,
    buildClinicalExamPanelHtml: dental.buildClinicalExamPanelHtml,
    buildProcedurePanelHtml: dental.buildProcedurePanelHtml,
    buildPrescriptionPanelHtml: dental.buildPrescriptionPanelHtml,
    buildBillPanelHtml: billing.buildBillPanelHtml,
    buildPatientNotesPanelHtml: dental.buildPatientNotesPanelHtml,
    buildLabOrderPanelHtml: lab.buildLabOrderPanelHtml,
    buildVitalsPanelHtml: dental.buildVitalsPanelHtml,
    buildFileReportPanelHtml: dental.buildFileReportPanelHtml,
    buildSendMessagePanelHtml: dental.buildSendMessagePanelHtml,
    buildConsentListPanelHtml: dental.buildConsentListPanelHtml,
    buildOtherInfoPanelHtml: dental.buildOtherInfoPanelHtml,
    buildDentalArchNotesPanelHtml: dental.buildDentalArchNotesPanelHtml,
    renderClinicalTableHtml,
    buildSettingsTableFragment: settings.buildSettingsTableFragment,
    buildSettingsReadOnlyRowHtml: settings.buildSettingsReadOnlyRowHtml,
    buildSettingsInlineEditRowHtml: settings.buildSettingsInlineEditRowHtml,
    buildBillingSettingsPanelHtml: settings.buildBillingSettingsPanelHtml,
    buildSettingsTabPanelHtml: settings.buildSettingsTabPanelHtml,
    renderSettingsSubPage: settings.renderSettingsSubPage,
    buildPatientCommunicationFragment: misc.buildPatientCommunicationFragment,
    buildPatientCommunicationHtml: misc.buildPatientCommunicationHtml,
    buildExpensesTableHtml: billing.buildExpensesTableHtml,
    buildInventoryTableHtml: lab.buildInventoryTableHtml,
    renderProfileSubPage: reports.renderProfileSubPage,
    buildReportModuleHtml: reports.buildReportModuleHtml,
    buildVideosListHtml: misc.buildVideosListHtml,
    buildSocialCardsHtml,
    generateSocialImageSvg: (title, category, kind = '') => generateSocialImageSvg(title, category, kind, tokensCss, state.doctor)
  };
}

module.exports = {
  createViews,
  formatTime12h,
  buildClinicSlotsForDate,
  getTokenColor,
  SETTINGS_SCHEMAS,
  SOCIAL_POSTERS,
  PATIENT_CONNECT_PRESETS,
  apptStatusChip,
  buildDayScrollHtml: buildDayScrollHtmlStatic,
  buildSocialCardsHtml,
  generateSocialImageSvg,
  renderClinicalTableHtml
};
