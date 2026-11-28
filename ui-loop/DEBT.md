# Technical Debt & Specificity Log

| Selector | Property | Reason |
| --- | --- | --- |
| `html body, html body.skin-black` | `background-color: var(--ui-enamel) !important` | Overrides `.skin-black` and legacy body background `!important` declarations in styles.min.css / shell.css |
| `html body, html body.skin-black` | `font-family: var(--ui-font) !important` | Enforces Atkinson Hyperlegible Next across all legacy bootstrap / roboto font stacks |
| `html body .content-wrapper, html body .wrapper` | `background-color: var(--ui-enamel) !important` | Overrides legacy wrapper background `#f4f6f9` / `#ffffff` !important declarations |
| `html body :focus-visible` | `outline: 2px solid var(--ui-teal) !important` | Replaces browser default outlines with unified 2px teal focus ring |
| `html body h1, html body h2, html body h3, html body h4, html body h5, html body h6` | `font-family: var(--ui-font) !important`, `color: var(--ui-ink) !important` | Overrides legacy heading color and font overrides |
| `html body .btn, html body button.btn, html body a.btn` | `border-radius: var(--ui-r-control) !important`, `font-family: var(--ui-font) !important` | Overrides legacy bootstrap 0px/square button radius and font |
| `html body .btn-primary, html body .btn-teal, html body button.btn-primary` | `background: var(--ui-teal) !important`, `border-color: var(--ui-teal) !important`, `color: #fff !important` | Overrides styles.min.css forced uniform button background |
| `html body .btn-default, html body .btn-secondary, html body .btn-light` | `background: var(--ui-surface) !important`, `border-color: var(--ui-line-strong) !important`, `color: var(--ui-ink) !important` | Overrides styles.min.css forced dark background on secondary actions |
| `html body .btn-danger` | `background: var(--ui-danger) !important`, `border-color: var(--ui-danger) !important`, `color: #fff !important` | Overrides styles.min.css forced teal on danger buttons so destructive actions stand out |
| `html body .btn-success` | `background: var(--ui-ok) !important`, `border-color: var(--ui-ok) !important`, `color: #fff !important` | Overrides styles.min.css forced teal on success actions |
| `html body .btn-warning` | `background: var(--ui-saffron) !important`, `border-color: var(--ui-saffron) !important`, `color: var(--ui-saffron-ink) !important` | Overrides styles.min.css forced teal on warning actions |
| `html body header.main-header, html body nav.navbar.fixed-top` | `background: var(--ui-teal) !important`, `border: none !important` | Overrides legacy header styles with clinical teal brand header |
| `html body aside#dekstopmenu, html body .main-sidebar` | `background: var(--ui-surface) !important`, `border-right: 1px solid var(--ui-line) !important` | Sets clean surface background and hairline border on sidebar |
| `html body aside#dekstopmenu .sidebar-menu > li > a .ui-sr-only` | `position: static !important`, `display: block !important` | Makes icon-only sidebar accessible and labeled for busy clinic desk staff |
| `html body input.form-control, html body select.form-control, html body textarea.form-control` | `border: 1px solid var(--ui-line-strong) !important`, `border-radius: var(--ui-r-control) !important` | Overrides underline-only material design and faint inputs with high-clarity 3:1 bordered controls |
| `html body label, html body .control-label` | `color: var(--ui-ink) !important`, `font-size: var(--ui-text-sm) !important` | Replaces pale 11px grey labels with clear 14px readable ink labels |
| `html body .badge, html body .label, html body .status-chip` | `border-radius: var(--ui-r-pill) !important`, `font-family: var(--ui-font) !important` | Enforces semantic pill shape and calibrated status colors |
| `html body .alert` | `border-radius: var(--ui-r-card) !important`, `font-family: var(--ui-font) !important` | Standardizes alert banners on 12px card radius and soft status fills |
| `html body table.table th, html body table.dataTable th` | `background-color: var(--ui-enamel) !important`, `border-bottom: 2px solid var(--ui-line) !important` | Gives tables calm enamel headers with 3:1 accessible divider lines |
| `html body table.table td, html body table.dataTable td` | `padding: var(--ui-s3) var(--ui-s4) !important`, `border-top: 1px solid var(--ui-line) !important` | Establishes comfortable 4px-grid cell rhythm and hairline dividers |
| `html body table.table tr:hover td` | `background-color: var(--ui-mint-soft) !important` | Provides subtle interactive row tracking across dense patient and order records |
| `html body #todayPatients.card` | `border-radius: var(--ui-r-card) !important`, `box-shadow: var(--ui-shadow-1) !important` | Shapes Today's Schedule card with 12px radius and clinical surface depth |
| `html body #todayPatients .define-Appointment-circle` | `background-color: var(--ui-teal) !important`, `border-radius: var(--ui-r-pill) !important` | Replaces misaligned purple squares with clean clinical indicator dots |
| `html body #quickAdd.card, html body #recentActivityPanel.card` | `border-radius: var(--ui-r-card) !important`, `box-shadow: var(--ui-shadow-1) !important` | Standardizes Dashboard quick-entry and recent patient cards on 12px radius |
| `html body #quickAdd input[type="radio"]` | `accent-color: var(--ui-teal) !important` | Applies brand teal accent to gender radio inputs |
| `html body #HideShowMenu.PatientDetailtitlerow` | `background-color`, `border-radius`, `box-shadow` | Overrides legacy harsh grey title row with 12px enamel card and soft depth |
| `html body #PatientCasePaper` | `background-color`, `border`, `border-radius`, `color` | Overrides dark blue raw button with quiet secondary action styling |
| `html body #BtnBoardView, html body #BtnTableView` | `background-color`, `border`, `border-radius` | Converts sharp light-blue tab group into clean segmented control |
| `html body ul.timeline, html body .timeline-panel.card` | `border-radius`, `box-shadow`, `background-color` | Restyles longitudinal patient timeline with 12px cards and calm enamel headers |
| `html body #HideShowMenu.PatientDetailtitlerow (@media max-width 1200px)` | `position: static !important`, `width: 100% !important` | Eliminates tablet fixed-width collision and resolves 1030px horizontal overflow |
| `html body .TabStyleButtonsContainer, html body .TabStyleButton` | `background-color`, `border`, `border-radius` | Keeps timeline filter buttons wrapped within column bounds without colliding into accordions |
| `html body #AccordianContainer #accordion .card, html body #AccordianContainer .card-header` | `background-color`, `border-radius`, `box-shadow` | Standardizes patient detail accordion cards on 12px radius, calm enamel headers, and tool-grade states |
| `html body #followDate` | `width: 125px !important`, `min-width: 120px !important` | Prevents consultation follow-up date string from clipping inside cramped input |
| `html body #topbuttonGroup .btn` | `background-color`, `border`, `border-radius` | Styles Medical Conditions and Schedule Appointment as quiet secondary controls |
| `html body .borderCard.dental-consultation, html body #tabs1.nav-tabs` | `border-radius`, `background-color`, `border` | Refines dental consultation container with 12px card radius and calm enamel tabs |
| `html body .conditionMenuButton.btn, html body .ConditionList .list-group-item` | `border-radius`, `border`, `background-color` | Restyles tooth chart condition palette and action buttons on 6px control radius |
| `html body #AppointmentListTable tr` | `border-radius`, `box-shadow`, `background-color` | Formats appointment list rows as individual 12px clinical cards |
| `html body #AppointmentListTable .define-Appointment-circle` | `width: 10px !important`, `height: 10px !important`, `border-radius` | Replaces bloated purple button with clean 10px status dot |
| `html body #AppointmentListTable .btn-group a` | `width: 36px !important`, `height: 36px !important`, `border-radius` | Standardizes checkin, consultation, payment, and cancel icon targets to 36px |
| `html body #btnBlockApp, html body #btnGotoDate` | `background-color`, `border`, `border-radius` | Gives calendar sidebar clear primary action and quiet secondary control |
| `html body #doctorLi.doctorlist` | `background-color`, `border`, `padding` | Restyles calendar doctor collapsible header with calm enamel background |
| `html body #calendarPanel.card, html body .fc-button` | `border-radius`, `box-shadow`, `border` | Encloses calendar scheduling grid in 12px surface card with 6px navigation buttons |
| `html body #dailyCount.card` | `border-radius`, `box-shadow` | Standardizes Dashboard 15-day analytics chart on 12px surface card |
| `html body .login-box, html body .login-left` | `background`, `border-radius`, `box-shadow` | Modernizes login view with deep clinical teal and 12px card radius |
| `html body .desktoplaboratory .card, html body .desktopviewgetlab .card` | `border-radius`, `box-shadow` | Standardizes Laboratory partner and order tables on 12px surface cards |
| `html body .walletSupportCard` | `display: none !important` | Completely hides legacy promotional support banner with external contact info |
| `html body #PatientReport .card, html body .selectModuleCard` | `border-radius`, `box-shadow` | Formats Reports filter modules and results DataTable on 12px surface cards |
| `html body header.main-header #DesktopNavbarMenuSerachCol` | `flex: 1 1 auto !important`, `width: 100% !important`, `max-width: none !important` | Prevents search group horizontal overflow and left edge clipping |
| `html body aside#dekstopmenu .sidebar-menu > li > a .sidebarIcons` | `color: var(--ui-muted) !important`, `fill: var(--ui-muted) !important` | Fixes washed out sidebar icon contrast on white rail |
| `html body #todayPatients button.define-Appointment-circle` | `width: 10px !important`, `height: 10px !important`, `border-radius: 999px !important` | Restores precise 10px circular appointment status dot |
| `html body #chartDiv3 [id*="plot-0"] path` | `fill: var(--ui-teal) !important`, `fill: var(--ui-saffron) !important` | Replaces saturated default ZingChart RGB bars with clinical palette |






