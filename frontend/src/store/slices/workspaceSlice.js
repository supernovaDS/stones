import { db } from "../../db/schema";
import { enqueueMutations } from "../../sync/syncQueue";
import { getArchivedPageIds, parseTimestampMs } from "../../utils/helpers";
import { getVirtualTasksForDate } from "../../utils/recurrence";
import {
  capRecentlyDeleted,
  checkAndEndExpiredRecurringTasks,
  createId,
  deduplicateSections,
  defaultDensity,
  defaultSidebarHidden,
  defaultTheme,
  getUniquePageTitle,
  makeDeletedItem,
  normalizeBlock,
  normalizeDeletedPagesBin,
  normalizeDensity,
  nowIso,
  parseVirtualTaskId,
  pruneClipboardIds,
  pushUndoSnapshot,
  resetUndoDebounce,
  seedData,
  sortBlocks,
  sortSections
} from "../storeHelpers";
import { clearPendingBlockWrites } from "./blockSlice";

let _ensureWorkspacePromise = null;

function mergeByTimestamp(dbItems, memItems, getUpdatedAt) {
  const memMap = new Map(memItems.map((item) => [item.id, item]));
  return dbItems.map((dbItem) => {
    const memItem = memMap.get(dbItem.id);
    if (!memItem) return dbItem;
    const memMs = parseTimestampMs(getUpdatedAt(memItem));
    const dbMs = parseTimestampMs(getUpdatedAt(dbItem));
    if (memMs && memMs > dbMs) return memItem;
    return dbItem;
  });
}

