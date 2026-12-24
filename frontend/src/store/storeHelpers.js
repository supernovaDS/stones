import { db } from "../db/schema";
import { enqueueMutations } from "../sync/syncQueue";
import { toDateInput, todayIso } from "../utils/date";
import { parseTimestampMs } from "../utils/helpers";
import { createUuid } from "../utils/ids";
import {
  finalizePausedRangesForEnd,
  getEffectivePauseDate,
  resolveRecurringEndDate
} from "../utils/recurrence";

export const MAX_RECENTLY_DELETED = 50;
export const RECYCLE_BIN_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const UNSECTIONED_SECTION_ID = "__unsectioned__";
export const SECTION_BANNER_PAGE_ID = "system-section-banners";
export const SECTION_PIN_PAGE_ID = "system-section-pins";
export const PAGE_PIN_PAGE_ID = "system-page-pins";
export const sectionBannerBlockId = (sectionId) => `section_banner_${sectionId}`;
export const sectionPinBlockId = (sectionId) => `section_pin_${sectionId}`;
export const pagePinBlockId = (pageId) => `page_pin_${pageId}`;

export const createId = (prefix) => `${prefix}_${createUuid()}`;
export const nowIso = () => new Date().toISOString();
export const sortBlocks = (blocks) => [...blocks].sort((a, b) => a.order - b.order);
export const sortSections = (sections) => [...sections].sort((a, b) => a.order - b.order);

export const defaultTheme = () => localStorage.getItem("stones-theme") ?? "light";
export const normalizeDensity = (value) => (value === "compact" ? "compact" : "comfortable");
export const defaultDensity = () => normalizeDensity(localStorage.getItem("stones-density"));
export const defaultSidebarHidden = () => localStorage.getItem("stones-sidebar-hidden") === "true";
export const defaultActiveSectionId = () => localStorage.getItem("stones-active-section-id") || null;

export const resolveActiveSectionId = (preferredSectionId, activePageId, pages = [], sections = []) => {
  const activePages = (pages || []).filter((p) => !p.archived);

  if (preferredSectionId === UNSECTIONED_SECTION_ID) {
    return UNSECTIONED_SECTION_ID;
  }
  if (preferredSectionId && (sections || []).some((s) => s.id === preferredSectionId)) {
    return preferredSectionId;
  }

  const activePage = activePageId ? activePages.find((p) => p.id === activePageId) : null;
  if (activePage) {
    if (activePage.sectionId && (sections || []).some((s) => s.id === activePage.sectionId)) {
      return activePage.sectionId;
    }
    if (!activePage.sectionId) {
      return UNSECTIONED_SECTION_ID;
    }
  }

  if ((sections || []).length > 0) {
    return sections[0].id;
  }
  return UNSECTIONED_SECTION_ID;
};

export const capRecentlyDeleted = (items) =>
  Array.isArray(items) ? items.slice(0, MAX_RECENTLY_DELETED) : [];

export const pruneClipboardIds = (clipboard, removedIds) => {
  if (!Array.isArray(clipboard) || clipboard.length === 0) return [];
  if (!removedIds || removedIds.size === 0) {
    return clipboard.filter((id) => typeof id === "string");
  }
  return clipboard.filter((id) => typeof id === "string" && !removedIds.has(id));
};

export const normalizeDeletedPagesBin = (bin, nowMs = Date.now()) => {
  if (!Array.isArray(bin)) return [];
  const cutoffMs = nowMs - RECYCLE_BIN_RETENTION_MS;
  const seenPageIds = new Set();
  const normalized = [];

  for (const item of bin) {
    if (!item || !item.page?.id) continue;
    const deletedMs = parseTimestampMs(item.deletedAt);
    if (!deletedMs || deletedMs < cutoffMs) continue;
    if (seenPageIds.has(item.page.id)) continue;
    seenPageIds.add(item.page.id);
    normalized.push(item);
  }

  return normalized;
};

export const getUniquePageTitle = (baseTitle, existingPages, excludeId = null) => {
  let title = baseTitle;
  let counter = 1;
  while (existingPages.some((p) => p.title === title && p.id !== excludeId)) {
    title = `${baseTitle} (${counter})`;
    counter++;
  }
  return title;
};

export const seedData = () => {
  const createdAt = nowIso();
  const workspace = {
    id: createId("workspace"),
    title: "Personal Workspace",
    createdAt,
    updatedAt: createdAt
  };
  const section = {
    id: createId("section"),
    workspaceId: workspace.id,
    title: "General",
    order: 1,
    createdAt,
    updatedAt: createdAt
  };
  return { workspace, section };
};

