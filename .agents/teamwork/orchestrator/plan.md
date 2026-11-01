# Master Plan: 10-Loop Quality Evaluation & Regression Audit

## Objective
Perform a comprehensive quality evaluation and regression audit across 10 verification loops checking all 16 pages and 24 partial templates of the legacy dental clinic web application for design issues, CSS collisions, WCAG 2.2 AA accessibility defects, potential code breaks, and behavioral parity, without modifying any application code.

## Management & Team Topology
Per user mandate: "Use a team with 10 subagents, 3 managers, and 2 top level managers to manage it."

### Top-Level Management (2 Orchestrators)
1. **Top Level Manager 1 (Lead Project Orchestrator)**: `orchestrator` (`teamwork_orchestrator`) - Overall lifecycle, dispatch coordination, synthesis, state tracking, and communication.
2. **Top Level Manager 2 (Executive Quality & Program Director)**: `top_manager_2` (`teamwork_worker`) - Verification strategy alignment, cross-manager synchronization, and quality gates oversight.

### Stream Managers (3 Managers)
1. **Manager 1 (Server Lifecycle & Core API/Security Manager)**: `manager_1_server` (`teamwork_worker`)
   - Manages Node server.js on port 3000 (R2)
   - Oversees API and PHI/security suites (`test_all_apis.js`, `verify_security_and_phi.js`)
2. **Manager 2 (Multi-Loop Matrix & Coverage Manager)**: `manager_2_loops` (`teamwork_worker`)
   - Manages execution of the 10-loop verification matrix across all 16 pages and 24 partial templates (R1)
   - Oversees navigation, template scanning, and collision detection (`run_multi_iteration_test_loop.js`, `check_all_page_navs.js`, `scan_all_collisions.js`, Playwright checks)
3. **Manager 3 (Quality Evaluation, Defect Catalog & Backlog Manager)**: `manager_3_quality` (`teamwork_worker`)
   - Oversees defect identification, cataloging, and categorization (R3)
   - Oversees evidence logging under `docs/ui-upgrade/evidence/`, and updates to `docs/ui-upgrade/PROGRESS.md` and `docs/ui-upgrade/backlog.csv` (R4)

### Specialized Workers & Investigators (10 Subagents)
1. **Subagent 1 (`subagent_1_server`)**: Server Lifecycle & Port 3000 Verification Specialist (`teamwork_worker`)
2. **Subagent 2 (`subagent_2_api`)**: API & PHI/Security Verification Specialist (`teamwork_worker`)
3. **Subagent 3 (`subagent_3_multiloop`)**: Multi-Loop Test Execution Specialist (`teamwork_worker`)
4. **Subagent 4 (`subagent_4_pages`)**: Page Navigation (16 Pages) Specialist (`teamwork_explorer`)
5. **Subagent 5 (`subagent_5_partials`)**: Partial Templates (24 Partials) & CSS Collision Specialist (`teamwork_explorer`)
6. **Subagent 6 (`subagent_6_a11y`)**: WCAG 2.2 AA Accessibility Audit Specialist (`teamwork_explorer`)
7. **Subagent 7 (`subagent_7_breaks`)**: Runtime Code Breaks & Behavioral Parity Specialist (`teamwork_explorer`)
8. **Subagent 8 (`subagent_8_evidence`)**: Evidence Logger & Defect Backlog Documenter (`teamwork_worker`)
9. **Subagent 9 (`subagent_9_challenger`)**: Regression & Stress Verification Challenger (`teamwork_challenger`)
10. **Subagent 10 (`subagent_10_auditor`)**: Forensic Integrity & Read-Only Auditor (`teamwork_auditor`)

## Execution Phases
- **Phase 1: Team Initialization & Server Lifecycle (R2)**
  - Ensure Node server.js is running and healthy on port 3000.
  - Verify reachability of application routes and baseline API endpoints.
- **Phase 2: 10-Loop Comprehensive Verification Execution (R1)**
  - Execute 10 distinct, complete verification loops covering all 16 pages and 24 partial templates.
  - Run verification suites: `test_all_apis.js`, `check_all_page_navs.js`, `scan_all_collisions.js`, `run_multi_iteration_test_loop.js`, `verify_security_and_phi.js`, and Playwright test suites.
- **Phase 3: Defect & Collision Cataloging (R3)**
  - Identify, catalog, and categorize all active defects across the 10 loops:
    - Visual/design issues
    - CSS collisions
    - WCAG 2.2 AA accessibility violations
    - Runtime code breaks (console errors, unhandled exceptions)
    - Behavioral parity differences
- **Phase 4: Evidence Logging & Backlog Tracking (R4)**
  - Save detailed per-loop test execution reports and failure evidence under `docs/ui-upgrade/evidence/`.
  - Update `docs/ui-upgrade/PROGRESS.md` with re-verification loop results.
  - Update `docs/ui-upgrade/backlog.csv` with cataloged defects and reproduction details.
- **Phase 5: Challenger Verification & Forensic Integrity Audit**
  - Run adversarial stress testing via `subagent_9_challenger`.
  - Perform forensic audit via `subagent_10_auditor` to verify zero source edits, zero relaxed test assertions, no skipped pages/partials, live execution verified.
- **Phase 6: Synthesis & Final Reporting**
  - Top level managers synthesize evidence and report outcomes to parent.
