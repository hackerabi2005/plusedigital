# Orchestration Plan — Full Dental Clinic UI Redesign

## 15-Line Master Plan
1. Establish git branch `ui-upgrade/full-redesign` and verify hermetic test harness.
2. Form hierarchy: 2 Top-Level Managers (Program/Quality, Architecture/Design) and 3 Stream Managers (Foundation, Screens, Verification).
3. Field 10+ specialist subagents with strict file ownership to prevent parallel collisions.
4. Loop 1: Audit verification (build FINDINGS_LEDGER.csv), establish parity checklist, record baseline runs (APIs 69/69, navs, viewports).
5. Loop 2: Implement design system foundation (tokens.css, components.css, shell.css), allowlist in server.js, local SVG icons/fonts.
6. Loop 3: Redesign global shell, Dashboard (home_index), and Appointment List with token integration.
7. Loop 4: Redesign Calendar, Book Appointment, Timings, Patient Detail, and Lab templates.
8. Loop 5: Redesign Dental Consultation and Odontogram chart with full keyboard/screen-reader a11y & payload parity.
9. Loop 6: Redesign remaining 10 pages (Login, Reports, Settings, Search, Profile, Social, Connect, Support, FAQ, Videos).
10. Loop 7: System-wide WCAG 2.2 AA accessibility audit/fix, single h1, main landmark, skip links, contrast, Tamil typography.
11. Loop 8: Responsive multi-density hardening (390px, 768px, 1440px), roomy touch targets, print/PDF layouts.
12. Loop 9: Performance optimization, deduping, asset size audit, safe retirement of legacy CSS overrides.
13. Loop 10: Remove GLOBAL_LAYOUT_FIX in server.js, run 3x regression gate suite (APIs 69/69, collisions, security, visual diffs).
14. Perform adversarial challenge and forensic integrity audit across all modified assets.
15. Synthesize FINAL_REPORT.md, update backlog/progress, and deliver handoff to Sentinel.
