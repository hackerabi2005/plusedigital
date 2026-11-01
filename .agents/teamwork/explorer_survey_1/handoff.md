# Survey Phase Handoff Report: Master Specification Architecture for `UI_EVOLVE.md` (§1 through §14)

**Agent ID**: `explorer_survey_1` (teamwork_explorer)  
**Parent Conversation ID**: `2216f0a8-5ae6-4aad-8653-92110047ec78`  
**Working Directory**: `c:\Users\Abish\Desktop\REA\.agents\teamwork\explorer_survey_1`  
**Target Specification**: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md`  
**Date**: 2026-10-31T18:35:00Z  
**Type**: Hard Handoff (Investigation & Specification Architecture Complete)

---

## 1. Observation

Direct investigation of the repository, existing quality charters, implementation prompts, state files, and verification scripts revealed the following empirical ground truth:

1. **Approved Task Prompt (`ORIGINAL_REQUEST.md:64-101`)**:
   - Mandate: Author the complete, single-file master specification and harness source code document `UI_EVOLVE.md` in the repository root.
   - Requirement: Define an autonomous self-looping UI upgrade agent for Claude Code containing all 15 mapped sections without placeholders, truncation, `TODO`, or `TBD`.
   - Explorer 1 Responsibility: Exhaustively map, structure, and detail §1 through §14, covering purpose, product facts, kickoff prompts, run modes (A, B, C), the 27 constitutional rules (R1-R27), state-file schemas, Phase 0 checkpoints (P0.1-P0.12), the 13-step iteration protocol, curiosity engine probes, design DNA, rubric dimensions, critic subagent, product playbooks, escalation protocols, and done criteria.

2. **Repository Architecture & Assets Ground Truth (`docs/ui-upgrade/`, `server.js`)**:
   - **Backend Server**: Single monolithic Node.js Express server at `server.js` (2,135 lines) listening on port 3000, exported via `api/index.js` for Vercel serverless deployment.
   - **Template Inventory**: 16 full-page views in `cleaned-pages/` and 24 partial views in `cleaned-partials/`, totaling 80,020 lines of template markup.
   - **Dynamic String Needles**: `server.js` injects dynamic content by exact substring replacement (e.g. `$(".todaysSchedule").html('0');` at line 425; `#divlab` at line 1275; `#divid`, `#billingDetail`, `#PatientDetailsAccordions` at lines 1392-1394; `#section1` through `#section6` at lines 1408-1413).
   - **Static Assets**: Stored under `captured-public-assets/Content/ui/` (`tokens.css`, `components.css`, `shell.css`, local SVG `icons/`, local WOFF2 `fonts/`).
   - **Asset Resolver Trap**: `server.js:1190-1238` (`resolveStaticFile`) serves missing static files with **HTTP 200 and an empty 0-byte body**. All asset references must be checked for non-empty content on disk.
   - **Automated Verification Gate Suite**: Five foundational root verification scripts:
     1. `node test_all_apis.js` (69/69 PASS, 100% backend contract parity).
     2. `node check_all_page_navs.js` (16/16 clean routes).
     3. `node scan_all_collisions.js` (48/48 clean viewport collision scans).
     4. `node verify_security_and_phi.js` (clean synthetic data, zero real PHI, zero leaked secrets).
     5. `node interactive_click_audit.js` (102/102 interactive elements functional).

3. **Existing Governance Reference (`docs/ui-upgrade/quality_charter.md`, `NEW_CHAT_IMPLEMENTATION_PROMPT.md`)**:
   - Enforces the absolute zero-backend modification invariant.
   - Requires 3 consecutive green runs for gate attestation.
   - Enforces WCAG 2.2 AA standards (single `<h1>`, `<main>` landmark, skip links, contrast >= 4.5:1, roomy 44px mobile / 24px desktop touch targets, user zoom enabled).
   - Mandates hermetic execution (zero external CDN or remote requests).

---

## 2. Logic Chain

From the observed requirements and repository facts, the architecture of `UI_EVOLVE.md` (§1 through §14) is logically derived and structured as follows:

```
[UI_EVOLVE.md Root Architecture]
  │
  ├── §1: Read Me First (Mission, Audience, Architecture, Principles)
  ├── §2: Product Facts & Config (App Truth, Runtime, Paths, Placeholders)
  ├── §3: Phase 0 Kickoff Prompt (Bootstrapping, Orientation, Env Checks)
  ├── §4: Run Modes (Mode A Unattended, Mode B Supervised /goal, Mode C /loop)
  ├── §5: Constitution (Mission, Priorities, Rules R1-R27, Allowed/Forbidden Tools, Conflict Order)
  ├── §6: State-File Templates (STATE.md, BACKLOG.md, LOG.md, SCORES.json)
  ├── §7: Phase 0 Bootstrap Checklist (P0.1 to P0.12 Verification Actions)
  ├── §8: Loop Iteration Protocol (13 Distinct Steps per Focus Unit)
  ├── §9: Curiosity Engine Interrogation Protocol (Multi-Viewport, Probes, Anomaly Detection)
  ├── §10: Design DNA & Anti-Template Guidelines (Typography, Spacing, Clinical Teal, Anti-Slop)
  ├── §11: Evaluation Rubric & Critic Subagent (5 Dimensions, Weights, ui-critic Spec)
  ├── §12: Product Playbooks (Marketing Site Playbook, Clinic Web App Playbook)
  ├── §13: Escalation & Recovery Protocol (Crashes, Quarantine, Rollback, Unstucking)
  └── §14: Done Criteria & Final Report Format (Definition of Done, Attestation, Summary Schema)
```

