# Spec Delta: Design System and Buttons

## ADDED Requirements

### Requirement: Consistent Clinic Teal active states and centered modal backdrops
All active segmented buttons, tab pills, button-group toggles, and pagination indicators SHALL render in Dentagram Clinic Teal (`var(--ui-teal)`) with `>=4.5:1` badge contrast (zero Bootstrap blue `#007bff`/`#0d6efd`). Modal backdrops SHALL span `100vw` with centered dialogs, and `Register New Patient` SHALL visually separate `Cancel` from `Save` CTAs.

#### Scenario: Active filter pills and pagination use Clinic Teal with high-contrast badges
- **WHEN** a user views active filters or tabs on Calendar (`Week`), Appointments (`All Dates` / `All`), Laboratory (`Lab Orders` / `Lab Partners` with count badge), Patient Directory (`Active` + pagination `1`), Patient Detail (`All`), or Reports (`Patient`)
- **THEN** every active state renders in Dentagram Clinic Teal (`var(--ui-teal)`) with zero Bootstrap blue `#007bff`/`#0d6efd` fills and `>=4.5:1` readable contrast on nested count badges

#### Scenario: Form modals center cleanly and distinguish Cancel from Save actions
- **WHEN** a user opens `Add Lab Order` on `/lab/laboratory` or `Register New Patient` at `1280×800` or `862×722`
- **THEN** the backdrop covers 100% of the viewport, the dialog is horizontally centered (never docked to the left edge), and `Register New Patient` separates `Cancel` (ghost) from `Save & Close` (outline) and `Save & Book` (primary teal)
