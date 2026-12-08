# Cycle-2 Multi-Agent Overhaul Plan — Pulse Digital Clinic

> **Goal**: Transform Pulse Digital Clinic from a split, 4 MB-per-page legacy hybrid preloaded with sample patient data and 28 HTTP-404 clinical endpoints into a **unified, lean, offline-first, Rust+WASM-accelerated clinical workstation** that boots cleanly with **zero preloaded patient records**, full local CRUD persistence, stacked mobile table cards (`<= 640px`), crisp `<select>` controls, `0` Axe violations, and `0` WCAG 2.2 `< 24×24px` touch targets.  
> **Owner Decisions Locked via `/grill-me`**: `[D1]` Zero brand logos; `[D2]` Zero external network calls/CDNs; `[D3]` Zero preloaded patient data (no Demo Data button); `[D4]` Unify 6 bloated core clinical pages onto single lean shell + prune dead partials/assets & sync `ASSETS.json`/`verify.js`; `[D5]` Rebuild `ui/pulse-compute.wasm` from zero-external-dep Rust crate (`wasm/pulse-compute/`) via local `cargo 1.97.0` / `wasm32-unknown-unknown`; `[D6]` Stacked `[data-label]` mobile cards below `640px` + wire all 8 Patient Detail Clinical Actions in-context + `Complete Consultation` + `Upper/Lower Notes` + all 4 Patient Connect filters.

---

## 1. Execution Waves & Dependencies

```text
Wave 1 (Parallel on fresh worktrees from main HEAD)
  ├── Agent 1 (fix/c2-agent-1-backend)  ── Zero-patient seed, 25+ clinical APIs, shared shell HTML injector (lib/shell.js), views hex/ARIA tab fixes
  └── Agent 2 (fix/c2-agent-2-styles)   ── tokens.css trim, ui.css slimming & !important reduction, select chevron specificity fix, mobile card tables, u24=0 targets, print.css
         │
         ▼  Merge Wave 1 ──► ui-c2-integration
         │
Wave 2 (Parallel worktrees branched from Wave 1 merged ui-c2-integration)
  ├── Agent 5 Phase A (fix/c2-agent-5-wasm-qa) ── Rust crate wasm/pulse-compute/ -> ui/pulse-compute.wasm + ui/pulse-wasm.js + ui/ui-flows.js + ui/ui-a11y.js + package.json
  ├── Agent 3 (fix/c2-agent-3-clinical)        ── Rewrite 6 legacy clinical monoliths (4.1 MB -> <0.7 MB) onto shared shell, strip 82 Yalini/2223997 refs + debugger/confirm, wire 8 Patient Detail modals, Consultation & Empty States
  └── Agent 4 Phase A (fix/c2-agent-4-ops)     ── Unify mobile/tablet header (#mobSearch, bell, quickbook, NR) on 9 lean pages, uniform .ui-modal-backdrop, Patient Connect 4 filters + Tamil, data-label tables
         │
         ▼  Merge Wave 2 ──► ui-c2-integration
         │
Wave 3 (Sequential on ui-c2-integration)
  ├── Step 3A: Agent 4 Phase B ── Delete 8 unused cleaned-partials/*, prune truly unreferenced captured-public-assets/* (preserving Content/ui/print.css & NotoSansTamil*), regenerate ASSETS.json ──► merge
  └── Step 3B: Agent 5 Phase B ── Update verify.js, test_local_storage.js, capture.js for zero-patient-seed -> full CRUD E2E + Rust cargo test --offline + pruned ASSETS.json + 72-capture audit/screens/after/ + stale Cycle-1 cleanup ──► merge to main
```

