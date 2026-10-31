# VERIFICATION LOOP 2 PROMPT

## Loop Title: Design System Foundation & Allowlist Infrastructure
## Target Milestone: Loop 2 of 10
## Focus Area: Verify tokens.css, components.css, shell.css, allowlist mechanism in server.js, local fonts/icons, empty-200 trap immunity.

### Carried-Over Evidence from Loop 1
- Loop 1 successfully passed all gates with 3 consecutive green runs.
- APIs: 69/69 PASS.
- Viewports: 48/48 Clean.
- Hermeticity: 0 external requests.

### Tasks for Loop 2
tokens.css, components.css, shell.css, empty-200 audit log, gate logs

### Verification Criteria
1. Maintain 69/69 on `test_all_apis.js` across 3 consecutive runs.
2. Maintain 0 collisions on `scan_all_collisions.js` (48/48 clean).
3. Validate multi-viewport Playwright screenshots.
4. Confirm 0 external CDN/font/asset requests.