### Comprehensive Specification Breakdown (§1 through §14)

#### §1. Read Me First
1. **Purpose**:
   - `UI_EVOLVE.md` is an autonomous, self-contained single-file operating manual and execution harness designed for Claude Code and autonomous agent teams.
   - It guides an agent through end-to-end user interface modernization without human micromanagement, preventing regression, visual breakage, and code bloat.
2. **Intended Audience**:
   - Primary: Autonomous AI coding agents (Claude Code, Teamwork agent swarms).
   - Secondary: Human software engineers, supervisors steering via `/goal`, QA leads, and security auditors.
3. **Architecture Summary**:
   - Single master source of truth combining governance rules, state schemas, loop protocols, curiosity engine interrogation, and runnable harness code.
   - Powered by a closed feedback loop: Plan -> Build -> Verify (3x Gates) -> Criticize -> Score -> Commit/Revert.
4. **Usage Principles**:
   - *Empirical Evidence Over Claims*: No assertion is accepted without an artifact, log path, or screenshot proof.
   - *Zero-Backend Code Modification Invariant*: Presentation is overhauled while the backend remains an untouched black box.
   - *Ponytail Principle*: Smallest sufficient change; zero speculative abstractions; deliberate debt explicitly commented with `ponytail:`.
   - *Deterministic Stability*: 3 consecutive green runs required for every gate before milestone sign-off.

#### §2. Product Facts, Plans, and Config Placeholders
1. **Target Application Facts (Ground Truth)**:
   - Name: Legacy Dental Clinic Practice Management System (`mydigitalclinic.net` reconstructed baseline).
   - Entry point: `server.js` (Express on port 3000), `api/index.js` (Vercel serverless export).
   - Views: 16 full pages (`cleaned-pages/*.html`), 24 partial templates (`cleaned-partials/*.html`), 80,020 total lines.
   - Stylesheets: Modern semantic layer in `captured-public-assets/Content/ui/` (`tokens.css`, `components.css`, `shell.css`).
   - Dynamic Strings: `server.js` injects dynamic content by exact substring replacement (must never be formatted away).
   - Static Asset Trap: Missing files return HTTP 200 with 0 bytes. All paths must be verified on disk (`fs.statSync().size > 0`).
   - Bundle size: ~19.9 MB excluding `node_modules`. No `public/` folder exists.
2. **Configuration Structure & Generic Placeholders**:
   - To enable reuse across applications beyond the dental clinic, config placeholders are formally parameterized:
     - `{{APP_NAME}}`: Name of application (e.g. `Apex Dental Practice Management`).
     - `{{PORT}}`: Local HTTP dev port (e.g. `3000`).
     - `{{ENTRY_SCRIPT}}`: Server entry file (e.g. `server.js`).
     - `{{VIEWS_DIR}}`: Template root (e.g. `cleaned-pages/`, `cleaned-partials/`).
     - `{{STATIC_DIR}}`: Static assets root (e.g. `captured-public-assets/Content/ui/`).
     - `{{ALLOWLIST_ROUTE_VAR}}`: Name of allowlist set in server (e.g. `MIGRATED_PAGES_ALLOWLIST`).
     - `{{PRIMARY_COLOR}}`: Primary semantic token (e.g. `#0B6466`).
3. **Runtime Environments**:
   - Local: Node.js (v18+ or v20+), Windows PowerShell / POSIX bash, Playwright Chromium headless.
   - Cloud / CI: Vercel Serverless / GitHub Actions runner.
4. **Authoritative Paths**:
   - Harness Scripts: Root `./` (`loop.mjs`, `gate.mjs`, `revert.mjs`, `score.mjs`, `capture.mjs`, `diff.mjs`).
   - Claude Configuration: `.claude/` (`.claude/hooks/guard.mjs`, `.claude/agents/ui-critic.md`, `.claude/settings.json`).
   - State & Artifacts: `docs/ui-upgrade/loops/` or `./` (`STATE.md`, `BACKLOG.md`, `LOG.md`, `SCORES.json`).

#### §3. Phase 0 Kickoff Prompt
1. **Bootstrapping Prompt**:
   - Verbatim prompt block ready to be pasted into a new Claude Code chat session:
     ```markdown
     You are the Lead Autonomous UI Modernization Agent operating under UI_EVOLVE.md.
     Your mission is to execute the end-to-end UI modernization of this repository.
     First, inspect UI_EVOLVE.md in the root directory.
     Check all Phase 0 prerequisites (P0.1 through P0.12):
     1. Verify git branch is clean and set to ui-upgrade/full-redesign.
     2. Ensure dev server runs on port 3000.
     3. Verify node .claude/hooks/guard.mjs --selftest passes 100%.
     4. Run baseline test suite (node test_all_apis.js, check_all_page_navs.js).
     5. Initialize STATE.md, BACKLOG.md, LOG.md, and SCORES.json.
     Follow all 27 constitutional rules (R1-R27). Proceed autonomously through the 13-step loop iteration protocol.
     ```
2. **Orientation**:
   - Agent discovers repo layout, checks git status (`git status --porcelain`), verifies branch `ui-upgrade/full-redesign`.
