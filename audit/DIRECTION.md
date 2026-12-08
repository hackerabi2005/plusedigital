# Design Direction — Pulse Clinic (Local-First Dental Workstation)

## 1. Tone & Visual Personality: "Ceramic Enamel & Clinical Teal"
A dental operatory is brightly lit, fast-paced, and safety-critical. The interface should feel like a **precision clinical instrument**, not a consumer marketing site or a 2014 Material admin template:
- **Calm, Glare-Free Surfaces**: Warm-cool ceramic enamel canvas (`#F6F8F8`) paired with crisp white cards (`#FFFFFF`) and hairline borders (`rgba(18, 33, 31, 0.10)`). Zero heavy drop-shadows, zero legacy purple/indigo `#3949AB` borders or icons, zero rainbow clipart tiles, and zero stock call-center photography.
- **Single Confident Accent**: Deep clinical teal (`#0B6466`, hover `#085153`, soft tint `#F0F7F6`, active pill `#E0F0EE`) reserved strictly for the primary action in a region, active navigation state, and booked/selected clinical markers.
- **Safety-First Semantic Colors**: Status and clinical alerts must carry unmistakable meaning with ≥6.5:1 text contrast on soft tinted pills (never solid glaring red/yellow blocks except true destructive confirmations or critical allergy flags):
  - **Clinical Danger / Critical Allergy / Caries / Destructive**: `#B42318` on `#FCECEB`
  - **Waiting / Pending Lab / Caution**: `#854D0E` on `#FDF3DF`
  - **Confirmed / Completed / Paid**: `#085E33` on `#E6F4EC`
  - **In Chair / Info / Active Count**: `#0B6466` on `#E0F0EE`
- **Zero Brand Logo (Owner Mandate)**: Completely remove all brand logos, tooth badges, and wordmark pills (`#PulseNavLogo`, `clinic-logo.svg`, login brand emblems) from desktop, tablet, mobile, and login headers. Keep the workspace calm and unbranded beyond subtle clinic context (*Dr. Naveena Ramnath Dental Clinic*). Strip all third-party SaaS ads, Razorpay payment strips, Vadodara support addresses, and external marketing links.
- **Light-First Clinical Mode Only (Owner Confirmed)**: Optimize exclusively for light-mode clinical operatory clarity (`#F6F8F8` canvas, `#FFFFFF` cards). Do not add a dark-mode toggle in this pass, while keeping `ui/tokens.css` clean and centralized.

## 2. Density & Layout Discipline
- **Workstation Density (Compact-Comfortable)**: Clinic staff scan schedules, 32-tooth charts, and patient timelines dozens of times per hour. Target a **4px spacing grid** (`4 / 8 / 12 / 16 / 24px`), 12px card radii, 8px control radii, and `999px` status chips (strict visual distinction between clickable controls and read-only status pills).
- **One Primary CTA Per Context**: Never stack 5 solid-teal buttons in a single viewport (as currently seen on `/dental/consultation`). Every screen/card gets **one** primary teal button, quiet white-bordered secondary actions, and subtle-red-tinted destructive actions (`Cancel`, `Deactivate Patient`, `Remove All Conditions`) that always require explicit confirmation.
- **Responsive Without Amputation**:
  - **Desktop (`1440px`)**: Expanded or clean icon+label left rail (`220px` expanded / `64px` icon rail with high-contrast icons and visible tooltips), sticky 56px top bar with unified global patient search (`Ctrl+K`) + Quick Book + Alerts + Account menu, balanced 2-column dashboard without a 1,500px right-column void.
  - **Tablet (`768px`)**: Slide-over navigation drawer + stacked 2-column grids; Patient Detail right EMR panels (Allergies/Medical Conditions, Billing, Personal Details) stack cleanly below or into a tabbed summary drawer instead of disappearing.
  - **Mobile (`360px`)**: Working off-canvas slide-over drawer with Escape + focus trap + backdrop; zero pinned desktop rail eating 56px; horizontally scrollable or quadrant-tabbed 32-tooth odontogram with horizontal-wrap condition chips (never vertical 1-letter stacks); ≥44×44px touch targets on every interactive control; horizontally scrollable tables with `tabindex="0"` and clear visual scroll cues.

