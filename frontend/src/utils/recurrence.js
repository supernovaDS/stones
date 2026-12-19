import { isOverdue, toDateInput, toLocalDateString, todayIso } from "./date";
import { parseTimestampMs } from "./helpers";

function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    return null;
  }
  const parts = dateStr.slice(0, 10).split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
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

function diffCalendarDays(targetDate, startDate) {
  const targetUtc = Date.UTC(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  );
  const startUtc = Date.UTC(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate()
  );
  return Math.round((targetUtc - startUtc) / 86_400_000);
}

function repeatKey(templateId, dateStr) {
  return `${templateId}:${dateStr}`;
}

export function getEffectivePauseDate(metadata) {
  const pausedRanges = Array.isArray(metadata?.pausedRanges) ? metadata.pausedRanges : null;
  if (pausedRanges && pausedRanges.length > 0) {
    for (let i = pausedRanges.length - 1; i >= 0; i--) {
      const range = pausedRanges[i];
      if (range && range.start && !range.end) {
        return toDateInput(range.start) || null;
      }
    }
  }
  if (metadata?.pausedAt) {
    return toDateInput(metadata.pausedAt) || null;
  }
  return null;
}

export function resolveRecurringEndDate(metadata, fallbackDate = todayIso()) {
  const candidates = [
    fallbackDate ? toDateInput(fallbackDate) : null,
    metadata?.endDate ? toDateInput(metadata.endDate) : null,
    getEffectivePauseDate(metadata)
  ].filter(Boolean);

  if (candidates.length === 0) return todayIso();
  return candidates.reduce((earliest, current) => (current < earliest ? current : earliest));
}

export function finalizePausedRangesForEnd(pausedRanges) {
  if (!Array.isArray(pausedRanges)) return undefined;
  const closed = pausedRanges.filter((r) => r && r.start && r.end);
  return closed.length > 0 ? closed : undefined;
}

export function deterministicRepeatId(kind, templateId, dateStr) {
  const prefix =
    kind === "done" || kind === "completed" || kind === "completed_repeat"
      ? "repeat_done"
      : kind === "fail" || kind === "failed" || kind === "failed_repeat"
        ? "repeat_fail"
        : `repeat_${kind}`;
  return `${prefix}_${templateId}_${dateStr}`;
}

function pickPreferredRecord(existing, candidate, deterministicId) {
  if (!existing) return candidate;
  const existingIsDet = existing.id === deterministicId;
  const candidateIsDet = candidate.id === deterministicId;
  if (candidateIsDet && !existingIsDet) return candidate;
  if (existingIsDet && !candidateIsDet) return existing;
  const existingTs = parseTimestampMs(
    existing.metadata?.updatedAt || existing.metadata?.completedAt || existing.metadata?.failedAt
  );
  const candidateTs = parseTimestampMs(
    candidate.metadata?.updatedAt || candidate.metadata?.completedAt || candidate.metadata?.failedAt
  );
  return candidateTs >= existingTs ? candidate : existing;
}

/**
 * Pre-indexes recurring blocks for O(1) lookup by `${templateId}:${dateStr}`.
 * Supports both deterministic IDs (`repeat_done_*`, `repeat_fail_*`) and legacy random-UUID records.
 */