3. **Environment Checks**:
   - `node -v` >= 18.0.0.
   - `npm list --depth=0` checks dependencies (`playwright`, `axe-core`, `pixelmatch`, `pngjs`, `express`).
   - Health check `GET http://localhost:3000/home/index` returns HTTP 200.

#### §4. Run Modes
1. **Mode A: Unattended (Full Autonomy)**:
   - Driven by `node loop.mjs --mode=unattended --iterations=N`.
   - The agent continuously loops through tasks from `BACKLOG.md`, creates changes, runs `gate.mjs`, requests critique, commits passing work, or triggers `revert.mjs` on failure.
   - Features automated crash quarantine: if an iteration throws an unhandled error or server crash, forensics are stored in `quarantine/`, the branch is reverted to the last green commit, the task is marked `QUARANTINED`, and the loop moves to the next task.
2. **Mode B: Supervised with `/goal`**:
   - Driven by interactive commands: `/goal "<user-prompt>"`.
   - The agent decomposes the goal into surgical tasks, generates proposed diffs, presents visual diffs to the supervisor, awaits approval, and executes quality gates before committing.
3. **Mode C: Bounded `/loop`**:
   - Driven by single command: `/loop [N]`.
   - Executes exactly `N` complete 13-step iteration cycles (default: 1) and halts cleanly. Used for step-by-step verification, debugging, and progressive reviews.

#### §5. Constitution: Inviolable Priorities, Rules R1 to R27, Commands & Hierarchy
1. **Core Mission**:
   - Completely modernize, elevate, and make accessible the application's user interface while guaranteeing 100% behavioral parity, zero backend modifications, zero PHI leaks, and hermetic stability.
2. **Inviolable Priorities**:
   - Priority 1: Backend & System Invariants (Zero backend code breakage, zero contract violation, zero PHI leak).
   - Priority 2: Functional Parity & DOM Hooks (All forms, buttons, AJAX calls, and DOM hooks remain fully operational).
   - Priority 3: Accessibility & Usability (WCAG 2.2 AA compliance, keyboard navigation, contrast, responsive layouts).
   - Priority 4: Visual Polish & Domain Aesthetics (High aesthetic quality, authentic clinical design DNA, anti-generic styling).
   - Priority 5: Velocity & Simplicity (Minimal sufficient code, no speculative bloat, clear ponytail comments).
