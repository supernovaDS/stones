import { db } from "../../db/schema";
import { enqueueMutations } from "../../sync/syncQueue";
import { parseTimestampMs } from "../../utils/helpers";
import {
  normalizeBlock,
  normalizeDeletedPagesBin,
  nowIso,
  pruneClipboardIds,
  pushUndoSnapshot,
  replaceWorkspaceData,
  resetUndoDebounce,
  sortBlocks,
  sortSections
} from "../storeHelpers";

let isUndoing = false;

function diffEntityCollection(entity, snapshotItems, currentItems, isBlock, updatedAt, isPreservedRemote) {
  const snapList = snapshotItems ?? [];
  const currentList = currentItems ?? [];
  const currentMap = new Map(currentList.map((item) => [item.id, item]));
  const snapIdSet = new Set(snapList.map((item) => item.id));

  const finalList = [];
  const mutations = [];

  for (const snapItem of snapList) {
    const currentItem = currentMap.get(snapItem.id);
    if (!currentItem) {
      const restored = isBlock
        ? { ...snapItem, metadata: { ...snapItem.metadata, updatedAt } }
        : { ...snapItem, updatedAt };
      finalList.push(restored);
      mutations.push({
        entity,
        entityId: restored.id,
        operation: "upsert",
        payload: restored
      });
    } else if (
      currentItem !== snapItem &&
      JSON.stringify(currentItem) !== JSON.stringify(snapItem)
    ) {
      const reverted = isBlock
        ? { ...snapItem, metadata: { ...snapItem.metadata, updatedAt } }
        : { ...snapItem, updatedAt };
      finalList.push(reverted);
      mutations.push({
        entity,
        entityId: reverted.id,
        operation: "upsert",
        payload: reverted
      });
    } else {
      finalList.push(currentItem);
    }
  }

  for (const currentItem of currentList) {
    if (!snapIdSet.has(currentItem.id)) {
      if (isPreservedRemote(currentItem.id)) {
        finalList.push(currentItem);
      } else {
        mutations.push({
          entity,
          entityId: currentItem.id,
          operation: "delete",
          payload: currentItem
        });
      }
    }
  }

  return { finalList, mutations };
}

async function restorePageEntry(
  { page, blocks },
  { get, set, itemIdToRemove = null, binIdToRemove = null, activatePage = false }
) {
  const updatedAt = nowIso();
  const state = get();
  const sectionExists = state.sections.some((s) => s.id === page.sectionId);
  const restoredPage = {
    ...page,
    sectionId: sectionExists ? page.sectionId : null,
    updatedAt
  };
  const restoredBlocks = (blocks || []).map((b) => ({
    ...b,
    metadata: { ...b.metadata, updatedAt }
  }));

  const newBin = normalizeDeletedPagesBin(
    (state.deletedPagesBin || []).filter(
      (b) => b.id !== binIdToRemove && b.page?.id !== restoredPage.id
    )
  );

  await db.transaction("rw", db.pages, db.blocks, db.settings, async () => {
    await db.pages.put(restoredPage);
    if (restoredBlocks.length > 0) {
      await db.blocks.bulkPut(restoredBlocks);
    }
    await db.settings.put({ key: "deletedPagesBin", value: newBin });
  });

  await enqueueMutations([
    { entity: "page", entityId: restoredPage.id, operation: "upsert", payload: restoredPage },
    ...restoredBlocks.map((b) => ({
      entity: "block",
      entityId: b.id,
      operation: "upsert",
      payload: b
    }))
  ]);

  set((current) => {
    const existingPagesWithoutDup = current.pages.filter((p) => p.id !== restoredPage.id);
    const restoredBlockIds = new Set(restoredBlocks.map((b) => b.id));
    const existingBlocksWithoutDup = current.blocks.filter((b) => !restoredBlockIds.has(b.id));

    return {
      pages: [...existingPagesWithoutDup, restoredPage],
      blocks: sortBlocks([
        ...existingBlocksWithoutDup,
        ...restoredBlocks.map(normalizeBlock)
      ]),
      ...(activatePage ? { activePageId: restoredPage.id } : {}),
      deletedPagesBin: newBin,
      recentlyDeleted: current.recentlyDeleted.filter(
        (entry) =>
          entry.id !== itemIdToRemove &&
          !(entry.type === "page" && entry.payload?.page?.id === restoredPage.id)
      )
    };
  });

  return restoredPage;
}

