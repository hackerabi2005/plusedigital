# Modern UI Upgrade: Default Decisions Log (DECISIONS.md)

This document records the default architecture and design decisions enacted during the UI modernization project across all 10 verification loops.

---

## 1. Architectural Direction
- **Decision**: Route-isolated semantic HTML/CSS modernization using `--ui-*` design tokens layered onto existing templates, migrated incrementally via the `MIGRATED_ROUTES` allowlist in `server.js`.
- **Alternative Considered**: Full Single Page Application (SPA) rewrite (React/Vue).
- **Rationale**: Preserves 100% contract parity, existing DOM IDs, form field names, and AJAX payloads for all 69 backend endpoints without regression risks.

## 2. Visual Theme & Multi-Density Spacing
- **Decision**: Clean Modern Clinical light palette (`--ui-bg-page: #f8fafc`, `--ui-primary: #0284c7`, `--ui-text-main: #0f172a`). Tokens structured with CSS custom properties so dark mode tokens can be seamlessly added in future iterations.
- **Density Scaling**:
  - Compact density for desktop displays (1440px+): 32-36px interactive targets, high information density.
  - Roomy density for chair-side tablets and mobile (390px - 1024px): 44px+ minimum interactive touch targets, mobile collapsible sidebar rail.

## 3. Clinical Invariant: Abrasion and Attrition Conditions
- **Decision**: Kept hidden in `cleaned-partials/dc_section1.html` (`display: none !important;`).
- **Rationale**: Clinical options visible to dentists represent clinical workflow decisions. Preserved exact baseline behavior as verified in Loop 1 and Loop 5.

## 4. Vendor Branding Decoupling
- **Decision**: Replaced visible legacy vendor branding (`mydigitalclinic.net`, "Pulse PMS", "Pulse Digital Clinic") with neutral clinical placeholder ("Digital Dental Clinic").
- **Local Isolation**: Zero external redirects or vendor links; replaced external payment/deal links with safe in-app routes (`/account/login`, `javascript:void(0)`).

## 5. Hermetic Asset System & Font Licensing
- **Decision**: 100% offline hermetic execution. Zero external requests to CDNs or font servers.
- **Icons**: 34 local SVG clinical icons embedded under `captured-public-assets/Content/ui/icons/` with recorded open licenses.
- **Typography**: Local Atkinson Hyperlegible (OFL) and Noto Sans Tamil (OFL) with fallback stacks.

## 6. Legacy Layout Fix & Navigation Unhiding
- **Decision**: Cleanly decoupled legacy `GLOBAL_LAYOUT_FIX`. All 16 routes registered in `MIGRATED_ROUTES` allowlist.
- **Unhidden Elements**: `#menuAppointmentList`, `#menuSearch`, and `#bulkMessage` are natively displayed in `shell.css` without relying on `!important` server injection hacks.
