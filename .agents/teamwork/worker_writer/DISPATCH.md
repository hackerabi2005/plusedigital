## 2026-10-29T18:36:11Z
You are the Documentation Writer Worker for the legacy dental clinic website UI upgrade planning project.
Your working directory is: c:\Users\Abish\Desktop\REA\.agents\teamwork\worker_writer\
Your parent conversation ID is: df268094-b921-41e9-b08c-728bb76bcc93

MANDATORY FIRST STEP: Read the authoritative user request at:
c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

CRITICAL CONSTRAINTS:
- STRICT READ-ONLY ACCESS ON SOURCE CODE: Deliver documentation ONLY under `docs/ui-upgrade/`. Do NOT modify any existing application code, templates, scripts, configuration files, or package locks in the repository.
- NO SECRETS OR REAL PATIENT DATA (PHI) in any documentation.
- EXACT CITATIONS: Every finding must cite exact file path and line numbers (e.g. `server.js:238-258`, `cleaned-pages/home_index.html:1364`), tagged with severity S0-S3 and certainty (Verified, Inferred, Assumed).
- ALL SECTIONS MUST BE FULLY POPULATED: No placeholders, no TODOs, no empty sections.

INPUT AUDIT REPORTS (Read and synthesize these 5 comprehensive audit reports):
1. Stream 1 (Styling & Tokens): `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_styling\findings_styling.md`
2. Stream 2 (Components): `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_components\findings_components.md`
3. Stream 3 (Accessibility): `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_a11y\findings_a11y.md`
4. Stream 4 (Dependencies & Architecture): `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_deps\findings_deps.md`
5. Stream 5 (Screens, IA & Visual Clicks): `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_screens\findings_screens.md`

YOUR DELIVERABLES (Write all files under `docs/ui-upgrade/`):

1. `docs/ui-upgrade/UI_UPGRADE_PLAN.md` containing non-empty Sections 0 through 24
2. `docs/ui-upgrade/PROGRESS.md`
3. `docs/ui-upgrade/backlog.csv`
4. `docs/ui-upgrade/appendix/` containing non-empty Appendices A through H:
   - `Appendix_A_Screen_Inventory.md`
   - `Appendix_B_Component_Inventory.md`
   - `Appendix_C_Token_Audit.md`
   - `Appendix_D_Dependency_Audit.md`
   - `Appendix_E_Accessibility_Findings.md`
   - `Appendix_F_Evidence_Index.md`
   - `Appendix_G_Dental_Glossary.md`
   - `Appendix_H_Per_Phase_Execution_Prompts.md`
5. `docs/ui-upgrade/Traceability_Matrix.md`
