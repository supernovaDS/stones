import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../src/contexts/AuthContext";
import { clearLocalWorkspaceData, db } from "../src/db/schema";
import { useAppStore } from "../src/store/useAppStore";
import { fromRemoteRecord, toRemoteRecord } from "../src/sync/entityAdapter";
import { syncManager } from "../src/sync/syncManager";
import { enqueueMutation, enqueueMutations, mirrorExistingData } from "../src/sync/syncQueue";

function makeSupabaseTableMock({
  onUpsert = async () => ({ error: null }),
  onSelect = async () => ({ data: [], error: null })
} = {}) {
  return (table) => {
    const state = {
      table,
      filters: {},
      rangeArgs: null,
      signal: null,
      mode: "select"
    };
    const builder = {
      upsert(record, opts) {
        state.mode = "upsert";
        state.record = record;
        state.opts = opts;
        return builder;
      },
      select() {
        state.mode = "select";
        return builder;
      },
      eq(col, val) {
        state.filters[col] = val;
        return builder;
      },
      gte(col, val) {
        state.gte = [col, val];
        return builder;
      },
      order() {
        return builder;
      },
      range(from, to) {
        state.rangeArgs = [from, to];
        return builder;
      },
      abortSignal(signal) {
        state.signal = signal;
        return builder;
      },
      then(resolve, reject) {
        const p =
          state.mode === "upsert"
            ? Promise.resolve(onUpsert(table, state.record, state))
            : Promise.resolve(onSelect(table, state));
        return p.then(resolve, reject);
      }
    };
    return builder;
  };
}

describe("entityAdapter archival round-trip (Finding #3)", () => {
  it("maps archived and archivedAt cleanly in toRemoteRecord and fromRemoteRecord", () => {
    const localPage = {
      id: "page_1",
      workspaceId: "ws_1",
      sectionId: null,
      title: "Archived Page",
      archived: true,
      archivedAt: "2026-05-01T12:00:00.000Z",
      createdAt: "2026-04-01T00:00:00.000Z",
      updatedAt: "2026-05-01T12:00:00.000Z"
    };
    const remote = toRemoteRecord("page", localPage, "user_1");
    expect(remote.archived).toBe(true);
    expect(remote.archived_at).toBe("2026-05-01T12:00:00.000Z");

    const roundTripped = fromRemoteRecord("page", remote);
    expect(roundTripped.archived).toBe(true);
    expect(roundTripped.archivedAt).toBe("2026-05-01T12:00:00.000Z");

    const unarchived = fromRemoteRecord("page", { ...remote, archived: false, archived_at: null });
    expect(unarchived.archived).toBe(false);
    expect(unarchived.archivedAt).toBeUndefined();
  });
});

describe("syncQueue coalescing & mirrorExistingData (Findings #1, #7, #8, #22)", () => {
  beforeEach(async () => {
    syncManager.cancel();
    await clearLocalWorkspaceData();
    localStorage.clear();
  });

  it("coalesces both pending and failed rows and resets attempts/error", async () => {
    await db.sync_queue.add({
      entity: "page",
      entityId: "p_1",
      operation: "upsert",
      payload: { id: "p_1", title: "Old" },
      status: "failed",
      attempts: 5,
      error: "Permanent error",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextAttemptAt: null
    });

    await enqueueMutations([
      { entity: "page", entityId: "p_1", operation: "upsert", payload: { id: "p_1", title: "New" } },
      { entity: "page", entityId: "p_2", operation: "upsert", payload: { id: "p_2", title: "Two" } }
    ]);

    const rows = await db.sync_queue.toArray();
    expect(rows).toHaveLength(2);
    const p1Row = rows.find((r) => r.entityId === "p_1");
    expect(p1Row.status).toBe("pending");
    expect(p1Row.attempts).toBe(0);
    expect(p1Row.error).toBe("");
    expect(p1Row.payload.title).toBe("New");
  });

  it("mirrorExistingData verifies stones-current-user-id and ignores cursor_* rows in sync_meta", async () => {
    await db.workspaces.put({
      id: "ws_1",
      title: "WS",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
    await db.sync_meta.put({
      id: "cursor_workspace",
      entity: "workspace",
      synced_at: "2026-01-01T00:00:00.000Z"
    });

    // Mismatched user should not enqueue
    localStorage.setItem("stones-current-user-id", "other_user");
    await mirrorExistingData("user_1");
    expect(await db.sync_queue.count()).toBe(0);

    // Matching user enqueues ws_1 (cursor_workspace doesn't suppress anything)
    localStorage.setItem("stones-current-user-id", "user_1");
    await mirrorExistingData("user_1");
    const rows = await db.sync_queue.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0].entityId).toBe("ws_1");
  });
});

