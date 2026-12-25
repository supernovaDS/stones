import { ArrowLeft, Trash2 } from "lucide-react";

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
  fieldErrors = {},
  onCancel,
  onSubmit
}) {
  return (
    <form id="recurring-form" noValidate onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-1">
        <label className="grid gap-1 text-sm font-black" htmlFor="recurring-title">
          Title
          <input
            id="recurring-title"
            aria-describedby={fieldErrors.title ? "recurring-title-error" : undefined}
            aria-invalid={Boolean(fieldErrors.title)}
            autoFocus
            className="nb-input w-full px-3 py-2 font-bold"
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="e.g. Work out, Water plants"
            required
            value={title}
          />
        </label>
        {fieldErrors.title ? (
          <p id="recurring-title-error" className="st-field-error" role="alert">
            {fieldErrors.title}
          </p>
        ) : null}
      </div>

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

      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <div className="grid gap-1">
          <label className="grid gap-1 text-sm font-black" htmlFor="recurring-start-date">
            Starts On
            <input
              id="recurring-start-date"
              aria-describedby={fieldErrors.startDate ? "recurring-start-error" : undefined}
              aria-invalid={Boolean(fieldErrors.startDate)}
              className="nb-input w-full px-3 py-2 font-bold disabled:opacity-75 disabled:cursor-not-allowed"
              onChange={(e) => onStartDateChange(e.target.value)}
              required
              type="date"
              value={startDate}
              disabled={isEditing}
            />
          </label>
          {fieldErrors.startDate ? (
            <p id="recurring-start-error" className="st-field-error" role="alert">
              {fieldErrors.startDate}
            </p>
          ) : null}
        </div>
        <div className="grid gap-1">
          <label className="grid gap-1 text-sm font-black" htmlFor="recurring-end-date">
            Ends On (optional)
            <input
              id="recurring-end-date"
              aria-describedby={fieldErrors.endDate ? "recurring-end-error" : undefined}
              aria-invalid={Boolean(fieldErrors.endDate)}
              className="nb-input w-full px-3 py-2 font-bold"
              min={startDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              type="date"
              value={endDate}
            />
          </label>
          {fieldErrors.endDate ? (
            <p id="recurring-end-error" className="st-field-error" role="alert">
              {fieldErrors.endDate}
            </p>
          ) : null}
        </div>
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
