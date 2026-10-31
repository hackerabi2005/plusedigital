# Adversarial Challenge & Design Critique — Loop 5: Odontogram & Dental Consultation

**Audit Date**: 2026-10-31  
**Auditor**: Subagent 11 (Design Critic / Adversarial Challenger)  
**Overall Risk Assessment**: 🚨 **CRITICAL**  
**Focus Area**: Dental Consultation (`dental_consultation.html`), Odontogram Tooth Chart (`dc_section1.html`), Timeline (`dc_section6.html`)  

---

## 1. Challenge Summary

Loop 5 is the clinical centerpiece of the upgrade: modernizing the Odontogram 32-adult / 20-child tooth chart while guaranteeing **100% POST payload parity** with the legacy consultation endpoint.
Empirical stress-testing reveals that the legacy Odontogram is the single most severe accessibility failure in the entire application:
1. **Total Keyboard Inoperability of Tooth Selection**: All 104 tooth spans in `dc_section1.html` are un-focusable (`tabindex` absent, `role="button"` absent, 0 `<button>` tags). A clinician who cannot use a mouse cannot chart dental findings.
2. **Missing Screen-Reader FDI Nomenclature**: Teeth are represented as visual SVG images inside spans with no `aria-label` or text alternative. Screen-reader users hear nothing or obscure image filenames (e.g. `16.svg`).
3. **Fragile POST Payload Structure**: The underlying script collects selected tooth numbers (e.g. `16`, `21`) and condition codes via DOM ID lookups. Changing IDs like `id="16"` to `id="tooth-16"` will silently corrupt the AJAX POST payload sent to `/dental/saveconsultation`, causing data loss on the backend!
4. **Clinical Decision on Abrasion & Attrition**: Lines 705-706 in `dc_section1.html` intentionally hide "Abrasion" and "Attrition" via `.hide()` / `display: none`. This clinical decision must be strictly preserved per project specifications.
5. **Consultation Tab Strip Lacks ARIA Tab Roles**: All 6 clinical tabs (`Clinical Examination`, `Procedures`, `Prescription`, `Billing`, `Preview`, `Consultation History`) use plain `<a href="#sectionN">` without `role="tab"` or `aria-selected`.

---

## 2. Rigorous Challenges

### [CRITICAL] Challenge 1: Inaccessible `<span>` Odontogram Structure Prevents Keyboard Charting
- **Assumption Challenged**: The tooth chart can be easily made accessible by styling the existing spans.
- **Attack Scenario**: A clinician navigates using keyboard Tab or switch control. The focus cursor jumps directly from the section header past all 52 teeth into the condition dropdowns. None of the teeth can be focused, inspected, or toggled.
- **Empirical Measurement**:
  - Total teeth queried: **104**
  - Focusable teeth (`tabindex`): **0**
  - Button elements: **0**
  - Keyboard navigable: **`false`**
- **Blast Radius**: Complete WCAG SC 2.1.1 (Keyboard) failure; critical legal and regulatory violation for clinical health software.
- **Mitigation**: Update each tooth element to `<button type="button" id="NN" class="tooth" tabindex="0" role="button" aria-label="Tooth NN, [Quadrant], [Type]" aria-pressed="false">`. Attach `keydown` listeners to handle `Enter` and `Space` identically to `click`.

---

### [CRITICAL] Challenge 2: Changing Tooth DOM IDs Breaks Backend AJAX POST Payload
- **Assumption Challenged**: Modernizing the tooth chart allows renaming IDs to semantic standards (e.g. `id="tooth-fdi-16"`).
- **Attack Scenario**: A developer cleans up `id="16"` to `id="tooth-16"`. The legacy jQuery charting logic `getToothData()` or `saveConsultation()` loops through numeric IDs or relies on `$(this).attr('id')` returning raw digits `16`.
- **Blast Radius**: The POST payload sends `{"tooth": "tooth-16"}` instead of `{"tooth": "16"}`, or fails to match teeth altogether, resulting in empty or corrupted patient dental records on the backend.
- **Mitigation**: **STRICT DOM HOOK INVARIANT:** The exact DOM ID (e.g. `id="16"`, `id="N16"`) must be preserved on the interactive tooth button. All cosmetic styling must use CSS classes or data attributes (`data-tooth="16"`), never modifying the primary ID.

---

### [HIGH] Challenge 3: Unintentional Unhiding of Clinical Conditions (Abrasion / Attrition)
- **Assumption Challenged**: All conditions in the condition palette should be made visible.
- **Attack Scenario**: An agent redesigning the condition palette in `dc_section1.html` cleans up legacy CSS and removes the `display: none;` on lines 705-706.
- **Blast Radius**: Violates explicit Project Rule 6: *"Abrasion/Attrition: keep hidden (visible clinical options are a clinical decision). Log it as a decision."*
- **Mitigation**: Add automated assertion verifying that elements corresponding to Abrasion and Attrition remain hidden in DOM rendering.

---

## 3. Stress Test Results Matrix

| Scenario | Target Element | Expected Behavior | Actual Empirical Result | Status |
|---|---|---|---|:---:|
| Tooth Keyboard Focus | Teeth 11-48, 51-85 | Focusable via Tab / Arrow keys | 0/104 teeth focusable | ❌ **FAIL (BASELINE)** |
| Tooth Screen Reader Label | Tooth #16 (`#16`) | `aria-label="Tooth 16 Upper Right First Molar"` | No `aria-label` present | ❌ **FAIL (BASELINE)** |
| Tooth Space/Enter Toggle | Tooth #21 (`#21`) | Space key toggles selection | Space key scrolls page | ❌ **FAIL (BASELINE)** |
| Abrasion / Attrition State | `dc_section1.html:705-706` | Remains hidden | Hidden via inline style | ✅ PASS (Invariant maintained) |
| Consultation Tabs ARIA | 6 Section Tabs | `role="tab"`, `aria-selected` | `role: null`, `tabIndex: null` | ❌ **FAIL (BASELINE)** |
| Odontogram Touch Targets | Teeth at 768px viewport | $\ge 44\text{px}$ touch bounding box | 26/44 consultation targets fail | ❌ **FAIL (BASELINE)** |

---

## 4. Actionable Directives for Loop 5 Builders
1. Convert `<span id="NN" class="tooth">` to `<button type="button" id="NN" class="tooth">` while preserving exact numeric IDs.
2. Provide explicit FDI international numbering and accessible names in `aria-label`.
3. Support keyboard `Enter` and `Space` key triggers on every tooth button.
4. Add WAI-ARIA tab pattern (`role="tablist"`, `role="tab"`, `role="tabpanel"`) to the 6 consultation section headers.
