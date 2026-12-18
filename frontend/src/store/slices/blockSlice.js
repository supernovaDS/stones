import { db } from "../../db/schema";
import { enqueueMutations } from "../../sync/syncQueue";
import { toDateInput, todayIso, toLocalDateString } from "../../utils/date";
import {
  deterministicRepeatId,
  finalizePausedRangesForEnd,
  getVirtualTaskById,
  normalizeDaysOfWeek,
  resolveRecurringEndDate
} from "../../utils/recurrence";
import {
  addBlock,
  buildRecurringInstanceBlock,
  capRecentlyDeleted,
  createId,
  fileToDataUrl,
  makeDeletedItem,
  nowIso,
  parseVirtualTaskId,
  pruneClipboardIds,
  pushUndoSnapshot,
  sortBlocks
} from "../storeHelpers";

const BLOCK_WRITE_DEBOUNCE_MS = 300;
const pendingBlockTimers = new Map();
const pendingBlockPayloads = new Map();
const blockWriteChains = new Map();
let blockWriteEpoch = 0;

function stripUndefinedKeys(obj) {
  const result = {};
  for (const [key, value] of Object.entries(obj || {})) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

function enqueueSerializedBlockWrite(blockId, blockSnapshot) {
  const writeEpoch = blockWriteEpoch;
  const prev = blockWriteChains.get(blockId) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      if (writeEpoch !== blockWriteEpoch) return;
      await db.blocks.put(blockSnapshot);
      if (writeEpoch !== blockWriteEpoch) return;
      await enqueueMutations([
        { entity: "block", entityId: blockSnapshot.id, operation: "upsert", payload: blockSnapshot }
      ]);
    });

  blockWriteChains.set(blockId, next);
  next.finally(() => {
    if (blockWriteChains.get(blockId) === next) {
      blockWriteChains.delete(blockId);
    }
  });
  return next;
}

function scheduleBlockWrite(blockId, blockSnapshot) {
  pendingBlockPayloads.set(blockId, blockSnapshot);
  const existingTimer = pendingBlockTimers.get(blockId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }
  const timer = setTimeout(() => {
    pendingBlockTimers.delete(blockId);
    const payload = pendingBlockPayloads.get(blockId);
    pendingBlockPayloads.delete(blockId);
    if (payload) {
      void enqueueSerializedBlockWrite(blockId, payload);
    }
  }, BLOCK_WRITE_DEBOUNCE_MS);
  pendingBlockTimers.set(blockId, timer);
}

async function persistBlockNow(blockId, blockSnapshot) {
  const existingTimer = pendingBlockTimers.get(blockId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingBlockTimers.delete(blockId);
  }
  pendingBlockPayloads.delete(blockId);
  await enqueueSerializedBlockWrite(blockId, blockSnapshot);
}

async function discardPendingBlockWrite(blockId) {
  const existingTimer = pendingBlockTimers.get(blockId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    pendingBlockTimers.delete(blockId);
  }
  pendingBlockPayloads.delete(blockId);
  const activeChain = blockWriteChains.get(blockId);
  if (activeChain) {
    await activeChain.catch(() => {});
  }
}

export function clearPendingBlockWrites() {
  blockWriteEpoch += 1;
  for (const timer of pendingBlockTimers.values()) {
    clearTimeout(timer);
  }
  pendingBlockTimers.clear();
  pendingBlockPayloads.clear();
  const activeChains = [...blockWriteChains.values()];
  if (activeChains.length === 0) return Promise.resolve();
  return Promise.all(activeChains.map((p) => p.catch(() => {})));
}

function isTaskBlockedByDependencies(task, blocks) {
  const dependencies = task?.content?.dependencyIds ?? [];
  if (dependencies.length === 0) return false;
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  return dependencies.some((depId) => {
    const dep = blockById.get(depId);
    return dep?.type === "task" && !dep.metadata?.completed;
  });
}

function wouldCreateDependencyCycle(taskId, dependencyIds, blocks) {
  if (!Array.isArray(dependencyIds) || dependencyIds.length === 0) return false;
  if (dependencyIds.includes(taskId)) return true;

  const depsByTaskId = new Map();
  for (const b of blocks) {
    if (b?.type === "task" && b.id !== taskId) {
      depsByTaskId.set(b.id, b.content?.dependencyIds ?? []);
    }
  }

  const visited = new Set();
  const queue = [...dependencyIds];

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (currentId === taskId) return true;
    if (!currentId || visited.has(currentId)) continue;
    visited.add(currentId);

    const nextDeps = depsByTaskId.get(currentId);
    if (Array.isArray(nextDeps)) {
      for (const dep of nextDeps) {
        if (dep === taskId) return true;
        if (!visited.has(dep)) queue.push(dep);
      }
    }
  }

  return false;
}

function findMatchingRepeatRecords(blocks, type, templateId, dateStr) {
  const detId = deterministicRepeatId(type, templateId, dateStr);
  const dateField = type === "completed_repeat" ? "completedDate" : "failedDate";
  return blocks.filter(
    (b) =>
      b.type === type &&
      (b.id === detId || (b.content?.templateId === templateId && b.metadata?.[dateField] === dateStr))
  );
}

function sanitizeDaysOfWeekForRecurrence(recurrence, customUnit, daysOfWeek) {
  if (recurrence === "weekly" || (recurrence === "custom" && customUnit === "weeks")) {
    return normalizeDaysOfWeek(daysOfWeek) || undefined;
  }
  return undefined;
}

function buildRepeatStatusBlock(type, templateId, dateStr, timestamp, snapshot = {}) {
  const id = deterministicRepeatId(type, templateId, dateStr);
  const titleSnap = snapshot?.title ? { title: snapshot.title } : {};
  const prioritySnap = snapshot?.priority ? { priority: snapshot.priority } : {};
  if (type === "completed_repeat") {
    return {
      id,
      pageId: "system-recurring",
      type: "completed_repeat",
      order: 0,
      content: { templateId, ...titleSnap },
      metadata: {
        completedDate: dateStr,
        completedAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...prioritySnap
      }
    };
  }
  return {
    id,
    pageId: "system-recurring",
    type: "failed_repeat",
    order: 0,
    content: { templateId, ...titleSnap },
    metadata: {
      failedDate: dateStr,
      failedAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
      ...prioritySnap
    }
  };
}