3. **Rules R1 through R27 (Verbatim Names, Scopes, Permissions, Enforcement)**:
   - **R1: Zero-Backend Code Modification**:
     - *Scope*: `server.js` (outside surgical allowlist/bypass), `api/`, database mock state, route handlers.
     - *Permissions*: Forbidden to edit business logic, route handlers, DB mocks, calculation logic, or API response formats. Allowed ONLY to update allowlist set and layout injection bypass in `server.js:sendHtml()`.
     - *Enforcement*: `gate.mjs` AST diff / `git diff -- server.js` regex scan; `guard.mjs` PreToolUse hook.
   - **R2: Strict Functional & Behavioral Parity**:
     - *Scope*: All 16 application routes, navigation flows, modal dialogs, and forms.
     - *Permissions*: Every existing action must remain reachable and functional. Forbidden to drop features or alter API request/response contracts.
     - *Enforcement*: `node test_all_apis.js` (69/69 PASS) and `interactive_click_audit.js` (102/102 PASS) in `gate.mjs`.
   - **R3: Legacy DOM Selector & Hook Preservation**:
     - *Scope*: HTML templates (`cleaned-pages/`, `cleaned-partials/`).
     - *Permissions*: All DOM `id` attributes, input `name` attributes, and JS-queried classes must be retained. New styling must wrap or adapt around them without renaming or deleting hooks.
     - *Enforcement*: Automated DOM attribute diff script comparing template hooks before and after edits.
   - **R4: Dynamic Server Needle Preservation**:
     - *Scope*: Exact string replacement targets in `server.js` (e.g. `$(".todaysSchedule").html('0');`, `#divlab`, `#divid`, `#billingDetail`, `#PatientDetailsAccordions`, `#section1` to `#section6`).
     - *Permissions*: Forbidden to modify, reformat, or re-indent dynamic template needles.
     - *Enforcement*: Substring regex validator in `gate.mjs` verifying required needles exist verbatim in templates.
   - **R5: Hermetic Operation & Zero External Network Requests**:
     - *Scope*: All views, stylesheets, scripts, fonts, icons, images, and runtime requests.
     - *Permissions*: Forbidden to load resources from external CDNs (Google Fonts, Cloudflare, unpkg, cdnjs). All assets must be bundled locally with recorded open-source licenses.
     - *Enforcement*: Playwright network request sniffer in `capture.mjs`; asserts 0 outbound remote host requests.
   - **R6: Local Asset Integrity & Empty-200 Trap Immunity**:
     - *Scope*: Static assets in `captured-public-assets/Content/`.
     - *Permissions*: Every asset URL referenced in HTML/CSS must exist on disk and possess `fs.statSync().size > 0`.
     - *Enforcement*: `gate.mjs` asset existence and byte-size verification scan.
   - **R7: WCAG 2.2 Level AA Accessibility Compliance**:
     - *Scope*: All 16 full-page templates and modal dialogs.
     - *Permissions*: Every page must feature exactly one `<h1>`, a landmark `<main>`, skip-to-content link, 4.5:1 text contrast (3.0:1 for large text/icons), and enabled user viewport zoom (`user-scalable=yes`).
     - *Enforcement*: Automated `axe-core` scanner in `capture.mjs`; 0 critical or serious violations allowed.
   - **R8: Keyboard Operability & Focus Visibility**:
     - *Scope*: All interactive controls (buttons, links, inputs, tabs, modal controls, odontogram teeth).
     - *Permissions*: All controls must be reachable and operable via keyboard (`Tab`, `Shift+Tab`, `Enter`, `Space`) with prominent `:focus-visible` styling (outline >= 2px, contrast >= 3:1).
     - *Enforcement*: Automated Playwright keyboard walkthrough test in `gate.mjs`.
   - **R9: Multi-Viewport Responsiveness & Zero Horizontal Overflow**:
     - *Scope*: Viewports 390x844 (Mobile), 768x1024 (Tablet), 1440x900 (Desktop).
     - *Permissions*: Forbidden to cause horizontal page scrolling (`scrollWidth <= clientWidth`). Responsive grid/flex reflows required.
     - *Enforcement*: `scan_all_collisions.js` and Playwright viewport inspection in `gate.mjs`.
   - **R10: Touch Target Sizing (Multi-Density)**:
     - *Scope*: Interactive targets across viewports.
     - *Permissions*: Minimum 44x44px touch targets on mobile/tablet viewports; minimum 24x24px on desktop viewports.
     - *Enforcement*: Playwright bounding box calculation script in `gate.mjs`.
   - **R11: Specialized Clinical Odontogram Invariants**:
     - *Scope*: Odontogram tooth chart (`dc_section1.html`).
     - *Permissions*: FDI Two-Digit Notation (11-48, 51-85) and 10 condition states must be preserved. Abrasion and Attrition must remain hidden (`dc_section1.html:705-706`). POST payload to `/dental/patientdentaldetailconditions` must be identical. Full keyboard/screen-reader navigation required.
     - *Enforcement*: Dedicated odontogram interaction and payload assertion test in `gate.mjs`.
   - **R12: PHI & Clinical Data Privacy Sanitization**:
     - *Scope*: Code, templates, mock databases, screenshots, logs, reports.
     - *Permissions*: Strictly forbidden to commit or log real patient identifiers, phone numbers, email addresses, or clinician identities. Synthetic demonstration data only.
     - *Enforcement*: `verify_security_and_phi.js` regex scan for PHI patterns.
   - **R13: Neutral Branding & Proprietary Asset Replacement**:
     - *Scope*: Logos, headers, footer notices, copyright strings.
     - *Permissions*: Replace proprietary vendor branding ("Pulse", `mydigitalclinic.net`) with a consistent neutral clinical placeholder name (e.g. "Apex Dental Practice Management").
     - *Enforcement*: Grep check in `gate.mjs` verifying zero occurrences of forbidden proprietary vendor brand strings in active views.
   - **R14: Ponytail Principle (Minimal Sufficient Change)**:
     - *Scope*: All code modifications.
     - *Permissions*: Write the minimum code that fully solves the requirement. No speculative frameworks or unused helpers. Every deliberate shortcut or compatibility shim must be marked with a `ponytail:` comment.
     - *Enforcement*: Diff size auditor and automated `ponytail:` comment ledger extractor.
   - **R15: Isolated Semantic Design Tokens (`--ui-*`)**:
     - *Scope*: `tokens.css` and all modern component stylesheets.
     - *Permissions*: All visual styles (colors, typography, spacing, radii, shadows) must reference semantic CSS custom properties (`--ui-*`). No raw hardcoded hex codes or arbitrary pixel margins in component stylesheets.
     - *Enforcement*: CSS style linter checking for raw hex values in `components.css` and `shell.css`.
   - **R16: Incremental Route Migration via Allowlist**:
     - *Scope*: Server-side page migration rollout (`server.js:sendHtml()`).
     - *Permissions*: Pages must be migrated incrementally by adding routes to `MIGRATED_PAGES_ALLOWLIST`. Unmigrated routes must continue rendering the baseline layout without regression.
     - *Enforcement*: Route allowlist check comparing rendered head markup between migrated and unmigrated pages.
   - **R17: Layout Fix Removal Criteria (Loop 10 Only)**:
     - *Scope*: `GLOBAL_LAYOUT_FIX` in `server.js`.
     - *Permissions*: `GLOBAL_LAYOUT_FIX` may only be excised in Loop 10 after all 16 pages and 24 partials are migrated, verified, and pass 3 consecutive green gate runs without it.
     - *Enforcement*: Loop-level gate assertion verifying 0 references to `id="layout-fix"` across all routes in Loop 10.
   - **R18: Three Consecutive Green Runs Rule (3x Stability)**:
     - *Scope*: All quality gate executions.
     - *Permissions*: A gate check is only passed when executed 3 consecutive times with 100% green exit code. Any intermediate failure resets the consecutive pass counter to 0.
     - *Enforcement*: `gate.mjs` executes 3 sequential runs; any non-zero exit aborts the loop.
   - **R19: Automated Rollback on Gate Failure**:
     - *Scope*: Iteration lifecycle.
     - *Permissions*: If an iteration fails quality gates after maximum retry attempts (default: 2), `revert.mjs` must execute immediately to restore the working tree to the last known good commit.
     - *Enforcement*: Automated execution of `revert.mjs` in `loop.mjs`.
   - **R20: Crash Detection & Forensic Quarantine**:
     - *Scope*: Process crashes, syntax errors, server hangs, unhandled exceptions.
     - *Permissions*: Crashed iterations must be trapped, their error traces recorded in `quarantine/`, and the task marked `QUARANTINED` in `BACKLOG.md` without halting the entire engine.
     - *Enforcement*: Process try-catch and child-process error handler in `loop.mjs`.
   - **R21: Empirical Evidence & Artifact Grounding**:
     - *Scope*: Reports, summaries, status claims.
     - *Permissions*: No status claim ("PASS", "FIXED", "VERIFIED") is valid without citing a concrete artifact path (log file, screenshot PNG, diff JSON).
     - *Enforcement*: Automated report parser rejecting unsourced claims.
   - **R22: Git Branch Isolation & Commit Standards**:
     - *Scope*: Git repository.
     - *Permissions*: All changes must be committed to `ui-upgrade/full-redesign`. Commits directly to `main` are strictly forbidden. Commits must follow format: `loopN: TASK-id description`.
     - *Enforcement*: PreToolUse hook `.claude/hooks/guard.mjs` blocks commits to `main`.
   - **R23: File Ownership & Concurrency Boundaries**:
     - *Scope*: Agent and subagent file edits.
     - *Permissions*: Each subagent may only edit files within its assigned domain (e.g. screens, tokens, shell). Shared files (`tokens.css`, `server.js`) require orchestrator coordination.
     - *Enforcement*: File path boundary validation in `.claude/hooks/guard.mjs`.
   - **R24: Metric Progression & Monotonic Score Quality**:
     - *Scope*: Rubric evaluation in `SCORES.json`.
     - *Permissions*: An iteration must not decrease the overall composite rubric score without an explicit supervisor override. Regressions trigger rework or rollback.
     - *Enforcement*: `score.mjs` delta check against previous loop scores.
   - **R25: Independent Critic Evaluation**:
     - *Scope*: Iteration critique.
     - *Permissions*: Every iteration must be evaluated by the read-only `ui-critic` subagent before completion. The critic is strictly forbidden from writing code.
     - *Enforcement*: Tool restriction in `.claude/agents/ui-critic.md`.
   - **R26: Allowed & Forbidden Tool/Command Whitelisting**:
     - *Scope*: Terminal command execution.
     - *Permissions*: Allowed: `node`, `npm test`, `npx playwright test`, `git status`, `git diff`, `git add`, `git commit`, `git checkout`, file read/write. Forbidden: destructive shell commands (`rm -rf /`, `format`), force pushes (`git push --force`), remote package downloads during runs, editing guard hooks.
     - *Enforcement*: PreToolUse hook `.claude/hooks/guard.mjs`.
   - **R27: Instruction Conflict Priority Hierarchy**:
     - *Scope*: Ambiguity and conflicting instructions.
     - *Permissions*: Conflicts are resolved strictly in order: Level 1 (Constitutional Safety & Backend Invariants) > Level 2 (User Explicit Supervised Directive /goal) > Level 3 (Automated Quality Gate Assertions) > Level 4 (Active Loop Prompt) > Level 5 (Default Heuristics).
     - *Enforcement*: Hardcoded agent operational order.

