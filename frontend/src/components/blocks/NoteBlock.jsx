import { memo, useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { useShallow } from "zustand/react/shallow";
import { Clipboard, Copy, FileText, Link } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { escapeHtml, sanitizeRichHtml, sanitizeUrl } from "../../utils/helpers";
import { BlockShell } from "./index";

const FONT_COLORS = [
  "#111111",
  "#ff5a5f",
  "#ff8c42",
  "#ffdc4a",
  "#2ef2a6",
  "#21caff",
  "#a78bfa",
  "#f472b6",
  "#ffffff"
];

const DEFAULT_FORMATS = {
  bold: false,
  underline: false,
  justifyLeft: false,
  justifyCenter: false,
  justifyRight: false,
  insertOrderedList: false,
  insertUnorderedList: false,
  foreColor: "#111111"
};

const ALLOWED_EDITOR_TAGS = new Set([
  "P",
  "DIV",
  "SPAN",
  "BR",
  "B",
  "STRONG",
  "I",
  "EM",
  "U",
  "S",
  "STRIKE",
  "UL",
  "OL",
  "LI",
  "A",
  "BLOCKQUOTE",
  "CODE",
  "PRE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "FONT"
]);

const DANGEROUS_ATTRS = new Set([
  "src",
  "srcdoc",
  "srcset",
  "formaction",
  "data",
  "codebase",
  "poster",
  "background",
  "xlink:href"
]);

const UNSAFE_STYLE_RE = /url\s*\(|expression\s*\(|javascript:|vbscript:|data:|@import|\\|\/\*/i;

function hasUnsafeDomContent(root) {
  if (!root) return false;
  const elements = root.querySelectorAll("*");
  for (const el of elements) {
    const tag = el.tagName.toUpperCase();
    if (!ALLOWED_EDITOR_TAGS.has(tag)) {
      return true;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || DANGEROUS_ATTRS.has(name)) {
        return true;
      }
      if (name === "href" && sanitizeUrl(attr.value) === "#") {
        return true;
      }
      if (name === "style" && UNSAFE_STYLE_RE.test(attr.value)) {
        return true;
      }
    }
  }
  return false;
}

function formatsEqual(a, b) {
  return (
    a.bold === b.bold &&
    a.underline === b.underline &&
    a.justifyLeft === b.justifyLeft &&
    a.justifyCenter === b.justifyCenter &&
    a.justifyRight === b.justifyRight &&
    a.insertOrderedList === b.insertOrderedList &&
    a.insertUnorderedList === b.insertUnorderedList &&
    a.foreColor === b.foreColor
  );
}

function isSelectionInside(selection, container) {
  if (!selection || !container || selection.rangeCount === 0) return false;
  const anchorNode = selection.anchorNode;
  const focusNode = selection.focusNode;
  const anchorEl = anchorNode?.nodeType === 3 ? anchorNode.parentElement : anchorNode;
  const focusEl = focusNode?.nodeType === 3 ? focusNode.parentElement : focusNode;
  return Boolean(anchorEl && focusEl && container.contains(anchorEl) && container.contains(focusEl));
}

function ensureSelectionInEditor(editor) {
  const selection = window.getSelection();
  if (!selection) return null;
  if (selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    if (editor.contains(range.startContainer) && editor.contains(range.endContainer)) {
      return { selection, range };
    }
  }
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
  return { selection, range };
}

function insertNodeAtSelection(editor, nodeOrFrag) {
  const selInfo = ensureSelectionInEditor(editor);
  if (!selInfo) {
    editor.appendChild(nodeOrFrag);
    return;
  }
  const { selection, range } = selInfo;
  range.deleteContents();
  const lastInserted =
    nodeOrFrag.nodeType === 11 ? nodeOrFrag.lastChild : nodeOrFrag;
  range.insertNode(nodeOrFrag);
  if (lastInserted) {
    const nextRange = document.createRange();
    nextRange.setStartAfter(lastInserted);
    nextRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(nextRange);
  }
}

function readActiveFormats() {
  if (typeof document.queryCommandState !== "function" || typeof document.queryCommandValue !== "function") {
    return DEFAULT_FORMATS;
  }
  try {
    const currentForeColor = document.queryCommandValue("foreColor") || "#111111";
    return {
      bold: document.queryCommandState("bold"),
      underline: document.queryCommandState("underline"),
      justifyLeft: document.queryCommandState("justifyLeft"),
      justifyCenter: document.queryCommandState("justifyCenter"),
      justifyRight: document.queryCommandState("justifyRight"),
      insertOrderedList: document.queryCommandState("insertOrderedList"),
      insertUnorderedList: document.queryCommandState("insertUnorderedList"),
      foreColor: currentForeColor
    };
  } catch {
    return DEFAULT_FORMATS;
  }
}

function RichToolbar({ editorRef, isStuck = false }) {
  const [activeFormats, setActiveFormats] = useState(DEFAULT_FORMATS);
  const [showFontColor, setShowFontColor] = useState(false);
  const formatTimerRef = useRef(null);

  useEffect(() => {
    const updateFormatState = () => {
      const selection = window.getSelection();
      let node = selection?.anchorNode;
      if (node && node.nodeType === 3) node = node.parentElement;

      if (!editorRef.current || !node || !editorRef.current.contains(node)) {
        setActiveFormats((prev) => (formatsEqual(prev, DEFAULT_FORMATS) ? prev : DEFAULT_FORMATS));
        return;
      }

      const next = readActiveFormats();
      setActiveFormats((prev) => (formatsEqual(prev, next) ? prev : next));
    };

    document.addEventListener("selectionchange", updateFormatState);
    return () => {
      document.removeEventListener("selectionchange", updateFormatState);
      if (formatTimerRef.current) {
        clearTimeout(formatTimerRef.current);
        formatTimerRef.current = null;
      }
    };
  }, [editorRef]);

  const exec = (command, value = null) => {
    const editor = editorRef.current;
    if (!editor) return;

    editor.focus({ preventScroll: true });
    ensureSelectionInEditor(editor);

    if (typeof document.execCommand === "function") {
      document.execCommand(command, false, value);
    }

    editor.dispatchEvent(new Event("input", { bubbles: true }));

    if (formatTimerRef.current) {
      clearTimeout(formatTimerRef.current);
    }
    formatTimerRef.current = setTimeout(() => {
      formatTimerRef.current = null;
      const next = readActiveFormats();
      setActiveFormats((prev) => (formatsEqual(prev, next) ? prev : next));
    }, 10);
  };

  const handleClipboardPaste = async (asPlainText) => {
    const editor = editorRef.current;
    if (!editor) return;

    try {
      if (!asPlainText && typeof navigator.clipboard?.read === "function") {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            if (item.types?.includes("text/html")) {
              const blob = await item.getType("text/html");
              const rawHtml = await blob.text();
              const cleanHtml = sanitizeRichHtml(rawHtml);
              if (cleanHtml) {
                editor.focus({ preventScroll: true });
                const template = document.createElement("template");
                template.innerHTML = cleanHtml;
                insertNodeAtSelection(editor, template.content);
                editor.dispatchEvent(new Event("input", { bubbles: true }));
                useAppStore.getState().setNotification("Pasted formatted content");
                return;
              }
            }
          }
        } catch {
          // Fall back to readText() when clipboard.read() is unsupported or denied for rich types
        }
      }

      const text = await navigator.clipboard.readText();
      if (text) {
        editor.focus({ preventScroll: true });
        ensureSelectionInEditor(editor);
        if (typeof document.execCommand === "function" && document.execCommand("insertText", false, text)) {
          editor.dispatchEvent(new Event("input", { bubbles: true }));
        } else {
          insertNodeAtSelection(editor, document.createTextNode(text));
          editor.dispatchEvent(new Event("input", { bubbles: true }));
        }
        useAppStore.getState().setNotification(asPlainText ? "Pasted plain text" : "Pasted text");
      }
    } catch (err) {
      console.error("Paste failed", err);
      useAppStore.getState().setError("Failed to paste from clipboard");
    }
  };

  return (
    <div
      className={clsx(
        "rte-toolbar flex flex-wrap items-center gap-1.5",
        isStuck && "is-stuck"
      )}
      data-stuck={isStuck ? "true" : "false"}
    >
      {/* Bold */}
      <button
        className={clsx("rich-button", activeFormats.bold && "rich-button--active")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => exec("bold")}
        type="button"
        title="Bold"
      >
        <strong>B</strong>
      </button>
      {/* Underline */}
      <button
        className={clsx("rich-button", activeFormats.underline && "rich-button--active")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => exec("underline")}
        type="button"
        title="Underline"
        style={{ textDecoration: "underline" }}
      >
        U
      </button>

      {/* Link */}
      <button
        className="rich-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const selection = window.getSelection();
          const inEditor = isSelectionInside(selection, editorRef.current);
          const selectedText = inEditor && selection ? selection.toString() : "";
          const url = window.prompt("Enter link URL:", "https://");
          if (!url || !url.trim()) return;

          let candidate = url.trim();
          if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate) && !candidate.startsWith("/") && !candidate.startsWith("\\")) {
            candidate = `https://${candidate}`;
          }

          const safeHref = sanitizeUrl(candidate);
          if (safeHref === "#") {
            useAppStore.getState().setError("Invalid link URL. Only http, https, and mailto links are allowed.");
            return;
          }

          const escapedHref = escapeHtml(safeHref);
          if (selectedText && selectedText.trim().length > 0) {
            exec("createLink", safeHref);
          } else {
            const linkHtml = `<a href="${escapedHref}" target="_blank" rel="noopener noreferrer">${escapedHref}</a>`;
            exec("insertHTML", linkHtml);
          }
        }}
        type="button"
        title="Insert link"
      >
        <Link size={14} strokeWidth={2.5} />
      </button>

      <span className="rte-sep" />

      {/* Align */}
      <button
        className={clsx("rich-button", activeFormats.justifyLeft && "rich-button--active")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => exec("justifyLeft")}
        type="button"
        title="Align left"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="15" y2="12" /><line x1="3" y1="18" x2="18" y2="18" /></svg>
      </button>
      <button
        className={clsx("rich-button", activeFormats.justifyCenter && "rich-button--active")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => exec("justifyCenter")}
        type="button"
        title="Align center"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6" /><line x1="6" y1="12" x2="18" y2="12" /><line x1="4" y1="18" x2="20" y2="18" /></svg>
      </button>
      <button
        className={clsx("rich-button", activeFormats.justifyRight && "rich-button--active")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => exec("justifyRight")}
        type="button"
        title="Align right"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6" /><line x1="9" y1="12" x2="21" y2="12" /><line x1="6" y1="18" x2="21" y2="18" /></svg>
      </button>

      <span className="rte-sep" />

      {/* Numbered list */}
      <button
        className={clsx("rich-button", activeFormats.insertOrderedList && "rich-button--active")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => exec("insertOrderedList")}
        type="button"
        title="Numbered list"
      >
        1.
      </button>
      {/* Bullet list */}
      <button
        className={clsx("rich-button", activeFormats.insertUnorderedList && "rich-button--active")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => exec("insertUnorderedList")}
        type="button"
        title="Bullet list"
      >
        •
      </button>

      <span className="rte-sep" />

      {/* Font Color */}
      <div className="relative">
        <button
          className="rich-button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowFontColor((v) => !v);
          }}
          type="button"
          title="Font color"
        >
          A<span className="ml-0.5 inline-block h-[3px] w-3 rounded" style={{ background: activeFormats.foreColor }} />
        </button>
        {showFontColor ? (
          <div className="rte-dropdown" onMouseDown={(e) => e.preventDefault()}>
            {FONT_COLORS.map((color) => (
              <button
                className="rte-swatch"
                key={color}
                onClick={() => {
                  exec("foreColor", color);
                  setShowFontColor(false);
                }}
                style={{ background: color }}
                title={color}
                type="button"
              />
            ))}
          </div>
        ) : null}
      </div>

      <span className="rte-sep" />

      {/* Copy */}
      <button
        className="rich-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={async () => {
          const selection = window.getSelection();
          const inEditor = isSelectionInside(selection, editorRef.current);
          const selText = inEditor && selection ? selection.toString() : "";
          const textToCopy = selText || editorRef.current?.innerText || editorRef.current?.textContent || "";
          if (!textToCopy) return;
          try {
            await navigator.clipboard.writeText(textToCopy);
            useAppStore.getState().setNotification(selText ? "Selected text copied" : "Note text copied");
          } catch (err) {
            console.error("Copy failed", err);
            useAppStore.getState().setError("Failed to copy to clipboard");
          }
        }}
        type="button"
        title="Copy (selected text or full note)"
      >
        <Copy size={14} strokeWidth={2.5} />
      </button>

      {/* Paste */}
      <button
        className="rich-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void handleClipboardPaste(false)}
        type="button"
        title="Paste formatted content (replaces selected text)"
      >
        <Clipboard size={14} strokeWidth={2.5} />
      </button>

      {/* Paste Plain */}
      <button
        className="rich-button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void handleClipboardPaste(true)}
        type="button"
        title="Paste as Plain Text (replaces selected text)"
      >
        <FileText size={14} strokeWidth={2.5} />
      </button>
    </div>
  );
}

