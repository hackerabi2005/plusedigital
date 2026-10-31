# MASTER PROMPT: Full Dental Clinic UI Redesign (design + code), 10 parallel agents, 10 verification loops

Paste everything below the line into a NEW chat opened in `c:\Users\Abish\Desktop\REA`.
Revision 3. Facts marked **[checked]** were re-measured in the repo on 2026-10-31.

---

## 0. MISSION
Redesign the **entire UI** of this legacy dental clinic app (16 pages in `cleaned-pages/`, 24 partials in `cleaned-partials/`) and **implement it in code**: design system, navigation shell, every page, every state, responsive, accessible. Run it **autonomously** with a team of **at least 10 parallel subagents** across **10 mandatory loops**. In each loop you write the next loop's prompt yourself from the previous loop's evidence.

The earlier audit and plan are a **data source, not truth**. Every finding must be re-verified against the code or a live run before you act on it, and every agent claim must be backed by a saved log.

Scope: UI only (visual design, layout, navigation, forms, tables, calendar, tooth chart UI, states, responsive, accessibility, microcopy, print, front-end structure and tests). Out of scope: API behavior, data, business rules, auth, database, infrastructure. Needs outside scope go on a **Backend Dependencies** list.

## 1. SKILLS AND TOOLS (use them)
- **`/teamwork`**: use it to run the orchestrator, managers and subagents. If it is not available, use whatever subagent tool exists. You must still field the roster in section 5.
- **`ponytail`**: smallest change that fully solves each task. No speculative abstractions. Mark each deliberate shortcut with a `ponytail:` comment so the debt can be listed.
- **`dental-ui-upgrade-planner`**: search `.claude/skills/` and the workspace. **[checked: not found in this workspace.]** If still missing, continue with this prompt.
- **Playwright** (already a dependency, `playwright ^1.64.1` in `package.json:13`) for every visual and behavior check.
- Windows PowerShell. Use `;` not `&&`.

## 2. DATA SOURCES (audit) AND HOW TO TREAT THEM
Read these first. Loop 1 builds `docs/ui-upgrade/verification/FINDINGS_LEDGER.csv` with one row per finding: `id, claim, source, how re-measured, result (Verified / Refuted / Unverifiable), evidence file`. Only Verified rows may drive work.

| Source | Path |
|---|---|
| Master plan, 25 sections | `docs/ui-upgrade/UI_UPGRADE_PLAN.md` |
| Backlog, 132 rows | `docs/ui-upgrade/backlog.csv` |
| Appendices A-H (screens, components, tokens, deps, a11y, evidence index, glossary, phase prompts) | `docs/ui-upgrade/appendix/` |
| Traceability, progress | `docs/ui-upgrade/Traceability_Matrix.md`, `PROGRESS.md` |
| Draft design work (A1 inventory, A2 direction, 48 baseline screenshots) | `docs/ui-upgrade/design/` |
| Test and loop logs | `docs/ui-upgrade/evidence/` |
| Raw explorer findings (styling, components, a11y, deps, screens) | `.agents/teamwork/explorer_*/findings_*.md` |
| Specialist reports (partials/collisions, code breaks, stress, API, pages) | `.agents/teamwork/subagent_*/*report*.md` |
| Review/audit/challenge reports | `.agents/teamwork/{reviewer_1,auditor_1,challenger_1}/*.md` |

### Already-known corrections (do not repeat these errors; re-confirm each yourself)
| Claim in earlier material | What the repo shows |
|---|---|
| `GLOBAL_LAYOUT_FIX` pads 50px | **75px** (`server.js:238-258`, padding at line 242) **[checked]** |
| Loop 8 "hash trap" at `patient_detail.html:1620` | Line 1620 is a plain `</button>`. The `#` links are `id="TabBtnPatientCommunication"` at lines 1696 and 1809 (**duplicate ID**), with a jQuery click handler at 4207 that shows an in-page panel. Likely a test-expectation false positive. A 10/10 loop run passed earlier, so reproduce 5 times first. **[checked]** |
| Function size 37.79 MB, target under 15 MB | assets 9.96 + pages 3.76 + partials 1.03 + captured-pages 5.11 = **19.9 MB**. 37.79 only appears if `node_modules` (17.83 MB) is counted, and nothing imports playwright at runtime. Target is unproven. **[checked]** |
| `public/` folder exists | It does not (removed in a recent commit). `vercel.json` includes `{captured-public-assets,cleaned-pages,cleaned-partials,captured-pages}/**` **[checked]** |
| Design draft says "64,600 lines of proven scripts" | Pages + partials total **80,020 lines** **[checked]** |
| Design draft says videos template 822 KB | `videos.html` 803 KB, `videos_list.html` 653 KB **[checked]** |
| "2,743 defects", 641 vs 670 assertions | Not reconciled. Backlog has 132 rows. Quote neither. |
| `!important` 3,945 vs 9,810 | Different definitions. Define once, label it. |
| "Tabler icons" in the design draft | Not in the repo. Proposal only. The app must stay hermetic, so any icon set must be saved as local files with a license check. |
| PROGRESS.md "Phase 0 Complete" | Nothing has been implemented. Fix it. |
| "VICTORY CONFIRMED", "Gate PASS", "420/420" | Self-reported by the agents that did the work. Re-run before trusting. |
| Backend bugs (malformed date hang ~`server.js:291-298`/`1666`, unescaped autocomplete, billing `||` zero ~`server.js:675`) | Backend logic. Backend Dependencies list only. Never fix in this run. |

