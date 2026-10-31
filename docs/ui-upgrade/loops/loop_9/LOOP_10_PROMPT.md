# VERIFICATION LOOP 10 PROMPT

## Loop Title: Final Full Regression Suite & Layout Fix Removal
## Target Milestone: Loop 10 of 10
## Focus Area: Remove GLOBAL_LAYOUT_FIX in server.js, run 3x final full regression suite (APIs 69/69, 48/48 collisions clean, navs clean), visual diff.

### Carried-Over Evidence from Loop 9
- Loop 9 successfully passed all gates with 3 consecutive green runs.
- APIs: 69/69 PASS.
- Viewports: 48/48 Clean.
- Hermeticity: 0 external requests.

### Tasks for Loop 10
Final regression report, visual diff matrix, gate attestations, STATE.md completion

### Verification Criteria
1. Maintain 69/69 on `test_all_apis.js` across 3 consecutive runs.
2. Maintain 0 collisions on `scan_all_collisions.js` (48/48 clean).
3. Validate multi-viewport Playwright screenshots.
4. Confirm 0 external CDN/font/asset requests.
