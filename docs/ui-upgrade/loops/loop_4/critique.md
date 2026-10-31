# Adversarial Challenge & Design Critique — Loop 4: Calendar & Patient Detail

**Audit Date**: 2026-10-31  
**Auditor**: Subagent 11 (Design Critic / Adversarial Challenger)  
**Overall Risk Assessment**: 🚨 **HIGH**  
**Focus Area**: Interactive Calendar, Quick Booking Modal, Patient Detail EMR, Laboratory  

---

## 1. Challenge Summary

Loop 4 redesigns the dense clinical management modules: Interactive Calendar (`calendar.html`), Quick Booking Modal (`bookappointment.html`), Patient Detail EMR (`patient_detail.html`), and Laboratory (`lab.html`).
Key empirical vulnerabilities identified:
1. **Duplicate DOM ID Collision `#TabBtnPatientCommunication`**: `patient_detail.html` contains two distinct elements sharing the identical ID `TabBtnPatientCommunication` (lines 1696 and 1809), with one using `href="#"` and the other `href="javascript:void(0)"`. This causes jQuery selector ambiguity and document invalidation.
2. **Calendar Grid Collapse at 200% Zoom / 768px Viewport**: FullCalendar / custom grid headers overlap time slots; hourly appointment blocks become illegible when scaled.
3. **Laboratory Table Reflow Failure (15 Off-Screen Elements)**: The work order status table in `lab.html` clips 15 elements beyond the viewport at 640px width under `overflow-x: hidden`.
4. **Calendar Modal Proliferation (8 Dialogs Without Focus Trapping)**: 8 distinct modal dialogs exist on `calendar.html`, none possessing `aria-modal="true"`, accessible labeling, or keyboard escape handlers.

---

## 2. Rigorous Challenges

### [CRITICAL] Challenge 1: Duplicate `#TabBtnPatientCommunication` Breaks DOM Uniqueness & Query Bindings
- **Assumption Challenged**: All DOM IDs in patient detail templates are unique and safe.
- **Attack Scenario**: Script or assistive tech targets `$('#TabBtnPatientCommunication')`. In browsers complying with standard DOM query selectors, only the first instance is selected, leaving the second communication trigger inert or causing event handler collisions.
- **Empirical Measurement**:
  - `document.querySelectorAll('#TabBtnPatientCommunication').length === 2` confirmed in DOM.
  - Instance 1: `<a href="#" id="TabBtnPatientCommunication">`
  - Instance 2: `<a href="javascript:void(0)" id="TabBtnPatientCommunication">`
- **Blast Radius**: Patient communication drawer / SMS history fails to open or triggers unpredictable jQuery behavior.
- **Mitigation**: Disambiguate the second ID to `#TabBtnPatientCommunication_Secondary` or change to a shared class `.tab-btn-patient-communication`, while preserving the primary ID for the legacy click handler at line 4207.

---

### [HIGH] Challenge 2: Calendar Time Grid Collapses and Blocks Booking on Small Screens
- **Assumption Challenged**: The calendar displays comfortably across all screen widths.
- **Attack Scenario**: Clinician uses tablet in portrait mode (768px) or zooms desktop to 200%. The 7-column week view compresses time cells to less than 20px width, causing appointment text to overlap into unreadable vertical slivers.
- **Blast Radius**: Clinicians cannot distinguish patient appointments, leading to double-booking or scheduling errors.
- **Mitigation**: Implement automatic responsive view switching: default to Day view or Agenda List view on screens $\le 768\text{px}$, reserving 7-day grid view for $\ge 1024\text{px}$.

---

### [HIGH] Challenge 3: Laboratory Table Clips Order Status Actions (15 Off-Screen Elements)
- **Assumption Challenged**: Lab work orders table is fully responsive.
- **Attack Scenario**: Clinician checks lab results on a tablet or zoomed desktop. At 640px viewport, action buttons ("Receive", "Deliver", "Edit") spill beyond the right edge and are amputated by `overflow-x: hidden`.
- **Empirical Measurement**:
  - 15 visible elements have `right > 645px` on `/lab/laboratory`.
- **Blast Radius**: Clinician cannot update lab status or record delivery of dental crowns/dentures.
- **Mitigation**: Wrap the lab table in `<div class="ui-table-responsive" tabindex="0" role="region" aria-label="Laboratory Work Orders">` with `overflow-x: auto` and sticky action columns.

---

## 3. Stress Test Results Matrix

| Scenario | Target Element | Expected Behavior | Actual Empirical Result | Status |
|---|---|---|---|:---:|
| DOM ID Uniqueness Check | `#TabBtnPatientCommunication` | Exactly 1 element with this ID | Exactly 2 elements with this ID | ❌ **FAIL (DUPLICATE ID)** |
| Calendar Modals Audit | 8 modals on `calendar.html` | All have `aria-modal="true"` | 0/8 have `aria-modal` | ❌ **FAIL (BASELINE)** |
| Laboratory Reflow at 640px | Work orders table | Full table data viewable | 15 elements clipped off-screen | ❌ **FAIL (BASELINE)** |
| Calendar Touch Targets (768px) | 24 interactive controls | All targets $\ge 44\text{px}$ | 12/24 targets fail (50%) | ❌ **FAIL (BASELINE)** |
| 100-Char Patient Name Stress | Patient Detail Header | Text wraps without clipping | Header expands cleanly | ✅ PASS (Robust container) |

---

## 4. Actionable Directives for Loop 4 Builders
1. Resolve duplicate `#TabBtnPatientCommunication` ID without breaking the jQuery click handler.
2. Add automatic view-switching or horizontal scroll containers to the calendar grid for $\le 768\text{px}$ viewports.
3. Wrap all tables in `lab.html` and `patient_detail.html` in accessible scrolling containers.
