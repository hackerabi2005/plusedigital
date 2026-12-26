# Spec Delta: clinical-charting-and-rx

## MODIFIED Requirements

### Requirement: Compact Visit Cart line-item cards and single-open accordion
Inside the Dental Consultation Visit Cart rail, recorded procedures and prescriptions SHALL render as compact stacked line-item cards without horizontal scrolling inside the `380–520px` rail, and Visit Cart accordions SHALL default to one active section expanded at a time. On `<=1199px`, the floating `Visit Cart` trigger SHALL NOT overlap odontogram teeth, and the Follow-Up calendar button SHALL align flush with its input.

#### Scenario: Doctor views recorded procedures and prescriptions inside the narrow Visit Cart
- **WHEN** a doctor adds procedures and prescriptions and opens the Visit Cart at `1280×800` or `862×722`
- **THEN** each item renders as a readable stacked card (tooth/dosage badge, item name, net amount, inline `Edit`/`Delete`) with zero horizontal clipping

#### Scenario: Opening a Visit Cart section keeps vertical scroll calm
- **WHEN** a doctor opens Dental Consultation or expands a Visit Cart section (`Procedures`, `Rx`, or `Billing`)
- **THEN** only one Visit Cart section is expanded at a time (expanding another collapses sibling sections cleanly), keeping totals and action buttons immediately reachable

#### Scenario: Floating Visit Cart trigger never obscures odontogram teeth on tablet or mobile
- **WHEN** a doctor views the Odontogram on `/dental/consultation` at `900×800` or `390×844`
- **THEN** the `Visit Cart` trigger button does not overlap tooth `#28`, `#44`, `#45`, or any interactive tooth card, and all teeth remain unobstructed and tappable

#### Scenario: Follow-Up date calendar button aligns cleanly on tablet consultation
- **WHEN** a doctor views the Follow-Up date input group on `/dental/consultation` at `900×800`
- **THEN** the adjacent calendar picker button matches the height and vertical alignment of the `DD/MM/YYYY` Follow-Up input
