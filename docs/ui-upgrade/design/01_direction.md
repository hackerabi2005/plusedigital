# Design Direction & Architectural Strategy (Task A2)
**Pulse Dental Practice Management System (`mydigitalclinic.net` Modernization)**
**Date**: October 30, 2026
**Target Path**: `docs/ui-upgrade/design/01_direction.md`
**Status**: [Proposed] Blueprint for Clinical Architecture

---

## 1. Executive Summary & Problem Framing
The current application presentation is a 2015-era Bootstrap 3 dashboard patched over time with conflicting overrides, low-contrast palettes (such as legacy aqua `#3ac0bd` with a failing 1.94:1 contrast ratio on white), and an emergency 75px layout injection (`GLOBAL_LAYOUT_FIX`). Clinic staff operate under high cognitive load: front-desk receptionists rapidly intake patients and schedule operatories, while dental surgeons and chair-side assistants navigate odontograms and medical alerts with gloved hands on tablets.

This document evaluates three strategic design paths and details the recommended **Clean Modern Clinical** architecture.

---

## 2. Comparison of Design Alternatives

| Dimension | Option 1: Cosmetic Re-skin | Option 2: Clean Modern Clinical (Recommended) | Option 3: Complete SPA Rewrite |
|---|---|---|---|
| **Core Architecture** | Keep Bootstrap 3 DOM; inject CSS variables | Route-isolated clean semantic HTML/CSS (`--ui-*`) + Native `<dialog>` | Rewrite client into React/Vue/Next.js SPA |
| **Visual Quality** | Outdated boxy 2015 tables with newer colors | Calm, spacious, vector-sharp clinical workstation | Modern, but high risk of visual regressions |
| **Eliminates `GLOBAL_LAYOUT_FIX`** | No; legacy markup still collapses without 75px hack | **Yes**; modern CSS grid/flex shell resolves spacing naturally | Yes |
| **Touch Target Ergonomics** | Poor; retains cramped <28px links and buttons | **Excellent**; enforces 44px-48px chair-side touch targets | Good |
| **Accessibility (WCAG 2.2 AA)** | Partial; cannot fix underlying DOM structure or zoom locks | **Full Compliance**; semantic `<main>`, skip links, 4.5:1+ contrast | Full Compliance |
| **Risk to Backend (69 APIs)** | Low | **Zero**; keeps identical DOM IDs, names, and AJAX payloads | **High**; breaks form serializations and jQuery hooks |
| **Implementation Velocity** | Fast (3-4 weeks) but leaves severe technical debt | **Predictable (12-13 weeks)**, safe allowlist rollout | Long (24+ weeks) with high abandonment risk |

### Recommendation & Rationale
We recommend **Option 2: Clean Modern Clinical**.
Option 1 fails to address clinical safety (buried allergy flags, clipped tables, touch failures on iPads) and preserves fragile CSS collisions. Option 3 violates core project constraints by discarding 64,600 lines of proven clinic scripts and risking breaking changes across 69 backend endpoints. Option 2 provides a pristine, accessible, and high-performance clinical interface while guaranteeing 100% behavioral parity through the per-page allowlist engine.

---

## 3. Clinical Mood, Personality & Ergonomics
- **Mood**: Calm, hygienic, precise, trustworthy, and distraction-free. Avoids loud saturated marketing gimmicks; uses purposeful clinical signaling (Teal for focus, Amber for scheduling pending, Crimson for medical alerts).
- **Visual Polish**: Crisp SVG iconography (Tabler icons), generous whitespace, subtle 1px border dividers (`var(--ui-border)`), soft elevation shadows, and rounded 6px-8px clinical containers.

---

## 4. Dual-Density Ergonomics (Desk vs. Chair-side)
Clinical PMS software serves two radically distinct operating contexts:
1. **Front-Desk Compact Density (`density="compact"`)**:
   - *Target Viewports*: 1440px+ multi-monitor desktop setups.
   - *Users*: Receptionists, Billing Officers, Practice Managers.
   - *Parameters*: 32px-36px table rows, 13px/14px typography, tight 8px cell padding, condensed multi-patient queue cards. Enables viewing 25+ patient appointments without excessive vertical scrolling.
2. **Chair-side Touch Density (`density="roomy"`)**:
   - *Target Viewports*: 768px - 1024px iPads and operatory all-in-one touch screens.
   - *Users*: Dentists, Dental Surgeons, Chair-side Assistants wearing surgical gloves.
   - *Parameters*: 48px minimum touch targets, 15px/16px typography, large vector odontogram cells (minimum 36px x 48px per tooth), persistent sticky emergency alert banners, and thumb-accessible bottom action sheets.

---

## 5. Theming & Color Strategy
- **Baseline Release (Phase 1-5)**: **Clinical Light Theme** as the authoritative default. Clinical healthcare settings require high ambient light readability under bright dental operatory examination lights.
- **Color Temperature**: Crisp clinical white (`#FFFFFF`) with cool slate-gray secondary surfaces (`#F8FAFC`, `#F1F5F9`) to eliminate eye fatigue from harsh 100% white glare.
- **Future Dark Mode Readiness**: All color tokens are defined via semantic CSS custom properties (`--ui-bg-surface`, `--ui-text-primary`, `--ui-border`). Phase 5 will include dark mode variable mapping for low-light night-shift operatories without requiring markup changes.

---

## 6. Tablet & Mobile Responsive Behavior
- **Desktop (1440px+)**: Permanent 240px left navigation sidebar with full icon + text hierarchy; primary workspace with multi-pane split view (e.g. Odontogram on left, Procedure/Remedy drawer on right).
- **Tablet Landscape / Portrait (768px - 1024px)**: Sidebar smoothly collapses to a 64px compact icon rail with hover/focus tooltips. Modals automatically expand to 90vw; tables become horizontally scrollable with sticky left patient column.
- **Mobile (390px - 480px)**: Sidebar shifts to an off-canvas slide-out drawer triggered by a standard top-left hamburger button. Multi-column tables transform into vertically stacked card records. Sticky bottom navigation bar for high-frequency actions (Search, Schedule, Add Patient).
- **Strict Viewport Policy**: Completely remove `user-scalable=no` and `maximum-scale=1` across all templates to restore native browser zoom for visually impaired clinicians.
