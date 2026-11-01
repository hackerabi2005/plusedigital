# Original User Request

## Approved Task Prompt — 2026-10-31T04:41:41Z

Use a team with at least 10 parallel subagents, 3 stream managers, and 2 top-level managers. Redesign the entire UI of the legacy dental clinic web application (16 pages in `cleaned-pages/` and 24 partial templates in `cleaned-partials/`) and implement it in code across 10 verification loops following `docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md`, adhering to ponytail principles and thinking step-by-step: 1) List the known facts and constraints, 2) Identify potential edge cases or traps, 3) Work through the solution, and 4) State the final answer.

Working directory: c:\Users\Abish\Desktop\REA
Integrity mode: development

## Reference Material
- Master Implementation Specification: docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md
- Master Plan and Audit Data: docs/ui-upgrade/UI_UPGRADE_PLAN.md, docs/ui-upgrade/backlog.csv, docs/ui-upgrade/appendix/ (Appendices A-H)

## Requirements

### R1. Complete Page-by-Page UI Implementation
Redesign and implement in code the entire user interface for all 16 pages (`cleaned-pages/`) and 24 partial templates (`cleaned-partials/`) on branch `ui-upgrade/full-redesign`. Preserve all existing DOM IDs, form field names, class hooks, and AJAX payload structures so underlying client-side logic continues functioning without regression.

### R2. Design System Tokens and Navigation Shell
Build route-isolated semantic CSS tokens (`--ui-*`), reusable component styles (buttons, forms, tables, modals, cards), and a unified responsive shell (header and sidebar) under `captured-public-assets/Content/ui/`. Replace visible vendor branding with a neutral placeholder and migrate pages incrementally via the `server.js` route allowlist.

### R3. Accessibility and Multi-Density Responsiveness
Ensure all redesigned pages meet WCAG 2.2 AA standards with single `<h1>`, `<main>` containers, skip links, enabled viewport zoom, visible focus styling, 4.5:1 text contrast, and interactive touch targets (at least 24px desktop, 44px tablet/mobile). The odontogram tooth chart must support full keyboard navigation, screen-reader labels, and preserve its exact POST payload format.

### R4. Autonomous 10-Loop Verification Engine and Audit Ledger
Execute 10 mandatory verification loops, logging outputs and state in `docs/ui-upgrade/loops/`. In Loop 1, measure every audit claim from `docs/ui-upgrade/` into `docs/ui-upgrade/verification/FINDINGS_LEDGER.csv` (categorized as Verified, Refuted, or Unverifiable); in subsequent loops, generate the next loop prompt from empirical evidence and re-verify gates with three consecutive green runs.

### R5. Hermetic Operation, Backend Invariants, and Ponytail Principles
Operate completely hermetically with zero external CDN, font, or image requests; all fonts and icons must be local files with recorded licenses. Strictly preserve backend integrity with zero edits to data routes, database logic, or business rules in `server.js` (only allowlist configuration and layout injection bypass are permitted). Apply ponytail principles to make the smallest changes that fully solve each task, marking intentional shortcuts with `ponytail:` comments.

## Acceptance Criteria

### Functional Parity and Route Integrity
- [ ] All 16 routes remain reachable and functioning with 100% parity verified against baseline behavior.
- [ ] `node test_all_apis.js` passes 69/69 across every loop without modifying assertions or test thresholds.
- [ ] `check_all_page_navs.js` and `scan_all_collisions.js` pass cleanly with zero detected routing errors or CSS collisions.
- [ ] Odontogram tooth chart is operable via keyboard and screen reader while sending identical POST payloads to existing handlers.

### Design System and Page Redesign
- [ ] Design tokens (`tokens.css`), components (`components.css`), and navigation shell (`shell.css`) are established under `captured-public-assets/Content/ui/`.
- [ ] All 16 pages in `cleaned-pages/` and 24 partials in `cleaned-partials/` are migrated to the new design system via the `server.js` allowlist.
- [ ] `GLOBAL_LAYOUT_FIX` injection in `server.js` is cleanly removed in the final loop once all pages are migrated.
- [ ] Every newly introduced asset path returns valid non-empty HTTP 200 responses.

### Accessibility and Responsiveness
- [ ] Every migrated page includes `<main>`, a single `<h1>`, a skip navigation link, and permits user zoom.
- [ ] Text contrast meets or exceeds 4.5:1 and interactive targets meet minimum size thresholds (24px desktop, 44px mobile/tablet).
- [ ] Zero console errors, zero failed local requests, and zero external network requests during Playwright checks at 390px, 768px, and 1440px viewports.
- [ ] Before and after screenshots at 390px, 768px, and 1440px are saved for all 16 pages under `docs/ui-upgrade/loops/`.

