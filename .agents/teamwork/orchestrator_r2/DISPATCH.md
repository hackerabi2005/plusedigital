## 2026-10-31T04:44:24Z

Use a team with at least 10 parallel subagents, 3 stream managers, and 2 top-level managers. Redesign the entire UI of the legacy dental clinic web application (16 pages in `cleaned-pages/` and 24 partial templates in `cleaned-partials/`) and implement it in code across 10 verification loops following `docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md`, adhering to ponytail principles and thinking step-by-step: 1) List the known facts and constraints, 2) Identify potential edge cases or traps, 3) Work through the solution, and 4) State the final answer.

Working directory: c:\Users\Abish\Desktop\REA
Integrity mode: development

## Reference Material
- Master Implementation Specification: docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md
- Master Plan and Audit Data: docs/ui-upgrade/UI_UPGRADE_PLAN.md, docs/ui-upgrade/backlog.csv, docs/ui-upgrade/appendix/ (Appendices A-H)

## Requirements

### R1. Complete Page-by-Page UI Implementation
Redesign and implement in code the entire user interface for all 16 pages (`cleaned-pages/`) and 24 partial templates (`cleaned-partials/`) on branch `ui-upgrade/full-redesign`. Preserve all existing DOM IDs, form field names, class hooks, and AJAX payload structures so underlying client-side logic continues functioning without regression.

### R2. Design System Tokens and Navigation Shell
Build route-isolated semantic CSS tokens (`--ui-*`), reusable component styles (buttons, forms, tables, modals, cards), and a unified responsive shell (header and sidebar) under `captured-public-assets/Content/ui/`. Replace visible vendor branding with a neutral placeholder and migrate pages incrementally via the `server.js` route allowlist.

### R3. Accessibility and Multi-Density Responsiveness
Ensure all redesigned pages meet WCAG 2.2 AA standards with single `<h1>`, `<main>` containers, skip links, enabled viewport zoom, visible focus styling, 4.5:1 text contrast, and interactive touch targets (at least 24px desktop, 44px tablet/mobile). The odontogram tooth chart must support full keyboard navigation, screen-reader labels, and preserve its exact POST payload format.

### R4. Autonomous 10-Loop Verification Engine and Audit Ledger
Execute 10 mandatory verification loops, logging outputs and state in `docs/ui-upgrade/loops/`. In Loop 1, measure every audit claim from `docs/ui-upgrade/` into `docs/ui-upgrade/verification/FINDINGS_LEDGER.csv` (categorized as Verified, Refuted, or Unverifiable); in subsequent loops, generate the next loop prompt from empirical evidence and re-verify gates with three consecutive green runs.

### R5. Hermetic Operation, Backend Invariants, and Ponytail Principles
Operate completely hermetically with zero external CDN, font, or image requests; all fonts and icons must be local files with recorded licenses. Strictly preserve backend integrity with zero edits to data routes, database logic, or business rules in `server.js` (only allowlist configuration and layout injection bypass are permitted). Apply ponytail principles to make the smallest changes that fully solve each task, marking intentional shortcuts with `ponytail:` comments.

## Acceptance Criteria

### Functional Parity and Route Integrity
- [ ] All 16 routes remain reachable and functioning with 100% parity verified against baseline behavior.
- [ ] `node test_all_apis.js` passes 69/69 across every loop without modifying assertions or test thresholds.
- [ ] `check_all_page_navs.js` and `scan_all_collisions.js` pass cleanly with zero detected routing errors or CSS collisions.
- [ ] Odontogram tooth chart is operable via keyboard and screen reader while sending identical POST payloads to existing handlers.

### Design System and Page Redesign
- [ ] Design tokens (`tokens.css`), components (`components.css`), and navigation shell (`shell.css`) are established under `captured-public-assets/Content/ui/`.
- [ ] All 16 pages in `cleaned-pages/` and 24 partials in `cleaned-partials/` are migrated to the new design system via the `server.js` allowlist.
- [ ] `GLOBAL_LAYOUT_FIX` injection in `server.js` is cleanly removed in the final loop once all pages are migrated.
- [ ] Every newly introduced asset path returns valid non-empty HTTP 200 responses.

### Accessibility and Responsiveness
- [ ] Every migrated page includes `<main>`, a single `<h1>`, a skip navigation link, and permits user zoom.
- [ ] Text contrast meets or exceeds 4.5:1 and interactive targets meet minimum size thresholds (24px desktop, 44px mobile/tablet).
- [ ] Zero console errors, zero failed local requests, and zero external network requests during Playwright checks at 390px, 768px, and 1440px viewports.
- [ ] Before and after screenshots at 390px, 768px, and 1440px are saved for all 16 pages under `docs/ui-upgrade/loops/`.

### Verification Engine and Evidence Artifacts
- [ ] 10 verification loops are executed with loop prompts, reports, critique files, and `STATE.md` maintained under `docs/ui-upgrade/loops/`.
- [ ] Audit claims are cataloged and classified (`Verified`, `Refuted`, `Unverifiable`) with evidence paths in `docs/ui-upgrade/verification/FINDINGS_LEDGER.csv`.
- [ ] Gate passes are confirmed with 3 consecutive green runs before concluding each loop.
- [ ] Changes are committed exclusively to branch `ui-upgrade/full-redesign` and touch only `cleaned-pages/`, `cleaned-partials/`, `captured-public-assets/Content/ui/`, the allowlist in `server.js`, and `docs/ui-upgrade/`.
- [ ] Zero changes are made to backend logic, API behavior, or databases; external requirements are documented in a Backend Dependencies list.

---

### Orchestrator Coordination Directives
- **Working directory**: `c:\Users\Abish\Desktop\REA\.agents\teamwork\orchestrator_r2\`
- **Original request**: `c:\Users\Abish\Desktop\REA\.agents\teamwork\ORIGINAL_REQUEST.md`
- **Workspace directory**: `c:\Users\Abish\Desktop\REA`
- Maintain your own `BRIEFING.md`, `plan.md`, and `progress.md` in your working directory.
- Decompose and orchestrate tasks across specialists, stream managers, and top-level managers according to the prompt requirements.
- Update `progress.md` frequently after every milestone/loop.
- When all 10 loops, page redesigns, partials, accessibility, tests, and acceptance criteria are completed, report victory back to me (the Sentinel) with your completion handoff.

## 2026-10-31T04:50:16Z
User status check / instruction: Ensure all subagents (12 specialist subagents across the 3 stream managers and orchestrator) are actively spawned and executing without delay across all 10 loops as requested in NEW_CHAT_IMPLEMENTATION_PROMPT.md. Keep pushing forward autonomously.
