# Adversarial Challenge & Design Critique — Loop 3: Navigation Shell & Dashboard

**Audit Date**: 2026-10-31  
**Auditor**: Subagent 11 (Design Critic / Adversarial Challenger)  
**Overall Risk Assessment**: 🚨 **HIGH**  
**Focus Area**: Shared Navigation Shell, Dashboard (`home_index.html`), Appointment List (`appointment_list.html`)  

---

## 1. Challenge Summary

Loop 3 focuses on deploying the unified responsive navigation shell and redesigning the two highest-traffic operational screens: Dashboard and Appointment List.
Adversarial stress testing identifies critical pitfalls:
1. **Dynamic Text Replacement Fragility in `server.js`**: `server.js` injects dynamic clinic numbers via direct string replacement (e.g. `$(".todaysSchedule").html('0');` near line 425 and appointment count injections). Changing the surrounding markup or class names will silently destroy live data rendering without throwing runtime errors!
2. **Dashboard 200% Zoom Clipping (24 Off-Screen Elements)**: The 7-day appointment scroller and multi-column queue card layout overflow 640px viewports, clipping cards off-screen due to `overflow-x: hidden`.
3. **Severe Touch Target Ergonomics**: 90% of interactive targets on Dashboard and 65% on Appointment List are under 44px, causing mis-taps on tablet touchscreens.
4. **Appointment List Modal & Drawer Traps**: Expanding patient appointment rows or opening payment modals fails to maintain proper focus containment, allowing keyboard focus to wander into hidden table rows.

---

## 2. Rigorous Challenges

### [CRITICAL] Challenge 1: Template Editing Breaks Exact String Replacements in `server.js`
- **Assumption Challenged**: Template markup can be rewritten cleanly into modern HTML components.
- **Attack Scenario**: A builder replaces `<span class="todaysSchedule">0</span>` with `<div class="ui-metric-value" data-bind="schedule">0</div>`. The regex / substring match in `server.js:425` fails to find `$(".todaysSchedule").html('0');`.
- **Blast Radius**: Dynamic counts for today's appointments, queue counters, and doctor schedules remain frozen at baseline dummy numbers or fail entirely.
- **Mitigation**: Grep `server.js` for all `.replace(` occurrences targeting `home_index.html` and `appointment_list.html`. Keep all legacy class names (`.todaysSchedule`, `#todayAppointments`, etc.) intact as data hooks.

---

### [HIGH] Challenge 2: 7-Day Scroller Collapses and Cuts Off Days under Zoom 200%
- **Assumption Challenged**: The horizontal day scroller (`home_dayscroll.html`) adapts smoothly to narrow viewports.
- **Attack Scenario**: Clinician zooms to 200% (640px). The 7-day buttons overflow, but lacking a proper touch carousel or wrapping container, days 5, 6, and 7 are amputated off-screen with no scrollbar.
- **Empirical Measurement**:
  - Baseline shows 24 elements with `right > 645px` on Dashboard at 640px viewport.
- **Blast Radius**: Clinician cannot view or select upcoming appointment dates on tablet or zoomed desktop.
- **Mitigation**: Implement a responsive scroll-snap carousel container with visible prev/next arrow navigation buttons meeting $\ge 44\text{px}$ touch targets.

---

### [HIGH] Challenge 3: Inaccessible Appointment Action Drawers and Payment Modals
- **Assumption Challenged**: Collapsible appointment details and payment actions are keyboard-accessible.
- **Attack Scenario**: A keyboard user on `/home/appointmentlist` tries to expand an appointment row to view patient notes or trigger payment. Tabbing skips the chevron trigger or triggers a full page jump due to `href="#"`.
- **Empirical Measurement**:
  - Modal focus leakage: 15/15 tabs leak outside `#dialogDoctor` and `#paymentFormLayout`.
  - Zero `aria-expanded` attributes on appointment row accordions.
- **Blast Radius**: Inability to manage appointments or record patient payments via keyboard.
- **Mitigation**: Add `aria-expanded="false"`, `role="button"`, and keyboard event handlers (`keydown` for Enter/Space) on all table action drawers.

---

## 3. Stress Test Results Matrix

| Scenario | Element / Flow | Expected Behavior | Actual Empirical Result | Status |
|---|---|---|---|:---:|
| `server.js` Template String Replace | Dynamic metrics | Strings matched & replaced | Class hook preserved | ⚠️ REQUIRES RIGID PARITY |
| Day Carousel at 640px (200% zoom) | `home_dayscroll.html` | All 7 days accessible | Off-screen clipping occurs | ❌ **FAIL (BASELINE)** |
| Dashboard Touch Targets (768px) | 114 interactive items | All targets $\ge 44\text{px}$ | 103 / 114 targets fail (90%) | ❌ **FAIL (BASELINE)** |
| Appointment List Check-In | Action buttons | Focus visible, $\ge 44\text{px}$ | 22 / 34 targets fail (65%) | ❌ **FAIL (BASELINE)** |
| Payment Modal Focus Trap | `#paymentFormLayout` | Traps focus within modal | Focus leaks to background | ❌ **FAIL (BASELINE)** |

---

## 4. Actionable Directives for Loop 3 Builders
1. Preserve every DOM ID and class hook referenced in `server.js` for `home_index.html` and `appointment_list.html`.
2. Wrap the 7-day carousel in an accessible scroll container with keyboard-operable arrow buttons.
3. Enlarge all appointment action buttons and calendar slot triggers to minimum $44\text{px} \times 44\text{px}$ on tablet breakpoints.
