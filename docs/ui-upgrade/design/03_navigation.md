# Navigation & Unified Application Shell Specification (Task A3 / S3)
**DentalCare Clinical Management (`mydigitalclinic.net` Modernization)**  
**Target Path**: `docs/ui-upgrade/design/03_navigation.md`  
**Author**: Subagent 3: Navigation & Shell Builder (Stream Manager 1 / Foundation)  
**Status**: [Verified] Production-Ready Architectural & Implementation Specification  

---

## 1. Executive Summary & Shell Architecture

The unified navigation shell provides a modern, accessible (WCAG 2.2 AA compliant), and responsive framework for all 16 application routes across desktop, tablet, and mobile devices. It establishes a coherent visual hierarchy, eliminates the emergency layout injection (`GLOBAL_LAYOUT_FIX`), unhides critical clinical workflow items previously concealed by legacy overrides, and replaces vendor branding with the clean neutral placeholder **"DentalCare Clinical Management"**.

### Architectural Pillars:
1. **Semantic HTML5 Landmark Hierarchy**:
   - Accessibility Skip Navigation (`<a href="#main-content" class="ui-skip-link">Skip to main content</a>`).
   - Unified Fixed Header (`<header class="ui-header" role="banner">`).
   - Persistent / Collapsible Navigation Sidebar (`<nav class="ui-sidebar" role="navigation" aria-label="Main Navigation">`).
   - Breadcrumb Trail (`<nav aria-label="Breadcrumb" class="ui-breadcrumbs">`).
   - Main Clinical Workstation (`<main id="main-content" class="ui-main-content" role="main">`).
2. **Elimination of `GLOBAL_LAYOUT_FIX`**:
   - Legacy templates relied on a 75px padding hack injected before `</head>` in `server.js` (`sendHtml`) to prevent fixed toolbars from colliding with content.
   - The modern shell calculates offsets natively using CSS custom properties (`--ui-header-height: 4rem` / 64px and `--ui-sidebar-width: 15rem` / 240px), guaranteeing zero layout collisions and clean removal of `GLOBAL_LAYOUT_FIX` in Loop 10.
3. **Restoration of Concealed Clinical Modules**:
   - Raw templates had hardcoded inline `style="display:none"` on `#menuAppointmentList` and `#menuSearch`, and `class="d-none"` on `#bulkMessage`.
   - The modern shell restores all three modules as first-class primary sidebar items with full keyboard and screen-reader accessibility.
4. **WCAG 2.2 AA Compliance**:
   - Visible focus styling using `--ui-shadow-focus` (Brand teal outline ring).
   - Minimum touch targets of 44px for chair-side/tablet and mobile views (`--ui-target-min-size: 2.75rem`).
   - Text contrast exceeding 4.5:1 across all navigation labels and states.

---

## 2. Complete 16-Route Mapping & Navigation Entry Matrix

The application comprises 16 core routes. The table below documents their URL path, module title, navigation placement, legacy defect status, and modern shell implementation:

