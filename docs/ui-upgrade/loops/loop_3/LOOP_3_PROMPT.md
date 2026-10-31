# VERIFICATION LOOP 3 PROMPT

## Loop Title: Global Navigation Shell, Dashboard & Appointment List
## Target Milestone: Loop 3 of 10
## Focus Area: Verify shell rollout, Dashboard (home_index), and Appointment List templates with semantic layout and legacy hook preservation.

### Required Deliverables
Migrated shell templates, appointment list view, gate logs, Playwright screenshots

### Gate Acceptance Criteria
1. `test_all_apis.js` must achieve 69/69 PASS across 3 consecutive runs.
2. `check_all_page_navs.js` must verify 0 broken sidebar navigation links.
3. `scan_all_collisions.js` must achieve 48/48 CLEAN text-overlap checks across 390px, 768px, 1440px viewports.
4. `verify_security_and_phi.js` must confirm 0 secret leaks and synthetic data integrity.
5. Playwright viewport suite across all 16 routes must report 0 console errors and 0 external network requests.
6. All new asset URLs must return HTTP 200 with non-empty bodies (> 0 bytes).