describe("syncManager orchestration, safety & pagination (Findings #1, #6, #7, #8, #10, #18, #32)", () => {
  beforeEach(async () => {
    syncManager.cancel();
    globalThis.__supabaseMock.reset();
    await clearLocalWorkspaceData();
    localStorage.clear();
  });

  afterEach(() => {
    syncManager.cancel();
    globalThis.__supabaseMock.reset();
  });

  it("exposes getStatus(), sorts push queue parent-first, isolates permanent failures, and still runs pullRemote", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");

    // Mark synced entities in sync_meta? No, queue directly in reverse order (block before workspace)
    await db.workspaces.put({ id: "ws_1", title: "WS", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
    await db.sections.put({ id: "sec_1", workspaceId: "ws_1", title: "Sec", order: 1, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
    await db.pages.put({ id: "page_1", workspaceId: "ws_1", sectionId: "sec_1", title: "Page", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
    await db.blocks.put({ id: "blk_bad", pageId: "page_1", type: "note", order: 1, content: { text: "bad" }, metadata: { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" } });

    await enqueueMutation("block", "blk_bad", "upsert", { id: "blk_bad" });
    await enqueueMutation("page", "page_1", "upsert", { id: "page_1" });
    await enqueueMutation("section", "sec_1", "upsert", { id: "sec_1" });
    await enqueueMutation("workspace", "ws_1", "upsert", { id: "ws_1" });

    const pushedOrder = [];
    const pulledTables = [];

    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onUpsert: async (table, record) => {
        pushedOrder.push(`${table}:${record.id}`);
        if (record.id === "blk_bad") {
          return { error: { message: "bad foreign key", code: "23503", status: 400 } };
        }
        return { error: null };
      },
      onSelect: async (table) => {
        pulledTables.push(table);
        if (table === "pages") {
          return {
            data: [
              {
                id: "page_remote",
                user_id: "user_1",
                workspace_id: "ws_1",
                section_id: null,
                title: "Remote Page",
                archived: false,
                archived_at: null,
                created_at: "2026-01-02T00:00:00.000Z",
                updated_at: "2026-01-02T00:00:00.000Z",
                deleted: false
              }
            ],
            error: null
          };
        }
        return { data: [], error: null };
      }
    });

    await syncManager.syncNow("user_1");

    expect(pushedOrder).toEqual([
      "workspaces:ws_1",
      "sections:sec_1",
      "pages:page_1",
      "blocks:blk_bad"
    ]);
    expect(pulledTables).toContain("pages");
    expect(await db.pages.get("page_remote")).toBeTruthy();

    const failedRows = await db.sync_queue.where("status").equals("failed").toArray();
    expect(failedRows).toHaveLength(1);
    expect(failedRows[0].entityId).toBe("blk_bad");

    const status = syncManager.getStatus();
    expect(status.phase).toBe("error");
    expect(status.failedCount).toBe(1);
    expect(status.pendingCount).toBe(0);

    // pulledAt must be set ONLY by pullEntity, NOT by processQueue
    const wsMeta = await db.sync_meta.get("ws_1");
    expect(wsMeta.pulledAt).toBeUndefined();
    const remoteMeta = await db.sync_meta.get("page_remote");
    expect(typeof remoteMeta.pulledAt).toBe("string");
  });

  it("paginates pullEntity beyond 1000 rows using PAGE_SIZE=500 and advances cursor_entity", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");
    const totalRows = 1050;
    const allRemoteBlocks = Array.from({ length: totalRows }, (_, i) => ({
      id: `blk_${String(i).padStart(4, "0")}`,
      user_id: "user_1",
      page_id: "page_1",
      type: "note",
      order: i + 1,
      content: { text: `Note ${i}` },
      metadata: {},
      created_at: "2026-02-01T00:00:00.000Z",
      updated_at: `2026-02-01T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`,
      deleted: false
    }));

    const rangesRequested = [];
    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onSelect: async (table, state) => {
        if (table !== "blocks") return { data: [], error: null };
        rangesRequested.push(state.rangeArgs);
        const [from, to] = state.rangeArgs;
        return { data: allRemoteBlocks.slice(from, to + 1), error: null };
      }
    });

    await syncManager.syncNow("user_1");

    expect(rangesRequested).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499]
    ]);
    expect(await db.blocks.count()).toBe(totalRows);
    const cursor = await db.sync_meta.get("cursor_block");
    expect(cursor.synced_at).toBe(allRemoteBlocks[totalRows - 1].updated_at);
  });

  it("propagates remote soft-deletions and compares mixed ISO timestamps via Date.parse()", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");

    await db.pages.put({
      id: "page_del",
      workspaceId: "ws_1",
      sectionId: null,
      title: "Delete Me",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.500Z"
    });
    await db.sync_meta.put({
      id: "page_del",
      entity: "page",
      synced_at: "2026-02-01T00:00:00.500Z"
    });

    await db.pages.put({
      id: "page_tz",
      workspaceId: "ws_1",
      sectionId: null,
      title: "Local Older",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T10:00:00.000Z"
    });
    await db.sync_meta.put({
      id: "page_tz",
      entity: "page",
      synced_at: "2026-02-01T10:00:00.000Z"
    });

    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onSelect: async (table) => {
        if (table !== "pages") return { data: [], error: null };
        return {
          data: [
            {
              id: "page_del",
              user_id: "user_1",
              workspace_id: "ws_1",
              section_id: null,
              title: "Delete Me",
              created_at: "2026-02-01T00:00:00.000Z",
              updated_at: "2026-02-01T00:00:00.600+00:00",
              deleted: true
            },
            {
              id: "page_tz",
              user_id: "user_1",
              workspace_id: "ws_1",
              section_id: null,
              title: "Remote Newer Via Offset",
              created_at: "2026-02-01T00:00:00.000Z",
              // 16:00+05:30 === 10:30Z > 10:00Z (despite string "16:00" vs "10:00" or different format)
              updated_at: "2026-02-01T16:00:00.000+05:30",
              deleted: false
            }
          ],
          error: null
        };
      }
    });

    await syncManager.syncNow("user_1");

    expect(await db.pages.get("page_del")).toBeUndefined();
    expect((await db.pages.get("page_tz")).title).toBe("Remote Newer Via Offset");
  });

  it("aborts and prevents writes from stale in-flight sync runs after cancel()", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");
    let resolveSelect;
    const selectWaiter = new Promise((r) => {
      resolveSelect = r;
    });

    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onSelect: async (table) => {
        if (table === "workspaces") {
          await selectWaiter;
          return {
            data: [
              {
                id: "ws_stale",
                user_id: "user_1",
                title: "Stale",
                created_at: "2026-02-01T00:00:00.000Z",
                updated_at: "2026-02-01T00:00:00.000Z",
                deleted: false
              }
            ],
            error: null
          };
        }
        return { data: [], error: null };
      }
    });

    const syncPromise = syncManager.syncNow("user_1");
    // Give syncNow a tick to enter pullEntity
    await new Promise((r) => setTimeout(r, 20));
    syncManager.cancel();
    resolveSelect();
    await syncPromise;

    expect(await db.workspaces.get("ws_stale")).toBeUndefined();
    expect(syncManager.getStatus().phase).not.toBe("synced");
  });
});

