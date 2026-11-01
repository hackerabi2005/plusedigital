# Technical Debt & Specificity Log

| Selector | Property | Reason |
| --- | --- | --- |
| `html body, html body.skin-black` | `background-color: var(--ui-enamel) !important` | Overrides `.skin-black` and legacy body background `!important` declarations in styles.min.css / shell.css |
| `html body, html body.skin-black` | `font-family: var(--ui-font) !important` | Enforces Atkinson Hyperlegible Next across all legacy bootstrap / roboto font stacks |
| `html body .content-wrapper, html body .wrapper` | `background-color: var(--ui-enamel) !important` | Overrides legacy wrapper background `#f4f6f9` / `#ffffff` !important declarations |
| `html body :focus-visible` | `outline: 2px solid var(--ui-teal) !important` | Replaces browser default outlines with unified 2px teal focus ring |
| `html body h1, html body h2, html body h3, html body h4, html body h5, html body h6` | `font-family: var(--ui-font) !important`, `color: var(--ui-ink) !important` | Overrides legacy heading color and font overrides |
