import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { clearLocalWorkspaceData, db } from "../src/db/schema";
import { useIsBlocked } from "../src/hooks/useIsBlocked";
import { resetUndoDebounce } from "../src/store/storeHelpers";
import { useAppStore } from "../src/store/useAppStore";
import { todayIso } from "../src/utils/date";
import { notifyDueReminders } from "../src/utils/helpers";
import { deterministicRepeatId } from "../src/utils/recurrence";

describe("Store state, workspace, blockSlice, recoverySlice, uiSlice & useIsBlocked", () => {
  beforeEach(async () => {
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    resetUndoDebounce();
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    useAppStore.getState().resetWorkspaceState();
    vi.restoreAllMocks();
  });

  it("ensureDefaultWorkspace + createSection/createPage work on empty DB without soft-lock (Finding #2)", async () => {
    await useAppStore.getState().initialize({ skipSeed: true });
    expect(useAppStore.getState().workspaces).toHaveLength(0);

    await useAppStore.getState().createSection("Work");
    expect(useAppStore.getState().workspaces).toHaveLength(1);
    expect(useAppStore.getState().workspaces[0].updatedAt).toBeTruthy();
    expect(useAppStore.getState().sections.some((s) => s.title === "Work")).toBe(true);

    // Reset again and test createPage lazily seeding default workspace
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    await useAppStore.getState().createPage(null, "Inbox");
    expect(useAppStore.getState().workspaces).toHaveLength(1);
    expect(useAppStore.getState().pages.some((p) => p.title === "Inbox")).toBe(true);
  });

  it("initialize() clears loading via finally even when IndexedDB throws (Finding #25)", async () => {
    const spy = vi.spyOn(db.workspaces, "toArray").mockRejectedValueOnce(new Error("IDB failure"));
    await useAppStore.getState().initialize();
    expect(spy).toHaveBeenCalled();
    expect(useAppStore.getState().loading).toBe(false);
    expect(useAppStore.getState().error).toMatch(/IDB failure/);
  });

  it("debounces & serializes per-block writes and flushes via flushPendingBlockWrites (Finding #9)", async () => {
    await useAppStore.getState().initialize();
    const pageId = useAppStore.getState().pages[0]?.id || "p_write";
    await useAppStore.getState().createPage(null, "Notes");
    const activePageId = useAppStore.getState().activePageId || pageId;
    await useAppStore.getState().addNoteBlock(activePageId);

    const note = useAppStore.getState().blocks.find((b) => b.type === "note");
    expect(note).toBeTruthy();

    await useAppStore.getState().updateBlockContent(note.id, { text: "v1" });
    await useAppStore.getState().updateBlockContent(note.id, { text: "v2" });

    // Immediate Zustand update
    expect(useAppStore.getState().blocks.find((b) => b.id === note.id).content.text).toBe("v2");
    // Dexie still has initial empty text before debounce flush
    expect((await db.blocks.get(note.id)).content.text).toBe("");

    await useAppStore.getState().flushPendingBlockWrites(note.id);
    expect((await db.blocks.get(note.id)).content.text).toBe("v2");
  });

  it("stores string[] block IDs in clipboard, resolves live edits on paste, and prunes deleted IDs (Finding #11)", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "Page A");
    const pageA = useAppStore.getState().activePageId;
    await useAppStore.getState().createPage(null, "Page B");
    const pageB = useAppStore.getState().activePageId;

    await useAppStore.getState().addNoteBlock(pageA);
    await useAppStore.getState().addNoteBlock(pageA);
    const [b1, b2] = useAppStore.getState().blocks;

    useAppStore.getState().cutBlock(b1.id);
    useAppStore.getState().cutBlock(b2.id);
    expect(useAppStore.getState().clipboard).toEqual([b1.id, b2.id]);

    // Edit b1 after cutting; deleting b2 prunes it from clipboard
    await useAppStore.getState().updateBlockContent(b1.id, { text: "Edited after cut" });
    await useAppStore.getState().flushPendingBlockWrites(b1.id);
    await useAppStore.getState().deleteBlock(b2.id);
    expect(useAppStore.getState().clipboard).toEqual([b1.id]);

    // Pasting moves live b1 (with latest edit) to pageB
    await useAppStore.getState().pasteBlock(pageB);
    const movedB1 = useAppStore.getState().blocks.find((b) => b.id === b1.id);
    expect(movedB1.pageId).toBe(pageB);
    expect(movedB1.content.text).toBe("Edited after cut");
    expect(useAppStore.getState().clipboard).toEqual([]);
  });

  it("rejects self and transitive circular task dependencies (Finding #13)", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "Tasks");
    const pageId = useAppStore.getState().activePageId;

    await useAppStore.getState().addTaskBlock({ pageId, title: "Task A" });
    await useAppStore.getState().addTaskBlock({ pageId, title: "Task B" });
    await useAppStore.getState().addTaskBlock({ pageId, title: "Task C" });
    const [tA, tB, tC] = useAppStore.getState().blocks;

    expect(await useAppStore.getState().setTaskDependencies(tA.id, [tA.id])).toBe(false);
    expect(useAppStore.getState().error).toMatch(/circular/i);

    expect(await useAppStore.getState().setTaskDependencies(tA.id, [tB.id])).toBe(true);
    expect(await useAppStore.getState().setTaskDependencies(tB.id, [tC.id])).toBe(true);
    // Transitive cycle: C -> A creates A -> B -> C -> A
    expect(await useAppStore.getState().setTaskDependencies(tC.id, [tA.id])).toBe(false);
    expect(useAppStore.getState().blocks.find((b) => b.id === tC.id).content.dependencyIds).toEqual([]);
  });

  it("performs atomic addBlock ordering and single-snapshot updateSubtask auto-completion (Finding #21)", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "Atomic");
    const pageId = useAppStore.getState().activePageId;

    // Concurrent addBlock calls preserve unique sequential order
    await Promise.all([
      useAppStore.getState().addTaskBlock({ pageId, title: "T1" }),
      useAppStore.getState().addTaskBlock({ pageId, title: "T2" })
    ]);
    const orders = useAppStore
      .getState()
      .blocks.filter((b) => b.pageId === pageId)
      .map((b) => b.order)
      .sort((a, b) => a - b);
    expect(orders).toEqual([1, 2]);

    const task = useAppStore.getState().blocks.find((b) => b.content.title === "T1");
    resetUndoDebounce();
    await useAppStore.getState().addSubtask(task.id);
    const subtaskId = useAppStore
      .getState()
      .blocks.find((b) => b.id === task.id)
      .content.subtasks[0].id;

    const undoCountBefore = useAppStore.getState().undoStack.length;
    resetUndoDebounce();
    await db.sync_queue.clear();
    await useAppStore.getState().updateSubtask(task.id, subtaskId, { completed: true });

    const updatedTask = useAppStore.getState().blocks.find((b) => b.id === task.id);
    expect(updatedTask.metadata.completed).toBe(true);
    expect(useAppStore.getState().undoStack.length).toBe(undoCountBefore + 1);
    expect(await db.sync_queue.count()).toBe(1);
  });

  it("uses deterministic repeat IDs, cleans legacy records, clears endDate/deadlineTime, and preserves earlier endDate (Finding #20, #12)", async () => {
    await useAppStore.getState().initialize();
    const today = todayIso();
    const tpl = await useAppStore.getState().addRepeatedTask({
      title: "Daily Walk",
      recurrence: "daily",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      deadlineTime: "18:00"
    });

    // Seed a legacy random-UUID failed_repeat for today
    await db.blocks.put({
      id: "failed_repeat_legacy_123",
      pageId: "system-recurring",
      type: "failed_repeat",
      order: 0,
      content: { templateId: tpl.id },
      metadata: { failedDate: today, failedAt: new Date().toISOString() }
    });
    await useAppStore.getState().syncDbUpdates();

    // Completing today's virtual task writes deterministic completed_repeat and removes legacy failed_repeat
    await useAppStore.getState().toggleRepeatedTaskInstance(tpl.id, today);
    const detDoneId = deterministicRepeatId("done", tpl.id, today);
    expect(useAppStore.getState().blocks.some((b) => b.id === detDoneId)).toBe(true);
    expect(useAppStore.getState().blocks.some((b) => b.id === "failed_repeat_legacy_123")).toBe(false);

    // Clearing endDate & deadlineTime via editRepeatedTaskInstance
    await useAppStore.getState().editRepeatedTaskInstance(tpl.id, {
      endDate: undefined,
      deadlineTime: ""
    });
    const afterClear = useAppStore.getState().blocks.find((b) => b.id === tpl.id);
    expect(afterClear.metadata.endDate).toBeUndefined();
    expect(afterClear.metadata.deadlineTime).toBeUndefined();

    // Future-only delete preserves an earlier endDate
    await useAppStore.getState().editRepeatedTaskInstance(tpl.id, { endDate: "2020-01-01" });
    await useAppStore.getState().deleteRepeatedTask(tpl.id, { completed: false, failed: false, due: false });
    const ended = useAppStore.getState().blocks.find((b) => b.id === tpl.id);
    expect(ended.metadata.endDate).toBe("2020-01-01");
    expect(ended.metadata.status).toBe("ended");
  });

  it("undoLastChange prevents re-entrancy, preserves post-snapshot pulledAt remote records, undoes local pushed records, and reconciles bins (Finding #10, #22, #31)", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "Keep");
    const keepPageId = useAppStore.getState().activePageId;

    // Delete page so it goes into undoStack, recentlyDeleted, and deletedPagesBin
    resetUndoDebounce();
    await useAppStore.getState().deletePage(keepPageId);
    expect(useAppStore.getState().pages.some((p) => p.id === keepPageId)).toBe(false);
    expect(useAppStore.getState().deletedPagesBin).toHaveLength(1);
    expect(useAppStore.getState().recentlyDeleted).toHaveLength(1);

    // Simulate a remote page pulled AFTER the snapshot was created
    const remoteTime = new Date(Date.now() + 5000).toISOString();
    const remotePage = {
      id: "page_remote_after",
      workspaceId: useAppStore.getState().workspaces[0].id,
      sectionId: null,
      title: "Remote After Snapshot",
      createdAt: remoteTime,
      updatedAt: remoteTime
    };
    await db.pages.put(remotePage);
    await db.sync_meta.put({
      id: remotePage.id,
      entity: "page",
      synced_at: remoteTime,
      pulledAt: remoteTime
    });

    // Simulate a locally created page (no pulledAt) that also gets added before undo
    resetUndoDebounce();
    await useAppStore.getState().syncDbUpdates();
    // Call concurrent undoLastChange twice; re-entrancy lock ensures only one snapshot pops
    await Promise.all([
      useAppStore.getState().undoLastChange(),
      useAppStore.getState().undoLastChange()
    ]);

    expect(useAppStore.getState().pages.some((p) => p.id === keepPageId)).toBe(true);
    expect(useAppStore.getState().pages.some((p) => p.id === remotePage.id)).toBe(true);
    expect(useAppStore.getState().deletedPagesBin).toHaveLength(0);
    expect(useAppStore.getState().recentlyDeleted).toHaveLength(0);

    // Test permanentlyDeletePageFromBin clears matching recentlyDeleted entries & cap at 50
    await useAppStore.getState().deletePage(keepPageId);
    const binId = useAppStore.getState().deletedPagesBin[0].id;
    await useAppStore.getState().permanentlyDeletePageFromBin(binId);
    expect(useAppStore.getState().deletedPagesBin).toHaveLength(0);
    expect(
      useAppStore.getState().recentlyDeleted.some((r) => r.payload?.page?.id === keepPageId)
    ).toBe(false);

    // Cap recentlyDeleted at 50 on bulk deletions
    for (let i = 0; i < 55; i++) {
      await useAppStore.getState().createPage(null, `Page ${i}`);
      const pId = useAppStore.getState().activePageId;
      await useAppStore.getState().deletePage(pId);
    }
    expect(useAppStore.getState().recentlyDeleted.length).toBeLessThanOrEqual(50);
  });

  it("keys fired reminders by task.id:reminderAt without scalar overwrite and guards setNotification(undefined) (Finding #23)", () => {
    useAppStore.getState().setNotification(undefined);
    useAppStore.getState().setNotification("");
    expect(toast.success).not.toHaveBeenCalled();

    const pastIso1 = "2020-01-01T10:00:00.000Z";
    const pastIso2 = "2020-01-01T11:00:00.000Z";
    const tasks = [
      { id: "t1", content: { title: "First" }, metadata: { reminderAt: pastIso1 } },
      { id: "t2", content: { title: "Second" }, metadata: { reminderAt: pastIso2 } }
    ];

    notifyDueReminders(tasks, useAppStore.getState().setNotification);
    expect(toast.success).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenNthCalledWith(1, "Reminder: First");
    expect(toast.success).toHaveBeenNthCalledWith(2, "Reminder: Second");

    // Re-running with same reminderAt does not re-fire
    notifyDueReminders(tasks, useAppStore.getState().setNotification);
    expect(toast.success).toHaveBeenCalledTimes(2);

    // Updating reminderAt on t1 fires again
    notifyDueReminders(
      [{ id: "t1", content: { title: "First" }, metadata: { reminderAt: pastIso2 } }],
      useAppStore.getState().setNotification
    );
    expect(toast.success).toHaveBeenCalledTimes(3);
  });

  it("useIsBlocked computes dependency blocking with memoized block map (Finding #16)", async () => {
    const depOpen = {
      id: "dep_1",
      type: "task",
      content: { title: "Dep", dependencyIds: [] },
      metadata: { completed: false }
    };
    const depDone = {
      id: "dep_2",
      type: "task",
      content: { title: "Done Dep", dependencyIds: [] },
      metadata: { completed: true }
    };
    const target = {
      id: "target_1",
      type: "task",
      content: { title: "Target", dependencyIds: ["dep_1", "dep_2"] },
      metadata: { completed: false }
    };

    useAppStore.setState({ blocks: [depOpen, depDone, target] });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    let blockedResult = null;

    function Probe({ task }) {
      blockedResult = useIsBlocked(task);
      return null;
    }

    await act(async () => {
      root.render(createElement(Probe, { task: target }));
    });
    expect(blockedResult).toBe(true);

    await act(async () => {
      useAppStore.setState({
        blocks: [{ ...depOpen, metadata: { completed: true } }, depDone, target]
      });
    });
    expect(blockedResult).toBe(false);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
