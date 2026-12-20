# Spec Delta: Glass Visual System

## MODIFIED Requirements

### Requirement: Readable content on glass
All text, icons, form controls, table rows, tonal slot chips, break dividers, day density micro-bars, Undo toasts, and inline Quick-Book popovers on glass surfaces SHALL keep WCAG AA contrast (>= 4.5:1 for body text, >= 3:1 for large text and UI boundaries) against the worst-case background behind them. Dense data areas (tables, forms, odontogram, invoices) SHALL use a near-opaque inner surface.

#### Scenario: Table text stays legible
- **WHEN** a data table is shown inside a glass card over the brightest orb
- **THEN** row text measures at least 4.5:1 contrast against its rendered background

#### Scenario: Inputs remain distinct
- **WHEN** a form is shown on a glass card
- **THEN** inputs show a clearly visible boundary and keep the existing teal focus ring

#### Scenario: Scheduling micro-surfaces preserve WCAG AA contrast
- **WHEN** a doctor views active session tabs, tonal slot chips, the `Break` divider, day fill micro-bars, or the inline Quick-Book popover over ambient orbs
- **THEN** text and critical status labels measure at least 4.5:1 contrast and pair color with text or icon indicators

### Requirement: Glass Clinic Dashboard
The Clinic Dashboard SHALL render its header bar, actionable KPI strip, Appointment Slots, Clinic Schedule, Recently Added Patients, and 15-Day Clinic Activity panels as glass cards with clear section headings and consistent spacing, while keeping the existing single-viewport triage layout, ambient gradient, `-webkit-backdrop-filter` + `backdrop-filter` declarations, opaque fallbacks, and mobile `<=768px` card blur cap.

#### Scenario: Dashboard panels in glass
- **WHEN** a doctor opens `/home/index` at 1440x900
- **THEN** all dashboard panels render as glass cards with updated compact slot hierarchy and unambiguous active tab styling, while preserving `prefers-reduced-motion`, `prefers-reduced-transparency`, and `-webkit-backdrop-filter` compatibility

#### Scenario: No regression on mobile
- **WHEN** a doctor opens `/home/index` at 390x844
- **THEN** panels stack without horizontal overflow, content cards render without backdrop blur, the header/drawer use reduced blur (`<=8px`), and all actions remain reachable

## ADDED Requirements

### Requirement: Glass contrast parity for inline Quick-Book popover and Undo toast
The anchored inline Quick-Book popover and transient Undo toast SHALL render on elevated frosted-glass surfaces (Tier 2 opacity with both `-webkit-backdrop-filter` and `backdrop-filter`) that fall back cleanly to solid opaque surfaces when backdrop blur is unsupported or `prefers-reduced-transparency: reduce` is enabled.

#### Scenario: Undo toast and Quick-Book remain legible under reduced transparency
- **WHEN** `prefers-reduced-transparency: reduce` is enabled and an Undo toast or Quick-Book popover opens
- **THEN** the overlay renders on a solid opaque surface with crisp borders and `>=4.5:1` text contrast
