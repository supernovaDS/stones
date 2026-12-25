import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/useAppStore";
import { sanitizeRichHtml, sortChecklistItems } from "../../utils/helpers";
import {
  ArrowDown,
  ArrowUp,
  Scissors,
  Trash2,
  Archive,
  ArchiveRestore,
  Copy,
  Clipboard,
  FileText,
  Plus,
  Check,
  XCircle,
  PanelRight,
  Eye,
  EyeOff
} from "lucide-react";

const TEXT_INPUT_TYPES = new Set(["text", "search", "url", "tel", "password"]);

function isTextCapableControl(elem) {
  if (!elem) return false;
  if (elem.tagName === "TEXTAREA") return true;
  if (elem.tagName === "INPUT") {
    const type = (elem.type || "text").toLowerCase();
    return TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

function getBlockElement(blockId) {
  if (!blockId || typeof document === "undefined") return null;
  const escaped =
    typeof CSS !== "undefined" && typeof CSS.escape === "function"
      ? CSS.escape(blockId)
      : String(blockId).replace(/"/g, '\\"');
  return document.querySelector(`[data-block-id="${escaped}"]`);
}

function isSelectionInsideElement(selection, element) {
  if (!selection || !element || selection.rangeCount === 0) return false;
  const anchor =
    selection.anchorNode?.nodeType === 3 ? selection.anchorNode.parentElement : selection.anchorNode;
  const focus =
    selection.focusNode?.nodeType === 3 ? selection.focusNode.parentElement : selection.focusNode;
  return Boolean(anchor && focus && element.contains(anchor) && element.contains(focus));
}

function insertContentIntoRange(selection, range, nodeOrFrag) {
  range.deleteContents();
  const lastInserted = nodeOrFrag.nodeType === 11 ? nodeOrFrag.lastChild : nodeOrFrag;
  range.insertNode(nodeOrFrag);
  if (lastInserted) {
    const nextRange = document.createRange();
    nextRange.setStartAfter(lastInserted);
    nextRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(nextRange);
  }
}

async function readClipboardPayload(asPlainText) {
  if (!asPlainText && typeof navigator.clipboard?.read === "function") {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        if (item.types?.includes("text/html")) {
          const blob = await item.getType("text/html");
          const rawHtml = await blob.text();
          const cleanHtml = sanitizeRichHtml(rawHtml);
          if (cleanHtml) {
            return { kind: "html", value: cleanHtml };
          }
        }
      }
    } catch {
      // Fall back to plain-text clipboard API
    }
  }

  const text = await navigator.clipboard.readText();
  return { kind: "text", value: text };
}

export function ContextMenu() {
  const contextMenu = useAppStore((state) => state.contextMenu);
  const block = useAppStore((state) =>
    state.contextMenu.blockId
      ? state.blocks.find((b) => b.id === state.contextMenu.blockId)
      : undefined
  );
  const {
    hideContextMenu,
    moveBlock,
    duplicateBlock,
    cutBlock,
    toggleArchiveBlock,
    deleteBlock,
    setNotification,
    setError,
    toggleTask,
    toggleFailTask,
    setSelectedTask,
    updateBlockContent
  } = useAppStore(
    useShallow((state) => ({
      hideContextMenu: state.hideContextMenu,
      moveBlock: state.moveBlock,
      duplicateBlock: state.duplicateBlock,
      cutBlock: state.cutBlock,
      toggleArchiveBlock: state.toggleArchiveBlock,
      deleteBlock: state.deleteBlock,
      setNotification: state.setNotification,
      setError: state.setError,
      toggleTask: state.toggleTask,
      toggleFailTask: state.toggleFailTask,
      setSelectedTask: state.setSelectedTask,
      updateBlockContent: state.updateBlockContent
    }))
  );

  const menuRef = useRef(null);
  const { visible, x, y } = contextMenu;
  const [adjustedPos, setAdjustedPos] = useState({ x, y });

  useLayoutEffect(() => {
    if (!visible) return;
    if (!menuRef.current) {
      setAdjustedPos({ x, y });
      return;
    }
    const menu = menuRef.current;
    const rect = menu.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let newX = x;
    let newY = y;

    if (x + rect.width > viewportWidth) {
      newX = viewportWidth - rect.width - 10;
    }
    if (y + rect.height > viewportHeight) {
      newY = viewportHeight - rect.height - 10;
    }

    setAdjustedPos({ x: Math.max(10, newX), y: Math.max(10, newY) });
  }, [x, y, visible]);

  // Click outside or scroll to close
  useEffect(() => {
    if (!visible) return;
    const handleOutsideClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        hideContextMenu();
      }
    };
    const handleScroll = () => {
      hideContextMenu();
    };

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("scroll", handleScroll, { capture: true });

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("scroll", handleScroll, { capture: true });
    };
  }, [visible, hideContextMenu]);

  if (!visible || !block) return null;

  const handleAction = async (actionFn, e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    hideContextMenu();
    await actionFn();
  };

  const handleCopyText = async (e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    hideContextMenu();

    const selection = window.getSelection();
    const blockEl = getBlockElement(block.id);
    const isScopedSelection = isSelectionInsideElement(selection, blockEl);
    const selectedText = isScopedSelection && selection ? selection.toString() : "";

    if (selectedText.trim()) {
      try {
        await navigator.clipboard.writeText(selectedText);
        setNotification("Selected text copied");
      } catch (err) {
        console.error("Copy failed:", err);
        setError("Failed to copy to clipboard");
      }
      return;
    }

    let text = "";
    if (block.type === "note" || block.type === "title") {
      text = block.content?.text || (block.content?.html || "").replace(/<[^>]*>/g, "");
    } else if (block.type === "code") {
      text = block.content?.code || "";
    } else if (block.type === "checklist") {
      const ordered = sortChecklistItems(block.content?.items || [], block.content?.sortMode);
      const visible = block.content?.hideChecked ? ordered.filter((i) => !i.completed) : ordered;
      text = visible.map((i) => i.text).join("\n");
    } else if (block.type === "link") {
      const links = block.content?.links;
      if (Array.isArray(links) && links.length > 0) {
        text = links.map((l) => l.url || l.title).filter(Boolean).join("\n");
      } else {
        text = block.content?.url || block.content?.title || "";
      }
    } else if (block.type === "task") {
      text = block.content?.title || "";
    }

    if (text) {
      try {
        await navigator.clipboard.writeText(text);
        setNotification("Block content copied");
      } catch (err) {
        console.error("Copy failed:", err);
        setError("Failed to copy to clipboard");
      }
    }
  };

  const handlePasteText = async (asPlainText = false, e) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    const activeElem = document.activeElement;
    hideContextMenu();

    try {
      if (isTextCapableControl(activeElem)) {
        const clipText = await navigator.clipboard.readText();
        if (!clipText) return;

        const val = activeElem.value || "";
        const start = activeElem.selectionStart ?? val.length;
        const end = activeElem.selectionEnd ?? val.length;
        const nextVal = val.slice(0, start) + clipText + val.slice(end);
        const proto =
          activeElem.tagName === "TEXTAREA"
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
        const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (nativeSetter) {
          nativeSetter.call(activeElem, nextVal);
        } else {
          activeElem.value = nextVal;
        }
        activeElem.focus();
        try {
          activeElem.setSelectionRange(start + clipText.length, start + clipText.length);
        } catch {
          // Ignore selection range errors on unsupported controls
        }
        activeElem.dispatchEvent(new Event("input", { bubbles: true }));
        setNotification(asPlainText ? "Pasted plain text" : "Pasted text");
        return;
      }

      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const container =
          range.startContainer.nodeType === 1
            ? range.startContainer.closest?.("[contenteditable]")
            : range.startContainer.parentElement?.closest?.("[contenteditable]");
        if (container) {
          const payload = await readClipboardPayload(asPlainText);
          if (!payload.value) return;

          if (payload.kind === "html") {
            const template = document.createElement("template");
            template.innerHTML = payload.value;
            insertContentIntoRange(selection, range, template.content);
            container.dispatchEvent(new Event("input", { bubbles: true }));
            setNotification("Pasted formatted content");
          } else {
            const textNode = document.createTextNode(payload.value);
            insertContentIntoRange(selection, range, textNode);
            container.dispatchEvent(new Event("input", { bubbles: true }));
            setNotification(asPlainText ? "Pasted plain text" : "Pasted text");
          }
        }
      }
    } catch (err) {
      console.error("Paste failed:", err);
      setError("Failed to paste from clipboard");
    }
  };

  const isEditableBlock = ["note", "title", "link", "code", "checklist"].includes(block.type);
  const isTaskBlock = block.type === "task";
  const isChecklistBlock = block.type === "checklist";
  const hideCheckedItems = Boolean(block.content?.hideChecked);

  return (
    <div
      ref={menuRef}
      className="block-context-menu"
      onMouseDown={(e) => e.preventDefault()}
      style={{
        left: `${adjustedPos.x}px`,
        top: `${adjustedPos.y}px`
      }}
    >
      <div className="px-3 py-1.5 border-b-2 border-dashed border-stone-200 dark:border-[#1e232a] mb-1">
        <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-[#7a7670]">
          Block Actions
        </span>
      </div>

      <button
        type="button"
        className="block-context-menu-item"
        onClick={(e) => handleAction(() => moveBlock(block.id, "up"), e)}
      >
        <ArrowUp size={14} /> Move Up
      </button>

      <button
        type="button"
        className="block-context-menu-item"
        onClick={(e) => handleAction(() => moveBlock(block.id, "down"), e)}
      >
        <ArrowDown size={14} /> Move Down
      </button>

      {!isTaskBlock && (
        <button
          type="button"
          className="block-context-menu-item"
          onClick={(e) => handleAction(() => duplicateBlock(block.id), e)}
        >
          <Plus size={14} /> Duplicate Block
        </button>
      )}

      <button
        type="button"
        className="block-context-menu-item"
        onClick={(e) => handleAction(() => cutBlock(block.id), e)}
      >
        <Scissors size={14} /> Cut Block
      </button>

      {isChecklistBlock && (
        <button
          type="button"
          className="block-context-menu-item"
          onClick={(e) =>
            handleAction(
              () => updateBlockContent(block.id, { hideChecked: !hideCheckedItems }),
              e
            )
          }
        >
          {hideCheckedItems ? <Eye size={14} /> : <EyeOff size={14} />}{" "}
          {hideCheckedItems ? "Show checked items" : "Hide checked items"}
        </button>
      )}

      {isTaskBlock && (
        <>
          <button
            type="button"
            className="block-context-menu-item"
            onClick={(e) => handleAction(() => setSelectedTask(block.id), e)}
          >
            <PanelRight size={14} /> Open Details
          </button>

          <button
            type="button"
            className="block-context-menu-item"
            onClick={(e) => handleAction(() => toggleTask(block.id), e)}
          >
            <Check size={14} /> {block.metadata?.completed ? "Mark Incomplete" : "Mark Complete"}
          </button>

          <button
            type="button"
            className="block-context-menu-item"
            onClick={(e) => handleAction(() => toggleFailTask(block.id), e)}
          >
            <XCircle size={14} /> {block.metadata?.failed ? "Restore Task" : "Fail Task"}
          </button>
        </>
      )}

      {isEditableBlock && (
        <>
          <div className="h-[2px] border-t-2 border-dashed border-stone-200 dark:border-[#1e232a] my-1" />

          <button
            type="button"
            className="block-context-menu-item"
            onClick={(e) => handleCopyText(e)}
          >
            <Copy size={14} /> Copy
          </button>

          <button
            type="button"
            className="block-context-menu-item"
            onClick={(e) => handlePasteText(false, e)}
          >
            <Clipboard size={14} /> Paste
          </button>

          <button
            type="button"
            className="block-context-menu-item"
            onClick={(e) => handlePasteText(true, e)}
          >
            <FileText size={14} /> Paste as Plain Text
          </button>
        </>
      )}

      <button
        type="button"
        className="block-context-menu-item"
        onClick={(e) => handleAction(() => toggleArchiveBlock(block.id), e)}
      >
        {block.metadata?.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}{" "}
        {block.metadata?.archived ? "Unarchive" : "Archive"}
      </button>

      <div className="h-[2px] border-t-2 border-dashed border-stone-200 dark:border-[#1e232a] my-1" />

      <button
        type="button"
        className="block-context-menu-item danger"
        onClick={(e) => handleAction(() => deleteBlock(block.id), e)}
      >
        <Trash2 size={14} /> {isTaskBlock ? "Delete Task" : "Delete Block"}
      </button>
    </div>
  );
}
