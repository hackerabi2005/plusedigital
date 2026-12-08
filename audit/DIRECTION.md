# Design Direction — Pulse Digital Clinic (Cycle-2 Overhaul)

> **Product Identity**: **Dr. Naveena Ramnath Dental Clinic — Local Clinical Workstation** (Coimbatore & Ooty clinics).  
> **Reference Design System & UX Basis**: Guided by `ui-ux-pro-max` clinical practice management principles (App Shell at 8/10 information density, high-legibility tabular surfaces, zero visual clutter) and owner `/grill-me` decisions `[D1]–[D6]`.

---

## 1. Visual Personality & Tone

- **Clinical Personality**: **Ceramic Enamel & Clinical Teal** — crisp, calm, high-contrast medical precision designed for 8-hour chairside readability under operatory overhead lighting. No marketing SaaS chrome, no cartoon avatars, no decorative gradients, and **zero visible brand logos (`[D1]`)**.
- **Color & Surface Philosophy (Light-First Ceramic Mode)**:
  - **Enamel Canvas**: `--ui-enamel` (`#F5F7F6`) background lifting pure `--ui-surface` (`#FFFFFF`) clinical cards with fine hairline borders (`--ui-line`), replacing heavy drop shadows and legacy AdminLTE purple/blue (`#7066e0`, `#3f51b4`, `#F9A01B`) leaks.
  - **Clinical Teal Action Accent**: `--ui-teal` (`#0B6466`) for primary clinical CTAs (`Start Consultation`, `Complete Consultation`, `Quick Add`, `Save`), paired with high-contrast mint surfaces (`--ui-mint-soft`, `--ui-mint`) for active nav and booked-slot confirmation.
  - **Semantic Triage Hierarchy**: Reserve amber/saffron (`--ui-saffron`) for pending balances & waiting status, crimson (`--ui-danger`) strictly for allergies/medical alerts & destructive actions (`Deactivate`, `Remove`), and deep emerald (`--ui-ok`) for completed/paid/in-chair states.
  - **Zero Raw Hexes Outside `ui/tokens.css`**: Every HTML builder in `lib/views.js`, `lib/shell.js`, and `server.js` inherits tokenized CSS variables (`var(--ui-*)`) — zero inline hex literals.

---

## 2. Information Density & First-Run Empty Experience

