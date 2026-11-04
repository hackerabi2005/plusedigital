
## Iteration 1
- Section: A1 (Global base: font, background, focus ring, line-height)
- Score: 1.0 -> 2.7
- Before: `ui-loop/out/it1-before/desktop/Dashboard.png`
- After: `ui-loop/out/it1-after/desktop/Dashboard.png`
- Observations: Atkinson Hyperlegible Next is rendered uniformly across headings, card labels, and table cells, with clean letterforms that improve readability. The background canvas now displays the calm `--ui-enamel` tint, eliminating the harsh stark-white glare.
- Checks: axe serious+critical unchanged (Dashboard 11), 0 console errors, 0 failed requests, no horizontal overflow.

## Iteration 2
- Section: A2 (Buttons: primary teal, secondary quiet, danger distinct, 6px radius)
- Score: 1.0 -> 3.5
- Before: `ui-loop/out/it2-before/desktop/Dashboard__block-6.png`
- After: `ui-loop/out/it2-after/desktop/Dashboard__block-6.png`
- Observations: Buttons now follow a crisp, role-based hierarchy with 6px control radius. Primary buttons use the clinical teal tone with subtle depth, while secondary actions use clean quiet surfaces; small clickable targets on Patient Detail dropped from 11 to 7.
- Checks: axe serious+critical steady, 0 console errors, 0 failed requests, no overflow.

## Iteration 3
- Section: A4 (Header and sidebar: 'Your Clinic' original emblem, labelled navigation rail)
- Score: 1.0 -> 3.9
- Before: `ui-loop/out/it2-after/desktop/Dashboard.png`
- After: `ui-loop/out/it3-after/desktop/Dashboard.png`
- Observations: The old logo has been replaced by the original cross emblem and 'Your Clinic' wordmark. The sidebar now clearly exposes 12px Atkinson text labels under every icon, and the active view is marked with a mint fill and teal accent bar.
- Checks: axe serious+critical steady, 0 console errors, 0 failed requests, no overflow, interactive click audit passed 103/103 buttons (0 failed, 0 errors).

## Iteration 4
- Section: A3 (Inputs and labels: 14px ink labels, 1px strong bordered fields, 6px radius, teal focus ring)
- Score: 1.5 -> 3.9
- Before: `ui-loop/out/it4-before/desktop/Search.png`
- After: `ui-loop/out/it4-after/desktop/Search.png`
- Observations: Replaced inconsistent underline-only and faint inputs with high-clarity boxed inputs with 6px radius and 14px ink labels. Accessibility violations dropped sharply across forms (Reports: 24->14, Patient Connect: 26->20, Search: 37->32).
- Checks: axe serious+critical improved significantly across 5 pages, 0 console errors, 0 failed requests, no overflow.

## Iteration 5
- Section: A5 (Toast, alerts and status chips: semantic soft status fills, pill radius, quiet mint count badges)
- Score: 1.5 -> 4.0
- Before: `ui-loop/out/it5-before/desktop/Laboratory.png`
- After: `ui-loop/out/it5-after/desktop/Laboratory.png`
- Observations: Replaced harsh saturated square badges with semantic pill chips using soft accessible fills (saffron for pending, ok-soft for received, mint for counts and new orders). Laboratory axe serious+critical violations dropped from 40 to 36, and tinyText violations in Patient Detail and Dental Consultation dropped to 0.
- Checks: axe improved (Lab 40->36), 0 console errors, 0 failed requests, no overflow.

## Iteration 6
- Section: A6 (Tables and lists: calm enamel headers, 4px grid 12px/16px cell padding, hairline borders, mint row hover)
- Score: 2.0 -> 4.1
- Before: `ui-loop/out/it6-before/desktop/Search.png`
- After: `ui-loop/out/it6-after/desktop/Search.png`
- Observations: Data tables now feature calm enamel headers with uppercase column labels, generous 12px/16px padding on the 4px grid, and subtle mint hover feedback. Accessibility violations plummeted dramatically: Search dropped from 32 to 12, Laboratory dropped from 36 to 14, and Patient Detail dropped from 40 to 29.
- Checks: axe improved dramatically across tables (Search 32->12, Lab 36->14, Patient Detail 40->29), 0 console errors, 0 failed requests, no overflow.