### Verification Engine and Evidence Artifacts
- [ ] 10 verification loops are executed with loop prompts, reports, critique files, and `STATE.md` maintained under `docs/ui-upgrade/loops/`.
- [ ] Audit claims are cataloged and classified (`Verified`, `Refuted`, `Unverifiable`) with evidence paths in `docs/ui-upgrade/verification/FINDINGS_LEDGER.csv`.
- [ ] Gate passes are confirmed with 3 consecutive green runs before concluding each loop.
- [ ] Changes are committed exclusively to branch `ui-upgrade/full-redesign` and touch only `cleaned-pages/`, `cleaned-partials/`, `captured-public-assets/Content/ui/`, the allowlist in `server.js`, and `docs/ui-upgrade/`.
- [ ] Zero changes are made to backend logic, API behavior, or databases; external requirements are documented in a Backend Dependencies list.


## Follow-up — 2026-10-31T04:49:42Z

User status check / instruction: Ensure all subagents (12 specialist subagents across the 3 stream managers and orchestrator) are actively spawned and executing without delay across all 10 loops as requested in NEW_CHAT_IMPLEMENTATION_PROMPT.md. Keep pushing forward autonomously.


## Approved Task Prompt — 2026-10-31T18:05:37Z

Author the complete, single-file master specification and harness source code document `UI_EVOLVE.md` in the repository root, defining an autonomous self-looping UI upgrade agent for Claude Code with loop protocol, curiosity engine, harness source code, and agent rules and restrictions.

Working directory: c:\Users\Abish\Desktop\REA
Integrity mode: development

## Requirements

### R1. Complete Master Specification (UI_EVOLVE.md)
Author the single-file master document `UI_EVOLVE.md` in the repository root containing all 15 mapped sections without placeholders or truncation: §1 Read me first, §2 Product facts, plans, and config placeholders, §3 Phase 0 kickoff prompt, §4 Run modes (Mode A unattended, Mode B supervised with /goal, Mode C /loop), §5 Constitution (mission, priorities, rules R1 to R27, allowed command sets), §6 State-file templates (STATE.md, BACKLOG.md, LOG.md, SCORES.json), §7 Phase 0 bootstrap checklist (P0.1 to P0.12), §8 Loop iteration protocol (13 distinct steps per focus unit), §9 Curiosity engine interrogation protocol, §10 Design DNA and anti-template guidelines, §11 Evaluation rubric and critic subagent specification, §12 Product playbooks (marketing site and clinic app), §13 Escalation and recovery protocol, §14 Done criteria and final report format, and §15 Complete harness source code.

### R2. Verbatim Runnable Harness Source Code (§15)
In §15, provide complete, syntactically valid source code for all required harness files and configs: `loop.mjs` (Mode A driver with crash quarantine, dev server launch, and gate validation), `gate.mjs` (pre-commit quality gate), `revert.mjs` (automated rollback script), `score.mjs` (rubric scoring and SCORES.json updater), `capture.mjs` (Playwright screenshot and axe accessibility audit runner), `diff.mjs` (pixelmatch visual diff runner), `.claude/hooks/guard.mjs` (PreToolUse security hook with self-test), `.claude/agents/ui-critic.md` (read-only critic agent definition), `.claude/settings.json` (permissions and hook registration), and iteration prompt templates.

### R3. Autonomous Loop and Governance Rules
Incorporate the full constitution of rules R1 through R27, the priority order for instruction conflicts, the 13-step iteration lifecycle, curiosity-driven defect identification across viewports, and recovery protocols for stalled or crashed iterations.

### R4. Verification and Self-Validation
Include programmatic validation mechanisms to verify the deliverable, including self-tests for harness scripts (`node .claude/hooks/guard.mjs --selftest`), syntax validation across all extracted code blocks, and section-completeness checks ensuring all 15 sections are present and fully drafted.

## Acceptance Criteria

### Specification Completeness and Structure
- [ ] `UI_EVOLVE.md` exists at `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md` and contains all 15 mapped sections (§1 through §15) fully written out.
- [ ] Sections §1 through §7 accurately incorporate the text and specifications provided in the original request.
- [ ] Sections §8 through §14 provide concrete, fully detailed protocols for iteration steps, curiosity interrogation, design DNA, rubric dimensions, playbooks, escalation, and done reporting.
- [ ] Rules R1 through R27 are fully preserved in §5 with their exact scopes, permissions, and enforcement mechanisms.

### Harness Code Integrity and Runnable Scripts
- [ ] Section §15 provides complete, unabridged code for `loop.mjs`, `gate.mjs`, `revert.mjs`, `score.mjs`, `capture.mjs`, `diff.mjs`, `.claude/hooks/guard.mjs`, `.claude/agents/ui-critic.md`, and `.claude/settings.json`.
- [ ] All JavaScript / Node.js harness code blocks in §15 parse as valid syntax with zero syntax errors when extracted and tested with `node --check`.
- [ ] Guard hook in §15 includes the `--selftest` argument and logic that verifies denied and allowed commands.

### Programmatic Verification
- [ ] An automated check validates that all 15 section headers exist in `UI_EVOLVE.md` and none contain `TODO`, `TBD`, or placeholder omissions.
- [ ] Verification script checks that all harness file templates in §15 can be extracted and validated without error.


## Follow-up — 2026-11-01T10:51:13Z

Please continue your work and report your current status.
