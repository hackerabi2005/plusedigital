## 2026-10-31T18:26:39Z
You are the Lead Master Author Worker (teamwork_worker) assigned to implement the complete, single-file master specification and harness source code document `UI_EVOLVE.md` in repository root.

Working directory: c:\Users\Abish\Desktop\REA\.agents\teamwork\worker_author_r3
Original request path: c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md (MANDATORY: read this first).
Project Scope path: c:\Users\Abish\Desktop\REA\.agents\teamwork\orchestrator_r3\PROJECT.md.

Authoritative Survey Inputs:
1. Explorer 1 Specification Report: c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_survey_1\handoff.md (Full contents for §1 through §14, Rules R1-R27, P0.1-P0.12, 13-step loop protocol, curiosity engine, design DNA, rubric, playbooks, escalation, done criteria).
2. Explorer 2 Harness Code Report: c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_survey_2\handoff.md (Complete, syntactically validated code blocks for §15: loop.mjs, gate.mjs, revert.mjs, score.mjs, capture.mjs, diff.mjs, .claude/hooks/guard.mjs, .claude/agents/ui-critic.md, .claude/settings.json, and prompt templates).
3. Spec Miner 3 Verification Report: c:\Users\Abish\Desktop\REA\.agents\teamwork\spec_miner_survey_3\handoff.md (Verification runner verify_ui_evolve.mjs, Windows ESM path handling, and domain ground truth).

MANDATORY INTEGRITY WARNING:
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A teamwork_auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

File Write Ownership:
- Exclusively owns c:\Users\Abish\Desktop\REA\UI_EVOLVE.md
- May stage/run test harness scripts to verify them

Mission & Acceptance Criteria:
1. Author `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md` containing all 15 mapped sections (§1 through §15) fully written out without truncation, placeholders, TODOs, or TBDs:
   - §1 Read me first
   - §2 Product facts, plans, and config placeholders
   - §3 Phase 0 kickoff prompt
   - §4 Run modes (Mode A unattended, Mode B supervised with /goal, Mode C /loop)
   - §5 Constitution (mission, priorities, rules R1 to R27 verbatim, allowed command sets, instruction conflict hierarchy)
   - §6 State-file templates (STATE.md, BACKLOG.md, LOG.md, SCORES.json)
   - §7 Phase 0 bootstrap checklist (P0.1 to P0.12)
   - §8 Loop iteration protocol (13 distinct steps per focus unit)
   - §9 Curiosity engine interrogation protocol
   - §10 Design DNA and anti-template guidelines
   - §11 Evaluation rubric and critic subagent specification
   - §12 Product playbooks (marketing site and clinic app)
   - §13 Escalation and recovery protocol
   - §14 Done criteria and final report format
   - §15 Complete harness source code (loop.mjs, gate.mjs, revert.mjs, score.mjs, capture.mjs, diff.mjs, .claude/hooks/guard.mjs, .claude/agents/ui-critic.md, .claude/settings.json, prompt templates)
2. All JavaScript / Node.js harness code blocks in §15 must be complete, syntactically valid ESM, and pass `node --check`.
3. Guard hook in §15 must include the `--selftest` argument and logic that verifies denied and allowed commands.
4. Programmatically verify `UI_EVOLVE.md` using the verification suite specified in Spec Miner 3's report (`verify_ui_evolve.mjs`):
   - Assert all 15 section headers exist in order.
   - Assert zero `TODO`, `TBD`, `FIXME`, or omission placeholders exist.
   - Extract all 9 harness files from §15 to staging and run `node --check` on all JS/MJS blocks.
   - Run `node .claude/hooks/guard.mjs --selftest` asserting 100% test passes with exit code 0.

Update `progress.md` with timestamps.
Produce a comprehensive handoff report with verification commands and evidence output in `c:\Users\Abish\Desktop\REA\.agents\teamwork\worker_author_r3\handoff.md`.
When finished, notify me using `send_message`.
