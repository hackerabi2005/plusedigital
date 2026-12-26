# Glass Visual System Specification

## Purpose

Defines Dentagram's light frosted-glass visual language - background, translucent surface tiers, fallbacks, contrast and performance limits - and how it is applied to the app shell, Login page, and Clinic Dashboard.

## Requirements

### Requirement: Ambient gradient app background
Every authenticated page and the Login page SHALL render on a soft teal/mint gradient background with large blurred color orbs behind content, fixed to the viewport so it does not scroll with content. Orbs SHALL drift slowly only when motion is allowed.

#### Scenario: Background visible behind glass surfaces
- **WHEN** a doctor opens the Dashboard at 1440x900
- **THEN** the gradient and at least two color orbs are visible through the header, sidebar, and cards

#### Scenario: Orbs stay still under reduced motion
- **WHEN** the operating system reports `prefers-reduced-motion: reduce`
- **THEN** the orbs render in fixed positions with no animation

### Requirement: Frosted glass surface tiers
The shell header, sidebar/drawer, content cards, modals, popovers, dropdowns, and toasts SHALL render as translucent frosted surfaces with background blur, a light hairline border, a top inner highlight, and a soft layered shadow. Overlays (modals, popovers) SHALL be visibly more opaque and elevated than base cards.

#### Scenario: Cards render as glass
- **WHEN** a card is displayed on any page
- **THEN** it has a translucent background, a blurred backdrop, a light border, and rounded corners consistent with the existing card radius

#### Scenario: Modal sits above cards
- **WHEN** a modal opens over the Dashboard
- **THEN** the backdrop dims and blurs the page and the modal surface is more opaque than the cards beneath it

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

### Requirement: Solid fallback when glass is unavailable or unwanted
The system SHALL render opaque surfaces with the same layout, borders, and shadows when the browser lacks backdrop blur support or the user prefers reduced transparency. On viewports <= 768px, blur strength SHALL be reduced and blur SHALL be limited to the header, drawer, and overlays.

#### Scenario: Browser without backdrop blur
- **WHEN** the page loads in a browser that does not support backdrop blur
- **THEN** cards, header, and modals render as solid light surfaces and all content remains readable

#### Scenario: Reduced transparency preference
- **WHEN** the user's system reports `prefers-reduced-transparency: reduce`
- **THEN** glass surfaces render opaque

#### Scenario: Phone keeps scrolling smooth
- **WHEN** the Dashboard is opened on a 390x844 viewport
- **THEN** content cards render without backdrop blur and the header and drawer use reduced blur

### Requirement: Glass Login page
The Login page SHALL present the sign-in form on a centered glass card over the ambient background with the Dentagram logo, title, privacy note, fields, and primary Sign In button styled in the glass system, preserving all existing controls and validation. On `<=768px`, the password visibility toggle SHALL meet `>=44×44px` touch target sizing and the legal/admin footer SHALL wrap cleanly without orphaned separator dots.

#### Scenario: Login renders in glass
- **WHEN** a visitor opens `/account/login` at 1440x900
- **THEN** the sign-in card is translucent over the gradient background and all existing controls (Login ID, Password, Show/Hide, Forgot Password, Sign In, Admin Portal, Privacy, Terms) are present

#### Scenario: Login fits a phone
- **WHEN** a visitor opens `/account/login` at 390x844
- **THEN** the card fits the viewport width with no horizontal scroll

#### Scenario: Mobile login keeps password toggle reachable and footer free of orphaned separators
- **WHEN** a visitor opens `/account/login` at 390x844
- **THEN** the password Show/Hide toggle measures `>=44×44px` and the footer links (`Privacy Policy`, `Terms of Service`, `Admin Portal`) wrap cleanly with zero trailing orphaned `·` separator

### Requirement: Glass Clinic Dashboard
The Clinic Dashboard SHALL render its header bar, actionable KPI strip, Appointment Slots, Clinic Schedule, Recently Added Patients, and 15-Day Clinic Activity panels as glass cards with clear section headings and consistent spacing, while keeping the existing single-viewport triage layout, ambient gradient, `-webkit-backdrop-filter` + `backdrop-filter` declarations, opaque fallbacks, and mobile `<=768px` card blur cap.

#### Scenario: Dashboard panels in glass
- **WHEN** a doctor opens `/home/index` at 1440x900
- **THEN** all dashboard panels render as glass cards with updated compact slot hierarchy and unambiguous active tab styling, while preserving `prefers-reduced-motion`, `prefers-reduced-transparency`, and `-webkit-backdrop-filter` compatibility

#### Scenario: No regression on mobile
- **WHEN** a doctor opens `/home/index` at 390x844
- **THEN** panels stack without horizontal overflow, content cards render without backdrop blur, the header/drawer use reduced blur (`<=8px`), and all actions remain reachable

### Requirement: Glass contrast parity for inline Quick-Book popover and Undo toast
The anchored inline Quick-Book popover and transient Undo toast SHALL render on elevated frosted-glass surfaces (Tier 2 opacity with both `-webkit-backdrop-filter` and `backdrop-filter`) that fall back cleanly to solid opaque surfaces when backdrop blur is unsupported or `prefers-reduced-transparency: reduce` is enabled.

#### Scenario: Undo toast and Quick-Book remain legible under reduced transparency
- **WHEN** `prefers-reduced-transparency: reduce` is enabled and an Undo toast or Quick-Book popover opens
- **THEN** the overlay renders on a solid opaque surface with crisp borders and `>=4.5:1` text contrast