describe("AuthContext session serialization, cross-user purge, and signOut (Finding #1)", () => {
  let container;
  let root;

  beforeEach(async () => {
    syncManager.cancel();
    globalThis.__supabaseMock.reset();
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    localStorage.clear();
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
    globalThis.__supabaseMock.reset();
    useAppStore.getState().resetWorkspaceState();
  });

  it("purges unauthenticated/cross-user local data on sign-in and cleans up on signOut with local fallback", async () => {
    // Seed unauthenticated local data before AuthProvider mounts
    await db.workspaces.put({ id: "ws_anon", title: "Anon", createdAt: "2026-01-01T00:00:00.000Z" });
    useAppStore.setState({ workspaces: [{ id: "ws_anon", title: "Anon" }] });

    let authSnapshot = null;
    function Harness() {
      authSnapshot = useAuth();
      return null;
    }

    globalThis.__supabaseMock.getSessionImpl = async () => ({
      data: { session: { user: { id: "user_A", email: "a@example.com" } } },
      error: null
    });

    await act(async () => {
      root.render(createElement(AuthProvider, null, createElement(Harness)));
    });
    // Wait for queued reconcileUserSession
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(authSnapshot.user?.id).toBe("user_A");
    expect(localStorage.getItem("stones-current-user-id")).toBe("user_A");
    expect(await db.workspaces.get("ws_anon")).toBeUndefined();
    expect(useAppStore.getState().workspaces).toEqual([]);

    // Now seed data for user_A and switch to user_B via onAuthStateChange
    await db.workspaces.put({ id: "ws_user_a", title: "User A", createdAt: "2026-01-01T00:00:00.000Z" });

    await act(async () => {
      globalThis.__supabaseMock.emitAuthChange("SIGNED_IN", {
        user: { id: "user_B", email: "b@example.com" }
      });
      await new Promise((r) => setTimeout(r, 30));
    });

    expect(authSnapshot.user?.id).toBe("user_B");
    expect(localStorage.getItem("stones-current-user-id")).toBe("user_B");
    expect(await db.workspaces.get("ws_user_a")).toBeUndefined();

    // Seed data for user_B, then test signOut when remote signOut fails and local fallback succeeds
    await db.workspaces.put({ id: "ws_user_b", title: "User B", createdAt: "2026-01-01T00:00:00.000Z" });
    const signOutCalls = [];
    globalThis.__supabaseMock.signOutImpl = async (opts) => {
      signOutCalls.push(opts || "global");
      if (!opts) {
        return { error: new Error("Network offline") };
      }
      return { error: null };
    };

    await act(async () => {
      await authSnapshot.signOut();
    });

    expect(signOutCalls).toEqual(["global", { scope: "local" }]);
    expect(authSnapshot.user).toBeNull();
    expect(localStorage.getItem("stones-current-user-id")).toBeNull();
    expect(await db.workspaces.get("ws_user_b")).toBeUndefined();
  });
});

