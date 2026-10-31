# VERIFICATION LOOP 1 PROMPT

## Loop Title: Audit Verification, Parity Checklist & Baseline Test Engine
## Target Milestone: Loop 1 of 10
## Focus Area: Verify audit claims, catalog FINDINGS_LEDGER.csv, record 3x baseline gate runs and screenshots across 16 routes at 3 viewports.

### Required Deliverables
FINDINGS_LEDGER.csv, baseline screenshots, gate logs, parity checklist

### Gate Acceptance Criteria
1. `test_all_apis.js` must achieve 69/69 PASS across 3 consecutive runs.
2. `check_all_page_navs.js` must verify 0 broken sidebar navigation links.
3. `scan_all_collisions.js` must achieve 48/48 CLEAN text-overlap checks across 390px, 768px, 1440px viewports.
4. `verify_security_and_phi.js` must confirm 0 secret leaks and synthetic data integrity.
5. Playwright viewport suite across all 16 routes must report 0 console errors and 0 external network requests.
6. All new asset URLs must return HTTP 200 with non-empty bodies (> 0 bytes).
