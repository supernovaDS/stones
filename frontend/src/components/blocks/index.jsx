import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Bell,
  ImagePlus,
  Link,
  Maximize2,
  Minimize2,
  Move,
  Plus,
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  Eye,
  EyeOff
} from "lucide-react";
import { clsx } from "clsx";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/useAppStore";
import { createId, fileToDataUrl } from "../../store/storeHelpers";
import { formatShortDate, toDateInput, toInputDate } from "../../utils/date";
import { priorityClasses } from "../../utils/constants";
import {
  getEmbedUrl,
  getNextChecklistSortMode,
  normalizeChecklistSortMode,
  sanitizeUrl,
  sortChecklistItems
} from "../../utils/helpers";
import { useIsBlocked } from "../../hooks/useIsBlocked";
import { IconButton, Badge, Checkbox } from "../ui";
import { NoteBlock } from "./NoteBlock";

export { NoteBlock };

// ── Auto-resizing Textarea for vertical expansion ───────────────

function AutoResizingTextarea({
  value,
  onChange,
  className,
  placeholder,
  disabled,
  autoFocusSelect = false,
  ...props
}) {
  const textareaRef = useRef(null);

  const adjustHeight = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  };

  useEffect(() => {
    adjustHeight();
  }, [value]);

  useEffect(() => {
    if (!autoFocusSelect) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    textarea.select();
    textarea.scrollIntoView?.({ block: "nearest" });
  }, [autoFocusSelect]);

  return (
    <textarea
      ref={textareaRef}
      value={value ?? ""}
      onChange={(e) => {
        onChange(e);
        adjustHeight();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={clsx("resize-none overflow-hidden bg-transparent outline-none w-full", className)}
      placeholder={placeholder}
      disabled={disabled}
      rows={1}
      {...props}
    />
  );
}

// ── Block dispatcher ────────────────────────────────────────────

export const BlockCard = memo(function BlockCard({ block }) {
  if (block.type === "task") return <TaskBlock block={block} />;
  if (block.type === "checklist") return <ChecklistBlock block={block} />;
  if (block.type === "code") return <CodeBlock block={block} />;
  if (block.type === "link") return <LinkBlock block={block} />;
  if (block.type === "image") return <ImageBlock block={block} />;
  if (block.type === "title") return <TitleBlock block={block} />;
  return <NoteBlock block={block} />;
});

// ── Block shell ─────────────────────────────────────────────────

const MemoBlockShell = memo(function BlockShellInner({ block, children }) {
  const isCut = useAppStore(
    (state) => Array.isArray(state.clipboard) && state.clipboard.includes(block.id)
  );
  const showContextMenu = useAppStore((state) => state.showContextMenu);

  return (
    <article
      data-block-id={block.id}
      className={clsx(
        "bento-card block-shell h-full p-4 transition-all duration-150",
        `block-type-${block.type}`,
        isCut && "is-cut"
      )}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        showContextMenu(e.clientX, e.clientY, block.id);
      }}
    >
      {children}
    </article>
  );
});

export function BlockShell(props) {
  return <MemoBlockShell {...props} />;
}

// ── Title block ─────────────────────────────────────────────────

const TitleBlock = memo(function TitleBlock({ block }) {
  const updateBlockContent = useAppStore((state) => state.updateBlockContent);
  return (
    <BlockShell block={block}>
      <AutoResizingTextarea
        className="w-full bg-transparent text-3xl font-black tracking-tight text-black outline-none dark:text-[#c8c3ba]"
        onChange={(event) => void updateBlockContent(block.id, { text: event.target.value })}
        placeholder="Header / Section Title..."
        value={block.content.text ?? ""}
      />
    </BlockShell>
  );
});

// ── Task block ──────────────────────────────────────────────────

