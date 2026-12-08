# 5-Agent UI/UX Overhaul Execution Plan — Pulse Clinic

> **Repo**: `c:\Users\Abish\Desktop\REA`  
> **Reference Docs**: `audit/KNOWLEDGE.md` (findings `UX-01`–`UX-15`), `audit/DIRECTION.md` (design direction), `audit/screens/before/` (72 baseline screenshots + `metrics.json`).  
> **Owner Decisions (Mandatory Across All 5 Chats)**:
> 1. **No Brand Logo**: Remove all brand logos/wordmarks/emblems (`#PulseNavLogo`, `clinic-logo.svg`, login logo marks) across desktop, tablet, mobile, and login.
> 2. **Light-First Clinical Mode Only**: No dark mode toggle in this pass; keep `ui/tokens.css` clean and token-driven.
> 3. **Local-First Now, Hosting-Ready Later**: Zero external network calls, CDNs, or auto-loaded iframes during local runs. Keep `api/index.js` and `vercel.json` untouched & compatible (no hardcoded `localhost` URLs in app HTML/JS, keep `lib/store.js` read-only-FS safe). For `/home/videos`, build a lean, data-driven local Video Library (`state.videos` with Add/Edit link support) so the owner can attach embed links after hosting.
> 4. **5-Chat Copy-Paste Workflow**: Each `agents/agent-N.md` is a self-contained prompt ready to paste into its own chat window.
> 5. Keep `npm run verify` (42/42) and `node test_local_storage.js` passing throughout.

---

## 1. Execution Order & Dependency Graph

```mermaid
flowchart LR
  subgraph W1["Wave 1 — Foundation (Run in Parallel)"]
    A1["Agent 1\nBackend, Patient Scoping,\nTimezone & Missing APIs"]
    A2["Agent 2\nTokens, Unified ui.css,\nShell & Responsive CSS"]
  end

  M1["Merge Wave 1 -> integration"]

  subgraph W2["Wave 2 — Screens & Runtime (Run in Parallel)"]
    A3["Agent 3\nCore Clinical Pages\n(6 pages + 12 partials)"]
    A4["Agent 4\nOps, Reports, Connect,\nSocial, Videos, Settings, Auth"]
    A5["Agent 5\nui-flows.js, ui-a11y.js,\nQuickBook, Focus Traps & Tests"]
  end

  M2["Merge Wave 2 -> integration"]
  V["Final Verification\nAgent 5 runs verify + tests +\nafter screenshots (360/768/1440)"]

  A1 --> M1
  A2 --> M1
  M1 --> A3
  M1 --> A4
  M1 --> A5
  A3 --> M2
  A4 --> M2
  A5 --> M2
  M2 --> V
```

### Why This Order
- **Wave 1 (`Agent 1` + `Agent 2` in parallel)**:
  - `Agent 1` fixes P0 patient-scoping (`UX-01`), calendar timezone (`UX-02`), blank Today's Schedule / broken slot classes (`UX-04`), broken Reports/Social endpoints (`UX-07`), all 18 unhandled AJAX routes & HTTP 404 (`UX-11`), XSS escaping & Settings CRUD (`UX-14`).
  - `Agent 2` locks down `ui/tokens.css`, consolidates `ui/ui.css`, neutralizes conflicting `captured-public-assets/Content/ui/*.css` rules, fixes the locked mobile drawer specificity bug (`UX-03`), restores hidden sidebar links (`UX-06`), fixes white-on-white search placeholder (`UX-08`), and defines responsive/contrast/button-hierarchy CSS (`UX-10`, `UX-13`, `UX-15`).
- **Wave 2 (`Agent 3` + `Agent 4` + `Agent 5` in parallel after rebasing onto merged Wave 1)**:
  - `Agent 3` and `Agent 4` immediately consume Agent 1's new endpoints/patient-scoped views and Agent 2's canonical tokens/classes without guessing contracts.
  - `Agent 5` builds interactive JS flows (`ui-flows.js`), accessibility/focus traps (`ui-a11y.js`), Quick-Book modal, global search dropdown, confirmation dialogs, and expanded automated regression checks against the real DOM/API contracts.