function nextSelectedTaskAfterTemplateChange(state, templateId, cutoffDateStr = null, removeAll = false) {
  const { selectedTaskId } = state;
  if (!selectedTaskId) return selectedTaskId;
  const parsed = parseVirtualTaskId(selectedTaskId);
  if (!parsed.isVirtual || parsed.templateId !== templateId) return selectedTaskId;
  if (removeAll) return undefined;
  if (cutoffDateStr && parsed.dateStr > cutoffDateStr) {
    const isSettled =
      findMatchingRepeatRecords(state.blocks, "completed_repeat", templateId, parsed.dateStr)
        .length > 0 ||
      findMatchingRepeatRecords(state.blocks, "failed_repeat", templateId, parsed.dateStr).length >
        0;
    if (!isSettled) return undefined;
  }
  return selectedTaskId;
}

export const createBlockSlice = (set, get) => {
  async function toggleRepeatInstanceStatus(templateId, dateStr, targetStatus) {
    const targetType = targetStatus === "failed" ? "failed_repeat" : "completed_repeat";
    const otherType = targetStatus === "failed" ? "completed_repeat" : "failed_repeat";

    pushUndoSnapshot(
      get,
      set,
      targetStatus === "failed" ? "fail recurring task" : "toggle recurring task"
    );

    const blocks = get().blocks;
    const sameKindRecords = findMatchingRepeatRecords(blocks, targetType, templateId, dateStr);
    const otherKindRecords = findMatchingRepeatRecords(blocks, otherType, templateId, dateStr);

    if (sameKindRecords.length > 0) {
      const removeIds = new Set(sameKindRecords.map((b) => b.id));
      set((state) => ({
        error: undefined,
        blocks: state.blocks.filter((b) => !removeIds.has(b.id))
      }));

      await db.blocks.bulkDelete([...removeIds]);
      await enqueueMutations(
        sameKindRecords.map((rec) => ({
          entity: "block",
          entityId: rec.id,
          operation: "delete",
          payload: rec
        }))
      );
      return;
    }

    const updatedAt = nowIso();
    const template = blocks.find(
      (b) => b.id === templateId && b.type === "recurring_template"
    );
    const newRecord = buildRepeatStatusBlock(targetType, templateId, dateStr, updatedAt, {
      title: template?.content?.title,
      priority: template?.metadata?.priority
    });
    const deleteIds = otherKindRecords.map((b) => b.id);
    const removeSet = new Set([...deleteIds, newRecord.id]);

    set((state) => ({
      error: undefined,
      blocks: sortBlocks([
        ...state.blocks.filter((b) => !removeSet.has(b.id)),
        newRecord
      ])
    }));

    await db.transaction("rw", db.blocks, async () => {
      if (deleteIds.length > 0) {
        await db.blocks.bulkDelete(deleteIds);
      }
      await db.blocks.put(newRecord);
    });

    await enqueueMutations([
      ...otherKindRecords.map((rec) => ({
        entity: "block",
        entityId: rec.id,
        operation: "delete",
        payload: rec
      })),
      {
        entity: "block",
        entityId: newRecord.id,
        operation: "upsert",
        payload: newRecord
      }
    ]);
  }

  async function mutateTaskSubtasks(
    taskId,
    mutatorFn,
    { undoLabel = "edit subtask", autoToggleParent = false, immediate = true } = {}
  ) {
    const { isVirtual, templateId, dateStr } = parseVirtualTaskId(taskId);
    const currentBlocks = get().blocks;

    if (isVirtual) {
      const vTask = getVirtualTaskById(taskId, currentBlocks);
      if (!vTask || vTask.type !== "task") return;

      const nextSubtasks = mutatorFn(vTask.content.subtasks ?? [], vTask);
      pushUndoSnapshot(get, set, undoLabel);

      const updatedAt = nowIso();
      const template = currentBlocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      const instanceId = `instance_${templateId}_${dateStr}`;
      const existingInstance = currentBlocks.find((b) => b.id === instanceId);
      const nextInstance = buildRecurringInstanceBlock(
        templateId,
        dateStr,
        nextSubtasks,
        existingInstance
      );

      let toDelete = [];
      let toPut = [nextInstance];

      if (autoToggleParent) {
        const hasIncompleteSubtasks = nextSubtasks.some((s) => !s.completed);
        if (hasIncompleteSubtasks && vTask.metadata.completed) {
          toDelete = findMatchingRepeatRecords(
            currentBlocks,
            "completed_repeat",
            templateId,
            dateStr
          );
        } else if (
          !hasIncompleteSubtasks &&
          !vTask.metadata.completed &&
          nextSubtasks.length > 0 &&
          !vTask.metadata.failed
        ) {
          toDelete = findMatchingRepeatRecords(
            currentBlocks,
            "failed_repeat",
            templateId,
            dateStr
          );
          toPut.push(
            buildRepeatStatusBlock("completed_repeat", templateId, dateStr, updatedAt, {
              title: template?.content?.title,
              priority: template?.metadata?.priority
            })
          );
        }
      }

      const deleteIdSet = new Set(toDelete.map((b) => b.id));
      const putIdSet = new Set(toPut.map((b) => b.id));

      set((state) => ({
        error: undefined,
        blocks: sortBlocks([
          ...state.blocks.filter((b) => !deleteIdSet.has(b.id) && !putIdSet.has(b.id)),
          ...toPut
        ])
      }));

      if (toDelete.length === 0 && toPut.length === 1) {
        if (immediate) {
          await persistBlockNow(nextInstance.id, nextInstance);
        } else {
          scheduleBlockWrite(nextInstance.id, nextInstance);
        }
        return;
      }

      await discardPendingBlockWrite(instanceId);
      await db.transaction("rw", db.blocks, async () => {
        if (toDelete.length > 0) {
          await db.blocks.bulkDelete(toDelete.map((b) => b.id));
        }
        await db.blocks.bulkPut(toPut);
      });

      await enqueueMutations([
        ...toDelete.map((rec) => ({
          entity: "block",
          entityId: rec.id,
          operation: "delete",
          payload: rec
        })),
        ...toPut.map((rec) => ({
          entity: "block",
          entityId: rec.id,
          operation: "upsert",
          payload: rec
        }))
      ]);
      return;
    }

    const block = currentBlocks.find((item) => item.id === taskId);
    if (!block || block.type !== "task") return;

    const nextSubtasks = mutatorFn(block.content.subtasks ?? [], block);
    const updatedAt = nowIso();
    let nextCompleted = Boolean(block.metadata.completed);
    let nextCompletedAt = block.metadata.completedAt;
    let blockedError = null;

    if (autoToggleParent) {
      const hasIncompleteSubtasks = nextSubtasks.some((s) => !s.completed);
      if (hasIncompleteSubtasks && block.metadata.completed) {
        nextCompleted = false;
        nextCompletedAt = undefined;
      } else if (
        !hasIncompleteSubtasks &&
        !block.metadata.completed &&
        nextSubtasks.length > 0 &&
        !block.metadata.failed
      ) {
        if (isTaskBlockedByDependencies(block, currentBlocks)) {
          blockedError = "Complete dependent tasks before closing this task.";
        } else {
          nextCompleted = true;
          nextCompletedAt = updatedAt;
        }
      }
    }

    pushUndoSnapshot(get, set, undoLabel);

    const updatedBlock = {
      ...block,
      content: {
        ...block.content,
        subtasks: nextSubtasks
      },
      metadata: stripUndefinedKeys({
        ...block.metadata,
        completed: nextCompleted,
        completedAt: nextCompletedAt,
        updatedAt
      })
    };

    set((state) => ({
      ...(blockedError ? {} : { error: undefined }),
      blocks: state.blocks.map((item) => (item.id === taskId ? updatedBlock : item))
    }));

    if (blockedError) {
      get().setError(blockedError);
    }

    if (immediate) {
      await persistBlockNow(taskId, updatedBlock);
    } else {
      scheduleBlockWrite(taskId, updatedBlock);
    }
  }

  return {
    blocks: [],

    cancelPendingBlockWrites: () => clearPendingBlockWrites(),

    flushPendingBlockWrites: async (blockId) => {
      if (blockId) {
        const timer = pendingBlockTimers.get(blockId);
        if (timer) {
          clearTimeout(timer);
          pendingBlockTimers.delete(blockId);
        }
        const payload = pendingBlockPayloads.get(blockId);
        pendingBlockPayloads.delete(blockId);
        if (payload) {
          await enqueueSerializedBlockWrite(blockId, payload);
        } else if (blockWriteChains.has(blockId)) {
          await blockWriteChains.get(blockId).catch(() => {});
        }
        return;
      }

      const entries = [...pendingBlockPayloads.entries()];
      for (const [id, timer] of pendingBlockTimers.entries()) {
        clearTimeout(timer);
        pendingBlockTimers.delete(id);
      }
      pendingBlockPayloads.clear();

      for (const [id, payload] of entries) {
        void enqueueSerializedBlockWrite(id, payload);
      }

      const chains = [...blockWriteChains.values()];
      if (chains.length > 0) {
        await Promise.all(chains.map((p) => p.catch(() => {})));
      }
    },

    addTitleBlock: async (pageId = get().activePageId) =>
      addBlock(get, set, pageId, "title", { text: "" }),

    addNoteBlock: async (pageId = get().activePageId) =>
      addBlock(get, set, pageId, "note", { text: "" }),

    addTaskBlock: async (taskData) => {
      const pageId = taskData.pageId || get().activePageId;
      if (!pageId) return;
      return addBlock(
        get,
        set,
        pageId,
        "task",
        { title: taskData.title, notes: taskData.notes || "", subtasks: [], dependencyIds: [] },
        { completed: false, priority: taskData.priority || "medium", deadline: taskData.deadline },
        { sourceBlockId: taskData.sourceBlockId }
      );
    },

    addChecklistBlock: async (pageId = get().activePageId) =>
      addBlock(get, set, pageId, "checklist", {
        items: [{ id: createId("item"), text: "Checklist item", completed: false }]
      }),

    addCodeBlock: async (pageId = get().activePageId) =>
      addBlock(get, set, pageId, "code", {
        language: "javascript",
        code: "// Write code here"
      }),

    addLinkBlock: async (pageId = get().activePageId) => {
      const linkId = createId("link-item");
      return addBlock(get, set, pageId, "link", {
        title: "Useful link",
        url: "https://example.com",
        links: [{ id: linkId, title: "Useful link", url: "https://example.com" }]
      });
    },

    addImageBlock: async (file, pageId = get().activePageId) => {
      if (!file || !pageId) return;
      try {
        const dataUrl = await fileToDataUrl(file);
        await addBlock(get, set, pageId, "image", {
          images: [{ id: createId("img"), name: file.name, dataUrl, caption: "" }]
        });
      } catch (err) {
        get().setError(err.message || "Failed to add image.");
      }
    },

    updateBlockContent: async (blockId, patch) => {
      const block = get().blocks.find((item) => item.id === blockId);
      if (!block) return;

      pushUndoSnapshot(get, set, `edit ${block.type}`);
      const updatedAt = nowIso();
      const updatedBlock = {
        ...block,
        content: stripUndefinedKeys({ ...block.content, ...patch }),
        metadata: { ...block.metadata, updatedAt }
      };

      set((state) => ({
        blocks: state.blocks.map((item) =>
          item.id === blockId ? updatedBlock : item
        )
      }));

      scheduleBlockWrite(blockId, updatedBlock);
    },

    updateTask: async (blockId, patch) => {
      const block = get().blocks.find((item) => item.id === blockId);
      if (!block || block.type !== "task") return;

      pushUndoSnapshot(get, set, "edit task");
      const updatedAt = nowIso();
      const contentPatch = {};
      for (const key of ["title", "notes", "subtasks", "dependencyIds"]) {
        if (key in patch) contentPatch[key] = patch[key];
      }
      const metadataPatch = {};
      for (const key of ["priority", "deadline", "reminderAt"]) {
        if (key in patch) {
          metadataPatch[key] = patch[key] || undefined;
        }
      }

      const updatedBlock = {
        ...block,
        content: { ...block.content, ...contentPatch },
        metadata: stripUndefinedKeys({
          ...block.metadata,
          ...metadataPatch,
          updatedAt
        })
      };

      set((state) => ({
        blocks: state.blocks.map((item) =>
          item.id === blockId ? updatedBlock : item
        )
      }));

      scheduleBlockWrite(blockId, updatedBlock);
    },

    addSubtask: async (taskId) =>
      mutateTaskSubtasks(
        taskId,
        (subtasks) => [
          ...subtasks,
          { id: createId("subtask"), text: "New subtask", completed: false }
        ],
        { undoLabel: "add subtask", immediate: true }
      ),

    updateSubtask: async (taskId, subtaskId, patch) =>
      mutateTaskSubtasks(
        taskId,
        (subtasks) =>
          subtasks.map((subtask) =>
            subtask.id === subtaskId ? { ...subtask, ...patch } : subtask
          ),
        {
          undoLabel: "completed" in patch ? "toggle subtask" : "edit subtask",
          autoToggleParent: "completed" in patch,
          immediate: "completed" in patch
        }
      ),

    deleteSubtask: async (taskId, subtaskId) =>
      mutateTaskSubtasks(
        taskId,
        (subtasks) => subtasks.filter((subtask) => subtask.id !== subtaskId),
        { undoLabel: "delete subtask", immediate: true }
      ),

    setTaskDependencies: async (taskId, dependencyIds) => {
      const blocks = get().blocks;
      const block = blocks.find((item) => item.id === taskId);
      if (!block || block.type !== "task") return false;

      const cleanDeps = [...new Set((dependencyIds || []).filter(Boolean))];
      if (wouldCreateDependencyCycle(taskId, cleanDeps, blocks)) {
        get().setError("Cannot create a circular task dependency.");
        return false;
      }

      pushUndoSnapshot(get, set, "edit task dependencies");
      const updatedAt = nowIso();
      const updatedBlock = {
        ...block,
        content: {
          ...block.content,
          dependencyIds: cleanDeps
        },
        metadata: {
          ...block.metadata,
          updatedAt
        }
      };

      set((state) => ({
        error: undefined,
        blocks: state.blocks.map((item) => (item.id === taskId ? updatedBlock : item))
      }));

      await persistBlockNow(taskId, updatedBlock);
      return true;
    },

    toggleTask: async (blockId) => {
      const { isVirtual, templateId, dateStr } = parseVirtualTaskId(blockId);
      if (isVirtual) {
        if (!dateStr) return;
        const vTask = getVirtualTaskById(blockId, get().blocks);
        if (!vTask) return;
        if (vTask.metadata.failed) {
          get().setError("Cannot complete a failed task. Unfail it first.");
          return;
        }
        const subtasks = vTask.content.subtasks ?? [];
        if (!vTask.metadata.completed && subtasks.some((s) => !s.completed)) {
          get().setError("Complete all subtasks before closing this task.");
          return;
        }
        await toggleRepeatInstanceStatus(templateId, dateStr, "completed");
        return;
      }

      const blocks = get().blocks;
      const block = blocks.find((item) => item.id === blockId);
      if (!block || block.type !== "task") return;
      if (block.metadata.failed) {
        get().setError("Cannot complete a failed task. Unfail it first.");
        return;
      }

      if (!block.metadata.completed && isTaskBlockedByDependencies(block, blocks)) {
        get().setError("Complete dependent tasks before closing this task.");
        return;
      }

      const subtasks = block.content.subtasks ?? [];
      if (!block.metadata.completed && subtasks.some((s) => !s.completed)) {
        get().setError("Complete all subtasks before closing this task.");
        return;
      }

      pushUndoSnapshot(get, set, "toggle task");
      const updatedAt = nowIso();
      const completed = !block.metadata.completed;
      const updatedBlock = {
        ...block,
        metadata: stripUndefinedKeys({
          ...block.metadata,
          completed,
          completedAt: completed ? updatedAt : undefined,
          updatedAt
        })
      };

      set((state) => ({
        error: undefined,
        blocks: state.blocks.map((item) => (item.id === blockId ? updatedBlock : item))
      }));

      await persistBlockNow(blockId, updatedBlock);
    },

    toggleFailTask: async (blockId) => {
      const { isVirtual, templateId, dateStr } = parseVirtualTaskId(blockId);
      if (isVirtual) {
        if (!dateStr) return;
        const vTask = getVirtualTaskById(blockId, get().blocks);
        if (!vTask) return;
        if (vTask.metadata.completed && !vTask.metadata.failed) {
          get().setError("Cannot fail a completed task. Incomplete it first.");
          return;
        }
        await toggleRepeatInstanceStatus(templateId, dateStr, "failed");
        return;
      }

      const block = get().blocks.find((item) => item.id === blockId);
      if (!block || block.type !== "task") return;

      if (block.metadata.completed && !block.metadata.failed) {
        get().setError("Cannot fail a completed task. Incomplete it first.");
        return;
      }

      pushUndoSnapshot(get, set, "fail task");
      const updatedAt = nowIso();
      const failed = !block.metadata.failed;
      const updatedBlock = {
        ...block,
        metadata: stripUndefinedKeys({
          ...block.metadata,
          failed,
          completed: false,
          completedAt: undefined,
          updatedAt
        })
      };

      set((state) => ({
        error: undefined,
        blocks: state.blocks.map((item) => (item.id === blockId ? updatedBlock : item))
      }));

      await persistBlockNow(blockId, updatedBlock);
    },

    moveBlock: async (blockId, direction) => {
      await get().flushPendingBlockWrites();

      const block = get().blocks.find((item) => item.id === blockId);
      if (!block) return;

      const isArchived = Boolean(block.metadata?.archived);
      const allPageBlocks = get()
        .blocks.filter((item) => item.pageId === block.pageId)
        .sort((a, b) => a.order - b.order);

      const targetGroup = allPageBlocks.filter(
        (item) => Boolean(item.metadata?.archived) === isArchived
      );
      const otherGroup = allPageBlocks.filter(
        (item) => Boolean(item.metadata?.archived) !== isArchived
      );

      const index = targetGroup.findIndex((item) => item.id === blockId);
      if (index === -1) return;

      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= targetGroup.length) return;

      pushUndoSnapshot(get, set, "move block");

      const reorderedGroup = [...targetGroup];
      const [moved] = reorderedGroup.splice(index, 1);
      reorderedGroup.splice(targetIndex, 0, moved);

      const combined = isArchived
        ? [...otherGroup, ...reorderedGroup]
        : [...reorderedGroup, ...otherGroup];

      const updatedAt = nowIso();
      const updatedBlocks = combined.map((b, idx) => ({
        ...b,
        order: idx + 1,
        metadata: { ...b.metadata, updatedAt }
      }));

      set((state) => {
        const updatedMap = new Map(updatedBlocks.map((b) => [b.id, b]));
        return {
          blocks: sortBlocks(state.blocks.map((b) => updatedMap.get(b.id) || b))
        };
      });

      await db.transaction("rw", db.blocks, async () => {
        await db.blocks.bulkPut(updatedBlocks);
      });
      await enqueueMutations(
        updatedBlocks.map((b) => ({
          entity: "block",
          entityId: b.id,
          operation: "upsert",
          payload: b
        }))
      );

      get().setNotification(`Block moved ${direction}`);
    },

    toggleArchiveBlock: async (blockId) => {
      await get().flushPendingBlockWrites(blockId);

      const block = get().blocks.find((item) => item.id === blockId);
      if (!block) return;

      const isArchived = !block.metadata?.archived;
      pushUndoSnapshot(get, set, isArchived ? "archive block" : "unarchive block");
      const updatedAt = nowIso();

      const updatedBlock = {
        ...block,
        metadata: stripUndefinedKeys({
          ...block.metadata,
          archived: isArchived,
          archivedAt: isArchived ? updatedAt : undefined,
          updatedAt
        })
      };

      set((state) => ({
        blocks: state.blocks.map((item) => (item.id === blockId ? updatedBlock : item))
      }));

      await persistBlockNow(blockId, updatedBlock);
      get().setNotification(isArchived ? "Block archived" : "Block unarchived");
    },

    duplicateBlock: async (blockId) => {
      await get().flushPendingBlockWrites();

      const block = get().blocks.find((item) => item.id === blockId);
      if (!block) return;

      pushUndoSnapshot(get, set, `duplicate ${block.type}`);
      const pageBlocks = get()
        .blocks.filter((item) => item.pageId === block.pageId)
        .sort((a, b) => a.order - b.order);

      const index = pageBlocks.findIndex((item) => item.id === blockId);
      const createdAt = nowIso();
      const clonedContent =
        typeof structuredClone === "function"
          ? structuredClone(block.content)
          : JSON.parse(JSON.stringify(block.content));

      const newBlock = {
        ...block,
        id: createId("block"),
        order: block.order + 1,
        content: clonedContent,
        metadata: {
          ...block.metadata,
          createdAt,
          updatedAt: createdAt
        }
      };

      const reordered = [...pageBlocks];
      reordered.splice(index + 1, 0, newBlock);

      const updatedBlocks = reordered.map((b, idx) => ({
        ...b,
        order: idx + 1,
        metadata: { ...b.metadata, updatedAt: createdAt }
      }));

      set((state) => ({
        blocks: sortBlocks(
          state.blocks
            .filter((b) => b.pageId !== block.pageId)
            .concat(updatedBlocks)
        )
      }));

      await db.transaction("rw", db.blocks, async () => {
        await db.blocks.bulkPut(updatedBlocks);
      });
      await enqueueMutations(
        updatedBlocks.map((b) => ({
          entity: "block",
          entityId: b.id,
          operation: "upsert",
          payload: b
        }))
      );

      get().setNotification("Block duplicated");
    },

    cutBlock: (blockId) => {
      const block = get().blocks.find((item) => item.id === blockId);
      if (!block) return;

      const currentClipboard = (get().clipboard || []).filter((id) => typeof id === "string");
      const isCut = currentClipboard.includes(blockId);

      if (isCut) {
        const nextClipboard = currentClipboard.filter((id) => id !== blockId);
        set({ clipboard: nextClipboard });
        get().setNotification(
          `${block.type.charAt(0).toUpperCase() + block.type.slice(1)} removed from clipboard`
        );
      } else {
        const nextClipboard = [...currentClipboard, blockId];
        set({ clipboard: nextClipboard });
        get().setNotification(`${nextClipboard.length} block(s) cut to clipboard`);
      }
    },

    pasteBlock: async (targetPageId) => {
      if (!targetPageId) return;
      await get().flushPendingBlockWrites();

      const clipboardIds = (get().clipboard || []).filter((id) => typeof id === "string");
      if (clipboardIds.length === 0) return;

      const blockMap = new Map(get().blocks.map((b) => [b.id, b]));
      const liveBlocks = clipboardIds.map((id) => blockMap.get(id)).filter(Boolean);

      if (liveBlocks.length === 0) {
        set({ clipboard: [] });
        return;
      }

      pushUndoSnapshot(get, set, `paste ${liveBlocks.length} blocks`);
      const updatedAt = nowIso();
      const state = get();

      const baseOrder = Math.max(
        0,
        ...state.blocks
          .filter((b) => b.pageId === targetPageId)
          .map((b) => b.order)
      );

      const movedBlocks = liveBlocks.map((block, index) => ({
        ...block,
        pageId: targetPageId,
        order: baseOrder + index + 1,
        metadata: { ...block.metadata, updatedAt }
      }));

      const movedMap = new Map(movedBlocks.map((b) => [b.id, b]));
      set((current) => ({
        blocks: sortBlocks(
          current.blocks.map((item) => movedMap.get(item.id) || item)
        ),
        clipboard: []
      }));

      await db.transaction("rw", db.blocks, async () => {
        await db.blocks.bulkPut(movedBlocks);
      });
      await enqueueMutations(
        movedBlocks.map((b) => ({
          entity: "block",
          entityId: b.id,
          operation: "upsert",
          payload: b
        }))
      );

      get().setNotification(`${movedBlocks.length} block(s) pasted`);
    },

    clearClipboard: () => set({ clipboard: [] }),

    deleteBlock: async (blockId) => {
      await discardPendingBlockWrite(blockId);

      const block = get().blocks.find((item) => item.id === blockId);
      if (!block) return;

      pushUndoSnapshot(get, set, `delete ${block.type}`);

      const deletedItem = makeDeletedItem(
        "block",
        `Block (${block.type})`,
        { block },
        get().view
      );
      const removedSet = new Set([blockId]);

      set((state) => ({
        blocks: state.blocks.filter((item) => item.id !== blockId),
        selectedTaskId:
          state.selectedTaskId === blockId ? undefined : state.selectedTaskId,
        clipboard: pruneClipboardIds(state.clipboard, removedSet),
        recentlyDeleted: capRecentlyDeleted([deletedItem, ...state.recentlyDeleted])
      }));

      await db.blocks.delete(blockId);
      await enqueueMutations([
        { entity: "block", entityId: blockId, operation: "delete", payload: block }
      ]);

      get().setNotification("Block deleted");
    },

    toggleRepeatedTaskInstance: (templateId, dateStr) =>
      toggleRepeatInstanceStatus(templateId, dateStr, "completed"),

    toggleRepeatedTaskInstanceFail: (templateId, dateStr) =>
      toggleRepeatInstanceStatus(templateId, dateStr, "failed"),

    editRepeatedTaskInstance: async (templateId, patch) => {
      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return;

      pushUndoSnapshot(get, set, "edit recurring task");
      const today = todayIso();
      const updatedAt = nowIso();
      const nextRecurrence = patch.recurrence ?? template.metadata.recurrence;
      const nextCustomInterval =
        "customInterval" in patch
          ? patch.customInterval || undefined
          : template.metadata.customInterval;
      const nextCustomUnit =
        "customUnit" in patch
          ? patch.customUnit || undefined
          : template.metadata.customUnit;
      const nextDaysOfWeek =
        "daysOfWeek" in patch
          ? sanitizeDaysOfWeekForRecurrence(nextRecurrence, nextCustomUnit, patch.daysOfWeek)
          : sanitizeDaysOfWeekForRecurrence(
              nextRecurrence,
              nextCustomUnit,
              template.metadata.daysOfWeek
            );
      const nextStartDate =
        "startDate" in patch
          ? toDateInput(patch.startDate) || template.metadata.startDate
          : template.metadata.startDate;
      const nextEndDate =
        "endDate" in patch
          ? (patch.endDate ? toDateInput(patch.endDate) || undefined : undefined)
          : template.metadata.endDate;
      const nextDeadlineTime =
        "deadlineTime" in patch
          ? patch.deadlineTime || undefined
          : template.metadata.deadlineTime;

      const templateStartStr = template.metadata?.startDate
        ? toDateInput(template.metadata.startDate)
        : null;

      if (patch.applyScope === "future_only" && templateStartStr && templateStartStr < today) {
        const yesterdayDate = new Date();
        yesterdayDate.setDate(yesterdayDate.getDate() - 1);
        const yesterday = toLocalDateString(yesterdayDate);
        const oldEndDate = resolveRecurringEndDate(template.metadata, yesterday);

        const archivedOld = {
          ...template,
          metadata: stripUndefinedKeys({
            ...template.metadata,
            isArchived: true,
            status: "ended",
            endDate: oldEndDate,
            pausedAt: undefined,
            pausedRanges: finalizePausedRangesForEnd(template.metadata?.pausedRanges),
            updatedAt
          })
        };

        const successorEndDate =
          "endDate" in patch
            ? nextEndDate
            : template.metadata?.endDate && toDateInput(template.metadata.endDate) >= today
              ? toDateInput(template.metadata.endDate)
              : undefined;
        const successorEnded = Boolean(successorEndDate && successorEndDate < today);
        const wasPaused = template.metadata?.status === "paused";
        const successorStatus = successorEnded ? "ended" : wasPaused ? "paused" : "active";

        const successor = {
          id: createId("block"),
          pageId: "system-recurring",
          type: "recurring_template",
          order: 0,
          content: {
            title: patch.title ?? template.content.title,
            notes: patch.notes ?? template.content.notes,
            subtasks: patch.subtasks ?? template.content.subtasks
          },
          metadata: stripUndefinedKeys({
            status: successorStatus,
            priority: patch.priority ?? template.metadata.priority,
            recurrence: nextRecurrence,
            customInterval: nextCustomInterval,
            customUnit: nextCustomUnit,
            daysOfWeek: nextDaysOfWeek,
            startDate: today,
            endDate: successorEndDate,
            deadlineTime: nextDeadlineTime,
            supersededTemplateId: templateId,
            ...(successorStatus === "paused"
              ? { pausedAt: today, pausedRanges: [{ start: today }] }
              : {}),
            createdAt: updatedAt,
            updatedAt
          })
        };

        set((state) => ({
          blocks: sortBlocks([
            ...state.blocks.map((b) => (b.id === templateId ? archivedOld : b)),
            successor
          ]),
          editingRepeatedTaskId:
            state.editingRepeatedTaskId === templateId ? null : state.editingRepeatedTaskId,
          selectedTaskId: nextSelectedTaskAfterTemplateChange(state, templateId, oldEndDate)
        }));

        await db.transaction("rw", db.blocks, async () => {
          await db.blocks.bulkPut([archivedOld, successor]);
        });
        await enqueueMutations([
          {
            entity: "block",
            entityId: archivedOld.id,
            operation: "upsert",
            payload: archivedOld
          },
          {
            entity: "block",
            entityId: successor.id,
            operation: "upsert",
            payload: successor
          }
        ]);
        return;
      }

      const shouldEndNow = Boolean(nextEndDate && nextEndDate < today);

      const baseMeta = {
        ...template.metadata,
        priority: patch.priority ?? template.metadata.priority,
        recurrence: nextRecurrence,
        customInterval: nextCustomInterval,
        customUnit: nextCustomUnit,
        daysOfWeek: nextDaysOfWeek,
        startDate: nextStartDate,
        endDate: nextEndDate,
        deadlineTime: nextDeadlineTime,
        updatedAt
      };

      const finalEndDate = shouldEndNow
        ? resolveRecurringEndDate(baseMeta, nextEndDate)
        : nextEndDate;

      const updatedTemplate = {
        ...template,
        content: {
          ...template.content,
          title: patch.title ?? template.content.title,
          notes: patch.notes ?? template.content.notes,
          subtasks: patch.subtasks ?? template.content.subtasks
        },
        metadata: stripUndefinedKeys(
          shouldEndNow
            ? {
                ...baseMeta,
                status: "ended",
                endDate: finalEndDate,
                pausedAt: undefined,
                pausedRanges: finalizePausedRangesForEnd(template.metadata?.pausedRanges)
              }
            : baseMeta
        )
      };

      set((state) => ({
        blocks: state.blocks.map((b) => (b.id === templateId ? updatedTemplate : b)),
        ...(shouldEndNow
          ? {
              editingRepeatedTaskId:
                state.editingRepeatedTaskId === templateId ? null : state.editingRepeatedTaskId,
              selectedTaskId: nextSelectedTaskAfterTemplateChange(
                state,
                templateId,
                finalEndDate
              )
            }
          : {})
      }));

      await db.blocks.put(updatedTemplate);
      await enqueueMutations([
        {
          entity: "block",
          entityId: updatedTemplate.id,
          operation: "upsert",
          payload: updatedTemplate
        }
      ]);
    },

    pauseRepeatedTask: async (templateId) => {
      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return;
      if ((template.metadata?.status || "active") !== "active") return;

      const today = todayIso();
      if (template.metadata?.endDate && toDateInput(template.metadata.endDate) < today) {
        return;
      }

      pushUndoSnapshot(get, set, "pause recurring task");
      const updatedAt = nowIso();
      const existingRanges = Array.isArray(template.metadata?.pausedRanges)
        ? template.metadata.pausedRanges
        : [];
      const hasOpenRange = existingRanges.some((r) => r && r.start && !r.end);
      const nextRanges = hasOpenRange ? existingRanges : [...existingRanges, { start: today }];

      const updatedTemplate = {
        ...template,
        metadata: {
          ...template.metadata,
          status: "paused",
          pausedAt: today,
          pausedRanges: nextRanges,
          updatedAt
        }
      };

      set((state) => ({
        blocks: state.blocks.map((b) => (b.id === templateId ? updatedTemplate : b)),
        selectedTaskId: nextSelectedTaskAfterTemplateChange(state, templateId, today)
      }));

      await db.blocks.put(updatedTemplate);
      await enqueueMutations([
        {
          entity: "block",
          entityId: updatedTemplate.id,
          operation: "upsert",
          payload: updatedTemplate
        }
      ]);
    },

    resumeRepeatedTask: async (templateId) => {
      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template || template.metadata?.status !== "paused") return;

      const today = todayIso();
      if (template.metadata?.endDate && toDateInput(template.metadata.endDate) < today) {
        get().setError("End date has already passed. Update the end date before resuming.");
        return;
      }

      pushUndoSnapshot(get, set, "resume recurring task");
      const updatedAt = nowIso();
      const existingRanges = Array.isArray(template.metadata?.pausedRanges)
        ? template.metadata.pausedRanges
        : [];
      const hasOpenRange = existingRanges.some((r) => r && r.start && !r.end);
      const safeRangeEnd = (start) => {
        const cleanStart = start ? toDateInput(start) : null;
        return cleanStart && cleanStart > today ? cleanStart : today;
      };

      let nextRanges;
      if (hasOpenRange) {
        nextRanges = existingRanges.map((r) =>
          r && r.start && !r.end ? { ...r, end: safeRangeEnd(r.start) } : r
        );
      } else if (template.metadata?.pausedAt) {
        nextRanges = [
          ...existingRanges,
          { start: template.metadata.pausedAt, end: safeRangeEnd(template.metadata.pausedAt) }
        ];
      } else {
        nextRanges = existingRanges;
      }

      const updatedTemplate = {
        ...template,
        metadata: stripUndefinedKeys({
          ...template.metadata,
          status: "active",
          pausedAt: undefined,
          pausedRanges: nextRanges,
          updatedAt
        })
      };

      set((state) => ({
        error: undefined,
        blocks: state.blocks.map((b) => (b.id === templateId ? updatedTemplate : b))
      }));

      await db.blocks.put(updatedTemplate);
      await enqueueMutations([
        {
          entity: "block",
          entityId: updatedTemplate.id,
          operation: "upsert",
          payload: updatedTemplate
        }
      ]);
    },

    endRepeatedTask: async (templateId) => {
      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return;

      pushUndoSnapshot(get, set, "end recurring task");
      const today = todayIso();
      const updatedAt = nowIso();
      const nextEndDate = resolveRecurringEndDate(template.metadata, today);

      const updatedTemplate = {
        ...template,
        metadata: stripUndefinedKeys({
          ...template.metadata,
          status: "ended",
          endDate: nextEndDate,
          pausedAt: undefined,
          pausedRanges: finalizePausedRangesForEnd(template.metadata?.pausedRanges),
          updatedAt
        })
      };

      set((state) => ({
        blocks: state.blocks.map((b) => (b.id === templateId ? updatedTemplate : b)),
        editingRepeatedTaskId:
          state.editingRepeatedTaskId === templateId ? null : state.editingRepeatedTaskId,
        selectedTaskId: nextSelectedTaskAfterTemplateChange(state, templateId, nextEndDate)
      }));

      await db.blocks.put(updatedTemplate);
      await enqueueMutations([
        {
          entity: "block",
          entityId: updatedTemplate.id,
          operation: "upsert",
          payload: updatedTemplate
        }
      ]);
    },

    addRepeatedTask: async (taskData) => {
      pushUndoSnapshot(get, set, "create recurring task");
      const today = todayIso();
      const createdAt = nowIso();
      const normalizedStart = taskData.startDate
        ? toDateInput(taskData.startDate) || today
        : today;
      const normalizedEnd = taskData.endDate
        ? toDateInput(taskData.endDate) || undefined
        : undefined;
      const initialStatus = normalizedEnd && normalizedEnd < today ? "ended" : "active";

      const recurrence = taskData.recurrence || "daily";
      const daysOfWeek = sanitizeDaysOfWeekForRecurrence(
        recurrence,
        taskData.customUnit,
        taskData.daysOfWeek
      );

      const templateBlock = {
        id: createId("block"),
        pageId: "system-recurring",
        type: "recurring_template",
        order: 0,
        content: {
          title: taskData.title,
          notes: taskData.notes || "",
          subtasks: taskData.subtasks || []
        },
        metadata: stripUndefinedKeys({
          status: initialStatus,
          priority: taskData.priority || "medium",
          recurrence,
          customInterval: taskData.customInterval,
          customUnit: taskData.customUnit,
          daysOfWeek,
          startDate: normalizedStart,
          endDate: normalizedEnd,
          deadlineTime: taskData.deadlineTime || undefined,
          createdAt,
          updatedAt: createdAt
        })
      };

      set((state) => ({
        blocks: sortBlocks([...state.blocks, templateBlock])
      }));

      await db.blocks.put(templateBlock);
      await enqueueMutations([
        {
          entity: "block",
          entityId: templateBlock.id,
          operation: "upsert",
          payload: templateBlock
        }
      ]);

      get().setNotification("Recurring schedule created");
      return templateBlock;
    },

    deleteRepeatedTask: async (templateId, options = {}) => {
      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return;

      pushUndoSnapshot(get, set, "delete recurring task");

      if (!options.completed && !options.failed && !options.due) {
        const updatedAt = nowIso();
        const today = todayIso();
        const nextEndDate = resolveRecurringEndDate(template.metadata, today);

        const archivedTemplate = {
          ...template,
          metadata: stripUndefinedKeys({
            ...template.metadata,
            isArchived: true,
            status: "ended",
            endDate: nextEndDate,
            pausedAt: undefined,
            pausedRanges: finalizePausedRangesForEnd(template.metadata?.pausedRanges),
            updatedAt
          })
        };

        set((state) => ({
          blocks: state.blocks.map((b) => (b.id === templateId ? archivedTemplate : b)),
          editingRepeatedTaskId:
            state.editingRepeatedTaskId === templateId ? null : state.editingRepeatedTaskId,
          selectedTaskId: nextSelectedTaskAfterTemplateChange(state, templateId, nextEndDate)
        }));

        await db.blocks.put(archivedTemplate);
        await enqueueMutations([
          {
            entity: "block",
            entityId: archivedTemplate.id,
            operation: "upsert",
            payload: archivedTemplate
          }
        ]);

        get().setNotification("Future recurring tasks deleted");
        return;
      }

      const relatedBlocks = get().blocks.filter(
        (b) =>
          (b.type === "completed_repeat" ||
            b.type === "failed_repeat" ||
            b.type === "recurring_instance") &&
          (b.content?.templateId === templateId || b.metadata?.templateId === templateId)
      );

      const recordsToDelete = [template, ...relatedBlocks];
      const removeIds = recordsToDelete.map((b) => b.id);
      const removeSet = new Set(removeIds);

      set((state) => ({
        blocks: state.blocks.filter((b) => !removeSet.has(b.id)),
        editingRepeatedTaskId:
          state.editingRepeatedTaskId === templateId ? null : state.editingRepeatedTaskId,
        selectedTaskId: nextSelectedTaskAfterTemplateChange(state, templateId, null, true)
      }));

      await db.blocks.bulkDelete(removeIds);
      await enqueueMutations(
        recordsToDelete.map((rec) => ({
          entity: "block",
          entityId: rec.id,
          operation: "delete",
          payload: rec
        }))
      );

      get().setNotification("Recurring schedule deleted");
    },

    skipRepeatedTaskInstance: async (templateId, dateStr) => {
      const cleanDate = toDateInput(dateStr);
      if (!cleanDate) return;

      const blocks = get().blocks;
      const template = blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return;

      const isSettled =
        findMatchingRepeatRecords(blocks, "completed_repeat", templateId, cleanDate).length > 0 ||
        findMatchingRepeatRecords(blocks, "failed_repeat", templateId, cleanDate).length > 0;
      if (isSettled) {
        get().setError("Cannot skip a completed or failed task.");
        return;
      }

      pushUndoSnapshot(get, set, "skip recurring occurrence");
      const existingSkipped = Array.isArray(template.metadata?.skippedDates)
        ? template.metadata.skippedDates
        : [];
      const nextSkipped = [...new Set([...existingSkipped, cleanDate])].sort();
      const updatedTemplate = {
        ...template,
        metadata: {
          ...template.metadata,
          skippedDates: nextSkipped,
          updatedAt: nowIso()
        }
      };

      const targetVirtualId = `virtual_${templateId}_${cleanDate}`;
      set((state) => ({
        error: undefined,
        blocks: state.blocks.map((b) => (b.id === templateId ? updatedTemplate : b)),
        selectedTaskId:
          state.selectedTaskId === targetVirtualId ? undefined : state.selectedTaskId
      }));

      await db.blocks.put(updatedTemplate);
      await enqueueMutations([
        {
          entity: "block",
          entityId: updatedTemplate.id,
          operation: "upsert",
          payload: updatedTemplate
        }
      ]);
      get().setNotification("Occurrence skipped");
    },

    unskipRepeatedTaskInstance: async (templateId, dateStr) => {
      const cleanDate = toDateInput(dateStr);
      if (!cleanDate) return;

      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return;

      const existingSkipped = Array.isArray(template.metadata?.skippedDates)
        ? template.metadata.skippedDates
        : [];
      if (!existingSkipped.includes(cleanDate)) return;

      pushUndoSnapshot(get, set, "unskip recurring occurrence");
      const remaining = existingSkipped.filter((d) => d !== cleanDate);
      const updatedTemplate = {
        ...template,
        metadata: stripUndefinedKeys({
          ...template.metadata,
          skippedDates: remaining.length > 0 ? remaining : undefined,
          updatedAt: nowIso()
        })
      };

      set((state) => ({
        blocks: state.blocks.map((b) => (b.id === templateId ? updatedTemplate : b))
      }));

      await db.blocks.put(updatedTemplate);
      await enqueueMutations([
        {
          entity: "block",
          entityId: updatedTemplate.id,
          operation: "upsert",
          payload: updatedTemplate
        }
      ]);
      get().setNotification("Occurrence restored");
    },

    updateVirtualTaskInstance: async (virtualTaskId, patch) => {
      const { isVirtual, templateId, dateStr } = parseVirtualTaskId(virtualTaskId);
      if (!isVirtual || !dateStr) return;

      const blocks = get().blocks;
      const vTask = getVirtualTaskById(virtualTaskId, blocks);
      if (!vTask) return;

      const template = blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      const instanceId = `instance_${templateId}_${dateStr}`;
      const existingInstance = blocks.find((b) => b.id === instanceId);

      const extraContent = {};
      if ("notes" in patch) {
        extraContent.notes = patch.notes;
      }

      let isRescheduleOp = false;
      let clearedReschedule = false;
      if ("rescheduledTo" in patch) {
        isRescheduleOp = true;
        const rawTarget = patch.rescheduledTo;
        const defaultDeadline =
          dateStr + (template?.metadata?.deadlineTime ? `T${template.metadata.deadlineTime}` : "");
        if (!rawTarget || rawTarget === dateStr || rawTarget === defaultDeadline) {
          extraContent.rescheduledTo = undefined;
          clearedReschedule = true;
        } else {
          extraContent.rescheduledTo = rawTarget;
        }
      }

      pushUndoSnapshot(
        get,
        set,
        isRescheduleOp ? "reschedule recurring task" : "edit recurring task note"
      );

      const nextInstance = buildRecurringInstanceBlock(
        templateId,
        dateStr,
        existingInstance ? undefined : (vTask.content?.subtasks ?? []),
        existingInstance,
        extraContent
      );

      set((state) => ({
        error: undefined,
        blocks: sortBlocks([
          ...state.blocks.filter((b) => b.id !== instanceId),
          nextInstance
        ])
      }));

      if (isRescheduleOp) {
        await persistBlockNow(nextInstance.id, nextInstance);
        get().setNotification(
          clearedReschedule ? "Occurrence date reset" : "Occurrence rescheduled"
        );
      } else {
        scheduleBlockWrite(nextInstance.id, nextInstance);
      }
    },

    restartRepeatedTask: async (templateId) => {
      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return null;
      return cloneRepeatedTaskTemplate(template, {
        undoLabel: "restart recurring task",
        title: template.content?.title || "Recurring Task",
        extraMeta: { restartedFromId: templateId },
        notification: "Recurring schedule restarted"
      });
    },

    duplicateRepeatedTask: async (templateId) => {
      const template = get().blocks.find(
        (b) => b.id === templateId && b.type === "recurring_template"
      );
      if (!template) return null;
      return cloneRepeatedTaskTemplate(template, {
        undoLabel: "duplicate recurring task",
        title: `${template.content?.title || "Recurring Task"} (Copy)`,
        notification: "Recurring schedule duplicated"
      });
    }
  };

  async function cloneRepeatedTaskTemplate(
    template,
    { undoLabel, title, extraMeta = {}, notification }
  ) {
    pushUndoSnapshot(get, set, undoLabel);
    const today = todayIso();
    const createdAt = nowIso();
    const clonedSubtasks = (template.content?.subtasks || []).map((s) => ({
      id: createId("subtask"),
      text: s.text || "",
      completed: false
    }));

    const newTemplate = {
      id: createId("block"),
      pageId: "system-recurring",
      type: "recurring_template",
      order: 0,
      content: {
        title,
        notes: template.content?.notes || "",
        subtasks: clonedSubtasks
      },
      metadata: stripUndefinedKeys({
        status: "active",
        priority: template.metadata?.priority || "medium",
        recurrence: template.metadata?.recurrence || "daily",
        customInterval: template.metadata?.customInterval,
        customUnit: template.metadata?.customUnit,
        daysOfWeek: template.metadata?.daysOfWeek,
        startDate: today,
        deadlineTime: template.metadata?.deadlineTime,
        ...extraMeta,
        createdAt,
        updatedAt: createdAt
      })
    };

    set((state) => ({
      blocks: sortBlocks([...state.blocks, newTemplate])
    }));
    await db.blocks.put(newTemplate);
    await enqueueMutations([
      {
        entity: "block",
        entityId: newTemplate.id,
        operation: "upsert",
        payload: newTemplate
      }
    ]);
    get().setNotification(notification);
    return newTemplate;
  }
};
