## 2026-10-31T18:07:14Z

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


## 2026-11-01T10:52:26Z

Server restart notice received. Please continue your work: check on your subagents' status, revive/resume worker_remediation_r3, re-evaluate verification, and report progress.
