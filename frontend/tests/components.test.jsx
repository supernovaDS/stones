import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlockCard } from "../src/components/blocks";
import { ArchivedPagesModal } from "../src/components/modals/ArchivedPagesModal";
import { RecycleBinModal } from "../src/components/modals/RecycleBinModal";
import { RecurringTasksModal } from "../src/components/modals/RecurringTasksModal";
import { TaskDetailPanel } from "../src/components/modals/TaskDetailPanel";
import { UnarchivePageModal } from "../src/components/modals/UnarchivePageModal";
import { SyncStatusIndicator } from "../src/components/sync/SyncStatusIndicator";
import { Checkbox } from "../src/components/ui/Checkbox";
import { ContextMenu } from "../src/components/ui/ContextMenu";
import { CalendarView } from "../src/components/views/CalendarView";
import { clearLocalWorkspaceData } from "../src/db/schema";
import { useAppStore } from "../src/store/useAppStore";
import { formatShortDate, todayIso } from "../src/utils/date";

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
  let container;
  let root;

  beforeEach(async () => {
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
});