export function indexRecurringBlocks(blocks) {
  const templates = [];
  const templateById = new Map();
  const completionByKey = new Map();
  const failureByKey = new Map();
  const instanceByKey = new Map();

  for (const b of blocks || []) {
    if (!b || b.deleted) continue;
    if (b.type === "recurring_template") {
      templates.push(b);
      templateById.set(b.id, b);
    } else if (b.type === "completed_repeat") {
      let templateId = b.content?.templateId;
      let dateStr = b.metadata?.completedDate;
      if ((!templateId || !dateStr) && typeof b.id === "string") {
        const match = b.id.match(/^repeat_done_(.+)_(\d{4}-\d{2}-\d{2})$/);
        if (match) {
          templateId = templateId || match[1];
          dateStr = dateStr || match[2];
        }
      }
      if (!templateId || !dateStr) continue;
      const key = repeatKey(templateId, dateStr);
      const detId = deterministicRepeatId("done", templateId, dateStr);
      completionByKey.set(key, pickPreferredRecord(completionByKey.get(key), b, detId));
    } else if (b.type === "failed_repeat") {
      let templateId = b.content?.templateId;
      let dateStr = b.metadata?.failedDate;
      if ((!templateId || !dateStr) && typeof b.id === "string") {
        const match = b.id.match(/^repeat_fail_(.+)_(\d{4}-\d{2}-\d{2})$/);
        if (match) {
          templateId = templateId || match[1];
          dateStr = dateStr || match[2];
        }
      }
      if (!templateId || !dateStr) continue;
      const key = repeatKey(templateId, dateStr);
      const detId = deterministicRepeatId("fail", templateId, dateStr);
      failureByKey.set(key, pickPreferredRecord(failureByKey.get(key), b, detId));
    } else if (b.type === "recurring_instance") {
      let templateId = b.content?.templateId;
      let dateStr = b.content?.dateStr;
      if ((!templateId || !dateStr) && typeof b.id === "string") {
        const match = b.id.match(/^instance_(.+)_(\d{4}-\d{2}-\d{2})$/);
        if (match) {
          templateId = templateId || match[1];
          dateStr = dateStr || match[2];
        }
      }
      if (!templateId || !dateStr) continue;
      const key = repeatKey(templateId, dateStr);
      instanceByKey.set(
        key,
        pickPreferredRecord(instanceByKey.get(key), b, `instance_${templateId}_${dateStr}`)
      );
    }
  }

  for (const [key, comp] of completionByKey.entries()) {
    const fail = failureByKey.get(key);
    if (!fail) continue;
    const compTs = parseTimestampMs(comp.metadata?.updatedAt || comp.metadata?.completedAt);
    const failTs = parseTimestampMs(fail.metadata?.updatedAt || fail.metadata?.failedAt);
    if (failTs > compTs) {
      completionByKey.delete(key);
    } else {
      failureByKey.delete(key);
    }
  }

  return {
    templates,
    templateById,
    completions: Array.from(completionByKey.values()),
    completionByKey,
    failures: Array.from(failureByKey.values()),
    failureByKey,
    instanceByKey
  };
}

/**
 * Checks if a repeating template is scheduled to occur on a given date.
 */
function isOccurringOnDate(template, dateStr) {
  const targetDate = parseLocalDate(dateStr);
  if (!targetDate) return false;

  const pausedRanges = Array.isArray(template.metadata?.pausedRanges)
    ? template.metadata.pausedRanges
    : null;
  let hasOpenPausedRange = false;

  if (pausedRanges && pausedRanges.length > 0) {
    for (const range of pausedRanges) {
      if (!range?.start) continue;
      const start = toDateInput(range.start);
      const end = range.end ? toDateInput(range.end) : null;
      if (!end) hasOpenPausedRange = true;
      if (dateStr > start && (!end || dateStr < end)) {
        return false;
      }
    }
  }

  if (template.metadata?.status === "paused" && !hasOpenPausedRange) {
    const pausedAt = toDateInput(template.metadata?.pausedAt || todayIso());
    if (dateStr > pausedAt) return false;
  }

  if (template.metadata?.status === "ended") {
    const statusEndStr = toDateInput(template.metadata?.endDate || todayIso());
    if (dateStr > statusEndStr) return false;
    if (!hasOpenPausedRange && template.metadata?.pausedAt) {
      const pausedAt = toDateInput(template.metadata.pausedAt);
      if (pausedAt && dateStr > pausedAt) return false;
    }
  }

  const rawStart = template.metadata?.startDate || template.metadata?.createdAt;
  const startStr = rawStart ? toDateInput(rawStart) : null;
  const startDate = startStr ? parseLocalDate(startStr) : null;
  if (!startDate || dateStr < startStr) return false;

  const endStr = template.metadata?.endDate ? toDateInput(template.metadata.endDate) : null;
  if (endStr && dateStr > endStr) return false;

  const recurrence = template.metadata?.recurrence || "none";
  if (recurrence === "daily") return true;

  if (recurrence === "weekdays") {
    const day = targetDate.getDay();
    return day >= 1 && day <= 5;
  }

  if (recurrence === "weekly") {
    return targetDate.getDay() === startDate.getDay();
  }

  if (recurrence === "monthly") {
    const targetDay = targetDate.getDate();
    const startDay = startDate.getDate();
    if (targetDay === startDay) return true;

    if (startDay > 28) {
      const nextDay = new Date(targetDate);
      nextDay.setDate(targetDate.getDate() + 1);
      if (nextDay.getMonth() !== targetDate.getMonth()) {
        return startDay > targetDay;
      }
    }
    return false;
  }

  if (recurrence === "custom") {
    const interval = Math.max(1, Number(template.metadata?.customInterval || 1));
    const unit = template.metadata?.customUnit || "days";

    if (unit === "days") {
      const diffDays = diffCalendarDays(targetDate, startDate);
      return diffDays >= 0 && diffDays % interval === 0;
    }

    if (unit === "weeks") {
      const diffDays = diffCalendarDays(targetDate, startDate);
      return diffDays >= 0 && diffDays % (interval * 7) === 0;
    }

    if (unit === "months") {
      const targetDay = targetDate.getDate();
      const startDay = startDate.getDate();
      let dayMatches = targetDay === startDay;

      if (!dayMatches && startDay > 28) {
        const nextDay = new Date(targetDate);
        nextDay.setDate(targetDate.getDate() + 1);
        if (nextDay.getMonth() !== targetDate.getMonth()) {
          dayMatches = startDay > targetDay;
        }
      }

      if (!dayMatches) return false;

      const diffMonths =
        (targetDate.getFullYear() - startDate.getFullYear()) * 12 +
        (targetDate.getMonth() - startDate.getMonth());
      return diffMonths >= 0 && diffMonths % interval === 0;
    }
  }

  return false;
}

