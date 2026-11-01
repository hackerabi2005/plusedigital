# Project: Autonomous Self-Looping UI Upgrade Agent Specification (UI_EVOLVE.md)

## Architecture
- **Single-File Master Specification**: `UI_EVOLVE.md` at repository root `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md` (3,984 lines, 175 KB).
- **Target Audience & Engine**: Claude Code CLI, autonomous agent teams, human supervisors.
- **Closed-Loop Execution Pipeline**:
  - Driver (`loop.mjs`): Mode A unattended looping, crash quarantine, stdin prompt delivery, child process lifecycle.
  - Quality Gate (`gate.mjs`): Pre-commit 3x consecutive green runs, parity, a11y, collision, security, diff scoping.
  - Rollback Engine (`revert.mjs`): Automated git clean/revert isolating crash forensics to `.claude/quarantine/`.
  - Scoring Engine (`score.mjs`): Multi-dimensional rubric scoring engine updating `SCORES.json` mapping to gate stages.
  - Browser Automation (`capture.mjs`): Playwright multi-viewport headless capture (390px, 768px, 1440px), dynamic Chromium resolution & axe-core.
  - Visual Regression (`diff.mjs`): Pixelmatch visual diffing with CLI aliases and modernized route scoping.
  - Security Guard (`.claude/hooks/guard.mjs`): PreToolUse hook blocking forbidden commands and Claude Code Edit tool tampering, with 37/37 `--selftest` assertions.
  - Read-Only Critic (`.claude/agents/ui-critic.md`): Adversarial design & accessibility review.
  - Configuration (`.claude/settings.json`): Tool permissions, security hook bindings.
- **Verification Suite**: `verify_ui_evolve.mjs` checking 15 sections, zero TODO/TBD, extracting §15 files, running `node --check`, and testing `--selftest`.

