import { db } from "../db/schema";
import { supabase } from "../lib/supabaseClient";
import { parseTimestampMs } from "../utils/helpers";
import { toRemoteRecord, fromRemoteRecord, tableName } from "./entityAdapter";
import { getPendingChanges, mirrorExistingData } from "./syncQueue";

const RETRY_BASE_MS = 15_000;
const FULL_PULL_INTERVAL_MS = 5 * 60_000;
const CURSOR_LOOKBACK_MS = 60_000;
const PAGE_SIZE = 500;
const MAX_RETRY_ATTEMPTS = 5;
const MAX_CONSECUTIVE_RESYNC_PASSES = 5;
const ENTITY_RANK = {
  workspace: 0,
  section: 1,
  page: 2,
  block: 3
};
const PERMANENT_HTTP_STATUSES = new Set([400, 404, 409, 413, 422]);
const PERMANENT_PG_CODES = new Set(["22P02", "23502", "23503", "23505", "PGRST204"]);

const listeners = new Set();

function getDefaultStatus() {
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  return {
    phase: isOnline ? "idle" : "offline",
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    pulledRevision: 0,
    error: "",
    isOnline
  };
}

let status = getDefaultStatus();
let debounceTimer = null;
let retryTimer = null;
let inFlight = null;
let inFlightEpoch = 0;
let sessionEpoch = 0;
let activeUserId = null;
let activeAbortController = null;
let resyncRequested = false;
let resyncOptions = {};
let lastFullPullAtMs = 0;
let remotePagesSupportsArchived = true;
let pulledRevision = 0;

function emit(patch) {
  status = { ...status, ...patch };
  listeners.forEach((listener) => listener(status));
}

function isRunActive(runEpoch, runUserId, signal) {
  return (
    runEpoch === sessionEpoch &&
    activeUserId === runUserId &&
    !signal?.aborted
  );
}

async function refreshQueueCounts(runEpoch = null, runUserId = null) {
  const counts = await getPendingChanges();
  if (runEpoch !== null && !isRunActive(runEpoch, runUserId, activeAbortController?.signal)) {
    return counts;
  }
  emit(counts);
  return counts;
}

function isPermanentSyncError(error, attempts) {
  if (attempts >= MAX_RETRY_ATTEMPTS) return true;
  const httpStatus = Number(error?.status ?? error?.statusCode);
  if (PERMANENT_HTTP_STATUSES.has(httpStatus)) return true;
  const code = String(error?.code ?? "");
  if (PERMANENT_PG_CODES.has(code)) return true;
  return false;
}

async function markQueueError(liveItem, error) {
  await db.transaction("rw", db.sync_queue, async () => {
    const latest = await db.sync_queue.get(liveItem.id);
    if (!latest || latest.updatedAt !== liveItem.updatedAt) {
      return;
    }

    const attempts = Number(latest.attempts ?? 0) + 1;
    const permanent = isPermanentSyncError(error, attempts);
    const delay = Math.min(RETRY_BASE_MS * 2 ** Math.min(attempts, 6), 10 * 60_000);
    const nowMs = Date.now();
    const latestMs = parseTimestampMs(latest.updatedAt);
    const nextUpdatedAt = new Date(Math.max(nowMs, latestMs + 1)).toISOString();
    await db.sync_queue.update(liveItem.id, {
      attempts,
      status: permanent ? "failed" : "pending",
      error: error?.message || String(error),
      updatedAt: nextUpdatedAt,
      nextAttemptAt: permanent ? null : new Date(nowMs + delay).toISOString()
    });
  });
}

async function prepareQueueForOptions(options = {}) {
  if (!options.manual && !options.resetBackoff) return;
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();

  await db.transaction("rw", db.sync_queue, async () => {
    if (options.manual) {
      const rows = await db.sync_queue
        .where("status")
        .anyOf(["pending", "failed"])
        .toArray();
      const toPut = rows
        .filter(
          (r) =>
            r.status === "failed" ||
            !r.nextAttemptAt ||
            parseTimestampMs(r.nextAttemptAt) > nowMs
        )
        .map((r) => ({
          ...r,
          status: "pending",
          attempts: r.status === "failed" ? 0 : r.attempts,
          error: r.status === "failed" ? "" : r.error,
          nextAttemptAt: now
        }));
      if (toPut.length > 0) {
        await db.sync_queue.bulkPut(toPut);
      }
    } else if (options.resetBackoff) {
      const pendingRows = await db.sync_queue
        .where("status")
        .equals("pending")
        .toArray();
      const toPut = pendingRows
        .filter((r) => !r.nextAttemptAt || parseTimestampMs(r.nextAttemptAt) > nowMs)
        .map((r) => ({
          ...r,
          nextAttemptAt: now
        }));
      if (toPut.length > 0) {
        await db.sync_queue.bulkPut(toPut);
      }
    }
  });
}

