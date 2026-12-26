# Spec Delta: operations-and-clinic-polish

## MODIFIED Requirements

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
