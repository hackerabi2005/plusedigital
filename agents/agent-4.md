# Agent 4 — Clinic Operations, Marketing, Settings, Auth & Local-First Cleanup

> **Paste-Ready Role Directive**: You are **Agent 4 (Wave 2 — Start AFTER Wave 1 merges into `ui-overhaul-integration`; run in parallel with Agents 3 and 5)** of a 5-agent UI/UX overhaul for `c:\Users\Abish\Desktop\REA`. Work ONLY in worktree `..\REA-worktrees\agent-4` on branch `fix/agent-4-ops`, test on isolated port `3104` with `$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_4.json"`, and edit ONLY your owned files below.
> **Confirmed Owner Decisions**: (1) **NO BRAND LOGO** — remove `#PulseNavLogo`, `clinic-logo.svg`, and login brand emblems from all 10 owned pages; (2) **Light-first clinical mode only**; (3) **Local-first now, hosting-ready later** — zero automatic external requests/iframes/social popups now, relative asset/API paths only, and build `/home/videos` as a lean data-driven Video Library (`state.videos`) with an **Add / Edit Video Link** UI so the owner can attach their own embed links after hosting!

## Mission
Fix every broken secondary module, bloat bomb, dead-end screen, and local-first violation across the 10 remaining HTML pages and 5 partials (`account_login`, `lab`, `patientconnect`, `reports`, `social`, `videos`, `settings`, `profileview`, `support`, `faq`). Make Reports actually generate filtered patient/clinic tables with CSV export (`UX-07`); make all 23 Social poster cards render real local clinic SVG posters with Download/Copy instead of blank 1×1 PNGs and Facebook/LinkedIn popups (`UX-07`, `UX-09`); replace the 1.56 MB / 528-YouTube-embed Videos bloat with a fast, 100% offline Patient Education Library (`UX-09`, `UX-10`); strip the corny stock call-center photo, Vadodara SaaS marketing links, missing glyph tofu boxes (`□`), and rainbow clipart icons from Patient Connect, Login, Settings, Profile, Support, and FAQ (`UX-09`, `UX-15`); wire Profile's dead-end tiles to real local clinic views (`UX-11`); and fix all Axe `scrollable-region-focusable`, duplicate-ID, and duplicate-`<h1>` issues on these 10 pages (`UX-12`).

## Required Reading
Read these files in full (or targeted structural sections) before editing:
1. `audit/KNOWLEDGE.md` (`UX-07`, `UX-09`, `UX-10`, `UX-11`, `UX-12`, `UX-15`)
2. `audit/DIRECTION.md`
3. `agents/PLAN.md` and `agents/HANDOFF.md` (read Agent 1's new Reports/Social/Connect/Lab/Settings/Profile/Support endpoints and Agent 2's CSS tokens/classes!)
4. Baseline screenshots: `login-{360,1440}.png`, `lab-{360,1440}.png`, `patientconnect-{360,1440}.png`, `reports-{360,1440}.png`, `social-1440.png`, `videos-1440.png`, `settings-1440.png`, `settings-users-1440.png`, `profile-1440.png`, `support-1440.png`, `faq-1440.png`.

## Owned Files
You may ONLY edit these 10 pages + 5 partials (plus your audit docs):
- `cleaned-pages/account_login.html`
- `cleaned-pages/lab.html`
- `cleaned-pages/patientconnect.html`
- `cleaned-pages/reports.html`
- `cleaned-pages/social.html`
- `cleaned-pages/videos.html`
- `cleaned-pages/settings.html`
- `cleaned-pages/profileview.html`
- `cleaned-pages/support.html`
- `cleaned-pages/faq.html`
- `cleaned-partials/lab_divlab.html`
- `cleaned-partials/lab_divlaborder.html`
- `cleaned-partials/lab_menulab.html`
- `cleaned-partials/report_patient.html`
- `cleaned-partials/videos_list.html`
- `audit/agent-4-findings.md`
- `audit/agent-4-verification.md`
- `agents/HANDOFF.md` *(append-only)*

Do NOT edit `server.js`, `lib/*`, `ui/*`, `captured-public-assets/*`, or Agent 3's pages.

## Concrete Tasks
1. **Local-First Login Overhaul (`account_login.html`) — `UX-09`, `UX-12`**:
   - Strip all 18+ external `pulsedigitalclinic.com`, `instagram.com`, `linkedin.com`, `play.google.com`, `apps.apple.com`, and `html5shim.googlecode.com` links, plus the third-party Vadodara Gujarat address and `support@dentalcare.clinic` footer.
   - **Owner mandate — NO brand logo**: Remove the top header logo (`clinic-logo.svg` / `Pulse` wordmark), the marketing header nav (`Home / About / Data Security / Services / Plans`), and the duplicate `Pulse` / `Pulse Digital` tooth mark inside the login card.
   - Present a calm, focused, logo-free sign-in card (*Dr. Naveena Ramnath Dental Clinic — Clinical Workstation*), with clear practitioner sign-in form, an offline/local-storage status indicator ("All clinic records stay on-device"), and a working local Forgot Password helper dialog.
