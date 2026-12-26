# Spec Delta: patient-workspace-and-billing

## MODIFIED Requirements

### Requirement: Streamlined single-bar Patient Directory
The Patients Directory (`/home/search`) SHALL provide a single full-width live search bar (`Name, mobile, or file #`) with compact filters (`Branch` and segmented `Active | Deactivated | All` pills), hide pagination chrome when zero patients exist, expose `>=36px` desktop / `>=44px` mobile row actions (`Consult`, `Book`, `Bill`), and prefill the Add Patient modal from any active search query to eliminate re-typing.

#### Scenario: Directory search and empty state stay clutter-free
- **WHEN** a clinic with 0 patients opens `/home/search`
- **THEN** only the single live search bar, segmented status pills, and one clean empty-state `+ Add Patient` CTA are shown without a 5-field sidebar, fake sample patients, or `Show 10 entries` pagination controls

#### Scenario: Searching an unregistered patient prefills Add Patient modal
- **WHEN** a receptionist types a phone number (e.g., `9876543210`) or full name (e.g., `Ananya Rao`) into `/home/search` and clicks `+ New Patient`
- **THEN** the unified Add Patient modal opens with `Mobile` prefilled for phone queries or `First Name` / `Last Name` prefilled for name queries
