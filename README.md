<div align="center">
  <img src="frontend/public/stones_logo_2.png" alt="Stones Logo" width="116" height="116" />
  <h1>Stones</h1>
  <p><strong>An Offline-First, Neo-Brutalist Workspace for Notes, Tasks, Calendars &amp; Habit Analytics</strong></p>
  <p>Sub-millisecond local persistence in IndexedDB. Resilient multi-device cloud sync via Supabase. Zero visual clutter.</p>

  <p>
    <a href="https://stones-drab.vercel.app"><img src="https://img.shields.io/badge/Live_App-Vercel-2ef2a6?style=for-the-badge&logo=vercel&logoColor=black" alt="Live App on Vercel" /></a>
    <a href="https://supernovads.github.io/stones/"><img src="https://img.shields.io/badge/Design_System-GitHub_Pages-ffdc4a?style=for-the-badge&logo=githubpages&logoColor=black" alt="Stones Design System" /></a>
    <img src="https://img.shields.io/badge/React-19-21caff?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Vite-8-c4a8ff?style=for-the-badge&logo=vite&logoColor=black" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?style=for-the-badge&logo=tailwindcss&logoColor=black" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/IndexedDB-Dexie_4-ff5a5f?style=for-the-badge&logo=databricks&logoColor=white" alt="Dexie 4" />
    <img src="https://img.shields.io/badge/Cloud_Sync-Supabase-3ecf8e?style=for-the-badge&logo=supabase&logoColor=black" alt="Supabase" />
    <img src="https://img.shields.io/badge/PWA-Offline_Ready-ffb84d?style=for-the-badge&logo=pwa&logoColor=black" alt="PWA Ready" />
  </p>

  <p>
    <a href="#why-stones">Overview</a> &bull;
    <a href="#core-features">Features</a> &bull;
    <a href="#stones-design-system">Design System</a> &bull;
    <a href="#keyboard-shortcuts">Shortcuts</a> &bull;
    <a href="#offline-first-architecture">Architecture</a> &bull;
    <a href="#quick-start">Quick Start</a> &bull;
    <a href="#testing">Testing</a>
  </p>
</div>

---

## Why Stones?

Most productivity tools make you choose between fast local apps that trap your data on one machine and cloud workspaces that lag on every click or break offline.

**Stones** brings **block-based pages**, **dependency-aware task management**, **virtual recurring schedules**, a **Month/Week interactive calendar**, and **LeetCode-style habit analytics** together in a tactile **Neo-Brutalist Bento UI** (with instant Light & Dark Mode switching). Every edit commits optimistically to memory and **IndexedDB** in under a millisecond, then synchronizes transparently across devices through **Supabase** with strict multi-account isolation.

| View | Purpose | Highlights |
| :--- | :--- | :--- |
| **Workspace** | Modular page canvas | 7 block types, collapsible sections, multi-block cut/paste clipboard, block & page archiving, custom right-click context menu |
| **Task List** | Unified command center | Persistent status filters (`Open`, `Today`, `Overdue`, `Upcoming`, `Failed`, `Done`, `All`) & multi-criteria sorting |
| **Calendar** | Visual scheduling & planning | Month & Week views, drag-and-drop rescheduling, filters & legend, inline quick-add, keyboard navigation, Unscheduled backlog drawer |
| **Insights** | Honest habit analytics | Responsive month-clustered completion heatmap (`Current` rolling year + archive years) & 7 live KPIs including streaks and fail rate |

---

## Core Features