4. **Allowed & Forbidden Command Sets**:
   - *Allowed*: `node *.mjs`, `node *.js`, `npx playwright test`, `git checkout`, `git add`, `git commit`, `git diff`, `git status`, `npm run *`.
   - *Forbidden*: `git push --force`, `git reset --hard` (outside `revert.mjs`), `curl`, `wget`, `npm install <external-pkg>`, `rm -rf`, modifying `.claude/hooks/guard.mjs`.
5. **Instruction Conflict Priority Order**:
   - `Level 1` > `Level 2` > `Level 3` > `Level 4` > `Level 5`.

#### §6. State-File Templates
1. **`STATE.md` Schema & Template**:
   - Structure: Metadata header (Last Updated, Active Loop, Engine State), Master Loop Matrix (Loops 1-10 with Status, 3x Gate Pass, Artifacts), Gate Engine Invariants & Status table, Viewport Invariants, Recovery/Resume instructions.
2. **`BACKLOG.md` Schema & Template**:
   - Structure: Markdown table / structured catalog with columns:
     `| Task ID | Category | Title | Target Files | Status (PENDING / IN_PROGRESS / VERIFIED / QUARANTINED) | Priority (P0 / P1 / P2) | Loop | Evidence Path | Ponytail Notes |`
   - Complete starting rows pre-populated for Foundation, Shell, 16 Pages, 24 Partials, Odontogram, Accessibility, Responsive, Performance, and Final Cleanups.
3. **`LOG.md` Schema & Template**:
   - Structure: Append-only chronological audit log.
   - Entry format: `### [Timestamp ISO 8601 UTC] — Loop N / Task ID` followed by Agent ID, Actions Taken, Gate Execution Details (Runs 1, 2, 3), Score Delta, Git Commit SHA or Revert Trace, and Artifact File Links.
4. **`SCORES.json` Schema & Template**:
   - JSON structure defining schema version, timestamps, current loop, overall score (0-100), 5 rubric dimension scores (Visual, Responsive, Accessibility, Code Quality, Behavioral Parity) with weights, page-by-page score matrix, and historical trend array.