async function scheduleRetryTimer(runEpoch, runUserId) {
  if (retryTimer) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (runEpoch !== sessionEpoch || activeUserId !== runUserId) return;

  const pendingRows = await db.sync_queue.where("status").equals("pending").toArray();
  if (pendingRows.length === 0) return;
  if (runEpoch !== sessionEpoch || activeUserId !== runUserId) return;

  const nowMs = Date.now();
  let earliestMs = Infinity;
  for (const row of pendingRows) {
    if (!row.nextAttemptAt) {
      earliestMs = Math.min(earliestMs, nowMs + RETRY_BASE_MS);
    } else {
      const targetMs = parseTimestampMs(row.nextAttemptAt);
      if (targetMs > nowMs) {
        earliestMs = Math.min(earliestMs, targetMs);
      } else {
        earliestMs = Math.min(earliestMs, nowMs + 1000);
      }
    }
  }
  if (!Number.isFinite(earliestMs)) return;

  const delayMs = Math.min(Math.max(earliestMs - nowMs, 1000), 10 * 60_000);
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    if (runEpoch !== sessionEpoch || activeUserId !== runUserId) return;
    void syncManager.syncNow(runUserId);
  }, delayMs);
}

// ── Push: process the sync queue ──────────────────────────────
// Processes pending items parent-first, isolating per-item failures.
// Returns { pushedIds, hadFailure, lastErrorMessage }.

