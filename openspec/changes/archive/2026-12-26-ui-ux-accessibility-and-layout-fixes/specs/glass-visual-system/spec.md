# Spec Delta: glass-visual-system

## MODIFIED Requirements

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
