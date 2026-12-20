# Stones Design System

Design tokens, component reference, and upcoming UI patterns for [Stones](https://stones-drab.vercel.app).

**Live site:** [https://supernovads.github.io/stones/](https://supernovads.github.io/stones/)

## What's Included

| File | Description |
| :--- | :--- |
| [`index.html`](index.html) | Documentation site with live interactive previews |
| [`tokens.css`](tokens.css) | Shared CSS variables for light mode, dark mode, and compact density |
| [`tokens.json`](tokens.json) | Machine-readable token definitions |
| [`components.css`](components.css) | Current v1.0 UI primitives (buttons, inputs, checkboxes, cards, modals, menus, toasts) |
| [`future-components.css`](future-components.css) | 22 additional components (static and animated) wrapped in `@layer components` for Tailwind CSS v4 compatibility |
| [`docs.css`](docs.css) | Documentation site layout stylesheet |
| [`app.js`](app.js) | Client-side interactions for search, theme/density toggles, copy buttons, and live previews |
| [`assets/stones_logo_2.png`](assets/stones_logo_2.png) | Brand icon and favicon |

## Run Locally

No build step is required. Serve `design-system/` with any static server:

```bash
npx --yes serve design-system
```

Or with Python:

```bash
python -m http.server 4173 --directory design-system
```

## Tests

```bash
node --test design-system/tests/design-system.test.mjs
```

## Deployment

Changes to `design-system/**` on `main` are deployed to GitHub Pages via [`.github/workflows/design-system-pages.yml`](../.github/workflows/design-system-pages.yml). The workflow stages only the static web assets (excluding `tests/` and `README.md`).