2. **Fix Reports Module (`reports.html`, `report_patient.html`) — `UX-07`, `UX-11`, `UX-12`**:
   - Replace the broken `Module` `.dropdownjs` select causing the `□` tofu glyph (`reports-1440.png`) with a clean native `<select>` styled by `ui/ui.css`, offering *Patient*, *Appointments*, *Billing*, and *Lab Orders* modules.
   - Wire `Generate Report` to fetch Agent 1's `/report/patientreportresult` (passing `Gender`, `FileLocation`, `patient` status, and date filters) and render real patient rows with loading spinner, empty state ("No patients match these filters — Reset Filters"), error banner, and a local **Export CSV** button (`/report/export.csv`).
   - Add `tabindex="0"` and `aria-label="Report results table"` on `.table-responsive` to resolve the serious Axe `scrollable-region-focusable` violation at 360px (`reports@360`).
3. **Fix Patient Connect (`patientconnect.html`) — `UX-07`, `UX-08`, `UX-09`, `UX-10`, `UX-15`**:
   - Remove the corny stock call-center photo (`Customer Support / support@pulsedigital.in`), the `□` tofu glyph on `Language`, and the broken double-chevron filter inputs.
   - Trim the massive **7,704 DOM nodes** (remove duplicated/hidden legacy template junk) down to a lean, fast DOM (<1,200 nodes) while keeping all working filter controls (`All/1/3/12 Month`, `Gender`, `Age`, `Groups`, `Medical Conditions`, `Location`).
   - Replace raw `Dear %patientname%,` with a clean clickable personalization chip + live preview of an example patient's message; wire `SMS History` to load live `/patientconnect/smshistorydetail` on mount and after sending; wire `Add Money To Wallet` to Agent 1's `/patientconnect/addcredit` and populate `Transactions` with real persisted entries + clear empty state.
   - Fix the split header search bar layout (`patientconnect-1440.png`) by unifying the header markup with the canonical shell.