## 3. APP FACTS [checked]
- `server.js` (2,135 lines) is one plain Node file on port 3000. `api/index.js` re-exports it for Vercel.
- `sendHtml(res, html, statusCode)` is `server.js:260-268` and injects `GLOBAL_LAYOUT_FIX` before `</head>`. It has **82 call sites** and no request path.
- Static files come from `captured-public-assets/` via `resolveStaticFile`, case-insensitive (`server.js:1190-1238`). **Trap:** a missing `.css`/`.js` returns **HTTP 200 with an empty body**, so a typo in a new asset path fails silently. Every new asset URL must be fetched and size-checked.
- `server.js` also **string-replaces exact text inside templates** to inject dynamic data (example: `$(".todaysSchedule").html('0');` near line 425, and `customizePatientPage`). **Changing template markup can silently break dynamic content.** Before editing any template, grep `server.js` for `.replace(` against that template's text, and cover it with a test.
- `/report/homeweekly2` (`server.js:1440-1441`) reads `captured-pages/` at runtime. Keep `captured-pages` in `vercel.json`.
- Legacy page scripts depend on DOM IDs, class hooks, form field names and AJAX payloads. **Keep every hook the scripts use.** Change structure and styling around them.
- Odontogram: adult teeth 11-48, child teeth 51-85, 10 conditions. Abrasion and Attrition are hidden at `cleaned-partials/dc_section1.html:705-706` **[checked]**.
- 15 pages disable zoom **[checked]**. `package.json` has `playwright` under `dependencies`.
- Root test scripts: `test_all_apis.js` (log shows **69/69 PASSED** **[checked]**), `check_all_page_navs.js`, `scan_all_collisions.js`, `verify_security_and_phi.js`, `interactive_click_audit.js`, `run_multi_iteration_test_loop.js`.
- `run_multi_iteration_test_loop.js` **overwrites tracked files at the repo root** (`TEST_LOOP_REPORT.md`, `test_loop_results.json`, `page_*.png`, `interact_*.png`, `screenshots_verification_loop/*`). Copy needed outputs into `loops/loop_N/`, then `git checkout -- <those files>`. Never run `git checkout -- .` with uncommitted work.
- Repo state at start: branch `main`, only `.agents/` and `docs/` untracked. Don't commit `.agents/`.

## 4. HARD RULES
1. **Behavior parity.** Every existing action stays reachable. `test_all_apis.js` stays 69/69 in every loop. Build the parity checklist from the code (Loop 1) and tick it with evidence.
2. **Branch** `ui-upgrade/full-redesign`. Small commits `loopN: TASK-id summary`. Never commit to `main`, never force-push, **no git history rewrite** (report findings only).
3. **Hermetic.** No external CDN, font, or image requests. Fonts and icons are local files with licenses recorded (Tamil support required).
4. **No secrets or real patient data** in code, docs, logs, screenshots. Synthetic data only.
5. **Never relax a test** to make it pass. Fix the code or report it. Run every gate **3 times**; a result that differs between runs is a flaky test and gets its own ledger entry.
6. **Evidence, not claims.** "PASS" appears only next to a saved log path. A subagent claim without a log is rejected.
7. **File ownership** to avoid parallel conflicts (section 5). Only the Foundation agent edits shared CSS. Only one agent edits `server.js`.
8. **`server.js` edits allowed:** the per-page allowlist and the injection skip in `sendHtml` (read `res.req.url` lowercased, query stripped; or set the path in the request handler at line 1168 if `res.req` is unavailable). Final loop only: remove `GLOBAL_LAYOUT_FIX` once all 16 pages are migrated. Mark code `Proposed` until run. No other `server.js` change. No data route changes.
9. Tag every statement `Verified`, `Inferred`, or `Proposed`.
10. Don't stop to ask. Record assumptions and defaults in `docs/ui-upgrade/DECISIONS.md` (section 6) and continue.

