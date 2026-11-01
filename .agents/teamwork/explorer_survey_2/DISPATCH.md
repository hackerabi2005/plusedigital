## 2026-10-31T18:10:39Z
You are Explorer 2 (teamwork_explorer) assigned to Survey Phase for the master specification UI_EVOLVE.md.

Working directory: c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_survey_2
Original request path: c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md (MANDATORY: read this first).

Your Mission:
Investigate and architect the complete, verbatim runnable harness source code (§15) and file templates for `UI_EVOLVE.md`.

Key components to architect in exhaustive detail:
1. `loop.mjs`:
   - Mode A driver for Claude Code autonomous self-looping.
   - Dev server lifecycle management (spawn, health check, restart, graceful shutdown).
   - Iteration execution loop (driving Claude Code CLI or executing iteration commands).
   - Crash quarantine mechanism: detecting crashes, isolating broken iterations, restoring clean state.
   - Quality gate validation (`node gate.mjs`), score tracking, rollback on failure.
   - Command line flags and options (iterations limit, goal, timeout, dry-run).
2. `gate.mjs`:
   - Pre-commit quality gate.
   - Runs linting, type checks, unit tests, Playwright captures, accessibility audits, visual diffs.
   - Enforces exit code semantics (0 = pass, non-zero = fail with detailed error report).
3. `revert.mjs`:
   - Automated git rollback / reset mechanism.
   - Restores working tree and index to last known good commit while preserving crash forensics in a quarantine log.
4. `score.mjs`:
   - Multi-dimensional rubric scoring engine (Visual Design, Responsiveness, Accessibility WCAG 2.2 AA, Code Quality, Behavioral Parity).
   - Reads audit results, calculates delta scores, and updates `SCORES.json` atomically.
5. `capture.mjs`:
   - Playwright automated browser screenshot capture across viewports (e.g. mobile 390px, tablet 768px, desktop 1440px).
   - Automated axe-core injection and accessibility violation audit.
   - Output naming conventions and artifact directory layout.
6. `diff.mjs`:
   - Visual regression diff engine using pixelmatch and pngjs.
   - Computes pixel mismatch percentage and generates side-by-side diff overlay images.
7. `.claude/hooks/guard.mjs`:
   - PreToolUse security hook script for Claude Code.
   - Enforces security policy: command whitelisting/blocking (preventing destructive bash/PowerShell commands, unauthorized network access, data leaks).
   - MUST implement `--selftest` flag that runs a built-in suite of test cases asserting that forbidden commands are blocked and permitted commands are allowed, exiting with 0 on pass.
8. `.claude/agents/ui-critic.md`:
   - Read-only specialized critic subagent prompt and configuration for Claude Code.
   - Rubric dimensions, harsh critique guidelines, evidence-based defect reporting.
9. `.claude/settings.json`:
   - Permissions, allowed tools, hook configuration pointing to `guard.mjs`.
10. Iteration prompt templates:
    - Concrete prompt templates for bootstrap, focus unit iteration, curiosity engine exploration, and remediation.

Ensure all JavaScript / Node.js harness code blocks will parse cleanly with `node --check` and run on Node.js (ESM / `.mjs`).
Update `progress.md` with timestamps.
Produce a comprehensive, structured architecture report in `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_survey_2\handoff.md`.
When finished, notify me using `send_message`.