### 1. Seven Modular Block Types
Compose pages using specialized blocks from the floating **`+`** menu:
- **Heading / Section Title**: Auto-resizing bold **Space Grotesk** headings to structure long pages.
- **Rich-Text Note**: `contentEditable` editor with **Bold**, **Underline**, **Hyperlinks** (with hover/click `"Go to link"` popovers), **Alignment**, **Ordered & Bullet Lists**, **9 Font Colors**, **Copy / Paste / Paste as Plain Text**, linked task display, and strict DOMParser XSS sanitization.
- **Task Block**: Inline priority selector (`High`, `Medium`, `Low`), deadline date picker (preserving explicit due times), `+ Subtask` inline checklists, and live status badges (`Blocked`, `Linked note`, `Scheduled`, `Reminder`).
- **Checklist Block**: Sequentially numbered items with auto-resizing textareas and a smooth animated `0%–100%` completion progress bar.
- **Code Block**: High-contrast dark terminal surface (`#111111` + `#2ef2a6` phosphor mint) with custom language labels.
- **Multi-Link Block**: Group multiple links per block with automatic toggleable iframe embeds for **YouTube**, **Spotify**, **Instagram**, and **Google Drive**.
- **Image Gallery Block**: Multi-image carousel with WebWorker client-side image compression (`browser-image-compression`), captions, **Zoom** (`Shift + Scroll` or toolbar), **90° Rotation**, **Drag Panning**, and a **Fullscreen Lightbox**.

### 2. Smart Tasks & Virtual Recurrence Engine
- **Virtual Repeating Schedules**: Configure `Daily`, `Weekdays (Mon–Fri)`, `Weekly`, `Monthly`, or `Custom` (every *N* days/weeks/months) schedules with optional **multi-day weekday selection**, start/end dates, due times, default subtasks, and live **"Next occurrences"** previews — synthesized on demand in $O(1)$ indexed lookups without flooding the database.
- **Full Lifecycle Control**: **Pause** & **Resume** (tracking paused date ranges so paused intervals never spawn phantom overdue tasks), **End**, **Restart**, **Duplicate**, **Split-Edit** (*apply changes to future occurrences only while preserving past history*), and **Two-Mode Deletion** (*future only* vs *delete everything*).
- **Per-Occurrence Overrides**: **Skip** a single date, **Reschedule** an occurrence (or drag it onto a new Calendar date), edit per-day notes/subtasks, and inspect **per-template streaks & completion rates**.
- **Dependencies, Subtask Guards & Fail Tracking**: Cycle-checked task dependencies block premature completion; finishing all subtasks auto-completes the parent task (and unchecking re-opens it); explicit **Fail Task** tracking keeps analytics honest.

### 3. Interactive Month & Week Calendar
- Switch seamlessly between **Month** and **Week** grids (persisted across reloads) or jump instantly with the **Month/Year Picker** and **`Today` (`T`)** button.
- Filter visible tasks by **Status**, **Priority**, and **Source** (*One-off*, *Repeating*, *Calendar only*, or any *Workspace Page*).
- **Drag and drop** tasks — including virtual repeating occurrences and unscheduled backlog items — directly onto any day cell to reschedule while preserving due times.
- Open the collapsible **Unscheduled Tasks** drawer to schedule undated tasks in one click, or quick-add directly from the day sidebar.

### 4. Workspace Safety, Archiving & Multi-Account Isolation
- **Page & Block Archiving**: Detach completed pages into a searchable **Archived Pages** modal and restore them later to an existing section, a new section, or the top-level root. Archive individual blocks inline into a page's collapsible archive drawer.
- **30-Step Sync-Aware Undo (`Ctrl+Z`)**: Reverts workspace mutations locally *and* enqueues diffs to Supabase while protecting concurrently pulled remote records.
- **Recovery Modal & 30-Day Recycle Bin**: Restore recently deleted items immediately via `Ctrl+K → /recovery` or recover deleted pages within 30 days via **Settings → Open Bin**.
- **Authentication & Account Isolation**: Supports **Google Sign-In (OAuth)** and **Email/Password** via Supabase Auth, plus local-only offline execution when Supabase env vars are omitted. Signing out or switching accounts aborts in-flight syncs, cancels debounced writes, wipes local IndexedDB, and resets in-memory Zustand state cleanly.

---

## Stones Design System

Stones now ships with a dedicated, standalone **Design System & Component Studio** hosted separately on GitHub Pages:

