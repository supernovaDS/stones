import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlockCard } from "../src/components/blocks";
import { ArchivedPagesModal } from "../src/components/modals/ArchivedPagesModal";
import { RecycleBinModal } from "../src/components/modals/RecycleBinModal";
import { RecurringTasksModal } from "../src/components/modals/RecurringTasksModal";
import { TaskDetailPanel } from "../src/components/modals/TaskDetailPanel";
import { TaskModal } from "../src/components/modals/TaskModal";
import { UnarchivePageModal } from "../src/components/modals/UnarchivePageModal";
import { SyncStatusIndicator } from "../src/components/sync/SyncStatusIndicator";
import { Checkbox } from "../src/components/ui/Checkbox";
import { ContextMenu } from "../src/components/ui/ContextMenu";
import { CalendarView } from "../src/components/views/CalendarView";
import { clearLocalWorkspaceData } from "../src/db/schema";
import { useAppStore } from "../src/store/useAppStore";
import { formatShortDate, todayIso } from "../src/utils/date";
import { addDaysIso, getWeekDays } from "../src/utils/helpers";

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
    localStorage.removeItem("stones-calendar-view");
    useAppStore.setState(initialStoreActions);
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    localStorage.removeItem("stones-calendar-view");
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
    expect(container.textContent).toContain("Sync error");
    expect(container.textContent).not.toContain("Synced");

    await act(async () => {
      root.render(<SyncStatusIndicator status={{ phase: "error", isOnline: true, failedCount: 2 }} onSync={() => {}} />);
    });
    expect(container.textContent).toContain("Sync error (2)");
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

  it("RecurringTasksModal renders tab counts, stats, weekday chips, Next preview, Restart/Duplicate/Delete, and TaskDetailPanel Skip/Reschedule", async () => {
    const today = todayIso();
    const dAgo = (n) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };

    const addSpy = vi.fn(async () => {});
    const restartSpy = vi.fn(async () => {});
    const dupSpy = vi.fn(async () => {});
    const skipSpy = vi.fn(async () => {});
    const reschedSpy = vi.fn(async () => {});

    const activeTpl = {
      id: "tpl_feat_active",
      type: "recurring_template",
      content: { title: "Read Book", notes: "", subtasks: [] },
      metadata: {
        status: "active",
        priority: "medium",
        recurrence: "daily",
        startDate: dAgo(3)
      }
    };
    const pausedTpl = {
      id: "tpl_feat_paused",
      type: "recurring_template",
      content: { title: "Paused Swim", notes: "", subtasks: [] },
      metadata: {
        status: "paused",
        priority: "low",
        recurrence: "daily",
        startDate: dAgo(5),
        pausedAt: dAgo(2),
        pausedRanges: [{ start: dAgo(2) }]
      }
    };
    const endedTpl = {
      id: "tpl_feat_ended",
      type: "recurring_template",
      content: { title: "Old Sprint", notes: "", subtasks: [] },
      metadata: {
        status: "ended",
        priority: "high",
        recurrence: "daily",
        startDate: dAgo(10),
        endDate: dAgo(1)
      }
    };
    const doneYesterday = {
      id: `repeat_done_tpl_feat_active_${dAgo(1)}`,
      type: "completed_repeat",
      content: { templateId: "tpl_feat_active" },
      metadata: { completedDate: dAgo(1), completedAt: `${dAgo(1)}T09:00:00.000Z` }
    };

    useAppStore.setState({
      blocks: [activeTpl, pausedTpl, endedTpl, doneYesterday],
      selectedTaskId: `virtual_tpl_feat_active_${today}`,
      addRepeatedTask: addSpy,
      restartRepeatedTask: restartSpy,
      duplicateRepeatedTask: dupSpy,
      skipRepeatedTaskInstance: skipSpy,
      updateVirtualTaskInstance: reschedSpy
    });

    await act(async () => {
      root.render(
        <div>
          <RecurringTasksModal onClose={() => {}} />
          <TaskDetailPanel />
        </div>
      );
    });

    // Tab counts & stats
    expect(container.textContent).toContain("active (1)");
    expect(container.textContent).toContain("paused (1)");
    expect(container.textContent).toContain("ended (1)");
    expect(container.textContent).toContain("1d streak");
    expect(container.textContent).toContain("1 done");

    // Duplicate on Active tab & verify split-edit checkbox appears when editing a template with startDate < today
    const dupBtn = container.querySelector('button[title="Duplicate schedule"]');
    expect(dupBtn).toBeTruthy();
    await act(async () => {
      dupBtn.click();
    });
    expect(dupSpy).toHaveBeenCalledWith("tpl_feat_active");

    const editBtn = container.querySelector('button[title="Edit template"]');
    expect(editBtn).toBeTruthy();
    await act(async () => {
      editBtn.click();
    });
    expect(container.textContent).toContain("Apply changes to future occurrences only");
    await act(async () => {
      [...container.querySelectorAll("button")].find((b) => b.textContent.includes("Back")).click();
    });

    // Delete button directly on Paused tab
    const pausedTab = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.trim().toLowerCase().startsWith("paused")
    );
    await act(async () => {
      pausedTab.click();
    });
    expect(container.querySelector('button[title="Delete schedule"]')).toBeTruthy();

    // Restart on Ended tab
    const endedTab = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.trim().toLowerCase().startsWith("ended")
    );
    await act(async () => {
      endedTab.click();
    });
    const restartBtn = container.querySelector('button[title="Restart schedule"]');
    expect(restartBtn).toBeTruthy();
    await act(async () => {
      restartBtn.click();
    });
    expect(restartSpy).toHaveBeenCalledWith("tpl_feat_ended");

    // TaskDetailPanel Skip & Notes/Date editable for virtual task
    const skipBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Skip"
    );
    expect(skipBtn).toBeTruthy();
    await act(async () => {
      skipBtn.click();
    });
    expect(skipSpy).toHaveBeenCalledWith("tpl_feat_active", today);

    const panelDateInput = container.querySelector('input[aria-label="Occurrence Date / Time"]');
    expect(panelDateInput).toBeTruthy();
    expect(panelDateInput.disabled).toBe(false);

    // Create weekly Mon/Wed/Fri schedule & inspect Next occurrences preview
    const activeTab = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.trim().toLowerCase().startsWith("active")
    );
    await act(async () => {
      activeTab.click();
    });
    await act(async () => {
      [...container.querySelectorAll("button")]
        .find((b) => b.textContent.includes("Create New Repeating Task"))
        .click();
    });

    const titleInput = container.querySelector('input[placeholder*="Work out"]');
    const scheduleSelect = container.querySelectorAll("select")[1];
    await act(async () => {
      setNativeValue(titleInput, "MWF Workout");
      titleInput.dispatchEvent(new Event("input", { bubbles: true }));
      setNativeValue(scheduleSelect, "weekly");
      scheduleSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("Next occurrences");

    await act(async () => {
      container.querySelector('button[aria-label="Monday"]').click();
      container.querySelector('button[aria-label="Wednesday"]').click();
      container.querySelector('button[aria-label="Friday"]').click();
    });
    expect(container.querySelector('button[aria-label="Monday"]').getAttribute("aria-pressed")).toBe(
      "true"
    );

    const form = container.querySelector("form");
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(addSpy.mock.calls[0][0].daysOfWeek).toEqual([1, 3, 5]);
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

  it("CalendarView supports Today jump, Month/Year picker, Week view, Filters & legend, Inline Quick-Add, quick actions, Drag-and-Drop, Keyboard nav, and Unscheduled Drawer (#1,#2,#3,#4,#5,#7,#9)", async () => {
    const today = todayIso();
    const tomorrow = addDaysIso(today, 1);
    const yesterday = addDaysIso(today, -1);
    const weekDates = getWeekDays(today).map((d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    });
    const otherDayInMonthOrWeek = weekDates.find((d) => d !== today && d !== tomorrow) || tomorrow;

    const makeDT = () => {
      const store = {};
      return {
        effectAllowed: "all",
        dropEffect: "move",
        setData: (k, v) => {
          store[k] = String(v);
        },
        getData: (k) => store[k] || ""
      };
    };

    const dragAndDrop = async (sourceEl, targetEl) => {
      const dt = makeDT();
      await act(async () => {
        const dragStart = new Event("dragstart", { bubbles: true });
        Object.defineProperty(dragStart, "dataTransfer", { value: dt });
        sourceEl.dispatchEvent(dragStart);

        const dragOver = new Event("dragover", { bubbles: true, cancelable: true });
        Object.defineProperty(dragOver, "dataTransfer", { value: dt });
        targetEl.dispatchEvent(dragOver);

        const drop = new Event("drop", { bubbles: true, cancelable: true });
        Object.defineProperty(drop, "dataTransfer", { value: dt });
        targetEl.dispatchEvent(drop);

        sourceEl.dispatchEvent(new Event("dragend", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 20));
      });
    };

    const pageWork = { id: "p_work", title: "Work Hub", archived: false };
    const timedTodayTask = {
      id: "task_timed",
      pageId: "p_work",
      type: "task",
      order: 1,
      content: { title: "Morning Sync", notes: "", subtasks: [], dependencyIds: [] },
      metadata: {
        priority: "high",
        completed: false,
        failed: false,
        deadline: `${today}T09:30`
      }
    };
    const overdueTask = {
      id: "task_overdue",
      pageId: "system-calendar",
      type: "task",
      order: 2,
      content: { title: "Overdue Bill", notes: "", subtasks: [], dependencyIds: [] },
      metadata: {
        priority: "medium",
        completed: false,
        failed: false,
        deadline: yesterday
      }
    };
    const completedTodayTask = {
      id: "task_done",
      pageId: "system-calendar",
      type: "task",
      order: 3,
      content: { title: "Done Chore", notes: "", subtasks: [], dependencyIds: [] },
      metadata: {
        priority: "low",
        completed: true,
        failed: false,
        deadline: today
      }
    };
    const undatedTask = {
      id: "task_undated",
      pageId: "p_work",
      type: "task",
      order: 4,
      content: { title: "Backlog Cleanup", notes: "", subtasks: [], dependencyIds: [] },
      metadata: {
        priority: "high",
        completed: false,
        failed: false
      }
    };
    const recurringTpl = {
      id: "tpl_cal_repeat",
      type: "recurring_template",
      content: { title: "Evening Stretch", notes: "", subtasks: [] },
      metadata: {
        status: "active",
        priority: "medium",
        recurrence: "daily",
        startDate: yesterday,
        deadlineTime: "18:00"
      }
    };

    const openTaskModalSpy = vi.fn();
    useAppStore.setState({
      pages: [pageWork],
      blocks: [timedTodayTask, overdueTask, completedTodayTask, undatedTask, recurringTpl],
      openTaskModal: openTaskModalSpy
    });

    await act(async () => {
      root.render(<CalendarView />);
    });

    // #1 Today button & Month/Year picker
    const todayBtn = [...container.querySelectorAll("div.calendar-header button")].find(
      (b) => b.textContent.trim() === "Today"
    );
    expect(todayBtn).toBeTruthy();
    expect(todayBtn.disabled).toBe(true);

    const pickerTrigger = container.querySelector('div.calendar-header button[aria-haspopup="dialog"]');
    await act(async () => {
      pickerTrigger.click();
    });
    const prevYearBtn = container.querySelector('button[aria-label="Previous year"]');
    await act(async () => {
      prevYearBtn.click();
    });
    const julBtn = [...container.querySelectorAll('div[role="dialog"] button')].find(
      (b) => b.textContent.trim() === "Jul"
    );
    await act(async () => {
      julBtn.click();
    });
    expect(container.querySelector("div.calendar-header h3").textContent).toContain("July");
    expect(todayBtn.disabled).toBe(false);

    await act(async () => {
      todayBtn.click();
    });
    const now = new Date();
    expect(container.querySelector("div.calendar-header h3").textContent).toBe(
      now.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    );
    expect(todayBtn.disabled).toBe(true);

    // #4 Filters & Legend
    expect(container.querySelector('section[aria-label="Calendar filters and legend"]').textContent).toContain("High");
    const statusSelect = container.querySelector('select[aria-label="Filter by status"]');
    const sourceSelect = container.querySelector('select[aria-label="Filter by source"]');

    await act(async () => {
      setNativeValue(statusSelect, "completed");
      statusSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const aside = container.querySelector("aside");
    expect(aside.textContent).toContain("Done Chore");
    expect(aside.textContent).not.toContain("Morning Sync");

    await act(async () => {
      setNativeValue(statusSelect, "all");
      statusSelect.dispatchEvent(new Event("change", { bubbles: true }));
      setNativeValue(sourceSelect, "repeating");
      sourceSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(aside.textContent).toContain("Evening Stretch (Repeating)");
    expect(aside.textContent).not.toContain("Morning Sync");

    await act(async () => {
      setNativeValue(sourceSelect, "page:p_work");
      sourceSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(aside.textContent).toContain("Morning Sync");
    expect(aside.textContent).not.toContain("Evening Stretch");

    const clearFilterBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Clear"
    );
    await act(async () => {
      clearFilterBtn.click();
    });
    expect(aside.textContent).toContain("Morning Sync");
    expect(aside.textContent).toContain("Evening Stretch");

    // #9 Unscheduled Tasks Drawer + #3 Drag from Drawer
    const drawerToggle = container.querySelector('section[aria-label="Unscheduled tasks"] button[aria-expanded]');
    expect(drawerToggle).toBeTruthy();
    expect(drawerToggle.textContent).toContain("1");
    await act(async () => {
      drawerToggle.click();
    });
    expect(container.querySelector('section[aria-label="Unscheduled tasks"]').textContent).toContain("Backlog Cleanup");

    const scheduleForTodayBtn = [...container.querySelectorAll('section[aria-label="Unscheduled tasks"] button')].find(
      (b) => b.textContent.includes("Schedule for")
    );
    await act(async () => {
      scheduleForTodayBtn.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(useAppStore.getState().blocks.find((b) => b.id === "task_undated").metadata.deadline).toBe(today);
    expect(aside.textContent).toContain("Backlog Cleanup");

    // #3 Drag-and-Drop regular timed task & virtual recurring task across days
    const targetDayCell = container.querySelector(`button.calendar-cell[data-date="${otherDayInMonthOrWeek}"]`);
    expect(targetDayCell).toBeTruthy();
    const timedCard = [...aside.querySelectorAll("div.bento-card")].find((el) =>
      el.textContent.includes("Morning Sync")
    );
    await dragAndDrop(timedCard, targetDayCell);
    expect(useAppStore.getState().blocks.find((b) => b.id === "task_timed").metadata.deadline).toBe(
      `${otherDayInMonthOrWeek}T09:30`
    );

    const repeatCard = [...aside.querySelectorAll("div.bento-card")].find((el) =>
      el.textContent.includes("Evening Stretch")
    );
    await dragAndDrop(repeatCard, targetDayCell);
    await vi.waitFor(() => {
      const reschedInst = useAppStore
        .getState()
        .blocks.find((b) => b.id === `instance_tpl_cal_repeat_${today}`);
      expect(reschedInst?.content?.rescheduledTo).toBe(`${otherDayInMonthOrWeek}T18:00`);
    });

    // #5 Inline Quick-Add, Move to tomorrow, Delete, and Repeating shortcut
    const quickInput = aside.querySelector('input[aria-label="Quick add task"]');
    const quickForm = quickInput.closest("form");
    await act(async () => {
      setNativeValue(quickInput, "Inline Quick Task");
      quickInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      quickForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 30));
    });
    const quickBlock = useAppStore
      .getState()
      .blocks.find((b) => b.content?.title === "Inline Quick Task");
    expect(quickBlock?.metadata?.deadline).toBe(today);
    expect(aside.textContent).toContain("Inline Quick Task");

    const quickCard = [...aside.querySelectorAll("div.bento-card")].find((el) =>
      el.textContent.includes("Inline Quick Task")
    );
    await act(async () => {
      quickCard.querySelector('button[aria-label="Move to tomorrow"]').click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(
      useAppStore.getState().blocks.find((b) => b.id === quickBlock.id)?.metadata?.deadline
    ).toBe(tomorrow);

    // Delete Backlog Cleanup from today
    const backlogCard = [...aside.querySelectorAll("div.bento-card")].find((el) =>
      el.textContent.includes("Backlog Cleanup")
    );
    await act(async () => {
      backlogCard.querySelector('button[aria-label="Delete task"]').click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(useAppStore.getState().blocks.some((b) => b.id === "task_undated")).toBe(false);

    // Clicking Repeating pre-fills selectedDay in RecurringTasksModal
    const repeatCreateBtn = [...aside.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Repeating")
    );
    await act(async () => {
      repeatCreateBtn.click();
    });
    expect(useAppStore.getState().recurringTasksOpen).toBe(true);
    expect(useAppStore.getState().recurringTaskDraft).toEqual({ startDate: today });

    // Mount RecurringTasksModal alongside and verify startDate is pre-filled, then reset recurringTasksOpen
    const modalMount = document.createElement("div");
    document.body.appendChild(modalMount);
    const modalRoot = createRoot(modalMount);
    try {
      await act(async () => {
        modalRoot.render(<RecurringTasksModal onClose={() => useAppStore.getState().setRecurringTasksOpen(false)} />);
      });
      const recStartDateInput = modalMount.querySelector('input[type="date"]');
      expect(modalMount.textContent).toContain("New Recurring Task");
      expect(recStartDateInput.value).toBe(today);
    } finally {
      await act(async () => {
        modalRoot.unmount();
      });
      modalMount.remove();
      useAppStore.setState({ recurringTasksOpen: false });
    }

    // #2 Week View toggle & localStorage persistence
    const weekBtn = [...container.querySelectorAll('div[role="group"] button')].find(
      (b) => b.textContent.trim() === "Week"
    );
    await act(async () => {
      weekBtn.click();
    });
    expect(localStorage.getItem("stones-calendar-view")).toBe("week");
    const weekSection = container.querySelector('section[aria-label="Week view"]');
    expect(weekSection).toBeTruthy();
    expect(weekSection.querySelectorAll("[data-date]")).toHaveLength(7);
    expect(weekSection.textContent).toContain("Morning Sync");
    if (weekDates.includes(tomorrow)) {
      expect(weekSection.textContent).toContain("Inline Quick Task");
    }

    const nextWeekBtn = container.querySelector('div.calendar-header button[aria-label="Next week"]');
    await act(async () => {
      nextWeekBtn.click();
    });
    const nextWeekFirstDate = [...weekSection.querySelectorAll("[data-date]")][0].getAttribute("data-date");
    expect(nextWeekFirstDate).toBe(addDaysIso(weekDates[0], 7));
    if (!weekDates.includes(tomorrow)) {
      expect(weekSection.textContent).toContain("Inline Quick Task");
    }

    // Switch back to Month mode for keyboard nav check
    const monthBtn = [...container.querySelectorAll('div[role="group"] button')].find(
      (b) => b.textContent.trim() === "Month"
    );
    await act(async () => {
      monthBtn.click();
    });

    // #7 Keyboard Navigation + input/modal guard
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "t", bubbles: true }));
    });
    expect(
      container.querySelector(`button.calendar-cell[data-date="${today}"]`).getAttribute("aria-pressed")
    ).toBe("true");

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(
      container
        .querySelector('button.calendar-cell[aria-pressed="true"]')
        ?.getAttribute("data-date")
    ).toBe(tomorrow);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }));
    });
    expect(openTaskModalSpy).toHaveBeenCalledWith({ deadline: tomorrow, pageId: "system-calendar" });

    // Shortcuts ignored while focused inside an <input>
    const callCountBeforeInputKey = openTaskModalSpy.mock.calls.length;
    const inputEl = container.querySelector('input[aria-label="Quick add task"]');
    inputEl.focus();
    await act(async () => {
      inputEl.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }));
    });
    expect(openTaskModalSpy).toHaveBeenCalledTimes(callCountBeforeInputKey);
  });
});
