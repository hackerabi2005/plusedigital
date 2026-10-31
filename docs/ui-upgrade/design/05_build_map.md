# Modern UI Upgrade: Build Map (05_build_map.md)

This map details the file ownership, asset paths, and migration status across all 16 pages and 24 partial templates.

---

## 1. Design System Core Assets
- Tokens: `captured-public-assets/Content/ui/tokens.css` (13.5 KB)
- Components: `captured-public-assets/Content/ui/components.css` (16.3 KB)
- Shell: `captured-public-assets/Content/ui/shell.css` (19.9 KB)
- Icons: `captured-public-assets/Content/ui/icons/icons.svg` & `LICENSE.txt`

## 2. 16 Primary Screen Templates (`cleaned-pages/`)
| # | Page File | Route | Landmarks & A11y | Allowlist Status |
|---|---|---|---|---|
| 1 | `account_login.html` | `/account/login` | `<main>`, single `<h1>`, zoom enabled | Migrated |
| 2 | `home_index.html` | `/home/index` | `<main>`, single `<h1>`, skip link | Migrated |
| 3 | `appointment_list.html` | `/home/appointmentlist` | `<main>`, single `<h1>`, skip link | Migrated |
| 4 | `calendar.html` | `/calendar/index` | `<main>`, single `<h1>`, skip link | Migrated |
| 5 | `dental_consultation.html` | `/dental/consultation` | `<main>`, single `<h1>`, skip link, tooth chart a11y | Migrated |
| 6 | `patient_detail.html` | `/patient/detail` | `<main>`, single `<h1>`, skip link, tab panels | Migrated |
| 7 | `lab.html` | `/lab/laboratory` | `<main>`, single `<h1>`, skip link | Migrated |
| 8 | `patientconnect.html` | `/patientconnect/index` | `<main>`, single `<h1>`, skip link | Migrated |
| 9 | `reports.html` | `/report/reports` | `<main>`, single `<h1>`, skip link | Migrated |
| 10 | `social.html` | `/social/index` | `<main>`, single `<h1>`, skip link | Migrated |
| 11 | `settings.html` | `/home/settings` | `<main>`, single `<h1>`, skip link | Migrated |
| 12 | `search.html` | `/home/search` | `<main>`, single `<h1>`, skip link | Migrated |
| 13 | `profileview.html` | `/home/profileview` | `<main>`, single `<h1>`, skip link | Migrated |
| 14 | `support.html` | `/home/support` | `<main>`, single `<h1>`, skip link | Migrated |
| 15 | `faq.html` | `/home/faq` | `<main>`, single `<h1>`, skip link | Migrated |
| 16 | `videos.html` | `/home/videos` | `<main>`, single `<h1>`, skip link | Migrated |

## 3. 24 Partial Templates (`cleaned-partials/`)
1. `alertdetails.html` - System alert notification modal
2. `appointment_timings.html` - Daily booking time slot buttons
3. `bookappointment.html` - New appointment scheduling modal
4. `dc_section1.html` - Odontogram dental conditions & FDI tooth chart
5. `dc_section6.html` - Consultation treatment history panel
6. `getdoctor.html` - Attending dentist summary partial
7. `home_dayscroll.html` - Calendar day pagination strip
8. `home_recentactivity.html` - Recent clinical activity feed
9. `lab_divlab.html` - Laboratory work orders list
10. `lab_divlaborder.html` - New lab requisition form
11. `lab_menulab.html` - Lab sub-navigation controls
12. `patientqueue.html` - Waiting room patient queue table
13. `pd_billingDetail.html` - Patient outstanding invoice table
14. `pd_consent.html` - Digital consent forms
15. `pd_contactDetail.html` - Emergency & contact information
16. `pd_divid.html` - Government identity & badge details
17. `pd_MedicalCondition.html` - Medical alerts & systemic contraindications
18. `pd_otherInfo.html` - Clinical notes & referral records
19. `pd_PatientDetailsAccordions.html` - Medical & administrative accordions
20. `pd_personalDetail.html` - Demographics, DOB, gender, blood group
21. `report_patient.html` - Comprehensive patient records report
22. `todayappointments.html` - Today's scheduled appointments list
23. `todaycheckins.html` - Checked-in patient status cards
24. `videos_list.html` - Patient educational media catalog