async function processQueue(userId, context) {
  const nowMs = Date.now();
  const items = await db.sync_queue
    .where("status")
    .equals("pending")
    .filter((item) => !item.nextAttemptAt || parseTimestampMs(item.nextAttemptAt) <= nowMs)
    .toArray();

  if (!context.isActive()) {
    return { pushedIds: new Set(), hadFailure: false, lastErrorMessage: "" };
  }

  items.sort((a, b) => {
    const rankDiff = (ENTITY_RANK[a.entity] ?? 99) - (ENTITY_RANK[b.entity] ?? 99);
    if (rankDiff !== 0) return rankDiff;
    return parseTimestampMs(a.createdAt) - parseTimestampMs(b.createdAt);
  });

  const pushedIds = new Set();
  let hadFailure = false;
  let lastErrorMessage = "";

  if (items.length === 0) {
    return { pushedIds, hadFailure, lastErrorMessage };
  }

  for (const item of items) {
    if (!context.isActive()) break;
    let liveItem = item;
    try {
      const fetched = await db.sync_queue.get(item.id);
      if (!context.isActive()) break;
      if (!fetched || fetched.status !== "pending") continue;
      if (fetched.nextAttemptAt && parseTimestampMs(fetched.nextAttemptAt) > Date.now()) {
        continue;
      }
      liveItem = fetched;

      let finalPayload;
      if (liveItem.operation === "delete") {
        const payload = liveItem.payload || {};
        const fallbackTs = liveItem.updatedAt || new Date().toISOString();
        if (liveItem.entity === "block") {
          const existingTs = payload?.metadata?.updatedAt || payload?.metadata?.createdAt;
          const ts =
            existingTs && parseTimestampMs(existingTs) >= parseTimestampMs(fallbackTs)
              ? existingTs
              : fallbackTs;
          finalPayload = {
            ...payload,
            id: payload.id || liveItem.entityId,
            deleted: true,
            metadata: {
              ...(payload.metadata || {}),
              updatedAt: ts
            }
          };
        } else {
          const existingTs = payload?.updatedAt || payload?.createdAt;
          const ts =
            existingTs && parseTimestampMs(existingTs) >= parseTimestampMs(fallbackTs)
              ? existingTs
              : fallbackTs;
          finalPayload = {
            ...payload,
            id: payload.id || liveItem.entityId,
            deleted: true,
            updatedAt: ts
          };
        }
      } else {
        const localTable = dexieTable(liveItem.entity);
        const currentLocal = localTable ? await localTable.get(liveItem.entityId) : null;
        if (!context.isActive()) break;

        const payload = currentLocal || liveItem.payload || {};
        finalPayload = {
          ...payload,
          id: payload.id || liveItem.entityId,
          deleted: Boolean(payload?.deleted)
        };
      }

      const record = toRemoteRecord(liveItem.entity, finalPayload, userId, liveItem.entityId);
      const table = tableName(liveItem.entity);

      const runUpsert = async (rec) => {
        let query = supabase.from(table).upsert(rec, { onConflict: "id" });
        if (typeof query?.abortSignal === "function" && context.signal) {
          query = query.abortSignal(context.signal);
        }
        return query;
      };

      let upsertRecord = record;
      if (liveItem.entity === "page" && !remotePagesSupportsArchived) {
        const { archived: _a, archived_at: _aa, ...legacyPageRecord } = record;
        upsertRecord = legacyPageRecord;
      }

      let { error } = await runUpsert(upsertRecord);
      if (!context.isActive()) break;

      if (
        error &&
        liveItem.entity === "page" &&
        remotePagesSupportsArchived &&
        (error.code === "PGRST204" || /archived(_at)?/i.test(error.message || ""))
      ) {
        remotePagesSupportsArchived = false;
        const { archived: _a, archived_at: _aa, ...legacyPageRecord } = record;
        ({ error } = await runUpsert(legacyPageRecord));
        if (!context.isActive()) break;
      }

      if (error) throw error;

      const now = new Date().toISOString();
      await db.transaction("rw", db.sync_queue, db.sync_meta, async () => {
        if (!context.isActive()) return;
        const latestQueueItem = await db.sync_queue.get(liveItem.id);
        if (latestQueueItem && latestQueueItem.updatedAt === liveItem.updatedAt) {
          await db.sync_queue.delete(liveItem.id);
        }
        const existingMeta = await db.sync_meta.get(liveItem.entityId);
        await db.sync_meta.put({
          id: liveItem.entityId,
          entity: liveItem.entity,
          synced_at: now,
          ...(existingMeta?.pulledAt ? { pulledAt: existingMeta.pulledAt } : {})
        });
      });

      if (!context.isActive()) break;
      pushedIds.add(liveItem.entityId);
    } catch (error) {
      if (!context.isActive() || error?.name === "AbortError") break;
      await markQueueError(liveItem, error);
      hadFailure = true;
      lastErrorMessage = error?.message || String(error);
    }
  }

  return { pushedIds, hadFailure, lastErrorMessage };
}

// ── Pull: fetch remote data and merge locally ─────────────────

async function pullRemote(userId, recentlyPushedIds, context, { fullPull = false } = {}) {
  let didMutateLocal = false;
  for (const entity of ["workspace", "section", "page", "block"]) {
    if (!context.isActive()) return didMutateLocal;
    const mutated = await pullEntity(entity, userId, recentlyPushedIds, context, { fullPull });
    if (mutated) didMutateLocal = true;
  }
  return didMutateLocal;
}

