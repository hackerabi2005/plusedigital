# BRIEFING — 2026-10-31T18:06:00Z

## Mission
Author the complete, single-file master specification and harness source code document `UI_EVOLVE.md` in repository root with all 15 sections and valid runnable harness files.

## 🔒 My Identity
- Archetype: sentinel
- Working directory: c:\Users\Abish\Desktop\REA\.agents\teamwork\sentinel\
- Orchestrator: 9e4ece17-6bd5-4406-982d-a77ec0a9e142
- Victory Auditor: 1b98e011-c63b-4355-a1b5-0ab61075601f (idle/pending re-audit)
- Interviewer: b696d9b9-f593-4324-966d-8c1a366b6098 (retired/killed)
- Active Interviewer: 55b2dc8a-97e9-4708-95cc-173f243be256 (killed)
- Active Orchestrator: 2216f0a8-5ae6-4aad-8653-92110047ec78
- Active Victory Auditor: a649fbdf-5661-4446-a752-2e8705be6486

## 🔒 Key Constraints
- No technical decisions — relay only
- Victory Audit is MANDATORY before reporting completion
- Strict read-only invariant on application source code (zero edits or commits)
- Do not modify or relax existing test suite assertions or thresholds
- Do not skip pages or partial templates across any of the 10 loops
- Do not reuse previous test run evidence without live execution
- Do not use external automated repair tools
- Team structure: 10 subagents, 3 managers, 2 top level managers
- Redesign UI for 16 pages and 24 partial templates across 10 verification loops following docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md
- Team structure: at least 10 parallel subagents, 3 stream managers, 2 top-level managers
- Preserve all existing DOM IDs, form field names, class hooks, and AJAX payload structures
- Hermetic operation: zero external CDN, font, or image requests (all local)
- Zero edits to backend data routes, database logic, or business rules in server.js (only allowlist configuration and layout injection bypass permitted)
- Commit exclusively on branch ui-upgrade/full-redesign
- Adhere to ponytail principles and step-by-step thinking: 1) facts/constraints, 2) edge cases/traps, 3) solution, 4) final answer
- 3 consecutive green runs required for each gate pass
- Master document UI_EVOLVE.md must contain all 15 mapped sections (§1 to §15) fully written out without placeholders or truncation
- Section §15 must provide verbatim, complete, syntactically valid harness source code (loop.mjs, gate.mjs, revert.mjs, score.mjs, capture.mjs, diff.mjs, .claude/hooks/guard.mjs, .claude/agents/ui-critic.md, .claude/settings.json)
- All JavaScript code in §15 must pass node --check syntax verification
- Programmatic verification of UI_EVOLVE.md completeness and harness extractability
- Rules R1 to R27 must be preserved with exact scopes and enforcements

## User Context
- **Last user request**: Status check / instruction: Please continue your work and report your current status.
- **Pending clarifications**: none
- **Delivered results**: UI_EVOLVE.md master specification and harness document (3,984 lines, 175 KB) authored, independently verified, and certified VICTORY CONFIRMED.

## Project Status
- **Phase**: complete
- **Route**: General -> teamwork_orchestrator (completed)
- **Crons**: cancelled (clean shutdown)

## Victory Audit Status
- **Triggered**: yes
- **Verdict**: VICTORY CONFIRMED (Auditor: a649fbdf-5661-4446-a752-2e8705be6486)
- **Retry count**: 0

## Artifact Index
- UI_EVOLVE.md — Complete master specification and execution harness document (3,984 lines, 175 KB)
- verify_ui_evolve.mjs — Master programmatic verification suite
- .claude/hooks/guard.mjs — PreToolUse security hook with self-test
- .agents/teamwork/ORIGINAL_REQUEST.md — Authoritative user task prompt & follow-up
- .agents/teamwork/orchestrator_r3/handoff.md — Project Orchestrator final handoff
- .agents/teamwork/victory_auditor_r4/handoff.md — Independent Victory Auditor handoff report