> **Live Design System Website:** **[https://supernovads.github.io/stones/](https://supernovads.github.io/stones/)**  
> **Source & Tokens:** [`design-system/`](design-system/README.md) &bull; [`tokens.json`](design-system/tokens.json) &bull; [`tokens.css`](design-system/tokens.css) &bull; [`future-components.css`](design-system/future-components.css)

- **Foundations**: Exact Light & Dark Mode color palettes, **Space Grotesk** + **Inter** typography scale, `2px–5px` border ladder, zero-blur hard offset shadows (`xs` → `xl`), hover/press motion physics, and responsive breakpoints (`1440px` → `400px`).
- **Live v1.0 Primitives**: Interactive buttons, inputs, checkboxes, priority pills, sync indicator cycler, calendar day cells, contribution heatmap cluster, context menu, modals, and toasts.
- **Future Design Choices & 10 Ready-to-Adopt Components**: Unified `--st-*` semantic token contract, Compact density mode preview, WCAG AA dark-mode contrast audit, and 10 drop-in Neo-Brutalist components (**Tabs**, **Toggle Switch**, **Callout Banners**, **Tag Chips**, **Progress & Stepper**, **Accordion**, **Tooltips**, **Empty/Skeleton States**, **Calendar Time-Blocks**, and **Slash Command Menu**).

| Role | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| **Canvas** | `#fff7e8` | `#08090b` | App shell parchment / obsidian backdrop |
| **Surface** | `#fffdf6` | `#0c0e11` | Sidebar, topbar, bento cards, modals |
| **Primary** | `#ffdc4a` | `#7a6200` | Primary CTA, brand header, active nav, today |
| **Action** | `#2ef2a6` | `#0a6b42` | Confirm CTA, checkboxes, low priority, success |
| **Danger** | `#ff5a5f` | `#5c1a1d` | Destructive CTA, high priority, failed, error |
| **Warning** | `#ffb84d` | `#5c4000` | Medium priority, heading accent, paused state |
| **Info** | `#21caff` | `#002535` | Task icon, clipboard banner, dark scroll FAB |

---

## Keyboard Shortcuts

| Context | Shortcut / Gesture | Action |
| :--- | :--- | :--- |
| **Global** | `Ctrl + K` / `Cmd + K` | Toggle **Command Palette** (`/recurring`, `/recovery`, `/archived-pages`, `/archive-page`, page jump) |
| **Global** | `Ctrl + Z` / `Cmd + Z` | **Global Undo** (active when focus is outside text inputs / rich editors) |
| **Global** | `Escape` | Close the topmost open modal, Command Palette, Task Detail Panel, or mobile sidebar |
| **Calendar View** | `←` `→` `↑` `↓` | Move selected date by ±1 day or ±1 week |
| **Calendar View** | `PageUp` / `PageDown` | Navigate to previous / next month (or week in Week view) |
| **Calendar View** | `T` | Jump to **Today** |
| **Calendar View** | `N` | Open **New Task** modal pre-filled for the selected date |
| **Workspace** | `Right-Click` *(on any block)* | Open custom **Block Context Menu** (Move, Duplicate, Cut, Copy/Paste, Archive, Delete, Task actions) |
| **Workspace** | `Double-Click` *(sidebar page)* | Rename page inline |
| **Image Block** | `Shift + Scroll` &amp; Drag | Smooth zoom (`0.5×–5×`) and pan |

---

## Offline-First Architecture

```mermaid
flowchart TD
    UI["React 19 Views, Blocks & Modals\n(Workspace • Tasks • Calendar • Insights)"]
    Store["Zustand 5 Store (useAppStore)\nuiSlice • workspaceSlice • blockSlice • recoverySlice"]
    Dexie["Dexie.js 4 (IndexedDB v6: stones_workspace_db)\nworkspaces • sections • pages • blocks • settings"]
    Queue["Transactional Outbox (sync_queue & sync_meta)\nCoalesced Upsert/Delete Mutations + Cursors"]
    Sync["SyncManager (syncManager.js)\nParent-First Push • Incremental Pull • Tombstones • LWW"]
    Cloud["Supabase Cloud\nAuth (Email + Google OAuth) & PostgreSQL (RLS)"]

    UI -->|"Optimistic Action"| Store
    Store -->|"1. Instant Render (<1ms)"| UI
    Store -->|"2. Local Write (debounced typing)"| Dexie
    Store -->|"3. enqueueMutations()"| Queue
    Queue -->|"online / focus / 400ms debounce / 2m poll"| Sync
    Sync <-->|"HTTPS + AbortSignal (user_id RLS)"| Cloud
    Sync -->|"4. Merge Newer Deltas & Tombstones"| Dexie
    Dexie -->|"5. Timestamp-Safe Re-hydration"| Store
```

1. **Instant Optimistic Writes**: Actions update Zustand synchronously and write to IndexedDB (`stones_workspace_db`, schema v6), with debounced persistence on rapid block edits (`flushPendingBlockWrites` runs automatically on blur, unmount, tab hide, `pagehide`, and sync).
2. **Coalesced Outbox Queue**: `enqueueMutations()` merges rapid consecutive writes for the same `(entity, entityId)` inside a single Dexie transaction so bursts of edits produce one network request.
3. **Hardened Bidirectional Sync**: `SyncManager` pushes in strict parent-first dependency order (`workspace → section → page → block`), isolates per-item failures with permanent vs. transient error classification and exponential backoff, pulls incrementally via `cursor_<entity>` with a 60-second lookback window + 5-minute full-pull reconciliation, and applies remote `deleted: true` tombstones using Last-Write-Wins (`updated_at`) while preserving local pending edits.
4. **Installable PWA**: Configured via `vite-plugin-pwa` (Workbox) to precache static assets for offline startup while routing Supabase endpoints as `NetworkOnly`.

---

## Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | [React 19](https://react.dev/) &bull; [Vite 8](https://vite.dev/) | Component UI, HMR, manual vendor chunking |
| **Styling** | [Tailwind CSS v4](https://tailwindcss.com/) &bull; Custom CSS | Neo-Brutalist Bento system, Dark Mode, responsive breakpoints |
| **State** | [Zustand 5](https://zustand-demo.pmnd.rs/) | 4 modular slices (`ui`, `workspace`, `block`, `recovery`) with `useShallow` selectors |
| **Local Persistence** | [Dexie.js 4](https://dexie.org/) (IndexedDB) | Local-first tables, transactions, sync outbox & cursors |
| **Cloud Backend (BaaS)** | [Supabase](https://supabase.com/) | Email/Password + Google OAuth & RLS-protected PostgreSQL sync |
| **UI Feedback & Media** | `sonner`, `lucide-react`, `browser-image-compression`, `clsx` | Toast notifications, iconography, WebWorker image compression |
| **PWA** | `vite-plugin-pwa` (Workbox) | Offline asset precaching & auto-updating service worker |
| **Companion Backend** | [Express 4](https://expressjs.com/), `helmet`, `cors`, `zod`, `express-rate-limit` | Health-check & security middleware service (`GET /api/health`) |
| **Testing** | [Vitest 5](https://vitest.dev/), `jsdom`, `fake-indexeddb`, `node:test` | Unit, security, store, sync/auth, UI component, backend & design system tests |

---

## Quick Start

### Prerequisites
- **[Node.js](https://nodejs.org/) v20.19+ or v22.12+** *(Vite 8 requires `^20.19.0 || >=22.12.0`; Vitest 5 tests require `>=22.12.0`)* and `npm`
- Optional: A **[Supabase](https://supabase.com/)** project for cloud authentication and multi-device sync *(leave env vars blank to run 100% local offline mode)*

### 1. Clone the Repository
```bash
git clone https://github.com/supernovaDS/stones.git
cd stones
```

### 2. Run the Frontend
```bash
cd frontend
npm install
```
Copy `frontend/.env.example` to `frontend/.env` if enabling Supabase sync:
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```
Start the dev server (`http://localhost:5173`):
```bash
npm run dev
```

### 3. Run the Optional Backend Health Service
```bash
cd backend
npm install
```
Copy `backend/.env.example` to `backend/.env`:
```env
NODE_ENV=development
PORT=4000
CORS_ORIGIN=http://localhost:5173
```
Start the server (`http://localhost:4000/api/health`):
```bash
npm run dev
```

### 4. Preview the Stones Design System Locally
```bash
npx --yes serve design-system
```

### 5. Production Build
```bash
cd frontend
npm run build
npm run preview
```

---

## Testing

Stones ships with automated regression suites across all three surfaces:

```bash
# Frontend suite (68 tests: date/recurrence, security, store state, sync/auth, UI components, challenger edge cases)
npm --prefix frontend test

# Backend suite (8 tests: /api/health, 404, CORS allowlist/wildcard safety, malformed/oversized JSON, error hygiene)
npm --prefix backend test

# Design System suite (7 tests: tokens.json schema, frontend CSS token parity, HTML asset/anchor integrity, CSS/a11y guards, workflow staging, JSDOM studio interactions)
node --test design-system/tests/design-system.test.mjs
```

---

## Repository Structure

```text
stones/
├── .github/workflows/
│   └── design-system-pages.yml  # GitHub Pages auto-deploy for Stones Design System
├── design-system/               # Standalone Stones Design System website & tokens
│   ├── index.html               # Interactive documentation studio & component playground
│   ├── tokens.css / tokens.json # Unified semantic CSS variables & W3C-style tokens
│   ├── components.css           # Production v1.0 core primitives
│   ├── future-components.css    # 10 ready-to-adopt v1.1+ Neo-Brutalist components
│   ├── docs.css / app.js        # Studio chrome & interactive runtime
│   ├── tests/                   # Token parity & JSDOM end-to-end verification tests
│   └── README.md                # Design System documentation
├── frontend/                    # React 19 + Vite 8 + Tailwind v4 PWA application
│   ├── public/stones_logo_2.png # App & PWA manifest icon
│   ├── src/
│   │   ├── components/
│   │   │   ├── auth/            # Google OAuth + Email/Password AuthPage
│   │   │   ├── blocks/          # NoteBlock (sanitized RTE) + Title, Task, Checklist, Code, Link, Image
│   │   │   ├── layout/          # Collapsible Sidebar & Topbar
│   │   │   ├── modals/          # TaskDetailPanel, TaskModal, CommandPalette, RecurringTasks (+ subcomponents), Archive, RecycleBin, Recovery, Settings
│   │   │   ├── sync/            # Live SyncStatusIndicator
│   │   │   ├── ui/              # Checkbox, ContextMenu, HeaderButton, IconButton, Metric, Badge
│   │   │   └── views/           # WorkspaceView, TaskListView, CalendarView (+ calendar/ subcomponents), InsightsView
│   │   ├── contexts/            # AuthContext with serialized session reconciliation & cross-account wipe
│   │   ├── db/                  # Dexie.js IndexedDB v6 schema (stones_workspace_db)
│   │   ├── hooks/               # useSync, useFilteredTasks, useIsBlocked
│   │   ├── lib/                 # Supabase singleton client
│   │   ├── store/               # Zustand store (uiSlice, workspaceSlice, blockSlice, recoverySlice, storeHelpers)
│   │   ├── styles/              # base.css, components.css, utilities.css, animations.css
│   │   ├── sync/                # syncQueue, syncManager, entityAdapter
│   │   └── utils/               # recurrence.js, date.js, helpers.js, ids.js, constants.js
│   └── tests/                   # Vitest + JSDOM + fake-indexeddb test suites
├── backend/                     # Express 4 companion health & middleware service
│   ├── src/                     # app.js, server.js, config/env.js, routes/healthRoutes.js, middleware/
│   ├── tests/                   # Node built-in test suite (app.test.js)
│   └── README.md                # Backend setup & API reference
└── worklog.md                   # Engineering changelog & milestone log
```

---

## Documentation

- **[Stones Design System](https://supernovads.github.io/stones/)** ([`design-system/README.md`](design-system/README.md)) — Visual tokens, live primitives, future design choices & 10 future components.
- **[Backend Reference](backend/README.md)** — Companion Express 4 health & security middleware service.
- **[Engineering Worklog](worklog.md)** — Chronological log of architectural upgrades, UX polish, and bug fixes.

---

## License

This project is open-source and available under the **MIT License**.
