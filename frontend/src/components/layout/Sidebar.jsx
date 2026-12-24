import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { clsx } from "clsx";
import { useShallow } from "zustand/react/shallow";
import {
  Archive,
  ChevronRight,
  Edit2,
  FolderOpen,
  LayoutGrid,
  Pin,
  PinOff,
  Plus,
  Settings,
  Trash2,
  X
} from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { resolveActiveSectionId, UNSECTIONED_SECTION_ID } from "../../store/storeHelpers";
import { navItems } from "../../utils/constants";

const SidebarPageItem = memo(function SidebarPageItem({
  page,
  isActive,
  isPinned,
  isMenuOpen,
  onSelect,
  onRename,
  onToggleMenu
}) {
  const promptRename = () => {
    const newTitle = window.prompt("Rename page:", page.title);
    if (newTitle && newTitle.trim()) {
      void onRename(page.id, newTitle.trim());
    }
  };

  return (
    <div
      className="group relative flex items-center"
      data-page-item={page.id}
      data-pinned={isPinned ? "true" : "false"}
    >
      <button
        className={clsx("nav-button flex-1 min-w-0 pr-10", isActive && "active")}
        onClick={() => onSelect(page.id)}
        onDoubleClick={promptRename}
        type="button"
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          {isPinned && (
            <Pin
              aria-label="Pinned page"
              className="shrink-0 text-stone-600 dark:text-[#ffdc4a]"
              size={12}
            />
          )}
          <span className="truncate min-w-0 flex-1">{page.title}</span>
        </span>
      </button>
      <button
        aria-expanded={isMenuOpen}
        aria-haspopup="menu"
        aria-label={`Settings for ${page.title}`}
        className={clsx(
          "absolute right-2 grid h-7 w-7 place-items-center rounded-md text-stone-600 transition hover:bg-black/10 hover:text-black dark:text-[#7a7670] dark:hover:bg-white/10 dark:hover:text-white",
          isMenuOpen
            ? "opacity-100 bg-black/10 text-black dark:bg-white/10 dark:text-white"
            : "opacity-100 md:opacity-0 group-hover:opacity-100"
        )}
        data-page-menu-trigger={page.id}
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu(page, e.currentTarget);
        }}
        title="Page settings"
        type="button"
      >
        <Settings
          size={14}
          className={clsx("section-tile-gear-icon", isMenuOpen && "rotate-45")}
        />
      </button>
    </div>
  );
});