const TaskBlock = memo(function TaskBlock({ block }) {
  const { toggleTask, updateTask, updateSubtask, deleteSubtask, addSubtask } = useAppStore(
    useShallow((state) => ({
      toggleTask: state.toggleTask,
      updateTask: state.updateTask,
      updateSubtask: state.updateSubtask,
      deleteSubtask: state.deleteSubtask,
      addSubtask: state.addSubtask
    }))
  );
  const blocked = useIsBlocked(block);

  const handleDeadlineDateChange = (event) => {
    const nextDate = event.target.value;
    if (!nextDate) {
      void updateTask(block.id, { deadline: "" });
      return;
    }
    const existing = block.metadata.deadline;
    let timeSuffix = "";
    if (existing && (existing.includes("T") || /\s\d{2}:\d{2}/.test(existing))) {
      const localDateTime = toInputDate(existing);
      if (localDateTime && localDateTime.length > 10) {
        timeSuffix = localDateTime.slice(10);
      }
    }
    void updateTask(block.id, { deadline: `${nextDate}${timeSuffix}` });
  };

  return (
    <BlockShell block={block}>
      <div className="grid gap-3">
        <div className="task-block-header flex items-start gap-3">
          <Checkbox
            checked={block.metadata.completed}
            onChange={() => void toggleTask(block.id)}
            className="mt-1"
          />
          <AutoResizingTextarea
            className={clsx(
              "min-w-0 flex-1 bg-transparent text-xl font-black outline-none",
              block.metadata.completed && "text-stone-400 line-through dark:text-[#5a5650]",
              block.metadata.failed && "text-red-500 line-through dark:text-red-400"
            )}
            onChange={(event) => void updateTask(block.id, { title: event.target.value })}
            placeholder="Task title"
            value={block.content.title}
          />
        </div>
        <div className="task-block-controls flex flex-wrap items-center gap-2 pl-8">
          <select
            className={clsx(
              "nb-select h-10 px-2 text-sm font-black",
              priorityClasses[block.metadata.priority ?? "medium"]
            )}
            onChange={(event) => void updateTask(block.id, { priority: event.target.value })}
            value={block.metadata.priority ?? "medium"}
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <input
            className="nb-input h-10 px-2 text-sm"
            onChange={handleDeadlineDateChange}
            type="date"
            value={toDateInput(block.metadata.deadline)}
          />

          <button
            className="nb-button h-10 px-3 text-xs font-black bg-white hover:bg-stone-50 text-stone-700 dark:bg-[#12151a] dark:text-[#7a7670]"
            onClick={() => void addSubtask(block.id)}
            type="button"
          >
            + Subtask
          </button>
          {blocked && !block.metadata.failed ? <Badge tone="red">Blocked</Badge> : null}
          {block.sourceBlockId ? <Badge>Linked note</Badge> : null}
          {block.metadata.scheduledDate ? (
            <Badge>{block.metadata.scheduledStart ?? "Scheduled"}</Badge>
          ) : null}
          {block.metadata.reminderAt ? (
            <Badge>
              <Bell size={13} /> {formatShortDate(block.metadata.reminderAt)}
            </Badge>
          ) : null}
        </div>
        {block.content.subtasks && block.content.subtasks.length > 0 ? (
          <div className="task-block-subtasks pl-8 pr-2 pt-3 border-t border-dashed border-stone-300 dark:border-[#1e232a] grid gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-stone-500 dark:text-[#7a7670]">
                Subtasks ({block.content.subtasks.filter((s) => s.completed).length}/
                {block.content.subtasks.length})
              </span>
            </div>
            <div className="grid gap-1.5 max-h-48 overflow-y-auto pr-1">
              {block.content.subtasks.map((subtask) => (
                <div className="flex items-center gap-2 group/subtask" key={subtask.id}>
                  <Checkbox
                    checked={subtask.completed}
                    onChange={(event) =>
                      void updateSubtask(block.id, subtask.id, {
                        completed: event.target.checked
                      })
                    }
                  />
                  <AutoResizingTextarea
                    className={clsx(
                      "min-w-0 flex-1 bg-transparent text-sm font-bold outline-none",
                      subtask.completed && "text-stone-400 line-through dark:text-[#5a5650]"
                    )}
                    onChange={(event) =>
                      void updateSubtask(block.id, subtask.id, { text: event.target.value })
                    }
                    value={subtask.text}
                  />
                  <button
                    className="opacity-0 group-hover/subtask:opacity-100 transition-opacity text-stone-400 hover:text-red-500 p-0.5"
                    onClick={() => void deleteSubtask(block.id, subtask.id)}
                    title="Delete subtask"
                    type="button"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </BlockShell>
  );
});

// ── Checklist block ─────────────────────────────────────────────

const CHECKLIST_SORT_META = {
  default: {
    label: "Sort",
    title: "Sort: Default order (click to show unchecked first)",
    ariaLabel: "Sort checklist: Default order. Click to show unchecked items first.",
    icon: ArrowUpDown,
    variant: ""
  },
  unchecked: {
    label: "Unchecked",
    title: "Sorted: Unchecked first (click to show checked first)",
    ariaLabel: "Sort checklist: Unchecked items first. Click to show checked items first.",
    icon: ArrowUpNarrowWide,
    variant: "primary"
  },
  checked: {
    label: "Checked",
    title: "Sorted: Checked first (click to restore default order)",
    ariaLabel: "Sort checklist: Checked items first. Click to restore default order.",
    icon: ArrowDownWideNarrow,
    variant: "action"
  }
};

const ChecklistBlock = memo(function ChecklistBlock({ block }) {
  const updateBlockContent = useAppStore((state) => state.updateBlockContent);
  const [editingNewItemId, setEditingNewItemId] = useState(null);
  const items = block.content.items ?? [];
  const sortMode = normalizeChecklistSortMode(block.content.sortMode);
  const hideChecked = Boolean(block.content.hideChecked);
  const displayedItems = useMemo(() => {
    const sorted = sortChecklistItems(items, sortMode);
    const visible = hideChecked ? sorted.filter((item) => !item.completed) : sorted;
    if (!editingNewItemId || sortMode === "default") return visible;
    const pinnedIndex = visible.findIndex((item) => item.id === editingNewItemId);
    if (pinnedIndex === -1 || pinnedIndex === visible.length - 1) return visible;
    const next = [...visible];
    const [pinned] = next.splice(pinnedIndex, 1);
    next.push(pinned);
    return next;
  }, [items, sortMode, hideChecked, editingNewItemId]);
  const updateItems = (nextItems) => void updateBlockContent(block.id, { items: nextItems });
  const handleCycleSort = () => {
    setEditingNewItemId(null);
    const nextSortMode = getNextChecklistSortMode(sortMode);
    void updateBlockContent(block.id, { sortMode: nextSortMode });
  };
  const handleAddItem = () => {
    const newItemId = createId("item");
    setEditingNewItemId(newItemId);
    updateItems([...items, { id: newItemId, text: "New item", completed: false }]);
  };

  const sortMeta = CHECKLIST_SORT_META[sortMode];
  const SortIcon = sortMeta.icon;

  const completedCount = items.filter((item) => item.completed).length;
  const progress = items.length === 0 ? 0 : Math.round((completedCount / items.length) * 100);

  return (
    <BlockShell block={block}>
      <div className="mb-4 flex items-center gap-3">
        <div className="h-3 flex-1 overflow-hidden rounded-full border-2 border-black bg-white shadow-[2px_2px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[1px_1px_0_#000]">
          <div
            className="h-full bg-[#2ef2a6] dark:bg-[#0a3d28]"
            style={{ width: `${progress}%`, transition: "width 0.3s ease" }}
          />
        </div>
        <span className="shrink-0 tabular-nums text-xs font-black text-stone-500 dark:text-[#5a5650]">
          {progress}%
        </span>
        <button
          aria-label={sortMeta.ariaLabel}
          className={clsx("nb-button checklist-sort-btn", sortMeta.variant)}
          data-sort-mode={sortMode}
          onClick={handleCycleSort}
          title={sortMeta.title}
          type="button"
        >
          <SortIcon className="shrink-0" size={14} />
          <span>{sortMeta.label}</span>
        </button>
      </div>
      <div className="grid gap-2">
        {displayedItems.map((item, index) => (
          <div
            className={clsx(
              "checklist-item-row flex items-center gap-3 rounded-lg border-[3px] p-2 transition-all duration-150",
              item.completed
                ? "bg-[#e2dfd7] dark:bg-[#0d0e11] border-stone-400 dark:border-[#181c22] opacity-70"
                : "bg-[#f7f2e8] dark:bg-[#12151a] border-black dark:border-[#1e232a]"
            )}
            key={item.id}
            onMouseDown={(event) => {
              if (editingNewItemId === item.id && event.target.tagName !== "TEXTAREA") {
                event.preventDefault();
              }
            }}
          >
            <Checkbox
              checked={item.completed}
              onChange={(event) => {
                if (editingNewItemId === item.id) {
                  setEditingNewItemId(null);
                  if (document.activeElement?.tagName === "TEXTAREA") {
                    document.activeElement.blur();
                  }
                }
                updateItems(
                  items.map((entry) =>
                    entry.id === item.id ? { ...entry, completed: event.target.checked } : entry
                  )
                );
              }}
            />
            <span className="text-sm font-black text-stone-500 dark:text-[#7a7670] shrink-0 select-none">
              {index + 1}.
            </span>
            <AutoResizingTextarea
              autoFocusSelect={editingNewItemId === item.id}
              className={clsx(
                "min-w-0 flex-1 bg-transparent font-bold outline-none transition-all duration-150",
                item.completed
                  ? "text-stone-500 line-through dark:text-stone-600 font-medium"
                  : "text-black dark:text-[#c8c3ba]"
              )}
              onBlur={() =>
                setEditingNewItemId((current) => (current === item.id ? null : current))
              }
              onChange={(event) =>
                updateItems(
                  items.map((entry) =>
                    entry.id === item.id ? { ...entry, text: event.target.value } : entry
                  )
                )
              }
              value={item.text}
            />
            <IconButton
              danger
              icon={X}
              title="Remove item"
              onClick={() => {
                if (editingNewItemId === item.id) setEditingNewItemId(null);
                updateItems(items.filter((entry) => entry.id !== item.id));
              }}
            />
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            className="nb-button action"
            onClick={handleAddItem}
            type="button"
          >
            <Plus size={16} /> Item
          </button>
          {hideChecked && completedCount > 0 && (
            <button
              className="inline-flex items-center gap-1.5 rounded-md border-2 border-dashed border-stone-400 px-2.5 py-1 text-xs font-bold text-stone-600 transition hover:border-black hover:bg-[#fff6cc] hover:text-black dark:border-[#2a313b] dark:text-[#7a7670] dark:hover:border-[#3a424e] dark:hover:bg-[#1a1f26] dark:hover:text-[#c8c3ba]"
              data-testid="checklist-hidden-indicator"
              onClick={() => void updateBlockContent(block.id, { hideChecked: false })}
              title="Click to show hidden checked items"
              type="button"
            >
              <Eye size={13} />
              <span>{completedCount} checked hidden</span>
            </button>
          )}
        </div>
      </div>
    </BlockShell>
  );
});

// ── Code block ──────────────────────────────────────────────────

const CodeBlock = memo(function CodeBlock({ block }) {
  const updateBlockContent = useAppStore((state) => state.updateBlockContent);
  return (
    <BlockShell block={block}>
      <div className="grid gap-2">
        <input
          className="nb-input h-11 px-3 text-sm font-black"
          onChange={(event) =>
            void updateBlockContent(block.id, { language: event.target.value })
          }
          value={block.content.language ?? ""}
        />
        <textarea
          className="min-h-44 rounded-lg border-[3px] border-black bg-[#111] p-4 font-mono text-sm leading-6 text-[#2ef2a6] outline-none shadow-[5px_5px_0_#111] dark:border-[#1e232a] dark:bg-[#0a0c0f] dark:text-[#4dd89a] dark:shadow-[3px_3px_0_#000]"
          onChange={(event) => void updateBlockContent(block.id, { code: event.target.value })}
          value={block.content.code ?? ""}
        />
      </div>
    </BlockShell>
  );
});

// ── Link block ──────────────────────────────────────────────────

const LinkBlock = memo(function LinkBlock({ block }) {
  const updateBlockContent = useAppStore((state) => state.updateBlockContent);
  const rawLinks = block.content.links || [];
  const links =
    rawLinks.length > 0
      ? rawLinks
      : [
          {
            id: "legacy-link",
            title: block.content.title || "Useful link",
            url: block.content.url || "https://example.com"
          }
        ];

  const updateLinks = (nextLinks) => {
    const firstLink = nextLinks[0] || {};
    void updateBlockContent(block.id, {
      links: nextLinks,
      title: firstLink.title || "",
      url: firstLink.url || ""
    });
  };

  return (
    <BlockShell block={block}>
      <div className="grid gap-4">
        {links.map((link, index) => {
          const embedUrl = getEmbedUrl(link.url);
          return (
            <div
              key={link.id || index}
              className="link-block-item flex flex-col gap-2 rounded-lg border-2 border-black bg-stone-50 p-3 shadow-[2px_2px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[1px_1px_0_#000]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="min-w-0 flex-1 bg-transparent text-lg font-black outline-none"
                  onChange={(event) =>
                    updateLinks(
                      links.map((item, i) =>
                        i === index ? { ...item, title: event.target.value } : item
                      )
                    )
                  }
                  placeholder="Link title..."
                  value={link.title ?? ""}
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    className="nb-button primary flex h-9 items-center justify-center px-3 text-xs"
                    href={sanitizeUrl(link.url)}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    <Link size={12} /> Open
                  </a>
                  {embedUrl && (
                    <IconButton
                      icon={link.hidePreview ? EyeOff : Eye}
                      onClick={() =>
                        updateLinks(
                          links.map((item, i) =>
                            i === index ? { ...item, hidePreview: !item.hidePreview } : item
                          )
                        )
                      }
                      title={link.hidePreview ? "Show preview" : "Hide preview"}
                    />
                  )}
                  {links.length > 1 && (
                    <IconButton
                      danger
                      icon={Trash2}
                      onClick={() => updateLinks(links.filter((_, i) => i !== index))}
                      title="Remove link"
                    />
                  )}
                </div>
              </div>
              <input
                className="nb-input h-9 px-3 text-xs"
                onChange={(event) =>
                  updateLinks(
                    links.map((item, i) =>
                      i === index ? { ...item, url: event.target.value } : item
                    )
                  )
                }
                placeholder="URL (https://...)"
                value={link.url ?? ""}
              />
              {embedUrl && !link.hidePreview ? (
                <iframe
                  className="mt-2 w-full max-w-[560px] aspect-video h-auto rounded-lg border-[3px] border-black shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:shadow-[3px_3px_0_#000]"
                  src={embedUrl}
                  sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              ) : null}
            </div>
          );
        })}
        <button
          className="nb-button action justify-self-start px-3 py-2 text-xs"
          onClick={() => {
            updateLinks([...links, { id: createId("link"), title: "New link", url: "https://" }]);
          }}
          type="button"
        >
          <Plus size={14} /> Add Link
        </button>
      </div>
    </BlockShell>
  );
});

// ── Image block ─────────────────────────────────────────────────

const ImageBlock = memo(function ImageBlock({ block }) {
  const updateBlockContent = useAppStore((state) => state.updateBlockContent);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const startPos = useRef({ x: 0, y: 0 });
  const fileInputRef = useRef(null);

  // Normalize images for backward compatibility
  const images =
    block.content.images ||
    (block.content.dataUrl
      ? [
          {
            dataUrl: block.content.dataUrl,
            name: block.content.name,
            caption: block.content.caption
          }
        ]
      : []);

  useEffect(() => {
    if (activeIndex >= images.length && images.length > 0) {
      setActiveIndex(images.length - 1);
    }
  }, [activeIndex, images.length]);

  const currentImage = images[activeIndex] || {};

  const resetView = () => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
  };

  const handlePrev = () => {
    if (activeIndex > 0) {
      setActiveIndex(activeIndex - 1);
      resetView();
    }
  };

  const handleNext = () => {
    if (activeIndex < images.length - 1) {
      setActiveIndex(activeIndex + 1);
      resetView();
    }
  };

  const persistImages = (nextImages) => {
    void updateBlockContent(block.id, {
      images: nextImages,
      dataUrl: undefined,
      name: undefined,
      caption: undefined
    });
  };

  const handleAddImage = async (e) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      const newImages = [...images, { dataUrl, name: file.name, caption: "" }];
      persistImages(newImages);
      setActiveIndex(newImages.length - 1);
      resetView();
    } catch (err) {
      useAppStore.getState().setError(err?.message || "Failed to add image");
    }
  };

  const handleDeleteImage = () => {
    const newImages = images.filter((_, i) => i !== activeIndex);
    persistImages(newImages);
    if (activeIndex >= newImages.length) {
      setActiveIndex(Math.max(0, newImages.length - 1));
    }
    resetView();
  };

  const handleWheel = (e) => {
    if (!e.shiftKey) return;
    e.preventDefault();
    setScale((s) => Math.min(Math.max(0.5, s - e.deltaY * 0.005), 5));
  };

  const startDrag = (e) => {
    setIsDragging(true);
    startPos.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const doDrag = (e) => {
    if (!isDragging) return;
    setPan({ x: e.clientX - startPos.current.x, y: e.clientY - startPos.current.y });
  };

  const endDrag = () => setIsDragging(false);

  return (
    <BlockShell block={block}>
      <div className="image-block-toolbar mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="nb-button px-3"
          onClick={() => setScale((s) => Math.min(s + 0.2, 5))}
        >
          <ZoomIn size={16} /> Zoom
        </button>
        <button
          type="button"
          className="nb-button px-3"
          onClick={() => setScale((s) => Math.max(s - 0.2, 0.5))}
        >
          <ZoomOut size={16} /> Zoom
        </button>
        <button
          type="button"
          className="nb-button px-3"
          onClick={() => setRotation((r) => r + 90)}
        >
          <RotateCw size={16} /> Rotate
        </button>
        <button type="button" className="nb-button px-3" onClick={resetView}>
          <Move size={16} /> Reset
        </button>
        <button
          type="button"
          className="nb-button px-3 bg-[#21caff] dark:bg-[#002535]"
          onClick={() => setFullscreen(true)}
        >
          <Maximize2 size={16} /> Fullscreen
        </button>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            className="nb-button px-3 action"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={16} /> Add Image
          </button>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            ref={fileInputRef}
            onChange={handleAddImage}
          />
          {images.length > 0 && (
            <button
              type="button"
              className="icon-button danger"
              onClick={handleDeleteImage}
              title="Delete this image"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {images.length > 1 && (
        <div className="mb-3 flex items-center gap-3 rounded-lg bg-stone-100 p-2 dark:bg-[#12151a]">
          <button
            type="button"
            className="icon-button"
            onClick={handlePrev}
            disabled={activeIndex === 0}
          >
            <ArrowLeft size={16} />
          </button>
          <span className="flex-1 text-center text-sm font-black">
            Image {activeIndex + 1} of {images.length}
          </span>
          <button
            type="button"
            className="icon-button"
            onClick={handleNext}
            disabled={activeIndex === images.length - 1}
          >
            <ArrowRight size={16} />
          </button>
        </div>
      )}

      {currentImage.dataUrl ? (
        <ImageCanvas
          alt={currentImage.caption?.trim() || currentImage.name || "Workspace image"}
          dataUrl={currentImage.dataUrl}
          doDrag={doDrag}
          endDrag={endDrag}
          handleWheel={handleWheel}
          isDragging={isDragging}
          pan={pan}
          rotation={rotation}
          scale={scale}
          startDrag={startDrag}
        />
      ) : (
        <div className="flex h-40 items-center justify-center rounded-lg border-[3px] border-dashed border-stone-300 dark:border-[#1e232a]">
          <span className="text-sm font-bold text-stone-500 dark:text-[#7a7670]">
            No images in this block
          </span>
        </div>
      )}
      <input
        className="nb-input mt-1 w-full px-3 py-2 text-sm"
        onChange={(event) => {
          if (images.length === 0) return;
          const newImages = [...images];
          newImages[activeIndex] = { ...newImages[activeIndex], caption: event.target.value };
          persistImages(newImages);
        }}
        placeholder="Caption for current image"
        value={currentImage.caption ?? ""}
        disabled={images.length === 0}
      />
      {fullscreen && currentImage.dataUrl ? (
        <div className="modal-backdrop" onClick={() => setFullscreen(false)}>
          <div
            className="modal-card w-[min(96vw,1100px)] p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <p className="flex-1 min-w-[200px] text-lg font-black">
                {currentImage.caption || currentImage.name || "Image preview"}
              </p>

              {images.length > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={handlePrev}
                    disabled={activeIndex === 0}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <span className="text-sm font-black w-16 text-center">
                    {activeIndex + 1} / {images.length}
                  </span>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={handleNext}
                    disabled={activeIndex === images.length - 1}
                  >
                    <ArrowRight size={16} />
                  </button>
                </div>
              )}

              <button
                className="icon-button"
                onClick={() => setFullscreen(false)}
                type="button"
              >
                <Minimize2 size={16} />
              </button>
            </div>
            <ImageCanvas
              alt={currentImage.caption?.trim() || currentImage.name || "Workspace image"}
              dataUrl={currentImage.dataUrl}
              doDrag={doDrag}
              endDrag={endDrag}
              fullscreen
              handleWheel={handleWheel}
              isDragging={isDragging}
              pan={pan}
              rotation={rotation}
              scale={scale}
              startDrag={startDrag}
            />
          </div>
        </div>
      ) : null}
    </BlockShell>
  );
});

// ── Image canvas ────────────────────────────────────────────────

function ImageCanvas({
  alt,
  dataUrl,
  doDrag,
  endDrag,
  fullscreen,
  handleWheel,
  isDragging,
  pan,
  rotation,
  scale,
  startDrag
}) {
  const containerRef = useRef(null);
  const wheelHandlerRef = useRef(handleWheel);
  wheelHandlerRef.current = handleWheel;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e) => wheelHandlerRef.current?.(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <div
      ref={containerRef}
      className={clsx(
        "relative mb-3 cursor-grab overflow-hidden rounded-lg border-[4px] border-black bg-[#fff1b8] shadow-[6px_6px_0_#111] active:cursor-grabbing dark:border-[#1e232a] dark:bg-[#0a0c0f] dark:shadow-[4px_4px_0_#000]",
        fullscreen ? "h-[72vh]" : "h-[420px] max-sm:h-[300px]"
      )}
      onMouseDown={startDrag}
      onMouseLeave={endDrag}
      onMouseMove={doDrag}
      onMouseUp={endDrag}
      onTouchEnd={endDrag}
      onTouchMove={(e) => {
        const touch = e.touches?.[0];
        if (!touch) return;
        doDrag({ clientX: touch.clientX, clientY: touch.clientY });
      }}
      onTouchStart={(e) => {
        const touch = e.touches?.[0];
        if (!touch) return;
        startDrag({ clientX: touch.clientX, clientY: touch.clientY });
      }}
    >
      <img
        alt={alt}
        className="h-full w-full object-contain pointer-events-none select-none"
        src={dataUrl}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale}) rotate(${rotation}deg)`,
          transformOrigin: "center",
          transition: isDragging ? "none" : "transform 110ms ease"
        }}
      />
      <div className="absolute bottom-3 left-3 rounded-md border-[3px] border-black bg-white px-2 py-1 text-xs font-black shadow-[3px_3px_0_#111] dark:border-[#1e232a] dark:bg-[#0c0e11] dark:text-[#7a7670] dark:shadow-[2px_2px_0_#000]">
        {Math.round(scale * 100)}%
      </div>
    </div>
  );
}