## Feature Inventory
| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | §1 Read me first | Purpose, audience, architecture, empirical & ponytail principles | M1 | Survey / Explorer 1 |
| 2 | §2 Product facts & config | Dental clinic app facts (16 pages, 24 partials, 80k LOC, empty-200 trap) & placeholders | M1 | Survey / Explorer 1 |
| 3 | §3 Phase 0 kickoff prompt | Verbatim bootstrapping prompt, orientation, environment checks | M1 | Survey / Explorer 1 |
| 4 | §4 Run modes | Mode A unattended (quarantine), Mode B supervised (/goal), Mode C (/loop) | M1 | Survey / Explorer 1 |
| 5 | §5 Constitution | Mission, 5 priorities, Rules R1-R27 verbatim, tool whitelisting, conflict hierarchy | M1 | Survey / Explorer 1 |
| 6 | §6 State-file templates | Schemas & templates for STATE.md, BACKLOG.md, LOG.md, SCORES.json | M1 | Survey / Explorer 1 |
| 7 | §7 Phase 0 bootstrap checklist | Checkpoints P0.1 to P0.12 with concrete verification actions | M1 | Survey / Explorer 1 |
| 8 | §8 Loop iteration protocol | 13 distinct steps per focus unit from selection to commit & score | M2 | Survey / Explorer 1 |
| 9 | §9 Curiosity engine | Multi-viewport interrogation (320-1920px), anomaly defect gen, visual/structural probes | M2 | Survey / Explorer 1 |
| 10 | §10 Design DNA | Typography (Atkinson + Tamil), 4px/8px grid, Clinical Teal (#0B6466), anti-slop | M2 | Survey / Explorer 1 |
| 11 | §11 Evaluation rubric & critic | 5 rubric dimensions, weights, ui-critic read-only agent specification | M2 | Survey / Explorer 1 |
| 12 | §12 Product playbooks | Marketing site playbook & high-density Clinic Web Application playbook | M2 | Survey / Explorer 1 |
| 13 | §13 Escalation & recovery | Crash recovery, process termination, quarantine isolation, rollback, unstucking | M2 | Survey / Explorer 1 |
| 14 | §14 Done criteria & final report | Comprehensive Definition of Done, attestation, handoff summary structure | M2 | Survey / Explorer 1 |
| 15 | §15 Harness loop.mjs | Mode A driver with crash quarantine, dev server lifecycle, gate validation | M3 | Survey / Explorer 2 |
| 16 | §15 Harness gate.mjs | Pre-commit quality gate, 3x green runs, exit codes, parity checks | M3 | Survey / Explorer 2 |
| 17 | §15 Harness revert.mjs | Automated rollback restoring clean git working tree and index | M3 | Survey / Explorer 2 |
| 18 | §15 Harness score.mjs | Atomic 5-dimension rubric scoring engine updating SCORES.json | M3 | Survey / Explorer 2 |
| 19 | §15 Harness capture.mjs | Playwright multi-viewport screenshot and axe-core accessibility audit runner | M3 | Survey / Explorer 2 |
| 20 | §15 Harness diff.mjs | Pixelmatch visual regression diff runner generating diff overlays | M3 | Survey / Explorer 2 |
| 21 | §15 Harness guard.mjs | PreToolUse hook enforcing command security with built-in `--selftest` | M3 | Survey / Explorer 2 |
| 22 | §15 Harness ui-critic.md | Read-only specialized critic subagent prompt and config for Claude Code | M3 | Survey / Explorer 2 |
| 23 | §15 Harness settings.json | Claude Code configuration with permissions, tools, and PreToolUse hook | M3 | Survey / Explorer 2 |
| 24 | §15 Prompt templates | Iteration prompt templates (Bootstrap, Focus Unit, Curiosity, Remediation) | M3 | Survey / Explorer 2 |
| 25 | Verification & Self-Validation | verify_ui_evolve.mjs checking 15 sections, 0 TODOs, node --check on §15, guard --selftest | M4 | Survey / Spec Miner 3 |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Core Governance & Foundations | Author §1 through §7 of UI_EVOLVE.md | Survey Complete | DONE |
| M2 | Protocols, Design DNA & Playbooks | Author §8 through §14 of UI_EVOLVE.md | M1 | DONE |
| M3 | Verbatim Runnable Harness Code | Author §15 complete runnable harness code blocks | M2 | DONE |
| M4 | Verification, Audit & Gate Attestation | Extract harness, run node --check, guard --selftest, 15-section check, forensic audit | M1, M2, M3 | DONE |

## Interface Contracts
### Master Document Format
- Single markdown file: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md` (3,984 lines, 175 KB).
- Exactly 15 top-level / second-level sections matching §1 through §15.
- Zero placeholder markers (`TODO`, `TBD`, `FIXME`, `...rest of code...`).

### Harness Script Execution Contracts
- Language: Node.js ECMAScript Modules (`.mjs`).
- Syntax: Compatible with Node.js v18+, v20+, v26+ (passes `node --check`).
- Security Guard: `node .claude/hooks/guard.mjs --selftest` returns exit code 0 (37/37 tests pass).
- Quality Gate: `node gate.mjs --consecutive 3` enforces 3 consecutive green runs.
- Rollback: `node revert.mjs` cleans working tree to `HEAD`.
- Scoring: `node score.mjs` updates `SCORES.json` dynamically mapping to `gateReport.stages`.
- Verification Runner: `node verify_ui_evolve.mjs UI_EVOLVE.md` passes 5/5 test suites.

## Code Layout
- `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md` — Master specification and harness document (Worker owned).
- `c:\Users\Abish\Desktop\REA\.claude/hooks/guard.mjs` — Staged and tested guard hook.
- `c:\Users\Abish\Desktop\REA\.agents/teamwork/orchestrator_r3/` — Orchestrator metadata, PROJECT.md, BRIEFING.md, progress.md, GATE_STATUS.md.
