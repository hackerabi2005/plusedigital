# Spec Delta: navigation-and-findability

## ADDED Requirements

### Requirement: Keyboard-first search clearing and directory jump
All search inputs (`input[type="search"]`) across authenticated modules SHALL clear their query and refresh results on `Escape` when non-empty. On desktop (`>=992px`), Patients Directory (`/home/search`) SHALL auto-focus its search input on load and open the top matching patient's Consultation on `Enter` (or Patient Detail on `Shift+Enter`).

#### Scenario: Pressing Escape clears active search filter across modules
- **WHEN** a user types a query into any module search input (Directory, Appointments, Lab, Reports, Posters, Guides, FAQ) and presses `Escape`
- **THEN** the search input clears immediately and the filtered list refreshes without requiring mouse clicks

#### Scenario: Doctor opens top matching patient chart from Directory via keyboard
- **WHEN** a doctor opens `/home/search` on desktop (`>=992px`), types a patient name or mobile number, and presses `Enter` (or `Shift+Enter`)
- **THEN** the search input is already focused on load and pressing `Enter` navigates to the top matching patient's Consultation (`Shift+Enter` opens Patient Detail)
