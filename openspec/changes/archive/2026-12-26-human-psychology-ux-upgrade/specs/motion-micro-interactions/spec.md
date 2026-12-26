# Spec Delta: motion-micro-interactions

## ADDED Requirements

### Requirement: Instant visual pending feedback on async controls
Interactive controls and forms executing asynchronous requests (`.htmx-request` or `[aria-busy="true"]`) SHALL display immediate (`<16ms`) visual pending feedback and block duplicate pointer activation until the request settles.

#### Scenario: In-flight HTMX or async button shows pending state and blocks double-clicks
- **WHEN** a user triggers an async status update, inline edit save, or HTMX stock adjustment
- **THEN** the control immediately dims with a progress cursor and ignores duplicate clicks until the request completes or fails
