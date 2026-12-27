# Operations and Clinic Polish Specification

## Purpose

Eliminate redundant controls, broken media thumbnails, stuck diagnostics, prefilled dummy form values, and misleading local-storage copy across Reports, Patient Guides, Support, Settings, and Profile views.

## Requirements

### Requirement: Tab-only Reports with universal CSV export
Reports (`/report/reports`) SHALL use 8 deduplicated module tabs, present one horizontal filter bar (`DD/MM/YYYY` dates, presets, `Print`, unclipped `Search Keyword`, single `Export CSV`), isolate primary CTA styling by rendering `Apply` as an outline button while auto-applying select filter changes, provide 1-click recovery links in empty report tables, and export formula-safe UTF-8 CSVs matching active filters.

#### Scenario: Doctor exports any report module cleanly
- **WHEN** a doctor selects any of the 8 report tabs (Patient, Appointments, Billing & Financial, Lab Orders, Clinical Procedures, Clinic Expenses, Inventory Stock, Follow-ups)
- **THEN** only the 8 deduplicated tab buttons and one consistent horizontal filter bar (`DD/MM/YYYY` dates, unclipped search placeholder) are shown and clicking `Export CSV` downloads a formula-safe UTF-8 CSV matching all active filters

#### Scenario: Patient report presets meet click budget and Follow-ups offer WhatsApp recall
- **WHEN** a user picks `This Month` on the Patient report tab or views due rows on Follow-ups
- **THEN** Patient report presets (`Today | This Week | This Month`) apply and export CSV in at most `4` clicks (down from `8`), and Follow-ups rows with valid phones offer a 1-click `wa.me` recall icon

#### Scenario: Changing a Patient report select filter auto-applies without competing primary CTA
- **WHEN** a user changes Gender, Clinic Branch, or Status on `/report/reports`
- **THEN** the report refreshes automatically without requiring a separate click on `Apply`, `Apply` uses outline styling, and empty report modules show a 1-click link to add the first record

### Requirement: Reliable Patient Guides thumbnails and live Support diagnostics
Patient Guides (`/home/videos`) SHALL display clean category SVG posters with wrapped non-truncated titles printed once per card and show duration badges only when a video URL is attached, and Support (`/home/support`) SHALL resolve its live clinic store summary with accurate Cloud-Synced status.

#### Scenario: Guides and Support pages show zero broken visual placeholders
- **WHEN** a user opens `/home/videos` or `/home/support`
- **THEN** every guide card shows crisp category artwork with full wrapped titles, no duplicate card titles, no fake video durations when no video URL is attached, and Support displays live Cloud-Synced clinic record counts

### Requirement: Placeholder-driven Ops forms and accurate Cloud-Synced copy
Expenses (`/home/expenses`) and Inventory (`/inventory/index`) SHALL remove `Back to Account`, align form fields with displayed columns (`SKU`/`Reorder Level`/`-1`/`+1`; `Date`/`Notes`) using `placeholder=` hints, prevent double-submit during inline edits, dismiss inline edit panels on `Escape` with focus return for rapid batch entry, and display accurate cloud persistence copy across Account, Support, and FAQ.

#### Scenario: Ops forms prevent accidental dummy submissions and reflect cloud storage
- **WHEN** a doctor opens Expenses, Inventory, Alert Details, or Profile & Backup
- **THEN** no `Back to Account` button appears on Operations pages, forms show `placeholder=` hints and match displayed table columns (`SKU`/`Reorder Level`, `Date`/`Notes`), and status/reset/FAQ copy accurately describes isolated cloud persistence with zero stale `"Local Patient Data"`, `"Local Schedule Sync"`, `"offline"`, or `"workstation"` text

#### Scenario: Reversible Expense and Inventory deletes offer Undo protection
- **WHEN** a doctor deletes an expense or inventory record
- **THEN** the system eliminates silent zero-confirm loss by showing a `6–8s` Undo toast (`Ctrl+Z`) restoring the deleted record cleanly

#### Scenario: Inline Expense and Inventory edits guard double-submits and support Escape
- **WHEN** a user saves or cancels an inline edit on `/home/expenses` or `/inventory/index` (or presses `Escape`)
- **THEN** the submit button disables with `aria-busy="true"` while saving, `Escape` closes the inline edit panel, and focus returns to the primary entry field for batch entry

### Requirement: Horizontal Laboratory filter bar and Expected Delivery Date
Laboratory (`/lab/laboratory`) SHALL align `All Lab Partners`, `All Statuses`, and `Search` in a single horizontal filter bar, separate `Lab Orders` and `Lab Partners` cleanly, and support an `Expected Delivery Date` field on lab orders with overdue highlighting.

