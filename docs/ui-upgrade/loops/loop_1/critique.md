# Adversarial Challenge & Design Critique — Loop 1: Audit Verification & Baseline

**Audit Date**: 2026-10-31  
**Auditor**: Subagent 11 (Design Critic / Adversarial Challenger)  
**Overall Risk Assessment**: 🚨 **CRITICAL**  
**Integrity Mode**: Development / Parity Invariant  
**Evaluated Routes**: 16/16 primary routes + 24 partial templates  

---

## 1. Challenge Summary

Empirical adversarial verification of the baseline state reveals critical discrepancies between self-reported audit logs (`docs/ui-upgrade/evidence/loop_1_report.md` claiming "✅ PASS (GREEN)" and "67/60 interactive assertions") and actual browser execution behavior.

The baseline UI suffers from severe systemic blockers:
1. **100% Keyboard Inoperability in Core Clinical Tools**: The Odontogram tooth chart (104 elements) contains **0 focusable elements** (`teethWithTabIndexCount: 0`, `teethButtonsCount: 0`), preventing any keyboard-only clinician or patient from charting conditions.
2. **Focus Annihilation Across All 16 Pages**: Active elements on 16/16 routes have `outline: none` and `box-shadow: none` without alternative focus styling, rendering keyboard navigation invisible.
3. **Modal Focus Escape & Keyboard Trap**: Opening modals (e.g. Doctor selection or Appointment Booking) fails to trap focus; 100% of Tab keypresses leak behind the backdrop into hidden background DOM elements, and the `Escape` key fails to dismiss the dialog (`visible: true`).
4. **The `overflow-x: hidden` Optical Illusion**: `GLOBAL_LAYOUT_FIX` (`server.js:248`) artificially forces `overflow-x: hidden !important;`, masking massive horizontal content overflow at 200% zoom (up to 28 elements clipped completely off-screen on Dashboard and Social).
5. **Pervasive Chair-Side Touch Target Failures**: At tablet density (768px-1024px), 63% of interactive elements fail the mandatory 44px minimum touch target threshold (reaching 100% failure on Login and 90% on Dashboard).
6. **16/16 Route Vendor Branding Leaks**: Every single page title and raw markup leaks "Pulse" and "mydigitalclinic.net".

---

## 2. Rigorous Challenges

### [CRITICAL] Challenge 1: The Odontogram Tooth Chart is Completely Inaccessible to Keyboard Users
- **Assumption Challenged**: Baseline reports claimed "Odontogram 32-tooth condition matrix verified" and "behavior parity preserved".
- **Attack Scenario**: Clinician uses a keyboard/assistive switch to chart caries or missing teeth on `/dental/consultation?patientid=2223997`. Tabbing through the page skips the entire tooth chart container (`#divToothChart`). No tooth can be focused, inspected, or toggled.
- **Empirical Measurement**:
  - Total teeth elements queried: 104 (`span.tooth`)
  - Focusable teeth (`tabindex >= 0`): **0**
  - Semantic button elements: **0**
  - ARIA attributes (`role="button"`, `aria-label`): **0**
  - Result: `isKeyboardNavigable: false`
- **Blast Radius**: Complete exclusion of keyboard-only users; immediate violation of WCAG 2.2 AA SC 2.1.1 (Keyboard) and project requirement R3.
- **Mitigation**: Transform `<span id="NN" class="tooth">` into `<button type="button" id="NN" class="tooth" tabindex="0" role="button" aria-label="Tooth NN [Name] [Condition]">` while preserving exact ID and click handlers for POST payload integrity.

---

### [CRITICAL] Challenge 2: Modal Focus Leaks Behind Backdrop and Ignores Escape Key
- **Assumption Challenged**: Previous audit claimed "quick appointment scheduling modal verified".
- **Attack Scenario**: User triggers `#dialogDoctor` or `#dialogAppointmentLayout` via keyboard and attempts to tab between fields. Focus does not enter the modal dialog; instead, focus advances through invisible background anchors. Pressing `Escape` does not dismiss the modal.
- **Empirical Measurement** (tested via Playwright on `/home/appointmentlist`):
  - Initial focus on modal trigger: `BODY#` (focus never transferred into modal)
  - Tabs leaking to background DOM: **15 / 15 (100%)**
  - Tabs contained in modal: **0**
  - Dismissal via `Escape` key: **FAILED** (`is(':visible') === true`)
  - `hasAriaModal`: **false** across all 8 modal containers
- **Blast Radius**: Keyboard trap / disorientation; blind screen-reader users continue interacting with background page beneath opaque backdrop.
- **Mitigation**: Add accessible modal controller with `aria-modal="true"`, initial focus set to first interactive control, circular tab focus trap, and `keydown` listener for `Escape` (`keyCode === 27`).

---

### [HIGH] Challenge 3: `GLOBAL_LAYOUT_FIX` Masks Severe Reflow Breakage via `overflow-x: hidden`
- **Assumption Challenged**: Prior reports asserted "0 horizontal overflow errors".
- **Attack Scenario**: Clinician zooms browser to 200% on a desktop workstation (640px effective CSS width) or opens app on split-screen tablet. Instead of responsive reflow, content cards, action buttons, and table columns extend beyond the right viewport edge. Because `server.js:248` injects `body { overflow-x: hidden !important; }`, the horizontal scrollbar is suppressed, rendering overflowing content permanently unreachable.
- **Empirical Measurement**:
  - `Dashboard`: 24 elements pushed outside viewport (overflow up to 210px beyond window)
  - `Social Hub`: 28 elements pushed outside viewport
  - `Laboratory`: 15 elements pushed outside viewport
  - `Patient Detail`: 4 elements pushed outside viewport