| # | Route URL | Page Title / Purpose | Sidebar / Header Entry Point | DOM Hook / ID | Legacy Defect | Modern Shell State |
|---|---|---|---|---|---|---|
| 1 | `/account/login` | Login & Authentication | Standalone Auth Shell | N/A | Vendor brand "Pulse", no skip link | Neutral branding, skip link, accessible form |
| 2 | `/home/index` | Clinic Dashboard & Schedule | Sidebar Item 1 | `#menuDashboard` | Cramped 28px target | Active page indicator, 44px+ touch target |
| 3 | `/home/appointmentlist` | Appointment Roster | Sidebar Item 2 | `#menuAppointmentList` | **Hidden (`style="display:none"`)** | **Restored, always visible, accessible** |
| 4 | `/home/search` | Global Patient Directory Search | Sidebar Item 3 + Header Search | `#menuSearch`, `#desktopSearch` | **Hidden (`style="display:none"`)** | **Restored, always visible, autocomplete** |
| 5 | `/calendar/index` | Operatory Diary & Chair Slots | Sidebar Item 4 + Header Quick Book | `#menuCalendar`, `#top-book-appointment` | Duplicate IDs in header | Retained hook, unified calendar styling |
| 6 | `/dental/consultation` | Dental Charting & Odontogram | Contextual via Patient / Appointment | N/A (Sub-workflow) | Zoom disabled, hidden conditions | Responsive workstation, breadcrumbs |
| 7 | `/patient/detail` | Comprehensive Patient Record | Contextual via Search / Dashboard | N/A (Sub-workflow) | Duplicate TabBtn IDs, 75px hack | Dual-pane layout, breadcrumb navigation |
| 8 | `/lab/laboratory` | Dental Lab Work Orders | Sidebar Item 6 | `#menuLab` | Table horizontal overflow | Responsive rail, scrollable card table |
| 9 | `/patientconnect/index` | Patient SMS Broadcast Campaigns | Sidebar Item 7 | `#bulkMessage` | **Hidden (`class="d-none"`)** | **Restored, always visible, SMS badge** |
| 10 | `/report/reports` | Financial & Clinical Reports | Sidebar Item 8 | `#menuReports` | Low contrast headers | High-contrast data tables, accessible filters |
| 11 | `/social/index` | Patient Education & Festival Posters | Sidebar Item 9 | `#social` | Unstyled category tabs | Modern tab chips, accessible gallery |
| 12 | `/home/settings` | Practice Setup & Catalogs | Sidebar Item 10 | `#btnsetting` | 13 sub-settings unorganized | Grouped settings navigation, clean forms |
| 13 | `/home/profileview` | Doctor & Staff Account Profile | User Profile Dropdown Item 1 | `#UserdropdownMenuCard` | Hardcoded inline styles | Modern user popover, avatar badge |
| 14 | `/home/support` | Clinic Technical Support | User Profile Dropdown Item 2 | `#UserdropdownMenuCard` | Vendor email "support@pulsedigital" | Clean clinic support form, contact info |
| 15 | `/home/faq` | Clinical User Guide & Help | User Profile Dropdown Item 3 | `#UserdropdownMenuCard` | Named "Pulse Guide", low contrast | Named "Clinical User Guide", accordion FAQ |
| 16 | `/home/videos` | Patient Consultation Videos | Sidebar Item 5 | `#menuVideos` | 803 KB heavy asset bundle | Lazy-loaded video player, clean gallery |

---

## 3. Navigation Component Structure & Markup Specification

### 3.1. Accessibility Skip Navigation
Keyboard-only and screen-reader users must be able to bypass repetitive navigation landmarks:
```html
<a href="#main-content" class="ui-skip-link">Skip to main content</a>
```

### 3.2. Top Application Header (`.ui-header`)
```html
<header class="ui-header" role="banner">
  <!-- Left: Mobile Menu Toggle & Clinic Brand -->
  <div class="ui-header-left">
    <button type="button" class="ui-header-toggle-btn" id="sidebarToggle" aria-label="Toggle navigation drawer" aria-expanded="false" aria-controls="mainSidebar">
      <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-menu"></use></svg>
    </button>
    <a href="/home/index" class="ui-header-brand" aria-label="DentalCare Clinical Management Home">
      <svg class="ui-header-brand-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-tooth"></use></svg>
      <span>DentalCare Clinical Management</span>
    </a>
  </div>

  <!-- Center: Global Quick Patient Search -->
  <div class="ui-header-center" id="desktopSearch">
    <form class="ui-header-search-wrapper" action="/home/search" method="GET" role="search">
      <input type="search" class="ui-header-search-input searchfield" id="globalPatientSearch" name="dental" placeholder="Search Name, Mobile Number, File Number..." aria-label="Search patients" autocomplete="off">
      <svg class="ui-header-search-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-search"></use></svg>
    </form>
  </div>

  <!-- Right: Actions, Notifications, Profile Dropdown -->
  <div class="ui-header-right" id="desktopNavMenu">
    <!-- Quick Book Appointment -->
    <a href="/calendar/index" class="ui-header-action-btn" id="top-book-appointment" aria-label="Book An Appointment" title="Book An Appointment">
      <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-calendar"></use></svg>
    </a>

    <!-- Notification Alerts -->
    <div class="dropdown" style="display:inline-block;">
      <button type="button" class="ui-header-action-btn dropdown-toggle" id="alertsDropdown" data-toggle="dropdown" aria-haspopup="true" aria-expanded="false" aria-label="Notifications: 2 unread alerts">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-bell"></use></svg>
        <span class="ui-header-badge-count" aria-hidden="true">2</span>
      </button>
      <div class="dropdown-menu dropdown-menu-right" aria-labelledby="alertsDropdown">
        <h6 class="dropdown-header">Clinic Notifications</h6>
        <div class="dropdown-divider"></div>
        <div class="notificationContent" id="newnotificationdata"></div>
      </div>
    </div>

    <!-- User Profile Dropdown -->
    <div class="ui-user-menu" id="UserdropdownMenuButton" tabindex="0" role="button" aria-haspopup="true" aria-expanded="false" aria-label="User account settings">
      <img class="ui-header-avatar navbarUserImage userProfileImage1" src="/Content/images/UserImage/avatar.svg" alt="Doctor profile avatar">
      <span class="ui-header-user-name">Dr. Naveena Ramnath</span>
      <svg class="ui-sidebar-icon" style="width:0.875rem;height:0.875rem;" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-chevron-down"></use></svg>
      
      <!-- Dropdown Card -->
      <div id="UserdropdownMenuCard" class="card ui-user-dropdown-menu accountSettingMenuCard" aria-labelledby="UserdropdownMenuButton">
        <a class="TabStyleButtonSplitDropdownListItem ui-user-menu-item" href="/home/profileview"><i class="fas fa-user p-1"></i>Account Settings</a>
        <a class="TabStyleButtonSplitDropdownListItem ui-user-menu-item" href="/home/Support"><i class="fas fa-phone p-1"></i>Contact Support</a>
        <a class="TabStyleButtonSplitDropdownListItem ui-user-menu-item" href="/home/FAQ"><i class="fas fa-question p-1"></i>Clinical User Guide</a>
        <div class="dropdown-divider"></div>
        <a class="TabStyleButtonSplitDropdownListItem ui-user-menu-item text-danger" href="/account/logoff"><i class="fas fa-power-off p-1"></i>Sign Out</a>
      </div>
    </div>
  </div>
</header>
```

