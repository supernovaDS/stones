import { ArrowLeft, Calendar, Trash2 } from "lucide-react";
import { clsx } from "clsx";
import { formatShortDate, todayIso } from "../../../utils/date";
import { getNextOccurrences } from "../../../utils/recurrence";

const WEEKDAY_OPTIONS = [
  { value: 0, short: "Sun", label: "Sunday" },
  { value: 1, short: "Mon", label: "Monday" },
  { value: 2, short: "Tue", label: "Tuesday" },
  { value: 3, short: "Wed", label: "Wednesday" },
  { value: 4, short: "Thu", label: "Thursday" },
  { value: 5, short: "Fri", label: "Friday" },
  { value: 6, short: "Sat", label: "Saturday" }
];

export function RecurringTaskForm({
  isEditing,
  title,
  onTitleChange,
  notes,
  onNotesChange,
  priority,
  onPriorityChange,
  recurrence,
  onRecurrenceChange,
  customInterval,
  onCustomIntervalChange,
  onCustomIntervalBlur,
  customUnit,
  onCustomUnitChange,
  daysOfWeek = [],
  onToggleDayOfWeek,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  deadlineTime,
  onDeadlineTimeChange,
  subtasks,
  onAddSubtask,
  onUpdateSubtask,
  onDeleteSubtask,
  canSplitFutureOnly = false,
  applyFutureOnly = false,
  onApplyFutureOnlyChange,
  onCancel,
  onSubmit
}) {
  const showWeekdayPicker =
    recurrence === "weekly" || (recurrence === "custom" && customUnit === "weeks");

  const parsedInterval = parseInt(customInterval, 10);
  const previewDates = getNextOccurrences(
    {
      recurrence,
      customInterval: Number.isFinite(parsedInterval) && parsedInterval >= 1 ? parsedInterval : 1,
      customUnit,
      daysOfWeek,
      startDate: startDate || todayIso(),
      endDate: endDate || undefined
    },
    3
  );

  return (
    <form id="recurring-form" onSubmit={onSubmit} className="grid gap-4">
      <label className="grid gap-1 text-sm font-black">
        Title
        <input
          autoFocus
          className="nb-input w-full px-3 py-2 font-bold"
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="e.g. Work out, Water plants"
          required
          value={title}
        />
      </label>

      <label className="grid gap-1 text-sm font-black">
        Notes / Subtext (optional)
        <textarea
          className="nb-textarea w-full min-h-[70px] px-3 py-2 font-bold"
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder="Add details about this repeating task..."
          value={notes}
        />
      </label>

      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <label className="grid gap-1 text-sm font-black">
          Priority
          <select
            className="nb-select w-full px-3 py-2 font-bold"
            onChange={(e) => onPriorityChange(e.target.value)}
            value={priority}
          >
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
          </select>
        </label>

        <label className="grid gap-1 text-sm font-black">
          Repeat Schedule
          <select
            className="nb-select w-full px-3 py-2 font-bold"
            onChange={(e) => onRecurrenceChange(e.target.value)}
            value={recurrence}
          >
            <option value="daily">Daily</option>
            <option value="weekdays">Weekdays (Mon-Fri)</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom Schedule...</option>
          </select>
        </label>
      </div>

      {recurrence === "custom" && (
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1 p-3 rounded-lg border-2 border-dashed border-black dark:border-[#1e232a]">
          <label className="grid gap-1 text-sm font-black">
            Repeat Every
            <input
              className="nb-input w-full px-3 py-2 font-bold"
              min="1"
              onBlur={onCustomIntervalBlur}
              onChange={(e) => onCustomIntervalChange(e.target.value)}
              required
              type="number"
              value={customInterval}
            />
          </label>
          <label className="grid gap-1 text-sm font-black">
            Unit
            <select
              className="nb-select w-full px-3 py-2 font-bold"
              onChange={(e) => onCustomUnitChange(e.target.value)}
              value={customUnit}
            >
              <option value="days">Days</option>
              <option value="weeks">Weeks</option>
              <option value="months">Months</option>
            </select>
          </label>
        </div>
      )}

      {showWeekdayPicker && (
        <div className="grid gap-1.5">
          <span className="text-xs font-black uppercase tracking-wide text-stone-600 dark:text-[#7a7670]">
            Repeat On Days (optional)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_OPTIONS.map((day) => {
              const selected = daysOfWeek.includes(day.value);
              return (
                <button
                  key={day.value}
                  aria-label={day.label}
                  aria-pressed={selected}
                  className={clsx(
                    "px-2.5 py-1 rounded-md border-2 border-black text-xs font-black transition-all dark:border-[#1e232a]",
                    selected
                      ? "bg-[#ffdc4a] text-black shadow-[2px_2px_0_#111] dark:bg-[#523600] dark:text-[#ffdc4a]"
                      : "bg-white text-stone-600 hover:bg-stone-100 dark:bg-[#12151a] dark:text-[#7a7670]"
                  )}
                  onClick={() => onToggleDayOfWeek?.(day.value)}
                  title={day.label}
                  type="button"
                >
                  {day.short}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <label className="grid gap-1 text-sm font-black">
          Starts On
          <input
            className="nb-input w-full px-3 py-2 font-bold disabled:opacity-75 disabled:cursor-not-allowed"
            onChange={(e) => onStartDateChange(e.target.value)}
            required
            type="date"
            value={startDate}
            disabled={isEditing}
          />
        </label>
        <label className="grid gap-1 text-sm font-black">
          Ends On (optional)
          <input
            className="nb-input w-full px-3 py-2 font-bold"
            min={startDate}
            onChange={(e) => onEndDateChange(e.target.value)}
            type="date"
            value={endDate}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <label className="grid gap-1 text-sm font-black">
          Due Time (optional)
          <input
            className="nb-input w-full px-3 py-2 font-bold"
            onChange={(e) => onDeadlineTimeChange(e.target.value)}
            type="time"
            value={deadlineTime}
          />
        </label>
      </div>

      <div className="rounded-lg border-2 border-dashed border-black bg-stone-50 p-3 dark:border-[#1e232a] dark:bg-[#12151a]">
        <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-stone-600 dark:text-[#7a7670] mb-1.5">
          <Calendar size={12} /> Next occurrences
        </div>
        {previewDates.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {previewDates.map((d) => (
              <span
                key={d}
                className="rounded-md border border-black bg-white px-2 py-0.5 text-xs font-black dark:border-[#1e232a] dark:bg-[#0c0e11]"
              >
                {formatShortDate(d)}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">
            No upcoming occurrences in this date range.
          </p>
        )}
      </div>

      <div className="grid gap-2 border-t-2 border-dashed border-black dark:border-[#1e232a] pt-4 mt-2">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-black uppercase">Subtasks</h4>
          <button
            className="nb-button min-h-0 px-3 py-1 text-xs"
            onClick={onAddSubtask}
            type="button"
          >
            Add Subtask
          </button>
        </div>
        <div className="grid gap-2 max-h-[160px] overflow-y-auto overflow-x-hidden pb-3 pr-2">
          {subtasks.map((sub, idx) => (
            <div className="flex items-center gap-2" key={sub.id}>
              <span className="text-xs font-black text-stone-500 dark:text-[#7a7670]">{idx + 1}.</span>
              <input
                className="nb-input min-w-0 flex-1 px-3 py-1.5 text-sm font-bold"
                onChange={(e) => onUpdateSubtask(sub.id, e.target.value)}
                placeholder="e.g. Check list, Send report"
                required
                type="text"
                value={sub.text}
              />
              <button
                className="icon-button danger !h-8 !w-8 shrink-0"
                onClick={() => onDeleteSubtask(sub.id)}
                title="Delete subtask"
                type="button"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
          {subtasks.length === 0 && (
            <p className="text-xs text-stone-400 dark:text-[#5a5650] font-black italic">
              No subtasks defined yet.
            </p>
          )}
        </div>
      </div>

      {isEditing && canSplitFutureOnly && (
        <label className="flex items-center gap-2 rounded-lg border-2 border-black bg-[#fff7e8] px-3 py-2 text-xs font-black cursor-pointer dark:border-[#1e232a] dark:bg-[#12151a]">
          <input
            type="checkbox"
            checked={applyFutureOnly}
            onChange={(e) => onApplyFutureOnlyChange?.(e.target.checked)}
          />
          <span>Apply changes to future occurrences only (keep past history)</span>
        </label>
      )}

      <div className="mt-4 flex gap-2 pt-4 border-t-2 border-dashed border-stone-200 dark:border-[#1e232a]">
        <button className="nb-button flex-1" onClick={onCancel} type="button">
          <ArrowLeft size={16} /> Back
        </button>
        <button className="nb-button action flex-1" type="submit">
          {isEditing ? "Save Changes" : "Create Schedule"}
        </button>
      </div>
    </form>
  );
}