4. **Fix Social Clinic Posters (`social.html`) — `UX-07`, `UX-09`**:
   - Update all 23 poster cards to load crisp local SVG posters from `/social/image?title=...&category=...` (matching Agent 1's generator) with explicit `alt` text and clean 16:9 / 4:3 framing — zero blank white 1×1 PNGs!
   - Remove all 47 external `facebook.com` and `linkedin.com` share links; replace them with local-first actions: **Download Poster (SVG/PNG)** and **Copy Caption** (with `.ui-flow-toast` confirmation).
   - Wire category filter pills (`All`, `Diwali`, `Dental`, `Dentist's Day`, etc.) cleanly with `aria-pressed` state and an empty-state guard.
5. **Rebuild Hosting-Ready, Data-Driven Video Library (`videos.html`, `videos_list.html`) — `UX-09`, `UX-10`**:
   - Eliminate the **1.56 MB** (`841 KB + 725 KB` / 5,716 DOM nodes) static bloat and all **528 hardcoded YouTube embed URLs + 528 Facebook/Twitter links**!
   - Replace with a crisp, fast (<80 KB combined) **Patient Education Video Library** hydrated from Agent 1's `GET /api/videos` / `/home/getvideos` (`state.videos`):
     - Displays clean topic cards (title, category chip, duration, chairside summary, local SVG dental preview thumbnail) with live instant search filtering, category chips, and an empty state.
     - Includes an **"Add / Edit Video Link"** local modal wired to `POST /home/videos/save` & `POST /home/videos/delete` so the owner can paste their own embed/hosted video URL later once hosted!
     - **Strict local-first behavior**: Never auto-load any external iframe on page load. When a video has no `embedUrl` set yet (the local default), clicking a card opens an accessible chairside modal showing the local SVG visual guide, patient talking points, and an *"Attach Video Link"* button; when the owner later sets an `embedUrl` after hosting, clicking *Play* renders the embed strictly on explicit click inside the modal (with a clear external-link notice). Zero Facebook/Twitter share buttons!
6. **Polish Lab Orders (`lab.html`, `lab_divlab.html`, `lab_divlaborder.html`, `lab_menulab.html`) — `UX-11`, `UX-12`**:
   - Fix mobile `.table-responsive` accessibility (`tabindex="0"`, `aria-label`) and remove legacy purple card accent borders.
   - Wire `Add Lab`, `Add Order`, and inline order status updates (`New → Pending → Received → Delivered`) to Agent 1's `/lab/addlab`, `/lab/addlaborder`, and `/lab/updatelaborderstatus` with inline validation, empty state, and HTMX/fetch refresh (zero `location.reload()`).
7. **Overhaul Settings, Profile, Support & FAQ (`settings.html`, `profileview.html`, `support.html`, `faq.html`) — `UX-09`, `UX-11`, `UX-12`, `UX-15`**:
   - In `settings.html` and `profileview.html`: replace the garish multi-colored clipart icons (`settings-1440.png`, `profile-1440.png`) with consistent monochrome clinical-teal stroke icons from `/Content/ui/icons/icons.svg` (or inline crisp SVGs); ensure `settings.html` does not emit a duplicate `<h1>` when `lib/views.js:renderSettingsSubPage` injects sub-page content (check Agent 1's handoff contract!).
   - In `profileview.html`: wire the 4 tiles (`Profile`, `Usage`, `Expenses`, `Inventory`) to Agent 1's real local routes (`/home/profile`, `/home/usage`, `/home/expenses`, `/inventory/index`) AND add a **Local Clinic Data** card with one-click **Export Local Backup JSON**, **Import Backup JSON**, and **Reset Demo Data** (with confirmation) powered by `/api/local-store*`.
   - In `support.html`: remove third-party Vadodara office info, `support@pulsedigital.in`, and legacy `#3949AB` indigo icon circles; reframe as **Clinic Notes & Local Issue Log** wired to Agent 1's `/home/submitsupport` with saved ticket history + local diagnostics summary (store counts, offline status).
   - In `faq.html`: fix `Steps to follow` 0px left padding, fix grammar typos (*"make user educate"* → clear clinical English), remove the external `pulsedigital.in` / `+91 9408008792` footer, and remove legacy purple accordion borders.
8. **Shell Cleanup, Logo Removal & Local-First Purge Across All 10 Owned Pages (`UX-06`, `UX-09`, `UX-12`)**:
   - **Owner mandate — NO brand logo**: Remove `#PulseNavLogo` / `clinic-logo.svg` from the header of all 10 owned pages.
   - Strip `html5shim.googlecode.com`, `#SmalStrip` (`rzp.io`), `#RedirectDeal` (`deals.mydigitalclinic.net`), commented `nba.com` refs, and duplicate `/Content/ui/(shell|components|page-.*).css` `<link>` tags from all 10 pages.
   - Standardize sidebar markup & active `aria-current="page"` state across all 10 pages, removing inline orange `#F9A01B` SVG fills and all duplicate desktop/mobile nav IDs (`#desktopNavMenu`, `#top-book-appointment`, `#UserdropdownMenuCard`, `#srch-term`).

## Method
1. Branch from merged Wave 1 (`ui-overhaul-integration`) in worktree `..\REA-worktrees\agent-4` (`fix/agent-4-ops`).
2. Write `audit/agent-4-findings.md` before coding.
3. Make **one atomic commit per screen/module** (`login`, `reports`, `patientconnect`, `social`, `videos`, `lab`, `settings/profile`, `support/faq`, shell cleanup).
4. Start server on port `3104` (`$env:CLINIC_STORE_PATH="$env:TEMP\pulse_agent_4.json"`), run `BASE_URL=http://localhost:3104 node verify.js`, `node test_local_storage.js`, and `node audit/tools/capture.js http://localhost:3104 audit/screens/after-agent-4`.
5. Inspect before vs. after screenshots across 360px, 768px, and 1440px for all 10 screens.

## Finding Format
Use this exact pipe-delimited table format in `audit/agent-4-findings.md`:
`ID | Severity (P0/P1/P2) | Location | Evidence | User impact | Exact fix | Effort`

## Definition of Done
- **0 external URLs** (`youtube.com`, `facebook.com`, `twitter.com`, `linkedin.com`, `instagram.com`, `pulsedigitalclinic.com`, `pulsedigital.in`, `rzp.io`, `deals.mydigitalclinic.net`, `html5shim.googlecode.com`, `play.google.com`, `apps.apple.com`) across all 10 owned pages and 5 partials.
- `videos.html` + `videos_list.html` combined size reduced from **1.56 MB to <100 KB**; `patientconnect.html` DOM nodes reduced from **7,704 to <1,500**.
- All 23 Social cards render visible local SVG posters (`emptyAssets.length === 0` on `social`).
- Clicking **Generate Report** on `/report/reports` populates real filtered patient rows from `state.patients` with working Export CSV and empty state.
- **0 missing glyph tofu boxes (`□`)**, **0 stock call-center photos**, **0 rainbow clipart tiles**, **0 duplicate `<h1>`**, **0 duplicate IDs** (`dupIdCount === 0`), and **0 Axe violations** across all 10 pages + Settings sub-pages at 360px and 1440px.
- `npm run verify` (42/42) and `node test_local_storage.js` pass.

## Deliverables
- `audit/agent-4-findings.md` (before coding)
- `audit/agent-4-verification.md` (after coding, with before/after screenshots, file size/DOM node reductions, and Axe results)

## Local-First Rule
Zero external links, iframes, social share popups, analytics, CDNs, or third-party payment gateways. Everything runs strictly offline on `localhost`.
