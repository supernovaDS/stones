<div align="center">
  <img src="frontend/public/stones_logo_2.png" alt="Stones Logo" width="120" height="120" />
  <h1>🪨 Stones</h1>
  <p><b>An Offline-First, Neo-Brutalist Workspace for Notes, Tasks, Calendars & Habit Analytics</b></p>

  <p>
    <a href="https://stones-iwzo.onrender.com/"><img src="https://img.shields.io/badge/Live_Demo-Online-2ef2a6?style=for-the-badge&logo=vercel&logoColor=black" alt="Live Demo" /></a>
    <img src="https://img.shields.io/badge/React-19-21caff?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Vite-8-ffdc4a?style=for-the-badge&logo=vite&logoColor=black" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?style=for-the-badge&logo=tailwindcss&logoColor=black" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/IndexedDB-Dexie.js-ff5a5f?style=for-the-badge&logo=databricks&logoColor=white" alt="Dexie IndexedDB" />
    <img src="https://img.shields.io/badge/Cloud_Sync-Supabase-3ecf8e?style=for-the-badge&logo=supabase&logoColor=black" alt="Supabase" />
    <img src="https://img.shields.io/badge/PWA-Offline_Ready-c4a8ff?style=for-the-badge&logo=pwa&logoColor=black" alt="PWA Ready" />
  </p>

  <p>
    <a href="#-key-features">Features</a> •
    <a href="#-complete-user-guide--tutorial">User Tutorial</a> •
    <a href="#️-keyboard-shortcuts">Shortcuts</a> •
    <a href="#️-architecture--offline-first-sync">Architecture</a> •
    <a href="#-getting-started-local-setup">Getting Started</a>
  </p>
</div>

---

## 🌟 Overview

**Stones** is an all-in-one, local-first productivity workspace that combines **block-based note-taking**, **advanced task & subtask management**, **virtual recurring schedules**, an **interactive monthly calendar**, and **GitHub/LeetCode-style habit analytics** into a single tactile interface.

Designed with a bold **Neo-Brutalist Bento UI** (with full **Light & Dark Mode** support), Stones stores every action instantaneously in your browser's **IndexedDB** via **Dexie.js** for zero-latency editing—even without an internet connection—while seamlessly synchronizing your workspace across devices in the background through **Supabase**.

---

## ✨ Key Features

### 🗂️ 1. Structured Workspace Hierarchy
- **Sections & Pages**: Organize your workspace into collapsible sidebar sections and nested pages.
- **Drag-and-Drop Organization**: Reorder sections and drag pages between sections effortlessly.
- **Page Archiving**: Detach completed or inactive pages from your sidebar into a searchable **Archive** without losing their blocks or history.
- **30-Day Recycle Bin & Instant Recovery**: Deleted pages and sections are held in a 30-day Recycle Bin, while recent block/page deletions and up to 30 workspace state snapshots can be restored with a single click.

### 🧱 2. Six Rich Block Types
Build dynamic pages by mixing and matching modular blocks:
- **Heading / Section Title**: Auto-expanding bold typography headers to divide pages into logical areas.
- **Rich-Text Note Block**: Full formatting toolbar supporting **Bold**, **Underline**, **Hyperlinks** (with interactive hover popovers), **Text Alignment**, **Numbered & Bullet Lists**, **9 Font Colors**, and **Copy / Paste / Plain-Text Paste**.
- **Task Block**: Inline task cards with priority selectors (`High`, `Medium`, `Low`), due dates, `+ Subtask` checklists, status badges (`Blocked`, `Linked note`, `Reminder`), and automatic parent completion when all subtasks are checked off.
- **Checklist Block**: Numbered action items paired with a live animated percentage progress bar.
- **Code Block**: High-contrast terminal-styled code editor with customizable language labels.
- **External Link Block**: Multi-link cards with automatic interactive **YouTube** and **Figma** iframe embeds (with toggleable preview visibility).
- **Image Gallery Block**: Multi-image carousels with client-side image compression, captions, **Zoom In/Out** (`Shift + Scroll`), **90° Rotation**, **Click-and-Drag Panning**, and a **Fullscreen Lightbox**.

