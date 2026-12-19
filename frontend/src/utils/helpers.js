import { isOverdue, isToday, todayIso, toDateInput, toLocalDateString, toLocalDateFromIso } from "./date";

// ── Task filtering ──────────────────────────────────────────────

export function taskMatchesFilter(task, filter) {
  if (filter === "open") return !task.metadata.completed && !task.metadata.failed;
  if (filter === "done") return task.metadata.completed;
  if (filter === "failed") return task.metadata.failed;
  if (filter === "today") return isToday(task.metadata.deadline);
  if (filter === "overdue") return !task.metadata.completed && !task.metadata.failed && isOverdue(task.metadata.deadline);
  if (filter === "upcoming") return !task.metadata.completed && !task.metadata.failed && task.metadata.deadline && toDateInput(task.metadata.deadline) > todayIso();
  if (filter === "no-date") return !task.metadata.completed && !task.metadata.failed && !task.metadata.deadline;
  if (filter === "high") return !task.metadata.completed && !task.metadata.failed && task.metadata.priority === "high";
  return true;
}

// ── Calendar helpers ────────────────────────────────────────────

export function getCalendarDays(cursor, force42 = false) {
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const length = force42 ? 42 : Math.ceil((firstDayOfWeek + daysInMonth) / 7) * 7;

  return Array.from(
    { length },
    (_, index) => new Date(year, month, 1 - firstDayOfWeek + index)
  );
}

export function shiftMonth(date, amount) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

export function parseLocalIsoDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return null;
  }
  const [year, month, day] = dateStr.slice(0, 10).split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function addDaysIso(dateStr, deltaDays) {
  const base = parseLocalIsoDate(dateStr) || parseLocalIsoDate(todayIso()) || new Date();
  return toLocalDateString(
    new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays)
  );
}