export function Sidebar({ isOpen, onClose, isHiddenDesktop }) {
  const {
    activePageId,
    activeSectionId,
    blocks,
    createPage,
    deletePage,
    archivePage,
    renamePage,
    togglePinPage,
    pages,
    sections,
    setActivePage,
    setView,
    setSettingsOpen,
    sectionsModalOpen,
    setSectionsModalOpen,
    view
  } = useAppStore(
    useShallow((state) => ({
      activePageId: state.activePageId,
      activeSectionId: state.activeSectionId,
      blocks: state.blocks,
      createPage: state.createPage,
      deletePage: state.deletePage,
      archivePage: state.archivePage,
      renamePage: state.renamePage,
      togglePinPage: state.togglePinPage,
      pages: state.pages,
      sections: state.sections,
      setActivePage: state.setActivePage,
      setView: state.setView,
      setSettingsOpen: state.setSettingsOpen,
      sectionsModalOpen: state.sectionsModalOpen,
      setSectionsModalOpen: state.setSectionsModalOpen,
      view: state.view
    }))
  );

  const [openPageMenu, setOpenPageMenu] = useState(null);

  useEffect(() => {
    if (!openPageMenu) return;
    const handleOutsideMouseDown = (event) => {
      if (
        !event.target?.closest?.("[data-page-menu-popover]") &&
        !event.target?.closest?.("[data-page-menu-trigger]")
      ) {
        setOpenPageMenu(null);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpenPageMenu(null);
      }
    };
    const handleScroll = () => setOpenPageMenu(null);

    document.addEventListener("mousedown", handleOutsideMouseDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("scroll", handleScroll, { capture: true });
    window.addEventListener("resize", handleScroll);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("resize", handleScroll);
    };
  }, [openPageMenu]);

  const handleTogglePageMenu = useCallback((page, triggerEl) => {
    setOpenPageMenu((curr) => {
      if (curr?.pageId === page.id) return null;
      const rect = triggerEl.getBoundingClientRect();
      const menuWidth = 184;
      const estimatedHeight = 175;
      const viewportW = window.innerWidth || 1024;
      const viewportH = window.innerHeight || 768;

      const openAbove = rect.bottom + estimatedHeight + 10 > viewportH && rect.top > estimatedHeight;
      const left = Math.max(10, Math.min(rect.right - menuWidth, viewportW - menuWidth - 10));
      const top = openAbove ? Math.max(10, rect.top - estimatedHeight - 6) : rect.bottom + 6;

      return { pageId: page.id, left, top, openAbove };
    });
  }, []);

  const handleNav = useCallback(
    (action) => {
      setOpenPageMenu(null);
      action();
      onClose?.();
    },
    [onClose]
  );

  const handleSelectPage = useCallback(
    (id) => {
      setOpenPageMenu(null);
      setActivePage(id);
      onClose?.();
    },
    [setActivePage, onClose]
  );

  const handleCreatePage = useCallback(
    (sectionId = null) => {
      setOpenPageMenu(null);
      const defaultDate = new Date().toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric"
      });
      const targetSectionId = sectionId === UNSECTIONED_SECTION_ID ? null : sectionId;
      const promptMsg = targetSectionId ? "Enter page name for this section:" : "Enter page name:";
      const title = window.prompt(promptMsg, defaultDate);
      if (title !== null) {
        void createPage(targetSectionId, title.trim() || defaultDate);
        onClose?.();
      }
    },
    [createPage, onClose]
  );

  const pinnedPageIds = useMemo(() => {
    const set = new Set();
    for (const block of blocks || []) {
      if (block?.type === "page_pin" && !block.deleted && block.content?.pageId) {
        set.add(block.content.pageId);
      }
    }
    return set;
  }, [blocks]);

  const resolvedSectionId = useMemo(
    () => resolveActiveSectionId(activeSectionId, activePageId, pages, sections),
    [activeSectionId, activePageId, pages, sections]
  );

  const activeSection = useMemo(() => {
    if (!resolvedSectionId) return null;
    if (resolvedSectionId === UNSECTIONED_SECTION_ID) {
      return { id: UNSECTIONED_SECTION_ID, title: "Default" };
    }
    return sections.find((sec) => sec.id === resolvedSectionId) ?? null;
  }, [resolvedSectionId, sections]);

  const activeSectionPages = useMemo(() => {
    if (!resolvedSectionId) return [];
    return [...pages]
      .filter((p) => {
        if (p.archived) return false;
        if (resolvedSectionId === UNSECTIONED_SECTION_ID) return !p.sectionId;
        return p.sectionId === resolvedSectionId;
      })
      .sort((a, b) => {
        const pinDiff = Number(pinnedPageIds.has(b.id)) - Number(pinnedPageIds.has(a.id));
        if (pinDiff !== 0) return pinDiff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
  }, [pages, resolvedSectionId, pinnedPageIds]);

  const menuPage = openPageMenu
    ? pages.find((p) => p.id === openPageMenu.pageId && !p.archived)
    : null;
  const menuPagePinned = menuPage ? pinnedPageIds.has(menuPage.id) : false;

  return (
    <aside
      aria-label="Workspace navigation"
      className={clsx(
        "sidebar-shell",
        isOpen && "sidebar-open",
        isHiddenDesktop && "sidebar-desktop-hidden"
      )}
    >
      <div className="sidebar-brand-header border-b-4 border-black bg-[#ffdc4a] p-4 dark:border-[#1e232a] dark:bg-[#0c0e11]">
        <div className="flex items-center gap-3">
          <div className="sidebar-logo-frame grid h-14 w-14 place-items-center overflow-hidden rounded-lg border-[3px] border-black bg-white shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
            <img alt="Stones logo" className="h-full w-full object-cover" src="/stones_logo_2.png" />
          </div>
          <div className="min-w-0">
            <h1 className="brand-word leading-tight">Stones</h1>
          </div>
          <button
            className="icon-button ml-auto"
            onClick={() => setSettingsOpen(true)}
            title="Settings"
            type="button"
          >
            <Settings size={16} />
          </button>

          <button
            className="icon-button sidebar-close-btn"
            onClick={onClose}
            title="Close sidebar"
            type="button"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <nav className="sidebar-nav grid gap-2 p-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={clsx("nav-button", !sectionsModalOpen && view === item.id && "active")}
              onClick={() => handleNav(() => setView(item.id))}
              type="button"
            >
              <Icon size={17} />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Pages Launcher Button -> Opens Full Working Screen Sections View */}
      <div className="sidebar-pages-header mx-4 mb-3 border-t-4 border-black pt-4 dark:border-[#1e232a]">
        <button
          aria-label="Open Pages and Sections"
          aria-pressed={sectionsModalOpen}
          className={clsx(
            "nb-button w-full justify-between px-3.5",
            sectionsModalOpen && "primary"
          )}
          data-testid="sidebar-pages-btn"
          onClick={() => {
            setOpenPageMenu(null);
            setSectionsModalOpen(!sectionsModalOpen);
            onClose?.();
          }}
          type="button"
        >
          <span className="flex items-center gap-2.5 font-black">
            <LayoutGrid size={16} />
            <span>Pages</span>
          </span>
          <ChevronRight
            size={15}
            className={
              sectionsModalOpen
                ? "text-black dark:text-[#c8c3ba]"
                : "text-stone-500 dark:text-[#7a7670]"
            }
          />
        </button>
      </div>

      {/* Currently Open Section Header */}
      {activeSection ? (
        <div className="mx-4 mb-1.5 flex items-center justify-between gap-2 px-1">
          <button
            className="flex min-w-0 items-center gap-1.5 text-left text-[11px] font-black uppercase tracking-wider text-stone-600 transition-colors hover:text-black dark:text-[#7a7670] dark:hover:text-[#c8c3ba]"
            onClick={() => setSectionsModalOpen(true)}
            title="Switch section"
            type="button"
          >
            <FolderOpen size={13} className="shrink-0" />
            <span className="truncate">{activeSection.title}</span>
          </button>
          <button
            className="icon-button pages-btn !h-6 !w-6 shrink-0"
            onClick={() => handleCreatePage(activeSection.id)}
            title={`New page in ${activeSection.title}`}
            type="button"
          >
            <Plus size={13} />
          </button>
        </div>
      ) : null}

      {/* Pages of ONLY the currently open section (pinned first) */}
      <div className="sidebar-pages-list flex min-h-[8rem] flex-1 flex-col gap-2 overflow-auto px-4 pt-1 pb-2">
        {activeSectionPages.length > 0 ? (
          activeSectionPages.map((page) => (
            <SidebarPageItem
              key={page.id}
              page={page}
              isActive={!sectionsModalOpen && activePageId === page.id && view === "workspace"}
              isPinned={pinnedPageIds.has(page.id)}
              isMenuOpen={openPageMenu?.pageId === page.id}
              onSelect={handleSelectPage}
              onRename={renamePage}
              onToggleMenu={handleTogglePageMenu}
            />
          ))
        ) : (
          <div className="rounded-lg border-2 border-dashed border-stone-300 bg-white/60 p-3 text-center dark:border-[#1e232a] dark:bg-[#12151a]/60">
            <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">
              {activeSection
                ? `No pages in ${activeSection.title}`
                : "Open Pages to create a section"}
            </p>
            <button
              className="nb-button action mt-2.5 !min-h-0 h-8 px-3 text-xs font-black"
              onClick={() =>
                activeSection
                  ? handleCreatePage(activeSection.id)
                  : setSectionsModalOpen(true)
              }
              type="button"
            >
              <Plus size={13} /> {activeSection ? "New Page" : "Open Sections"}
            </button>
          </div>
        )}
      </div>

      {/* Portal dropdown menu so sidebar overflow never clips actions */}
      {menuPage &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="st-dropdown-menu"
            data-page-menu-popover={menuPage.id}
            role="menu"
            style={{
              position: "fixed",
              left: `${openPageMenu.left}px`,
              top: `${openPageMenu.top}px`,
              zIndex: 9999,
              transformOrigin: openPageMenu.openAbove ? "bottom right" : "top right"
            }}
          >
            <button
              className="st-dropdown-item"
              onClick={() => {
                setOpenPageMenu(null);
                void togglePinPage(menuPage.id);
              }}
              role="menuitem"
              type="button"
            >
              <span className="flex items-center gap-2">
                {menuPagePinned ? <PinOff size={14} /> : <Pin size={14} />}
                {menuPagePinned ? "Unpin page" : "Pin page"}
              </span>
            </button>

            <button
              className="st-dropdown-item"
              onClick={() => {
                setOpenPageMenu(null);
                const newTitle = window.prompt("Rename page:", menuPage.title);
                if (newTitle && newTitle.trim()) {
                  void renamePage(menuPage.id, newTitle.trim());
                }
              }}
              role="menuitem"
              type="button"
            >
              <span className="flex items-center gap-2">
                <Edit2 size={14} />
                Rename page
              </span>
            </button>

            <button
              className="st-dropdown-item"
              onClick={() => {
                setOpenPageMenu(null);
                void archivePage(menuPage.id);
              }}
              role="menuitem"
              type="button"
            >
              <span className="flex items-center gap-2">
                <Archive size={14} />
                Archive page
              </span>
            </button>

            <div className="my-0.5 border-t-2 border-dashed border-stone-200 dark:border-[#1e232a]" />

            <button
              className="st-dropdown-item danger"
              onClick={() => {
                setOpenPageMenu(null);
                void deletePage(menuPage.id);
              }}
              role="menuitem"
              type="button"
            >
              <span className="flex items-center gap-2">
                <Trash2 size={14} />
                Delete page
              </span>
            </button>
          </div>,
          document.body
        )}
    </aside>
  );
}