## Iteration 7
- Section: B_dash_schedule (Dashboard: Today's Schedule card, clean segmented tabs, 12px card radius, teal indicators)
- Score: 2.0 -> 4.1
- Before: `ui-loop/out/it7-before/desktop/Dashboard__block-5.png`
- After: `ui-loop/out/it7-after/desktop/Dashboard__block-5.png`
- Observations: Restyled Today's Schedule with 12px card radius and soft elevation. Replaced misaligned purple squares with clinical teal status indicators and converted the tab switcher into a clean segmented control. Small target violations dropped across desktop (16->13), tablet (14->12), and phone (15->12).
- Checks: axe steady (10), small targets reduced across all 3 viewports, 0 console errors, 0 failed requests, no horizontal overflow on phone.

## Iteration 8
- Section: B_dash_addpatient (Dashboard: Add Patient quick entry card, 12px radius, teal radio accent, 16px padding)
- Score: 2.0 -> 4.1 (and B_dash_recent: 2.0 -> 4.1)
- Before: `ui-loop/out/it8-before/desktop/Dashboard__block-6.png`
- After: `ui-loop/out/it8-after/desktop/Dashboard__block-6.png`
- Observations: Add Patient card and Recently Added Patients panel now follow the 12px card radius and soft elevation standards. Gender radios use the brand teal accent, input rows have consistent 16px padding, and tablet tinyText violations dropped from 19 to 17.
- Checks: axe steady (10), tablet tinyText reduced (19->17), 0 console errors, 0 failed requests, no overflow.

## Iteration 9
- Section: B_patient_timeline & B_patient_header (Patient Detail: Patient header card, Board/Table segmented switch, quiet secondary Print Case Paper button, longitudinal clinical timeline cards with 12px radius, and tablet/phone overflow elimination)
- Score: 2.0 -> 4.2
- Before: `ui-loop/out/it9-before/desktop/Patient_Detail.png`
- After: `ui-loop/out/it9-after/desktop/Patient_Detail.png`
- Observations: Patient header card now features clean enamel surface with 12px radius and soft depth. "Print Case Paper" is styled as a quiet secondary action, and the Board/Table toggle functions as a unified teal segmented control. The longitudinal timeline uses 12px card radii, calm enamel headers, high-contrast Atkinson metadata, and semantic status chips (mint, ok, saffron). On tablet, horizontal overflow (previously docWidth 1030px) is completely resolved by converting fixed-position rows to fluid container bounds. On phone, the header overlap with top action icons is resolved.
- Checks: axe serious+critical improved (29 -> 26), 0 console errors, 0 failed requests, overflowX false across desktop, tablet, and phone.

## Iteration 10
- Section: B_patient_sidebar (Patient Detail: Billing Details, Medical Conditions, Personal Details, Contact Details, Consents accordions with 12px cards and calm enamel headers, plus timeline filter buttons wrapping fix)
- Score: 2.0 -> 4.2
- Before: `ui-loop/out/it10-before/desktop/Patient_Detail__block-4.png`
- After: `ui-loop/out/it10-after/desktop/Patient_Detail.png`
- Observations: The right accordion cards now feature clean 12px card radii, calm enamel headers, and quiet empty-state containers. The timeline filter buttons now wrap into two structured rows, preventing the trailing SMS split dropdown from overlapping the "Billing Details" accordion heading. On tablet, accordion headers and content maintain full readability with 0 horizontal overflow.
- Checks: axe steady (26), 0 console errors, 0 failed requests, no overflow across desktop, tablet, and phone.

## Iteration 11
- Section: B_dental_banner, B_dental_tabs & C_tooth_chart (Dental Consultation: Patient banner with unclipped follow-up date input, calm enamel consultation tabs, 6px tooth chart condition palette and action toolbar with responsive tablet wrapping)
- Score: 2.0 -> 4.2
- Before: `ui-loop/out/it11-before/desktop/Dental_Consultation.png`
- After: `ui-loop/out/it11-after/desktop/Dental_Consultation.png`
- Observations: The chairside consultation interface now lives inside a calm 12px surface card with subtle elevation. Consultation tabs use an enamel background with an active white card indicator, eliminating harsh borders. The follow-up date input accommodates the full date string without clipping. Tooth chart action buttons wrap cleanly on tablet, preventing button label truncation ("Remove All Conditions"), and the right-hand condition palette uses cohesive 6px controls with teal active and hover states.
- Checks: axe serious+critical plummeted from 25 to 17, 0 console errors, 0 failed requests, no overflow across desktop, tablet, and phone.

## Iteration 12
- Section: B_appt_list (Appointment List: Scheduled appointment items with 12px card rows, 10px clinical status indicator dots, mint time chips, and standardized 36px action icons)
- Score: 2.0 -> 4.2
- Before: `ui-loop/out/it12-before/desktop/Appointment_List.png`
- After: `ui-loop/out/it12-after/desktop/Appointment_List.png`
- Observations: Replaced bloated rainbow rectangular blocks with subtle 10px clinical indicator dots with soft ring elevation. Scheduled appointments now render as individual 12px surface cards on the 4px grid. Action icons (checkin, consultation, payment, cancellation) are standardized to 36px controls with 6px control radius, eliminating touch collisions on mobile and reducing tablet tinyText violations from 3 to 0.
- Checks: axe steady (9), tablet tinyText reduced (3 -> 0), 0 console errors, 0 failed requests, no overflow across desktop, tablet, and phone.

## Iteration 13
- Section: B_cal_controls, C_calendar_grid & A4-fix (Calendar: Sidebar controls with quiet secondary Go-to-date button, FullCalendar 12px surface card container, complete removal of all logos per user request, and sidebar navigation text overlap elimination)
- Score: 2.0 -> 4.2
- Before: `ui-loop/out/it13-before/desktop/Calendar.png`
- After: `ui-loop/out/fix-overlap/desktop/Appointment_List.png`
- Observations: All logos ("Your Clinic" and cross emblem) have been completely removed across headers per explicit user instruction. The sidebar navigation rail text overlap has been completely eliminated by maintaining accessible screen-reader labels while preserving centered 52px icon touch targets with 0 collisions. On Calendar, sidebar button clipping ("Block Appointment") on tablet is resolved with responsive 25% column allocation, and the FullCalendar grid is enclosed in a calm 12px card.
- Checks: axe steady (20 Calendar, 8 Appointment List, 9 Dashboard), 0 console errors, 0 failed requests, no overflow across desktop, tablet, and phone.

## Iteration 14
- Section: B_dash_chart & B_login_card (Dashboard 15-day tracker chart card, and Login page enamel background, clinical card, and accessible footer)
- Score: 2.0 -> 4.3
- Before: `ui-loop/out/it14-before/desktop/Login.png`
- After: `ui-loop/out/it14-after/desktop/Login.png`
- Observations: The Dashboard 15-day analytics chart is now housed in a cohesive 12px surface card with a calm enamel header that matches adjacent dashboard modules. The Login page was completely modernized: outdated chemical background replaced with the soothing enamel canvas, sign-in card redesigned with deep clinical teal and 44px accessible form fields, and the footer upgraded to 13px Atkinson typography with zero logos throughout.
- Checks: axe serious+critical on Login plunged from 11 to 0; tiny text violations dropped from 20 to 0; 0 console errors, 0 failed requests, no overflow across desktop and phone.

## Iteration 15
- Section: B_lab_partners & B_lab_orders (Laboratory: Dental Lab Partners card, Lab Order List DataTable, and Action Buttons)
- Score: 2.0 -> 4.2
- Before: `ui-loop/out/it15-before/desktop/Laboratory.png`
- After: `ui-loop/out/it15-after/desktop/Laboratory.png`
- Observations: Restyled the Dental Lab Partners and Lab Order List modules into 12px surface cards with calm enamel headers and subtle elevation. Action buttons ("Add Lab", "Add Order") standardized to primary clinical teal with 6px control radii, and pencil edit actions upgraded to 36px interactive targets with hover feedback. Interactive click audit passed 103/103 buttons with 100% green status and 0 errors; Retro 3 recorded in LESSONS.md.
- Checks: axe steady (13), small target violations decreased (10 -> 4), 0 console errors, 0 failed requests, no overflow across desktop and phone. Full click audit passed 103/103 buttons.

## Iteration 16
- Section: B_connect_wallet & B_reports_filter (Patient Connect SMS wallet & composer cards, and Reports filter module & results DataTable)
- Score: 2.0 -> 4.2
- Before: `ui-loop/out/it16-before/desktop/Patient_Connect.png`
- After: `ui-loop/out/it16-after/desktop/Patient_Connect.png`
- Observations: Restyled the SMS wallet card and message composer with 12px surface cards, teal focus rings, and standardized 6px primary action buttons ("Add Money To Wallet", "Send Now"). The legacy promotional customer support banner with external contact info was completely removed. On Reports, the module selector and patient filter were structured with calm surface cards, 14px bold labels, and the Report Results DataTable now features calm enamel headers and mint row hover styling.
- Checks: axe steady (21 Patient Connect, 15 Reports), 0 console errors, 0 failed requests, no overflow across desktop and phone. All backlog rows now completed with scores >= 4.1.
