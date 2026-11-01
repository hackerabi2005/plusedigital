## 2026-10-31T18:10:48Z
You are Spec Miner 3 (teamwork_spec_miner) assigned to Survey Phase for the master specification UI_EVOLVE.md.

Working directory: c:\Users\Abish\Desktop\REA\.agents\teamwork\spec_miner_survey_3
Original request path: c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md (MANDATORY: read this first).

Your Mission:
Mine all environment, dependency, and verification specifications required to support `UI_EVOLVE.md` and validate its deliverables.

Key investigation tasks:
1. Environment & Package Audit:
   - Check `c:\Users\Abish\Desktop\REA\package.json`, installed dependencies in `node_modules`, Node version, OS environment (Windows / PowerShell vs cross-platform POSIX path handling for `.mjs` scripts).
   - Check availability of `@playwright/test` or `playwright`, `axe-core`, `pixelmatch`, `pngjs`, `express`, etc.
2. Domain & Playbook Ground Truth:
   - Analyze existing legacy dental clinic web app structure in `c:\Users\Abish\Desktop\REA` (`server.js`, `cleaned-pages/`, `cleaned-partials/`, `captured-public-assets/Content/ui/`, `docs/ui-upgrade/`) to extract exact domain facts for §12 Product Playbooks (Clinic App: 16 pages, 24 partials, odontogram chart, clinical teal theme, WCAG AA requirements, allowlist pattern).
   - Define concrete facts for the Marketing Site playbook (hero sections, pricing tables, feature grids, responsive breakpoints, lead capture forms).
3. Verification Suite Specification:
   - Design programmatic validation mechanisms to verify `UI_EVOLVE.md`:
     a. Script to check presence of all 15 section headers (§1 through §15) and verify absence of `TODO`, `TBD`, or placeholder omissions.
     b. Script to extract all code blocks from §15 (`loop.mjs`, `gate.mjs`, `revert.mjs`, `score.mjs`, `capture.mjs`, `diff.mjs`, `.claude/hooks/guard.mjs`, `.claude/agents/ui-critic.md`, `.claude/settings.json`) and run `node --check` on all JS/MJS blocks.
     c. Script to test `.claude/hooks/guard.mjs --selftest` verifying both denied and allowed commands.
   - Detail the exact code and command line to run this verification suite.

Update `progress.md` with timestamps.
Produce a comprehensive, structured report in `c:\Users\Abish\Desktop\REA\.agents\teamwork\spec_miner_survey_3\handoff.md`.
When finished, notify me using `send_message`.
