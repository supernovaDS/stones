# Stones Design System

> **Neo-Brutalist Bento UI Specification, Token Contract & Future Component Library**  
> **Live Website:** [https://supernovads.github.io/stones/](https://supernovads.github.io/stones/)

The **Stones Design System** codifies the visual language of [Stones](https://stones-drab.vercel.app) — pairing warm parchment canvases and deep low-glare obsidian dark surfaces with thick structural borders (`3px–5px`), hard zero-blur offset shadows, mechanical hover/press physics, and **Space Grotesk** + **Inter** typography.

It serves two purposes:
1. **Single Source of Truth for Current UI (`v1.0`)**: Exact tokens, colors, typography, elevation, breakpoints, and live specimens extracted directly from `frontend/src/styles/`.
2. **Future Evolution & Component Library (`v1.1+`)**: Unified semantic CSS custom properties (`--st-*`), WCAG AA dark-mode contrast guidance, compact density mode, keyboard focus rings, reduced-motion safety, and **10 ready-to-adopt Neo-Brutalist components**.

---

## Contents

| File | Purpose |
| :--- | :--- |
| [`index.html`](index.html) | Interactive Design System documentation site & component playground |
| [`tokens.css`](tokens.css) | Unified semantic CSS custom properties (`:root`, `.dark`, `[data-density="compact"]`) |
| [`tokens.json`](tokens.json) | Machine-readable W3C-style design tokens for tooling & Tailwind synchronization |
| [`components.css`](components.css) | Production v1.0 core primitives (`.nb-button`, `.bento-card`, `.nb-input`, Checkbox, Modals, Toasts, Context Menu) |
| [`future-components.css`](future-components.css) | 10 drop-in future components wrapped in `@layer components` for Tailwind v4 compatibility (Tabs, Switch, Callout, Chips, Progress/Stepper, Accordion, Tooltip, Empty/Skeleton, Time-Block, Slash Menu) |
| [`docs.css`](docs.css) | Documentation studio layout mirroring Stones' own sidebar + topbar shell |
| [`app.js`](app.js) | Interactive playground state, click-to-copy tokens, theme/density toggles & toasts |
| [`assets/stones_logo_2.png`](assets/stones_logo_2.png) | Optimized 256×256 brand icon & site favicon |

---

## Preview Locally

Because the site uses zero build dependencies and standard ES modules, you can serve it with any static HTTP server:

```bash
npx --yes serve design-system
```

Or with Python:

```bash
python -m http.server 4173 --directory design-system
```

Then open `http://localhost:4173` (or the port printed by `serve`).

---

## Deployment (GitHub Pages)

The Stones Design System is hosted separately from the main Stones Vercel deployment via GitHub Actions:

- **Workflow:** [`.github/workflows/design-system-pages.yml`](../.github/workflows/design-system-pages.yml)
- **Trigger:** Automatically stages only the static site assets (`index.html`, CSS, JS, `tokens.json`, `.nojekyll`, `assets/` — excluding `tests/` and `README.md`) and deploys them whenever files inside `design-system/**` or the workflow change on `main` (or manually via **Actions → Deploy Stones Design System to GitHub Pages → Run workflow**).
- **Live URL:** `https://supernovads.github.io/stones/`