## 3. Typography Approach
- **Typeface**: Locally bundled **Atkinson Hyperlegible Next** (`ui/fonts/*.woff2`, weights 400/500/600/700) with Tamil-safe fallbacks (`"Nirmala UI", "Noto Sans Tamil", system-ui, sans-serif`) — chosen specifically because its unambiguous letterforms (`0/O`, `1/I/l`, `5/S`) reduce dosing, tooth-number, and phone-number misreads under clinic lighting.
- **Scale & Numerals**:
  - Minimum readable size **12px** (`--ui-text-xs`) — eliminate all sub-12px micro-text.
  - Body **14px** (`--ui-text-sm`), Card/Section titles **16px** (`600`), Page `<h1>` **20–24px** (`600`, tight `-0.01em` tracking, strictly **one** visible or semantic `<h1>` per page).
  - Mandatory `font-variant-numeric: tabular-nums` on every appointment time, INR currency (`₹`), file number, mobile number, tooth number, and table metric column so rows align vertically.
- **Iconography**: Single unified stroke-icon family (local SVG sprite `/Content/ui/icons/icons.svg` + FontAwesome only where needed, zero missing glyph tofu boxes `□`, zero orange inline SVG overrides, zero multi-colored clipart). Every icon-only button gets either a visible short text label (preferred on desktop tables/rows) or an accessible `aria-label` + tooltip.

## 4. Navigation Model & Information Architecture
- **Single Source of Truth Shell**: Eliminate the ~1,000-line copy-pasted `<head>`, sidebar, navbar, and modal markup across 16 HTML files by unifying shell rendering and CSS loading so **every single route** loads the exact same navigation items, header search bar, active highlight, and single CSS layer (`ui/tokens.css` + `ui/ui.css`, retiring the conflicting partial `/Content/ui/*.css` override stack).
- **Predictable 3-Zone Navigation**:
  1. **Primary Clinical Rail (Always Visible on Desktop, Slide-Over Drawer on ≤991px)**:
     - *Core Daily*: Dashboard (`/`), Calendar (`/calendar/index`), Appointments (`/home/appointmentlist`), Patients / Search (`/home/search`)
     - *Clinical Operations*: Laboratory (`/lab/laboratory`), Patient Connect (`/patientconnect/index`), Reports (`/report/reports`)
     - *Clinic Library & Marketing (Local)*: Patient Guides / Videos (`/home/videos`), Clinic Posters / Social (`/social/index`)
     - *Footer Utility*: Settings (`/home/settings`), Local Backup / Profile (`/home/profileview`), Sign Out (`/account/logoff`)
     - Active item always matches the current route (including highlighting *Patients* for `/patient/detail` and `/dental/consultation`, and *Settings* for all 12 `/home/*` settings sub-pages).
  2. **Global Top Bar (56px Sticky — Logo-Free)**:
     - Mobile menu toggle (≤991px) + subtle current page title / clinic context (no brand logo pill!) → **Global Patient Search** (`Ctrl+K` / `/`, live WASM-ranked dropdown with keyboard arrow navigation straight to Patient Detail or Consultation) → **+ Book Appointment** quick button (opens true Quick-Book modal from any screen) → **Alerts/Check-In badge** → **Staff Account menu** (Account, Local Data Export/Reset, FAQ, Support, Sign Out).
  3. **Patient Context Header (Persistent on Patient Detail & Consultation)**:
     - Always shows: **Patient Full Name (correct title)**, **File #**, **Mobile**, **Gender/Age**, **Location**, **Pending Balance (₹)**, and a high-contrast **Medical Alert / Allergy Pill** (red if Critical, amber if High, calm neutral if none) — making wrong-patient charting visually impossible.

## 5. Motion, Feedback & Offline Resilience
- **Purposeful, Subtle Motion**: `140ms` fast hover/press feedback, `200ms` drawer/modal transitions, strictly honoring `prefers-reduced-motion: reduce`. Keep `.ui-scrolled`, `.ui-scrolled-deep`, and `.ui-scroll-top`.
- **No Silent Failures & No Jarring Reloads**: Every state-changing action (check-in, check-out, book, cancel, add procedure/Rx/note/bill/lab order, save settings) uses inline HTMX/fetch updates with loading indicators, inline validation errors, confirmation dialogs for destructive actions, and crisp toast feedback (`.ui-flow-toast`) — replacing `location.reload()` and dead handlers.
- **Complete States**: Every data view explicitly implements **Loading** (skeleton/spinner), **Empty** (plain-language message + primary next action), **Error** (actionable retry), and a proper **404 Page** for unknown routes.
