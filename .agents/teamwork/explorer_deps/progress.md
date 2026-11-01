# Progress - Stream 4: Dependencies & Architecture Explorer

- Status: Completed
- Last visited: 2026-10-29T18:41:00Z
- Completed Tasks:
  1. Audited `server.js`, `package.json`, `package-lock.json`, and `vercel.json` with exact line number citations.
  2. Analyzed `sendHtml()` and `GLOBAL_LAYOUT_FIX` (`server.js:238-268`); designed per-page migration allowlist mechanism and strict CSS isolation pipeline.
  3. Measured Vercel serverless bundling payload (19.96 MB assets + 17.83 MB Playwright), evaluated 50 MB zip limit risk, and formulated 4-part mitigation strategy.
  4. Audited client-side vendor dependencies across all 16 pages and 24 partials (ZingChart replacement, FullCalendar 2 retention, DataTables retention, Tabler SVG sprite, self-hosted Atkinson/Noto fonts, `bs-dialog-compat.js` native `<dialog>` shim).
  5. Isolated and inventoried 69 backend endpoints across 10 clinical functional domains; verified 100% pass rate in `test_all_apis.js`.
  6. Authored comprehensive findings report (`findings_deps.md`) and 5-component handoff report (`handoff.md`).
