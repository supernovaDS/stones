import { memo, useCallback, useMemo, useState } from "react";
import { clsx } from "clsx";
import { useShallow } from "zustand/react/shallow";
import { Trash2, Settings, X, Plus, ChevronDown, ChevronRight, Edit2, Archive } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { navItems } from "../../utils/constants";

const SidebarPageItem = memo(function SidebarPageItem({
  page,
  isActive,
  indented,
  onSelect,
  onRename,
  onArchive,
  onDelete
}) {
  const promptRename = () => {
    const newTitle = window.prompt("Rename page:", page.title);
    if (newTitle && newTitle.trim()) {
      void onRename(page.id, newTitle.trim());
    }
  };

  return (
    <div className="group relative flex items-center">
      <button
        className={clsx("nav-button flex-1 min-w-0 pr-24", isActive && "active")}
        onClick={() => onSelect(page.id)}
        onDoubleClick={promptRename}
        type="button"
      >
        <span className={clsx("truncate min-w-0 flex-1", indented && "pl-4")}>{page.title}</span>
      </button>
      <div className="absolute right-2 flex items-center gap-1 opacity-100 md:opacity-0 transition group-hover:opacity-100">
        <button
          className="grid h-7 w-7 place-items-center rounded-md text-stone-500 hover:bg-[#ffdc4a] hover:text-black dark:text-[#7a7670] dark:hover:bg-stone-800 dark:hover:text-white"
          onClick={(e) => {
            e.stopPropagation();
            promptRename();
          }}
          title="Rename page"
          type="button"
        >
          <Edit2 size={13} />
        </button>
        <button
          className="grid h-7 w-7 place-items-center rounded-md text-stone-500 hover:bg-[#2ef2a6] hover:text-black dark:text-[#7a7670] dark:hover:bg-[#0a3d28] dark:hover:text-[#2ef2a6]"
          onClick={(e) => {
            e.stopPropagation();
            void onArchive(page.id);
          }}
          title="Archive page"
          type="button"
        >
          <Archive size={13} />
        </button>
        <button
          className="grid h-7 w-7 place-items-center rounded-md text-stone-500 hover:bg-[#ff5a5f] hover:text-black dark:text-[#7a7670] dark:hover:bg-[#3d1215] dark:hover:text-[#e8a0a2]"
          onClick={(e) => {
            e.stopPropagation();
            void onDelete(page.id);
          }}
          title="Delete page"
          type="button"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
});

export function Sidebar({ isOpen, onClose, isHiddenDesktop }) {
  const {
    activePageId,
    createPage,
    deletePage,
    archivePage,
    renamePage,
    pages,
    sections,
    createSection,
    deleteSection,
    renameSection,
    setActivePage,
    setView,
    setSettingsOpen,
    view
  } = useAppStore(
    useShallow((state) => ({
      activePageId: state.activePageId,
      createPage: state.createPage,
      deletePage: state.deletePage,
      archivePage: state.archivePage,
      renamePage: state.renamePage,
      pages: state.pages,
      sections: state.sections,
      createSection: state.createSection,
      deleteSection: state.deleteSection,
      renameSection: state.renameSection,
      setActivePage: state.setActivePage,
      setView: state.setView,
      setSettingsOpen: state.setSettingsOpen,
      view: state.view
    }))
  );

  const [collapsedSections, setCollapsedSections] = useState({});

  const handleNav = useCallback(
    (action) => {
      action();
      onClose?.();
    },
    [onClose]
  );

  const handleSelectPage = useCallback(
    (id) => {
      setActivePage(id);
      onClose?.();
    },
    [setActivePage, onClose]
  );

  const handleCreatePage = useCallback(
    (sectionId = null) => {
      const defaultDate = new Date().toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric"
      });
      const promptMsg = sectionId ? "Enter page name for this section:" : "Enter page name:";
      const title = window.prompt(promptMsg, defaultDate);
      if (title !== null) {
        void createPage(sectionId, title.trim() || defaultDate);
        onClose?.();
      }
    },
    [createPage, onClose]
  );

  const pagesBySection = useMemo(() => {
    const sorted = [...pages]
      .filter((p) => !p.archived)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const unsectioned = [];
    const bySection = new Map();
    for (const page of sorted) {
      if (!page.sectionId) {
        unsectioned.push(page);
      } else {
        const list = bySection.get(page.sectionId);
        if (list) {
          list.push(page);
        } else {
          bySection.set(page.sectionId, [page]);
        }
      }
    }
    return { unsectioned, bySection };
  }, [pages]);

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
              className={clsx("nav-button", view === item.id && "active")}
              onClick={() => handleNav(() => setView(item.id))}
              type="button"
            >
              <Icon size={17} />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-pages-header mx-4 mb-2 flex items-center justify-between border-t-4 border-black pt-4 dark:border-[#1e232a]">
        <p className="text-xs font-black uppercase tracking-wide text-stone-700 dark:text-[#7a7670]">
          Pages
        </p>
        <div className="flex gap-1">
          <button
            className="icon-button pages-btn !h-6 !w-auto px-2 text-[10px] font-bold uppercase tracking-wider"
            onClick={() => {
              const name = window.prompt("Enter section name:");
              if (name && name.trim()) {
                void createSection(name.trim());
              }
            }}
            title="New Section"
            type="button"
          >
            + Section
          </button>
          <button
            className="icon-button pages-btn !h-6 !w-6"
            onClick={() => handleCreatePage(null)}
            title="New Page"
            type="button"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      <div className="sidebar-pages-list flex min-h-[8rem] flex-1 flex-col gap-2 overflow-auto px-4 pt-1 pb-2">
        {/* Unsectioned Pages */}
        {pagesBySection.unsectioned.map((page) => (
          <SidebarPageItem
            key={page.id}
            page={page}
            isActive={activePageId === page.id && view === "workspace"}
            indented={false}
            onSelect={handleSelectPage}
            onRename={renamePage}
            onArchive={archivePage}
            onDelete={deletePage}
          />
        ))}

        {/* Sections */}
        {sections.map((section) => {
          const isCollapsed = !!collapsedSections[section.id];
          const sectionPages = pagesBySection.bySection.get(section.id) ?? [];
          return (
            <div key={section.id} className="flex flex-col gap-1 mt-2 mb-1">
              <div className="group flex items-center justify-between pl-1 pr-2 py-1 text-[11px] font-black uppercase tracking-wide text-stone-500 hover:text-stone-800 dark:text-[#7a7670] dark:hover:text-stone-300">
                <div className="flex items-center flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setCollapsedSections((prev) => ({
                        ...prev,
                        [section.id]: !prev[section.id]
                      }));
                    }}
                    className="ml-0.5 mr-1.5 text-stone-400 hover:text-stone-700 dark:text-stone-600 dark:hover:text-stone-300 transition-colors"
                  >
                    {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                  </button>
                  <span
                    className="flex-1 cursor-pointer truncate"
                    onClick={() => {
                      setCollapsedSections((prev) => ({
                        ...prev,
                        [section.id]: !prev[section.id]
                      }));
                    }}
                    title="Toggle collapse"
                  >
                    {section.title}
                  </span>
                </div>
                <div className="flex gap-2 opacity-100 md:opacity-0 transition group-hover:opacity-100 ml-2">
                  <button
                    className="hover:text-black dark:hover:text-white transition-colors"
                    onClick={() => {
                      const newTitle = window.prompt("Rename section:", section.title);
                      if (newTitle && newTitle.trim()) {
                        void renameSection(section.id, newTitle.trim());
                      }
                    }}
                    title="Rename section"
                    type="button"
                  >
                    <Edit2 size={12} />
                  </button>
                  <button
                    className="hover:text-[#ff5a5f] transition-colors"
                    onClick={() => void deleteSection(section.id)}
                    title="Delete section"
                    type="button"
                  >
                    <Trash2 size={12} />
                  </button>
                  <button
                    className="hover:text-black dark:hover:text-white transition-colors"
                    onClick={() => handleCreatePage(section.id)}
                    title="Add page to section"
                    type="button"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="flex flex-col gap-1">
                  {sectionPages.map((page) => (
                    <SidebarPageItem
                      key={page.id}
                      page={page}
                      isActive={activePageId === page.id && view === "workspace"}
                      indented
                      onSelect={handleSelectPage}
                      onRename={renamePage}
                      onArchive={archivePage}
                      onDelete={deletePage}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