export const deduplicateSections = async (sections) => {
  if (!sections || sections.length <= 1) return sections;
  const ordered = [...sections].sort((a, b) => {
    const timeDiff = parseTimestampMs(a.createdAt) - parseTimestampMs(b.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return String(a.id).localeCompare(String(b.id));
  });
  const seen = new Map();
  const keep = [];
  const duplicates = [];

  for (const sec of ordered) {
    const key = `${sec.workspaceId || "default"}_${(sec.title || "").trim().toLowerCase()}`;
    if (seen.has(key)) {
      duplicates.push({ duplicate: sec, target: seen.get(key) });
    } else {
      seen.set(key, sec);
      keep.push(sec);
    }
  }

  if (duplicates.length > 0) {
    const updatedAt = nowIso();
    const pagesToSync = [];

    await db.transaction("rw", db.sections, db.pages, async () => {
      const duplicateIds = duplicates.map(({ duplicate }) => duplicate.id);
      await db.sections.bulkDelete(duplicateIds);

      for (const { duplicate, target } of duplicates) {
        const orphanPages = await db.pages.where("sectionId").equals(duplicate.id).toArray();
        const primary = target || keep[0];
        if (primary && orphanPages.length > 0) {
          for (const p of orphanPages) {
            pagesToSync.push({ ...p, sectionId: primary.id, updatedAt });
          }
        }
      }

      if (pagesToSync.length > 0) {
        await db.pages.bulkPut(pagesToSync);
      }
    });

    await enqueueMutations([
      ...duplicates.map(({ duplicate }) => ({
        entity: "section",
        entityId: duplicate.id,
        operation: "delete",
        payload: duplicate
      })),
      ...pagesToSync.map((p) => ({
        entity: "page",
        entityId: p.id,
        operation: "upsert",
        payload: p
      }))
    ]);
  }

  return keep;
};

const addBlockQueues = new Map();

export const addBlock = async (get, set, pageId, type, content, metadata = {}, extra = {}) => {
  if (!pageId) return;

  const prev = addBlockQueues.get(pageId) || Promise.resolve();
  const task = prev
    .catch(() => {})
    .then(async () => {
      pushUndoSnapshot(get, set, `create ${type}`);

      let createdBlock = null;
      set((current) => {
        const order =
          Math.max(
            0,
            ...current.blocks
              .filter((block) => block.pageId === pageId)
              .map((block) => block.order)
          ) + 1;
        const createdAt = nowIso();
        createdBlock = {
          id: createId("block"),
          pageId,
          type,
          order,
          content,
          metadata: { createdAt, updatedAt: createdAt, ...metadata },
          ...extra
        };
        return { blocks: sortBlocks([...current.blocks, createdBlock]) };
      });

      if (!createdBlock) return;
      await db.blocks.put(createdBlock);
      await enqueueMutations([
        { entity: "block", entityId: createdBlock.id, operation: "upsert", payload: createdBlock }
      ]);
      get().setNotification(`${type.charAt(0).toUpperCase() + type.slice(1)} added`);
    });

  addBlockQueues.set(pageId, task);
  try {
    await task;
  } finally {
    if (addBlockQueues.get(pageId) === task) {
      addBlockQueues.delete(pageId);
    }
  }
};

export const normalizeBlock = (block) => {
  if (block.type !== "task") return block;
  return {
    ...block,
    content: {
      title: block.content.title ?? "",
      notes: block.content.notes ?? "",
      subtasks: block.content.subtasks ?? [],
      dependencyIds: block.content.dependencyIds ?? []
    },
    metadata: {
      priority: "medium",
      completed: false,
      ...block.metadata
    }
  };
};

export const makeDeletedItem = (type, label, payload, view) => ({
  id: createId("deleted"),
  type,
  label,
  payload,
  view,
  deletedAt: nowIso()
});

let _lastUndoLabel = null;
let _lastUndoTime = 0;
const UNDO_DEBOUNCE_MS = 1000;

export const pushUndoSnapshot = (get, set, label) => {
  const now = Date.now();
  if (label === _lastUndoLabel && now - _lastUndoTime < UNDO_DEBOUNCE_MS) {
    _lastUndoTime = now;
    return;
  }
  _lastUndoLabel = label;
  _lastUndoTime = now;

  const state = get();
  const snapshot = {
    id: createId("undo"),
    label,
    createdAt: nowIso(),
    data: {
      workspaces: state.workspaces,
      sections: state.sections,
      pages: state.pages,
      blocks: state.blocks,
      activePageId: state.activePageId,
      view: state.view
    }
  };
  set((current) => ({
    undoStack: [snapshot, ...(current.undoStack || [])].slice(0, 30)
  }));
};

export const resetUndoDebounce = () => {
  _lastUndoLabel = null;
  _lastUndoTime = 0;
};

async function syncTableDiff(table, targetRows) {
  const rows = targetRows ?? [];
  const existingRows = await table.toArray();
  const existingById = new Map(existingRows.map((row) => [row.id, row]));
  const targetIds = new Set(rows.map((row) => row.id));

  const toDelete = existingRows
    .filter((row) => !targetIds.has(row.id))
    .map((row) => row.id);
  const toPut = rows.filter((row) => {
    const existing = existingById.get(row.id);
    if (!existing) return true;
    if (existing === row) return false;
    return JSON.stringify(existing) !== JSON.stringify(row);
  });

  if (toDelete.length > 0) {
    await table.bulkDelete(toDelete);
  }
  if (toPut.length > 0) {
    await table.bulkPut(toPut);
  }
}

export const replaceWorkspaceData = async (data) => {
  await db.transaction(
    "rw",
    db.workspaces,
    db.sections,
    db.pages,
    db.blocks,
    async () => {
      await syncTableDiff(db.workspaces, data.workspaces ?? []);
      await syncTableDiff(db.sections, data.sections ?? []);
      await syncTableDiff(db.pages, data.pages ?? []);
      await syncTableDiff(db.blocks, data.blocks ?? []);
    }
  );
};

export const parseVirtualTaskId = (taskId) => {
  if (!taskId || !taskId.startsWith("virtual_")) return { isVirtual: false };
  const cleaned = taskId.substring("virtual_".length);
  const lastUnderscore = cleaned.lastIndexOf("_");
  if (lastUnderscore === -1) return { isVirtual: false };
  const templateId = cleaned.substring(0, lastUnderscore);
  const dateStr = cleaned.substring(lastUnderscore + 1);
  return { isVirtual: true, templateId, dateStr };
};

export const buildRecurringInstanceBlock = (
  templateId,
  dateStr,
  subtasksPatch,
  existingInstance = null
) => {
  const instanceId = `instance_${templateId}_${dateStr}`;
  const updatedAt = nowIso();
  if (!existingInstance) {
    return {
      id: instanceId,
      pageId: "system-recurring-instances",
      type: "recurring_instance",
      order: 0,
      content: {
        templateId,
        dateStr,
        subtasks: subtasksPatch
      },
      metadata: {
        createdAt: updatedAt,
        updatedAt
      }
    };
  }
  return {
    ...existingInstance,
    content: {
      ...existingInstance.content,
      subtasks: subtasksPatch
    },
    metadata: {
      ...existingInstance.metadata,
      updatedAt
    }
  };
};

export const upsertRecurringInstance = async (templateId, dateStr, subtasksPatch, get, set) => {
  const instanceId = `instance_${templateId}_${dateStr}`;
  let instance = null;
  set((state) => {
    const existing = state.blocks.find((b) => b.id === instanceId);
    instance = buildRecurringInstanceBlock(templateId, dateStr, subtasksPatch, existing);
    return {
      blocks: sortBlocks([
        ...state.blocks.filter((b) => b.id !== instanceId),
        instance
      ])
    };
  });
  await db.blocks.put(instance);
  await enqueueMutations([
    { entity: "block", entityId: instance.id, operation: "upsert", payload: instance }
  ]);
};

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export const fileToDataUrl = async (file) => {
  if (!file) throw new Error("Choose an image first.");
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    throw new Error("Please select a JPG, PNG, WebP, or GIF image.");
  }
  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error("Images must be 10 MB or smaller.");
  }

  let targetFile = file;
  if (file.type !== "image/gif" && file.size > 300 * 1024) {
    try {
      const { default: imageCompression } = await import("browser-image-compression");
      targetFile = await imageCompression(file, {
        maxSizeMB: 0.8,
        maxWidthOrHeight: 1800,
        useWebWorker: true,
        initialQuality: 0.85
      });
    } catch {
      targetFile = file;
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(targetFile);
  });
};

