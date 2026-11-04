styles.min.css forces ONE background with !important on .btn-primary, .btn-danger, .btn-success and .btn-warning, which is why every button looks alike. To restyle a button you need html body + id/class specificity AND !important (log it in DEBT.md).

## Retro 1 (Iterations 1-5 Lessons)
1. Always use token size var(--ui-text-xs) (12px minimum) for micro-copy and labels to satisfy automated accessibility checks and ensure legibility for staff in bright clinic lighting.
2. Differentiate interactive controls (--ui-r-control: 6px) from informational status chips (--ui-r-pill: 999px) so users instantly understand affordance.
3. Use soft semantic fills (--ui-*-soft) paired with high-contrast text for status chips; reserve solid red and saffron strictly for true destructive errors and urgent alerts.

## Retro 2 (Iterations 6-10 Lessons)
1. In multi-column and split layouts, never use unconstrained fixed positioning or rigid percentages (like 78% or 79%) without bounding containers; use fluid layouts (`width: 100%; max-width: 100%`) on tablet and mobile viewports to prevent document-width blowouts (`overflowX: true`).
2. Flex button groups (`.btn-group`) holding multiple action tabs and dropdowns must allow wrapping (`flex-wrap: wrap; gap: var(--ui-s1)`) so trailing dropdown toggles don't overflow horizontally and overlap adjacent accordion content.
3. Collapsible accordions feel tool-grade when styled with 12px card radii, calm enamel headers, subtle chevron feedback, and soft empty-state containers rather than harsh raw alert blocks.
