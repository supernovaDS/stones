import { isOverdue, toDateInput, toLocalDateString, todayIso } from "./date";
import { parseTimestampMs } from "./helpers";

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LONG_WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];

export function normalizeDaysOfWeek(days) {
  if (!Array.isArray(days)) return null;
  const valid = [
    ...new Set(days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
  ].sort((a, b) => a - b);
  return valid.length > 0 ? valid : null;
}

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

function diffCalendarWeeks(targetDate, startDate) {
  const targetSun = Date.UTC(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate() - targetDate.getDay()
  );
  const startSun = Date.UTC(
    startDate.getFullYear(),
    startDate.getMonth(),
    startDate.getDate() - startDate.getDay()
  );
  return Math.round((targetSun - startSun) / (7 * 86_400_000));
}

function parseVirtualId(taskId) {
  if (!taskId || typeof taskId !== "string" || !taskId.startsWith("virtual_")) {
    return { isVirtual: false };
  }
  const cleaned = taskId.slice("virtual_".length);
  const lastUnderscore = cleaned.lastIndexOf("_");
  if (lastUnderscore === -1) return { isVirtual: false };
  const templateId = cleaned.slice(0, lastUnderscore);
  const dateStr = cleaned.slice(lastUnderscore + 1);
  if (!templateId || !dateStr) return { isVirtual: false };
  return { isVirtual: true, templateId, dateStr };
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

  const rescheduledByTargetDate = new Map();
  for (const inst of instanceByKey.values()) {
    let templateId = inst.content?.templateId;
    let originalDateStr = inst.content?.dateStr;
    if ((!templateId || !originalDateStr) && typeof inst.id === "string") {
      const match = inst.id.match(/^instance_(.+)_(\d{4}-\d{2}-\d{2})$/);
      if (match) {
        templateId = templateId || match[1];
        originalDateStr = originalDateStr || match[2];
      }
    }
    const rawTarget = inst.content?.rescheduledTo;
    const targetDate = rawTarget ? toDateInput(rawTarget) : null;
    if (templateId && originalDateStr && targetDate && targetDate !== originalDateStr) {
      if (!rescheduledByTargetDate.has(targetDate)) {
        rescheduledByTargetDate.set(targetDate, []);
      }
      rescheduledByTargetDate.get(targetDate).push({
        templateId,
        originalDateStr,
        instance: inst
      });
    }
  }

  return {
    templates,
    templateById,
    completions: Array.from(completionByKey.values()),
    completionByKey,
    failures: Array.from(failureByKey.values()),
    failureByKey,
    instanceByKey,
    rescheduledByTargetDate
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

  const skippedDates = Array.isArray(template.metadata?.skippedDates)
    ? template.metadata.skippedDates
    : null;
  if (skippedDates && skippedDates.includes(dateStr)) {
    return false;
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

  const daysOfWeek = normalizeDaysOfWeek(template.metadata?.daysOfWeek);

  if (recurrence === "weekly") {
    if (daysOfWeek) {
      return daysOfWeek.includes(targetDate.getDay());
    }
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
      const dayMatches = daysOfWeek
        ? daysOfWeek.includes(targetDate.getDay())
        : targetDate.getDay() === startDate.getDay();
      if (!dayMatches) return false;
      const diffWeeks = diffCalendarWeeks(targetDate, startDate);
      return diffWeeks >= 0 && diffWeeks % interval === 0;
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

function buildVirtualTask(template, dateStr, overrides = {}) {
  const {
    isCompleted = false,
    completedAt = undefined,
    isFailed = false,
    failedAt = undefined,
    subtasks = template?.content?.subtasks || [],
    title,
    notes,
    priority,
    deadline,
    rescheduledFrom,
    isRescheduled = false
  } = overrides;

  return {
    id: `virtual_${template?.id}_${dateStr}`,
    isVirtual: true,
    templateId: template?.id,
    type: "task",
    content: {
      title: title || template?.content?.title || "Recurring Task",
      notes: notes !== undefined ? notes : (template?.content?.notes || ""),
      subtasks
    },
    metadata: {
      deadline:
        deadline ||
        dateStr + (template?.metadata?.deadlineTime ? `T${template.metadata.deadlineTime}` : ""),
      completed: isCompleted,
      completedAt,
      failed: isFailed,
      failedAt,
      priority: priority || template?.metadata?.priority || "medium",
      isRepeated: true,
      isRescheduled: Boolean(isRescheduled),
      ...(rescheduledFrom ? { rescheduledFrom } : {})
    }
  };
}

function buildInstanceVirtualTask(template, originalDateStr, instanceByKey, overrides = {}) {
  const instance = instanceByKey.get(repeatKey(template?.id, originalDateStr));
  const subtasks = instance
    ? (instance.content?.subtasks || [])
    : (template?.content?.subtasks || []);
  const notes =
    typeof instance?.content?.notes === "string" ? instance.content.notes : overrides.notes;
  const rescheduledTo = instance?.content?.rescheduledTo;
  let deadline = overrides.deadline;
  let isRescheduled = Boolean(overrides.isRescheduled);
  let rescheduledFrom = overrides.rescheduledFrom;

  if (rescheduledTo) {
    const targetDate = toDateInput(rescheduledTo);
    if (targetDate && targetDate !== originalDateStr) {
      isRescheduled = true;
      rescheduledFrom = originalDateStr;
      deadline =
        rescheduledTo.length === 10 && template?.metadata?.deadlineTime
          ? `${rescheduledTo}T${template.metadata.deadlineTime}`
          : rescheduledTo;
    } else if (rescheduledTo.includes("T")) {
      deadline = rescheduledTo;
    }
  }

  return buildVirtualTask(template, originalDateStr, {
    ...overrides,
    subtasks,
    notes,
    deadline,
    isRescheduled,
    rescheduledFrom
  });
}

function buildCompletedVirtualTasks({ templateById, completions, instanceByKey }) {
  return completions.map((c) => {
    const templateId = c.content?.templateId;
    const template = templateById.get(templateId) || { id: templateId };
    const dateStr = c.metadata?.completedDate;
    return buildInstanceVirtualTask(template, dateStr, instanceByKey, {
      isCompleted: true,
      completedAt: c.metadata?.completedAt,
      title: c.content?.title,
      priority: c.metadata?.priority
    });
  });
}

function buildFailedVirtualTasks({ templateById, failures, instanceByKey }) {
  return failures.map((f) => {
    const templateId = f.content?.templateId;
    const template = templateById.get(templateId) || { id: templateId };
    const dateStr = f.metadata?.failedDate;
    return buildInstanceVirtualTask(template, dateStr, instanceByKey, {
      isFailed: true,
      failedAt: f.metadata?.failedAt,
      title: f.content?.title,
      priority: f.metadata?.priority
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
    instanceByKey,
    rescheduledByTargetDate
  } = preIndexed || indexRecurringBlocks(blocks);

  const list = [];
  const seenVirtualIds = new Set();

  for (const template of templates) {
    const key = repeatKey(template.id, dateStr);
    const inst = instanceByKey.get(key);
    const rescheduledTarget = inst?.content?.rescheduledTo
      ? toDateInput(inst.content.rescheduledTo)
      : null;
    if (rescheduledTarget && rescheduledTarget !== dateStr) {
      continue;
    }

    const comp = completionByKey.get(key);
    const fail = failureByKey.get(key);
    if (isOccurringOnDate(template, dateStr) || !!comp || !!fail) {
      const vTask = buildInstanceVirtualTask(template, dateStr, instanceByKey, {
        isCompleted: !!comp,
        completedAt: comp ? comp.metadata?.completedAt : undefined,
        isFailed: !!fail,
        failedAt: fail ? fail.metadata?.failedAt : undefined,
        title: comp?.content?.title || fail?.content?.title,
        priority: comp?.metadata?.priority || fail?.metadata?.priority
      });
      seenVirtualIds.add(vTask.id);
      list.push(vTask);
    }
  }

  const movedHere = rescheduledByTargetDate?.get(dateStr) || [];
  for (const { templateId, originalDateStr } of movedHere) {
    const virtualId = `virtual_${templateId}_${originalDateStr}`;
    if (seenVirtualIds.has(virtualId)) continue;
    const template = templateById.get(templateId);
    if (!template) continue;

    const key = repeatKey(templateId, originalDateStr);
    const comp = completionByKey.get(key);
    const fail = failureByKey.get(key);
    if (!comp && !fail && !isOccurringOnDate(template, originalDateStr)) {
      continue;
    }

    seenVirtualIds.add(virtualId);
    list.push(
      buildInstanceVirtualTask(template, originalDateStr, instanceByKey, {
        isCompleted: !!comp,
        completedAt: comp ? comp.metadata?.completedAt : undefined,
        isFailed: !!fail,
        failedAt: fail ? fail.metadata?.failedAt : undefined,
        title: comp?.content?.title || fail?.content?.title,
        priority: comp?.metadata?.priority || fail?.metadata?.priority
      })
    );
  }

  for (const c of completions) {
    if (c.metadata?.completedDate !== dateStr) continue;
    const templateId = c.content?.templateId;
    if (!templateId) continue;
    const virtualId = `virtual_${templateId}_${dateStr}`;
    if (seenVirtualIds.has(virtualId)) continue;

    const inst = instanceByKey.get(repeatKey(templateId, dateStr));
    const rescheduledTarget = inst?.content?.rescheduledTo
      ? toDateInput(inst.content.rescheduledTo)
      : null;
    if (rescheduledTarget && rescheduledTarget !== dateStr) continue;

    seenVirtualIds.add(virtualId);
    const template = templateById.get(templateId) || { id: templateId };
    list.push(
      buildInstanceVirtualTask(template, dateStr, instanceByKey, {
        isCompleted: true,
        completedAt: c.metadata?.completedAt,
        title: c.content?.title,
        priority: c.metadata?.priority
      })
    );
  }

  for (const f of failures) {
    if (f.metadata?.failedDate !== dateStr) continue;
    const templateId = f.content?.templateId;
    if (!templateId) continue;
    const virtualId = `virtual_${templateId}_${dateStr}`;
    if (seenVirtualIds.has(virtualId)) continue;

    const inst = instanceByKey.get(repeatKey(templateId, dateStr));
    const rescheduledTarget = inst?.content?.rescheduledTo
      ? toDateInput(inst.content.rescheduledTo)
      : null;
    if (rescheduledTarget && rescheduledTarget !== dateStr) continue;

    seenVirtualIds.add(virtualId);
    const template = templateById.get(templateId) || { id: templateId };
    list.push(
      buildInstanceVirtualTask(template, dateStr, instanceByKey, {
        isFailed: true,
        failedAt: f.metadata?.failedAt,
        title: f.content?.title,
        priority: f.metadata?.priority
      })
    );
  }

  return list;
}

export function getVirtualTaskById(virtualTaskId, blocks, preIndexed = null) {
  const parsed = parseVirtualId(virtualTaskId);
  if (!parsed.isVirtual) return null;
  const indexed = preIndexed || indexRecurringBlocks(blocks);
  const inst = indexed.instanceByKey.get(repeatKey(parsed.templateId, parsed.dateStr));
  const targetDate = inst?.content?.rescheduledTo
    ? toDateInput(inst.content.rescheduledTo)
    : parsed.dateStr;
  const dateToCheck = targetDate || parsed.dateStr;
  return (
    getVirtualTasksForDate(dateToCheck, blocks, indexed).find((t) => t.id === virtualTaskId) ||
    null
  );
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
    instanceByKey,
    rescheduledByTargetDate
  } = indexed;

  const todayStr = todayIso();
  const scanEnd = parseLocalDate(todayStr);
  const cutoffStr = (() => {
    if (typeof limitDays !== "number" || limitDays <= 0) return null;
    const cutoff = parseLocalDate(todayStr);
    cutoff.setDate(cutoff.getDate() - limitDays);
    return toLocalDateString(cutoff);
  })();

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
      const inst = instanceByKey.get(key);
      const rescheduledTarget = inst?.content?.rescheduledTo
        ? toDateInput(inst.content.rescheduledTo)
        : null;
      if (rescheduledTarget && rescheduledTarget !== dateStr) {
        continue;
      }

      const comp = completionByKey.get(key);
      const fail = failureByKey.get(key);

      if (!includeSettled && (comp || fail)) {
        seenKeys.add(key);
        continue;
      }

      if (isOccurringOnDate(template, dateStr) || !!comp || !!fail) {
        seenKeys.add(key);
        list.push(
          buildInstanceVirtualTask(template, dateStr, instanceByKey, {
            isCompleted: !!comp,
            completedAt: comp ? comp.metadata?.completedAt : undefined,
            isFailed: !!fail,
            failedAt: fail ? fail.metadata?.failedAt : undefined,
            title: comp?.content?.title || fail?.content?.title,
            priority: comp?.metadata?.priority || fail?.metadata?.priority
          })
        );
      }
    }
  }

  if (rescheduledByTargetDate) {
    for (const [targetDate, entries] of rescheduledByTargetDate.entries()) {
      if (targetDate > todayStr) continue;
      if (cutoffStr && targetDate < cutoffStr) continue;
      for (const { templateId, originalDateStr } of entries) {
        const key = repeatKey(templateId, originalDateStr);
        if (seenKeys.has(key)) continue;
        const template = templateById.get(templateId);
        if (!template) continue;
        const comp = completionByKey.get(key);
        const fail = failureByKey.get(key);
        if (!includeSettled && (comp || fail)) {
          seenKeys.add(key);
          continue;
        }
        if (isOccurringOnDate(template, originalDateStr) || !!comp || !!fail) {
          seenKeys.add(key);
          list.push(
            buildInstanceVirtualTask(template, originalDateStr, instanceByKey, {
              isCompleted: !!comp,
              completedAt: comp ? comp.metadata?.completedAt : undefined,
              isFailed: !!fail,
              failedAt: fail ? fail.metadata?.failedAt : undefined,
              title: comp?.content?.title || fail?.content?.title,
              priority: comp?.metadata?.priority || fail?.metadata?.priority
            })
          );
        }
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
      buildInstanceVirtualTask(template, dateStr, instanceByKey, {
        isCompleted: true,
        completedAt: c.metadata?.completedAt,
        title: c.content?.title,
        priority: c.metadata?.priority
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
      buildInstanceVirtualTask(template, dateStr, instanceByKey, {
        isFailed: true,
        failedAt: f.metadata?.failedAt,
        title: f.content?.title,
        priority: f.metadata?.priority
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

export function getNextOccurrences(metadata, count = 3, fromDateStr = todayIso()) {
  const cleanFrom = toDateInput(fromDateStr) || todayIso();
  const rawStart = metadata?.startDate ? toDateInput(metadata.startDate) : null;
  const startStr = rawStart && rawStart > cleanFrom ? rawStart : cleanFrom;
  const startDate = parseLocalDate(startStr);
  if (!startDate) return [];

  const endStr = metadata?.endDate ? toDateInput(metadata.endDate) : null;
  const syntheticTemplate = { id: "_preview", metadata: metadata || {} };
  const results = [];

  for (let i = 0; i < 400 && results.length < count; i++) {
    const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
    const dateStr = toLocalDateString(d);
    if (endStr && dateStr > endStr) break;
    if (isOccurringOnDate(syntheticTemplate, dateStr)) {
      results.push(dateStr);
    }
  }

  return results;
}

export function getTemplateStats(template, blocks, preIndexed = null) {
  const indexed = preIndexed || indexRecurringBlocks(blocks);
  const { completions, failures, completionByKey, failureByKey } = indexed;

  const tplCompletions = completions.filter((c) => c.content?.templateId === template.id);
  const tplFailures = failures.filter((f) => f.content?.templateId === template.id);
  const completedCount = tplCompletions.length;
  const failedCount = tplFailures.length;

  const todayStr = todayIso();
  const todayDate = parseLocalDate(todayStr);
  const rawStart = template.metadata?.startDate || template.metadata?.createdAt;
  const startStr = rawStart ? toDateInput(rawStart) : todayStr;
  const startDate = parseLocalDate(startStr) || todayDate;

  const effectiveEndStr = resolveRecurringEndDate(template.metadata, todayStr);
  const effectiveEndDate = parseLocalDate(effectiveEndStr) || todayDate;

  // Current streak: walk backward up to 365 days across scheduled occurrences
  let currentStreak = 0;
  const streakStart = new Date(todayDate);
  streakStart.setDate(streakStart.getDate() - 365);
  const streakFloor = startDate > streakStart ? startDate : streakStart;
  const streakCeil = effectiveEndDate < todayDate ? effectiveEndDate : todayDate;

  for (let d = new Date(streakCeil); d >= streakFloor; d.setDate(d.getDate() - 1)) {
    const dateStr = toLocalDateString(d);
    const key = repeatKey(template.id, dateStr);
    const comp = completionByKey.get(key);
    const fail = failureByKey.get(key);

    if (fail) break;
    if (comp) {
      currentStreak += 1;
      continue;
    }

    if (isOccurringOnDate(template, dateStr)) {
      if (dateStr === todayStr) {
        // Today isn't over yet; don't break streak on an unsettled today occurrence
        continue;
      }
      break;
    }
  }

  // Total due within 90-day lookback + any settled completions/failures outside that window
  const windowStart = new Date(todayDate);
  windowStart.setDate(windowStart.getDate() - 90);
  const dueFloor = startDate > windowStart ? startDate : windowStart;
  const windowStartStr = toLocalDateString(dueFloor);
  const windowEndStr = toLocalDateString(streakCeil);

  let totalDue = 0;
  for (let d = new Date(dueFloor); d <= streakCeil; d.setDate(d.getDate() + 1)) {
    const dateStr = toLocalDateString(d);
    const key = repeatKey(template.id, dateStr);
    if (isOccurringOnDate(template, dateStr) || completionByKey.has(key) || failureByKey.has(key)) {
      totalDue += 1;
    }
  }

  for (const c of tplCompletions) {
    const dateStr = c.metadata?.completedDate;
    if (dateStr && (dateStr < windowStartStr || dateStr > windowEndStr)) {
      totalDue += 1;
    }
  }
  for (const f of tplFailures) {
    const dateStr = f.metadata?.failedDate;
    if (dateStr && (dateStr < windowStartStr || dateStr > windowEndStr)) {
      totalDue += 1;
    }
  }

  const completionRate =
    totalDue > 0 ? Math.min(100, Math.round((completedCount / totalDue) * 100)) : 0;
  const status = template.metadata?.status || "active";
  const nextOccurrence =
    status === "active" && !template.metadata?.isArchived
      ? (getNextOccurrences(template.metadata, 1, todayStr)[0] || null)
      : null;

  return {
    completedCount,
    failedCount,
    totalDue,
    completionRate,
    currentStreak,
    nextOccurrence
  };
}

export function getRecurrenceLabel(metadata) {
  const rec = metadata?.recurrence || "none";
  if (rec === "daily") return "Daily";
  if (rec === "weekdays") return "Weekdays (Mon-Fri)";
  const daysOfWeek = normalizeDaysOfWeek(metadata?.daysOfWeek);

  if (rec === "weekly") {
    if (daysOfWeek) {
      if (daysOfWeek.length === 1) {
        return `Weekly on ${LONG_WEEKDAYS[daysOfWeek[0]]}`;
      }
      return `Weekly on ${daysOfWeek.map((d) => SHORT_WEEKDAYS[d]).join(", ")}`;
    }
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
    const base = `Every ${interval} ${interval === 1 ? singular : plural}`;
    if (rawUnit === "weeks" && daysOfWeek) {
      return `${base} (${daysOfWeek.map((d) => SHORT_WEEKDAYS[d]).join(", ")})`;
    }
    return base;
  }
  return "No repeat";
}
