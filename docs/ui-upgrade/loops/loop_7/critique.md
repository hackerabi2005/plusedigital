# Adversarial Challenge & Design Critique — Loop 7: WCAG 2.2 AA & Tamil i18n

**Audit Date**: 2026-10-31  
**Auditor**: Subagent 11 (Design Critic / Adversarial Challenger)  
**Overall Risk Assessment**: 🚨 **CRITICAL**  
**Focus Area**: WCAG 2.2 AA Compliance, Semantic Landmark Structure, Tamil Typography  

---

## 1. Challenge Summary

Loop 7 audits and remediates systemic accessibility and internationalization defects.
Adversarial empirical testing confirms that the legacy application violates numerous Level A and AA WCAG 2.2 criteria:
1. **Universal Absence of Skip Links (SC 2.4.1)**: **0 of 16 pages** provide a skip navigation link (`hasSkipLink: false` on 16/16 routes). Keyboard users are forced to tab through dozens of redundant header and sidebar links on every single page load before reaching core page content.
2. **Missing Semantic `<main>` Container and Heading Hierarchies (SC 1.3.1)**: Redesigned templates must wrap main content in `<main id="main">` with a single unique `<h1>` element. Baseline templates use deeply nested `<div>` wrappers and multiple uncoordinated `<h3>` or `<h4>` tags without a primary `<h1>`.
3. **Universal Focus Ring Annihilation (SC 2.4.7)**: All interactive elements on 16/16 pages suppress native focus outlines (`outline: none`) without custom fallback focus styles.
4. **Hermetic Tamil Typography Requirement**: The application requires local Tamil font support for clinic staff and patients, but must remain 100% hermetic (no external Google Fonts or CDN requests).

---

## 2. Rigorous Challenges

### [CRITICAL] Challenge 1: Absence of Skip Navigation Links Traps Keyboard Users in Header Loops
- **Assumption Challenged**: Users can easily tab to page content.
- **Attack Scenario**: A motor-impaired clinician navigating via mouth stick or single-switch enters `/patient/detail`. To reach clinical notes, they must tab through 25+ top-nav buttons, doctor profile links, and sidebar menu items on every single page navigation.
- **Empirical Measurement**:
  - `hasSkipLink: false` across all 16 tested routes.
- **Blast Radius**: Severe ergonomic exhaustion for keyboard users; immediate WCAG 2.2 SC 2.4.1 (Bypass Blocks) failure.
- **Mitigation**: Prepend `<a href="#main" class="ui-skip-link">Skip to main content</a>` as the very first focusable element inside `<body>`. Ensure it becomes visually prominent upon `:focus`.

---

### [CRITICAL] Challenge 2: Invisible Focus Ring Violates WCAG 2.2 SC 2.4.7
- **Assumption Challenged**: Standard CSS reset `outline: none` is acceptable if click effects exist.
- **Attack Scenario**: Keyboard-only user presses Tab. The browser focuses on an input or button, but because `outlineStyle: none` and `boxShadow: none`, the screen displays zero visual difference. The user is flying blind.
- **Empirical Measurement**:
  - Outlines suppressed on 100% of tested routes (e.g. 30/30 on Login, 100/100 on Dashboard).
- **Blast Radius**: Complete disorientation for keyboard users.
- **Mitigation**: Define a universal `:focus-visible` rule in `tokens.css`:
  ```css
  :focus-visible {
    outline: 2px solid var(--ui-color-brand-primary) !important;
    outline-offset: 2px !important;
  }
  ```

---

### [HIGH] Challenge 3: Hermetic Font Loading vs CDN Leakage
- **Assumption Challenged**: Tamil fonts can be referenced via web URLs.
- **Attack Scenario**: A developer adds `@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil');`. Playwright hermetic network listeners detect an external network request, violating Hard Rule 3.
- **Blast Radius**: Immediate build gate failure for external network leak; violation of clinic data privacy boundaries.
- **Mitigation**: Download local WOFF2/TTF font files into `captured-public-assets/Content/fonts/` with a license ledger (`OFL.txt`) and reference via local `@font-face`.

---

## 3. Stress Test Results Matrix

| Scenario | WCAG SC | Expected Behavior | Actual Empirical Result | Status |
|---|---|---|---|:---:|
| Skip Link Navigation | 2.4.1 (A) | Skip to `<main>` link present | 0/16 pages have skip links | ❌ **FAIL (BASELINE)** |
| Visible Focus Indicator | 2.4.7 (AA) | Visible focus outline on Tab | `outline: none` on 16/16 routes | ❌ **FAIL (BASELINE)** |
| Semantic Landmark `<main>` | 1.3.1 (A) | Single `<main>` container | 0/16 pages use `<main>` | ❌ **FAIL (BASELINE)** |
| Single `<h1>` per Page | 1.3.1 (A) | Exactly one primary `<h1>` | Inconsistent or missing `<h1>` | ❌ **FAIL (BASELINE)** |
| Text Contrast $\ge 4.5:1$ | 1.4.3 (AA) | All text meets 4.5:1 | Secondary captions fail (3.1:1) | ❌ **FAIL (BASELINE)** |
| Hermetic Local Fonts | Hermetic Invariant | 0 external network requests | Local assets only (0 external) | ✅ PASS |

---

## 4. Actionable Directives for Loop 7 Builders
1. Inject the `.ui-skip-link` component at the top of every redesigned page template.
2. Wrap page contents in a `<main id="main">` landmark with a unique, descriptive `<h1>`.
3. Apply standard `--ui-focus-ring` tokens to `:focus-visible` across all interactive elements.
4. Ensure all text and badge combinations meet or exceed 4.5:1 contrast against their backgrounds.