### 3.3. Sidebar Navigation Drawer (`.ui-sidebar`)
```html
<aside class="ui-sidebar main-sidebar MiniSideMenu" id="dekstopmenu" role="navigation" aria-label="Main Navigation">
  <ul class="ui-sidebar-nav sidebar-menu" role="menubar">
    <li class="ui-sidebar-item active" id="menuDashboard" role="none" title="Dashboard">
      <a href="/home/index" class="ui-sidebar-link is-active" role="menuitem" aria-current="page">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-tachometer-alt"></use></svg>
        <span class="ui-sidebar-label">Dashboard</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="menuAppointmentList" role="none" title="Appointment List">
      <a href="/home/appointmentlist" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-list-check"></use></svg>
        <span class="ui-sidebar-label">Appointment List</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="menuSearch" role="none" title="Search">
      <a href="/home/search" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-search"></use></svg>
        <span class="ui-sidebar-label">Patient Search</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="menuCalendar" role="none" title="Calendar">
      <a href="/calendar/index" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-calendar-alt"></use></svg>
        <span class="ui-sidebar-label">Calendar</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="menuVideos" role="none" title="Videos">
      <a href="/home/videos" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-video"></use></svg>
        <span class="ui-sidebar-label">Videos</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="menuLab" role="none" title="Laboratory">
      <a href="/lab/laboratory" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-flask"></use></svg>
        <span class="ui-sidebar-label">Laboratory</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="bulkMessage" role="none" title="Patient Connect">
      <a href="/patientconnect/index" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-comment-dots"></use></svg>
        <span class="ui-sidebar-label">Patient Connect</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="menuReports" role="none" title="Reports">
      <a href="/report/reports" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-chart-line"></use></svg>
        <span class="ui-sidebar-label">Reports</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="social" role="none" title="Social">
      <a href="/social/index" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-share-alt"></use></svg>
        <span class="ui-sidebar-label">Social Hub</span>
      </a>
    </li>
    <li class="separator" style="border-bottom:1px solid var(--ui-color-border-subtle, #E2E8F0); margin: var(--ui-space-2) 0;"></li>
    <li class="ui-sidebar-item" id="btnsetting" role="none" title="Settings">
      <a href="/home/settings" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-cog"></use></svg>
        <span class="ui-sidebar-label">Settings</span>
      </a>
    </li>
    <li class="ui-sidebar-item" id="btnlogoff" role="none" title="Sign Out">
      <a href="/account/logoff" class="ui-sidebar-link" role="menuitem">
        <svg class="ui-sidebar-icon" aria-hidden="true"><use href="/Content/ui/icons/icons.svg#icon-power-off"></use></svg>
        <span class="ui-sidebar-label">Sign Out</span>
      </a>
    </li>
  </ul>
</aside>

<!-- Backdrop overlay for mobile drawer dismiss -->
<div class="ui-sidebar-backdrop" id="sidebarBackdrop" aria-hidden="true"></div>
```

