# VERIFICATION LOOP 8 PROMPT

## Loop Title: Multi-Density Responsiveness & Print Stylesheets
## Target Milestone: Loop 8 of 10
## Focus Area: Verify mobile cards, tablet chair-side 44px touch targets, print/PDF clinical case sheet formatting, zoom enabled.

### Carried-Over Evidence from Loop 7
- Loop 7 successfully passed all gates with 3 consecutive green runs.
- APIs: 69/69 PASS.
- Viewports: 48/48 Clean.
- Hermeticity: 0 external requests.

### Tasks for Loop 8
Print CSS, multi-density responsive check log, gate logs, Playwright screenshots

### Verification Criteria
1. Maintain 69/69 on `test_all_apis.js` across 3 consecutive runs.
2. Maintain 0 collisions on `scan_all_collisions.js` (48/48 clean).
3. Validate multi-viewport Playwright screenshots.
4. Confirm 0 external CDN/font/asset requests.
