# Adversarial Challenge & Design Critique — Loop 6: Remaining 10 Screens

**Audit Date**: 2026-10-31  
**Auditor**: Subagent 11 (Design Critic / Adversarial Challenger)  
**Overall Risk Assessment**: 🚨 **HIGH**  
**Focus Area**: Login, Reports, Settings, Search, Profile View, Social, Patient Connect, Support, FAQ, Videos  

---

## 1. Challenge Summary

Loop 6 migrates the 10 secondary and auxiliary screens. Adversarial analysis highlights critical vulnerabilities across these modules:
1. **Login Gateway 100% Touch Target Failure**: Every single interactive element on `/account/login` (18/18) is under 44px height. The "Forgot Password?" link is a mere 14px high, and input fields lack visible `:focus-visible` outlines.
2. **Social Hub Extreme Overflow (28 Off-Screen Elements)**: The greeting card and poster gallery on `/social/index` suffers severe grid clipping at 640px (200% zoom), hiding download and share actions. 89% of touch targets are sub-44px.
3. **Videos Heavy Template Bloat (803 KB)**: `videos.html` is an 803 KB monolithic file containing inline base64 assets and repetitive card structures, causing layout thrashing on lower-power clinic tablets.
4. **Search Page Empty-State Deficit**: When searches return 0 results or filters match no patients, the page displays a raw blank table without an accessible `<div class="empty-state">` explanation or guidance.
5. **FAQ Accordion Screen-Reader Inaccessibility**: FAQ question toggles lack `aria-expanded="true/false"` and `aria-controls`, meaning screen readers cannot announce whether answers are expanded or collapsed.

---

## 2. Rigorous Challenges

### [HIGH] Challenge 1: Login Gateway Inaccessible on Mobile / Clinic Check-In Kiosks
- **Assumption Challenged**: The login page is simple and requires little modernization.
- **Attack Scenario**: Patient or staff uses a touch kiosk or iPad. Small target heights (14px-34px) lead to repeated login failures due to mis-typing or accidental clicks on "Forgot Password?".
- **Empirical Measurement**:
  - Touch target violations: **18 / 18 (100%)**
  - Input field heights: 34px (threshold: 44px)
  - "Forgot Password?" link height: 14px
  - Suppressed focus outlines: 30 elements (`outlineStyle: none`)
- **Blast Radius**: Frustration and lockout at clinic check-in terminals.
- **Mitigation**: Expand form controls to `min-height: 48px`, font size $\ge 16\text{px}$ to prevent iOS auto-zoom, and provide a 2px high-contrast teal focus ring (`--ui-color-brand-primary`).

---

### [HIGH] Challenge 2: Videos Library (803 KB) Induces Memory Pressure & Layout Lag
- **Assumption Challenged**: `videos.html` operates smoothly within standard limits.
- **Attack Scenario**: Clinician navigates to `/home/videos` on an operatory tablet. The 803 KB template with dozens of un-lazy-loaded video previews creates DOM bloat and scroll stuttering.
- **Blast Radius**: Slow page load; potential browser tab crash on low-memory chair-side tablets.
- **Mitigation**: Extract video metadata into externalized JSON, implement virtual scrolling or pagination, and add `loading="lazy"` to all image previews.

---

### [MEDIUM] Challenge 3: FAQ Accordions Violate WAI-ARIA Disclosure Pattern
- **Assumption Challenged**: Bootstrap collapse plugins handle accessibility automatically.
- **Attack Scenario**: Visually impaired user navigates FAQ items. Assistive technology reads the question title but cannot determine if the answer panel is visible or hidden.
- **Empirical Measurement**:
  - 0 accordion headers contain `aria-expanded` in raw template.
  - 0 accordion headers contain `aria-controls`.
- **Blast Radius**: Blind users cannot tell whether clicking an item succeeded in revealing information.
- **Mitigation**: Add `aria-expanded="false"`, `role="button"`, and `aria-controls="collapseAnswerN"` to all accordion triggers.

---

## 3. Stress Test Results Matrix

| Scenario | Route / Module | Expected Behavior | Actual Empirical Result | Status |
|---|---|---|---|:---:|
| Login Touch Target Compliance | `/account/login` | 100% targets $\ge 44\text{px}$ | 18/18 targets fail (100%) | ❌ **FAIL (BASELINE)** |
| Social Hub 200% Zoom Reflow | `/social/index` | 0 elements clipped | 28 elements off-screen | ❌ **FAIL (BASELINE)** |
| Search 0-Result State | `/home/search` | Accessible empty message | Raw empty table | ❌ **FAIL (BASELINE)** |
| FAQ Accordion ARIA | `/home/faq` | `aria-expanded` toggles | Attribute absent | ❌ **FAIL (BASELINE)** |
| Videos Template Size | `/home/videos` | Target under 300 KB | Actual size: 803 KB | ⚠️ **HEAVY TEMPLATE** |
| Patient Connect AJAX Count | `/patientconnect/index` | Preserves recipient calculation | Script hooks preserved | ✅ PASS |

---

## 4. Actionable Directives for Loop 6 Builders
1. Re-architect `/account/login` with 48px input touch targets and prominent focus indicators.
2. Refactor Social Hub into a flexible CSS grid with `max-width: 100%` and horizontal scrolling tags.
3. Add accessible empty-state components (`.ui-empty-state`) to Search, Reports, and Support.
4. Add ARIA disclosure attributes to all FAQ accordions.
