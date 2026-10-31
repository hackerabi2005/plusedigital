# Adversarial Challenge & Design Critique — Loop 10: Final Integration & Gate Suite

**Audit Date**: 2026-10-31  
**Auditor**: Subagent 11 (Design Critic / Adversarial Challenger)  
**Overall Risk Assessment**: 🚨 **CRITICAL**  
**Focus Area**: Removal of `GLOBAL_LAYOUT_FIX`, 3x Consecutive Regression Gates, Visual Parity, Git Boundary Enforcement  

---

## 1. Challenge Summary

Loop 10 is the ultimate gatekeeper of the redesign project. It removes the crutch of `GLOBAL_LAYOUT_FIX` in `server.js` and subjects all 16 redesigned routes to a triple-run regression suite.
Adversarial stress-testing identifies the primary risks of this final phase:
1. **The `GLOBAL_LAYOUT_FIX` Removal Shockwave**: `GLOBAL_LAYOUT_FIX` (`server.js:238-258`) has three critical responsibilities:
   - Pads top content by `75px !important` to prevent the fixed header from obscuring page content.
   - Forces `#menuAppointmentList`, `#menuSearch`, and `#bulkMessage` to `display: list-item !important` (un-hiding items hidden in raw templates).
   - Enforces `body { overflow-x: hidden !important; }`.
   If any template or the shared `shell.css` failed to incorporate these rules natively, removing `GLOBAL_LAYOUT_FIX` will instantly cause top navigation headers to overlap page titles and hide sidebar menu options!
2. **Three-Run Gate Flakiness Trap**: A test that passes twice and fails once is flaky and invalidates the loop. Gate checks (`test_all_apis.js`, `check_all_page_navs.js`, `scan_all_collisions.js`, `verify_security_and_phi.js`, `interactive_click_audit.js`) must be executed three times consecutively without failure.
3. **Strict Git Diff Boundary Enforcement**: Ensuring that zero backend data routes, database models, or server logic in `server.js` were modified.
4. **Visual Parity and Zero Regressed Flows**: Ensuring every button, filter, and tab in baseline behavior remains fully operational.

---

## 2. Rigorous Challenges

### [CRITICAL] Challenge 1: Header Overlap and Menu Disappearance Upon Removing `GLOBAL_LAYOUT_FIX`
- **Assumption Challenged**: All pages have been successfully decoupled from `GLOBAL_LAYOUT_FIX`.
- **Attack Scenario**: An orchestrator comments out `GLOBAL_LAYOUT_FIX` in `server.js`. The user navigates to `/home/appointmentlist` or `/patient/detail`. Because the template relied on the injected `75px` padding, the top navigation toolbar covers the patient name, action buttons, and breadcrumbs. Furthermore, `#menuAppointmentList` disappears from the sidebar.
- **Blast Radius**: Severe visual and functional regression across all pages; critical clinical actions obscured.
- **Mitigation**: Before removing `GLOBAL_LAYOUT_FIX`, inspect `shell.css` to ensure it explicitly includes:
  ```css
  .ui-shell-main {
    padding-top: var(--ui-shell-header-height, 75px);
  }
  #menuAppointmentList, #menuSearch, #bulkMessage {
    display: list-item;
  }
  ```
  Validate with automated screenshot regression at 390px, 768px, and 1440px viewports before and after removal.

---

### [CRITICAL] Challenge 2: Flaky Assertions in 3x Consecutive Gate Verification
- **Assumption Challenged**: Passing the test suite once guarantees readiness for production.
- **Attack Scenario**: Timing-dependent click tests or network listeners pass on Run 1 and Run 2, but encounter an asynchronous race condition on Run 3.
- **Blast Radius**: False positive sign-off on unstable code.
- **Mitigation**: Hard Rule 5 mandates 3 consecutive green runs. Any failure resets the counter to 0. Log full execution outputs of all 3 runs into `docs/ui-upgrade/loops/loop_10/`.

---

### [HIGH] Challenge 3: Unauthorized Backend Changes Leaking into `server.js`
- **Assumption Challenged**: Builders only touched permitted allowlist lines.
- **Attack Scenario**: A developer debugging an API issue modifies a route handler or database query in `server.js`.
- **Blast Radius**: Immediate violation of Hard Rule 8 and Requirement R5; risk of clinical data corruption.
- **Mitigation**: Run `git diff server.js` to ensure the ONLY changes are the allowlist array and the injection skip in `sendHtml`.

---

## 3. Final Gate Checklist & Acceptance Criteria

| Gate Check Script | Invariant / Requirement | Consecutive Run 1 | Consecutive Run 2 | Consecutive Run 3 | Final Status |
|---|---|:---:|:---:|:---:|:---:|
| `test_all_apis.js` | 69/69 PASSED (0 failures, 0 timeouts) | Required | Required | Required | Pending Loop 10 |
| `check_all_page_navs.js` | 0 broken navigation links / missing targets | Required | Required | Required | Pending Loop 10 |
| `scan_all_collisions.js` | 48/48 clean (0 CSS selector collisions) | Required | Required | Required | Pending Loop 10 |
| `verify_security_and_phi.js` | 0 secrets, 0 PHI leaks, synthetic data only | Required | Required | Required | Pending Loop 10 |
| `interactive_click_audit.js` | 0 click errors across all interactive elements | Required | Required | Required | Pending Loop 10 |
| Playwright Viewport Suite | 0 console errors, 0 external leaks at 390/768/1440 | Required | Required | Required | Pending Loop 10 |
| Odontogram Keyboard Test | Teeth selectable via Tab/Enter; POST payload parity | Required | Required | Required | Pending Loop 10 |
| `GLOBAL_LAYOUT_FIX` Removed | Zero references to `layout-fix` in HTML response | Required | Required | Required | Pending Loop 10 |

---

## 4. Final Verification Command
```powershell
# 3x Gate Verification Execution
node test_all_apis.js; node check_all_page_navs.js; node scan_all_collisions.js; node verify_security_and_phi.js
git diff --stat server.js
```
