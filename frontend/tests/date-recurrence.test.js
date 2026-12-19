import { describe, expect, it } from "vitest";
import {
  formatShortDate,
  formatTime,
  isOverdue,
  toDateInput,
  toInputDate,
  toLocalDateFromIso,
  toLocalDateString,
  toTimeInput,
  todayIso
} from "../src/utils/date";
import { addDaysIso, getCalendarDays, getWeekDays, parseLocalIsoDate } from "../src/utils/helpers";
import {
  deterministicRepeatId,
  finalizePausedRangesForEnd,
  getEffectivePauseDate,
  getHistoryVirtualTasks,
  getNextOccurrences,
  getRecurrenceLabel,
  getTemplateStats,
  getVirtualTaskById,
  getVirtualTasksForDate,
  getVirtualTasksForFilter,
  indexRecurringBlocks,
  resolveRecurringEndDate
} from "../src/utils/recurrence";

const pad = (n) => String(n).padStart(2, "0");

describe("Date utilities timezone-offset handling (Finding #27)", () => {
  it("converts Z and explicit ±HH:MM timestamps to local date/time strings instead of slicing", () => {
    const isoInputs = [
      "2026-06-15T23:30:00.000Z",
      "2026-06-15T23:30:00+05:30",
      "2026-06-15T01:30:00-08:00"
    ];

    for (const iso of isoInputs) {
      const parsed = new Date(iso);
      const expectedDate = `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
      const expectedDateTime = `${expectedDate}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;

      expect(toDateInput(iso)).toBe(expectedDate);
      expect(toInputDate(iso)).toBe(expectedDateTime);
      expect(toLocalDateFromIso(iso)).toBe(expectedDate);
      expect(formatShortDate(iso)).toBeTruthy();
    }
  });

  it("handles naive YYYY-MM-DD and YYYY-MM-DDTHH:mm values without timezone shifting", () => {
    expect(toDateInput("2026-07-04")).toBe("2026-07-04");
    expect(toInputDate("2026-07-04")).toBe("2026-07-04T12:00");
    expect(toInputDate("2026-07-04T09:15")).toBe("2026-07-04T09:15");
    expect(toLocalDateFromIso("2026-07-04")).toBe("2026-07-04");
    expect(isOverdue("2000-01-01T00:00:00Z")).toBe(true);
    expect(isOverdue("2099-01-01T00:00:00Z")).toBe(false);
  });

  it("handles Date instances and invalid non-string inputs safely, and extracts explicit times only", () => {
    const sampleDate = new Date(2026, 4, 10, 9, 5);
    expect(toDateInput(sampleDate)).toBe("2026-05-10");
    expect(toInputDate(sampleDate)).toBe("2026-05-10T09:05");
    expect(toTimeInput(sampleDate)).toBe("09:05");
    expect(toLocalDateFromIso(sampleDate)).toBe("2026-05-10");
    expect(isOverdue(new Date(2000, 0, 1))).toBe(true);
    expect(isOverdue(new Date(2099, 0, 1))).toBe(false);

    for (const invalid of [null, undefined, 123, {}, new Date("invalid")]) {
      expect(() => toDateInput(invalid)).not.toThrow();
      expect(() => toInputDate(invalid)).not.toThrow();
      expect(() => toTimeInput(invalid)).not.toThrow();
      expect(() => formatTime(invalid)).not.toThrow();
      expect(() => toLocalDateFromIso(invalid)).not.toThrow();
      expect(() => isOverdue(invalid)).not.toThrow();
      expect(toDateInput(invalid)).toBe("");
      expect(toInputDate(invalid)).toBe("");
      expect(toTimeInput(invalid)).toBe("");
      expect(formatTime(invalid)).toBe("");
      expect(toLocalDateFromIso(invalid)).toBe("");
      expect(isOverdue(invalid)).toBe(false);
    }

    expect(toTimeInput("2026-05-10")).toBe("");
    expect(formatTime("2026-05-10")).toBe("");
    expect(toTimeInput("2026-05-10T14:30")).toBe("14:30");
    expect(formatTime("2026-05-10T14:30")).toMatch(/\d/);
  });

  it("computes exact calendar row counts in getCalendarDays without phantom rows", () => {
    const feb2026 = getCalendarDays(new Date(2026, 1, 1));
    expect(feb2026).toHaveLength(28);
    expect(toLocalDateString(feb2026[0])).toBe("2026-02-01");
    expect(toLocalDateString(feb2026[27])).toBe("2026-02-28");
    expect(getCalendarDays(new Date(2026, 1, 1), true)).toHaveLength(42);

    expect(getCalendarDays(new Date(2026, 5, 1))).toHaveLength(35);
    expect(getCalendarDays(new Date(2026, 4, 1))).toHaveLength(42);
  });

  it("parses ISO dates, shifts days across month/year/leap boundaries, and builds 7-day Sunday-Saturday weeks", () => {
    expect(parseLocalIsoDate("2026-02-29")).toBeNull();
    expect(parseLocalIsoDate("2024-02-29")).not.toBeNull();
    expect(parseLocalIsoDate("invalid")).toBeNull();

    expect(addDaysIso("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDaysIso("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2026-01-01", -1)).toBe("2025-12-31");

    // 2026-12-19 is Saturday -> week is Dec 13 (Sun) .. Dec 19 (Sat)
    const weekDec = getWeekDays("2026-12-19").map(toLocalDateString);
    expect(weekDec).toHaveLength(7);
    expect(weekDec[0]).toBe("2026-12-13");
    expect(weekDec[6]).toBe("2026-12-19");

    // 2026-12-01 is Tuesday -> crosses November boundary: Nov 29 .. Dec 5
    const weekCross = getWeekDays("2026-12-01").map(toLocalDateString);
    expect(weekCross[0]).toBe("2026-11-29");
    expect(weekCross[6]).toBe("2026-12-05");
  });
});

describe("Recurrence engine (Findings #17, #20, #30, #33)", () => {
  it("generates deterministic repeat IDs for completions and failures", () => {
    expect(deterministicRepeatId("completed", "tpl_1", "2026-05-01")).toBe(
      "repeat_done_tpl_1_2026-05-01"
    );
    expect(deterministicRepeatId("failed", "tpl_1", "2026-05-01")).toBe(
      "repeat_fail_tpl_1_2026-05-01"
    );
  });

  it("indexes deterministic and legacy random-UUID completion/failure records and prefers deterministic records", () => {
    const template = {
      id: "tpl_legacy",
      type: "recurring_template",
      content: { title: "Hydrate", subtasks: [] },
      metadata: {
        status: "active",
        recurrence: "daily",
        startDate: "2026-04-01",
        createdAt: "2026-04-01T00:00:00.000Z"
      }
    };
    const legacyDone = {
      id: "completed_repeat_random_uuid_1",
      type: "completed_repeat",
      content: { templateId: "tpl_legacy" },
      metadata: {
        completedDate: "2026-04-02",
        completedAt: "2026-04-02T10:00:00.000Z",
        updatedAt: "2026-04-02T10:00:00.000Z"
      }
    };
    const detDone = {
      id: deterministicRepeatId("done", "tpl_legacy", "2026-04-03"),
      type: "completed_repeat",
      content: { templateId: "tpl_legacy" },
      metadata: {
        completedDate: "2026-04-03",
        completedAt: "2026-04-03T10:00:00.000Z"
      }
    };
    const legacyFail = {
      id: "failed_repeat_random_uuid_2",
      type: "failed_repeat",
      content: { templateId: "tpl_legacy" },
      metadata: {
        failedDate: "2026-04-04",
        failedAt: "2026-04-04T10:00:00.000Z"
      }
    };

    const indexed = indexRecurringBlocks([template, legacyDone, detDone, legacyFail]);
    expect(indexed.completions).toHaveLength(2);
    expect(indexed.failures).toHaveLength(1);

    const day2 = getVirtualTasksForDate("2026-04-02", [template, legacyDone], indexed);
    expect(day2[0].metadata.completed).toBe(true);

    const day3 = getVirtualTasksForDate("2026-04-03", [template, detDone], indexed);
    expect(day3[0].metadata.completed).toBe(true);

    const day4 = getVirtualTasksForDate("2026-04-04", [template, legacyFail], indexed);
    expect(day4[0].metadata.failed).toBe(true);
  });

  it("supports pausedRanges bounds (dateStr > start && dateStr < end) and legacy pausedAt fallback", () => {
    const pausedTemplate = {
      id: "tpl_paused_ranges",
      type: "recurring_template",
      content: { title: "Run", subtasks: [] },
      metadata: {
        status: "active",
        recurrence: "daily",
        startDate: "2026-04-01",
        pausedRanges: [{ start: "2026-04-03", end: "2026-04-06" }]
      }
    };

    expect(getVirtualTasksForDate("2026-04-03", [pausedTemplate])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-04-04", [pausedTemplate])).toHaveLength(0);
    expect(getVirtualTasksForDate("2026-04-05", [pausedTemplate])).toHaveLength(0);
    // Resume day (end date) is active
    expect(getVirtualTasksForDate("2026-04-06", [pausedTemplate])).toHaveLength(1);

    const legacyPaused = {
      id: "tpl_legacy_paused",
      type: "recurring_template",
      content: { title: "Legacy", subtasks: [] },
      metadata: {
        status: "paused",
        pausedAt: "2026-04-02",
        recurrence: "daily",
        startDate: "2026-04-01"
      }
    };
    expect(getVirtualTasksForDate("2026-04-02", [legacyPaused])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-04-03", [legacyPaused])).toHaveLength(0);
  });

  it("bounds getHistoryVirtualTasks to 90 days by default and computes filter 'all' with preIndexed reuse", () => {
    const oldStart = new Date();
    oldStart.setDate(oldStart.getDate() - 180);
    const oldStartStr = toLocalDateString(oldStart);

    const template = {
      id: "tpl_long",
      type: "recurring_template",
      content: { title: "Stretch", subtasks: [] },
      metadata: {
        status: "active",
        priority: "high",
        recurrence: "daily",
        startDate: oldStartStr,
        createdAt: oldStart.toISOString()
      }
    };

    const indexed = indexRecurringBlocks([template]);
    const historyDefault = getHistoryVirtualTasks([template], undefined, indexed);
    // 90 days back + today = 91 occurrences
    expect(historyDefault.length).toBe(91);

    const todayStr = todayIso();
    const doneToday = {
      id: deterministicRepeatId("done", "tpl_long", todayStr),
      type: "completed_repeat",
      content: { templateId: "tpl_long" },
      metadata: {
        completedDate: todayStr,
        completedAt: new Date().toISOString()
      }
    };

    const allTasks = getVirtualTasksForFilter("all", [template, doneToday]);
    expect(allTasks.some((t) => t.metadata.completed)).toBe(true);
    expect(allTasks.some((t) => !t.metadata.completed)).toBe(true);
  });

  it("formats singular/plural custom intervals and monthly ordinals cleanly in getRecurrenceLabel", () => {
    expect(getRecurrenceLabel({ recurrence: "custom", customInterval: 1, customUnit: "days" })).toBe(
      "Every 1 day"
    );
    expect(getRecurrenceLabel({ recurrence: "custom", customInterval: 3, customUnit: "weeks" })).toBe(
      "Every 3 weeks"
    );
    expect(getRecurrenceLabel({ recurrence: "monthly", startDate: "2026-05-01" })).toBe(
      "Monthly on the 1st"
    );
    expect(getRecurrenceLabel({ recurrence: "monthly", startDate: "2026-05-02" })).toBe(
      "Monthly on the 2nd"
    );
    expect(getRecurrenceLabel({ recurrence: "monthly", startDate: "2026-05-03" })).toBe(
      "Monthly on the 3rd"
    );
    expect(getRecurrenceLabel({ recurrence: "monthly", startDate: "2026-05-11" })).toBe(
      "Monthly on the 11th"
    );
    expect(getRecurrenceLabel({ recurrence: "monthly", startDate: "2026-05-21" })).toBe(
      "Monthly on the 21st"
    );
  });

  it("resolves effective pause/end dates and suppresses post-pause dates on legacy ended records", () => {
    expect(
      getEffectivePauseDate({
        status: "paused",
        pausedAt: "2026-04-02",
        pausedRanges: [{ start: "2026-04-03" }]
      })
    ).toBe("2026-04-03");
    expect(getEffectivePauseDate({ status: "paused", pausedAt: "2026-04-02" })).toBe("2026-04-02");
    expect(
      getEffectivePauseDate({
        status: "active",
        pausedRanges: [{ start: "2026-04-01", end: "2026-04-03" }]
      })
    ).toBeNull();

    expect(
      resolveRecurringEndDate(
        { status: "paused", pausedRanges: [{ start: "2026-04-05" }], endDate: "2026-04-20" },
        "2026-04-12"
      )
    ).toBe("2026-04-05");
    expect(
      resolveRecurringEndDate(
        { status: "paused", pausedRanges: [{ start: "2026-04-05" }], endDate: "2026-04-02" },
        "2026-04-12"
      )
    ).toBe("2026-04-02");
    expect(
      resolveRecurringEndDate(
        { status: "active", pausedRanges: [{ start: "2026-04-01", end: "2026-04-04" }] },
        "2026-04-12"
      )
    ).toBe("2026-04-12");

    expect(finalizePausedRangesForEnd([{ start: "2026-04-05" }])).toBeUndefined();
    expect(
      finalizePausedRangesForEnd([
        { start: "2026-04-01", end: "2026-04-03" },
        { start: "2026-04-05" }
      ])
    ).toEqual([{ start: "2026-04-01", end: "2026-04-03" }]);

    const legacyEndedWithPause = {
      id: "tpl_legacy_ended_pause",
      type: "recurring_template",
      content: { title: "Legacy Ended", subtasks: [] },
      metadata: {
        status: "ended",
        pausedAt: "2026-04-03",
        endDate: "2026-04-10",
        recurrence: "daily",
        startDate: "2026-04-01"
      }
    };
    expect(getVirtualTasksForDate("2026-04-03", [legacyEndedWithPause])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-04-04", [legacyEndedWithPause])).toHaveLength(0);
    expect(getVirtualTasksForDate("2026-04-10", [legacyEndedWithPause])).toHaveLength(0);
  });

  it("reconciles conflicting completed_repeat and failed_repeat by timestamp, supports early future completions in history, handles DST intervals, and rejects malformed dates", () => {
    const template = {
      id: "tpl_conflict",
      type: "recurring_template",
      content: { title: "Conflict Check", subtasks: [] },
      metadata: {
        status: "active",
        recurrence: "custom",
        customInterval: 2,
        customUnit: "days",
        startDate: "2026-03-01"
      }
    };
    const comp = {
      id: deterministicRepeatId("done", "tpl_conflict", "2026-03-09"),
      type: "completed_repeat",
      content: { templateId: "tpl_conflict" },
      metadata: {
        completedDate: "2026-03-09",
        completedAt: "2026-03-09T10:00:00.000Z",
        updatedAt: "2026-03-09T10:00:00.000Z"
      }
    };
    const newerFail = {
      id: deterministicRepeatId("fail", "tpl_conflict", "2026-03-09"),
      type: "failed_repeat",
      content: { templateId: "tpl_conflict" },
      metadata: {
        failedDate: "2026-03-09",
        failedAt: "2026-03-09T12:00:00.000Z",
        updatedAt: "2026-03-09T12:00:00.000Z"
      }
    };

    const indexed = indexRecurringBlocks([template, comp, newerFail]);
    expect(indexed.completions).toHaveLength(0);
    expect(indexed.failures).toHaveLength(1);

    const dayTasks = getVirtualTasksForDate("2026-03-09", [template, comp, newerFail], indexed);
    expect(dayTasks).toHaveLength(1);
    expect(dayTasks[0].metadata.failed).toBe(true);
    expect(dayTasks[0].metadata.completed).toBe(false);

    const allFilter = getVirtualTasksForFilter("all", [template, comp, newerFail], indexed);
    const ids = allFilter.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);

    // DST boundary (March & November) custom 2-day and 2-week intervals remain exact calendar days
    const weeklyDst = {
      id: "tpl_dst_weeks",
      type: "recurring_template",
      content: { title: "DST Weeks", subtasks: [] },
      metadata: { status: "active", recurrence: "custom", customInterval: 2, customUnit: "weeks", startDate: "2026-03-01" }
    };
    expect(getVirtualTasksForDate("2026-03-15", [weeklyDst])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-03-22", [weeklyDst])).toHaveLength(0);
    expect(getVirtualTasksForDate("2026-03-29", [weeklyDst])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-11-08", [weeklyDst])).toHaveLength(1);

    // Early future completion appears in getHistoryVirtualTasks
    const futureDate = "2099-05-01";
    const futureDone = {
      id: deterministicRepeatId("done", "tpl_conflict", futureDate),
      type: "completed_repeat",
      content: { templateId: "tpl_conflict" },
      metadata: { completedDate: futureDate, completedAt: "2026-06-01T10:00:00.000Z" }
    };
    const historyWithFuture = getHistoryVirtualTasks([template, futureDone]);
    expect(historyWithFuture.some((t) => t.id === `virtual_tpl_conflict_${futureDate}` && t.metadata.completed)).toBe(true);

    // Malformed dates do not crash
    expect(getVirtualTasksForDate("not-a-date", [template])).toEqual([]);
    expect(getVirtualTasksForDate("2026-02-30", [template])).toEqual([]);
  });

  it("supports multi-day weekly & custom-weeks daysOfWeek, skippedDates, rescheduledTo, stats, preview, and completion snapshots", () => {
    // 1. Multi-day weekly (Mon/Wed/Fri) & custom every-2-weeks (Mon/Wed/Fri)
    const mwfTemplate = {
      id: "tpl_mwf",
      type: "recurring_template",
      content: { title: "Gym", subtasks: [] },
      metadata: {
        status: "active",
        recurrence: "weekly",
        daysOfWeek: [1, 3, 5],
        startDate: "2026-06-01" // Monday
      }
    };
    expect(getRecurrenceLabel(mwfTemplate.metadata)).toBe("Weekly on Mon, Wed, Fri");
    expect(getRecurrenceLabel({ recurrence: "weekly", daysOfWeek: [1] })).toBe("Weekly on Monday");
    expect(
      getRecurrenceLabel({ recurrence: "custom", customInterval: 2, customUnit: "weeks", daysOfWeek: [1, 5] })
    ).toBe("Every 2 weeks (Mon, Fri)");

    // Mon/Wed/Fri in first week active; Tue/Thu/Sat/Sun inactive
    expect(getVirtualTasksForDate("2026-06-01", [mwfTemplate])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-06-02", [mwfTemplate])).toHaveLength(0);
    expect(getVirtualTasksForDate("2026-06-03", [mwfTemplate])).toHaveLength(1);
    expect(getVirtualTasksForDate("2026-06-05", [mwfTemplate])).toHaveLength(1);

    const biweeklyMwf = {
      id: "tpl_biweekly_mwf",
      type: "recurring_template",
      content: { title: "Biweekly Sync", subtasks: [] },
      metadata: {
        status: "active",
        recurrence: "custom",
        customInterval: 2,
        customUnit: "weeks",
        daysOfWeek: [1, 3, 5],
        startDate: "2026-06-03" // Wednesday of week 0
      }
    };
    expect(getVirtualTasksForDate("2026-06-05", [biweeklyMwf])).toHaveLength(1); // Fri week 0
    expect(getVirtualTasksForDate("2026-06-08", [biweeklyMwf])).toHaveLength(0); // Mon week 1
    expect(getVirtualTasksForDate("2026-06-15", [biweeklyMwf])).toHaveLength(1); // Mon week 2

    // 2. Preview next occurrences
    expect(getNextOccurrences(mwfTemplate.metadata, 3, "2026-06-01")).toEqual([
      "2026-06-01",
      "2026-06-03",
      "2026-06-05"
    ]);
    expect(
      getNextOccurrences({ ...mwfTemplate.metadata, endDate: "2026-06-03" }, 3, "2026-06-01")
    ).toEqual(["2026-06-01", "2026-06-03"]);

    // 3. skippedDates & rescheduledTo & getVirtualTaskById
    const skippedAndRescheduled = {
      ...mwfTemplate,
      metadata: {
        ...mwfTemplate.metadata,
        skippedDates: ["2026-06-03"]
      }
    };
    const reschedInstance = {
      id: "instance_tpl_mwf_2026-06-05",
      type: "recurring_instance",
      content: {
        templateId: "tpl_mwf",
        dateStr: "2026-06-05",
        rescheduledTo: "2026-06-06T16:00",
        notes: "Moved to Saturday"
      },
      metadata: {}
    };
    const blocks = [skippedAndRescheduled, reschedInstance];
    expect(getVirtualTasksForDate("2026-06-03", blocks)).toHaveLength(0);
    expect(getVirtualTasksForDate("2026-06-05", blocks)).toHaveLength(0);
    const satTasks = getVirtualTasksForDate("2026-06-06", blocks);
    expect(satTasks).toHaveLength(1);
    expect(satTasks[0].id).toBe("virtual_tpl_mwf_2026-06-05");
    expect(satTasks[0].metadata.isRescheduled).toBe(true);
    expect(satTasks[0].metadata.rescheduledFrom).toBe("2026-06-05");
    expect(satTasks[0].metadata.deadline).toBe("2026-06-06T16:00");
    expect(satTasks[0].content.notes).toBe("Moved to Saturday");
    expect(getVirtualTaskById("virtual_tpl_mwf_2026-06-05", blocks)?.metadata?.deadline).toBe(
      "2026-06-06T16:00"
    );

    // 4. Snapshotted title & priority preserved on settled completion even if template renamed
    const renamedTemplate = {
      ...mwfTemplate,
      content: { title: "New Gym Name", subtasks: [] },
      metadata: { ...mwfTemplate.metadata, priority: "low" }
    };
    const oldComp = {
      id: deterministicRepeatId("done", "tpl_mwf", "2026-06-01"),
      type: "completed_repeat",
      content: { templateId: "tpl_mwf", title: "Old Gym Name" },
      metadata: {
        completedDate: "2026-06-01",
        completedAt: "2026-06-01T10:00:00.000Z",
        priority: "high"
      }
    };
    const doneList = getVirtualTasksForFilter("done", [renamedTemplate, oldComp]);
    expect(doneList[0].content.title).toBe("Old Gym Name");
    expect(doneList[0].metadata.priority).toBe("high");

    // 5. getTemplateStats schedule-aware streak (ignores skipped days and unsettled today)
    const today = todayIso();
    const dAgo = (n) => {
      const dt = new Date();
      dt.setDate(dt.getDate() - n);
      return toLocalDateString(dt);
    };
    const streakTpl = {
      id: "tpl_streak",
      type: "recurring_template",
      content: { title: "Meditate", subtasks: [] },
      metadata: {
        status: "active",
        recurrence: "daily",
        startDate: dAgo(3),
        skippedDates: [dAgo(2)]
      }
    };
    const streakDone = [dAgo(3), dAgo(1)].map((dateStr) => ({
      id: deterministicRepeatId("done", "tpl_streak", dateStr),
      type: "completed_repeat",
      content: { templateId: "tpl_streak" },
      metadata: { completedDate: dateStr, completedAt: `${dateStr}T09:00:00.000Z` }
    }));
    const stats = getTemplateStats(streakTpl, [streakTpl, ...streakDone]);
    expect(stats.completedCount).toBe(2);
    expect(stats.currentStreak).toBe(2);
    expect(stats.totalDue).toBe(3); // dAgo(3), dAgo(1), today (dAgo(2) was skipped)
    expect(stats.nextOccurrence).toBe(today);
  });
});