export const checkAndEndExpiredRecurringTasks = async (blocks) => {
  const today = todayIso();
  const updatedBlocks = [];
  const templatesToUpdate = [];

  for (const block of blocks) {
    if (block.type === "recurring_template" && !block.deleted) {
      const status = block.metadata?.status || "active";
      const existingEndDate = block.metadata?.endDate
        ? toDateInput(block.metadata.endDate)
        : null;
      const pauseDate = getEffectivePauseDate(block.metadata);
      const isExpired = status !== "ended" && Boolean(existingEndDate) && today > existingEndDate;
      const needsEndedPauseClamp =
        status === "ended" &&
        Boolean(pauseDate) &&
        (!existingEndDate || pauseDate < existingEndDate);

      if (isExpired || needsEndedPauseClamp) {
        const nextEndDate = isExpired
          ? resolveRecurringEndDate(block.metadata, existingEndDate)
          : pauseDate;
        const nextMeta = {
          ...block.metadata,
          status: "ended",
          endDate: nextEndDate,
          updatedAt: nowIso()
        };
        delete nextMeta.pausedAt;
        const finalizedRanges = finalizePausedRangesForEnd(block.metadata?.pausedRanges);
        if (finalizedRanges) {
          nextMeta.pausedRanges = finalizedRanges;
        } else {
          delete nextMeta.pausedRanges;
        }
        const updated = {
          ...block,
          metadata: nextMeta
        };
        templatesToUpdate.push(updated);
        updatedBlocks.push(updated);
      } else {
        updatedBlocks.push(block);
      }
    } else {
      updatedBlocks.push(block);
    }
  }

  if (templatesToUpdate.length > 0) {
    await db.transaction("rw", db.blocks, async () => {
      await db.blocks.bulkPut(templatesToUpdate);
    });
    await enqueueMutations(
      templatesToUpdate.map((t) => ({
        entity: "block",
        entityId: t.id,
        operation: "upsert",
        payload: t
      }))
    );
  }

  return updatedBlocks;
};