#### §7. Phase 0 Bootstrap Checklist (P0.1 through P0.12)
1. **P0.1: Git Safety Baseline**: Verify clean working tree (`git status --porcelain` is empty), verify branch is `ui-upgrade/full-redesign`.
2. **P0.2: Runtime & Node Environment**: Check Node.js version (`node -v` >= 18.0.0), verify npm and OS architecture.
3. **P0.3: Dependency Audit & Lockfile Sync**: Verify Playwright browser binaries installed (`npx playwright install chromium`), confirm all dev dependencies match `package.json`.
4. **P0.4: Server Startup & Port Availability**: Launch `server.js` on port 3000, verify HTTP 200 response on `http://localhost:3000/home/index`.
5. **P0.5: Baseline API Contract Verification**: Run `node test_all_apis.js`, verify 69/69 PASS, store baseline log in `docs/ui-upgrade/loops/baseline/`.
6. **P0.6: Baseline Navigation Route Check**: Run `node check_all_page_navs.js`, confirm all 16 routes return HTTP 200 without broken links.
7. **P0.7: Baseline Visual Collision & Overflow Scan**: Run `node scan_all_collisions.js` across 390px, 768px, 1440px viewports; document initial collision baseline.
8. **P0.8: Security, Secret & PHI Sweep**: Run `node verify_security_and_phi.js`, confirm clean synthetic data and zero exposed secrets.
9. **P0.9: PreToolUse Security Guard Self-Test**: Run `node .claude/hooks/guard.mjs --selftest`, assert 100% test cases pass with exit code 0.
10. **P0.10: Migration Allowlist Engine Deployment**: Verify allowlist set exists in `server.js` and `sendHtml()` bypass logic is functional.
11. **P0.11: Empty-200 Asset Trap Sentinel**: Test asset resolver with non-existent path to verify empty-200 detection logic catches 0-byte responses.
12. **P0.12: Initial State File Attestation**: Validate presence and initial syntax of `STATE.md`, `BACKLOG.md`, `LOG.md`, and `SCORES.json`.

#### §8. Loop Iteration Protocol (13 Steps per Focus Unit)
1. **Step 1: Focus Unit Selection**: Read `BACKLOG.md` and `STATE.md`; claim next unblocked item by priority.
2. **Step 2: Context & Needle Gathering**: Inspect target template markup, extract all `server.js` dynamic replacement strings (`.replace(`), catalog DOM IDs and form input names.
3. **Step 3: Baseline Screenshot & Metric Capture**: Run `capture.mjs` against target route to obtain before-screenshots (390px, 768px, 1440px) and baseline a11y score.
4. **Step 4: Surgical Implementation (Ponytail)**: Apply minimal sufficient HTML/CSS edits using `--ui-*` design tokens; preserve all legacy hooks; document shortcuts with `ponytail:`.
5. **Step 5: Dynamic Anchor Verification**: Grep target template against `server.js` replacement needles to guarantee zero broken dynamic injections.
6. **Step 6: Asset Existence & Byte Check**: Confirm all newly referenced CSS/JS/SVG files exist locally with `stat.size > 0`.
7. **Step 7: Allowlist Registration**: Add migrated route path to `MIGRATED_PAGES_ALLOWLIST` in `server.js`.
8. **Step 8: Pre-Gate Local Build & Syntax Check**: Run `node --check` and markup validator on touched files.
9. **Step 9: Multi-Viewport Browser Capture**: Run `capture.mjs` on modified route; archive after-screenshots (390px, 768px, 1440px); record console logs.
10. **Step 10: Visual Regression & Accessibility Diffing**: Run `diff.mjs` for pixel mismatch percentage; run axe accessibility audit.
11. **Step 11: Five-Gate Suite Execution (3x Consecutive)**: Run `node gate.mjs` 3 consecutive times. If any run fails, trigger retry or rollback.
12. **Step 12: Independent Critic Review**: Invoke `ui-critic` subagent on captured artifacts; generate `critique.md`.
13. **Step 13: Commit, Score Calculation & State Update**: Run `score.mjs`, update `SCORES.json`, mark task `VERIFIED` in `BACKLOG.md`, append `LOG.md`, update `STATE.md`, and commit (`git commit -m "loopN: TASK-id description"`).

#### §9. Curiosity Engine Interrogation Protocol
1. **Autonomous Multi-Viewport Inspection**:
   - Systematically tests pages at standard breakpoints (390x844 Mobile, 768x1024 Tablet, 1440x900 Desktop) plus extreme viewports (320x568 Small Mobile, 1920x1080 Ultra-wide).
2. **Defect Generation**:
   - Automatically detects layout anomalies: text clipping, overlapping touch targets, unstyled form controls, missing alt attributes, contrast failures.
   - Categorizes findings into structured backlog issues with severity ratings: `S0` (Blocker), `S1` (Major), `S2` (Minor), `S3` (Cosmetic).
3. **Visual and Structural Probes**:
   - *Data Density Probes*: Injects extreme mock data (e.g., 50-character patient names, 0 appointments vs 100+ appointments).
   - *Zoom Probes*: Evaluates layout behavior at 200% browser zoom, asserting no horizontal overflow or clipped text.
   - *Focus Probes*: Automates Tab key traversal to assert active focus rings and logical tab order.
4. **Edge-Case Discovery**:
   - Simulates slow network / asset load states (skeletons and fallbacks).
   - Validates print stylesheets via Playwright `@media print` emulation.

