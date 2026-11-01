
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
