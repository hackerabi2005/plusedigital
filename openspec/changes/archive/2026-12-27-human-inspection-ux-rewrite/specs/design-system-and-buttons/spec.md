# Spec Delta

## MODIFIED Requirements

### Requirement: Consistent z-index elevation hierarchy
The system SHALL enforce a single non-overlapping z-index elevation hierarchy across all sticky headers, drawers, sticky Consultation bottom bars and peek sheets, floating action buttons, popovers, modals, tooltips, and toasts so higher-priority overlays never render behind lower-priority layers and the mobile Consultation bottom bar never collides with bottom navigation chrome.

#### Scenario: Undo toasts and tooltips remain visible above open modals and drawers
- **WHEN** a notification or Undo toast or tooltip triggers while a modal dialog, Consultation peek sheet, or Calendar quick popover is open
- **THEN** the toast and tooltip render visually above the modal backdrop, modal dialog, peek sheet, and popover without clipping or occlusion

#### Scenario: Sidebar drawer and modal backdrops outrank page-level floating triggers
- **WHEN** a user opens the off-canvas navigation drawer on Consultation or opens an Edit Appointment modal from a Calendar quick popover
- **THEN** the navigation drawer renders above the sticky Consultation bottom bar and page-level floating triggers, and the modal backdrop renders strictly above the Calendar quick popover