- **Target Density**: **7.5–8 / 10 (High-Signal Clinical Utility)** — compact card headers, scannable metadata chips (Phone, File #, Location, Pending INR, Allergy Alert), `tabular-nums` alignment on all INR amounts, dates, times, and tooth numbers, yet generous internal cell breathing room so numbers never collide with borders.
- **Zero-Preload Clarity (`[D3]`)**: Because the app starts with **0 preloaded patients, appointments, bills, or lab orders**, empty states are not edge cases — **they are the Day-1 welcome experience**.
  - **Empty State Anatomy**: Every empty panel (Dashboard Schedule, Calendar Grid, Search Directory, Patient Detail without `?patientid=`, Consultation Chart, Lab Orders, Reports, Patient Connect) pairs a plain factual explanation (*"No patients registered in your local clinic store yet"*) with a single direct next-step CTA (*"Register First Patient"* / *"Select a Patient"*).
  - **Dashboard Appointment Slots**: Replace the pinched `310px` inner scroll trap with expandable/visible Morning, Afternoon, and Evening bands, an explicit color-coded status legend (`Open` hollow pill vs `Booked` filled teal pill + dot — never resembling checkboxes), and clear single-click Quick-Book prefill.

---

## 3. Typography & Iconography System

- **Typography Stack (100% Local)**:
  - **Primary**: `Atkinson Hyperlegible Next` (400, 500, 600, 700 bundled WOFF2 in `ui/fonts/`) — purpose-built for unambiguous clinical legibility (`I` vs `l` vs `1`, `0` vs `O`), eliminating legacy `Roboto` and `Lucida Sans Unicode` leaks.
  - **Regional Script**: `Noto Sans Tamil` (`NotoSansTamil-Variable.ttf`) for Tamil patient connect templates and bilingual notes.
  - **Minimum Size Rule**: `>= 12px` across every visible text node (`tinyTextNodes === 0`); monospace/tabular numbers for file numbers (`#1001`), phone numbers, dates (`DD/MM/YYYY`), and INR balances.
- **Unified Iconography & Controls**:
  - Replace mixed cartoon avatar PNGs, inline SVG `<img src>` hacks, and tofu glyph artifacts (`□`) with crisp consistent vectors (`FontAwesome` bundled icons or local stroke SVG sprite) + practitioner monogram badge **`NR`**.
  - **Global Select Chevron Rule**: Fix the `.form-control:not(...)` vs `select.form-control` CSS specificity bug so every `<select>` renders a crisp right-aligned dropdown chevron with `32px` right padding across all pages.

---

## 4. Navigation, Shell & Responsive Adaptation

- **One Lean Unified Shell (`[D4]`) Across All 15 Authenticated Pages**:
  - **Fixed Top Toolbar (`56px`)**: Left menu toggle (`#dekstopMenuIcon`) visible below `992px`, centered-left live WASM-powered `Ctrl+K` Global Patient Search (`#desktopSearch`) + visible Mobile Search trigger/bar (`#mobSearch`), right-aligned Notifications (`#alertsDropdown`), Quick-Book (`#top-book-appointment`), and `NR` account menu (`#UserdropdownMenuButton`). **Identical markup on all 15 authenticated pages** (desktop, tablet `768px`, and phone `360px` — eliminating the empty mobile top bar currently seen on 9 operational pages).
  - **Fixed Left Navigation Rail (`64px` icon rail on `>= 992px`; `256px` labeled off-canvas drawer below `992px`)**: Uniform 12 items (`Dashboard`, `Calendar`, `Appointments`, `Patients`, `Laboratory`, `Patient Connect`, `Reports`, `Patient Guides`, `Clinic Posters`, `Settings`, `Account & Backup`, `Sign Out`) with active teal pill highlight and `aria-current="page"`.
- **Mobile & Tablet Responsive Patterns (`[D6]`)**:
  - **Stacked Mobile Table Cards (`<= 640px`)**: Every dense data table (Search, Appointment List, Lab Orders, Lab Partners, Reports, SMS History, Settings tables) transforms below `640px` into structured `.ui-mobile-card` stacked rows displaying `data-label` key/value pairs and full-width touch action buttons (`Consult`, `Chart`, `Check In`, `Status`) — zero clipped phone digits or horizontal cutoffs. At `>= 768px`, full dense columns return cleanly.
  - **Odontogram & Consultation at `360px`**: Switch Consultation sections into a compact horizontal pill strip (instead of 270px stacked vertical buttons), arrange the 8 condition buttons into `>= 44px` multi-row pills, and make the FDI 32-tooth chart smoothly scrollable/selectable with visual tooth-selection badges.
  - **Patient Detail EMR Layout**: Fix `.timeline-badge` overlap/border clipping, standardize the left clinical actions rail (aligned icons, single-line labels, working in-context modals), and stack right-column EMR accordions cleanly in normal flow below `992px`.

---

## 5. Speed, Rust WASM & Accessibility Posture

- **Rust-Compiled WebAssembly Hot Paths (`[D5]`)**: Move client-side dataset filtering, fuzzy/prefix multi-field ranking, billing tax/discount/pending summation, clinic slot availability indexing, and odontogram summary bitmasks into zero-dependency Rust compiled to `ui/pulse-compute.wasm` (`wasm/pulse-compute/`). Target sub-5ms interactive response even with 5,000+ local patient/appointment rows.
- **WCAG 2.2 AA Verification Gates**:
  - `0` Axe critical/serious/moderate violations at `360px`, `768px`, and `1440px` (fixing `.ui-slot-filter` `role="tab"`, duplicate `#main-content`, focusable scroll containers, unique landmark labels, contrast).
  - **`0` interactive controls `< 24×24px`** (`targetsUnder24 === 0` at every viewport) via expanded hit-areas / padding on table patient links and custom radio/checkbox controls (`>= 24px` desktop, `>= 44px` mobile/tablet primary buttons).
  - Uniform `.ui-modal-backdrop[data-ui-modal="open"]` focus trapping + focus restoration + `Escape` dismissal across every modal in the application.
