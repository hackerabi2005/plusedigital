# VERIFICATION LOOP 5 PROMPT

## Loop Title: Odontogram & Dental Consultation Workflows
## Target Milestone: Loop 5 of 10
## Focus Area: Verify Dental Consultation case sheet, FDI tooth chart keyboard & screen reader accessibility, condition updates POST payload parity.

### Carried-Over Evidence from Loop 4
- Loop 4 successfully passed all gates with 3 consecutive green runs.
- APIs: 69/69 PASS.
- Viewports: 48/48 Clean.
- Hermeticity: 0 external requests.

### Tasks for Loop 5
Accessible odontogram, condition update test logs, gate logs, Playwright screenshots

### Verification Criteria
1. Maintain 69/69 on `test_all_apis.js` across 3 consecutive runs.
2. Maintain 0 collisions on `scan_all_collisions.js` (48/48 clean).
3. Validate multi-viewport Playwright screenshots.
4. Confirm 0 external CDN/font/asset requests.