function getInstanceSubtasks(template, dateStr, instanceByKey) {
  const instance = instanceByKey.get(repeatKey(template?.id, dateStr));
  return instance ? (instance.content?.subtasks || []) : (template?.content?.subtasks || []);
}

function buildVirtualTask(template, dateStr, overrides = {}) {
  const {
    isCompleted = false,
    completedAt = undefined,
    isFailed = false,
    failedAt = undefined,
    subtasks = template?.content?.subtasks || []
  } = overrides;

  return {
    id: `virtual_${template?.id}_${dateStr}`,
    isVirtual: true,
    templateId: template?.id,
    type: "task",
    content: {
      title: template?.content?.title || "Recurring Task",
      notes: template?.content?.notes || "",
      subtasks
    },
    metadata: {
      deadline:
        dateStr + (template?.metadata?.deadlineTime ? `T${template.metadata.deadlineTime}` : ""),
      completed: isCompleted,
      completedAt,
      failed: isFailed,
      failedAt,
      priority: template?.metadata?.priority || "medium",
      isRepeated: true
    }
  };
}

function buildCompletedVirtualTasks({ templateById, completions, instanceByKey }) {
  return completions.map((c) => {
    const templateId = c.content?.templateId;
    const template = templateById.get(templateId) || { id: templateId };
    const dateStr = c.metadata?.completedDate;
    return buildVirtualTask(template, dateStr, {
      isCompleted: true,
      completedAt: c.metadata?.completedAt,
      subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
    });
  });
}

function buildFailedVirtualTasks({ templateById, failures, instanceByKey }) {
  return failures.map((f) => {
    const templateId = f.content?.templateId;
    const template = templateById.get(templateId) || { id: templateId };
    const dateStr = f.metadata?.failedDate;
    return buildVirtualTask(template, dateStr, {
      isFailed: true,
      failedAt: f.metadata?.failedAt,
      subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
    });
  });
}

/**
 * Returns virtual task instances occurring on a specific date.
 */