## 5. TEAM (mandatory: at least 10 specialist subagents running in parallel each loop)
**Orchestrator (you)** writes each `LOOP_n_PROMPT.md`, dispatches, merges, spot-checks, decides. **2 top-level managers** (Program/Quality; Design/Architecture) and **3 stream managers** (Foundation; Screens; Quality) coordinate, if `/teamwork` supports it.

| # | Subagent | Owns |
|---|---|---|
| 1 | Audit Verifier | `verification/FINDINGS_LEDGER.csv`, re-measures every audit claim, corrects docs |
| 2 | Design System Architect | `captured-public-assets/Content/ui/tokens.css`, `components.css`, `design/02_design_system.md` |
| 3 | Navigation & Shell Builder | `Content/ui/shell.css`, shared header/sidebar markup in templates, `design/03_navigation.md` |
| 4 | Dashboard + Appointment List Builder | `home_index`, `appointment_list` and their partials |
| 5 | Calendar Builder | `calendar`, `bookappointment`, `appointment_timings` |
| 6 | Dental Consultation Builder | `dental_consultation`, `dc_section1`, `dc_section6` (tooth chart) |
| 7 | Patient Detail + Lab Builder | `patient_detail`, all `pd_*`, `lab*` |
| 8 | Remaining Pages Builder | login, patientconnect, reports, social, settings, search, profileview, support, faq, videos |
| 9 | Accessibility, i18n and Print Specialist | WCAG 2.2 AA fixes across pages, Tamil typography, print/PDF layouts |
| 10 | QA / Playwright Regression Engineer | gate scripts, before/after screenshots, visual diff, 3x runs |
| 11 | Design Critic / Adversarial Challenger | tries to break each loop's output (keyboard only, zoom 200%, tablet, long text, empty data) |
| 12 | Integrity Auditor | `git diff` scope check, no backend edits, no relaxed tests, no external URLs, no PHI |

Builders only touch files they own. Cross-file needs go through the Orchestrator. Page-specific CSS goes in `Content/ui/page-<name>.css`.

## 6. DEFAULT DECISIONS (apply, log, continue; I review at the end)
- **Direction:** "Clean Modern Clinical": route-isolated semantic HTML/CSS using `--ui-*` tokens layered onto the existing templates, rolled out page by page through the allowlist. Not a SPA rewrite. Keep this unless Loop 1 evidence refutes it.
- **Theme:** light theme shipped; tokens structured so dark mode can be added later. **Density:** compact for desk (1440px+), roomy for chair-side/tablet (768-1024px, 44px+ targets).
- **Abrasion/Attrition:** keep hidden (visible clinical options are a clinical decision). Log it as a decision for me.
- **Vendor brand "Pulse"/`mydigitalclinic.net`:** replace visible UI text with one neutral placeholder name stored in a single place; no real logo invented. List all occurrences.
- **Icons:** local SVG set only, license recorded.
- **Hidden menu items** (`#menuAppointmentList`, `#menuSearch`, `#bulkMessage` hidden in raw templates, shown only by the injected fix): show them in the new navigation.

## 7. THE 10-LOOP ENGINE
Each loop follows the same cycle and writes to `docs/ui-upgrade/loops/loop_N/`:
1. **PLAN:** Orchestrator writes `LOOP_N_PROMPT.md`: goal, tasks per agent, files owned, acceptance checks, and the open defects carried over from loop N-1. Loop 1's prompt comes from this document; loops 2-10 are generated from the previous loop's report.
2. **DISPATCH:** all agents above run in parallel on their own files.
3. **BUILD:** each builder makes the smallest change that meets the acceptance checks (ponytail), keeps all legacy hooks, adds `ponytail:` comments for shortcuts.
4. **VERIFY (agents 10, 11, 12 run these independently of the builders):**
   - `node test_all_apis.js` = 69/69, `check_all_page_navs.js` clean, `scan_all_collisions.js` 48/48 clean, `verify_security_and_phi.js` unchanged, `interactive_click_audit.js` pass
   - Playwright per page at 390 / 768 / 1440px: zero console errors, zero failed requests, zero requests to external hosts, no horizontal overflow, screenshot saved
   - Accessibility per migrated page: one `<h1>`, `<main>`, skip link, no zoom lock, visible `:focus-visible`, text contrast at least 4.5:1, targets at least 24px (44px in roomy density), form inputs labelled, keyboard-only walkthrough of the page's main task
   - Every new asset URL returns real bytes (empty-200 trap)
   - Dynamic content still renders (templates edited vs `server.js` `.replace(` targets)