async function pullEntity(
  entity,
  userId,
  recentlyPushedIds,
  context,
  { fullPull = false } = {}
) {
  if (!context.isActive()) return false;

  const localTable = dexieTable(entity);
  if (!localTable) return false;

  const table = tableName(entity);
  const cursorKey = `cursor_${entity}`;
  const cursorMeta = await db.sync_meta.get(cursorKey);
  if (!context.isActive()) return false;

  const queryCursor =
    fullPull || !cursorMeta?.synced_at
      ? "1970-01-01T00:00:00.000Z"
      : new Date(
          Math.max(0, parseTimestampMs(cursorMeta.synced_at) - CURSOR_LOOKBACK_MS)
        ).toISOString();

  let from = 0;
  let maxUpdatedAt = cursorMeta?.synced_at || null;
  let committedAnyRow = false;
  let didMutateLocal = false;

  while (true) {
    if (!context.isActive()) return didMutateLocal;

    let query = supabase
      .from(table)
      .select("*")
      .eq("user_id", userId)
      .gte("updated_at", queryCursor)
      .order("updated_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (typeof query?.abortSignal === "function" && context.signal) {
      query = query.abortSignal(context.signal);
    }

    const { data, error } = await query;
    if (!context.isActive()) return didMutateLocal;
    if (error) throw error;
    if (!data || data.length === 0) break;

    const tablesToUse = [localTable, db.sync_meta, db.sync_queue];
    await db.transaction("rw", tablesToUse, async () => {
      if (!context.isActive()) return;

      const pendingItems = await db.sync_queue
        .where("entity")
        .equals(entity)
        .filter((item) => item.status === "pending")
        .toArray();
      const pendingIds = new Set(pendingItems.map((item) => item.entityId));
      const pendingDeleteIds = new Set(
        pendingItems.filter((item) => item.operation === "delete").map((item) => item.entityId)
      );

      for (const remote of data) {
        if (!context.isActive()) return;

        const remoteUpdatedAt = remote.updated_at || remote.created_at;
        if (remoteUpdatedAt && parseTimestampMs(remoteUpdatedAt) > parseTimestampMs(maxUpdatedAt)) {
          maxUpdatedAt = remoteUpdatedAt;
        }

        if (pendingDeleteIds.has(remote.id)) continue;
        if (recentlyPushedIds.has(remote.id)) continue;
        if (pendingIds.has(remote.id)) continue;

        const localRecord = await localTable.get(remote.id);
        const localUpdatedAt = getLocalUpdatedAt(entity, localRecord);
        const localMs = parseTimestampMs(localUpdatedAt);
        const remoteMs = parseTimestampMs(remoteUpdatedAt);

        if (remote.deleted) {
          if (!localRecord || !localUpdatedAt || remoteMs >= localMs) {
            if (localRecord) {
              await localTable.delete(remote.id);
              didMutateLocal = true;
            }
            await db.sync_meta.put({
              id: remote.id,
              entity,
              synced_at: remoteUpdatedAt || new Date().toISOString()
            });
          }
          continue;
        }

        if (localRecord && localUpdatedAt && localMs >= remoteMs) {
          continue;
        }

        const newLocal = fromRemoteRecord(entity, remote);
        if (
          entity === "page" &&
          !("archived" in remote) &&
          localRecord?.archived &&
          !newLocal.sectionId
        ) {
          newLocal.archived = true;
          if (localRecord.archivedAt) {
            newLocal.archivedAt = localRecord.archivedAt;
          }
        }

        await localTable.put(newLocal);
        didMutateLocal = true;
        await db.sync_meta.put({
          id: remote.id,
          entity,
          synced_at: remoteUpdatedAt || new Date().toISOString(),
          pulledAt: new Date().toISOString()
        });
      }
    });

    committedAnyRow = true;
    if (!context.isActive()) return didMutateLocal;
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  if (committedAnyRow && maxUpdatedAt && context.isActive()) {
    await db.sync_meta.put({
      id: cursorKey,
      entity,
      synced_at: maxUpdatedAt
    });
  }

  return didMutateLocal;
}

// ── Helpers ────────────────────────────────────────────────────

function dexieTable(entity) {
  const map = {
    workspace: db.workspaces,
    section: db.sections,
    page: db.pages,
    block: db.blocks
  };
  return map[entity] ?? null;
}

function getLocalUpdatedAt(entity, localRecord) {
  if (!localRecord) return null;
  if (entity === "block") {
    return localRecord.metadata?.updatedAt;
  }
  return localRecord.updatedAt;
}

// ── Public API ─────────────────────────────────────────────────

export const syncManager = {
  getStatus() {
    return status;
  },

  subscribe(listener) {
    listeners.add(listener);
    listener(status);
    void refreshQueueCounts();
    return () => listeners.delete(listener);
  },

  cancel() {
    if (debounceTimer) {
      window.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (retryTimer) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    sessionEpoch += 1;
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
    inFlight = null;
    inFlightEpoch = 0;
    activeUserId = null;
    resyncRequested = false;
    resyncOptions = {};
    lastFullPullAtMs = 0;
    remotePagesSupportsArchived = true;
    pulledRevision = 0;
    const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
    emit({
      phase: isOnline ? "local" : "offline",
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAt: null,
      pulledRevision: 0,
      error: "",
      isOnline
    });
  },

  schedule(userId, delay = 800) {
    if (!userId) return;
    if (debounceTimer) window.clearTimeout(debounceTimer);
    const scheduledEpoch = sessionEpoch;
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      if (scheduledEpoch !== sessionEpoch) return;
      void this.syncNow(userId);
    }, delay);
  },

  async syncNow(userId, options = {}) {
    const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
    if (!supabase || !userId) {
      emit({ phase: "local", isOnline });
      return;
    }
    if (!isOnline) {
      emit({ phase: "offline", isOnline: false });
      return;
    }
    if (inFlight && inFlightEpoch === sessionEpoch && activeUserId === userId) {
      resyncRequested = true;
      resyncOptions = {
        manual: Boolean(resyncOptions.manual || options.manual),
        fullPull: Boolean(resyncOptions.fullPull || options.fullPull),
        resetBackoff: Boolean(resyncOptions.resetBackoff || options.resetBackoff)
      };
      return inFlight;
    }
    if (inFlight && activeUserId !== userId) {
      this.cancel();
    }

    if (retryTimer) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }

    const runEpoch = sessionEpoch;
    const runUserId = userId;
    const controller = new AbortController();
    activeUserId = runUserId;
    activeAbortController = controller;
    inFlightEpoch = runEpoch;
    resyncRequested = false;
    resyncOptions = {};

    const context = {
      signal: controller.signal,
      isActive: () => isRunActive(runEpoch, runUserId, controller.signal)
    };

    const runPromise = (async () => {
      if (!context.isActive()) return;
      emit({ phase: "syncing", error: "", isOnline: true });

      let currentOptions = { ...options };
      let pass = 0;

      try {
        while (context.isActive()) {
          pass += 1;
          const doFullPull = Boolean(
            currentOptions.fullPull ||
              currentOptions.manual ||
              lastFullPullAtMs === 0 ||
              Date.now() - lastFullPullAtMs >= FULL_PULL_INTERVAL_MS
          );

          await mirrorExistingData(runUserId, { isActive: context.isActive });
          if (!context.isActive()) return;

          if (currentOptions.manual || currentOptions.resetBackoff) {
            await prepareQueueForOptions(currentOptions);
            if (!context.isActive()) return;
          }

          const { pushedIds, hadFailure, lastErrorMessage } = await processQueue(runUserId, context);
          if (!context.isActive()) return;

          const didMutateLocal = await pullRemote(runUserId, pushedIds, context, {
            fullPull: doFullPull
          });
          if (!context.isActive()) return;

          if (doFullPull) {
            lastFullPullAtMs = Date.now();
          }
          if (didMutateLocal) {
            pulledRevision += 1;
          }

          if (resyncRequested && pass < MAX_CONSECUTIVE_RESYNC_PASSES && context.isActive()) {
            currentOptions = { ...resyncOptions };
            resyncRequested = false;
            resyncOptions = {};
            continue;
          }

          const { pendingCount, failedCount } = await refreshQueueCounts(runEpoch, runUserId);
          if (!context.isActive()) return;

          const syncedAt = new Date().toISOString();
          if (hadFailure || failedCount > 0) {
            emit({
              phase: "error",
              lastSyncedAt: syncedAt,
              pulledRevision,
              pendingCount,
              failedCount,
              error: lastErrorMessage || `${failedCount} item(s) failed to sync.`,
              isOnline: typeof navigator !== "undefined" ? navigator.onLine : true
            });
          } else {
            emit({
              phase: "synced",
              lastSyncedAt: syncedAt,
              pulledRevision,
              pendingCount,
              failedCount: 0,
              error: "",
              isOnline: true
            });
          }

          if (resyncRequested && context.isActive()) {
            resyncRequested = false;
            resyncOptions = {};
            this.schedule(runUserId, 200);
          } else if (pendingCount > 0 && context.isActive()) {
            await scheduleRetryTimer(runEpoch, runUserId);
          }
          break;
        }
      } catch (error) {
        if (!context.isActive() || error?.name === "AbortError") return;
        console.error("[Sync Error]", error);
        const { pendingCount, failedCount } = await refreshQueueCounts(runEpoch, runUserId);
        if (!context.isActive()) return;
        emit({
          phase: "error",
          pulledRevision,
          pendingCount,
          failedCount,
          error: error?.message || "Sync failed.",
          isOnline: typeof navigator !== "undefined" ? navigator.onLine : true
        });
        if (pendingCount > 0 && context.isActive()) {
          await scheduleRetryTimer(runEpoch, runUserId);
        }
      } finally {
        if (inFlight === runPromise) {
          inFlight = null;
          inFlightEpoch = 0;
        }
        if (activeAbortController === controller) {
          activeAbortController = null;
        }
      }
    })();

    inFlight = runPromise;
    return runPromise;
  }
};