export const createWorkspaceSlice = (set, get) => ({
  workspaces: [],
  sections: [],
  pages: [],
  view: "workspace",
  activePageId: undefined,
  selectedTaskId: undefined,
  loading: true,
  taskModalParams: null,

  setView: (view) => set({ view }),

  setActivePage: (pageId) => {
    set({ activePageId: pageId });
    get().setView("workspace");
  },

  setSelectedTask: (taskId) => set({ selectedTaskId: taskId }),
  openTaskModal: (params = {}) => set({ taskModalParams: params }),
  closeTaskModal: () => set({ taskModalParams: null }),

  resetWorkspaceState: () => {
    clearPendingBlockWrites();
    resetUndoDebounce();
    _ensureWorkspacePromise = null;
    set({
      workspaces: [],
      sections: [],
      pages: [],
      blocks: [],
      activePageId: undefined,
      selectedTaskId: undefined,
      taskModalParams: null,
      undoStack: [],
      clipboard: [],
      recentlyDeleted: [],
      deletedPagesBin: [],
      error: undefined,
      loading: false
    });
  },

  ensureDefaultWorkspace: async () => {
    if (_ensureWorkspacePromise) {
      return _ensureWorkspacePromise;
    }

    _ensureWorkspacePromise = (async () => {
      const existingWorkspaces = await db.workspaces.toArray();
      if (existingWorkspaces.length > 0) {
        if (get().workspaces.length === 0) {
          const existingSections = await db.sections.toArray();
          set((state) => ({
            workspaces: state.workspaces.length > 0 ? state.workspaces : existingWorkspaces,
            sections:
              state.sections.length > 0 ? state.sections : sortSections(existingSections)
          }));
        }
        return existingWorkspaces[0];
      }

      const seed = seedData();
      await db.transaction("rw", db.workspaces, db.sections, async () => {
        await db.workspaces.put(seed.workspace);
        await db.sections.put(seed.section);
      });

      await enqueueMutations([
        {
          entity: "workspace",
          entityId: seed.workspace.id,
          operation: "upsert",
          payload: seed.workspace
        },
        {
          entity: "section",
          entityId: seed.section.id,
          operation: "upsert",
          payload: seed.section
        }
      ]);

      set((state) => ({
        workspaces: state.workspaces.length > 0 ? state.workspaces : [seed.workspace],
        sections: state.sections.length > 0 ? state.sections : [seed.section]
      }));

      return seed.workspace;
    })();

    try {
      return await _ensureWorkspacePromise;
    } finally {
      _ensureWorkspacePromise = null;
    }
  },

  initialize: async ({ skipSeed = false } = {}) => {
    set({ loading: true, error: undefined });

    try {
      let [workspaces, sections, pages, blocks] = await Promise.all([
        db.workspaces.toArray(),
        db.sections.toArray(),
        db.pages.toArray(),
        db.blocks.toArray()
      ]);

      if (workspaces.length === 0 && !skipSeed) {
        const seed = seedData();
        await db.transaction("rw", db.workspaces, db.sections, async () => {
          await db.workspaces.add(seed.workspace);
          await db.sections.add(seed.section);
        });

        workspaces = [seed.workspace];
        sections = [seed.section];
        pages = [];
        blocks = [];
      }

      sections = await deduplicateSections(sections);
      pages = await db.pages.toArray();

      let sidebarHidden = defaultSidebarHidden();
      let theme = defaultTheme();
      let density = defaultDensity();
      let deletedPagesBin = [];
      let savedActivePageId = null;

      try {
        const sidebarRecord = await db.settings?.get("sidebarHidden");
        if (sidebarRecord) sidebarHidden = sidebarRecord.value;

        const themeRecord = await db.settings?.get("theme");
        if (themeRecord) theme = themeRecord.value;

        const densityRecord = await db.settings?.get("density");
        if (densityRecord) density = normalizeDensity(densityRecord.value);

        const activePageRecord = await db.settings?.get("activePageId");
        if (activePageRecord) savedActivePageId = activePageRecord.value;

        const binRecord = await db.settings?.get("deletedPagesBin");
        if (binRecord) {
          const parsedBin = Array.isArray(binRecord.value) ? binRecord.value : [];
          const activeBin = normalizeDeletedPagesBin(parsedBin);

          if (activeBin.length !== parsedBin.length) {
            await db.settings.put({ key: "deletedPagesBin", value: activeBin });
          }
          deletedPagesBin = activeBin;
        }
      } catch (err) {
        console.warn("Failed to load settings:", err);
      }

      const activePages = pages.filter((p) => !p.archived);
      const resolvedActivePageId =
        savedActivePageId && activePages.some((p) => p.id === savedActivePageId)
          ? savedActivePageId
          : activePages[0]?.id;

      const processedBlocks = await checkAndEndExpiredRecurringTasks(blocks);
      set({
        workspaces,
        sections: sortSections(sections),
        pages,
        blocks: sortBlocks(processedBlocks.map(normalizeBlock)),
        activePageId: resolvedActivePageId,
        sidebarHidden,
        theme,
        density,
        deletedPagesBin
      });
    } catch (err) {
      console.error("Workspace initialization failed:", err);
      set({ error: err?.message || "Failed to load workspace." });
    } finally {
      set({ loading: false });
    }
  },

  syncDbUpdates: async () => {
    let [dbWorkspaces, dbSections, dbBlocks] = await Promise.all([
      db.workspaces.toArray(),
      db.sections.toArray(),
      db.blocks.toArray()
    ]);

    dbSections = await deduplicateSections(dbSections);
    const dbPages = await db.pages.toArray();
    dbBlocks = await checkAndEndExpiredRecurringTasks(dbBlocks);

    set((state) => {
      const mergedWorkspaces = mergeByTimestamp(
        dbWorkspaces,
        state.workspaces,
        (w) => w.updatedAt || w.createdAt
      );
      const mergedSections = mergeByTimestamp(
        dbSections,
        state.sections,
        (s) => s.updatedAt || s.createdAt
      );
      const mergedPages = mergeByTimestamp(
        dbPages,
        state.pages,
        (p) => p.updatedAt || p.createdAt
      );
      const mergedBlocks = mergeByTimestamp(
        dbBlocks,
        state.blocks,
        (b) => b.metadata?.updatedAt || b.metadata?.createdAt
      ).map(normalizeBlock);

      const archivedPageIds = getArchivedPageIds(mergedPages);
      const activeMergedPages = mergedPages.filter((p) => !p.archived);
      const activePageStillExists =
        state.activePageId && activeMergedPages.some((p) => p.id === state.activePageId);
      const nextActivePageId = activePageStillExists
        ? state.activePageId
        : activeMergedPages[0]?.id;

      const mergedBlockMap = new Map(mergedBlocks.map((b) => [b.id, b]));
      const mergedBlockIds = new Set(mergedBlockMap.keys());

      let nextSelectedTaskId = state.selectedTaskId;
      if (nextSelectedTaskId) {
        const { isVirtual, dateStr } = parseVirtualTaskId(nextSelectedTaskId);
        if (isVirtual) {
          if (
            !dateStr ||
            !getVirtualTasksForDate(dateStr, mergedBlocks).some(
              (t) => t.id === nextSelectedTaskId
            )
          ) {
            nextSelectedTaskId = undefined;
          }
        } else {
          const selectedBlock = mergedBlockMap.get(nextSelectedTaskId);
          if (
            !selectedBlock ||
            selectedBlock.deleted ||
            selectedBlock.metadata?.archived ||
            archivedPageIds.has(selectedBlock.pageId)
          ) {
            nextSelectedTaskId = undefined;
          }
        }
      }

      const nextClipboard = (state.clipboard || []).filter(
        (id) => typeof id === "string" && mergedBlockIds.has(id)
      );

      return {
        workspaces: mergedWorkspaces,
        sections: sortSections(mergedSections),
        pages: mergedPages,
        blocks: sortBlocks(mergedBlocks),
        activePageId: nextActivePageId,
        selectedTaskId: nextSelectedTaskId,
        clipboard: nextClipboard
      };
    });
  },

  createSection: async (title = "New section") => {
    const cleanTitle = (title || "").trim();
    if (!cleanTitle) return;

    if (!get().workspaces[0]?.id) {
      await get().ensureDefaultWorkspace();
    }
    const workspaceId = get().workspaces[0]?.id;
    if (!workspaceId) return;

    pushUndoSnapshot(get, set, "create section");
    const createdAt = nowIso();
    const section = {
      id: createId("section"),
      workspaceId,
      title: cleanTitle,
      order: get().sections.length + 1,
      createdAt,
      updatedAt: createdAt
    };

    set((state) => ({ sections: sortSections([...state.sections, section]) }));
    await db.sections.add(section);
    await enqueueMutations([
      { entity: "section", entityId: section.id, operation: "upsert", payload: section }
    ]);
  },

  renameSection: async (sectionId, title) => {
    const cleanTitle = (title || "").trim();
    if (!cleanTitle) return;
    const updatedAt = nowIso();

    let updatedSection = null;
    set((state) => ({
      sections: state.sections.map((section) => {
        if (section.id !== sectionId) return section;
        updatedSection = { ...section, title: cleanTitle, updatedAt };
        return updatedSection;
      })
    }));

    await db.sections.update(sectionId, { title: cleanTitle, updatedAt });
    if (updatedSection) {
      await enqueueMutations([
        {
          entity: "section",
          entityId: sectionId,
          operation: "upsert",
          payload: updatedSection
        }
      ]);
    }
  },

  deleteSection: async (sectionId) => {
    const section = get().sections.find((s) => s.id === sectionId);
    if (!section) return;

    await get().flushPendingBlockWrites?.();

    pushUndoSnapshot(get, set, `delete ${section.title}`);
    const pagesToDelete = get().pages.filter((p) => p.sectionId === sectionId);
    const pageIds = new Set(pagesToDelete.map((p) => p.id));
    const blocksToDelete = get().blocks.filter((b) => pageIds.has(b.pageId));
    const deletedBlockIds = new Set(blocksToDelete.map((b) => b.id));

    const deletedItem = makeDeletedItem(
      "section",
      `Section "${section.title}"`,
      { section, pages: pagesToDelete, blocks: blocksToDelete },
      get().view
    );

    set((state) => {
      const remainingPages = state.pages.filter((p) => !pageIds.has(p.id));
      const remainingActivePages = remainingPages.filter((p) => !p.archived);
      return {
        sections: state.sections.filter((s) => s.id !== sectionId),
        pages: remainingPages,
        blocks: state.blocks.filter((b) => !pageIds.has(b.pageId)),
        activePageId: pageIds.has(state.activePageId)
          ? remainingActivePages[0]?.id
          : state.activePageId,
        selectedTaskId: deletedBlockIds.has(state.selectedTaskId)
          ? undefined
          : state.selectedTaskId,
        clipboard: pruneClipboardIds(state.clipboard, deletedBlockIds),
        recentlyDeleted: capRecentlyDeleted([deletedItem, ...state.recentlyDeleted])
      };
    });

    await db.transaction("rw", db.sections, db.pages, db.blocks, async () => {
      await db.sections.delete(sectionId);
      if (pagesToDelete.length > 0) {
        await db.pages.bulkDelete(pagesToDelete.map((p) => p.id));
      }
      if (blocksToDelete.length > 0) {
        await db.blocks.bulkDelete(blocksToDelete.map((b) => b.id));
      }
    });

    await enqueueMutations([
      { entity: "section", entityId: sectionId, operation: "delete", payload: section },
      ...pagesToDelete.map((p) => ({
        entity: "page",
        entityId: p.id,
        operation: "delete",
        payload: p
      })),
      ...blocksToDelete.map((b) => ({
        entity: "block",
        entityId: b.id,
        operation: "delete",
        payload: b
      }))
    ]);
  },

  createPage: async (sectionId = null, title = "Untitled page") => {
    if (!get().workspaces[0]?.id) {
      await get().ensureDefaultWorkspace();
    }
    const workspaceId = get().workspaces[0]?.id;
    if (!workspaceId) return;

    pushUndoSnapshot(get, set, "create page");
    const createdAt = nowIso();
    const uniqueTitle = getUniquePageTitle(
      (title || "Untitled page").trim() || "Untitled page",
      get().pages
    );
    const page = {
      id: createId("page"),
      workspaceId,
      sectionId,
      title: uniqueTitle,
      createdAt,
      updatedAt: createdAt
    };

    set((state) => ({
      pages: [...state.pages, page],
      activePageId: page.id,
      view: "workspace"
    }));

    await db.pages.add(page);
    await enqueueMutations([
      { entity: "page", entityId: page.id, operation: "upsert", payload: page }
    ]);
    get().setNotification(`Page "${uniqueTitle}" created`);
  },

  renamePage: async (pageId, title) => {
    const cleanTitle = (title || "").trim();
    if (!cleanTitle) return;
    const updatedAt = nowIso();
    const uniqueTitle = getUniquePageTitle(cleanTitle, get().pages, pageId);

    let updatedPage = null;
    set((state) => ({
      pages: state.pages.map((page) => {
        if (page.id !== pageId) return page;
        updatedPage = { ...page, title: uniqueTitle, updatedAt };
        return updatedPage;
      })
    }));

    await db.pages.update(pageId, { title: uniqueTitle, updatedAt });
    if (updatedPage) {
      await enqueueMutations([
        { entity: "page", entityId: pageId, operation: "upsert", payload: updatedPage }
      ]);
    }
  },

  archivePage: async (pageId) => {
    const page = get().pages.find((item) => item.id === pageId);
    if (!page) return;

    pushUndoSnapshot(get, set, `archive ${page.title}`);
    const updatedAt = nowIso();
    const updatedPage = {
      ...page,
      archived: true,
      archivedAt: updatedAt,
      sectionId: null,
      updatedAt
    };

    const remainingActivePages = get().pages.filter(
      (item) => item.id !== pageId && !item.archived
    );

    const archivedPageBlockIds = new Set(
      get().blocks.filter((b) => b.pageId === pageId).map((b) => b.id)
    );

    set((state) => {
      const nextActiveId =
        state.activePageId === pageId
          ? remainingActivePages[0]?.id || undefined
          : state.activePageId;
      return {
        pages: state.pages.map((p) => (p.id === pageId ? updatedPage : p)),
        activePageId: nextActiveId,
        selectedTaskId: archivedPageBlockIds.has(state.selectedTaskId)
          ? undefined
          : state.selectedTaskId,
        view: nextActiveId ? state.view : "workspace"
      };
    });

    await db.pages.put(updatedPage);
    await enqueueMutations([
      { entity: "page", entityId: pageId, operation: "upsert", payload: updatedPage }
    ]);

    get().setNotification(`Page "${page.title}" archived`);
  },

  unarchivePage: async (pageId, { sectionId = null, newSectionTitle = "" } = {}) => {
    const page = get().pages.find((item) => item.id === pageId);
    if (!page) return;

    pushUndoSnapshot(get, set, `unarchive ${page.title}`);
    const updatedAt = nowIso();
    let targetSectionId = sectionId;
    let createdSection = null;

    if (newSectionTitle && newSectionTitle.trim()) {
      if (!get().workspaces[0]?.id) {
        await get().ensureDefaultWorkspace();
      }
      const workspaceId = get().workspaces[0]?.id;
      if (workspaceId) {
        createdSection = {
          id: createId("section"),
          workspaceId,
          title: newSectionTitle.trim(),
          order: get().sections.length + 1,
          createdAt: updatedAt,
          updatedAt
        };
        targetSectionId = createdSection.id;
      }
    }

    const updatedPage = {
      ...page,
      archived: false,
      archivedAt: undefined,
      sectionId: targetSectionId || null,
      updatedAt
    };

    set((state) => ({
      sections: createdSection
        ? sortSections([...state.sections, createdSection])
        : state.sections,
      pages: state.pages.map((p) => (p.id === pageId ? updatedPage : p)),
      activePageId: pageId,
      view: "workspace",
      unarchiveModalPage: null
    }));

    await db.transaction("rw", db.sections, db.pages, async () => {
      if (createdSection) {
        await db.sections.add(createdSection);
      }
      await db.pages.put(updatedPage);
    });

    const mutations = [
      ...(createdSection
        ? [
            {
              entity: "section",
              entityId: createdSection.id,
              operation: "upsert",
              payload: createdSection
            }
          ]
        : []),
      { entity: "page", entityId: pageId, operation: "upsert", payload: updatedPage }
    ];
    await enqueueMutations(mutations);

    get().setNotification(`Page "${page.title}" restored`);
  },

  deletePage: async (pageId) => {
    const page = get().pages.find((item) => item.id === pageId);
    if (!page) return;

    await get().flushPendingBlockWrites?.();

    pushUndoSnapshot(get, set, `delete ${page.title}`);
    const blocksToDelete = get().blocks.filter((item) => item.pageId === pageId);
    const deletedBlockIds = new Set(blocksToDelete.map((b) => b.id));

    const deletedItem = makeDeletedItem(
      "page",
      `Page "${page.title}"`,
      { page, blocks: blocksToDelete },
      get().view
    );

    const binEntry = {
      id: createId("bin"),
      page,
      blocks: blocksToDelete,
      deletedAt: nowIso()
    };

    const newBin = normalizeDeletedPagesBin([binEntry, ...(get().deletedPagesBin || [])]);

    set((state) => {
      const remainingPages = state.pages.filter((item) => item.id !== pageId);
      const remainingActivePages = remainingPages.filter((item) => !item.archived);
      const nextActiveId =
        state.activePageId === pageId
          ? remainingActivePages[0]?.id || undefined
          : state.activePageId;
      return {
        pages: remainingPages,
        blocks: state.blocks.filter((item) => item.pageId !== pageId),
        activePageId: nextActiveId,
        selectedTaskId: deletedBlockIds.has(state.selectedTaskId)
          ? undefined
          : state.selectedTaskId,
        clipboard: pruneClipboardIds(state.clipboard, deletedBlockIds),
        recentlyDeleted: capRecentlyDeleted([deletedItem, ...state.recentlyDeleted]),
        deletedPagesBin: newBin
      };
    });

    await db.transaction("rw", db.pages, db.blocks, db.settings, async () => {
      await db.pages.delete(pageId);
      if (blocksToDelete.length > 0) {
        await db.blocks.bulkDelete(blocksToDelete.map((b) => b.id));
      }
      await db.settings.put({ key: "deletedPagesBin", value: newBin });
    });

    await enqueueMutations([
      { entity: "page", entityId: pageId, operation: "delete", payload: page },
      ...blocksToDelete.map((block) => ({
        entity: "block",
        entityId: block.id,
        operation: "delete",
        payload: block
      }))
    ]);

    get().setNotification(`Page "${page.title}" moved to trash`);
  }
});
