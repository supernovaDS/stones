import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthPage } from "../src/components/auth/AuthPage";
import { BlockCard } from "../src/components/blocks";
import { Sidebar } from "../src/components/layout/Sidebar";
import { ArchivedPagesModal } from "../src/components/modals/ArchivedPagesModal";
import { RecycleBinModal } from "../src/components/modals/RecycleBinModal";
import { RecurringTasksModal } from "../src/components/modals/RecurringTasksModal";
import { SectionsModal } from "../src/components/modals/SectionsModal";
import { SettingsModal } from "../src/components/modals/SettingsModal";
import { TaskDetailPanel } from "../src/components/modals/TaskDetailPanel";
import { TaskModal } from "../src/components/modals/TaskModal";
import { UnarchivePageModal } from "../src/components/modals/UnarchivePageModal";
import { SyncStatusIndicator } from "../src/components/sync/SyncStatusIndicator";
import { Checkbox } from "../src/components/ui/Checkbox";
import { ContextMenu } from "../src/components/ui/ContextMenu";
import { CalendarView } from "../src/components/views/CalendarView";
import { AuthProvider } from "../src/contexts/AuthContext";
import { clearLocalWorkspaceData, db } from "../src/db/schema";
import { normalizeDensity } from "../src/store/storeHelpers";
import { useAppStore } from "../src/store/useAppStore";
import { formatShortDate, todayIso } from "../src/utils/date";
import {
  getNextChecklistSortMode,
  normalizeChecklistSortMode,
  sortChecklistItems
} from "../src/utils/helpers";

function setNativeValue(element, value) {
  const proto =
    element.tagName === "TEXTAREA"
      ? HTMLTextAreaElement.prototype
      : element.tagName === "SELECT"
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) {
    setter.call(element, value);
  } else {
    element.value = value;
  }
}

