import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NoteBlock } from "../src/components/blocks/NoteBlock";
import { clearLocalWorkspaceData } from "../src/db/schema";
import { useAppStore } from "../src/store/useAppStore";
import { sanitizeRichHtml, sanitizeUrl } from "../src/utils/helpers";

describe("Security: sanitizeUrl (Finding #5)", () => {
  it("allows http, https, and mailto URLs", () => {
    expect(sanitizeUrl("https://example.com/path?a=1#h")).toBe("https://example.com/path?a=1#h");
    expect(sanitizeUrl("http://localhost:5173/test")).toBe("http://localhost:5173/test");
    expect(sanitizeUrl("mailto:user@example.com")).toBe("mailto:user@example.com");
  });

  it("rejects protocol-relative URLs, slashes, javascript:, data:, and control chars", () => {
    const blocked = [
      "//evil.com/phish",
      "\\\\evil.com\\share",
      "/\\evil.com",
      "\\/evil.com",
      "/relative/path",
      "javascript:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0000javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      ""
    ];
    for (const candidate of blocked) {
      expect(sanitizeUrl(candidate)).toBe("#");
    }
  });
});

describe("Security: sanitizeRichHtml (Finding #5)", () => {
  it("neutralizes noscript mXSS, template, script, svg, video/audio/source, event handlers, and unsafe styles", () => {
    const payloads = [
      '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
      "<template><script>alert(1)</script></template>",
      "<script>alert(1)</script><p>Safe</p>",
      '<svg onload="alert(1)"><circle r="10"/></svg>',
      '<video><source src="x" onerror="alert(1)"></video><audio src="x" onerror="alert(1)"></audio>',
      '<p onclick="alert(1)" onmouseover="alert(2)">Click</p>',
      '<span style="background: url(javascript:alert(1)); color: red;">Styled</span>',
      '<span style="width: expression(alert(1)); font-weight: bold;">Expr</span>',
      '<a href="//evil.com">ProtocolRelative</a>',
      '<a href="javascript:alert(1)">JsLink</a>'
    ];

    const outputs = payloads.map((html) => sanitizeRichHtml(html));
    for (const clean of outputs) {
      expect(clean).not.toMatch(/<script/i);
      expect(clean).not.toMatch(/<noscript/i);
      expect(clean).not.toMatch(/<template/i);
      expect(clean).not.toMatch(/<svg/i);
      expect(clean).not.toMatch(/<video/i);
      expect(clean).not.toMatch(/<audio/i);
      expect(clean).not.toMatch(/<source/i);
      expect(clean).not.toMatch(/<img/i);
      expect(clean).not.toMatch(/onerror|onload|onclick|onmouseover/i);
      expect(clean).not.toMatch(/javascript:/i);
      expect(clean).not.toMatch(/expression\s*\(/i);
      expect(clean).not.toMatch(/url\s*\(/i);
    }

    expect(outputs[2]).toBe("<p>Safe</p>");
    expect(outputs[5]).toBe("<p>Click</p>");
    expect(outputs[6]).toBe("<span>Styled</span>");
    expect(outputs[7]).toBe("<span>Expr</span>");
    expect(outputs[8]).toBe("<a>ProtocolRelative</a>");
    expect(outputs[9]).toBe("<a>JsLink</a>");

    // Safe inline styles without dangerous tokens are preserved
    expect(sanitizeRichHtml('<span style="color: red; font-weight: bold;">Ok</span>')).toBe(
      '<span style="color: red; font-weight: bold">Ok</span>'
    );
  });

  it("forces safe attributes on allowed links and preserves safe formatting tags", () => {
    const clean = sanitizeRichHtml(
      '<p align="center"><b>Bold</b> <a href="https://example.com" onclick="alert(1)" data-x="1">Link</a></p>'
    );
    expect(clean).toContain('<p align="center">');
    expect(clean).toContain("<b>Bold</b>");
    expect(clean).toContain('href="https://example.com"');
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("data-x");
  });
});

describe("Security: NoteBlock paste & input sanitization + RichToolbar URL check (Finding #4)", () => {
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

  it("sanitizes pasted HTML on paste and strips unsafe DOM on input before saving", async () => {
    const block = {
      id: "block_note_sec",
      pageId: "page_1",
      type: "note",
      order: 1,
      content: { text: "", html: "" },
      metadata: { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }
    };
    useAppStore.setState({ blocks: [block] });

    await act(async () => {
      root.render(createElement(NoteBlock, { block }));
    });

    const editor = container.querySelector('[contenteditable="true"]');
    expect(editor).not.toBeNull();

    await act(async () => {
      const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(pasteEvent, "clipboardData", {
        value: {
          getData: (type) => {
            if (type === "text/html") {
              return '<p>Hello</p><img src=x onerror="alert(1)"><script>alert(2)</script><noscript><img src=y onerror=alert(3)></noscript><b>World</b>';
            }
            return "HelloWorld";
          }
        }
      });
      editor.dispatchEvent(pasteEvent);
    });

    expect(editor.innerHTML).not.toMatch(/<script|<img|<noscript|onerror/i);
    expect(editor.innerHTML).toContain("<p>Hello</p>");
    expect(editor.innerHTML).toContain("<b>World</b>");

    const updated = useAppStore.getState().blocks.find((b) => b.id === block.id);
    expect(updated.content.html).not.toMatch(/<script|<img|<noscript|onerror/i);
    expect(updated.content.html).toContain("<b>World</b>");

    // Also verify handleInput strips directly injected unsafe DOM
    await act(async () => {
      editor.innerHTML = '<p>Safe</p><svg onload="alert(1)"></svg><span onclick="alert(2)">Keep</span>';
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(editor.innerHTML).not.toMatch(/<svg|onload|onclick/i);
    expect(editor.innerHTML).toContain("<span>Keep</span>");
    const afterInput = useAppStore.getState().blocks.find((b) => b.id === block.id);
    expect(afterInput.content.html).not.toMatch(/<svg|onload|onclick/i);
  });

  it("rejects unsafe link URLs in RichToolbar without inserting an anchor", async () => {
    const block = {
      id: "block_note_link_sec",
      pageId: "page_1",
      type: "note",
      order: 1,
      content: { text: "", html: "<p>Initial</p>" },
      metadata: { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }
    };
    useAppStore.setState({ blocks: [block] });

    const promptSpy = vi.spyOn(window, "prompt").mockReturnValue("//evil.com/phish");
    const execSpy = vi.fn();
    document.execCommand = execSpy;

    try {
      await act(async () => {
        root.render(createElement(NoteBlock, { block }));
      });

      const linkBtn = container.querySelector('button[title="Insert link"]');
      expect(linkBtn).not.toBeNull();

      await act(async () => {
        linkBtn.click();
      });

      expect(execSpy).not.toHaveBeenCalled();
      expect(useAppStore.getState().error).toMatch(/Invalid link URL/i);
    } finally {
      promptSpy.mockRestore();
      delete document.execCommand;
    }
  });
});