describe("Sync mechanism hardening regression suite", () => {
  beforeEach(async () => {
    syncManager.cancel();
    globalThis.__supabaseMock.reset();
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    localStorage.clear();
  });

  afterEach(() => {
    syncManager.cancel();
    globalThis.__supabaseMock.reset();
    useAppStore.getState().resetWorkspaceState();
  });

  it("stamps fresh updated_at on delete tombstones even for old local records", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");
    const oldTs = "2020-01-01T00:00:00.000Z";
    const cursorTs = "2026-06-01T00:00:00.000Z";

    await db.sync_meta.put({ id: "cursor_page", entity: "page", synced_at: cursorTs });
    await db.sync_meta.put({ id: "cursor_block", entity: "block", synced_at: cursorTs });

    await enqueueMutations([
      {
        entity: "page",
        entityId: "page_old_del",
        operation: "delete",
        payload: {
          id: "page_old_del",
          workspaceId: "ws_1",
          title: "Old Page",
          createdAt: oldTs,
          updatedAt: oldTs
        }
      },
      {
        entity: "block",
        entityId: "blk_old_del",
        operation: "delete",
        payload: {
          id: "blk_old_del",
          pageId: "page_old_del",
          type: "note",
          order: 1,
          content: { text: "Old" },
          metadata: { createdAt: oldTs, updatedAt: oldTs }
        }
      }
    ]);

    const upsertedRecords = [];
    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onUpsert: async (table, record) => {
        upsertedRecords.push({ table, record });
        return { error: null };
      }
    });

    await syncManager.syncNow("user_1");

    const pushedPage = upsertedRecords.find((r) => r.table === "pages")?.record;
    const pushedBlock = upsertedRecords.find((r) => r.table === "blocks")?.record;
    expect(pushedPage.deleted).toBe(true);
    expect(Date.parse(pushedPage.updated_at)).toBeGreaterThan(Date.parse(cursorTs));
    expect(pushedBlock.deleted).toBe(true);
    expect(Date.parse(pushedBlock.updated_at)).toBeGreaterThan(Date.parse(cursorTs));
  });

  it("falls back cleanly when remote pages table returns PGRST204 for archived columns", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");
    await db.pages.put({
      id: "page_legacy_arch",
      workspaceId: "ws_1",
      sectionId: null,
      title: "Archived Page",
      archived: true,
      archivedAt: "2026-05-01T00:00:00.000Z",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z"
    });
    await enqueueMutation("page", "page_legacy_arch", "upsert", await db.pages.get("page_legacy_arch"));

    const upsertAttempts = [];
    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onUpsert: async (table, record) => {
        upsertAttempts.push({ table, keys: Object.keys(record) });
        if (table === "pages" && "archived" in record) {
          return {
            error: {
              code: "PGRST204",
              message: "Could not find the 'archived' column of 'pages' in the schema cache"
            }
          };
        }
        return { error: null };
      },
      onSelect: async (table) => {
        if (table === "pages") {
          // Simulate remote row missing `archived` column vs remote row explicitly unarchived
          return {
            data: [
              {
                id: "page_legacy_arch",
                user_id: "user_1",
                workspace_id: "ws_1",
                section_id: null,
                title: "Archived Page Updated",
                created_at: "2026-05-01T00:00:00.000Z",
                updated_at: "2026-05-02T00:00:00.000Z",
                deleted: false
              },
              {
                id: "page_explicit_unarchived",
                user_id: "user_1",
                workspace_id: "ws_1",
                section_id: null,
                title: "Unarchived Page",
                archived: false,
                archived_at: null,
                created_at: "2026-05-01T00:00:00.000Z",
                updated_at: "2026-05-02T00:00:00.000Z",
                deleted: false
              }
            ],
            error: null
          };
        }
        return { data: [], error: null };
      }
    });

    // Pre-seed page_explicit_unarchived as already-synced archived page locally so we verify explicit archived:false overrides it
    await db.pages.put({
      id: "page_explicit_unarchived",
      workspaceId: "ws_1",
      sectionId: null,
      title: "Unarchived Page",
      archived: true,
      archivedAt: "2026-05-01T00:00:00.000Z",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z"
    });
    await db.sync_meta.put({
      id: "page_explicit_unarchived",
      entity: "page",
      synced_at: "2026-05-01T00:00:00.000Z"
    });

    await syncManager.syncNow("user_1");

    expect(upsertAttempts).toHaveLength(2);
    expect(upsertAttempts[0].keys).toContain("archived");
    expect(upsertAttempts[1].keys).not.toContain("archived");
    expect(await db.sync_queue.count()).toBe(0);
    expect(syncManager.getStatus().phase).toBe("synced");

    const explicitPage = await db.pages.get("page_explicit_unarchived");
    expect(explicitPage.archived).toBe(false);

    // Second sync (not in recentlyPushedIds) pulls updated legacy row without archived column and preserves local archived:true
    await syncManager.syncNow("user_1");
    const legacyPage = await db.pages.get("page_legacy_arch");
    expect(legacyPage.title).toBe("Archived Page Updated");
    expect(legacyPage.archived).toBe(true);
  });

  it("manual fullPull resets failed/backed-off rows and pulls older missed remote updates", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");

    await db.sync_meta.put({
      id: "cursor_page",
      entity: "page",
      synced_at: "2026-06-01T00:00:00.000Z"
    });
    await db.pages.put({
      id: "page_failed",
      workspaceId: "ws_1",
      sectionId: null,
      title: "Recovered Failed Page",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z"
    });
    await db.sync_queue.add({
      entity: "page",
      entityId: "page_failed",
      operation: "upsert",
      payload: { id: "page_failed" },
      status: "failed",
      attempts: 5,
      error: "Previous failure",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
      nextAttemptAt: null
    });

    const gteCursors = [];
    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onUpsert: async () => ({ error: null }),
      onSelect: async (table, state) => {
        if (table !== "pages") return { data: [], error: null };
        gteCursors.push(state.gte?.[1]);
        return {
          data: [
            {
              id: "page_missed_before_cursor",
              user_id: "user_1",
              workspace_id: "ws_1",
              section_id: null,
              title: "Missed Offline Edit",
              archived: false,
              archived_at: null,
              created_at: "2026-05-15T00:00:00.000Z",
              updated_at: "2026-05-15T00:00:00.000Z",
              deleted: false
            }
          ],
          error: null
        };
      }
    });

    await syncManager.syncNow("user_1", { manual: true, fullPull: true });

    expect(gteCursors[0]).toBe("1970-01-01T00:00:00.000Z");
    expect(await db.sync_queue.count()).toBe(0);
    expect((await db.pages.get("page_missed_before_cursor"))?.title).toBe("Missed Offline Edit");
    expect(syncManager.getStatus().pulledRevision).toBeGreaterThan(0);
  });

  it("runs a follow-up pass on concurrent syncNow and does not let stale errors clobber superseding edits", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");
    await db.pages.put({
      id: "page_race",
      workspaceId: "ws_1",
      sectionId: null,
      title: "V1",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
    await enqueueMutation("page", "page_race", "upsert", await db.pages.get("page_race"));

    let releaseFirstUpsert;
    const firstUpsertGate = new Promise((r) => {
      releaseFirstUpsert = r;
    });
    let notifyFirstUpsertEntered;
    const firstUpsertEntered = new Promise((r) => {
      notifyFirstUpsertEntered = r;
    });

    const pushedTitles = [];
    let attempt = 0;

    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onUpsert: async (_table, record) => {
        attempt += 1;
        pushedTitles.push(record.title);
        if (attempt === 1) {
          notifyFirstUpsertEntered();
          await firstUpsertGate;
          return { error: { message: "Transient V1 error", status: 500 } };
        }
        return { error: null };
      }
    });

    const p1 = syncManager.syncNow("user_1");
    await firstUpsertEntered;

    // Supersede the in-flight item with a newer edit and call syncNow while p1 is still in flight
    await db.pages.update("page_race", {
      title: "V2",
      updatedAt: "2026-01-02T00:00:00.000Z"
    });
    await enqueueMutation("page", "page_race", "upsert", await db.pages.get("page_race"));
    const p2 = syncManager.syncNow("user_1");

    releaseFirstUpsert();
    await Promise.all([p1, p2]);

    expect(pushedTitles).toEqual(["V1", "V2"]);
    expect(await db.sync_queue.count()).toBe(0);
    expect(syncManager.getStatus().phase).toBe("synced");
  });

  it("cancelPendingBlockWrites aborts scheduled/in-flight debounced writes before workspace purge", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "Cancel Block Page");
    const pageId = useAppStore.getState().activePageId;
    await useAppStore.getState().addNoteBlock(pageId);
    const noteId = useAppStore.getState().blocks[0].id;

    // Schedule a debounced block edit, then cancel and purge before 300ms debounce fires
    await useAppStore.getState().updateBlockContent(noteId, { text: "Unsaved Edit" });
    await useAppStore.getState().cancelPendingBlockWrites();
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();

    // Wait past BLOCK_WRITE_DEBOUNCE_MS (300ms) to confirm cancelled write never touches Dexie
    await new Promise((r) => setTimeout(r, 360));
    expect(await db.blocks.get(noteId)).toBeUndefined();
    expect(await db.sync_queue.count()).toBe(0);
  });
});
