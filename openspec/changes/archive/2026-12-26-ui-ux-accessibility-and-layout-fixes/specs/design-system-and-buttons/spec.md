# Spec Delta: design-system-and-buttons

## MODIFIED Requirements

### Requirement: Standardized three-tier control height and button hierarchy
The system SHALL render inputs, selects, and buttons at aligned height tiers (`36px` desktop, `42px` primary/auth `md`, and `44px` minimum touch target on all viewports `<=768px`, including `768×1024` tablets) with clear visual hierarchy across primary, teal outline, neutral secondary, and warning/danger actions. Raw checkboxes and radios SHALL stay compact (`<=24px`) inside `>=44px` `<label>` targets on `<=768px`.

#### Scenario: Inline form controls align vertically
- **WHEN** a user views an inline form row on Expenses, Inventory, Fees, or Consultation Billing/Rx
- **THEN** text inputs, select dropdowns, and action buttons in the same row share the same `36px` height and align cleanly without jagged height offsets

#### Scenario: Table row actions stay compact and properly weighted
- **WHEN** a table renders row actions or pagination (such as Lab Partners, Lab Orders, Appointments, Search, or Invoices)
- **THEN** interactive controls render at `>=36px` desktop (`>=44px` on `<=768px` mobile action clusters) and destructive actions (`Delete`, `Void`) use warning/danger outline styling rather than solid primary fill

#### Scenario: Tablet 768x1024 and mobile 390x844 controls meet 44px touch targets without giant checkboxes
- **WHEN** a user opens Patients Directory, Calendar, Settings, Clinic Posters, Patient Guides, Dashboard, Laboratory, or Patient Connect at `768×1024` or `390×844`
- **THEN** every interactive button, select, input, pagination link, filter pill, and primary row link measures `>=44×44px` (or `>=44px` height for full-width inputs/links), and checkboxes/radios render visually compact (`<=24px`) inside `>=44px` clickable label targets

## ADDED Requirements

### Requirement: Consistent z-index elevation hierarchy
The system SHALL enforce a single non-overlapping z-index elevation hierarchy across all sticky headers, drawers, floating action buttons, popovers, modals, tooltips, and toasts so higher-priority overlays never render behind lower-priority layers.

#### Scenario: Undo toasts and tooltips remain visible above open modals and drawers
- **WHEN** a notification or Undo toast or tooltip triggers while a modal dialog, Visit Cart drawer, or Calendar quick popover is open
- **THEN** the toast and tooltip render visually above the modal backdrop, modal dialog, drawer, and popover without clipping or occlusion

#### Scenario: Sidebar drawer and modal backdrops outrank page-level floating triggers
- **WHEN** a user opens the off-canvas navigation drawer on Consultation or opens an Edit Appointment modal from a Calendar quick popover
- **THEN** the navigation drawer renders above page-level floating buttons (such as the Visit Cart trigger) and the modal backdrop renders strictly above the Calendar quick popover