### 🔁 3. Smart Task & Virtual Recurrence Engine
- **Virtual Repeating Tasks**: Configure `Daily`, `Weekdays (Mon–Fri)`, `Weekly`, `Monthly`, or `Custom` (every $N$ days/weeks/months) schedules with optional start/end dates, due times, and default subtasks.
- **Pause, Resume & End Controls**: Pause a repeating habit while on vacation (automatically skipping paused date intervals) and resume anytime.
- **Task Dependencies & Blocker Guard**: Link tasks to prerequisite tasks—Stones automatically badges dependent tasks as `Blocked` and prevents accidental completion until prerequisites are done.
- **Complete vs. Fail Tracking**: Explicitly mark tasks (or single occurrences of a repeating task) as **Completed** or **Failed** to maintain honest productivity metrics.
- **Browser Reminders**: Schedule date/time reminders on tasks to receive native browser notifications and in-app alerts.

### 📅 4. Four Purpose-Built Views
1. **Workspace View**: Your block canvas for pages, notes, checklists, code, links, and embedded tasks.
2. **Master Tasks View**: A unified command center for all tasks across every page and recurring schedule, with persistent filters (`Open`, `Today`, `Overdue`, `Upcoming`, `Failed`, `Done`, `All`) and multi-criteria sorting.
3. **Calendar View**: A monthly visual grid displaying color-coded priority dots, completion checkmarks, and failure badges on every day, paired with a paginated day-inspector sidebar.
4. **Insights & Analytics View**: A responsive multi-month completion heatmap (modeled after GitHub & LeetCode) alongside 7 live KPIs: **Total Tasks**, **Completed**, **Failed**, **Completion Rate**, **Fail Rate**, **Overdue**, and **Current / Max Streak**.

---

## 📖 Complete User Guide & Tutorial

New to **Stones**? Follow this step-by-step walkthrough to master every feature of the application.