- **Wave 3 (Final Gate)**: Merge Wave 2 branches, run `npm run verify`, `node test_local_storage.js`, and `node audit/tools/capture.js http://localhost:3123 audit/screens/after`, then compare before/after screenshots and metrics.

---

## 2. File-Ownership Table (Zero Overlaps)

No two agents may edit the same path. Every file below has exactly one owner:

| Agent | Branch | Owned Files & Globs | Findings Owned |
| :--- | :--- | :--- | :--- |
| **Agent 1** — Backend & Data Integrity | `fix/agent-1-backend` | `server.js`, `lib/seed.js`, `lib/store.js`, `lib/views.js`, `lib/shell.js` *(new)*, `audit/agent-1-findings.md`, `audit/agent-1-verification.md` | `UX-01`, `UX-02`, `UX-04` (server), `UX-07` (server), `UX-11` (routes/404), `UX-14` |
| **Agent 2** — Design System & Shell CSS | `fix/agent-2-styles` | `ui/tokens.css`, `ui/ui.css`, `captured-public-assets/Content/ui/*.css`, `audit/agent-2-findings.md`, `audit/agent-2-verification.md` | `UX-03` (CSS), `UX-06` (CSS), `UX-08` (CSS), `UX-10` (CSS), `UX-13` (hierarchy CSS), `UX-15` (CSS) |
| **Agent 3** — Core Clinical Pages | `fix/agent-3-clinical` | `cleaned-pages/home_index.html`, `cleaned-pages/calendar.html`, `cleaned-pages/appointment_list.html`, `cleaned-pages/patient_detail.html`, `cleaned-pages/dental_consultation.html`, `cleaned-pages/search.html`, `cleaned-partials/appointment_timings.html`, `cleaned-partials/todayappointments.html`, `cleaned-partials/home_recentactivity.html`, `cleaned-partials/alertdetails.html`, `cleaned-partials/getdoctor.html`, `cleaned-partials/patientqueue.html`, `cleaned-partials/homeweekly2.json`, `cleaned-partials/pd_divid.html`, `cleaned-partials/pd_billingDetail.html`, `cleaned-partials/pd_PatientDetailsAccordions.html`, `cleaned-partials/dc_section1.html`, `cleaned-partials/dc_section6.html`, `audit/agent-3-findings.md`, `audit/agent-3-verification.md` | `UX-01` (UI), `UX-04` (markup), `UX-05`, `UX-06` (markup), `UX-08` (markup), `UX-09` (core pages), `UX-11` (core flows), `UX-12` (core IDs/a11y), `UX-13` (core pages) |
| **Agent 4** — Ops, Marketing, Settings & Auth | `fix/agent-4-ops` | `cleaned-pages/account_login.html`, `cleaned-pages/lab.html`, `cleaned-pages/patientconnect.html`, `cleaned-pages/reports.html`, `cleaned-pages/social.html`, `cleaned-pages/videos.html`, `cleaned-pages/settings.html`, `cleaned-pages/profileview.html`, `cleaned-pages/support.html`, `cleaned-pages/faq.html`, `cleaned-partials/lab_divlab.html`, `cleaned-partials/lab_divlaborder.html`, `cleaned-partials/lab_menulab.html`, `cleaned-partials/report_patient.html`, `cleaned-partials/videos_list.html`, `audit/agent-4-findings.md`, `audit/agent-4-verification.md` | `UX-07` (UI), `UX-09` (ops/auth pages), `UX-10` (videos/connect bloat), `UX-11` (ops flows), `UX-12` (ops IDs/a11y), `UX-15` (copy/icons) |
| **Agent 5** — Runtime Flows, A11y & QA Gate | `fix/agent-5-flows-qa` | `ui/ui-flows.js`, `ui/ui-a11y.js`, `ui/pulse-wasm.js`, `verify.js`, `test_local_storage.js`, `audit/tools/capture.js`, `audit/agent-5-findings.md`, `audit/agent-5-verification.md` | `UX-03` (drawer JS), `UX-11` (QuickBook/confirm/toasts), `UX-12` (focus traps/keyboard/Axe), Final Regression Gate |

> **Read-Only Reference Files (Do Not Edit Unless Requested via Handoff)**: `package.json`, `package-lock.json`, `api/index.js`, `vercel.json`, `ASSETS.json`, `HANDOFF.md` (existing project doc), `STACK.md`, `ROUTES.md`, `API_MAP.md`, `ui/htmx.min.js`, `ui/pulse-compute.wasm`, `ui/fonts/*`, `captured-public-assets/Content/images/dental/*`.