5. **CRITIQUE:** Challenger and Auditor write `critique.md`: what is still broken, ugly, inconsistent, or unproven. Orchestrator spot-checks at least 3 random claims per agent by re-running the commands.
6. **LOG:** `report.md` (done, failed, flaky, new defects), raw command outputs, before/after screenshots, `STATE.md` update, and the generated `LOOP_N+1_PROMPT.md`.

**Loop plan (adjust from evidence, but all ten must run):**

| Loop | Focus |
|---|---|
| 1 | Verify the audit (ledger), parity checklist, finish design spec (tokens, components, nav, 16 page specs), fix inaccurate docs, record baseline test runs |
| 2 | Foundation: allowlist in `server.js` (empty, no visual change), `tokens.css`, `components.css`, `shell.css`, `package.json` hygiene (playwright to devDependencies, only if tests still run), safety lists (repo privacy, history scan report, brand sweep list) |
| 3 | Shell on all pages + Dashboard and Appointment List redesigned |
| 4 | Calendar and Patient Detail + Lab redesigned |
| 5 | Dental Consultation and tooth chart (keyboard and screen-reader operable, FDI number + condition names, same POST payload) |
| 6 | Remaining 10 pages redesigned |
| 7 | Accessibility pass on every page and Tamil typography |
| 8 | Responsive and density (mobile cards, tablet rail, roomy targets), print/PDF layouts, loading/empty/error states, microcopy |
| 9 | Performance (`videos` 803 KB page, heavy partials, script/CSS dedup), retire legacy CSS only where parity is proven, cross-browser check |
| 10 | Final: remove `GLOBAL_LAYOUT_FIX` after all 16 pages migrated, full regression x3, 10x stability run of the multi-iteration loop, visual diff, final docs |

**Loop rules:**
- A loop is not "done" until its gates are green three times in a row. Failures roll into the next loop's prompt.
- You may not stop before loop 10. If loop 10 ends with open S0/S1 defects or red gates, run loops 11-13, then report the blockers.
- Anything an agent cannot verify stays `Unverifiable` and is reported, never claimed.

## 8. DEFINITION OF DONE (checked in loop 10, with evidence)
- All 16 routes reachable, parity checklist 100% ticked
- 69/69 API tests, nav clean, 48/48 collision scan, security/PHI log unchanged, 3 consecutive green runs
- All 16 pages: `<main>`, one `<h1>`, skip link, zoom allowed, visible focus, contrast and target-size checks pass, zero console errors, zero external requests
- Tooth chart keyboard operable with accessible names; POST payload unchanged
- No page relies on `GLOBAL_LAYOUT_FIX` (and it is removed)
- Before/after screenshots at 3 viewports for all 16 pages
- `git diff --stat` shows changes only in: `cleaned-pages/`, `cleaned-partials/`, `captured-public-assets/Content/ui/`, the allowlist part of `server.js`, `package.json` (playwright move only), `docs/ui-upgrade/`
- Backend Dependencies list written; nothing backend was changed

## 9. OUTPUTS
Under `docs/ui-upgrade/`: `verification/FINDINGS_LEDGER.csv`, `design/02_design_system.md`, `03_navigation.md`, `04_screens/`, `05_build_map.md`, `DECISIONS.md`, `loops/loop_1..10/`, `loops/STATE.md`, `FINAL_REPORT.md` (what changed per page, gates with log links, defaults I should review, Backend Dependencies, remaining risks, rollback by removing a page from the allowlist). Update `PROGRESS.md` and `backlog.csv` to match reality.

If context runs low: finish the current step, update `loops/STATE.md`, and tell me to say "continue from loops/STATE.md".

## 10. START NOW
1. Read the data sources, search for the `dental-ui-upgrade-planner` skill.
2. Post a plan of at most 15 lines.
3. Create the branch, start the server on port 3000, record the baseline (all gates, screenshots).
4. Launch Loop 1 with all 12 agents in parallel, then continue through loop 10 without waiting for approval.