export function getWeekDays(anchor) {
  let base = null;
  if (anchor instanceof Date && !Number.isNaN(anchor.getTime())) {
    base = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  } else if (typeof anchor === "string") {
    base = parseLocalIsoDate(toDateInput(anchor) || anchor);
  }
  if (!base) {
    const now = new Date();
    base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  const sundayStart = base.getDate() - base.getDay();
  return Array.from(
    { length: 7 },
    (_, index) => new Date(base.getFullYear(), base.getMonth(), sundayStart + index)
  );
}

export function priorityDot(priority) {
  if (priority === "high") return "bg-[#ff5a5f]";
  if (priority === "low") return "bg-[#2ef2a6]";
  return "bg-[#ffb84d]";
}

// ── Insights helpers ────────────────────────────────────────────

export function calculateStreak(tasks) {
  const completedDays = new Set(
    tasks
      .map((task) => toLocalDateFromIso(task.metadata.completedAt))
      .filter(Boolean)
  );
  if (completedDays.size === 0) return 0;

  let streak = 0;
  const cursor = new Date();
  const todayStr = toLocalDateString(cursor);

  // If today is completed, count starting from today
  // If today is not completed yet, check if yesterday was completed to keep streak alive
  if (completedDays.has(todayStr)) {
    while (completedDays.has(toLocalDateString(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  } else {
    cursor.setDate(cursor.getDate() - 1);
    while (completedDays.has(toLocalDateString(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }
  return streak;
}

// ── Security & URL / HTML sanitization helpers ──────────────────

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function parseTimestampMs(iso) {
  if (!iso) return 0;
  if (typeof iso === "number") return Number.isFinite(iso) ? iso : 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function getArchivedPageIds(pages) {
  return new Set((pages || []).filter((p) => p?.archived).map((p) => p.id));
}

export function sanitizeUrl(url) {
  if (!url || typeof url !== "string") return "#";
  // Strip ASCII control characters (including tabs/newlines/NUL) before parsing
  const clean = url.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!clean) return "#";
  // Reject protocol-relative URLs (//host, \\host, /\host, \/host) and leading slashes
  if (/^[/\\]{2}/.test(clean) || clean.startsWith("/") || clean.startsWith("\\")) {
    return "#";
  }
  try {
    const parsed = new URL(clean);
    if (["http:", "https:", "mailto:"].includes(parsed.protocol)) {
      return clean;
    }
  } catch {
    // invalid or relative URL
  }
  return "#";
}

const DROP_SUBTREE_TAGS = new Set([
  "SCRIPT",
  "NOSCRIPT",
  "TEMPLATE",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "SVG",
  "MATH",
  "VIDEO",
  "AUDIO",
  "SOURCE",
  "TRACK",
  "IMG",
  "PICTURE",
  "FORM",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "BUTTON",
  "LINK",
  "META",
  "BASE",
  "TITLE",
  "XMP",
  "NOEMBED",
  "NOFRAMES",
  "PLAINTEXT",
  "APPLET",
  "FRAME",
  "FRAMESET",
  "PARAM",
  "PORTAL",
  "BGSOUND",
  "KEYGEN"
]);

const ALLOWED_RICH_TAGS = new Set([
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

const ALLOWED_ALIGN_VALUES = new Set(["left", "center", "right", "justify"]);
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NAMED_COLOR_RE = /^[a-z]{1,25}$/i;
const FUNC_COLOR_RE = /^(?:rgb|hsl)a?\(\s*[0-9.%\s,/+-]{1,40}\)$/i;
const TEXT_ALIGN_RE = /^(?:left|center|right|justify|start|end)$/i;
const FONT_WEIGHT_RE = /^(?:normal|bold|bolder|lighter|[1-9]00)$/i;
const FONT_STYLE_RE = /^(?:normal|italic|oblique)$/i;
const TEXT_DECORATION_RE = /^(?:none|underline|line-through|overline)(?:\s+(?:none|underline|line-through|overline))*$/i;

function isSafeCssColor(val) {
  if (!val || typeof val !== "string") return false;
  const trimmed = val.trim();
  return HEX_COLOR_RE.test(trimmed) || NAMED_COLOR_RE.test(trimmed) || FUNC_COLOR_RE.test(trimmed);
}

function sanitizeInlineStyle(rawStyle) {
  if (!rawStyle || typeof rawStyle !== "string") return "";
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:|data:|@import|\\|\/\*/i.test(rawStyle)) {
    return "";
  }
  const kept = [];
  for (const decl of rawStyle.split(";")) {
    const colonIdx = decl.indexOf(":");
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (prop === "color" || prop === "background-color") {
      if (isSafeCssColor(val)) kept.push(`${prop}: ${val}`);
    } else if (prop === "text-align") {
      if (TEXT_ALIGN_RE.test(val)) kept.push(`${prop}: ${val.toLowerCase()}`);
    } else if (prop === "font-weight") {
      if (FONT_WEIGHT_RE.test(val)) kept.push(`${prop}: ${val.toLowerCase()}`);
    } else if (prop === "font-style") {
      if (FONT_STYLE_RE.test(val)) kept.push(`${prop}: ${val.toLowerCase()}`);
    } else if (prop === "text-decoration") {
      if (TEXT_DECORATION_RE.test(val)) kept.push(`${prop}: ${val.toLowerCase()}`);
    }
  }
  return kept.join("; ");
}

export function sanitizeRichHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== "string") return "";
  if (typeof DOMParser === "undefined") return escapeHtml(rawHtml);

  const doc = new DOMParser().parseFromString(rawHtml, "text/html");

  const sanitizeChildren = (parent) => {
    const children = Array.from(parent.childNodes);
    for (const child of children) {
      if (child.nodeType === 3) {
        continue;
      }
      if (child.nodeType !== 1) {
        child.remove();
        continue;
      }

      const tag = child.tagName.toUpperCase();
      if (DROP_SUBTREE_TAGS.has(tag)) {
        child.remove();
        continue;
      }

      sanitizeChildren(child);

      if (!ALLOWED_RICH_TAGS.has(tag)) {
        const frag = doc.createDocumentFragment();
        while (child.firstChild) {
          frag.appendChild(child.firstChild);
        }
        parent.replaceChild(frag, child);
        continue;
      }

      const keptAttrs = {};
      if (tag === "A") {
        const rawHref = child.getAttribute("href");
        const safeHref = rawHref ? sanitizeUrl(rawHref) : "#";
        if (safeHref !== "#") {
          keptAttrs.href = safeHref;
          keptAttrs.target = "_blank";
          keptAttrs.rel = "noopener noreferrer";
        }
      } else if (tag === "FONT") {
        const color = child.getAttribute("color");
        if (color && isSafeCssColor(color)) {
          keptAttrs.color = color.trim();
        }
      } else if (tag === "P" || tag === "DIV") {
        const align = child.getAttribute("align")?.trim().toLowerCase();
        if (align && ALLOWED_ALIGN_VALUES.has(align)) {
          keptAttrs.align = align;
        }
      }

      const rawStyle = child.getAttribute("style");
      if (rawStyle) {
        const safeStyle = sanitizeInlineStyle(rawStyle);
        if (safeStyle) {
          keptAttrs.style = safeStyle;
        }
      }

      for (const attr of Array.from(child.attributes)) {
        child.removeAttribute(attr.name);
      }
      for (const [k, v] of Object.entries(keptAttrs)) {
        child.setAttribute(k, v);
      }
    }
  };

  sanitizeChildren(doc.body);
  return doc.body.innerHTML;
}

export function getEmbedUrl(url) {
  if (!url || typeof url !== "string") return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    const host = parsed.hostname.toLowerCase();

    if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
      const videoId = parsed.searchParams.get("v");
      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return `https://www.youtube.com/embed/${videoId}`;
      }
    }
    if (host === "youtu.be") {
      const videoId = parsed.pathname.slice(1).split("/")[0];
      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return `https://www.youtube.com/embed/${videoId}`;
      }
    }
    if (host === "open.spotify.com") {
      const cleanPath = parsed.pathname.startsWith("/embed/")
        ? parsed.pathname
        : `/embed${parsed.pathname}`;
      return `https://open.spotify.com${cleanPath}`;
    }
    if (host === "instagram.com" || host === "www.instagram.com") {
      const path = parsed.pathname.replace(/\/$/, "");
      if (/^\/(p|reel)\/[a-zA-Z0-9_-]+$/.test(path)) {
        return `https://www.instagram.com${path}/embed`;
      }
    }
    if (host === "drive.google.com") {
      const match = parsed.pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (match) {
        return `https://drive.google.com/file/d/${match[1]}/preview`;
      }
    }
  } catch {
    // invalid URL
  }
  return null;
}

// ── Notification helpers ────────────────────────────────────────

export function notifyDueReminders(tasks, setNotification) {
  if (!Array.isArray(tasks) || typeof setNotification !== "function") return;
  const now = Date.now();
  const firedKey = "stones-fired-reminders";
  let firedList = [];
  try {
    firedList = JSON.parse(localStorage.getItem(firedKey) ?? "[]");
  } catch {
    firedList = [];
  }
  const fired = new Set(Array.isArray(firedList) ? firedList : []);
  let changed = false;

  for (const task of tasks) {
    const reminderAt = task?.metadata?.reminderAt;
    if (!reminderAt) continue;
    const reminderKey = `${task.id}:${reminderAt}`;
    if (fired.has(reminderKey)) continue;
    const due = new Date(reminderAt).getTime();
    if (Number.isNaN(due) || due > now) continue;

    const title = task.content?.title || "Task reminder";
    setNotification(`Reminder: ${title}`);
    fired.add(reminderKey);
    changed = true;
  }

  if (changed) {
    try {
      localStorage.setItem(firedKey, JSON.stringify([...fired].slice(-200)));
    } catch {
      // ignore storage quota errors
    }
  }
}

// ── View title ──────────────────────────────────────────────────

export function viewTitle(view) {
  if (view === "tasks") return "Task list";
  if (view === "calendar") return "Calendar";
  if (view === "insights") return "Insights";
  return "Workspace";
}
