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
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return tzDate < new Date();
  }
  const dateStr = value.includes("T") ? value : `${value}T23:59:59`;
  return new Date(dateStr) < new Date();
};

export const toInputDate = (value) => {
  if (!value) return "";
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return `${toLocalDateString(tzDate)}T${pad(tzDate.getHours())}:${pad(tzDate.getMinutes())}`;
  }
  if (typeof value === "string" && HAS_TZ_REGEX.test(value)) {
    return "";
  }
  if (value.length === 10) return `${value}T12:00`;
  return value.slice(0, 16);
};

export const toDateInput = (value) => {
  if (!value) return "";
  const tzDate = parseWithTz(value);
  if (tzDate) {
    return toLocalDateString(tzDate);
  }
  if (typeof value === "string" && HAS_TZ_REGEX.test(value)) {
    return "";
  }
  return value.slice(0, 10);
};

export const toLocalDateFromIso = (completedAt) => {
  if (!completedAt) return "";
  const tzDate = parseWithTz(completedAt);
  if (tzDate) {
    return toLocalDateString(tzDate);
  }
  if (typeof completedAt === "string" && completedAt.includes("T")) {
    const date = new Date(completedAt);
    if (!Number.isNaN(date.getTime())) {
      return toLocalDateString(date);
    }
  }
  return completedAt.slice(0, 10);
};