#### §10. Design DNA and Anti-Template Guidelines
1. **Typography**:
   - Primary: `Atkinson Hyperlegible` (humanist, clinical legibility, SIL OFL 1.1).
   - Vernacular: `Noto Sans Tamil` (local fallback, SIL OFL 1.1).
   - Modular type scale: `--ui-font-size-xs` (12px), `--ui-font-size-sm` (14px), `--ui-font-size-base` (16px), `--ui-font-size-lg` (18px), `--ui-font-size-xl` (20px), `--ui-font-size-2xl` (24px), `--ui-font-size-3xl` (30px).
2. **Spacing**:
   - 4px/8px geometric grid (`--ui-space-1`: 4px, `--ui-space-2`: 8px, `--ui-space-3`: 12px, `--ui-space-4`: 16px, `--ui-space-6`: 24px, `--ui-space-8`: 32px).
3. **Color Theory**:
   - Clinical Teal Theme:
     - Primary Brand: Deep Clinical Teal `--ui-color-primary: #0B6466`.
     - Interactive / Accent: Sea Green `--ui-color-accent: #14919B`.
     - Subtle Tint / Background: Pale Mint `--ui-color-surface-subtle: #E0F4F7`.
     - Neutral Palette: Slate 50 (`#F8FAFC`), Slate 100 (`#F1F5F9`), Slate 200 (`#E2E8F0`), Slate 500 (`#64748B`), Slate 700 (`#334155`), Slate 900 (`#0F172A`).
     - Status Palette: Success Emerald (`#059669`), Warning Amber (`#D97706`), Danger Rose (`#DC2626`), Info Sky (`#0284C7`).
   - Strict WCAG 2.2 AA contrast ratios guaranteed (>= 4.5:1 text, >= 3:1 controls).
4. **Component Hierarchy**:
   - Button hierarchy: Solid Primary, Subtle Secondary, Ghost Tertiary, Destructive Danger.
   - Elevation: Subtle 1px borders (`border: 1px solid var(--ui-color-border)`) prioritized over heavy drop shadows for sterile clinical software.
   - Tabular layouts: High-density data tables with sticky headers, subtle zebra striping, and right-aligned numeric data.
5. **Anti-Patterns (Anti-Template Guidelines)**:
   - NO generic Bootstrap 3/4 aesthetics (avoid chunky gray gradients, default browser focus rings, unpadded form wells).
   - NO AI-slop SaaS templates (no oversized purple gradients, floating landing-page blobs, or playful cartoon illustrations on clinical medical tools).
   - Modern, professional, clinical authentic utility.

#### §11. Evaluation Rubric and Critic Subagent Specification
1. **Rubric Dimensions & Scoring Weights**:
   - **Dimension 1: Visual Design & Consistency (Weight 0.25)**: Semantic token usage, typography scale, spacing rhythm, clean hierarchy.
   - **Dimension 2: Multi-Density Responsiveness (Weight 0.20)**: Zero horizontal overflow at 390px, 768px, 1440px; touch targets >= 44px mobile / >= 24px desktop.
   - **Dimension 3: Accessibility WCAG 2.2 AA (Weight 0.25)**: Single `<h1>`, `<main>` landmark, skip links, contrast >= 4.5:1, keyboard operability, 0 axe violations.
   - **Dimension 4: Code Quality & Maintainability (Weight 0.15)**: Minimal sufficient diffs, documented `ponytail:` comments, no dead CSS.
   - **Dimension 5: Behavioral Parity & Invariants (Weight 0.15)**: 69/69 APIs PASS, zero broken links, dynamic needles intact, odontogram payload identical.
2. **`ui-critic` Subagent Specification**:
   - Persona: Ruthless, adversarial design and accessibility critic. Read-only permissions.
   - Responsibilities: Analyzes screenshots and diffs, searches for visual bugs, touch target overlaps, text clipping, and WCAG violations.
   - Output: `critique.md` with structured defect catalog and score adjustment recommendations.

#### §12. Product Playbooks
1. **Marketing Site Playbook**:
   - Layout Patterns: Hero section with clear value proposition and primary CTA button; social proof logo ribbon; responsive 3-column feature grid; interactive pricing tier table; customer testimonials; FAQ accordion; accessible lead capture form; comprehensive footer.
   - Breakpoints: Mobile (390px stacked), Tablet (768px 2-column), Desktop (1440px multi-column).
2. **Clinic Web Application Playbook (Dental Practice Management System Ground Truth)**:
   - Full 16-page route architecture & 24 partial views.
   - Global Navigation Shell: Responsive top header with neutral clinic logo, search input, notification popover, doctor profile; responsive collapsible sidebar navigation.
   - Odontogram Tooth Chart Workspace (`dc_section1.html`): Dual arch (teeth 11-48, 51-85), 10 condition buttons, accessible keyboard selection (`Space`/`Enter`), exact POST payload to `/dental/patientdentaldetailconditions`.
   - Clinical Tables & Data Views: Appointment lists, patient search, laboratory orders, billing summaries with high-density data tables and status badges.
   - Patient Detail Accordions (`patient_detail.html` + 8 partials): Medical alerts, billing records, consent forms, and contact information with verbatim preservation of server replacement needles.

