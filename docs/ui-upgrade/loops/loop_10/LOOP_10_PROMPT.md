# VERIFICATION LOOP 10 PROMPT

## Loop Title: Final Full Regression Suite & Layout Fix Removal
## Target Milestone: Loop 10 of 10
## Focus Area: Remove GLOBAL_LAYOUT_FIX in server.js, run 3x final full regression suite (APIs 69/69, 48/48 collisions clean, navs clean), visual diff.

### Required Deliverables
Final regression report, visual diff matrix, gate attestations, STATE.md completion

### Gate Acceptance Criteria
1. `test_all_apis.js` must achieve 69/69 PASS across 3 consecutive runs.
2. `check_all_page_navs.js` must verify 0 broken sidebar navigation links.
3. `scan_all_collisions.js` must achieve 48/48 CLEAN text-overlap checks across 390px, 768px, 1440px viewports.
4. `verify_security_and_phi.js` must confirm 0 secret leaks and synthetic data integrity.
5. Playwright viewport suite across all 16 routes must report 0 console errors and 0 external network requests.
6. All new asset URLs must return HTTP 200 with non-empty bodies (> 0 bytes).