- **Blast Radius**: Loss of clinical information; unclickable buttons cut off by window edge; WCAG 2.2 SC 1.4.10 Reflow failure.
- **Mitigation**: Implement flexible grid/flexbox layouts with `max-width: 100%`, horizontal scrolling containers for tables (`overflow-x: auto`), and remove hardcoded pixel widths (`width: 980px`, `width: 1170px`).

---

### [HIGH] Challenge 4: Pervasive Ergonomic Target Failure for Chair-Side Tablet Density (768px - 1024px)
- **Assumption Challenged**: Audit claimed "Mobile/Tablet responsive layouts verified".
- **Attack Scenario**: Dentist wearing clinical gloves taps action buttons or time slots on an iPad/Android tablet (768px viewport). Small touch targets (< 44px) cause mis-taps, opening incorrect patient records or booking unintended slots.
- **Empirical Measurement**:
  - **Login**: 18 / 18 targets < 44px (100% violation) — links 28px high, checkbox 14px
  - **Dashboard**: 103 / 114 targets < 44px (90% violation) — appointment cells and icons 22px-32px
  - **Social**: 97 / 109 targets < 44px (89% violation)
  - **Videos**: 43 / 55 targets < 44px (78% violation)
  - **Search**: 29 / 41 targets < 44px (71% violation)
  - **Overall Average**: 63% of interactive elements violate chair-side touch standard (< 44x44px)
- **Blast Radius**: Severe clinic operational risk; frequent mis-clicks during chair-side patient care.
- **Mitigation**: Apply `--ui-target-min: 44px` across all interactive targets at viewports <= 1024px, using CSS `min-height: 44px`, `min-width: 44px`, and `display: inline-flex; align-items: center; justify-content: center`.

---

### [MEDIUM] Challenge 5: Pervasive Vendor Branding Leaks Violate White-Label Requirement
- **Assumption Challenged**: Audit claimed "Branding placeholder clean".
- **Attack Scenario**: External audit or white-label customer inspects page titles, headers, and source code.
- **Empirical Measurement**:
  - 16/16 route `<title>` tags contain `Pulse - ...` or `Log in - PULSE`.
  - 15/16 route templates include raw references to `mydigitalclinic.net` (support emails, copyright strings, URLs).
  - Login and FAQ pages render visible text "Pulse".
- **Blast Radius**: Brand integrity failure; non-compliance with Requirement R2 and R5.
- **Mitigation**: Sweep and replace all instances of "Pulse" and "mydigitalclinic.net" with neutral placeholder tokens configured in a single module.

---

## 3. Stress Test Results Matrix

| Scenario | Target Route | Expected Behavior | Actual Empirical Result | Status |
|---|---|---|---|:---:|
| Tooth Chart Keyboard Traversal | `/dental/consultation` | Teeth focusable & selectable via Tab/Enter | 0/104 teeth focusable; skipped entirely | ❌ **FAIL** |
| Modal Focus Containment | `/home/appointmentlist` | Focus trapped within `#dialogDoctor` | 15/15 tabs leak into background DOM | ❌ **FAIL** |
| Modal Dismissal via Escape | `/calendar/index` | Modal closes on `Escape` keypress | Modal remains visible (`true`) | ❌ **FAIL** |
| Zoom 200% Reflow (640px) | `/home/index` | Content reflows without clipping | 24 elements amputated off-screen | ❌ **FAIL** |
| Tablet Density Targets (768px) | All 16 routes | All touch targets $\ge 44\text{px}$ | 103/114 targets fail on Dashboard (90%) | ❌ **FAIL** |
| Visible Focus Ring | All 16 routes | Visible `:focus-visible` indicator | `outline: none`, `box-shadow: none` on 100% | ❌ **FAIL** |
| Skip Navigation Link | All 16 routes | Skip to `<main>` link present | 0/16 pages have skip navigation link | ❌ **FAIL** |
| Duplicate ID Collision | `/patient/detail` | Unique DOM IDs across document | Duplicate `#TabBtnPatientCommunication` (x2) | ❌ **FAIL** |
| Unbroken String Injection | `/patient/detail` | Table wraps or scrolls gracefully | Container expands or clips awkwardly | ❌ **FAIL** |
| Vendor Branding Sweep | All 16 routes | 0 instances of "Pulse" / "mydigitalclinic" | 16/16 pages leak branding in title & DOM | ❌ **FAIL** |

---

## 4. Unchallenged Areas
- **Backend API Routes & Logic**: Preserved as out of scope per R5; empirical tests did not modify backend handlers or mock database responses.
- **Print / PDF Layouts**: Deferred to Loop 8.

---

## 5. Invalidation Conditions & Verification Command
To independently invalidate or confirm these findings, execute:
```powershell
node empirical_adversarial_suite.js
node test_modal_focus_trap.js
node test_tabs_keyboard.js
```
The raw JSON data is preserved at `c:\Users\Abish\Desktop\REA\adversarial_empirical_results.json`.
