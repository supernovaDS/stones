import { db } from "../db/schema";
import { parseTimestampMs } from "../utils/helpers";

const nowIso = () => new Date().toISOString();

/**
 * Enqueue a batch of mutations into the sync queue in a single transaction.
 * Coalesces against existing pending OR failed entries for the same (entity, entityId),
 * resetting superseded rows back to pending with cleared retry/error state.
 *
 * @param {Array<{ entity: "workspace"|"section"|"page"|"block", entityId: string, operation: "upsert"|"delete", payload: object }>} mutations
 * @param {{ notify?: boolean }} [options]
 */
export async function enqueueMutations(mutations, { notify = true } = {}) {
  if (!Array.isArray(mutations) || mutations.length === 0) return;

  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const coalesced = new Map();
  for (const mutation of mutations) {
    if (!mutation || !mutation.entity || !mutation.entityId) continue;
    const key = `${mutation.entity}:${mutation.entityId}`;
    const operation = mutation.operation === "delete" ? "delete" : "upsert";
    const payload = mutation.payload || {};
    let finalPayload = {
      ...payload,
      id: payload?.id || mutation.entityId,
      deleted: operation === "delete" ? true : Boolean(payload?.deleted)
    };
    if (operation === "delete") {
      if (mutation.entity === "block") {
        const existingMs = parseTimestampMs(
          payload?.metadata?.updatedAt || payload?.metadata?.createdAt
        );
        const deleteIso = new Date(Math.max(nowMs, existingMs + 1)).toISOString();
        finalPayload = {
          ...finalPayload,
          metadata: {
            ...(payload?.metadata || {}),
            updatedAt: deleteIso
          }
        };
      } else {
        const existingMs = parseTimestampMs(payload?.updatedAt || payload?.createdAt);
        const deleteIso = new Date(Math.max(nowMs, existingMs + 1)).toISOString();
        finalPayload = {
          ...finalPayload,
          updatedAt: deleteIso
        };
      }
    }
    coalesced.set(key, {
      entity: mutation.entity,
      entityId: mutation.entityId,
      operation,
      payload: finalPayload
    });
  }

  if (coalesced.size === 0) return;

  const uniqueEntityIds = [...new Set([...coalesced.values()].map((m) => m.entityId))];

  await db.transaction("rw", db.sync_queue, async () => {
    const existingRows = await db.sync_queue
      .where("entityId")
      .anyOf(uniqueEntityIds)
      .filter((item) => item.status === "pending" || item.status === "failed")
      .toArray();

    const existingByKey = new Map();
    const duplicateIdsToDelete = [];
    for (const row of existingRows) {
      const key = `${row.entity}:${row.entityId}`;
      if (!existingByKey.has(key)) {
        existingByKey.set(key, row);
      } else {
        duplicateIdsToDelete.push(row.id);
      }
    }

    const toPut = [];
    const toAdd = [];

    for (const [key, entry] of coalesced.entries()) {
      const existing = existingByKey.get(key);
      if (existing) {
        const existingMs = parseTimestampMs(existing.updatedAt);
        const nextUpdatedAt =
          existingMs >= nowMs ? new Date(existingMs + 1).toISOString() : now;
        toPut.push({
          ...existing,
          operation: entry.operation,
          payload: entry.payload,
          status: "pending",
          attempts: 0,
          error: "",
          updatedAt: nextUpdatedAt,
          nextAttemptAt: now
        });
      } else {
        toAdd.push({
          entity: entry.entity,
          entityId: entry.entityId,
          operation: entry.operation,
          payload: entry.payload,
          status: "pending",
          attempts: 0,
          error: "",
          createdAt: now,
          updatedAt: now,
          nextAttemptAt: now
        });
      }
    }

    if (duplicateIdsToDelete.length > 0) {
      await db.sync_queue.bulkDelete(duplicateIdsToDelete);
    }
    if (toPut.length > 0) {
      await db.sync_queue.bulkPut(toPut);
    }
    if (toAdd.length > 0) {
      await db.sync_queue.bulkAdd(toAdd);
    }
  });

  if (notify && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("stones-sync-requested"));
  }
}

/**
 * Enqueue a single mutation for any entity type into the sync queue.
 * Delegates to enqueueMutations so coalescing and batching stay unified.
 *
 * @param {"workspace"|"section"|"page"|"block"} entity
 * @param {string} entityId
 * @param {"upsert"|"delete"} operation
 * @param {object} payload - the full local record snapshot
 */
export async function enqueueMutation(entity, entityId, operation, payload) {
  if (!entity || !entityId) return;
  await enqueueMutations([{ entity, entityId, operation, payload }]);
}

/**
 * Return accurate pending and failed counts from db.sync_queue without
 * counting failed rows as pending.
 */
export async function getPendingChanges() {
  const [pendingCount, failedCount] = await Promise.all([
    db.sync_queue.where("status").equals("pending").count(),
    db.sync_queue.where("status").equals("failed").count()
  ]);
  return { pendingCount, failedCount };
}

/**
 * Scan all local data and enqueue anything that hasn't been synced yet.
 * Verifies the active authenticated user matches stones-current-user-id
 * before reading or enqueuing local tables, and ignores cursor_* rows in sync_meta.
 */
export async function mirrorExistingData(userId, { isActive } = {}) {
  if (!userId) return;
  if (isActive && !isActive()) return;
  if (localStorage.getItem("stones-current-user-id") !== userId) return;

  const [metaRows, queuedRows, workspaces, sections, pages, blocks] = await Promise.all([
    db.sync_meta.toArray(),
    db.sync_queue.where("status").anyOf(["pending", "failed"]).toArray(),
    db.workspaces.toArray(),
    db.sections.toArray(),
    db.pages.toArray(),
    db.blocks.toArray()
  ]);

  if (isActive && !isActive()) return;
  if (localStorage.getItem("stones-current-user-id") !== userId) return;

  const syncedIds = new Set(
    metaRows
      .filter((m) => m?.id && !String(m.id).startsWith("cursor_"))
      .map((m) => m.id)
  );

  // Skip items that already have a pending or failed queue entry
  const queuedKeys = new Set(queuedRows.map((item) => `${item.entity}:${item.entityId}`));

  const toEnqueue = [];

  for (const ws of workspaces) {
    if (!syncedIds.has(ws.id) && !queuedKeys.has(`workspace:${ws.id}`)) {
      toEnqueue.push({ entity: "workspace", entityId: ws.id, operation: "upsert", payload: ws });
    }
  }
  for (const sec of sections) {
    if (!syncedIds.has(sec.id) && !queuedKeys.has(`section:${sec.id}`)) {
      toEnqueue.push({ entity: "section", entityId: sec.id, operation: "upsert", payload: sec });
    }
  }
  for (const page of pages) {
    if (!syncedIds.has(page.id) && !queuedKeys.has(`page:${page.id}`)) {
      toEnqueue.push({ entity: "page", entityId: page.id, operation: "upsert", payload: page });
    }
  }
  for (const block of blocks) {
    if (!syncedIds.has(block.id) && !queuedKeys.has(`block:${block.id}`)) {
      toEnqueue.push({ entity: "block", entityId: block.id, operation: "upsert", payload: block });
    }
  }

  if (toEnqueue.length === 0) return;
  if (isActive && !isActive()) return;
  if (localStorage.getItem("stones-current-user-id") !== userId) return;

  await enqueueMutations(toEnqueue, { notify: false });
}