---

## 3. Conflict & Handoff Protocol (`agents/HANDOFF.md`)

Note: Root `HANDOFF.md` is the existing project documentation; all multi-agent cross-lane requests use **`agents/HANDOFF.md`** (create on first entry).

1. **Never edit a file you do not own.** If you discover a required change in another agent's file (e.g., Agent 3 needs a new CSS utility from Agent 2, or a new endpoint field from Agent 1), append a structured entry to `agents/HANDOFF.md`:
   ```markdown
   ### HO-<NNN> | From: Agent X -> To: Agent Y | Status: OPEN
   - **Target file**: `<exact path>`
   - **Related finding**: `UX-XX`
   - **Exact change requested**: <concise spec: endpoint shape, selector/class name, or DOM hook>
   - **Why needed**: <1 sentence>
   - **Resolution**: *(filled in by target agent with commit hash when DONE)*
   ```
2. **Contract stability**:
   - Agent 1 documents all new/updated endpoints and payload shapes in `agents/HANDOFF.md` at the end of Wave 1 before Wave 2 starts.
   - Agent 2 documents all canonical CSS token names, utility classes (e.g., `.ui-drawer-open`, `.ui-btn-primary`, `.ui-btn-secondary`, `.ui-btn-danger`, `.ui-empty-state`, `.ui-alert-banner`), and neutralized legacy selectors in `agents/HANDOFF.md` at the end of Wave 1.
3. **Merge conflict rule**: Because ownership is 100% disjoint, merge conflicts should only ever happen in `agents/HANDOFF.md` (append-only — resolve by keeping both sections). If any unexpected conflict appears in an owned file, the owning agent's version wins and the non-owner moves its change into a handoff entry.

---

## 4. Exact Git Worktree & Branch Setup + 5-Chat Launch Guide (Windows PowerShell)

### How to Run the 5 Chats
1. Run Steps **0–2** below in PowerShell once to create the Wave 1 worktrees.
2. Open **Chat 1** (working dir `..\REA-worktrees\agent-1`) and paste the full contents of `agents/agent-1.md`.
3. Open **Chat 2** (working dir `..\REA-worktrees\agent-2`) and paste the full contents of `agents/agent-2.md`.
4. Wait until **both Chat 1 and Chat 2 finish**, then run Steps **3–4** in PowerShell to merge Wave 1 and create Wave 2 worktrees.
5. Open **Chat 3**, **Chat 4**, and **Chat 5** in parallel (pointing at `agent-3`, `agent-4`, `agent-5` worktrees) and paste `agents/agent-3.md`, `agents/agent-4.md`, and `agents/agent-5.md`.
6. After Chats 3, 4, and 5 finish, run Step **5** to merge Wave 2, then tell Chat 5 to run the final Wave 3 verification gate (`audit/screens/after/`).

Run from the repository root (`c:\Users\Abish\Desktop\REA`). Before starting, ensure the current `main` branch is clean (or ignore untracked `local_clinic_store.test.json`).

