# Spec Delta: navigation-and-findability

## MODIFIED Requirements

### Requirement: Grouped expanded sidebar with zero-FOUC persistence and subroute active parity
The desktop sidebar (`>=1200px`) SHALL default to an expanded `220px` grouped rail with `36px` items (`44px` touch), independent scrolling, sticky `Collapse` footer, zero-FOUC persistence, separated `Sign Out`, density toggle, and accurate active highlighting across subroutes (`Patients` for `/patientconnect/index`). On `<=991px`, a closed off-canvas sidebar drawer SHALL be non-interactive and excluded from keyboard focus order.

#### Scenario: Doctor opens any subroute and sees active navigation feedback
- **WHEN** a doctor navigates to `/home/profile`, `/home/faq`, `/home/support`, `/home/drugs`, `/home/clinicalnotes`, `/inventory/index`, `/patientconnect/index`, or `/patient/addpatientfile`
- **THEN** the corresponding parent navigation item remains visibly active (`Patients` for `/patientconnect/index`, never `Settings`) without clearing after client-side load or HTMX swap

#### Scenario: Sidebar Account and Collapse controls stay reachable on 1280x720 laptops
- **WHEN** a doctor loads any authenticated route at `1440×900` or `1280×720`
- **THEN** the `Collapse` footer remains pinned inside the viewport, `Sign Out` is visually separated from `Account & Backup`, and all `ACCOUNT` links (`Settings`, `Account & Backup`, `Sign Out`) are visible or cleanly scrollable without clipping

#### Scenario: Closed offscreen sidebar drawer is unreachable via keyboard Tab on tablet and mobile
- **WHEN** a user presses `Tab` on any authenticated route at `900×800`, `768×1024`, or `390×844` while the sidebar drawer is closed
- **THEN** focus never lands on the drawer close button or offscreen sidebar navigation links, and opening the drawer restores visibility and keyboard focusability cleanly

### Requirement: Single-row mobile topbar and universal Ctrl+K Command + Patient jump bar
The topbar SHALL occupy a single `56px` mobile bar and open the `Ctrl+K` Command + Patient finder as a centered `640px` keyboard-navigable modal (zero horizontal scroll, unclipped descriptions, `<=2` inline actions per patient row), alongside restrained `+ New Patient` and `+ Book` triggers without currency controls. On `<=991px` viewports where desktop search is hidden, `Ctrl+K` (or `Cmd+K`) SHALL open and focus mobile search.

#### Scenario: Doctor jumps directly to a module or action via Ctrl+K
- **WHEN** a doctor presses `Ctrl+K` or clicks the top search bar and types `"bill"`, `"rx"`, `"lab"`, `"fees"`, `"expense"`, `"payment"`, `"recall"`, or a patient name
- **THEN** a centered `640px` modal surfaces matching Quick Jump Actions and patient rows with zero horizontal scrolling, unclipped subtitles, and `Enter` (Consultation/Action) / `Shift+Enter` (Patient Detail) keyboard navigation

#### Scenario: Collapsed desktop search placeholder fits without clipping
- **WHEN** a doctor views the topbar on `>=992px` while search is unfocused and empty
- **THEN** the search placeholder text fits cleanly inside the collapsed pill width with zero mid-word truncation

#### Scenario: Mobile topbar preserves vertical viewport space
- **WHEN** a user opens any clinic route on a `768×1024` tablet or `390×844` mobile screen
- **THEN** the menu toggle, search trigger, quick action, and account menu fit inside a unified `56px` top bar without a second stacked search header or 3 competing Add/Book trigger clusters

#### Scenario: Ctrl+K opens and focuses mobile search on tablet and mobile viewports
- **WHEN** a user presses `Ctrl+K` (or `Cmd+K`) on an authenticated route at `900×800`, `768×1024`, or `390×844`
- **THEN** the mobile search bar opens, its search input receives keyboard focus, and typing a patient name displays live results
