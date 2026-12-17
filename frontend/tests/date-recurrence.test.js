import { describe, expect, it } from "vitest";
import {
  formatShortDate,
  isOverdue,
  toDateInput,
  toInputDate,
  toLocalDateFromIso,
  toLocalDateString,
  todayIso
} from "../src/utils/date";
import {
  deterministicRepeatId,
  getHistoryVirtualTasks,
  getRecurrenceLabel,
  getVirtualTasksForDate,
  getVirtualTasksForFilter,
  indexRecurringBlocks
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
});