#### Scenario: Creating and filtering lab orders with due dates
- **WHEN** a user opens `/lab/laboratory` and creates a lab order
- **THEN** the filter bar renders horizontally with bounded select chevrons and the order form captures an optional `Expected Delivery Date` (with `+3d`/`+7d` quick chips) displayed in the orders table and mirrored with `Overdue` badges in Lab reports

### Requirement: Actionable WhatsApp Web recall in Patient Connect
Patient Connect (`/patientconnect/index`) SHALL interpolate a realistic sample name (e.g., `Ravi Kumar`) in the Live Preview when the clinic has 0 patients (never rendering literal `{Patient Name}`), remove contradictory wallet instructions while automated SMS gateways remain disabled, and provide a 1-click `Send via WhatsApp Web` (`wa.me`) action for due recall/follow-up messages.

#### Scenario: Live preview interpolates sample patient name and supports WhatsApp Web send
- **WHEN** a doctor opens `/patientconnect/index` in an empty or populated clinic
- **THEN** the preview interpolates both `{Patient Name}` and `{Clinic Name}` cleanly, inactive SMS gateway cards stay collapsed under `"Optional Future Add-ons"`, an explicit recall recipient queue reports skipped rows (e.g., `"2 skipped: no phone"`), and clicking `Send via WhatsApp Web` opens an editable draft in at most `2` clicks without auto-sending

### Requirement: High-resolution PNG export and simplified categories on Clinic Posters
Clinic Posters (`/social/index`) SHALL group posters into 4 clean category tabs (`All`, `Festivals`, `Health Days`, `Dental Tips`) alongside search, eliminate 3×–4× title repetition on cards, and export `1080×1080` PNG images (via HTML Canvas) in addition to SVG so posters upload directly to WhatsApp Status and Instagram.

#### Scenario: Doctor downloads a WhatsApp-ready PNG poster
- **WHEN** a doctor clicks `Download PNG` on any poster in `/social/index`
- **THEN** the browser downloads a crisp `1080×1080` `.png` file branded with the clinic details

### Requirement: Streamlined Onboarding and readable Settings controls
Doctor Onboarding (`/onboarding/profile`) SHALL surface only the 4 essential required fields upfront (`Doctor Name`, `Clinic Name`, `Phone`, `Primary Branch`) with optional registration/address/branch details collapsed behind a secondary section, Master Settings (`/home/settings`) SHALL remove the oversized Quick Money Converter hero, and Settings → Users (`/home/users`) SHALL size the `Role` `<select>` so `"Doctor / Clinic Admin"` renders without truncation.

#### Scenario: New doctor completes onboarding in 4 fields and sees untruncated Role select
- **WHEN** a newly provisioned doctor opens `/onboarding/profile` or an admin opens `/home/users`
- **THEN** onboarding shows 4 primary fields above the fold with a real `4/4` progress indicator, live letterhead preview, password slash toggle, and optional fields clearly marked skippable, while the `Role` dropdown displays `"Doctor / Clinic Admin"` cleanly

### Requirement: Unified Lab patient combobox, R2 honesty, and click-rate budget
Laboratory SHALL provide a unified patient combobox in Lab Order creation, switch the header primary CTA dynamically on `Lab Partners`, support 1-click `Mark Received`, replace literal `value="0"` cost defaults with neutral placeholders, and hide disabled binary uploaders when R2 storage is disabled (keeping graceful `503` endpoints). Inventory SHALL include a `Low Stock Only` filter chip.

#### Scenario: Creating and receiving a lab order meets click budget
- **WHEN** a user creates a lab order using the unified combobox and `+7d` chip and later marks it received
- **THEN** the flow completes in at most `4` clicks (down from `8`), and disabled R2 binary uploads display an honest availability notice rather than a broken dropzone

### Requirement: Categorized Settings, FAQ search, poster fallback, and Admin login slash toggle
Master Settings SHALL group navigation tiles into 4 clear categories with setup indicators. FAQ (`/home/faq`) SHALL provide live search filtering. Clinic Posters (`/social/index`) SHALL display a clean fallback/retry state on broken poster images. Admin Login (`/admin/login`) SHALL provide an accessible password visibility slash toggle matching Doctor Login, and Admin Doctor provisioning (`/admin/doctors`) SHALL show a `"Shown once — save securely"` credential reminder.

#### Scenario: Poster image errors and FAQ lookups recover smoothly
- **WHEN** a poster image fails to load on `/social/index` or a user searches a keyword on `/home/faq`
- **THEN** the poster renders a clean fallback card with retry option instead of a broken image icon, and FAQ filters matching answers immediately

