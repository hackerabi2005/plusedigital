# VERIFICATION LOOP 3 PROMPT

## Loop Title: Global Navigation Shell, Dashboard & Appointment List
## Target Milestone: Loop 3 of 10
## Focus Area: Verify shell rollout, Dashboard (home_index), and Appointment List templates with semantic layout and legacy hook preservation.

### Carried-Over Evidence from Loop 2
- Loop 2 successfully passed all gates with 3 consecutive green runs.
- APIs: 69/69 PASS.
- Viewports: 48/48 Clean.
- Hermeticity: 0 external requests.

### Tasks for Loop 3
Migrated shell templates, appointment list view, gate logs, Playwright screenshots

### Verification Criteria
1. Maintain 69/69 on `test_all_apis.js` across 3 consecutive runs.
2. Maintain 0 collisions on `scan_all_collisions.js` (48/48 clean).
3. Validate multi-viewport Playwright screenshots.
4. Confirm 0 external CDN/font/asset requests.