### Dependency Rationale
1. **Agents 1 & 2 first (Wave 1)**: Agent 3 and Agent 4 cannot unify headers/sidebars, consume clean `<select>` / `[data-label]` card / modal tokens, or bind the 28 new clinical endpoints until `lib/shell.js`, `server.js`, `lib/views.js`, `ui/tokens.css`, and `ui/ui.css` establish the canonical contracts.
2. **Agents 3, 4A, & 5A in Wave 2**: File sets are 100% disjoint. Agent 5A freezes the `window.pulseWasm.*` and `.ui-modal-backdrop` contracts in `HANDOFF.md` at the start of Wave 2 (or merges `pulse-wasm` contract early) so Agents 3 & 4 wire straight into them.
3. **Agent 4B in Wave 3A before Agent 5B**: Asset pruning must run *after* Agent 3 eliminates the legacy CSS/JS imports from the 6 bloated HTML pages, and *before* Agent 5 updates `verify.js` to validate the new lean `ASSETS.json` parity manifest.

---

## 2. Strict File-Ownership Matrix (Zero Overlaps)

| File / Directory Pattern | Owner | Notes / Restrictions |
| :--- | :--- | :--- |
| `server.js`, `lib/seed.js`, `lib/store.js`, `lib/shell.js`, `lib/views.js`, `local_clinic_store.json` | **Agent 1** | Only Agent 1 edits backend JS & initial store. Must keep Vercel `handleRequest` export & read-only FS `/tmp` fallback. |
| `ui/tokens.css`, `ui/ui.css`, `captured-public-assets/Content/ui/print.css` | **Agent 2** | Only Agent 2 edits stylesheets. Zero raw hexes outside `ui/tokens.css`. |
| `cleaned-pages/home_index.html`, `calendar.html`, `appointment_list.html`, `search.html`, `patient_detail.html`, `dental_consultation.html`, `cleaned-partials/dc_section1.html`, `alertdetails.html`, `getdoctor.html`, `homeweekly2.json`, `patientqueue.html`, `todayappointments.html` | **Agent 3** | Only Agent 3 edits the 6 core clinical pages & 6 active clinical partials. |
| `cleaned-pages/lab.html`, `patientconnect.html`, `reports.html`, `videos.html`, `social.html`, `settings.html`, `profileview.html`, `support.html`, `faq.html`, `account_login.html`, `cleaned-partials/report_patient.html`, `lab_divlaborder.html`, `lab_menulab.html` | **Agent 4** | Agent 4 Phase A edits these 10 pages + 3 partials. |
| Deletion of 8 dead `cleaned-partials/*.html` (`appointment_timings`, `dc_section6`, `home_recentactivity`, `lab_divlab`, `pd_billingDetail`, `pd_divid`, `pd_PatientDetailsAccordions`, `videos_list`); pruning of unreferenced `captured-public-assets/**` (**EXCEPT** `Content/ui/print.css` and `Content/ui/fonts/NotoSansTamil*`); `ASSETS.json` | **Agent 4** | Executed strictly in **Wave 3A** after Agent 3 merges. Never delete `Content/ui/print.css` or fonts/scripts referenced by unified pages! |
| `package.json`, `wasm/pulse-compute/**` (`Cargo.toml`, `src/lib.rs`, `build.ps1`), `ui/pulse-compute.wasm`, `ui/pulse-wasm.js`, `ui/ui-flows.js`, `ui/ui-a11y.js`, `verify.js`, `test_local_storage.js`, `audit/tools/capture.js`, `audit/screens/after/*`, cleanup/refresh of stale Cycle-1 `audit/agent-*-*.md` | **Agent 5** | Phase A (WASM + runtime JS + `package.json`) in Wave 2; Phase B (`verify.js` + E2E + `capture.js` + stale `audit/` refresh) in Wave 3B. |
| `audit/agent-N-findings.md`, `audit/agent-N-verification.md` | **Respective Agent N** | Each agent writes only its own Cycle-2 findings and verification reports. |
| `agents/HANDOFF.md` | **Shared Append-Only** | Sectioned per agent / structured `C2-HO-XXX` entries only; never delete another agent's entries. |
| `api/index.js`, `vercel.json`, `ui/htmx.min.js`, `ui/fonts/*`, `captured-public-assets/Content/ui/fonts/NotoSansTamil*`, `STACK.md`, `ROUTES.md`, `API_MAP.md`, `audit/KNOWLEDGE.md`, `audit/DIRECTION.md`, `agents/*` | **READ-ONLY** | Do not modify hosting adapters, vendor HTMX, bundled fonts, or planning docs during implementation. |

