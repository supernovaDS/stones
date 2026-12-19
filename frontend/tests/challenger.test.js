import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NoteBlock } from "../src/components/blocks/NoteBlock";
import { RecycleBinModal } from "../src/components/modals/RecycleBinModal";
import { TaskDetailPanel } from "../src/components/modals/TaskDetailPanel";
import { AuthProvider, useAuth } from "../src/contexts/AuthContext";
import { clearLocalWorkspaceData, db } from "../src/db/schema";
import { resetUndoDebounce } from "../src/store/storeHelpers";
import { useAppStore } from "../src/store/useAppStore";
import { syncManager } from "../src/sync/syncManager";
import { enqueueMutation } from "../src/sync/syncQueue";
import { toLocalDateString, todayIso } from "../src/utils/date";
import { sanitizeRichHtml, sanitizeUrl } from "../src/utils/helpers";
import {
  deterministicRepeatId,
  getHistoryVirtualTasks,
  getVirtualTasksForDate,
  indexRecurringBlocks
} from "../src/utils/recurrence";

function makeSupabaseTableMock({
  onUpsert = async () => ({ error: null }),
  onSelect = async () => ({ data: [], error: null })
} = {}) {
  return (table) => {
    const state = {
      table,
      filters: {},
      gte: null,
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

describe("Challenger Probe 1: Security & XSS Boundaries (#4, #5)", () => {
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
  });

  it("blocks nested noscript, template, svg/math, dangerous CSS, encoded schemes, protocol-relative, and control-char URLs", () => {
    const dirtyHtmlPayloads = [
      "<noscript><img src=x onerror=alert(1)></noscript>",
      "<noscript><noscript><img src=x onerror=alert(1)></noscript></noscript>",
      "<template><script>alert(1)</script><img src=x onerror=alert(2)></template>",
      '<svg><onload="alert(1)"><script>alert(2)</script></svg>',
      "<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>",
      '<p style="color:red; background:url(javascript:alert(1)); expression(alert(1))">Styled</p>',
      '<span style="color:&#114;ed; background:&#117;rl(javascript:alert(1))">EncodedCss</span>',
      '<a href="j&#x61;vascript:alert(1)">MixedEncoded</a>',
      '<a href="JaVaScRiPt:alert(1)">MixedCase</a>',
      '<a href="//evil.com">ProtoRel</a>',
      '<a href="/\\evil.com">SlashBackslash</a>',
      '<a href="\\evil.com">Backslash</a>',
      '<a href="\x01javascript:alert(1)">CtrlPrefix</a>'
    ];

    for (const payload of dirtyHtmlPayloads) {
      const clean = sanitizeRichHtml(payload);
      expect(clean).not.toMatch(/<noscript|<template|<script|<svg|<math|<img|onerror|onload/i);
      expect(clean).not.toMatch(/javascript:|expression\s*\(|url\s*\(/i);
      expect(clean).not.toMatch(/href="\/\/|href="\\|href="\/\\/i);
    }

    const blockedUrls = [
      "j&#x61;vascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "//evil.com",
      "/\\evil.com",
      "\\evil.com",
      "\x01javascript:alert(1)",
      "\u0007\t\njavascript:alert(1)",
      "  //evil.com/login  "
    ];
    for (const candidate of blockedUrls) {
      expect(sanitizeUrl(candidate)).toBe("#");
    }
  });

  it("NoteBlock handles dirty HTML paste, plain text paste, and caret-safe normal HTML typing", async () => {
    const block = {
      id: "blk_note_probe",
      pageId: "page_1",
      type: "note",
      order: 1,
      content: { text: "Hello", html: "<p>Hello</p>" },
      metadata: {
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    };
    useAppStore.setState({ blocks: [block] });

    await act(async () => {
      root.render(createElement(NoteBlock, { block }));
    });

    const editor = container.querySelector('[contenteditable="true"]');
    expect(editor).not.toBeNull();

    // 1. Caret-safe typing check: mutate text node inside <p> and dispatch input
    const pNode = editor.querySelector("p");
    const textNode = pNode.firstChild;
    expect(textNode.nodeType).toBe(3);

    const selection = window.getSelection();
    const range = document.createRange();
    range.setStart(textNode, 5);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);

    await act(async () => {
      textNode.nodeValue = "Hello world";
      const nextRange = document.createRange();
      nextRange.setStart(textNode, 11);
      nextRange.collapse(true);
      selection.removeAllRanges();
      selection.addRange(nextRange);
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // innerHTML must NOT have been replaced; exact textNode & caret offset remain intact
    expect(editor.querySelector("p").firstChild).toBe(textNode);
    expect(window.getSelection().anchorNode).toBe(textNode);
    expect(window.getSelection().anchorOffset).toBe(11);

    // 2. Dirty HTML paste strips unsafe tags/handlers/styles
    await act(async () => {
      const dirtyPaste = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(dirtyPaste, "clipboardData", {
        value: {
          getData: (type) =>
            type === "text/html"
              ? '<noscript><img src=x onerror=alert(1)></noscript><template><script>alert(1)</script></template><p style="color:red; background:url(javascript:alert(1)); expression(alert(1))"><b>Rich</b></p><a href="//evil.com">Bad</a>'
              : "Rich Bad"
        }
      });
      editor.dispatchEvent(dirtyPaste);
    });

    expect(editor.innerHTML).not.toMatch(/<noscript|<template|<script|<img|onerror|javascript:|url\(|expression\(/i);
    expect(editor.innerHTML).not.toContain('href="//evil.com"');
    expect(editor.innerHTML).toContain("<b>Rich</b>");

    // 3. Plain-text paste inserts literal text (not parsed as HTML elements)
    await act(async () => {
      const plainPaste = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(plainPaste, "clipboardData", {
        value: {
          getData: (type) => (type === "text/plain" ? '<script>alert("xss")</script>' : "")
        }
      });
      editor.dispatchEvent(plainPaste);
    });

    expect(editor.querySelector("script")).toBeNull();
    expect(editor.textContent).toContain('<script>alert("xss")</script>');

    const saved = useAppStore.getState().blocks.find((b) => b.id === block.id);
    expect(saved.content.html).not.toMatch(/<script|<noscript|<template|<img|onerror/i);
  });
});

describe("Challenger Probe 2: Sync, Auth & Concurrency (#1, #6, #7, #8, #10, #18, #21)", () => {
  let container;
  let root;

  beforeEach(async () => {
    syncManager.cancel();
    globalThis.__supabaseMock.reset();
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    resetUndoDebounce();
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    syncManager.cancel();
    if (root) {
      await act(async () => {
        root.unmount();
      });
    }
    container?.remove();
    globalThis.__supabaseMock.reset();
    useAppStore.getState().resetWorkspaceState();
  });

  it("prevents cross-user leakage when rapid User A -> signOut -> User B occurs mid-flight between paginated pullEntity pages", async () => {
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
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(authSnapshot.user?.id).toBe("user_A");

    let notifyPage2Entered;
    const page2Entered = new Promise((r) => {
      notifyPage2Entered = r;
    });
    let releasePage2;
    const page2Gate = new Promise((r) => {
      releasePage2 = r;
    });

    const userABlocksPage1 = Array.from({ length: 500 }, (_, i) => ({
      id: `blk_A_${String(i).padStart(4, "0")}`,
      user_id: "user_A",
      page_id: "page_A",
      type: "note",
      order: i + 1,
      content: { text: `Secret A ${i}` },
      metadata: {},
      created_at: "2026-03-01T00:00:00.000Z",
      updated_at: "2026-03-01T00:00:00.000Z",
      deleted: false
    }));
    const userABlocksPage2 = [
      {
        id: "blk_A_0500",
        user_id: "user_A",
        page_id: "page_A",
        type: "note",
        order: 501,
        content: { text: "Secret A page 2" },
        metadata: {},
        created_at: "2026-03-01T00:00:01.000Z",
        updated_at: "2026-03-01T00:00:01.000Z",
        deleted: false
      }
    ];
    const userBBlocks = [
      {
        id: "blk_B_0001",
        user_id: "user_B",
        page_id: "page_B",
        type: "note",
        order: 1,
        content: { text: "User B Data" },
        metadata: {},
        created_at: "2026-03-02T00:00:00.000Z",
        updated_at: "2026-03-02T00:00:00.000Z",
        deleted: false
      }
    ];

    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onSelect: async (table, state) => {
        if (table !== "blocks") return { data: [], error: null };
        if (state.filters.user_id === "user_A") {
          if (state.rangeArgs[0] === 0) {
            return { data: userABlocksPage1, error: null };
          }
          notifyPage2Entered();
          await page2Gate;
          return { data: userABlocksPage2, error: null };
        }
        if (state.filters.user_id === "user_B") {
          return { data: userBBlocks, error: null };
        }
        return { data: [], error: null };
      }
    });

    const syncAPromise = syncManager.syncNow("user_A");
    await page2Entered;

    // Rapidly sign out User A and sign in User B while User A's paginated pull is mid-flight
    await act(async () => {
      const signOutP = authSnapshot.signOut();
      globalThis.__supabaseMock.emitAuthChange("SIGNED_IN", {
        user: { id: "user_B", email: "b@example.com" }
      });
      await signOutP;
      await new Promise((r) => setTimeout(r, 30));
    });

    // Release User A's stale page 2 response AFTER switching to User B
    releasePage2();
    await syncAPromise;

    expect(localStorage.getItem("stones-current-user-id")).toBe("user_B");
    await syncManager.syncNow("user_B");

    const allLocalBlocks = await db.blocks.toArray();
    expect(allLocalBlocks.some((b) => b.id.startsWith("blk_A_"))).toBe(false);
    expect(allLocalBlocks.map((b) => b.id)).toEqual(["blk_B_0001"]);
    expect(useAppStore.getState().blocks.some((b) => b.id.startsWith("blk_A_"))).toBe(false);
  });

  it("paginates >1200 remote rows with duplicate updated_at timestamps and remote tombstones", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");

    // Pre-seed 5 previously-synced local blocks that should be deleted by remote tombstones
    for (let i = 0; i < 5; i++) {
      const id = `blk_${String(i).padStart(4, "0")}`;
      await db.blocks.put({
        id,
        pageId: "page_1",
        type: "note",
        order: i + 1,
        content: { text: "To be deleted" },
        metadata: {
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      });
      await db.sync_meta.put({
        id,
        entity: "block",
        synced_at: "2026-01-01T00:00:00.000Z"
      });
    }

    const totalRows = 1250;
    const remoteRows = Array.from({ length: totalRows }, (_, i) => {
      // Group into batches of 50 sharing identical updated_at timestamps
      const bucket = Math.floor(i / 50);
      const ts = `2026-02-01T00:${String(bucket).padStart(2, "0")}:00.000Z`;
      return {
        id: `blk_${String(i).padStart(4, "0")}`,
        user_id: "user_1",
        page_id: "page_1",
        type: "note",
        order: i + 1,
        content: { text: `Row ${i}` },
        metadata: {},
        created_at: "2026-02-01T00:00:00.000Z",
        updated_at: ts,
        deleted: i < 50 // first 50 rows are tombstones (including the 5 pre-seeded local rows)
      };
    });

    const ranges = [];
    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onSelect: async (table, state) => {
        if (table !== "blocks") return { data: [], error: null };
        ranges.push(state.rangeArgs);
        const [from, to] = state.rangeArgs;
        return { data: remoteRows.slice(from, to + 1), error: null };
      }
    });

    await syncManager.syncNow("user_1");

    expect(ranges).toEqual([
      [0, 499],
      [500, 999],
      [1000, 1499]
    ]);
    // 1250 - 50 tombstones = 1200 live blocks, and none of the 5 pre-seeded blocks survive
    expect(await db.blocks.count()).toBe(1200);
    for (let i = 0; i < 50; i++) {
      expect(await db.blocks.get(`blk_${String(i).padStart(4, "0")}`)).toBeUndefined();
    }
    expect(await db.blocks.get("blk_1249")).toBeTruthy();
    const cursor = await db.sync_meta.get("cursor_block");
    expect(cursor.synced_at).toBe(remoteRows[totalRows - 1].updated_at);
  });

  it("isolates parent 400 permanent failure vs transient 500 vs valid item, and resets failed -> pending on edit", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");

    await db.workspaces.put({ id: "ws_bad", title: "Bad WS", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
    await db.pages.put({ id: "page_transient", workspaceId: "ws_1", sectionId: null, title: "Transient", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
    await db.blocks.put({ id: "blk_ok", pageId: "page_ok", type: "note", order: 1, content: { text: "OK" }, metadata: { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" } });

    await enqueueMutation("workspace", "ws_bad", "upsert", { id: "ws_bad", title: "Bad WS" });
    await enqueueMutation("page", "page_transient", "upsert", { id: "page_transient", title: "Transient" });
    await enqueueMutation("block", "blk_ok", "upsert", { id: "blk_ok" });

    let shouldFailWsBad = true;
    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onUpsert: async (_table, record) => {
        if (record.id === "ws_bad" && shouldFailWsBad) {
          return { error: { message: "Bad request", status: 400 } };
        }
        if (record.id === "page_transient") {
          return { error: { message: "Server busy", status: 500 } };
        }
        return { error: null };
      }
    });

    await syncManager.syncNow("user_1");

    const queueAfterFirstSync = await db.sync_queue.toArray();
    const wsRow = queueAfterFirstSync.find((r) => r.entityId === "ws_bad");
    const pageRow = queueAfterFirstSync.find((r) => r.entityId === "page_transient");
    const blkRow = queueAfterFirstSync.find((r) => r.entityId === "blk_ok");

    expect(wsRow.status).toBe("failed");
    expect(wsRow.nextAttemptAt).toBeNull();
    expect(pageRow.status).toBe("pending");
    expect(pageRow.attempts).toBe(1);
    expect(Date.parse(pageRow.nextAttemptAt)).toBeGreaterThan(Date.now());
    expect(blkRow).toBeUndefined(); // valid independent block succeeded!

    // Subsequent user edit supersedes "failed" back to "pending" and succeeds on next sync
    shouldFailWsBad = false;
    await enqueueMutation("workspace", "ws_bad", "upsert", { id: "ws_bad", title: "Fixed WS" });
    const resetRow = (await db.sync_queue.toArray()).find((r) => r.entityId === "ws_bad");
    expect(resetRow.status).toBe("pending");
    expect(resetRow.attempts).toBe(0);
    expect(resetRow.error).toBe("");

    await syncManager.syncNow("user_1");
    const remainingWs = (await db.sync_queue.toArray()).find((r) => r.entityId === "ws_bad");
    expect(remainingWs).toBeUndefined();
  });

  it("undoLastChange handles double-invocation concurrency, preserves pulledAt remote additions, and undoes pushed local items", async () => {
    localStorage.setItem("stones-current-user-id", "user_1");
    await useAppStore.getState().initialize();
    const wsId = useAppStore.getState().workspaces[0].id;

    // Create Page 1 (snapshot 1)
    resetUndoDebounce();
    await useAppStore.getState().createPage(null, "Local One");
    const localPage1 = useAppStore.getState().activePageId;

    // Create Page 2 (snapshot 2)
    resetUndoDebounce();
    await useAppStore.getState().createPage(null, "Local Two Pushed");
    const localPage2 = useAppStore.getState().activePageId;
    expect(useAppStore.getState().undoStack).toHaveLength(2);

    // Push Local Page 2 to remote via syncManager (sets synced_at WITHOUT pulledAt)
    globalThis.__supabaseMock.fromImpl = makeSupabaseTableMock({
      onUpsert: async () => ({ error: null }),
      onSelect: async (table) => {
        if (table === "pages") {
          return {
            data: [
              {
                id: "page_remote_pulled",
                user_id: "user_1",
                workspace_id: wsId,
                section_id: null,
                title: "Pulled Remote Page",
                archived: false,
                archived_at: null,
                created_at: new Date(Date.now() + 2000).toISOString(),
                updated_at: new Date(Date.now() + 2000).toISOString(),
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
    await useAppStore.getState().syncDbUpdates();

    // Verify localPage2 has sync_meta without pulledAt, and remote page has pulledAt
    expect((await db.sync_meta.get(localPage2)).pulledAt).toBeUndefined();
    expect((await db.sync_meta.get("page_remote_pulled")).pulledAt).toBeTruthy();

    // Double concurrent undo: must pop only 1 snapshot (undoing Local Two Pushed, keeping Local One and Pulled Remote Page)
    await Promise.all([
      useAppStore.getState().undoLastChange(),
      useAppStore.getState().undoLastChange()
    ]);

    expect(useAppStore.getState().undoStack).toHaveLength(1);
    const pageIds = useAppStore.getState().pages.map((p) => p.id);
    expect(pageIds).toContain(localPage1);
    expect(pageIds).toContain("page_remote_pulled");
    expect(pageIds).not.toContain(localPage2);

    // Verify delete mutation was queued for the undone pushed local item
    const queued = await db.sync_queue.toArray();
    expect(
      queued.some((q) => q.entity === "page" && q.entityId === localPage2 && q.operation === "delete")
    ).toBe(true);
  });

  it("assigns distinct monotonically ordered values across 10 concurrent addBlock calls on the same page", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "Concurrent Page");
    const pageId = useAppStore.getState().activePageId;

    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        useAppStore.getState().addTaskBlock({ pageId, title: `Concurrent Task ${i}` })
      )
    );

    const pageBlocks = useAppStore
      .getState()
      .blocks.filter((b) => b.pageId === pageId)
      .sort((a, b) => a.order - b.order);

    expect(pageBlocks).toHaveLength(10);
    expect(pageBlocks.map((b) => b.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe("Challenger Probe 3: Recurrence, Dependency DAG/Cycles, Dates & Bin (#13, #17, #20, #27, #31)", () => {
  beforeEach(async () => {
    await clearLocalWorkspaceData();
    useAppStore.getState().resetWorkspaceState();
    resetUndoDebounce();
  });

  afterEach(() => {
    useAppStore.getState().resetWorkspaceState();
  });

  it("handles large-scale indexRecurringBlocks + 42-day calendar scan + bounded 90-day history efficiently", () => {
    const start = new Date();
    start.setDate(start.getDate() - 365);
    const startStr = toLocalDateString(start);

    const blocks = [];
    for (let t = 0; t < 40; t++) {
      const tplId = `tpl_perf_${t}`;
      blocks.push({
        id: tplId,
        type: "recurring_template",
        content: { title: `Routine ${t}`, subtasks: [] },
        metadata: {
          status: "active",
          recurrence: t % 2 === 0 ? "daily" : "weekdays",
          startDate: startStr,
          createdAt: start.toISOString()
        }
      });
      for (let d = 0; d < 50; d++) {
        const dt = new Date();
        dt.setDate(dt.getDate() - d);
        const dateStr = toLocalDateString(dt);
        blocks.push({
          id: deterministicRepeatId("done", tplId, dateStr),
          type: "completed_repeat",
          content: { templateId: tplId },
          metadata: { completedDate: dateStr, completedAt: dt.toISOString() }
        });
      }
    }

    const t0 = performance.now();
    const indexed = indexRecurringBlocks(blocks);
    const calendarResults = [];
    const base = new Date();
    for (let i = 0; i < 42; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      calendarResults.push(getVirtualTasksForDate(toLocalDateString(d), blocks, indexed));
    }
    const history = getHistoryVirtualTasks(blocks, undefined, indexed);
    const elapsedMs = performance.now() - t0;

    expect(calendarResults).toHaveLength(42);
    expect(history.length).toBeGreaterThan(0);
    // Daily templates (20 of them) each produce at most 91 days (90 days back + today)
    const tpl0History = history.filter((h) => h.templateId === "tpl_perf_0");
    expect(tpl0History).toHaveLength(91);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it("allows diamond DAG dependencies (A -> B, A -> C, B -> D, C -> D) while rejecting multi-hop cycles (A -> B -> C -> A)", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "DAG Page");
    const pageId = useAppStore.getState().activePageId;

    await useAppStore.getState().addTaskBlock({ pageId, title: "A" });
    await useAppStore.getState().addTaskBlock({ pageId, title: "B" });
    await useAppStore.getState().addTaskBlock({ pageId, title: "C" });
    await useAppStore.getState().addTaskBlock({ pageId, title: "D" });
    const [tA, tB, tC, tD] = useAppStore.getState().blocks;

    // Diamond DAG: A -> B, A -> C, B -> D, C -> D must ALL succeed
    expect(await useAppStore.getState().setTaskDependencies(tB.id, [tD.id])).toBe(true);
    expect(await useAppStore.getState().setTaskDependencies(tC.id, [tD.id])).toBe(true);
    expect(await useAppStore.getState().setTaskDependencies(tA.id, [tB.id, tC.id])).toBe(true);

    // Multi-hop cycle D -> A (creates A -> B -> D -> A) must be rejected
    expect(await useAppStore.getState().setTaskDependencies(tD.id, [tA.id])).toBe(false);
    expect(useAppStore.getState().error).toMatch(/circular/i);

    // Verify TaskDetailPanel marks A as Cycle for D, while NOT marking D as Cycle for C
    useAppStore.setState({ selectedTaskId: tD.id });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(createElement(TaskDetailPanel));
      });
      const labels = Array.from(container.querySelectorAll("label"));
      const aLabel = labels.find((l) => l.textContent.includes("A"));
      expect(aLabel.textContent).toContain("Cycle");
      expect(aLabel.querySelector('input[type="checkbox"]').disabled).toBe(true);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });

  it("handles same-day pause+resume, resume day active, and legacy pausedAt fallback in pausedRanges", async () => {
    await useAppStore.getState().initialize();
    const today = todayIso();

    const tpl = await useAppStore.getState().addRepeatedTask({
      title: "Same Day Pause Resume",
      recurrence: "daily",
      startDate: "2026-01-01"
    });

    await useAppStore.getState().pauseRepeatedTask(tpl.id);
    await useAppStore.getState().resumeRepeatedTask(tpl.id);

    const updated = useAppStore.getState().blocks.find((b) => b.id === tpl.id);
    expect(updated.metadata.status).toBe("active");
    expect(updated.metadata.pausedAt).toBeUndefined();
    expect(updated.metadata.pausedRanges).toEqual([{ start: today, end: today }]);

    // Same-day pause+resume must pause zero days (today and future days remain active)
    expect(getVirtualTasksForDate(today, [updated])).toHaveLength(1);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    expect(getVirtualTasksForDate(toLocalDateString(tomorrow), [updated])).toHaveLength(1);

    // Multi-day pausedRange: resume day (end) is active, intermediate days skipped
    const multiDayRange = {
      id: "tpl_multi_pause",
      type: "recurring_template",
      content: { title: "Multi", subtasks: [] },
      metadata: {
        status: "active",
        recurrence: "daily",
        startDate: "2026-01-01",
        pausedRanges: [{ start: "2026-06-10", end: "2026-06-13" }]
      }
    };
    expect(getVirtualTasksForDate("2026-06-10", [multiDayRange])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-06-11", [multiDayRange])).toHaveLength(0);
    expect(getVirtualTasksForDate("2026-06-12", [multiDayRange])).toHaveLength(0);
    expect(getVirtualTasksForDate("2026-06-13", [multiDayRange])).toHaveLength(1);

    // Legacy pausedAt without pausedRanges fallback
    const legacyPaused = {
      id: "tpl_legacy_pause",
      type: "recurring_template",
      content: { title: "Legacy", subtasks: [] },
      metadata: {
        status: "paused",
        pausedAt: "2026-06-10",
        recurrence: "daily",
        startDate: "2026-01-01"
      }
    };
    expect(getVirtualTasksForDate("2026-06-10", [legacyPaused])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-06-11", [legacyPaused])).toHaveLength(0);
  });

  it("deduplicates restorePageFromBin, cleans recentlyDeleted on permanentlyDeletePageFromBin, and guards NaN deletedAt in RecycleBinModal", async () => {
    await useAppStore.getState().initialize();
    await useAppStore.getState().createPage(null, "Bin Page");
    const pageId = useAppStore.getState().activePageId;
    const pageObj = useAppStore.getState().pages.find((p) => p.id === pageId);

    await useAppStore.getState().deletePage(pageId);
    expect(useAppStore.getState().deletedPagesBin).toHaveLength(1);
    const binId = useAppStore.getState().deletedPagesBin[0].id;

    // Inject duplicate page & NaN deletedAt bin item to test deduplication and NaN guard
    useAppStore.setState((state) => ({
      pages: [...state.pages, pageObj],
      deletedPagesBin: [
        ...state.deletedPagesBin,
        { id: "bin_nan", page: { id: "page_nan", title: "Corrupt Date Page" }, blocks: [], deletedAt: "not-a-date" }
      ]
    }));

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(createElement(RecycleBinModal));
      });
      expect(container.textContent).not.toContain("NaN");
      expect(container.textContent).toContain("Scheduled for cleanup");
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }

    // Restoring from bin deduplicates state.pages and clears both deletedPagesBin and recentlyDeleted
    await useAppStore.getState().restorePageFromBin(binId);
    expect(useAppStore.getState().pages.filter((p) => p.id === pageId)).toHaveLength(1);
    expect(useAppStore.getState().deletedPagesBin.some((b) => b.id === binId)).toBe(false);
    expect(
      useAppStore.getState().recentlyDeleted.some((r) => r.payload?.page?.id === pageId)
    ).toBe(false);

    // Permanently deleting clears matching recentlyDeleted too
    await useAppStore.getState().deletePage(pageId);
    const binId2 = useAppStore.getState().deletedPagesBin[0].id;
    await useAppStore.getState().permanentlyDeletePageFromBin(binId2);
    expect(
      useAppStore.getState().recentlyDeleted.some((r) => r.payload?.page?.id === pageId)
    ).toBe(false);
  });
});