#### §13. Escalation and Recovery Protocol
1. **Crash Recovery**:
   - Auto-detection of crashed node processes, unhandled exceptions, and port collisions.
   - Process cleanup: automated termination of stale processes on port 3000.
2. **Quarantine Mechanism**:
   - Iterations that crash or trigger fatal errors are isolated in `quarantine/`.
   - Working tree reverted to last green commit; task marked `QUARANTINED` in `BACKLOG.md`.
   - Autonomous looping continues with the next task.
3. **Gate Failure Rollback**:
   - If quality gates fail after 2 retries, `revert.mjs` executes `git checkout -- .` and `git clean -fd` to restore the clean baseline.
4. **Dead-End Detection**:
   - If a backlog item fails 3 consecutive iterations across different prompt strategies, it is marked as a Dead-End and escalated to `DEAD_ENDS.md` for human guidance.
5. **Loop Unstucking**:
   - Automated self-healing routines for common issues (stale git index locks, orphaned Playwright browser instances).

#### §14. Done Criteria and Final Report Format
1. **Definition of Done (DoD)**:
   - 100% of backlog items in `BACKLOG.md` resolved and marked `VERIFIED`.
   - All 16 pages and 24 partials migrated and verified.
   - 5 Quality Gates passed with 3 consecutive green runs (69/69 APIs, 16/16 navs, 48/48 collisions, 0 PHI leaks, 102/102 clicks).
   - WCAG 2.2 AA verified across all pages (0 critical/serious axe-core violations, zoom enabled, `<main>`, `<h1>`, skip link).
   - Zero external CDN requests across all viewports.
   - `GLOBAL_LAYOUT_FIX` removed cleanly in `server.js` (Loop 10).
   - Before/after screenshots archived for all 16 pages at 390px, 768px, and 1440px.
   - Aggregate rubric score in `SCORES.json` >= 90.0.
   - Zero modifications to backend business logic.
2. **Attestation Requirements**:
   - Formal sign-off declaration with commit SHA, timestamp, and independent critic and auditor attestations.
3. **Final Handoff Summary Structure**:
   - Executive Summary.
   - Quantitative Gate Verification Matrix (3x runs evidence).
   - Rubric Score Progression Table.
   - Page-by-Page Migration Matrix (Route, Template, Lines Changed, A11y Status, Viewports Checked).
   - Technical Debt (`ponytail:`) Ledger Summary.
   - Backend Dependencies Catalog (pre-existing backend bugs documented, zero backend code touched).
   - Independent Verification Instructions.

---

## 3. Caveats

1. **Section 15 Division of Responsibilities**:
   - Explorer 1 is scoped to investigate, architect, and map §1 through §14.
   - Runnable harness source code for §15 (`loop.mjs`, `gate.mjs`, `revert.mjs`, `score.mjs`, `capture.mjs`, `diff.mjs`, `.claude/hooks/guard.mjs`, `.claude/agents/ui-critic.md`, `.claude/settings.json`) is being investigated by Explorer 2 (`explorer_survey_2`).
   - Environment, dependency verification, and test scripts are being investigated by Spec Miner 3 (`spec_miner_survey_3`).
2. **Backend Logic Bugs**:
   - Pre-existing backend bugs (such as malformed calendar date range handling in `server.js:291-298` and billing zero coercion at line 675) must remain untouched in `server.js` and be cataloged under Backend Dependencies in compliance with Rule R1.
3. **Static File Server Zero-Byte Trap**:
   - Because `resolveStaticFile` returns HTTP 200 with an empty body for missing static assets, all asset paths must be asserted on disk (`fs.statSync().size > 0`).

---

## 4. Conclusion

1. The architectural structure and exhaustive content specifications for sections §1 through §14 of `UI_EVOLVE.md` are completely mapped and formulated.
2. The 27 constitutional rules (R1 to R27) are defined with verbatim titles, clear operational scopes, explicit permissions, and enforceable automated mechanisms.
3. The state file templates (`STATE.md`, `BACKLOG.md`, `LOG.md`, `SCORES.json`), Phase 0 checklist (P0.1 to P0.12), 13-step iteration lifecycle, curiosity engine interrogation protocol, design DNA, rubric dimensions, product playbooks, escalation procedures, and done criteria are fully detailed without any placeholder omissions.
4. This survey report provides the writer agent with the exact substance needed to author sections §1 through §14 of `UI_EVOLVE.md` in complete alignment with project requirements.

---

## 5. Verification Method

To independently verify the facts and specifications in this report:

1. **Verify Original Request Requirements**:
   ```powershell
   Get-Content -Path "c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md" -Head 100
   ```
2. **Verify 16 Pages and 24 Partials Template Count**:
   ```powershell
   (Get-ChildItem -Path "c:\Users\Abish\Desktop\REA\cleaned-pages\*.html").Count  # Must be 16
   (Get-ChildItem -Path "c:\Users\Abish\Desktop\REA\cleaned-partials\*.html").Count # Must be 24
   ```
3. **Verify Existing Gate Suite Baseline**:
   ```powershell
   node test_all_apis.js
   node check_all_page_navs.js
   node scan_all_collisions.js
   node verify_security_and_phi.js
   node interactive_click_audit.js
   ```
4. **Verify Dynamic String Replacement Needles in `server.js`**:
   ```powershell
   Select-String -Path "server.js" -Pattern 'todaysSchedule', 'divlab', 'PatientDetailsAccordions', 'section1'
   ```