export const createRecoverySlice = (set, get) => ({
  undoStack: [],
  recentlyDeleted: [],
  deletedPagesBin: [],
  clipboard: [],

  undoLastChange: async () => {
    if (isUndoing) return;
    isUndoing = true;

    try {
      await get().flushPendingBlockWrites?.();

      const stack = get().undoStack;
      const [snapshot, ...rest] = stack;
      if (!snapshot) return;

      // Pop eagerly before async persistence to prevent double-undo races
      set({ undoStack: rest });

      const currentState = get();
      const updatedAt = nowIso();
      const snapshotCreatedMs = parseTimestampMs(snapshot.createdAt);

      const metaRows = await db.sync_meta.toArray();
      const pulledAtById = new Map();
      for (const row of metaRows) {
        if (row?.id && !String(row.id).startsWith("cursor_") && row.pulledAt) {
          pulledAtById.set(row.id, parseTimestampMs(row.pulledAt));
        }
      }
      const isPreservedRemote = (id) => (pulledAtById.get(id) || 0) > snapshotCreatedMs;

      const wsDiff = diffEntityCollection(
        "workspace",
        snapshot.data.workspaces ?? currentState.workspaces,
        currentState.workspaces,
        false,
        updatedAt,
        isPreservedRemote
      );
      const secDiff = diffEntityCollection(
        "section",
        snapshot.data.sections,
        currentState.sections,
        false,
        updatedAt,
        isPreservedRemote
      );
      const pageDiff = diffEntityCollection(
        "page",
        snapshot.data.pages,
        currentState.pages,
        false,
        updatedAt,
        isPreservedRemote
      );
      const blockDiff = diffEntityCollection(
        "block",
        snapshot.data.blocks,
        currentState.blocks,
        true,
        updatedAt,
        isPreservedRemote
      );

      const nextData = {
        workspaces: wsDiff.finalList,
        sections: secDiff.finalList,
        pages: pageDiff.finalList,
        blocks: blockDiff.finalList
      };

      await replaceWorkspaceData(nextData);

      const mutations = [
        ...wsDiff.mutations,
        ...secDiff.mutations,
        ...pageDiff.mutations,
        ...blockDiff.mutations
      ];
      if (mutations.length > 0) {
        await enqueueMutations(mutations);
      }

      const restoredSectionIds = new Set(secDiff.finalList.map((s) => s.id));
      const restoredPageIds = new Set(pageDiff.finalList.map((p) => p.id));
      const restoredBlockIds = new Set(blockDiff.finalList.map((b) => b.id));

      const currentBin = currentState.deletedPagesBin || [];
      const nextBin = currentBin.filter((b) => !restoredPageIds.has(b.page?.id));
      if (nextBin.length !== currentBin.length) {
        await db.settings.put({ key: "deletedPagesBin", value: nextBin });
      }

      const nextRecentlyDeleted = (currentState.recentlyDeleted || []).filter((entry) => {
        if (entry.type === "block" && restoredBlockIds.has(entry.payload?.block?.id)) {
          return false;
        }
        if (entry.type === "page" && restoredPageIds.has(entry.payload?.page?.id)) {
          return false;
        }
        if (entry.type === "section" && restoredSectionIds.has(entry.payload?.section?.id)) {
          return false;
        }
        return true;
      });

      const activePages = pageDiff.finalList.filter((p) => !p.archived);
      const snapActivePageId = snapshot.data.activePageId;
      const nextActivePageId =
        snapActivePageId && activePages.some((p) => p.id === snapActivePageId)
          ? snapActivePageId
          : activePages[0]?.id;

      const nextClipboard = pruneClipboardIds(
        currentState.clipboard,
        new Set(
          (currentState.clipboard || []).filter((id) => !restoredBlockIds.has(id))
        )
      );

      set({
        workspaces: wsDiff.finalList,
        sections: sortSections(secDiff.finalList),
        pages: pageDiff.finalList,
        blocks: sortBlocks(blockDiff.finalList.map(normalizeBlock)),
        activePageId: nextActivePageId,
        view: snapshot.data.view ?? currentState.view,
        selectedTaskId: undefined,
        clipboard: nextClipboard,
        recentlyDeleted: nextRecentlyDeleted,
        deletedPagesBin: nextBin
      });

      resetUndoDebounce();
      get().setNotification(`Undid ${snapshot.label}`);
    } catch (err) {
      console.error("Undo failed:", err);
      get().setError(`Undo failed: ${err.message}`);
    } finally {
      isUndoing = false;
    }
  },

  restoreDeletedItem: async (itemId) => {
    const item = get().recentlyDeleted.find((entry) => entry.id === itemId);
    if (!item) return;

    pushUndoSnapshot(get, set, `restore ${item.label}`);
    const updatedAt = nowIso();

    if (item.type === "block") {
      const restoredBlock = {
        ...item.payload.block,
        metadata: { ...item.payload.block.metadata, updatedAt }
      };
      await db.blocks.put(restoredBlock);
      await enqueueMutations([
        { entity: "block", entityId: restoredBlock.id, operation: "upsert", payload: restoredBlock }
      ]);
      set((state) => ({
        blocks: sortBlocks([
          ...state.blocks.filter((b) => b.id !== restoredBlock.id),
          normalizeBlock(restoredBlock)
        ]),
        recentlyDeleted: state.recentlyDeleted.filter((entry) => entry.id !== itemId)
      }));
    } else if (item.type === "page") {
      await restorePageEntry(
        { page: item.payload.page, blocks: item.payload.blocks },
        { get, set, itemIdToRemove: itemId, activatePage: false }
      );
    } else if (item.type === "section") {
      const restoredSection = { ...item.payload.section, updatedAt };
      const restoredPages = (item.payload.pages ?? []).map((p) => ({ ...p, updatedAt }));
      const restoredBlocks = (item.payload.blocks ?? []).map((b) => ({
        ...b,
        metadata: { ...b.metadata, updatedAt }
      }));

      const restoredPageIds = new Set(restoredPages.map((p) => p.id));
      const restoredBlockIds = new Set(restoredBlocks.map((b) => b.id));
      const newBin = normalizeDeletedPagesBin(
        (get().deletedPagesBin || []).filter((b) => !restoredPageIds.has(b.page?.id))
      );

      await db.transaction("rw", db.sections, db.pages, db.blocks, db.settings, async () => {
        await db.sections.put(restoredSection);
        if (restoredPages.length > 0) await db.pages.bulkPut(restoredPages);
        if (restoredBlocks.length > 0) await db.blocks.bulkPut(restoredBlocks);
        await db.settings.put({ key: "deletedPagesBin", value: newBin });
      });

      await enqueueMutations([
        {
          entity: "section",
          entityId: restoredSection.id,
          operation: "upsert",
          payload: restoredSection
        },
        ...restoredPages.map((p) => ({
          entity: "page",
          entityId: p.id,
          operation: "upsert",
          payload: p
        })),
        ...restoredBlocks.map((b) => ({
          entity: "block",
          entityId: b.id,
          operation: "upsert",
          payload: b
        }))
      ]);

      set((state) => ({
        sections: sortSections([
          ...state.sections.filter((s) => s.id !== restoredSection.id),
          restoredSection
        ]),
        pages: [
          ...state.pages.filter((p) => !restoredPageIds.has(p.id)),
          ...restoredPages
        ],
        blocks: sortBlocks([
          ...state.blocks.filter((b) => !restoredBlockIds.has(b.id)),
          ...restoredBlocks.map(normalizeBlock)
        ]),
        deletedPagesBin: newBin,
        recentlyDeleted: state.recentlyDeleted.filter(
          (entry) =>
            entry.id !== itemId &&
            !(entry.type === "page" && restoredPageIds.has(entry.payload?.page?.id))
        )
      }));
    }

    get().setNotification(`${item.label} restored`);
  },

  dismissDeletedItem: (itemId) =>
    set((state) => ({
      recentlyDeleted: state.recentlyDeleted.filter((entry) => entry.id !== itemId)
    })),

  restorePageFromBin: async (binId) => {
    const entry = (get().deletedPagesBin || []).find((b) => b.id === binId);
    if (!entry || !entry.page) return;

    pushUndoSnapshot(get, set, `restore page ${entry.page?.title}`);
    const restoredPage = await restorePageEntry(
      { page: entry.page, blocks: entry.blocks },
      { get, set, binIdToRemove: binId, activatePage: true }
    );

    get().setNotification(`Page "${restoredPage.title}" restored`);
  },

  permanentlyDeletePageFromBin: async (binId) => {
    const currentBin = get().deletedPagesBin || [];
    const targetEntry = currentBin.find((b) => b.id === binId);
    const targetPageId = targetEntry?.page?.id;
    const newBin = currentBin.filter((b) => b.id !== binId);

    await db.settings.put({ key: "deletedPagesBin", value: newBin });
    set((state) => ({
      deletedPagesBin: newBin,
      recentlyDeleted: targetPageId
        ? state.recentlyDeleted.filter(
            (item) => !(item.type === "page" && item.payload?.page?.id === targetPageId)
          )
        : state.recentlyDeleted
    }));
    get().setNotification("Page permanently deleted");
  }
});