### Step 1: Sign In & Workspace Initialization
1. Open the app (or visit the [Live Demo](https://stones-iwzo.onrender.com/)).
2. Create an account using your email and password on the **Sign Up** tab, or sign in to an existing account.
3. Upon first login, Stones automatically provisions your **Personal Workspace** with a default **General** section so you can start creating immediately.

---

### Step 2: Organizing Sections & Pages in the Sidebar
The left **Sidebar** is your navigation hub:
- **Create a Section**: Click the **`+`** icon next to the `Sections` header in the sidebar, type a section name (e.g., `"Work"`, `"Personal"`, `"Study"`), and press `Enter`.
- **Create a Page**:
  - Click the **`+`** button on any section header to create a page directly inside that section.
  - Or click **`+ New Page`** at the bottom of the sidebar.
- **Rename a Section or Page**: **Double-click** any section or page title in the sidebar, type the new name, and press `Enter`.
- **Reorder via Drag-and-Drop**: Click and drag any section or page up or down. Drop a page onto a section header to move it into that section.
- **Collapse / Expand**: Click the chevron arrow next to a section to fold its pages, or click the sidebar toggle button in the top-left corner to hide the sidebar for distraction-free writing.

---

### Step 3: Building Pages with Blocks
When viewing a page in **Workspace View**:
1. Click the large circular **`+`** button at the bottom of the page canvas to open the **Add Block Menu**.
2. Choose from any of the block types:
   - **Heading / Section Title**: Type a title and press `Enter` to create a clean visual divider.
   - **Note**: Highlight text in your note to apply **Bold**, **Underline**, **Alignment**, **Lists**, **Colors**, or insert a **Link**. Hover or click any link inside a note to open the floating `"Go to link"` popover.
   - **Task**: Opens the **New Task Modal** where you can set the title, notes, priority, due date/time, and subtasks.
   - **Checklist**: Add numbered items with `+ Item`. As you check items off, the top progress bar animates from `0%` to `100%`.
   - **Code**: Type the language name at the top and paste or write your snippet in the terminal editor below.
   - **Link**: Paste any URL (including **YouTube** videos or **Figma** boards) to generate a link card with an interactive embedded player. Click the **Eye** icon to show or hide the embedded preview, or click **`+ Add Link`** to group multiple links in one block.
   - **Image**: Select an image file (`JPG`, `PNG`, `WebP`, `GIF` up to 10 MB). Use the toolbar to **Zoom**, **Rotate 90°**, **Reset**, open **Fullscreen**, or click **`+ Add Image`** to turn the block into a multi-image carousel. Hold `Shift + Scroll` over the image to zoom smoothly, and click-and-drag to pan.

---

### Step 4: Managing Block Actions (Right-Click Context Menu)
Right-click anywhere on a block to open the custom **Stones Context Menu**:
- **Inspect Task**: (For task blocks) Opens the slide-over **Task Detail Panel** on the right.
- **Move Up / Move Down**: Reorders the block on the current page.
- **Duplicate**: Creates an exact copy of the block right below it.
- **Cut Block**: Places the block onto the **Stones Clipboard**. Navigate to any other page and click **`Paste here`** on the cyan clipboard banner at the bottom of the page to move the block across pages!
- **Archive / Unarchive**: Moves the block into the collapsible **Archived Blocks** drawer at the bottom of the page so your active canvas stays clean.
- **Delete**: Deletes the block (recoverable via `Ctrl+Z` or the **Recover** modal).

> 💡 **Tip**: If you right-click while your cursor is inside a text input or note editor, the Context Menu also provides one-click **Copy Text** and **Paste Text** actions at the top!

---

### Step 5: Advanced Task Management (Subtasks, Dependencies, Reminders & Failing)
Click any task title (in the **Tasks View** or **Calendar View**) or right-click a Task Block and select **Inspect Task** to open the **Task Detail Panel** on the right:
1. **Subtasks**: Click **`Add`** under the Subtasks section to break a task into smaller steps.
   - *Smart Auto-Completion*: Checking off every subtask automatically marks the parent task as **Completed**! Unchecking a subtask on a completed task automatically re-opens the parent task.
   - *Subtask Guard*: Stones prevents you from marking a parent task complete while it still has unfinished subtasks.
2. **Task Dependencies (Blocking)**: Under **Dependencies**, check any other task that must be finished first. Until those prerequisite tasks are completed, your task displays a red **`Blocked`** badge and cannot be marked complete.
3. **Reminders**: Set a date and time in the **Reminder** field. Keep Stones open in your browser (or installed as a PWA) to receive a desktop notification when the reminder comes due.
4. **Fail Task (`XCircle` button)**: If you missed a task and want your analytics to reflect it accurately rather than leaving it overdue forever, click **`Fail Task`**. Failed tasks are struck through in red and counted in your Insights **Fail Rate**.

---

### Step 6: Setting Up Repeating (Recurring) Tasks
To build daily habits or recurring workflows:
1. Click **`Recurring`** at the bottom of the Sidebar (or press `Ctrl+K` and run `/recurring`).
2. Click **`+ Create New Repeating Task`**.
3. Configure your schedule:
   - **Title & Notes**: Name your habit or recurring task.
   - **Priority**: `Low`, `Medium`, or `High`.
   - **Repeat Schedule**: Choose `Daily`, `Weekdays (Mon-Fri)`, `Weekly`, `Monthly`, or `Custom Schedule...` (e.g., every 3 days, every 2 weeks, or every 6 months).
   - **Starts On / Ends On / Due Time**: Define the active date window and optional daily deadline time.
   - **Subtasks**: Define default subtasks that will appear fresh on every scheduled occurrence!
4. Manage existing schedules across three tabs:
   - **Active**: Edit the schedule, **Pause** (`Pause` icon) to temporarily suspend task generation, or **End** (`StopCircle` icon) to conclude the schedule today.
   - **Paused**: Click **Resume** (`Play` icon) to restart the schedule without losing past history.
   - **Ended**: Permanently delete old schedules with a choice between **Delete everything** (wipes all past and future history) or **Delete only future tasks** (preserves your past completion/failure history in Insights).

---

### Step 7: Using the Tasks, Calendar & Insights Views
Use the top navigation buttons in the Sidebar to switch perspectives:
- **Tasks View**:
  - Filter by `Open`, `Today`, `Overdue`, `Upcoming` (next 7 days), `Failed`, `Done`, or `All`.
  - Sort by `Priority`, `Date Completed`, or `Date Scheduled` (`Ascending` or `Descending`). Your filter and sort choices are saved automatically.
- **Calendar View**:
  - Browse months using the `<` and `>` arrows.
  - Each day cell displays up to 4 status indicators: **Green Checkmark** (Completed), **Red X** (Failed), or **Colored Dot** (Open task priority: Red = High, Amber = Medium, Cyan = Low).
  - Click any date on the calendar to inspect its tasks in the right-hand panel or click **`+ Add task for day`** to schedule a task directly on that date.
- **Insights View**:
  - View your **Task Completions Heatmap** across the past year (`Current`) or filter by a specific calendar year using the top-right dropdown.
  - Hover over any square in the heatmap to see the exact completion count and date.
  - Track your **Active Days**, **Current Streak**, **Max Streak**, **Completion Rate %**, **Fail Rate %**, and **Overdue** count in real time.

---

### Step 8: Archiving, Undo & Data Recovery
- **Archive a Page**: While on any page in Workspace View, click **`Archive Page`** in the top bar (or press `Ctrl+K` → `/archive-page`). To view or restore archived pages, open **Settings → Open Archive** (or press `Ctrl+K` → `/archived-pages`) and choose whether to restore the page to an existing section, a new section, or the top-level root.
- **Undo (`Ctrl+Z`)**: Press `Ctrl+Z` (when not typing in a text box) or click the **`Undo`** button in the top bar to step backward through up to **30 workspace snapshots**.
- **Quick Recovery Modal**: Click **`Recover`** at the bottom of the Sidebar to inspect your undo stack or restore recently deleted blocks, pages, and sections.
- **30-Day Recycle Bin**: Open **Settings → Open Bin** to restore or permanently purge deleted pages and sections within 30 days of deletion.

---

## ⌨️ Keyboard Shortcuts

| Shortcut / Interaction | Action |
| :--- | :--- |
| **`Ctrl + K`** / **`Cmd + K`** | Open / close the **Command Palette** |
| **`Ctrl + Z`** / **`Cmd + Z`** | **Global Undo** (when focus is outside text inputs) |
| **`Escape`** | Close the active Modal, Command Palette, Context Menu, or Task Detail Panel |
| **`Double-Click`** *(Sidebar item)* | Inline rename a **Section** or **Page** |
| **`Right-Click`** *(Any Block)* | Open the **Stones Context Menu** (Inspect, Move, Duplicate, Cut, Archive, Delete) |
| **`Shift + Mouse Wheel`** *(Image Block)* | Smoothly zoom in and out on an image |
| **`Enter`** *(Single-line Block Title)* | Save and blur the title input |

---

## 🏗️ Architecture & Offline-First Sync

Stones is engineered around an **Optimistic Local-First Architecture**:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         React 19 UI Components                          │
│         (WorkspaceView, TaskListView, CalendarView, InsightsView)       │
└───────────────────┬─────────────────────────────────────▲───────────────┘
                    │ 1. Immediate Action                 │ 5. Reactive Render
                    ▼                                     │
┌─────────────────────────────────────────────────────────────────────────┐
│                        Zustand Store (useAppStore)                      │
│          uiSlice  •  workspaceSlice  •  blockSlice  •  recoverySlice    │
└─────────┬───────────────────────────────────┬───────────────────────────┘
          │ 2. Local Persistence (<1ms)       │ 3. Enqueue Outbox Mutation
          ▼                                   ▼
┌───────────────────────────────┐   ┌─────────────────────────────────────┐
│   Dexie.js (IndexedDB v6)     │   │      IndexedDB Outbox Queue         │
│ workspaces • sections • pages │   │   sync_queue (Deduplicated CRUD)    │
│      blocks • settings        │   │   sync_meta  (Last Sync Cursors)    │
└───────────────▲───────────────┘   └─────────────────┬───────────────────┘
                │                                     │
                │ 4. Hydrate Remote Deltas            │ Push / Pull (LWW)
                └─────────────────┐   ┌───────────────┘
                                  │   ▼
                        ┌─────────────────────────────────┐
                        │     SyncManager (Background)    │
                        │ Exponential Backoff + Conflict  │
                        │   Resolution (updated_at LWW)   │
                        └─────────────────┬───────────────┘
                                          │ HTTPS (RLS by user_id)
                                          ▼
                        ┌─────────────────────────────────┐
                        │         Supabase Cloud          │
                        │   Auth + PostgreSQL Database    │
                        └─────────────────────────────────┘
```

1. **Instant Local Writes**: Every create, edit, reorder, or delete operation updates Zustand and writes to IndexedDB in under a millisecond.
2. **Transactional Outbox Deduplication**: Mutations are recorded in `sync_queue`. Rapid consecutive edits to the same block merge into a single `upsert`; creating and then deleting an item before going online collapses cleanly.
3. **Resilient Background Sync**: `SyncManager` flushes the queue to Supabase on network reconnect (`online` event), tab focus (`visibilitychange`), a 1.5-second typing debounce, and a 60-second heartbeat, using exponential backoff on transient failures.
4. **Installable PWA**: Powered by `vite-plugin-pwa` and Workbox, Stones precaches all application assets so it launches and functions 100% offline on desktop and mobile.

---

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | [React 19](https://react.dev/) + [Vite 8](https://vite.dev/) | Component UI & fast HMR / Rolldown production bundling |
| **Styling** | [Tailwind CSS v4](https://tailwindcss.com/) | Utility classes + custom Neo-Brutalist design system & Dark Mode |
| **State Management** | [Zustand 5](https://zustand-demo.pmnd.rs/) | Modular slice-based global state & optimistic actions |
| **Local Database** | [Dexie.js 4](https://dexie.org/) (IndexedDB) | Client-side relational tables, transactions & outbox queue |
| **Cloud Auth & DB** | [Supabase](https://supabase.com/) | User authentication & Row-Level-Secured PostgreSQL cloud sync |
| **Offline / PWA** | `vite-plugin-pwa` (Workbox) | Service worker generation, asset precaching & runtime API caching |
| **Media & Icons** | `browser-image-compression`, `lucide-react` | Client-side WebWorker image compression & vector iconography |
| **Backend Service** | [Express 5](https://expressjs.com/), `helmet`, `zod` | Health-check service, security headers, CORS & rate-limiting |

---

## 🚀 Getting Started (Local Setup)

### Prerequisites
- **[Node.js](https://nodejs.org/)** v18+ and `npm`
- A **[Supabase](https://supabase.com/)** project (optional for local-only offline mode; required for authentication and multi-device cloud sync)

### 1. Clone the Repository
```bash
git clone https://github.com/your-username/stones.git
cd stones
```

### 2. Frontend Setup
```bash
cd frontend
npm install
```

Create a `.env` file inside `frontend/` (see [`frontend/.env.example`](frontend/.env.example)):
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Start the Vite development server:
```bash
npm run dev
```
Open **`http://localhost:5173`** in your browser.

### 3. Backend Setup (Optional Health Service)
```bash
cd ../backend
npm install
```

Create a `.env` file inside `backend/` (see [`backend/.env.example`](backend/.env.example)):
```env
NODE_ENV=development
PORT=4000
CORS_ORIGIN=http://localhost:5173
```

Start the backend server:
```bash
npm run dev
```
The health check endpoint will be available at **`http://localhost:4000/api/health`**.

### 4. Production Build
To compile the optimized production bundle and PWA service worker:
```bash
cd frontend
npm run build
npm run preview
```

---

## 📂 Project Structure

```text
stones/
├── frontend/
│   ├── public/                  # Static PWA & branding assets
│   ├── src/
│   │   ├── components/
│   │   │   ├── auth/            # Sign In / Sign Up screen
│   │   │   ├── blocks/          # Note, Title, Task, Checklist, Code, Link & Image blocks
│   │   │   ├── layout/          # Collapsible Sidebar & Topbar with global search
│   │   │   ├── modals/          # TaskDetailPanel, RecurringTasks, CommandPalette, RecycleBin, Archive, Settings
│   │   │   ├── sync/            # Live SyncStatusIndicator badge
│   │   │   ├── ui/              # Atomic Neo-Brutalist UI primitives & ContextMenu
│   │   │   └── views/           # WorkspaceView, TaskListView, CalendarView, InsightsView
│   │   ├── contexts/            # Supabase AuthContext & multi-account isolation guard
│   │   ├── db/                  # Dexie IndexedDB schema (stones_workspace_db)
│   │   ├── hooks/               # useSync, useFilteredTasks, useIsBlocked
│   │   ├── lib/                 # Supabase client singleton
│   │   ├── store/               # Zustand store slices (ui, workspace, block, recovery) & helpers
│   │   ├── styles/              # Modular CSS (base, components, responsive utilities)
│   │   ├── sync/                # Transactional syncQueue & bidirectional SyncManager
│   │   └── utils/               # Recurrence engine, date helpers, sanitizers & constants
│   └── vite.config.js           # Vite 8, Tailwind v4, PWA & chunk splitting config
└── backend/
    └── src/                     # Express 5 server, security middleware & /api/health route
```

---

## 📄 License

This project is open-source and available under the **MIT License**.
