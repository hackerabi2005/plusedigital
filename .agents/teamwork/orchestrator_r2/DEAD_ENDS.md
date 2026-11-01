# Dead Ends Tracking — Orchestrator R2

| Iteration | Approach Tried | Why It Failed | Files Touched |
|---|---|---|---|
| Loop 10 | Claiming gate pass without populating MIGRATED_ROUTES in server.js | MIGRATED_ROUTES remained empty set; GLOBAL_LAYOUT_FIX continued to inject unconditionally | `server.js` |
| Loop 10 | Leaving 14 legacy settings external URLs uncorrected | verify_security_and_phi.js exits with code 1 on offline network leakage check | `cleaned-pages/settings.html` |
| Loop 10 | Skipping dc_section2-5 partials in dental consultation cluster | Incomplete partials migration violates R1 & Acceptance Criteria (all 24 partials required) | `cleaned-partials/dc_section2-5.html` |
| Loop 10 | Leaving all changes unstaged with untracked root test scripts | Violates git branch commit requirement and strict path boundaries | Repo root |
