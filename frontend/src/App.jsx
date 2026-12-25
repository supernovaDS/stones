import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "./store/useAppStore";
import { getArchivedPageIds, notifyDueReminders } from "./utils/helpers";
import { useAuth } from "./contexts/AuthContext";
import { useSync } from "./hooks/useSync";
import { ArrowDown, ArrowUp } from "lucide-react";

import { Toaster, toast } from "sonner";
import { AuthPage } from "./components/auth/AuthPage";
import { Sidebar } from "./components/layout/Sidebar";
import { Topbar } from "./components/layout/Topbar";
import { WorkspaceView, TaskListView, CalendarView, InsightsView } from "./components/views";
import { TaskDetailPanel, TaskModal, CommandPalette, SettingsModal, SectionsModal, RecurringTasksModal, RecoveryModal, RecycleBinModal, ArchivedPagesModal, UnarchivePageModal } from "./components/modals";
import { ContextMenu } from "./components/ui";

function App() {
  const auth = useAuth();
  const syncStatus = useSync(auth.user);
  const {
    activePageId,
    addTaskBlock,
    blocks,
    closeTaskModal,
    error,
    setError,
    initialize,
    loading,
    pages,
    selectedTaskId,
    setSelectedTask,
    setNotification,
    taskModalParams,
    settingsOpen,
    setSettingsOpen,
    sectionsModalOpen,
    setSectionsModalOpen,
    recurringTasksOpen,
    setRecurringTasksOpen,
    recycleBinOpen,
    setRecycleBinOpen,
    recoveryOpen,
    setRecoveryOpen,
    archivedPagesOpen,
    setArchivedPagesOpen,
    unarchiveModalPage,
    setUnarchiveModalPage,
    sidebarHidden,
    setSidebarHidden,
    theme,
    density,
    undoLastChange,
    view
  } = useAppStore(
    useShallow((state) => ({
      activePageId: state.activePageId,
      addTaskBlock: state.addTaskBlock,
      blocks: state.blocks,
      closeTaskModal: state.closeTaskModal,
      error: state.error,
      setError: state.setError,
      initialize: state.initialize,
      loading: state.loading,
      pages: state.pages,
      selectedTaskId: state.selectedTaskId,
      setSelectedTask: state.setSelectedTask,
      setNotification: state.setNotification,
      taskModalParams: state.taskModalParams,
      settingsOpen: state.settingsOpen,
      setSettingsOpen: state.setSettingsOpen,
      sectionsModalOpen: state.sectionsModalOpen,
      setSectionsModalOpen: state.setSectionsModalOpen,
      recurringTasksOpen: state.recurringTasksOpen,
      setRecurringTasksOpen: state.setRecurringTasksOpen,
      recycleBinOpen: state.recycleBinOpen,
      setRecycleBinOpen: state.setRecycleBinOpen,
      recoveryOpen: state.recoveryOpen,
      setRecoveryOpen: state.setRecoveryOpen,
      archivedPagesOpen: state.archivedPagesOpen,
      setArchivedPagesOpen: state.setArchivedPagesOpen,
      unarchiveModalPage: state.unarchiveModalPage,
      setUnarchiveModalPage: state.setUnarchiveModalPage,
      sidebarHidden: state.sidebarHidden,
      setSidebarHidden: state.setSidebarHidden,
      theme: state.theme,
      density: state.density,
      undoLastChange: state.undoLastChange,
      view: state.view
    }))
  );

  const [commandOpen, setCommandOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isNotFoundRoute, setIsNotFoundRoute] = useState(() => {
    const pathname = window.location.pathname || "/";
    return pathname !== "/" && pathname !== "/index.html";
  });

  // ── Scroll position persistence ──────────────────────────────
  const scrollPositionsRef = useRef({});
  const isRestoringRef = useRef(false);
  const restoreRafRef = useRef(null);
  const restoreTimerRef = useRef(null);

  const scrollKey = sectionsModalOpen
    ? "view-sections"
    : view === "workspace"
      ? `workspace-${activePageId}`
      : `view-${view}`;

  const cancelRestoreScroll = useCallback(() => {
    if (restoreRafRef.current !== null) {
      cancelAnimationFrame(restoreRafRef.current);
      restoreRafRef.current = null;
    }
    if (restoreTimerRef.current !== null) {
      window.clearTimeout(restoreTimerRef.current);
      restoreTimerRef.current = null;
    }
  }, []);

  // Helper: instantly jump to a scroll position, bypassing CSS scroll-behavior: smooth
  const restoreScroll = useCallback(
    (target) => {
      if (typeof target !== "number" || target < 0) return;
      cancelRestoreScroll();
      isRestoringRef.current = true;
      window.scrollTo({ top: target, behavior: "instant" });
      restoreRafRef.current = requestAnimationFrame(() => {
        restoreRafRef.current = null;
        window.scrollTo({ top: target, behavior: "instant" });
        restoreTimerRef.current = window.setTimeout(() => {
          restoreTimerRef.current = null;
          window.scrollTo({ top: target, behavior: "instant" });
          isRestoringRef.current = false;
        }, 80);
      });
    },
    [cancelRestoreScroll]
  );

  // Restore scroll position when the active page or view changes
  useEffect(() => {
    const target = scrollPositionsRef.current[scrollKey] ?? 0;
    restoreScroll(target);
    return () => {
      cancelRestoreScroll();
      isRestoringRef.current = false;
    };
  }, [scrollKey, restoreScroll, cancelRestoreScroll]);

  // Save on every scroll & restore on minimize/restore
  useEffect(() => {
    const savePosition = () => {
      if (!isRestoringRef.current) {
        scrollPositionsRef.current[scrollKey] = window.scrollY;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (!isRestoringRef.current) {
          scrollPositionsRef.current[scrollKey] = window.scrollY;
        }
      } else if (document.visibilityState === "visible") {
        const target = scrollPositionsRef.current[scrollKey];
        if (typeof target === "number") {
          restoreScroll(target);
        }
      }
    };

    const onBlur = () => {
      if (!isRestoringRef.current) {
        scrollPositionsRef.current[scrollKey] = window.scrollY;
      }
    };

    const onFocus = () => {
      const target = scrollPositionsRef.current[scrollKey];
      if (typeof target === "number" && Math.abs(window.scrollY - target) > 2) {
        restoreScroll(target);
      }
    };

    window.addEventListener("scroll", savePosition, { passive: true });
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.removeEventListener("scroll", savePosition);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancelRestoreScroll();
      isRestoringRef.current = false;
    };
  }, [scrollKey, restoreScroll, cancelRestoreScroll]);

  // ── Scroll to Top/Bottom button ────────────────────────────
  const [scrollDirection, setScrollDirection] = useState("down");
  const [isScrollVisible, setIsScrollVisible] = useState(false);

  useEffect(() => {
    let ticking = false;

    const updateScrollButton = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const scrollTop = window.scrollY;
          const docHeight = document.documentElement.scrollHeight;
          const winHeight = window.innerHeight;

          setIsScrollVisible(docHeight > winHeight + 150);
          setScrollDirection(scrollTop > (docHeight - winHeight) / 2 ? "up" : "down");
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener("scroll", updateScrollButton, { passive: true });
    window.addEventListener("resize", updateScrollButton);
    updateScrollButton();

    const observer = new ResizeObserver(updateScrollButton);
    observer.observe(document.documentElement);

    return () => {
      window.removeEventListener("scroll", updateScrollButton);
      window.removeEventListener("resize", updateScrollButton);
      observer.disconnect();
    };
  }, []);

  const handleScrollClick = () => {
    if (scrollDirection === "up") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
    }
  };

  const activePage = pages.find((page) => page.id === activePageId);

  const openTasks = useMemo(() => {
    const archivedPageIds = getArchivedPageIds(pages);
    return blocks.filter(
      (block) =>
        block.type === "task" &&
        !block.metadata?.archived &&
        !archivedPageIds.has(block.pageId) &&
        !block.metadata.completed &&
        !block.metadata.failed
    );
  }, [blocks, pages]);

  // ── Sync UI updates ─────────────────────────────────────────
  useEffect(() => {
    if (!syncStatus.lastSyncedAt && !(syncStatus.pulledRevision > 0)) return undefined;
    let cancelled = false;
    void (async () => {
      await useAppStore.getState().syncDbUpdates?.();
      if (cancelled || auth.loading || !auth.user) return;
      const store = useAppStore.getState();
      if (!store.loading && syncStatus.lastSyncedAt && store.workspaces.length === 0) {
        await store.ensureDefaultWorkspace?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [syncStatus.lastSyncedAt, syncStatus.pulledRevision, auth.loading, auth.user, loading]);

  // ── Bootstrap ───────────────────────────────────────────────
  useEffect(() => {
    if (auth.loading) return;
    if (auth.authEnabled && !auth.session) return;
    void initialize({ skipSeed: Boolean(auth.user) });
  }, [initialize, auth.loading, auth.authEnabled, auth.session, auth.user]);

  // ── Theme sync ──────────────────────────────────────────────
  useEffect(() => {
    const isDark = theme === "dark";

    document.documentElement.classList.add("disable-transitions");
    document.documentElement.classList.toggle("dark", isDark);

    const timer = setTimeout(() => {
      document.documentElement.classList.remove("disable-transitions");
    }, 50);

    return () => clearTimeout(timer);
  }, [theme]);

  // ── Density sync ────────────────────────────────────────────
  useEffect(() => {
    const mode = density === "compact" ? "compact" : "comfortable";
    document.documentElement.dataset.density = mode;
  }, [density]);

  // ── Global keyboard shortcuts ───────────────────────────────
  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
        const target = event.target;
        const isEditable =
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable ||
            target.closest?.("[contenteditable]"));
        if (!isEditable) {
          event.preventDefault();
          void undoLastChange();
        }
        return;
      }
      if (event.key === "Escape") {
        if (commandOpen) setCommandOpen(false);
        else if (taskModalParams) closeTaskModal();
        else if (unarchiveModalPage) setUnarchiveModalPage(null);
        else if (archivedPagesOpen) setArchivedPagesOpen(false);
        else if (recycleBinOpen) setRecycleBinOpen(false);
        else if (recoveryOpen) setRecoveryOpen(false);
        else if (recurringTasksOpen) setRecurringTasksOpen(false);
        else if (sectionsModalOpen) setSectionsModalOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (selectedTaskId) setSelectedTask(undefined);
        else setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    undoLastChange,
    commandOpen,
    taskModalParams,
    closeTaskModal,
    unarchiveModalPage,
    setUnarchiveModalPage,
    archivedPagesOpen,
    setArchivedPagesOpen,
    recycleBinOpen,
    setRecycleBinOpen,
    recoveryOpen,
    setRecoveryOpen,
    recurringTasksOpen,
    setRecurringTasksOpen,
    sectionsModalOpen,
    setSectionsModalOpen,
    settingsOpen,
    setSettingsOpen,
    selectedTaskId,
    setSelectedTask
  ]);

  // ── Reminder polling ────────────────────────────────────────
  useEffect(() => {
    const checkReminders = () => notifyDueReminders(openTasks, setNotification);
    checkReminders();
    const interval = window.setInterval(checkReminders, 60 * 1000);
    return () => window.clearInterval(interval);
  }, [openTasks, setNotification]);

  // ── Toast notifications ─────────────────────────────────────
  useEffect(() => {
    if (error) {
      toast.error(error);
      setError(undefined);
    }
  }, [error, setError]);

  if (isNotFoundRoute) {
    return (
      <main className="app-shell grid min-h-screen place-items-center p-4">
        <section className="modal-card w-[min(92vw,460px)] p-6">
          <div className="mb-4 flex items-center gap-3">
            <img
              alt="Stones logo"
              className="h-12 w-12 rounded-lg border-[3px] border-black object-cover shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:shadow-[3px_3px_0_#000]"
              src="/stones_logo_2.png"
            />
            <span className="inline-block rounded-md border-2 border-black bg-[#ffdc4a] px-2.5 py-0.5 text-xs font-black uppercase tracking-wider dark:border-[#1e232a] dark:bg-[#7a6200] dark:text-white">
              Error 404
            </span>
          </div>
          <h1 className="mb-2 text-3xl font-black">Page not found</h1>
          <p className="mb-6 text-sm font-bold text-stone-600 dark:text-[#9a958d]">
            That route does not exist in Stones. Return to your workspace to continue.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              className="nb-button action"
              onClick={() => {
                window.history.replaceState(null, "", "/");
                setIsNotFoundRoute(false);
              }}
              type="button"
            >
              Back to Stones
            </button>
            <a
              className="nb-button"
              href="https://supernovads.github.io/stones/"
              rel="noopener noreferrer"
              target="_blank"
            >
              Design System
            </a>
          </div>
        </section>
      </main>
    );
  }

  if (auth.loading) {
    return (
      <main className="app-shell grid min-h-screen place-items-center p-6">
        <div className="brutal-card bg-[#ffdc4a] px-6 py-4 text-lg font-black">
          Restoring session...
        </div>
      </main>
    );
  }

  if (auth.authEnabled && !auth.session) {
    return (
      <>
        <AuthPage />
        <Toaster position="top-center" />
      </>
    );
  }

  if (loading) {
    return (
      <main className="app-shell grid min-h-screen place-items-center p-6">
        <div className="brutal-card bg-[#ffdc4a] px-6 py-4 text-lg font-black">
          Loading workspace...
        </div>
      </main>
    );
  }

  const handleMenuToggle = () => {
    if (window.innerWidth <= 1024) {
      setSidebarOpen((prev) => !prev);
    } else {
      setSidebarHidden(!sidebarHidden);
    }
  };

  // ── Main render ─────────────────────────────────────────────
  return (
    <main className="app-shell">
      <div className={`layout-grid ${sidebarHidden ? "layout-grid-collapsed" : ""}`}>
        <div
          className={`sidebar-backdrop${sidebarOpen ? " sidebar-backdrop-visible" : ""}`}
          onClick={() => setSidebarOpen(false)}
        />
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          isHiddenDesktop={sidebarHidden}
        />

        <section className="content-shell">
          <Topbar
            onCommandOpen={() => setCommandOpen(true)}
            onMenuToggle={handleMenuToggle}
            activePage={activePage}
            view={view}
            sectionsOpen={sectionsModalOpen}
          />
          {sectionsModalOpen ? (
            <SectionsModal onSelectSectionCloseMobile={() => setSidebarOpen(false)} />
          ) : (
            <>
              {view === "workspace" && activePage ? (
                <WorkspaceView pageId={activePage.id} />
              ) : null}
              {view === "tasks" ? <TaskListView /> : null}
              {view === "calendar" ? <CalendarView /> : null}
              {view === "insights" ? <InsightsView /> : null}
            </>
          )}
        </section>
      </div>

      {selectedTaskId ? <TaskDetailPanel /> : null}
      {taskModalParams ? (
        <TaskModal
          initialParams={taskModalParams}
          onClose={closeTaskModal}
          onSubmit={async (taskData) => {
            await addTaskBlock(taskData);
          }}
        />
      ) : null}
      {commandOpen ? <CommandPalette onClose={() => setCommandOpen(false)} /> : null}
      {settingsOpen ? <SettingsModal syncStatus={syncStatus} /> : null}
      {recurringTasksOpen ? <RecurringTasksModal onClose={() => setRecurringTasksOpen(false)} /> : null}
      {recycleBinOpen ? <RecycleBinModal /> : null}
      {recoveryOpen ? <RecoveryModal /> : null}
      {archivedPagesOpen ? <ArchivedPagesModal /> : null}
      {unarchiveModalPage ? <UnarchivePageModal /> : null}
      <ContextMenu />
      <Toaster
        position="top-center"
        toastOptions={{
          className: "toast-success",
          error: {
            className: "toast-error"
          }
        }}
      />
      {isScrollVisible && (
        <button
          className="scroll-btn"
          onClick={handleScrollClick}
          title={scrollDirection === "up" ? "Scroll to top" : "Scroll to bottom"}
          type="button"
        >
          {scrollDirection === "up" ? <ArrowUp size={22} /> : <ArrowDown size={22} />}
        </button>
      )}
    </main>
  );
}

export default App;