export const NoteBlock = memo(function NoteBlock({ block }) {
  const { setSelectedTask, updateBlockContent, flushPendingBlockWrites } = useAppStore(
    useShallow((state) => ({
      setSelectedTask: state.setSelectedTask,
      updateBlockContent: state.updateBlockContent,
      flushPendingBlockWrites: state.flushPendingBlockWrites
    }))
  );
  const linkedTasks = useAppStore(
    useShallow((state) =>
      state.blocks.filter((task) => task.type === "task" && task.sourceBlockId === block.id)
    )
  );

  const editorRef = useRef(null);
  const toolbarSentinelRef = useRef(null);
  const [isToolbarStuck, setIsToolbarStuck] = useState(false);
  const [activeLink, setActiveLink] = useState(null);
  const isInitializing = useRef(false);
  const lastPushedHtml = useRef(null);
  const popoverTimeoutRef = useRef(null);

  useEffect(() => {
    const sentinel = toolbarSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver !== "function") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const stuck = !entry.isIntersecting && entry.boundingClientRect.top < 12;
        setIsToolbarStuck((prev) => (prev === stuck ? prev : stuck));
      },
      {
        rootMargin: "-12px 0px 0px 0px",
        threshold: 0
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (popoverTimeoutRef.current) {
        clearTimeout(popoverTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const id = block.id;
    return () => {
      void useAppStore.getState().flushPendingBlockWrites(id);
    };
  }, [block.id]);

  const showPopover = (url, top, left) => {
    if (popoverTimeoutRef.current) {
      clearTimeout(popoverTimeoutRef.current);
      popoverTimeoutRef.current = null;
    }
    setActiveLink({ url, top, left });
  };

  const hidePopover = () => {
    if (popoverTimeoutRef.current) clearTimeout(popoverTimeoutRef.current);
    popoverTimeoutRef.current = setTimeout(() => {
      setActiveLink(null);
      popoverTimeoutRef.current = null;
    }, 200);
  };

  // Sync editor DOM whenever the store content changes externally (undo, sync, block switch, etc.)
  useEffect(() => {
    if (!editorRef.current) return;
    const storeHtml = block.content.html ?? "";
    const storeText = block.content.text ?? "";

    if (lastPushedHtml.current !== null && storeHtml === lastPushedHtml.current) {
      return;
    }

    isInitializing.current = true;
    if (storeHtml) {
      editorRef.current.innerHTML = sanitizeRichHtml(storeHtml);
    } else if (storeText) {
      editorRef.current.innerHTML = storeText
        .split("\n")
        .map((line) => `<p>${escapeHtml(line) || "<br>"}</p>`)
        .join("");
    } else {
      editorRef.current.innerHTML = "";
    }
    lastPushedHtml.current = null;
    isInitializing.current = false;
  }, [block.id, block.content.html, block.content.text]);

  const handleInput = () => {
    if (isInitializing.current) return;
    const editor = editorRef.current;
    if (!editor) return;

    const hadUnsafe = hasUnsafeDomContent(editor);
    const cleanHtml = sanitizeRichHtml(editor.innerHTML);

    if (hadUnsafe) {
      isInitializing.current = true;
      editor.innerHTML = cleanHtml;
      isInitializing.current = false;
    }

    const text = editor.innerText ?? editor.textContent ?? "";
    lastPushedHtml.current = cleanHtml;
    void updateBlockContent(block.id, { html: cleanHtml, text });
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const editor = editorRef.current;
    if (!editor) return;

    const htmlData = e.clipboardData?.getData("text/html") ?? "";
    const textData = e.clipboardData?.getData("text/plain") ?? "";

    if (htmlData) {
      const cleanHtml = sanitizeRichHtml(htmlData);
      if (cleanHtml) {
        const template = document.createElement("template");
        template.innerHTML = cleanHtml;
        insertNodeAtSelection(editor, template.content);
      }
    } else if (textData) {
      insertNodeAtSelection(editor, document.createTextNode(textData));
    }

    handleInput();
  };

  const handleBlur = () => {
    const editor = editorRef.current;
    if (editor && hasUnsafeDomContent(editor)) {
      handleInput();
    }
    void flushPendingBlockWrites(block.id);
  };

  return (
    <BlockShell block={block}>
      <div className="rte-note-body">
        <div
          ref={toolbarSentinelRef}
          className="rte-toolbar-sentinel"
          aria-hidden="true"
        />
        <RichToolbar editorRef={editorRef} isStuck={isToolbarStuck} />
        <div className="relative">
        <div
          className="nb-textarea rte-editor min-h-36 w-full px-4 py-3 text-base leading-7"
          contentEditable
          onBlur={handleBlur}
          onInput={handleInput}
          onPaste={handlePaste}
          onClick={(e) => {
            const anchor = e.target.closest?.("a");
            if (anchor && editorRef.current?.contains(anchor)) {
              const editorRect = editorRef.current.getBoundingClientRect();
              const linkRect = anchor.getBoundingClientRect();
              showPopover(
                anchor.getAttribute("href") || anchor.href,
                linkRect.bottom - editorRect.top + 8,
                Math.max(0, linkRect.left - editorRect.left)
              );
            } else {
              hidePopover();
            }
          }}
          onMouseOver={(e) => {
            const anchor = e.target.closest?.("a");
            if (anchor && editorRef.current?.contains(anchor)) {
              const editorRect = editorRef.current.getBoundingClientRect();
              const linkRect = anchor.getBoundingClientRect();
              showPopover(
                anchor.getAttribute("href") || anchor.href,
                linkRect.bottom - editorRect.top + 8,
                Math.max(0, linkRect.left - editorRect.left)
              );
            }
          }}
          onMouseOut={(e) => {
            const anchor = e.target.closest?.("a");
            if (anchor && editorRef.current?.contains(anchor)) {
              hidePopover();
            }
          }}
          ref={editorRef}
          suppressContentEditableWarning
          data-placeholder="Write a note, meeting thought, or rough plan..."
        />
        {activeLink && (
          <div
            className="absolute z-10 flex items-center gap-3 rounded-md border-[2px] border-black bg-white px-3 py-2 shadow-[3px_3px_0_#111] dark:border-[#1e232a] dark:bg-[#0c0e11] dark:shadow-[2px_2px_0_#000]"
            style={{ top: activeLink.top, left: activeLink.left }}
            onMouseEnter={() => {
              if (popoverTimeoutRef.current) {
                clearTimeout(popoverTimeoutRef.current);
                popoverTimeoutRef.current = null;
              }
            }}
            onMouseLeave={hidePopover}
          >
            <span className="max-w-[200px] truncate text-xs text-stone-500 dark:text-[#7a7670]">{activeLink.url}</span>
            <a
              className="text-xs font-black text-blue-500 hover:underline"
              href={sanitizeUrl(activeLink.url)}
              onClick={() => setActiveLink(null)}
              rel="noopener noreferrer"
              target="_blank"
            >
              Go to link
            </a>
          </div>
        )}
        </div>
      </div>
      {linkedTasks.length ? (
        <div className="mt-4 rounded-lg border-[3px] border-black bg-[#f1f5ff] p-3 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-stone-700 dark:text-[#7a7670]">Linked tasks</p>
          <div className="grid gap-2">
            {linkedTasks.map((task) => (
              <button
                className="nb-button justify-between bg-white text-left dark:bg-[#12151a]"
                key={task.id}
                onClick={() => setSelectedTask(task.id)}
                data-prevent-outside-close="true"
                type="button"
              >
                <span className={clsx("truncate", task.metadata.completed && "text-stone-400 line-through dark:text-[#5a5650]")}>{task.content.title}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </BlockShell>
  );
});