### Requirement: Currency conversion preview and honest analytics transparency
Changing the clinic currency in Profile & Backup (`/home/profile`) SHALL display a conversion/display impact preview before applying. Reports, Exports, and Patient Connect SHALL disclose skipped rows and active filters transparently, and static logo/SVG asset versions across Admin, Onboarding, and Consultation SHALL stay synchronized to prevent stale cached visuals.

#### Scenario: Switching clinic currency previews impact before confirmation
- **WHEN** a doctor selects a different clinic currency in `/home/profile`
- **THEN** the UI previews how existing amounts will display under the selected currency before the change is applied and preserves 1-click unrestricted backup export

### Requirement: Single canonical 4-stage Lab Order pipeline and shared Lab & Stock subnav
Each Lab Order row on `/lab/laboratory` SHALL expose strictly one canonical 4-stage status control (`Ordered → Try-In → Ready → Fitted`) matched by the Lab status filter dropdown, surface a 1-click `Clear` chip when filters are active, provide a 1-click `+ Add Lab Partner` CTA when Lab Partners is empty, center Lab modals cleanly, and share navigation with `/inventory/index`.

#### Scenario: Assistant updates a lab order stage through one unified control
- **WHEN** a user views the `Lab Orders` table on `/lab/laboratory`
- **THEN** each row displays one 4-stage pipeline control (`Ordered`, `Try-In`, `Ready`, `Fitted`) with zero competing `<select>` dropdown or redundant `Mark Received` button, and clicking a stage persists immediately

#### Scenario: Add Lab Order modal centers cleanly and Lab/Inventory share navigation
- **WHEN** a user clicks `+ Add Lab Order` at `1280×800` or switches from Lab to `Inventory Stock`
- **THEN** the modal renders horizontally centered within a full-viewport backdrop with its footer accessible, and `/home/inventory` provides direct tabs back to `Lab Orders` and `Lab Partners`

#### Scenario: Filtering Lab Orders by canonical stage and clearing filters takes one click
- **WHEN** a user filters `/lab/laboratory` by `Try-In`, `Ready`, or `Fitted` (or views an empty Lab Partners tab)
- **THEN** the status filter matches canonical 4-stage values accurately, an inline `Clear` button resets active filters in one click, and an empty Lab Partners view offers a 1-click `+ Add Lab Partner` CTA

### Requirement: Plain-language clinic storage copy and template-first Patient Connect layout
Disabled file upload notices across Patient Detail, Consultation, and Laboratory SHALL use plain clinical language without internal infrastructure identifiers (`"R2"`, `"CLINIC_FILES"`). Patient Connect (`/patientconnect/index`) SHALL place message template selection above the 1:1 WhatsApp recall queue.

#### Scenario: Disabled file upload notice uses plain clinic wording
- **WHEN** a doctor views file upload areas while binary storage is not enabled
- **THEN** the UI displays a calm plain-English clinic notice with zero references to `"R2"` or `"CLINIC_FILES"`

#### Scenario: Patient Connect follows template-then-send flow
- **WHEN** a doctor opens `/patientconnect/index`
- **THEN** the message template selector and editable draft appear above the 1:1 WhatsApp recall queue so selecting a template immediately updates the row `WhatsApp` links below

### Requirement: Tenant-scoped clinic logo storage, cached serving, and unified letterhead
The system SHALL store each clinic's logo in a dedicated tenant-scoped table (`clinic_logos`), accept PNG and JPG uploads only (validated by magic bytes and MIME type), serve logos via a strictly tenant-scoped cached route (`GET /api/clinic-logo` with `Cache-Control` and `ETag`), and reuse the shared clinic letterhead across Onboarding preview, `Print Rx`, `Invoice/Receipt`, and `Case Paper`.

#### Scenario: Uploading a valid PNG or JPG logo updates clinic letterhead across printouts
- **WHEN** a clinic uploads a valid PNG or JPG logo in Profile/Settings
- **THEN** the server validates magic bytes and MIME type, persists the logo under the clinic's `tenant_id` in `clinic_logos`, serves it from `GET /api/clinic-logo` with `Cache-Control` and `ETag` headers, and renders it in the shared letterhead on `Print Rx`, `Invoice/Receipt`, and `Case Paper` (falling back cleanly to a text-only letterhead when unset)

#### Scenario: Non-PNG/JPG uploads such as SVG or HTML are rejected
- **WHEN** a user attempts to upload an `.svg`, `.html`, or spoofed-extension file as a clinic logo
- **THEN** the server rejects the upload with a `400` validation error and does not store the payload

#### Scenario: Clinic A cannot access Clinic B's logo
- **WHEN** an authenticated session for Clinic A requests `GET /api/clinic-logo` while Clinic B has an uploaded logo
- **THEN** Clinic A receives only its own logo (or `404`/empty when unset) and never sees Clinic B's logo bytes or `ETag`