```powershell
# 0. Create an integration branch and a safety tag for rollback
git tag pre-ui-overhaul-baseline
git branch ui-overhaul-integration main

# 1. Create parent directory for sibling worktrees
New-Item -ItemType Directory -Force -Path ..\REA-worktrees | Out-Null

# 2. Wave 1 worktrees (start immediately in parallel)
git worktree add -b fix/agent-1-backend ..\REA-worktrees\agent-1 ui-overhaul-integration
git worktree add -b fix/agent-2-styles  ..\REA-worktrees\agent-2 ui-overhaul-integration

# 3. After Wave 1 finishes, merge into integration:
git checkout ui-overhaul-integration
git merge --no-ff fix/agent-1-backend -m "Merge Agent 1: backend data scoping, timezone, APIs"
git merge --no-ff fix/agent-2-styles  -m "Merge Agent 2: design tokens, shell & responsive CSS"

# 4. Wave 2 worktrees (branched from updated ui-overhaul-integration, run in parallel)
git worktree add -b fix/agent-3-clinical ..\REA-worktrees\agent-3 ui-overhaul-integration
git worktree add -b fix/agent-4-ops      ..\REA-worktrees\agent-4 ui-overhaul-integration
git worktree add -b fix/agent-5-flows-qa ..\REA-worktrees\agent-5 ui-overhaul-integration

# 5. After Wave 2 finishes, merge into integration and run final verification:
git checkout ui-overhaul-integration
git merge --no-ff fix/agent-3-clinical -m "Merge Agent 3: core clinical pages & partials"
git merge --no-ff fix/agent-4-ops      -m "Merge Agent 4: ops, reports, connect, social, videos, settings, auth"
git merge --no-ff fix/agent-5-flows-qa -m "Merge Agent 5: interactive flows, a11y & regression suite"

# 6. Cleanup worktrees after final approval & merge to main:
# git worktree remove ..\REA-worktrees\agent-1
# git worktree remove ..\REA-worktrees\agent-2
# git worktree remove ..\REA-worktrees\agent-3
# git worktree remove ..\REA-worktrees\agent-4
# git worktree remove ..\REA-worktrees\agent-5
```

> **Note on `node_modules` in worktrees**: Each worktree needs `node_modules` for Playwright/Axe verification. Either run `npm ci --offline` (or create a Windows directory junction once per worktree: `cmd /c mklink /J ..\REA-worktrees\agent-1\node_modules c:\Users\Abish\Desktop\REA\node_modules`) so zero network access is needed.
> **Note on isolated test ports & stores**: Each agent MUST run on its own port (`3101`–`3105`) and its own temp `CLINIC_STORE_PATH` (`$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_N.json"`) so parallel agents never fight over port `3000` or `local_clinic_store.json`.

---

## 5. Risk List & Rollback Plan

### Key Risks
1. **Breaking `verify.js` (42/42) or `test_local_storage.js`**: Removing legacy routes, changing HTMX `hx-get="/home/getappointmenttimings"` markers, breaking `window.pulseWasm`, or removing `.ui-scrolled`/`.ui-scroll-top` will break automated parity tests. *Mitigation*: Every agent runs both suites on its own port before finishing.
2. **Legacy Inline jQuery Selector Breakage**: `cleaned-pages/*.html` contains inline jQuery 1.9.1 handlers bound to specific IDs (`#AppointmentTimingsdiv`, `#todayAppointment`, `#todayCheckin`, `#quickAdd`, `#searchTable`, `#calendar`, `#section1`–`#section6`). *Mitigation*: Preserve required functional IDs while removing duplicate copies of those IDs.
3. **Specificity Regression (Repeating Commit `6eed116`)**: Deleting rules from `Content/ui/*.css` without migrating needed layout rules to `ui/ui.css` could regress layouts. *Mitigation*: Agent 2 audits every rule in `Content/ui/*.css` before neutralizing it and verifies all 24 routes at 360/768/1440px.
4. **Cross-Patient State Migration**: Changing `dentalConditions`/`dentalProcedures`/`prescriptions`/`notes` in `lib/store.js` from flat arrays to patient-scoped structures could break existing `local_clinic_store.json` files or `test_local_storage.js` assertions (`after.state.dentalProcedures.some(...)`). *Mitigation*: Agent 1 preserves backward-compatible arrays by adding a `patientId` field to each record (filtering by `patientId` on reads/views) instead of breaking the top-level JSON shape!
5. **Untracked User Data Clobbering**: Running tests against default `local_clinic_store.json` wipes user clinic data. *Mitigation*: Every command sets `CLINIC_STORE_PATH` to a temp file.

### Rollback Plan
- **Single-Agent Rollback**: Because every fix is one atomic commit on its own branch (`fix/agent-N-*`) and merged with `--no-ff`, revert a single fix with `git revert <commit>` or an entire lane with `git revert -m 1 <merge-commit>`.
- **Full Overhaul Rollback**: Reset cleanly to the pre-overhaul baseline tag in one command:
  ```powershell
  git checkout main
  git reset --hard pre-ui-overhaul-baseline
  ```
- **Local Store Recovery**: If a clinic JSON file is ever malformed, `POST /api/local-store/reset` restores clean seed state, and `window.pulseLocalStore.restoreFromBrowser()` restores the last browser snapshot.