export function getVirtualTasksForDate(dateStr, blocks, preIndexed = null) {
  const {
    templates,
    templateById,
    completions,
    completionByKey,
    failures,
    failureByKey,
    instanceByKey
  } = preIndexed || indexRecurringBlocks(blocks);

  const list = [];
  const seenVirtualIds = new Set();

  for (const template of templates) {
    const key = repeatKey(template.id, dateStr);
    const comp = completionByKey.get(key);
    const fail = failureByKey.get(key);
    if (isOccurringOnDate(template, dateStr) || !!comp || !!fail) {
      const vTask = buildVirtualTask(template, dateStr, {
        isCompleted: !!comp,
        completedAt: comp ? comp.metadata?.completedAt : undefined,
        isFailed: !!fail,
        failedAt: fail ? fail.metadata?.failedAt : undefined,
        subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
      });
      seenVirtualIds.add(vTask.id);
      list.push(vTask);
    }
  }

  for (const c of completions) {
    if (c.metadata?.completedDate !== dateStr) continue;
    const templateId = c.content?.templateId;
    if (!templateId) continue;
    const virtualId = `virtual_${templateId}_${dateStr}`;
    if (seenVirtualIds.has(virtualId)) continue;

    seenVirtualIds.add(virtualId);
    const template = templateById.get(templateId) || { id: templateId };
    list.push(
      buildVirtualTask(template, dateStr, {
        isCompleted: true,
        completedAt: c.metadata?.completedAt,
        subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
      })
    );
  }

  for (const f of failures) {
    if (f.metadata?.failedDate !== dateStr) continue;
    const templateId = f.content?.templateId;
    if (!templateId) continue;
    const virtualId = `virtual_${templateId}_${dateStr}`;
    if (seenVirtualIds.has(virtualId)) continue;

    seenVirtualIds.add(virtualId);
    const template = templateById.get(templateId) || { id: templateId };
    list.push(
      buildVirtualTask(template, dateStr, {
        isFailed: true,
        failedAt: f.metadata?.failedAt,
        subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
      })
    );
  }

  return list;
}

function collectUpcomingVirtualTasks(blocks, indexed) {
  const list = [];
  const baseDate = new Date();
  for (let i = 1; i <= 14; i++) {
    const date = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    const dateStr = toLocalDateString(date);
    const dayTasks = getVirtualTasksForDate(dateStr, blocks, indexed);
    for (const t of dayTasks) {
      if (!t.metadata.completed && !t.metadata.failed) {
        list.push(t);
      }
    }
  }
  return list;
}

function collectHistoryVirtualTasks(indexed, limitDays = 90, { includeSettled = true } = {}) {
  const list = [];
  const seenKeys = new Set();
  const {
    templates,
    templateById,
    completions,
    completionByKey,
    failures,
    failureByKey,
    instanceByKey
  } = indexed;

  const todayStr = todayIso();
  const scanEnd = parseLocalDate(todayStr);

  for (const template of templates) {
    const rawStart = template.metadata?.startDate || template.metadata?.createdAt;
    if (!rawStart) continue;

    let scanStart = parseLocalDate(toDateInput(rawStart));
    if (!scanStart) continue;
    if (typeof limitDays === "number" && limitDays > 0) {
      const cutoff = parseLocalDate(todayStr);
      cutoff.setDate(cutoff.getDate() - limitDays);
      if (cutoff > scanStart) scanStart = cutoff;
    }

    const capDate = parseLocalDate(resolveRecurringEndDate(template.metadata, todayStr));
    const effectiveScanEnd = capDate && capDate < scanEnd ? capDate : scanEnd;

    for (let d = new Date(scanStart); d <= effectiveScanEnd; d.setDate(d.getDate() + 1)) {
      const dateStr = toLocalDateString(d);
      const key = repeatKey(template.id, dateStr);
      const comp = completionByKey.get(key);
      const fail = failureByKey.get(key);

      if (!includeSettled && (comp || fail)) {
        seenKeys.add(key);
        continue;
      }

      if (isOccurringOnDate(template, dateStr) || !!comp || !!fail) {
        seenKeys.add(key);
        list.push(
          buildVirtualTask(template, dateStr, {
            isCompleted: !!comp,
            completedAt: comp ? comp.metadata?.completedAt : undefined,
            isFailed: !!fail,
            failedAt: fail ? fail.metadata?.failedAt : undefined,
            subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
          })
        );
      }
    }
  }

  if (!includeSettled) {
    return list;
  }

  for (const c of completions) {
    const templateId = c.content?.templateId;
    const dateStr = c.metadata?.completedDate;
    if (!dateStr) continue;
    const key = repeatKey(templateId, dateStr);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const template = templateById.get(templateId) || { id: templateId };
    list.push(
      buildVirtualTask(template, dateStr, {
        isCompleted: true,
        completedAt: c.metadata?.completedAt,
        subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
      })
    );
  }

  for (const f of failures) {
    const templateId = f.content?.templateId;
    const dateStr = f.metadata?.failedDate;
    if (!dateStr) continue;
    const key = repeatKey(templateId, dateStr);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const template = templateById.get(templateId) || { id: templateId };
    list.push(
      buildVirtualTask(template, dateStr, {
        isFailed: true,
        failedAt: f.metadata?.failedAt,
        subtasks: getInstanceSubtasks(template, dateStr, instanceByKey)
      })
    );
  }

  return list;
}