describe("UI Components & Modals", () => {
  const initialStoreActions = Object.fromEntries(
    Object.entries(useAppStore.getState()).filter(([, val]) => typeof val === "function")
  );
  let container;
  let root;

  beforeEach(async () => {
    useAppStore.setState(initialStoreActions);
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root.unmount();
      });
    }
    container?.remove();
    useAppStore.setState(initialStoreActions);
    useAppStore.getState().resetWorkspaceState();
    vi.restoreAllMocks();
  });

  it("SyncStatusIndicator renders 'Sync error' when phase is 'error' (Finding #24)", async () => {
    await act(async () => {
      root.render(<SyncStatusIndicator status={{ phase: "error", isOnline: true, failedCount: 0 }} onSync={() => {}} />);
    });
    const btn = container.querySelector("button.st-state-btn");
    expect(btn).toBeTruthy();
    expect(btn.getAttribute("data-state")).toBe("error");
    expect(btn.className).toContain("danger");
    expect(container.textContent).toContain("Sync error");
    expect(container.textContent).not.toContain("Synced");

    await act(async () => {
      root.render(<SyncStatusIndicator status={{ phase: "error", isOnline: true, failedCount: 2 }} onSync={() => {}} />);
    });
    expect(container.textContent).toContain("Sync error (2)");
  });

  it("SyncStatusIndicator follows design-system .st-state-btn morphing states (idle -> loading -> done -> idle)", async () => {
    vi.useFakeTimers();
    try {
      let resolveSync;
      const onSync = vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSync = resolve;
          })
      );

      await act(async () => {
        root.render(
          <SyncStatusIndicator
            status={{ phase: "synced", isOnline: true, pendingCount: 0, failedCount: 0 }}
            onSync={onSync}
          />
        );
      });

      const btn = container.querySelector("button");
      expect(btn.className).toContain("nb-button");
      expect(btn.className).toContain("primary");
      expect(btn.className).toContain("st-state-btn");
      expect(btn.getAttribute("data-state")).toBe("idle");
      expect(btn.textContent.trim()).toBe("Sync workspace");

      // Clicking enters loading state with spinner
      await act(async () => {
        btn.click();
      });
      expect(onSync).toHaveBeenCalledTimes(1);
      expect(btn.getAttribute("data-state")).toBe("loading");
      expect(btn.querySelector(".st-spinner")).toBeTruthy();
      expect(btn.textContent).toContain("Syncing...");

      // Resolving sync + minimum loading dwell transitions to done state with checkmark
      await act(async () => {
        resolveSync();
        await Promise.resolve();
        vi.advanceTimersByTime(600);
      });
      expect(btn.getAttribute("data-state")).toBe("done");
      expect(btn.querySelector(".st-check-svg")).toBeTruthy();
      expect(btn.textContent).toContain("Synced");

      // After hold period, returns to idle "Sync workspace"
      await act(async () => {
        vi.advanceTimersByTime(1600);
      });
      expect(btn.getAttribute("data-state")).toBe("idle");
      expect(btn.textContent.trim()).toBe("Sync workspace");
    } finally {
      vi.useRealTimers();
    }
  });

  it("Checkbox uses mutually exclusive dark-mode background classes (Finding #28)", async () => {
    await act(async () => {
      root.render(<Checkbox checked={false} onChange={() => {}} />);
    });
    let box = container.querySelector("label > div");
    expect(box.className).toContain("dark:bg-[#12151a]");
    expect(box.className).not.toContain("dark:bg-[#0a6b42]");

    await act(async () => {
      root.render(<Checkbox checked={true} onChange={() => {}} />);
    });
    box = container.querySelector("label > div");
    expect(box.className).toContain("dark:bg-[#0a6b42]");
    expect(box.className).not.toContain("dark:bg-[#12151a]");
  });

  it("ContextMenu guards setSelectionRange when activeElement is a non-text input like type='date' (Finding #15)", async () => {
    const dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.value = "2026-05-01";
    document.body.appendChild(dateInput);
    dateInput.focus();

    const readTextSpy = vi.fn(async () => "2026-06-01");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: readTextSpy, writeText: vi.fn(async () => {}) }
    });

    useAppStore.setState({
      blocks: [
        {
          id: "blk_ctx",
          pageId: "p1",
          type: "note",
          order: 1,
          content: { text: "Note" },
          metadata: {}
        }
      ],
      contextMenu: { visible: true, x: 20, y: 20, blockId: "blk_ctx" }
    });

    try {
      await act(async () => {
        root.render(<ContextMenu />);
      });
      const pasteBtn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "Paste"
      );
      expect(pasteBtn).toBeTruthy();

      await act(async () => {
        pasteBtn.click();
        await new Promise((r) => setTimeout(r, 10));
      });

      // Must not throw InvalidStateError or invoke readText on non-text input
      expect(readTextSpy).not.toHaveBeenCalled();
    } finally {
      dateInput.remove();
    }
  });

  it("TaskBlock preserves THH:mm on date change and ImageCanvas guards empty e.touches (Findings #27, #28)", async () => {
    const taskBlock = {
      id: "task_dt",
      pageId: "p1",
      type: "task",
      order: 1,
      content: { title: "Timed task", subtasks: [], dependencyIds: [] },
      metadata: {
        priority: "medium",
        completed: false,
        deadline: "2026-05-01T14:30"
      }
    };
    const imgBlock = {
      id: "img_blk",
      pageId: "p1",
      type: "image",
      order: 2,
      content: {
        images: [{ dataUrl: "data:image/png;base64,iVBORw0KGgo=", name: "pic.png", caption: "" }]
      },
      metadata: {}
    };

    useAppStore.setState({ blocks: [taskBlock, imgBlock] });

    await act(async () => {
      root.render(
        <div>
          <BlockCard block={taskBlock} />
          <BlockCard block={imgBlock} />
        </div>
      );
    });

    const dateInput = container.querySelector('input[type="date"]');
    expect(dateInput).toBeTruthy();
    await act(async () => {
      setNativeValue(dateInput, "2026-05-10");
      dateInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const updatedTask = useAppStore.getState().blocks.find((b) => b.id === "task_dt");
    expect(updatedTask.metadata.deadline).toBe("2026-05-10T14:30");

    // Empty touches on touchstart/touchmove should not throw
    const canvas = container.querySelector("img")?.parentElement;
    expect(canvas).toBeTruthy();
    expect(() => {
      const touchStart = new Event("touchstart", { bubbles: true });
      Object.defineProperty(touchStart, "touches", { value: [] });
      canvas.dispatchEvent(touchStart);

      const touchMove = new Event("touchmove", { bubbles: true });
      Object.defineProperty(touchMove, "touches", { value: [] });
      canvas.dispatchEvent(touchMove);
    }).not.toThrow();
  });

  it("UnarchivePageModal guards duplicate submits and syncs selectedSectionId when sections change (Finding #14)", async () => {
    let resolveUnarchive;
    const unarchiveSpy = vi.fn(
      () =>
        new Promise((r) => {
          resolveUnarchive = r;
        })
    );

    useAppStore.setState({
      sections: [{ id: "sec_1", title: "Old Section", order: 1 }],
      unarchiveModalPage: { id: "page_arch", title: "Archived" },
      unarchivePage: unarchiveSpy
    });

    await act(async () => {
      root.render(<UnarchivePageModal />);
    });

    // Update sections while modal is open so selectedSectionId re-syncs to sec_2
    await act(async () => {
      useAppStore.setState({
        sections: [{ id: "sec_2", title: "New Section", order: 1 }]
      });
    });

    const select = container.querySelector("select");
    expect(select.value).toBe("sec_2");

    const form = container.querySelector("form");
    const submitBtn = container.querySelector('button[type="submit"]');

    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(unarchiveSpy).toHaveBeenCalledTimes(1);
    expect(unarchiveSpy).toHaveBeenCalledWith("page_arch", { sectionId: "sec_2" });
    expect(submitBtn.disabled).toBe(true);

    await act(async () => {
      resolveUnarchive();
    });
  });

  it("RecurringTasksModal preserves edits during background blocks updates, clears endDate/deadlineTime, and cleans up on unmount (Findings #12, #29)", async () => {
    const editSpy = vi.fn(async () => {});
    const tpl = {
      id: "tpl_edit",
      type: "recurring_template",
      content: { title: "Original Title", notes: "", subtasks: [] },
      metadata: {
        status: "active",
        priority: "medium",
        recurrence: "daily",
        startDate: "2026-05-01",
        endDate: "2026-06-01",
        deadlineTime: "09:00"
      }
    };

    useAppStore.setState({
      blocks: [tpl],
      editingRepeatedTaskId: "tpl_edit",
      editRepeatedTaskInstance: editSpy
    });

    await act(async () => {
      root.render(<RecurringTasksModal onClose={() => {}} />);
    });

    const titleInput = container.querySelector('input[placeholder*="Work out"]');
    expect(titleInput.value).toBe("Original Title");

    // Edit title, clear endDate and deadlineTime
    await act(async () => {
      setNativeValue(titleInput, "User Typed Title");
      titleInput.dispatchEvent(new Event("input", { bubbles: true }));
      const dateInputs = container.querySelectorAll('input[type="date"]');
      setNativeValue(dateInputs[1], "");
      dateInputs[1].dispatchEvent(new Event("change", { bubbles: true }));
      const timeInput = container.querySelector('input[type="time"]');
      setNativeValue(timeInput, "");
      timeInput.dispatchEvent(new Event("change", { bubbles: true }));
    });

    // Background blocks update should NOT overwrite user edits
    await act(async () => {
      useAppStore.setState({
        blocks: [
          tpl,
          { id: "bg_note", pageId: "p1", type: "note", order: 1, content: { text: "bg" }, metadata: {} }
        ]
      });
    });
    expect(titleInput.value).toBe("User Typed Title");

    const form = container.querySelector("form");
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(editSpy).toHaveBeenCalledTimes(1);
    expect(editSpy.mock.calls[0][0]).toBe("tpl_edit");
    expect(editSpy.mock.calls[0][1].title).toBe("User Typed Title");
    expect(editSpy.mock.calls[0][1].endDate).toBeNull();
    expect(editSpy.mock.calls[0][1].deadlineTime).toBeNull();

    // Unmounting clears editingRepeatedTaskId
    useAppStore.setState({ editingRepeatedTaskId: "tpl_edit" });
    await act(async () => {
      root.unmount();
      root = null;
    });
    expect(useAppStore.getState().editingRepeatedTaskId).toBeNull();
  });

  it("TaskDetailPanel respects outside-click exclusions and disables cycle-forming dependency candidates (Findings #13, #29)", async () => {
    const taskA = {
      id: "task_a",
      pageId: "p1",
      type: "task",
      order: 1,
      content: { title: "Task A", notes: "", subtasks: [], dependencyIds: [] },
      metadata: { priority: "medium", completed: false }
    };
    const taskB = {
      id: "task_b",
      pageId: "p1",
      type: "task",
      order: 2,
      // B already depends on A, so making A depend on B would form a cycle
      content: { title: "Task B", notes: "", subtasks: [], dependencyIds: ["task_a"] },
      metadata: { priority: "medium", completed: false }
    };

    useAppStore.setState({
      pages: [{ id: "p1", title: "Page 1" }],
      blocks: [taskA, taskB],
      selectedTaskId: "task_a"
    });

    const excludedMenu = document.createElement("div");
    excludedMenu.className = "block-context-menu";
    const excludedBackdrop = document.createElement("div");
    excludedBackdrop.className = "modal-backdrop";
    const excludedToaster = document.createElement("div");
    excludedToaster.setAttribute("data-sonner-toaster", "");
    const outsideEl = document.createElement("div");
    document.body.append(excludedMenu, excludedBackdrop, excludedToaster, outsideEl);

    try {
      await act(async () => {
        root.render(<TaskDetailPanel />);
      });

      // Cycle candidate B is marked with Cycle and has disabled checkbox
      expect(container.textContent).toContain("Cycle");
      const depCheckboxes = container.querySelectorAll('section input[type="checkbox"]');
      expect(depCheckboxes[0].disabled).toBe(true);

      // Clicking inside excluded containers does NOT close panel
      for (const el of [excludedMenu, excludedBackdrop, excludedToaster]) {
        await act(async () => {
          el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        });
        expect(useAppStore.getState().selectedTaskId).toBe("task_a");
      }

      // Clicking genuinely outside closes panel
      await act(async () => {
        outsideEl.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      });
      expect(useAppStore.getState().selectedTaskId).toBeUndefined();
    } finally {
      excludedMenu.remove();
      excludedBackdrop.remove();
      excludedToaster.remove();
      outsideEl.remove();
    }
  });

  it("ArchivedPagesModal displays accurate pre-aggregated counts and RecycleBinModal guards NaN days and dead 'section' copy (Findings #29, #31)", async () => {
    useAppStore.setState({
      pages: [
        {
          id: "p_arch",
          title: "Old Project",
          archived: true,
          archivedAt: "2026-04-01T00:00:00.000Z"
        }
      ],
      blocks: [
        { id: "b1", pageId: "p_arch", type: "note", content: {}, metadata: {} },
        { id: "b2", pageId: "p_arch", type: "task", content: {}, metadata: {} },
        { id: "b3", pageId: "p_arch", type: "task", content: {}, metadata: {} }
      ],
      deletedPagesBin: [
        {
          id: "bin_1",
          page: { id: "p_del", title: "Trashed Page" },
          blocks: [],
          deletedAt: "not-a-valid-date"
        }
      ]
    });

    await act(async () => {
      root.render(
        <div>
          <ArchivedPagesModal />
          <RecycleBinModal />
        </div>
      );
    });

    expect(container.textContent).toContain("3 blocks (2 tasks)");
    expect(container.textContent).not.toContain("NaN");
    expect(container.textContent).toContain("Scheduled for cleanup");
    expect(container.textContent).not.toMatch(/\bSection\b/);
  });

  it("RecurringTasksModal shows pause date on Paused tab, sets error on invalid endDate, and CalendarView preserves selectedDay recurring tasks across month switches", async () => {
    const today = todayIso();
    const pausedTpl = {
      id: "tpl_ui_paused",
      type: "recurring_template",
      content: { title: "Paused Yoga", notes: "", subtasks: [] },
      metadata: {
        status: "paused",
        priority: "medium",
        recurrence: "daily",
        startDate: "2026-01-01",
        pausedAt: "2026-04-05",
        pausedRanges: [{ start: "2026-04-05" }]
      }
    };
    const activeTpl = {
      id: "tpl_ui_active",
      type: "recurring_template",
      content: { title: "Daily Standup", notes: "", subtasks: [] },
      metadata: {
        status: "active",
        priority: "high",
        recurrence: "daily",
        startDate: "2026-01-01"
      }
    };

    useAppStore.setState({ blocks: [pausedTpl, activeTpl], pages: [] });

    await act(async () => {
      root.render(
        <div>
          <RecurringTasksModal onClose={() => {}} />
          <CalendarView />
        </div>
      );
    });

    // Switch to Paused tab and verify "Paused <date>" badge is rendered
    const pausedTabBtn = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.trim().toLowerCase().startsWith("paused")
    );
    expect(pausedTabBtn).toBeTruthy();
    await act(async () => {
      pausedTabBtn.click();
    });
    expect(container.textContent).toContain(`Paused ${formatShortDate("2026-04-05")}`);

    // Open Create form, enter earlier endDate than startDate, and confirm setError is used
    const activeTabBtn = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.trim().toLowerCase().startsWith("active")
    );
    await act(async () => {
      activeTabBtn.click();
    });
    const createBtn = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Create New Repeating Task")
    );
    await act(async () => {
      createBtn.click();
    });
    const titleInput = container.querySelector('input[placeholder*="Work out"]');
    const dateInputs = container.querySelectorAll('input[type="date"]');
    await act(async () => {
      setNativeValue(titleInput, "Bad Range");
      titleInput.dispatchEvent(new Event("input", { bubbles: true }));
      setNativeValue(dateInputs[0], "2026-05-10");
      dateInputs[0].dispatchEvent(new Event("change", { bubbles: true }));
      setNativeValue(dateInputs[1], "2026-05-01");
      dateInputs[1].dispatchEvent(new Event("change", { bubbles: true }));
    });
    const form = container.querySelector("form");
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(useAppStore.getState().error).toMatch(/End date cannot be earlier/i);

    // CalendarView: navigate 2 months forward while selectedDay remains today -> Daily Standup still appears in aside
    expect(container.textContent).toContain("Daily Standup");
    const nextMonthBtn = container.querySelector("div.calendar-header button:last-child");
    expect(nextMonthBtn).toBeTruthy();
    await act(async () => {
      nextMonthBtn.click();
      nextMonthBtn.click();
    });
    expect(container.textContent).toContain(formatShortDate(today));
    expect(container.textContent).toContain("Daily Standup");
  });

  it("CalendarView fixes card background exclusivity, deleted-task filtering, priority/time sorting, pagination reset, batched month switching, TaskModal deadline, and TaskDetailPanel Calendar header", async () => {
    const today = todayIso();
    const mkTask = (id, title, { priority = "medium", time = "", completed = false, failed = false, deleted = false } = {}) => ({
      id,
      pageId: "system-calendar",
      type: "task",
      order: 1,
      deleted,
      content: { title, notes: "", subtasks: [], dependencyIds: [] },
      metadata: {
        priority,
        completed,
        failed,
        deadline: time ? `${today}T${time}` : today
      }
    });

    const tDeleted = mkTask("t_del", "Ghost Deleted Task", { priority: "high", deleted: true });
    const tFailed = mkTask("t_fail", "Failed Task", { priority: "high", failed: true });
    const tDone = mkTask("t_done", "Completed Task", { priority: "high", completed: true });
    const tMed = mkTask("t_med", "Open Medium", { priority: "medium" });
    const tHighUntimed = mkTask("t_high_untimed", "Open High Untimed", { priority: "high" });
    const tHighTimed = mkTask("t_high_timed", "Open High Timed", { priority: "high", time: "09:15" });

    useAppStore.setState({
      pages: [],
      blocks: [tDeleted, tFailed, tDone, tMed, tHighUntimed, tHighTimed]
    });

    await act(async () => {
      root.render(<CalendarView />);
    });

    const aside = container.querySelector("aside");
    expect(aside.textContent).not.toContain("Ghost Deleted Task");

    // Page 1 shows open tasks sorted before settled, high before medium, timed before untimed
    const cardsPage1 = [...aside.querySelectorAll("div.bento-card")];
    expect(cardsPage1).toHaveLength(4);
    expect(cardsPage1[0].textContent).toContain("Open High Timed");
    expect(cardsPage1[0].className).toContain("bg-white");
    expect(cardsPage1[1].textContent).toContain("Open High Untimed");
    expect(cardsPage1[2].textContent).toContain("Open Medium");
    expect(cardsPage1[3].textContent).toContain("Completed Task");
    expect(cardsPage1[3].className).toContain("bg-emerald-50/50");
    expect(cardsPage1[3].className).not.toContain("bg-white");

    // Switch to Page 2 for Failed Task and verify exclusive failed styling
    const page2Btn = aside.querySelector('button[aria-label="Page 2"]');
    expect(page2Btn).toBeTruthy();
    await act(async () => {
      page2Btn.click();
    });
    const cardsPage2 = [...aside.querySelectorAll("div.bento-card")];
    expect(cardsPage2).toHaveLength(1);
    expect(cardsPage2[0].textContent).toContain("Failed Task");
    expect(cardsPage2[0].className).toContain("bg-red-50/50");
    expect(cardsPage2[0].className).not.toContain("bg-white");

    // Clear tasks to 0, then add 1 task -> pagination resets cleanly to page 1 without blank view
    await act(async () => {
      useAppStore.setState({ blocks: [] });
    });
    expect(aside.textContent).toContain("No tasks scheduled.");

    await act(async () => {
      useAppStore.setState({ blocks: [mkTask("t_fresh", "Fresh Task", { priority: "low" })] });
    });
    expect(aside.textContent).toContain("Fresh Task");

    // Batched double-click on Next Month advances 2 full months
    const headerTitle = container.querySelector("div.calendar-header h3");
    const now = new Date();
    const month1 = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthPlus2 = new Date(now.getFullYear(), now.getMonth() + 2, 1);
    expect(headerTitle.textContent).toBe(
      month1.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    );

    const nextMonthBtn = container.querySelector('div.calendar-header button[aria-label="Next month"]');
    await act(async () => {
      nextMonthBtn.click();
      nextMonthBtn.click();
    });
    expect(headerTitle.textContent).toBe(
      monthPlus2.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    );

    // Ensure a month with an adjacent-month cell exists, then click it to navigate cursor to its month
    let adjacentCell = container.querySelector("button.calendar-cell.opacity-45");
    if (!adjacentCell) {
      await act(async () => {
        nextMonthBtn.click();
      });
      adjacentCell = container.querySelector("button.calendar-cell.opacity-45");
    }
    expect(adjacentCell).toBeTruthy();
    const prevHeader = headerTitle.textContent;
    await act(async () => {
      adjacentCell.click();
    });
    expect(headerTitle.textContent).not.toBe(prevHeader);

    // TaskModal: preserves date-only deadline without T23:59, and initializes from datetime
    const onSubmitSpy = vi.fn();
    await act(async () => {
      root.render(
        <TaskModal
          key="date-only"
          initialParams={{ deadline: "2026-06-15", pageId: "system-calendar" }}
          onClose={() => {}}
          onSubmit={onSubmitSpy}
        />
      );
    });
    const modalTitleInput = container.querySelector("form input:not([type])") || container.querySelector("form input");
    await act(async () => {
      setNativeValue(modalTitleInput, "Date Only Task");
      modalTitleInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSubmitSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Date Only Task",
        deadline: "2026-06-15",
        pageId: "system-calendar"
      })
    );

    const onSubmitTimedSpy = vi.fn();
    await act(async () => {
      root.render(
        <TaskModal
          key="timed"
          initialParams={{ deadline: "2026-06-15T14:30", pageId: "system-calendar" }}
          onClose={() => {}}
          onSubmit={onSubmitTimedSpy}
        />
      );
    });
    const timedTitleInput = container.querySelector("form input");
    await act(async () => {
      setNativeValue(timedTitleInput, "Timed Task");
      timedTitleInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSubmitTimedSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Timed Task",
        deadline: "2026-06-15T14:30"
      })
    );

    // TaskDetailPanel shows "Calendar" heading and omits "Open Page" for system-calendar tasks
    const calTask = mkTask("t_cal_detail", "Cal Detail");
    useAppStore.setState({ blocks: [calTask], pages: [], selectedTaskId: "t_cal_detail" });
    await act(async () => {
      root.render(<TaskDetailPanel />);
    });
    expect(container.querySelector("aside h3").textContent.trim()).toBe("Calendar");
    expect(container.textContent).not.toContain("Open Page");
  });

  it("ChecklistBlock cycles sort modes (unchecked first -> checked first -> default), preserves original order, persists to DB, and copies in sorted order", async () => {
    // Pure helper checks
    expect(normalizeChecklistSortMode(undefined)).toBe("default");
    expect(normalizeChecklistSortMode("invalid")).toBe("default");
    expect(getNextChecklistSortMode("default")).toBe("unchecked");
    expect(getNextChecklistSortMode("unchecked")).toBe("checked");
    expect(getNextChecklistSortMode("checked")).toBe("default");
    expect(sortChecklistItems(null, "unchecked")).toEqual([]);

    const checklistBlock = {
      id: "chk_sort_1",
      pageId: "p1",
      type: "checklist",
      order: 1,
      content: {
        items: [
          { id: "i1", text: "Done A", completed: true },
          { id: "i2", text: "Open 1", completed: false },
          { id: "i3", text: "Done B", completed: true },
          { id: "i4", text: "Open 2", completed: false }
        ]
      },
      metadata: {}
    };

    useAppStore.setState({ blocks: [checklistBlock] });

    function LiveChecklistHarness() {
      const liveBlock = useAppStore((s) => s.blocks.find((b) => b.id === "chk_sort_1"));
      return liveBlock ? <BlockCard block={liveBlock} /> : null;
    }

    await act(async () => {
      root.render(<LiveChecklistHarness />);
    });

    const getDisplayedTexts = () =>
      [...container.querySelectorAll(".checklist-item-row textarea")].map((el) => el.value);
    const getSortBtn = () => container.querySelector(".checklist-sort-btn");

    // Initial state: default order
    expect(getSortBtn().getAttribute("data-sort-mode")).toBe("default");
    expect(getSortBtn().textContent.trim()).toBe("Sort");
    expect(getDisplayedTexts()).toEqual(["Done A", "Open 1", "Done B", "Open 2"]);

    // Click 1: unchecked items at top (preserving relative order)
    await act(async () => {
      getSortBtn().click();
    });
    expect(getSortBtn().getAttribute("data-sort-mode")).toBe("unchecked");
    expect(getSortBtn().textContent.trim()).toBe("Unchecked");
    expect(getDisplayedTexts()).toEqual(["Open 1", "Open 2", "Done A", "Done B"]);

    // Verify ContextMenu copies in sorted display order
    const writeTextSpy = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: vi.fn(async () => ""), writeText: writeTextSpy }
    });
    useAppStore.setState({
      contextMenu: { visible: true, x: 10, y: 10, blockId: "chk_sort_1" }
    });
    const ctxContainer = document.createElement("div");
    document.body.appendChild(ctxContainer);
    const ctxRoot = createRoot(ctxContainer);
    try {
      await act(async () => {
        ctxRoot.render(<ContextMenu />);
      });
      const copyBtn = [...ctxContainer.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "Copy"
      );
      await act(async () => {
        copyBtn.click();
        await Promise.resolve();
      });
      expect(writeTextSpy).toHaveBeenCalledWith("Open 1\nOpen 2\nDone A\nDone B");
    } finally {
      await act(async () => {
        ctxRoot.unmount();
      });
      ctxContainer.remove();
    }

    // Toggling an unchecked item ("Open 1") while in unchecked-first moves it below unchecked items
    const firstRowCheckbox = container.querySelector('.checklist-item-row input[type="checkbox"]');
    await act(async () => {
      firstRowCheckbox.click();
    });
    expect(getDisplayedTexts()).toEqual(["Open 2", "Done A", "Open 1", "Done B"]);

    // Adding a new item while in unchecked-first keeps it at the bottom & auto-focused while editing
    const addItemBtn = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Item")
    );
    await act(async () => {
      addItemBtn.click();
    });
    expect(getDisplayedTexts()).toEqual(["Open 2", "Done A", "Open 1", "Done B", "New item"]);
    const newItemTextarea = [...container.querySelectorAll(".checklist-item-row textarea")].at(-1);
    expect(document.activeElement).toBe(newItemTextarea);

    // Editing the newly added item keeps it pinned at the bottom until blur/Enter
    await act(async () => {
      setNativeValue(newItemTextarea, "Buy milk");
      newItemTextarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(getDisplayedTexts()).toEqual(["Open 2", "Done A", "Open 1", "Done B", "Buy milk"]);

    // Blurring (or pressing Enter) finalizes the edit and slots it into the sorted unchecked group
    await act(async () => {
      newItemTextarea.blur();
    });
    expect(getDisplayedTexts()).toEqual(["Open 2", "Buy milk", "Done A", "Open 1", "Done B"]);

    // Click 2: checked items at top (preserving relative order)
    await act(async () => {
      getSortBtn().click();
    });
    expect(getSortBtn().getAttribute("data-sort-mode")).toBe("checked");
    expect(getSortBtn().textContent.trim()).toBe("Checked");
    expect(getDisplayedTexts()).toEqual(["Done A", "Open 1", "Done B", "Open 2", "Buy milk"]);

    // Persists sortMode cleanly to IndexedDB after flush
    await useAppStore.getState().flushPendingBlockWrites("chk_sort_1");
    expect((await db.blocks.get("chk_sort_1")).content.sortMode).toBe("checked");

    // Click 3: back to default restores original order (with new item appended at end)
    await act(async () => {
      getSortBtn().click();
    });
    expect(getSortBtn().getAttribute("data-sort-mode")).toBe("default");
    expect(getSortBtn().textContent.trim()).toBe("Sort");
    expect(getDisplayedTexts()).toEqual(["Done A", "Open 1", "Done B", "Open 2", "Buy milk"]);
  });

  it("ContextMenu toggles 'Hide checked items' for checklists, hides checked rows while preserving progress, copies visible items, and persists to DB", async () => {
    const checklistBlock = {
      id: "chk_hide_1",
      pageId: "p1",
      type: "checklist",
      order: 1,
      content: {
        items: [
          { id: "h1", text: "Done A", completed: true },
          { id: "h2", text: "Open 1", completed: false },
          { id: "h3", text: "Done B", completed: true },
          { id: "h4", text: "Open 2", completed: false }
        ],
        sortMode: "default",
        hideChecked: false
      },
      metadata: {}
    };
    const noteBlock = {
      id: "note_hide_check",
      pageId: "p1",
      type: "note",
      order: 2,
      content: { text: "Just a note" },
      metadata: {}
    };

    useAppStore.setState({
      blocks: [checklistBlock, noteBlock],
      contextMenu: { visible: false, x: 0, y: 0, blockId: null }
    });

    function ChecklistAndMenuHarness() {
      const liveBlock = useAppStore((s) => s.blocks.find((b) => b.id === "chk_hide_1"));
      return (
        <div>
          {liveBlock ? <BlockCard block={liveBlock} /> : null}
          <ContextMenu />
        </div>
      );
    }

    await act(async () => {
      root.render(<ChecklistAndMenuHarness />);
    });

    const getDisplayedTexts = () =>
      [...container.querySelectorAll(".checklist-item-row textarea")].map((el) => el.value);

    // Non-checklist block context menu should NOT show Hide checked items
    await act(async () => {
      useAppStore.getState().showContextMenu(10, 10, "note_hide_check");
    });
    expect(container.querySelector(".block-context-menu").textContent).not.toContain(
      "Hide checked items"
    );

    // Checklist context menu shows "Hide checked items"
    await act(async () => {
      useAppStore.getState().showContextMenu(10, 10, "chk_hide_1");
    });
    const hideBtn = [...container.querySelectorAll(".block-context-menu-item")].find(
      (b) => b.textContent.trim() === "Hide checked items"
    );
    expect(hideBtn).toBeTruthy();

    // Clicking "Hide checked items" hides Done A and Done B, keeps 50% progress, shows indicator
    await act(async () => {
      hideBtn.click();
    });
    expect(getDisplayedTexts()).toEqual(["Open 1", "Open 2"]);
    expect(container.textContent).toContain("50%");
    expect(
      container.querySelector('[data-testid="checklist-hidden-indicator"]').textContent.trim()
    ).toBe("2 checked hidden");

    // Persists hideChecked cleanly to Dexie
    await useAppStore.getState().flushPendingBlockWrites("chk_hide_1");
    expect((await db.blocks.get("chk_hide_1")).content.hideChecked).toBe(true);

    // Copy from context menu copies only visible unchecked items when checked are hidden
    const writeTextSpy = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: vi.fn(async () => ""), writeText: writeTextSpy }
    });
    await act(async () => {
      useAppStore.getState().showContextMenu(10, 10, "chk_hide_1");
    });
    const copyBtn = [...container.querySelectorAll(".block-context-menu-item")].find(
      (b) => b.textContent.trim() === "Copy"
    );
    await act(async () => {
      copyBtn.click();
      await Promise.resolve();
    });
    expect(writeTextSpy).toHaveBeenCalledWith("Open 1\nOpen 2");

    // Checking an unchecked item immediately hides it and increments hidden count & progress (75%)
    const firstCheckbox = container.querySelector('.checklist-item-row input[type="checkbox"]');
    await act(async () => {
      firstCheckbox.click();
    });
    expect(getDisplayedTexts()).toEqual(["Open 2"]);
    expect(container.textContent).toContain("75%");
    expect(
      container.querySelector('[data-testid="checklist-hidden-indicator"]').textContent.trim()
    ).toBe("3 checked hidden");

    // Context menu now shows "Show checked items" and restores all items when clicked
    await act(async () => {
      useAppStore.getState().showContextMenu(10, 10, "chk_hide_1");
    });
    const showBtn = [...container.querySelectorAll(".block-context-menu-item")].find(
      (b) => b.textContent.trim() === "Show checked items"
    );
    expect(showBtn).toBeTruthy();
    await act(async () => {
      showBtn.click();
    });
    expect(getDisplayedTexts()).toEqual(["Done A", "Open 1", "Done B", "Open 2"]);
    expect(container.querySelector('[data-testid="checklist-hidden-indicator"]')).toBeNull();
  });

  it("NoteBlock toolbar becomes sticky via sentinel IntersectionObserver and preserves scroll on format click", async () => {
    const observers = [];
    const OriginalIO = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class MockIntersectionObserver {
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        this.observed = [];
        this.disconnected = false;
        observers.push(this);
      }
      observe(el) {
        this.observed.push(el);
      }
      disconnect() {
        this.disconnected = true;
      }
    };

    try {
      const noteBlock = {
        id: "note_sticky_1",
        pageId: "p1",
        type: "note",
        order: 1,
        content: { html: "<p>Long note body</p>", text: "Long note body" },
        metadata: {}
      };
      useAppStore.setState({ blocks: [noteBlock] });

      await act(async () => {
        root.render(<BlockCard block={noteBlock} />);
      });

      const toolbar = container.querySelector(".rte-toolbar");
      const sentinel = container.querySelector(".rte-toolbar-sentinel");
      const editor = container.querySelector(".rte-editor");
      expect(toolbar).toBeTruthy();
      expect(sentinel).toBeTruthy();
      expect(toolbar.getAttribute("data-stuck")).toBe("false");
      expect(toolbar.classList.contains("is-stuck")).toBe(false);
      expect(observers.length).toBe(1);
      expect(observers[0].observed).toContain(sentinel);

      // Simulate scrolling past the top of the note block -> toolbar enters stuck floating state
      await act(async () => {
        observers[0].callback([
          { isIntersecting: false, boundingClientRect: { top: -48 } }
        ]);
      });
      expect(toolbar.getAttribute("data-stuck")).toBe("true");
      expect(toolbar.classList.contains("is-stuck")).toBe(true);

      // Clicking Bold while scrolled focuses editor with preventScroll: true so page doesn't jump
      const focusSpy = vi.spyOn(editor, "focus");
      const boldBtn = container.querySelector('.rte-toolbar button[title="Bold"]');
      await act(async () => {
        boldBtn.click();
      });
      expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });

      // Simulate scrolling back up -> toolbar returns smoothly to resting state
      await act(async () => {
        observers[0].callback([
          { isIntersecting: true, boundingClientRect: { top: 40 } }
        ]);
      });
      expect(toolbar.getAttribute("data-stuck")).toBe("false");
      expect(toolbar.classList.contains("is-stuck")).toBe(false);
    } finally {
      globalThis.IntersectionObserver = OriginalIO;
    }
  });

  it("SettingsModal toggles Comfortable and Compact density and persists to localStorage and Dexie", async () => {
    expect(normalizeDensity(undefined)).toBe("comfortable");
    expect(normalizeDensity("invalid")).toBe("comfortable");
    expect(normalizeDensity("compact")).toBe("compact");

    localStorage.removeItem("stones-density");
    useAppStore.setState({ density: "comfortable", pages: [] });

    await act(async () => {
      root.render(
        <AuthProvider>
          <SettingsModal syncStatus={{ phase: "synced", isOnline: true, failedCount: 0 }} />
        </AuthProvider>
      );
    });

    const tablist = container.querySelector('.st-tablist[role="tablist"]');
    const comfortableBtn = container.querySelector('[data-density-option="comfortable"]');
    const compactBtn = container.querySelector('[data-density-option="compact"]');
    expect(tablist).toBeTruthy();
    expect(comfortableBtn).toBeTruthy();
    expect(compactBtn).toBeTruthy();
    expect(comfortableBtn.getAttribute("role")).toBe("tab");
    expect(compactBtn.getAttribute("role")).toBe("tab");
    expect(comfortableBtn.getAttribute("aria-selected")).toBe("true");
    expect(compactBtn.getAttribute("aria-selected")).toBe("false");

    // Switch to Compact
    await act(async () => {
      compactBtn.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(useAppStore.getState().density).toBe("compact");
    expect(localStorage.getItem("stones-density")).toBe("compact");
    expect((await db.settings.get("density"))?.value).toBe("compact");
    expect(compactBtn.getAttribute("aria-selected")).toBe("true");
    expect(comfortableBtn.getAttribute("aria-selected")).toBe("false");

    // Verify initialize() restores saved compact density from Dexie
    await act(async () => {
      useAppStore.setState({ density: "comfortable" });
      await useAppStore.getState().initialize({ skipSeed: true });
    });
    expect(useAppStore.getState().density).toBe("compact");

    // ArrowLeft navigates back to Comfortable
    await act(async () => {
      compactBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(useAppStore.getState().density).toBe("comfortable");
    expect(localStorage.getItem("stones-density")).toBe("comfortable");
    expect((await db.settings.get("density"))?.value).toBe("comfortable");
    expect(comfortableBtn.getAttribute("aria-selected")).toBe("true");
    expect(compactBtn.getAttribute("aria-selected")).toBe("false");
  });

  it("Sidebar shows Pages launcher + only active section pages; SectionsModal switches sections and supports modal-only banner images", async () => {
    const secGeneral = {
      id: "sec_gen",
      workspaceId: "ws_1",
      title: "General",
      order: 1,
      createdAt: "2026-01-01T00:00:00.000Z"
    };
    const secProjects = {
      id: "sec_proj",
      workspaceId: "ws_1",
      title: "Projects",
      order: 2,
      createdAt: "2026-01-02T00:00:00.000Z"
    };
    const pages = [
      {
        id: "p_hack",
        workspaceId: "ws_1",
        sectionId: "sec_gen",
        title: "hackathons",
        createdAt: "2026-01-03T00:00:00.000Z"
      },
      {
        id: "p_stones",
        workspaceId: "ws_1",
        sectionId: "sec_proj",
        title: "stones",
        createdAt: "2026-01-04T00:00:00.000Z"
      },
      {
        id: "p_alpha",
        workspaceId: "ws_1",
        sectionId: "sec_proj",
        title: "alpha",
        createdAt: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "p_root",
        workspaceId: "ws_1",
        sectionId: null,
        title: "Ques",
        createdAt: "2026-01-05T00:00:00.000Z"
      }
    ];

    useAppStore.setState({
      workspaces: [{ id: "ws_1", title: "Personal" }],
      sections: [secGeneral, secProjects],
      pages,
      blocks: [],
      activePageId: "p_hack",
      activeSectionId: "sec_gen",
      sectionsModalOpen: false,
      view: "workspace"
    });

    function SidebarAndModalHarness() {
      const open = useAppStore((s) => s.sectionsModalOpen);
      return (
        <div>
          <Sidebar isOpen={true} onClose={() => {}} isHiddenDesktop={false} />
          {open ? <SectionsModal /> : null}
        </div>
      );
    }

    await act(async () => {
      root.render(<SidebarAndModalHarness />);
    });

    const aside = container.querySelector("aside");
    // Sidebar displays Tasks/Calendar/Insights (no redundant Workspace button) + Pages + ONLY active section pages
    expect(aside.querySelector("nav").textContent).not.toContain("Workspace");
    expect(aside.querySelector("nav").textContent).toContain("Tasks");
    expect(aside.querySelector("nav").textContent).toContain("Calendar");
    expect(aside.querySelector("nav").textContent).toContain("Insights");
    expect(aside.textContent).toContain("Pages");
    expect(aside.textContent).toContain("General");
    expect(aside.textContent).toContain("hackathons");
    expect(aside.textContent).not.toContain("stones");
    expect(aside.textContent).not.toContain("Ques");

    // Clicking Pages opens full-workspace Sections panel with Default always first
    const pagesBtn = container.querySelector('[data-testid="sidebar-pages-btn"]');
    await act(async () => {
      pagesBtn.click();
    });
    expect(useAppStore.getState().sectionsModalOpen).toBe(true);
    expect(container.querySelector(".sections-workspace-panel")).toBeTruthy();
    expect(container.querySelector(".modal-backdrop")).toBeNull();
    const getCardIds = () =>
      [...container.querySelectorAll("[data-section-card]")].map((el) =>
        el.getAttribute("data-section-card")
      );
    expect(getCardIds()).toEqual(["__unsectioned__", "sec_gen", "sec_proj"]);
    expect(container.querySelector('[data-section-card="__unsectioned__"]').textContent).toContain(
      "Default"
    );

    // Upload a banner image for Projects section via store action -> shows ONLY in SectionsModal, never in Sidebar
    const tinyPng = new File([new Uint8Array([137, 80, 78, 71])], "banner.png", {
      type: "image/png"
    });
    await act(async () => {
      const ok = await useAppStore.getState().setSectionBanner("sec_proj", tinyPng);
      expect(ok).toBe(true);
    });

    const projCard = container.querySelector('[data-section-card="sec_proj"]');
    expect(projCard.getAttribute("data-has-banner")).toBe("true");
    expect(projCard.querySelector("img.section-tile-banner-img")).toBeTruthy();
    expect(aside.querySelector("img.section-tile-banner-img")).toBeNull();
    expect((await db.blocks.get("section_banner_sec_proj"))?.type).toBe("section_banner");

    // Card shows a single settings gear button with Pin, Banner, Rename, Delete items
    const settingsBtn = projCard.querySelector('[data-section-settings-btn="sec_proj"]');
    expect(settingsBtn).toBeTruthy();
    expect(projCard.querySelectorAll(".section-tile-action-btn")).toHaveLength(1);
    await act(async () => {
      settingsBtn.click();
    });
    const menuItems = [...projCard.querySelectorAll('[role="menuitem"]')].map((el) =>
      el.textContent.trim()
    );
    expect(menuItems).toEqual([
      "Pin section",
      "Change banner",
      "Remove banner",
      "Rename section",
      "Delete section"
    ]);

    // Pinning Projects moves it right after Default (ahead of unpinned General)
    const pinMenuItem = [...projCard.querySelectorAll('[role="menuitem"]')].find(
      (el) => el.textContent.trim() === "Pin section"
    );
    await act(async () => {
      pinMenuItem.click();
      await new Promise((r) => setTimeout(r, 15));
    });
    expect(getCardIds()).toEqual(["__unsectioned__", "sec_proj", "sec_gen"]);
    expect(
      container.querySelector('[data-section-card="sec_proj"]').getAttribute("data-pinned")
    ).toBe("true");
    expect((await db.blocks.get("section_pin_sec_proj"))?.type).toBe("section_pin");

    // Clicking Projects section card opens Projects, closes modal, and updates Sidebar to show ONLY Projects pages
    await act(async () => {
      container.querySelector('[data-section-card="sec_proj"]').click();
    });
    expect(useAppStore.getState().sectionsModalOpen).toBe(false);
    expect(useAppStore.getState().activeSectionId).toBe("sec_proj");
    expect(useAppStore.getState().activePageId).toBe("p_stones");
    expect(aside.textContent).toContain("Projects");
    expect(aside.textContent).toContain("stones");
    expect(aside.textContent).toContain("alpha");
    expect(aside.textContent).not.toContain("hackathons");

    // Sidebar pages start newest-first and show a single Settings gear trigger per page
    const getSidebarPageIds = () =>
      [...aside.querySelectorAll("[data-page-item]")].map((el) =>
        el.getAttribute("data-page-item")
      );
    expect(getSidebarPageIds()).toEqual(["p_stones", "p_alpha"]);
    const alphaRow = aside.querySelector('[data-page-item="p_alpha"]');
    expect(alphaRow.querySelectorAll("button")).toHaveLength(2); // main nav button + 1 settings button
    const pageMenuTrigger = alphaRow.querySelector('[data-page-menu-trigger="p_alpha"]');
    expect(pageMenuTrigger).toBeTruthy();

    // Opening page settings menu renders portal dropdown with Pin, Rename, Archive, Delete
    await act(async () => {
      pageMenuTrigger.click();
    });
    const pageMenu = document.body.querySelector('[data-page-menu-popover="p_alpha"]');
    expect(pageMenu).toBeTruthy();
    const pageMenuItems = [...pageMenu.querySelectorAll('[role="menuitem"]')].map((el) =>
      el.textContent.trim()
    );
    expect(pageMenuItems).toEqual(["Pin page", "Rename page", "Archive page", "Delete page"]);

    // Pinning alpha moves it to the top of the Projects section and persists page_pin block
    const pinPageBtn = [...pageMenu.querySelectorAll('[role="menuitem"]')].find(
      (el) => el.textContent.trim() === "Pin page"
    );
    await act(async () => {
      pinPageBtn.click();
      await new Promise((r) => setTimeout(r, 15));
    });
    expect(getSidebarPageIds()).toEqual(["p_alpha", "p_stones"]);
    expect(
      aside.querySelector('[data-page-item="p_alpha"]').getAttribute("data-pinned")
    ).toBe("true");
    expect((await db.blocks.get("page_pin_p_alpha"))?.type).toBe("page_pin");

    // Unpinning alpha via menu restores newest-first ordering and removes page_pin block
    await act(async () => {
      aside.querySelector('[data-page-menu-trigger="p_alpha"]').click();
    });
    const unpinPageBtn = [
      ...document.body.querySelectorAll('[data-page-menu-popover="p_alpha"] [role="menuitem"]')
    ].find((el) => el.textContent.trim() === "Unpin page");
    expect(unpinPageBtn).toBeTruthy();
    await act(async () => {
      unpinPageBtn.click();
      await new Promise((r) => setTimeout(r, 15));
    });
    expect(getSidebarPageIds()).toEqual(["p_stones", "p_alpha"]);
    expect(
      aside.querySelector('[data-page-item="p_alpha"]').getAttribute("data-pinned")
    ).toBe("false");
    expect(await db.blocks.get("page_pin_p_alpha")).toBeUndefined();

    // Removing the banner and unpinning section clear their blocks from DB
    await act(async () => {
      await useAppStore.getState().removeSectionBanner("sec_proj");
      await useAppStore.getState().togglePinSection("sec_proj");
    });
    expect(await db.blocks.get("section_banner_sec_proj")).toBeUndefined();
    expect(await db.blocks.get("section_pin_sec_proj")).toBeUndefined();
  });

  it("ImageBlock falls back to file name when caption is empty string, and forms render accessible inline error states & legal links", async () => {
    // 1. ImageBlock alt fallback when caption is ""
    const imgBlock = {
      id: "img_alt_test",
      pageId: "p1",
      type: "image",
      order: 1,
      content: {
        images: [{ dataUrl: "data:image/png;base64,iVBORw0KGgo=", name: "sprint-board.png", caption: "" }]
      },
      metadata: {}
    };
    useAppStore.setState({ blocks: [imgBlock] });
    await act(async () => {
      root.render(<BlockCard block={imgBlock} />);
    });
    const renderedImg = container.querySelector("img");
    expect(renderedImg?.getAttribute("alt")).toBe("sprint-board.png");

    // 2. TaskModal shows inline aria-invalid errors on empty submission and clears them on typing
    const onSubmitTask = vi.fn();
    await act(async () => {
      root.render(<TaskModal initialParams={{}} onClose={() => {}} onSubmit={onSubmitTask} />);
    });
    await act(async () => {
      container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSubmitTask).not.toHaveBeenCalled();
    const taskTitleInput = container.querySelector("#task-modal-title");
    const taskDeadlineInput = container.querySelector("#task-modal-deadline");
    expect(taskTitleInput?.getAttribute("aria-invalid")).toBe("true");
    expect(taskDeadlineInput?.getAttribute("aria-invalid")).toBe("true");
    expect(container.querySelector("#task-modal-title-error")?.textContent).toContain("task title");
    expect(container.querySelector("#task-modal-deadline-error")?.textContent).toContain("deadline");

    await act(async () => {
      setNativeValue(taskTitleInput, "Ship polish");
      taskTitleInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(taskTitleInput?.getAttribute("aria-invalid")).toBe("false");

    // 3. AuthPage renders inline field errors, aria-hidden Google SVG, and legal/support links
    await act(async () => {
      root.render(
        <AuthProvider>
          <AuthPage />
        </AuthProvider>
      );
    });
    const googleSvg = container.querySelector("button svg");
    expect(googleSvg?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector('a[href="/privacy.html"]')).toBeTruthy();
    expect(container.querySelector('a[href="/terms.html"]')).toBeTruthy();

    await act(async () => {
      container.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(container.querySelector("#auth-email")?.getAttribute("aria-invalid")).toBe("true");
    expect(container.querySelector("#auth-password")?.getAttribute("aria-invalid")).toBe("true");
    expect(container.querySelector("#auth-email-error")).toBeTruthy();
    expect(container.querySelector("#auth-password-error")).toBeTruthy();

    // 4. SettingsModal surfaces About & Legal links
    await act(async () => {
      root.render(
        <AuthProvider>
          <SettingsModal syncStatus={{ phase: "synced", isOnline: true }} />
        </AuthProvider>
      );
    });
    expect(container.querySelector('a[href="/privacy.html"]')).toBeTruthy();
    expect(container.querySelector('a[href="/terms.html"]')).toBeTruthy();
    expect(container.querySelector('a[href="https://supernovads.github.io/stones/"]')).toBeTruthy();
  });
});