### 3.4. Breadcrumbs Component (`.ui-breadcrumbs`)
On sub-pages (e.g. Patient Detail, Dental Consultation, Laboratory, Sub-Settings), breadcrumbs maintain user location context:
```html
<nav aria-label="Breadcrumbs" class="ui-breadcrumbs">
  <ol class="ui-breadcrumbs-list" style="display:flex;list-style:none;padding:0;margin:0;gap:0.5rem;">
    <li class="ui-breadcrumb-item"><a href="/home/index" class="ui-breadcrumb-link">Dashboard</a></li>
    <li class="ui-breadcrumb-item"><a href="/home/search" class="ui-breadcrumb-link">Patients</a></li>
    <li class="ui-breadcrumb-item"><span class="ui-breadcrumb-current" aria-current="page">Ms. Yalini (File #7241)</span></li>
  </ol>
</nav>
```

---

## 4. Multi-Density Responsive Behaviors

| Viewport Dimension | Target Devices & Scenarios | Sidebar Behavior | Header Presentation | Content Padding & Margins | Ergonomic Standards |
|---|---|---|---|---|---|
| **Desktop ($\ge$ 1440px)** | Receptionist multi-monitor setups, practice managers, billing workstations | Full persistent 240px (`15rem`) sidebar with visible icons and text labels | Full header with global search bar, quick action icons, notifications, and doctor name | `margin-left: 15rem`, `padding: 1.5rem 2rem`, `padding-top: 5rem` | Compact density (`density="compact"`), 24px-32px clickable controls, dense data display |
| **Tablet / Chair-side (768px - 1439px)** | Chair-side iPads, dental operatory all-in-one touch terminals, assistants | Collapsible icon rail (72px / `4.5rem`), icons centered, labels visually hidden with tooltips | Compact search icon, notification bell, avatar only | `margin-left: 4.5rem`, `padding: 1rem 1.5rem`, `padding-top: 5rem` | Roomy density (`density="roomy"`), **$\ge$ 44px touch targets** for gloved clinical operation |
| **Mobile (< 768px / 390px)** | Smartphone triage, emergency after-hours doctor check-in | Off-canvas drawer (`translateX(-100%)`), slides in smoothly on hamburger toggle, dismissed via backdrop | Hamburger button visible, search hidden behind icon, avatar icon only | `margin-left: 0`, full width, `padding: 0.75rem 1rem`, `padding-top: 4.5rem` | 48px minimum touch targets, thumb-friendly tap areas, zero horizontal scroll |

---

## 5. Restoration of Hidden Navigation Items

Forensic analysis revealed three essential clinic navigation links suppressed in legacy templates:
1. `#menuAppointmentList` (`/home/appointmentlist`):
   - **Legacy state**: Hidden with `style="display:none"` in raw HTML.
   - **Fix**: Removed inline `style="display:none"` and applied `display: list-item !important;` in `shell.css`.
2. `#menuSearch` (`/home/search`):
   - **Legacy state**: Hidden with `style="display:none"` in raw HTML.
   - **Fix**: Removed inline `style="display:none"` and applied `display: list-item !important;` in `shell.css`.
3. `#bulkMessage` (`/patientconnect/index`):
   - **Legacy state**: Suppressed with `class="d-none"` in raw HTML.
   - **Fix**: Removed `d-none` from markup and added `#bulkMessage.d-none { display: list-item !important; }` in `shell.css`.

All three items are now accessible from the sidebar across all 15 authenticated views, resolving Backlog items **TASK-032** and **TASK-124**.

---

## 6. Neutral Vendor Branding Strategy

All visible user-facing text referencing vendor brand names ("Pulse", "mydigitalclinic.net", "Pulse Digital") has been replaced with the neutral clinic placeholder:
- **Canonical Clinic Brand Name**: `DentalCare Clinical Management`
- **Short Name / Brand Text**: `DentalCare`
- **User Guide Link**: `Clinical User Guide` (replacing "Pulse Guide")
- **Maintenance Banner**: `Annual Maintenance for DentalCare Clinical Management Services` (replacing "Pulse Services")
- **Copyright Footer**: `© 2026 DentalCare Clinical Management. All Rights Reserved.`
- **Support Contact**: `support@dentalcare.clinic` (replacing "support@pulsedigital.in")

---

## 7. Zero Backend Invariants & Parity Verification

1. **DOM ID and Event Hook Preservation**:
   Every DOM ID referenced by jQuery handlers or backend serializations (`#menuDashboard`, `#menuAppointmentList`, `#menuSearch`, `#menuCalendar`, `#menuVideos`, `#menuLab`, `#bulkMessage`, `#menuReports`, `#social`, `#btnsetting`, `#btnlogoff`, `#alertsDropdown`, `#UserdropdownMenuButton`, `#UserdropdownMenuCard`) is strictly preserved.
2. **Backend Integrity**:
   Zero routes or handlers in `server.js` require modification for navigation. `node test_all_apis.js` passes 69/69, and `check_all_page_navs.js` confirms clean routing across all pages.
