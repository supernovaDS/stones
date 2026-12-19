const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric"
});

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "numeric"
});

const timeFormatter = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit"
});

const pad = (value) => String(value).padStart(2, "0");

const HAS_TZ_REGEX = /[T ]\d{2}:\d{2}.*(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;

function normalizeIsoOffset(value) {
  return value
    .replace(/([+-]\d{2})(\d{2})$/, "$1:$2")
    .replace(/([+-]\d{2})$/, "$1:00");
}

function parseWithTz(value) {
  if (typeof value !== "string" || !HAS_TZ_REGEX.test(value)) return null;
  const parsed = new Date(normalizeIsoOffset(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const toLocalDateString = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const todayIso = () => toLocalDateString(new Date());

export const formatShortDate = (value) => {
  if (!value) {
    return "No date";
  }

  const tzDate = parseWithTz(value);
  if (tzDate) {
    return dateTimeFormatter.format(tzDate);
  }

  const hasTime = typeof value === "string" && value.includes("T");
  const dateStr = hasTime ? value : `${value}T12:00:00`;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return value;

  if (hasTime) {
    return dateTimeFormatter.format(date);
  }
  return dateFormatter.format(date);
};

export const isToday = (value) => {
  const localDate = toDateInput(value);
  return Boolean(localDate && localDate === todayIso());
};

export const isOverdue = (value) => {
  if (!value) return false;
  if (value instanceof Date) {
    return !Number.isNaN(value.getTime()) && value < new Date();
  }
  if (typeof value !== "string") return false;
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return tzDate < new Date();
  }
  const dateStr = value.includes("T") ? value : `${value}T23:59:59`;
  const parsed = new Date(dateStr);
  return !Number.isNaN(parsed.getTime()) && parsed < new Date();
};

export const toInputDate = (value) => {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? ""
      : `${toLocalDateString(value)}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
  }
  if (typeof value !== "string") return "";
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return `${toLocalDateString(tzDate)}T${pad(tzDate.getHours())}:${pad(tzDate.getMinutes())}`;
  }
  if (HAS_TZ_REGEX.test(value)) {
    return "";
  }
  if (value.length === 10) return `${value}T12:00`;
  return value.slice(0, 16);
};

export const toDateInput = (value) => {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : toLocalDateString(value);
  }
  if (typeof value !== "string") return "";
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return toLocalDateString(tzDate);
  }
  if (HAS_TZ_REGEX.test(value)) {
    return "";
  }
  return value.slice(0, 10);
};

export const toTimeInput = (value) => {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? ""
      : `${pad(value.getHours())}:${pad(value.getMinutes())}`;
  }
  if (typeof value !== "string") return "";
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return `${pad(tzDate.getHours())}:${pad(tzDate.getMinutes())}`;
  }
  if (HAS_TZ_REGEX.test(value)) {
    return "";
  }
  const match = value.match(/[T ](\d{2}:\d{2})/);
  if (!match) return "";
  const [hours, minutes] = match[1].split(":").map(Number);
  return hours <= 23 && minutes <= 59 ? match[1] : "";
};

export const formatTime = (value) => {
  if (!value) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : timeFormatter.format(value);
  }
  if (typeof value !== "string") return "";
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return timeFormatter.format(tzDate);
  }
  if (HAS_TZ_REGEX.test(value) || !/[T ]\d{2}:\d{2}/.test(value)) {
    return "";
  }
  const date = new Date(value.trim().replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? "" : timeFormatter.format(date);
};

export const toLocalDateFromIso = (completedAt) => {
  if (!completedAt) return "";
  if (completedAt instanceof Date) {
    return Number.isNaN(completedAt.getTime()) ? "" : toLocalDateString(completedAt);
  }
  if (typeof completedAt !== "string") return "";
  const tzDate = parseWithTz(completedAt);
  if (tzDate) {
    return toLocalDateString(tzDate);
  }
  if (completedAt.includes("T")) {
    const date = new Date(completedAt);
    if (!Number.isNaN(date.getTime())) {
      return toLocalDateString(date);
    }
  }
  return completedAt.slice(0, 10);
};