/**
 * Scans relevant dates based on the filter and returns all matching virtual tasks.
 */
export function getVirtualTasksForFilter(filter, blocks, preIndexed = null) {
  const todayStr = todayIso();
  const indexed = preIndexed || indexRecurringBlocks(blocks);

  if (filter === "today") {
    return getVirtualTasksForDate(todayStr, blocks, indexed);
  }

  if (filter === "overdue") {
    return collectHistoryVirtualTasks(indexed, 90, { includeSettled: false }).filter((t) =>
      isOverdue(t.metadata.deadline)
    );
  }

  if (filter === "upcoming") {
    return collectUpcomingVirtualTasks(blocks, indexed);
  }

  if (filter === "done") {
    return buildCompletedVirtualTasks(indexed);
  }

  if (filter === "failed") {
    return buildFailedVirtualTasks(indexed);
  }

  if (filter === "open") {
    return collectHistoryVirtualTasks(indexed, 90, { includeSettled: false });
  }

  if (filter === "high") {
    return collectHistoryVirtualTasks(indexed, 90, { includeSettled: false }).filter(
      (t) => t.metadata.priority === "high"
    );
  }

  if (filter === "all") {
    const open = collectHistoryVirtualTasks(indexed, 90, { includeSettled: false });
    const upcoming = collectUpcomingVirtualTasks(blocks, indexed);
    const done = buildCompletedVirtualTasks(indexed);
    const failed = buildFailedVirtualTasks(indexed);
    return [...open, ...upcoming, ...done, ...failed];
  }

  return [];
}

/**
 * Returns past and current virtual task occurrences for statistics and streak checking.
 */
export function getHistoryVirtualTasks(blocks, limitDays = 90, preIndexed = null) {
  const indexed = preIndexed || indexRecurringBlocks(blocks);
  return collectHistoryVirtualTasks(indexed, limitDays, { includeSettled: true });
}

function formatOrdinal(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return String(n ?? "");
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  const mod10 = num % 10;
  if (mod10 === 1) return `${num}st`;
  if (mod10 === 2) return `${num}nd`;
  if (mod10 === 3) return `${num}rd`;
  return `${num}th`;
}

export function getRecurrenceLabel(metadata) {
  const rec = metadata?.recurrence || "none";
  if (rec === "daily") return "Daily";
  if (rec === "weekdays") return "Weekdays (Mon-Fri)";
  if (rec === "weekly") {
    const start = metadata?.startDate ? parseLocalDate(toDateInput(metadata.startDate)) : null;
    const weekday =
      start && !Number.isNaN(start.getTime())
        ? start.toLocaleDateString(undefined, { weekday: "long" })
        : "";
    return `Weekly on ${weekday || "matching day"}`;
  }
  if (rec === "monthly") {
    const start = metadata?.startDate ? parseLocalDate(toDateInput(metadata.startDate)) : null;
    const dayOfMonth = start && !Number.isNaN(start.getTime()) ? start.getDate() : null;
    return dayOfMonth ? `Monthly on the ${formatOrdinal(dayOfMonth)}` : "Monthly on matching day";
  }
  if (rec === "custom") {
    const interval = Math.max(1, Number(metadata?.customInterval || 1));
    const rawUnit = metadata?.customUnit || "days";
    const singular = rawUnit.endsWith("s") ? rawUnit.slice(0, -1) : rawUnit;
    const plural = rawUnit.endsWith("s") ? rawUnit : `${rawUnit}s`;
    return `Every ${interval} ${interval === 1 ? singular : plural}`;
  }
  return "No repeat";
}
