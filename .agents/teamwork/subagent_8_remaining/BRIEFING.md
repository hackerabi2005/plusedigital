# BRIEFING — 2026-10-31T05:00:00Z

## Mission
Redesign and modernize the remaining 10 auxiliary pages in `cleaned-pages/`: login.html, patientconnect.html, reports.html, social.html, settings.html, search.html, profileview.html, support.html, faq.html, videos.html. Preserve all DOM IDs, form fields, and search inputs, fix social.html querySelector syntax, optimize videos.html and videos_list.html, maintain /report/homeweekly2 compatibility, modernize UI with --ui-* tokens, responsive layouts, single <h1>, <main>, skip links, and adhere to ponytail principles.

## 🔒 My Identity
- Archetype: subagent_8_remaining
- Roles: implementer, qa, specialist
- Working directory: c:\Users\Abish\Desktop\REA\.agents\teamwork\subagent_8_remaining
- Original parent: 9e4ece17-6bd5-4406-982d-a77ec0a9e142
- Milestone: Full Dental Clinic UI Redesign - Remaining Pages (Loop 6 / Subagent 8)

## 🔒 Key Constraints
- Preserve all existing DOM IDs, form field names, class hooks, search inputs, and AJAX payload structures.
- For social.html: fix invalid querySelector ID syntax if present, without breaking functionality.
- For videos.html (803 KB) and videos_list.html: optimize structure, deduplicate redundant scripts/styles.
- Keep /report/homeweekly2 compatibility (reads captured-pages/ at runtime).
- Modernize UI using --ui-* tokens, responsive layouts, single <h1>, <main>, skip links.
- WCAG 2.2 AA accessibility: single <h1>, <main>, skip links, zoom enabled, text contrast >= 4.5:1, interactive touch targets >= 24px desktop / 44px mobile.
- Ponytail principles: minimal surgical changes, mark deliberate shortcuts with `ponytail:` comments.
- Hermetic operation: zero external CDN, font, or image requests.
- Strict backend invariant: no changes to backend data routes, database logic, or server.js business rules.
- Do NOT hardcode test results or fabricate verification outputs. Genuine implementations only.

## Current Parent
- Conversation ID: 9e4ece17-6bd5-4406-982d-a77ec0a9e142
- Updated: 2026-10-31T05:00:00Z

## Task Summary
- **What to build**: Redesigned, accessible, responsive, tokenized HTML templates for the 10 auxiliary screens: login.html, patientconnect.html, reports.html, social.html, settings.html, search.html, profileview.html, support.html, faq.html, videos.html (and companion partial videos_list.html if needed).
- **Success criteria**:
  1. All 10 pages modernized using --ui-* tokens, <main>, single <h1>, skip links, zoom enabled.
  2. All DOM IDs, form inputs, buttons, and handlers preserved.
  3. social.html querySelector syntax corrected.
  4. videos.html / videos_list.html optimized and redundant code pruned.
  5. node test_all_apis.js passes 69/69.
  6. check_all_page_navs.js passes cleanly.
- **Interface contracts**: docs/ui-upgrade/NEW_CHAT_IMPLEMENTATION_PROMPT.md, docs/ui-upgrade/UI_UPGRADE_PLAN.md
- **Code layout**: cleaned-pages/ and cleaned-partials/, captured-public-assets/Content/ui/

## Key Decisions Made
- [Pending investigation of current tokens, shell, and page templates]

## Artifact Index
- .agents/teamwork/subagent_8_remaining/DISPATCH.md — Task assignment from orchestrator
- .agents/teamwork/subagent_8_remaining/BRIEFING.md — Situational awareness and state
- .agents/teamwork/subagent_8_remaining/progress.md — Liveness heartbeat and milestone tracker
- .agents/teamwork/subagent_8_remaining/handoff.md — 5-component completion report

## Change Tracker
- **Files modified**: None yet
- **Build status**: Untested
- **Pending issues**: Needs initial codebase survey

## Quality Status
- **Build/test result**: Untested
- **Lint status**: Untested
- **Tests added/modified**: TBD

## Loaded Skills
- **Source**: C:\Users\Abish\.gemini\config\plugins\ponytail\skills\ponytail\SKILL.md
- **Local copy**: C:\Users\Abish\.gemini\config\plugins\ponytail\skills\ponytail\SKILL.md
- **Core methodology**: Lazy senior developer mode: minimum code that solves the task completely, surgical edits, ponytail shortcuts documented.
