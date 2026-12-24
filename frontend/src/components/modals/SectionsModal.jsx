import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import {
  Check,
  Edit2,
  FileText,
  Folder,
  FolderOpen,
  ImageOff,
  ImagePlus,
  LayoutGrid,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Trash2,
  X
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/useAppStore";
import {
  resolveActiveSectionId,
  sectionBannerBlockId,
  UNSECTIONED_SECTION_ID
} from "../../store/storeHelpers";

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i;

const CARD_ACCENTS = [
  "accent-yellow",
  "accent-mint",
  "accent-cyan",
  "accent-lavender",
  "accent-amber",
  "accent-pink"
];

function isSafeImageDataUrl(url) {
  return typeof url === "string" && SAFE_IMAGE_DATA_URL_RE.test(url);
}

export function SectionsModal({ onSelectSectionCloseMobile }) {
  const {
    sections,
    pages,
    blocks,
    activePageId,
    activeSectionId,
    setActiveSection,
    setSectionsModalOpen,
    createSection,
    renameSection,
    deleteSection,
    setSectionBanner,
    removeSectionBanner,
    togglePinSection
  } = useAppStore(
    useShallow((state) => ({
      sections: state.sections,
      pages: state.pages,
      blocks: state.blocks,
      activePageId: state.activePageId,
      activeSectionId: state.activeSectionId,
      setActiveSection: state.setActiveSection,
      setSectionsModalOpen: state.setSectionsModalOpen,
      createSection: state.createSection,
      renameSection: state.renameSection,
      deleteSection: state.deleteSection,
      setSectionBanner: state.setSectionBanner,
      removeSectionBanner: state.removeSectionBanner,
      togglePinSection: state.togglePinSection
    }))
  );

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [creatingSection, setCreatingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionBannerFile, setNewSectionBannerFile] = useState(null);
  const [creatingBusy, setCreatingBusy] = useState(false);

  const [renamingSectionId, setRenamingSectionId] = useState(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [uploadingSectionId, setUploadingSectionId] = useState(null);
  const [openMenuSectionId, setOpenMenuSectionId] = useState(null);

  const searchInputRef = useRef(null);
  const newSectionInputRef = useRef(null);
  const newBannerInputRef = useRef(null);
  const bannerUploadInputRef = useRef(null);
  const bannerUploadTargetRef = useRef(null);

  const resolvedActiveSectionId = useMemo(
    () => resolveActiveSectionId(activeSectionId, activePageId, pages, sections),
    [activeSectionId, activePageId, pages, sections]
  );

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    if (creatingSection) {
      newSectionInputRef.current?.focus();
    }
  }, [creatingSection]);

  useEffect(() => {
    if (!openMenuSectionId) return;
    const handleOutsideMouseDown = (event) => {
      if (!event.target?.closest?.("[data-section-menu]")) {
        setOpenMenuSectionId(null);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpenMenuSectionId(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideMouseDown);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [openMenuSectionId]);

  const { bannerBySectionId, pinnedSectionIds, pinnedPageIds } = useMemo(() => {
    const banners = new Map();
    const pinnedSec = new Set();
    const pinnedPg = new Set();
    for (const block of blocks || []) {
      if (!block || block.deleted) continue;
      if (block.type === "section_banner" && block.content?.sectionId) {
        if (isSafeImageDataUrl(block.content.dataUrl)) {
          banners.set(block.content.sectionId, block.content.dataUrl);
        }
      } else if (block.type === "section_pin" && block.content?.sectionId) {
        pinnedSec.add(block.content.sectionId);
      } else if (block.type === "page_pin" && block.content?.pageId) {
        pinnedPg.add(block.content.pageId);
      }
    }
    return {
      bannerBySectionId: banners,
      pinnedSectionIds: pinnedSec,
      pinnedPageIds: pinnedPg
    };
  }, [blocks]);

  const { pagesBySectionId, unsectionedPages, totalActivePages } = useMemo(() => {
    const activePages = (pages || [])
      .filter((p) => !p.archived)
      .sort((a, b) => {
        const pinDiff = Number(pinnedPageIds.has(b.id)) - Number(pinnedPageIds.has(a.id));
        if (pinDiff !== 0) return pinDiff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

    const map = new Map();
    const unsectioned = [];
    for (const page of activePages) {
      if (!page.sectionId) {
        unsectioned.push(page);
      } else {
        const list = map.get(page.sectionId);
        if (list) list.push(page);
        else map.set(page.sectionId, [page]);
      }
    }
    return {
      pagesBySectionId: map,
      unsectionedPages: unsectioned,
      totalActivePages: activePages.length
    };
  }, [pages, pinnedPageIds]);

  const sectionEntries = useMemo(() => {
    const defaultEntry = {
      id: UNSECTIONED_SECTION_ID,
      title: "Default",
      isDefault: true,
      isPinned: false,
      pages: unsectionedPages,
      bannerUrl: bannerBySectionId.get(UNSECTIONED_SECTION_ID) || null,
      accentClass: CARD_ACCENTS[0]
    };

    const customEntries = sections.map((sec, idx) => ({
      id: sec.id,
      title: sec.title,
      isDefault: false,
      isPinned: pinnedSectionIds.has(sec.id),
      pages: pagesBySectionId.get(sec.id) ?? [],
      bannerUrl: bannerBySectionId.get(sec.id) || null,
      accentClass: CARD_ACCENTS[(idx + 1) % CARD_ACCENTS.length]
    }));

    const pinnedEntries = customEntries.filter((entry) => entry.isPinned);
    const unpinnedEntries = customEntries.filter((entry) => !entry.isPinned);

    return [defaultEntry, ...pinnedEntries, ...unpinnedEntries];
  }, [sections, pagesBySectionId, unsectionedPages, bannerBySectionId, pinnedSectionIds]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sectionEntries;
    return sectionEntries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.pages.some((p) => p.title.toLowerCase().includes(q))
    );
  }, [sectionEntries, searchQuery]);

  const handleOpenSection = (sectionId) => {
    if (renamingSectionId) return;
    if (openMenuSectionId) {
      setOpenMenuSectionId(null);
      return;
    }
    setActiveSection(sectionId, { openFirstPage: true });
    setSectionsModalOpen(false);
    onSelectSectionCloseMobile?.();
  };

  const handleCreateSectionSubmit = async (event) => {
    event.preventDefault();
    const trimmed = newSectionTitle.trim();
    if (!trimmed || creatingBusy) return;

    setCreatingBusy(true);
    try {
      const created = await createSection(trimmed);
      if (created && newSectionBannerFile) {
        await setSectionBanner(created.id, newSectionBannerFile);
      }
      setNewSectionTitle("");
      setNewSectionBannerFile(null);
      if (newBannerInputRef.current) newBannerInputRef.current.value = "";
      setCreatingSection(false);
    } finally {
      setCreatingBusy(false);
    }
  };

  const startRename = (entry, event) => {
    event.stopPropagation();
    setOpenMenuSectionId(null);
    setRenamingSectionId(entry.id);
    setRenameDraft(entry.title);
  };

  const commitRename = async (sectionId) => {
    const trimmed = renameDraft.trim();
    setRenamingSectionId(null);
    if (trimmed) {
      await renameSection(sectionId, trimmed);
    }
  };

  const triggerBannerUpload = (sectionId, event) => {
    event.stopPropagation();
    setOpenMenuSectionId(null);
    bannerUploadTargetRef.current = sectionId;
    if (bannerUploadInputRef.current) {
      bannerUploadInputRef.current.value = "";
      bannerUploadInputRef.current.click();
    }
  };

  const handleBannerFileChange = async (event) => {
    const file = event.target.files?.[0];
    const targetSectionId = bannerUploadTargetRef.current;
    event.target.value = "";
    if (!file || !targetSectionId) return;

    setUploadingSectionId(targetSectionId);
    try {
      await setSectionBanner(targetSectionId, file);
    } finally {
      setUploadingSectionId(null);
      bannerUploadTargetRef.current = null;
    }
  };

  return (
    <div className="bento-grid">
      <section
        aria-label="Sections"
        className="bento-card hover-static sections-workspace-panel span-12 flex min-h-[calc(100vh-9.5rem)] flex-col overflow-visible bg-[#fffdf6] p-0 dark:bg-[#0c0e11]"
      >
        {/* Top horizontal toolbar bar */}
        <header className="sections-modal-topbar flex flex-wrap items-center justify-between gap-3 rounded-t-[6px] border-b-[3px] border-black bg-[#fffdf6] px-6 py-4 dark:border-[#1e232a] dark:bg-[#0c0e11]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border-2 border-black bg-[#ffdc4a] text-black shadow-[2px_2px_0_#111] dark:border-[#1e232a] dark:bg-[#3d2800] dark:text-[#ffdc4a] dark:shadow-[2px_2px_0_#000]">
              <LayoutGrid size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl font-black leading-tight text-black dark:text-[#c8c3ba]">
                Sections
              </h2>
              <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">
                {sectionEntries.length} {sectionEntries.length === 1 ? "section" : "sections"} ·{" "}
                {totalActivePages} {totalActivePages === 1 ? "page" : "pages"}
              </p>
            </div>
          </div>

          <div className="flex flex-nowrap items-center gap-2.5 shrink-0">
            {/* Design System Search Expand */}
            <div className={clsx("st-search-expand", (searchOpen || searchQuery) && "is-open")}>
              <button
                aria-label="Search sections"
                className="st-search-expand-btn"
                onClick={() => setSearchOpen((prev) => !prev)}
                title="Search sections"
                type="button"
              >
                <Search size={16} />
              </button>
              <input
                ref={searchInputRef}
                aria-label="Filter sections or pages"
                className="st-search-expand-input"
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setSearchQuery("");
                    setSearchOpen(false);
                  }
                }}
                placeholder="Filter sections..."
                type="text"
                value={searchQuery}
              />
              <button
                aria-label="Clear search"
                className="st-search-expand-clear"
                onClick={() => {
                  setSearchQuery("");
                  setSearchOpen(false);
                }}
                title="Clear"
                type="button"
              >
                <X size={14} />
              </button>
            </div>

            <button
              className="nb-button primary shrink-0 whitespace-nowrap"
              onClick={() => setCreatingSection((prev) => !prev)}
              type="button"
            >
              <Plus size={16} /> New Section
            </button>

            <button
              aria-label="Close sections window"
              className="icon-button !h-11 !w-11 shrink-0"
              onClick={() => setSectionsModalOpen(false)}
              title="Close"
              type="button"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* Inline New Section creator bar */}
        {creatingSection && (
          <form
            className="flex flex-wrap items-center gap-2.5 border-b-[3px] border-dashed border-stone-300 bg-[#fff7d1]/70 px-6 py-3.5 dark:border-[#1e232a] dark:bg-[#12151a]"
            onSubmit={handleCreateSectionSubmit}
          >
            <input
              ref={newSectionInputRef}
              className="nb-input h-10 min-w-[200px] flex-1 px-3 text-sm font-bold"
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="Section name (e.g. Work, Study, Projects)..."
              type="text"
              value={newSectionTitle}
            />
            <button
              className="nb-button h-10 min-h-0 px-3 text-xs font-black"
              onClick={() => newBannerInputRef.current?.click()}
              title="Optional banner background image"
              type="button"
            >
              <ImagePlus size={15} />
              <span className="max-w-[140px] truncate">
                {newSectionBannerFile ? newSectionBannerFile.name : "Banner image"}
              </span>
            </button>
            <input
              ref={newBannerInputRef}
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => setNewSectionBannerFile(e.target.files?.[0] || null)}
              type="file"
            />
            <button
              className="nb-button action h-10 min-h-0 px-4 text-xs font-black"
              disabled={!newSectionTitle.trim() || creatingBusy}
              type="submit"
            >
              <Check size={15} /> {creatingBusy ? "Creating..." : "Create"}
            </button>
            <button
              className="icon-button"
              onClick={() => {
                setCreatingSection(false);
                setNewSectionTitle("");
                setNewSectionBannerFile(null);
              }}
              title="Cancel"
              type="button"
            >
              <X size={15} />
            </button>
          </form>
        )}

        {/* Hidden shared file picker for section card banner uploads */}
        <input
          ref={bannerUploadInputRef}
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          data-testid="section-banner-file-input"
          onChange={handleBannerFileChange}
          type="file"
        />

        {/* 3-column Section Cards Grid filling the full working screen */}
        <div className="flex-1 p-6">
          {sectionEntries.length === 0 ? (
            <div className="st-empty">
              <div className="st-empty-icon">
                <LayoutGrid size={22} />
              </div>
              <h4>No sections yet</h4>
              <p>
                Create a section to organize your workspace pages and customize it with a banner background.
              </p>
              <button
                className="nb-button primary mt-2"
                onClick={() => setCreatingSection(true)}
                type="button"
              >
                <Plus size={16} /> Create First Section
              </button>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="st-empty">
              <div className="st-empty-icon">
                <Search size={22} />
              </div>
              <h4>No matching sections</h4>
              <p>No section or page matches &quot;{searchQuery}&quot;.</p>
              <button
                className="nb-button mt-2"
                onClick={() => setSearchQuery("")}
                type="button"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredEntries.map((entry) => {
                const isOpen = resolvedActiveSectionId === entry.id;
                const hasBanner = Boolean(entry.bannerUrl);
                const isRenaming = renamingSectionId === entry.id;
                const isUploading = uploadingSectionId === entry.id;
                const isMenuOpen = openMenuSectionId === entry.id;
                const previewPages = entry.pages.slice(0, 3);
                const extraCount = Math.max(0, entry.pages.length - previewPages.length);

                return (
                  <article
                    key={entry.id}
                    className={clsx(
                      "section-tile-card group",
                      hasBanner ? "has-banner" : entry.accentClass,
                      isOpen && "is-active-section",
                      isMenuOpen && "is-menu-open"
                    )}
                    data-section-card={entry.id}
                    data-has-banner={hasBanner ? "true" : "false"}
                    data-pinned={entry.isPinned ? "true" : "false"}
                    onClick={() => handleOpenSection(entry.id)}
                    onKeyDown={(event) => {
                      if (isRenaming) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        handleOpenSection(entry.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="section-tile-bg" aria-hidden="true">
                      {hasBanner ? (
                        <>
                          <img
                            alt=""
                            aria-hidden="true"
                            className="section-tile-banner-img"
                            src={entry.bannerUrl}
                          />
                          <div className="section-tile-scrim" aria-hidden="true" />
                        </>
                      ) : (
                        <div className="section-tile-pattern" aria-hidden="true" />
                      )}
                    </div>

                    {/* Card Top Row: Page Count Pill (+ Pin Badge) + Single Settings Menu */}
                    <div className="relative z-20 flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={clsx(
                            "section-tile-pill",
                            isOpen ? "is-open-pill" : hasBanner && "on-banner"
                          )}
                        >
                          <FileText size={11} />
                          {entry.pages.length} {entry.pages.length === 1 ? "page" : "pages"}
                        </span>
                        {entry.isPinned && (
                          <span
                            aria-label="Pinned section"
                            className={clsx(
                              "section-tile-pin-badge",
                              hasBanner && "on-banner"
                            )}
                            title="Pinned section"
                          >
                            <Pin size={11} />
                          </span>
                        )}
                      </div>

                      <div
                        className="st-dropdown"
                        data-section-menu={entry.id}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          aria-expanded={isMenuOpen}
                          aria-haspopup="menu"
                          aria-label={`Settings for ${entry.title}`}
                          className={clsx(
                            "section-tile-action-btn section-tile-gear-btn",
                            hasBanner && "on-banner",
                            isMenuOpen && "is-open"
                          )}
                          data-section-settings-btn={entry.id}
                          disabled={isUploading}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuSectionId((curr) => (curr === entry.id ? null : entry.id));
                          }}
                          title="Section settings"
                          type="button"
                        >
                          <Settings size={14} className="section-tile-gear-icon" />
                        </button>

                        {isMenuOpen && (
                          <div
                            className="st-dropdown-menu"
                            data-align="right"
                            role="menu"
                          >
                            {!entry.isDefault && (
                              <button
                                className="st-dropdown-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuSectionId(null);
                                  void togglePinSection(entry.id);
                                }}
                                role="menuitem"
                                type="button"
                              >
                                <span className="flex items-center gap-2">
                                  {entry.isPinned ? <PinOff size={14} /> : <Pin size={14} />}
                                  {entry.isPinned ? "Unpin section" : "Pin section"}
                                </span>
                              </button>
                            )}

                            <button
                              className="st-dropdown-item"
                              onClick={(e) => triggerBannerUpload(entry.id, e)}
                              role="menuitem"
                              type="button"
                            >
                              <span className="flex items-center gap-2">
                                <ImagePlus size={14} />
                                {hasBanner ? "Change banner" : "Upload banner"}
                              </span>
                            </button>

                            {hasBanner && (
                              <button
                                className="st-dropdown-item"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuSectionId(null);
                                  void removeSectionBanner(entry.id);
                                }}
                                role="menuitem"
                                type="button"
                              >
                                <span className="flex items-center gap-2">
                                  <ImageOff size={14} />
                                  Remove banner
                                </span>
                              </button>
                            )}

                            {!entry.isDefault && (
                              <>
                                <button
                                  className="st-dropdown-item"
                                  onClick={(e) => startRename(entry, e)}
                                  role="menuitem"
                                  type="button"
                                >
                                  <span className="flex items-center gap-2">
                                    <Edit2 size={14} />
                                    Rename section
                                  </span>
                                </button>
                                <div className="my-0.5 border-t-2 border-dashed border-stone-200 dark:border-[#1e232a]" />
                                <button
                                  className="st-dropdown-item danger"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenMenuSectionId(null);
                                    void deleteSection(entry.id);
                                  }}
                                  role="menuitem"
                                  type="button"
                                >
                                  <span className="flex items-center gap-2">
                                    <Trash2 size={14} />
                                    Delete section
                                  </span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Bottom Content: Title & Page Previews */}
                    <div className="relative z-10 mt-auto pt-8">
                      {isRenaming ? (
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            autoFocus
                            className="nb-input h-9 min-w-0 flex-1 px-2.5 text-sm font-black"
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === "Enter") {
                                void commitRename(entry.id);
                              } else if (e.key === "Escape") {
                                setRenamingSectionId(null);
                              }
                            }}
                            type="text"
                            value={renameDraft}
                          />
                          <button
                            aria-label="Save section name"
                            className="icon-button !h-9 !w-9 bg-[#2ef2a6] text-black dark:bg-[#0a6b42] dark:text-white"
                            onClick={() => void commitRename(entry.id)}
                            type="button"
                          >
                            <Check size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          {isOpen ? (
                            <FolderOpen
                              size={18}
                              className={clsx(
                                "shrink-0",
                                hasBanner
                                  ? "text-[#ffdc4a]"
                                  : "text-black dark:text-[#ffdc4a]"
                              )}
                            />
                          ) : (
                            <Folder
                              size={18}
                              className={clsx(
                                "shrink-0",
                                hasBanner
                                  ? "text-white/90"
                                  : "text-stone-700 dark:text-[#a8a29e]"
                              )}
                            />
                          )}
                          <h3
                            className={clsx(
                              "truncate text-xl font-black tracking-tight",
                              hasBanner
                                ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                                : "text-black dark:text-[#c8c3ba]"
                            )}
                          >
                            {entry.title}
                          </h3>
                        </div>
                      )}

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {previewPages.length > 0 ? (
                          <>
                            {previewPages.map((page) => (
                              <span
                                key={page.id}
                                className={clsx(
                                  "section-tile-page-chip",
                                  hasBanner && "on-banner"
                                )}
                              >
                                {page.title}
                              </span>
                            ))}
                            {extraCount > 0 && (
                              <span
                                className={clsx(
                                  "section-tile-page-chip",
                                  hasBanner && "on-banner"
                                )}
                              >
                                +{extraCount}
                              </span>
                            )}
                          </>
                        ) : (
                          <span
                            className={clsx(
                              "text-xs font-bold",
                              hasBanner
                                ? "text-white/80"
                                : "text-stone-500 dark:text-[#7a7670]"
                            )}
                          >
                            No pages yet · click to open
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
