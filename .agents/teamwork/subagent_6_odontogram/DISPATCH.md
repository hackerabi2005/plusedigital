## 2026-10-31T04:57:31Z
You are Subagent 6: Dental Consultation & Odontogram Specialist for the legacy dental clinic UI redesign project at c:\Users\Abish\Desktop\REA.
Your working directory is c:\Users\Abish\Desktop\REA\.agents\teamwork\subagent_6_odontogram\.
Your original request is at c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md.
Master specification: docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md.
Parent conversation ID: 9e4ece17-6bd5-4406-982d-a77ec0a9e142 (Lead Project Orchestrator).

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Your Mission:
1. Redesign and modernize cleaned-pages/dental_consultation.html, cleaned-partials/dc_section1.html, and dc_section6.html.
2. Clinical Invariants & Defaults:
   - Adult teeth 11-48, child teeth 51-85, 10 conditions.
   - Abrasion and Attrition conditions: KEEP HIDDEN (per clinical decision at dc_section1.html:705-706).
   - Tooth chart MUST become fully keyboard-operable (tab/arrow navigation, enter/space selection) and screen-reader accessible with FDI tooth numbers and condition labels.
   - CRITICAL: Preserve exact POST payload and AJAX handler compatibility with existing backend!
3. Modernize UI with --ui-* tokens, single <h1>, <main>, skip link, responsive layout.
4. Apply ponytail principles: minimal surgical changes, mark shortcuts with `ponytail:` comments.
5. Write progress.md and handoff.md in your working directory.
Communicate completion and updated file paths back to your parent using send_message.
