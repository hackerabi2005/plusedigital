# Spec Delta

## ADDED Requirements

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
