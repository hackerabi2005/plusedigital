# Spec Delta: Design System and Buttons

## Purpose

Establish a consistent visual button hierarchy, aligned form-control sizing, clean calendar/alert styling, and overflow-free responsive tables across desktop and mobile viewports.

## ADDED Requirements

### Requirement: Standardized three-tier control height and button hierarchy
The system SHALL render inputs, selects, and buttons at aligned height tiers (`28px` compact/`.btn-xs`, `36px` standard form `sm`, and `42px` primary/auth `md`) and enforce clear visual differentiation between primary solid CTAs, teal outline actions (`.btn-outline-primary`), neutral secondary actions (`.btn-outline-secondary`), and warning/destructive outline actions (`.btn-outline-warning`, `.btn-outline-danger`).

#### Scenario: Inline form controls align vertically
- **WHEN** a user views an inline form row on Expenses, Inventory, Fees, or Consultation Billing/Rx
- **THEN** text inputs, select dropdowns, and action buttons in the same row share the same `36px` height and align cleanly without jagged height offsets

#### Scenario: Table row actions stay compact and properly weighted
- **WHEN** a table renders compact row actions (such as Lab Partners, Lab Orders, Appointments, or Invoices)
- **THEN** `.btn-xs` renders at compact height (`28px` desktop, `36px` mobile action cluster) and destructive actions (`Delete`, `Void`) use warning/danger outline styling rather than solid primary fill

### Requirement: Overflow-free mobile tables and restrained row action density
On viewports `<=768px`, responsive tables and cards SHALL keep all rows, headers, checkboxes/radios (via `44px` label targets), and inline action clusters within the `390px` viewport without horizontal row overflow, while crowded desktop table rows collapse secondary actions into a `More` menu.

#### Scenario: Mobile card tables fit without clipping or giant stacked buttons
- **WHEN** a user opens Lab, Reports, Fees, Expenses, Inventory, or Appointments on a `390x844` viewport
- **THEN** zero table rows or headers exceed the viewport width, empty-state rows render cleanly separated from column labels, and card action buttons wrap inline instead of stretching to 100%-width stacked blocks

#### Scenario: Appointment row actions avoid horizontal crowding
- **WHEN** an appointment row is rendered in `/home/appointmentlist`
- **THEN** only primary visit-flow actions (`Check In`/`Check Out`, `Consult`) appear directly while secondary status changes (`Reschedule`, `Complete`, `No-Show`, `Cancel`) open from a `More` action menu

### Requirement: Consistent FullCalendar and alert layout styling
The system SHALL style FullCalendar week/day grids and today highlights using Dentagram surface tokens and ensure inline alert banners do not stretch inner emphasized text elements across the full width.

#### Scenario: Consultation billing alert renders natural inline spacing
- **WHEN** an invoice is created in Consultation Billing
- **THEN** the confirmation banner displays natural inline spacing between the invoice code, amounts, and status link without stretching gaps across the container