---

## 3. Conflict & Handoff Protocol (`agents/HANDOFF.md`)

When any agent needs a change in a file owned by another lane (or publishes a frozen contract for downstream waves):
1. Do **not** edit a file outside your owned column in Section 2.
2. Append a numbered entry to `agents/HANDOFF.md` using:
   ```markdown
   ### C2-HO-XXX | From: Agent X -> To: Agent Y | Status: OPEN
   - **Target file**: `path/to/file`
   - **Related finding**: `P0-0X` / `FX-XX`
   - **Exact change requested**: Precise selector, endpoint URL, DOM ID, or token contract.
   - **Why needed**: Concrete unblock reason.
   - **Resolution**: *(filled with commit hash when RESOLVED)*
   ```
3. Coordinator integrates/rebases branches at each wave gate and verifies resolution before unlocking the next wave.

---

## 4. Exact Git Worktree & Branch Creation Commands (Windows PowerShell)

Create an integration branch `ui-c2-integration` from clean `HEAD` first:

```powershell
# From c:\Users\Abish\Desktop\REA
git branch -f ui-c2-integration HEAD
New-Item -ItemType Directory -Force -Path ..\REA-worktrees-c2 | Out-Null

# Wave 1 worktrees (parallel)
git worktree add -b fix/c2-agent-1-backend ..\REA-worktrees-c2\agent-1 ui-c2-integration
git worktree add -b fix/c2-agent-2-styles  ..\REA-worktrees-c2\agent-2 ui-c2-integration

# After Wave 1 merges into ui-c2-integration, create Wave 2 worktrees (parallel):
git worktree add -b fix/c2-agent-3-clinical ..\REA-worktrees-c2\agent-3 ui-c2-integration
git worktree add -b fix/c2-agent-4-ops      ..\REA-worktrees-c2\agent-4 ui-c2-integration
git worktree add -b fix/c2-agent-5-wasm-qa  ..\REA-worktrees-c2\agent-5 ui-c2-integration
```

Each agent must work exclusively inside its own worktree (`..\REA-worktrees-c2\agent-N`), run an isolated test server on port `311N` with `$env:CLINIC_STORE_PATH = "$env:TEMP\pulse_c2_agentN.json"`, make **one atomic commit per logical fix**, and never share temp stores across agents.

---

## 5. Risks & Rollback Plan

| Risk | Mitigation |
| :--- | :--- |
| **Deleting `captured-public-assets/` files still needed by `calendar.html`, `home_index.html`, or `search.html`** | Strict Wave 3A ordering + automated grep/AST check across ALL final Wave-2 HTML/JS/CSS before deletion + `verify.js` parity check. |
| **Updating `lib/seed.js` / `local_clinic_store.json` to 0 patients breaks existing `verify.js` before Wave 3B** | Wave 1 & Wave 2 agents validate empty-store boot cleanly + use their own isolated CRUD Playwright/curl smoke tests against port `311N`; Agent 5 updates `verify.js` & `test_local_storage.js` in Wave 3B to seed ephemeral data via POST APIs and assert zero-preload first-run behavior. |
| **`cargo build --target wasm32-unknown-unknown` attempts crates.io network fetch** | Zero external `[dependencies]` allowed in `wasm/pulse-compute/Cargo.toml`; enforce `--offline` flag cleanly in build script and test. |
| **Shell Chrome Drift across 15 Authenticated Pages** | Agent 1 exposes canonical topbar/sidebar injection (`renderUnifiedChrome` marker or `applyShell()` transform in `lib/shell.js`) or shared HTML contract; Agents 3 & 4 drop all bespoke copy-pasted `<nav>` / `<aside>` boilerplate. |
| **Reverting a Misbehaving Lane** | Atomic per-fix commits + isolated `fix/c2-agent-N-*` branches allow `git revert <commit>` or dropping a single worktree merge commit on `ui-c2-integration` without losing `main` or completed lanes. Cleanup after final merge: `git worktree remove` each folder and delete `..\REA-worktrees-c2`. |
