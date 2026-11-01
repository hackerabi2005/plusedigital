## 2026-10-31T04:58:47Z
You are Subagent 9: Accessibility, i18n & Typography Specialist for the legacy dental clinic UI redesign project at c:\Users\Abish\Desktop\REA.
Your working directory is c:\Users\Abish\Desktop\REA\.agents\teamwork\subagent_9_a11y\.
Your original request is at c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md.
Master specification: docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md.
Parent conversation ID: 9e4ece17-6bd5-4406-982d-a77ec0a9e142 (Lead Project Orchestrator).

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Your Mission:
1. Ensure full WCAG 2.2 AA accessibility across all 16 redesigned pages and 24 partials:
   - Single <h1> per page.
   - <main> landmark container on every page.
   - Skip to main content bypass link on every page.
   - Viewport zoom enabled (remove user-scalable=no, maximum-scale=1.0 locks).
   - Visible, distinct :focus-visible indicators across all interactive elements (remove universal outline:none !important).
   - Color contrast ratio >= 4.5:1 for normal text, >= 3:1 for large text / UI borders.
   - Interactive touch targets >= 24px desktop, >= 44px tablet/mobile roomy density.
2. Typography & i18n:
   - Hermetic local font files for clean modern UI and Tamil diacritic support without clipping. ZERO external Google Fonts or CDN requests.
3. Print and PDF layouts:
   - Print stylesheet rules for receipts, clinical notes, and treatment charts.
4. Apply ponytail principles: minimal surgical changes, mark shortcuts with `ponytail:` comments.
5. Write a11y_report.md, progress.md, and handoff.md in your working directory.
Communicate completion and evidence paths back to your parent using send_message.
