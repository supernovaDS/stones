import { Check, Filter, RotateCcw, X } from "lucide-react";

export function CalendarFilterBar({
  statusFilter,
  priorityFilter,
  sourceFilter,
  activePages,
  hasActiveFilters,
  onStatusChange,
  onPriorityChange,
  onSourceChange,
  onResetFilters
}) {
  return (
    <section
      aria-label="Calendar filters and legend"
      className="bento-card hover-static span-12 flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 text-black dark:bg-[#12151a] dark:text-[#c8c3ba]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Filter size={15} className="shrink-0 text-stone-500 dark:text-[#7a7670]" />
        <select
          aria-label="Filter by status"
          className="nb-select h-9 px-2.5 text-xs font-black"
          onChange={(e) => onStatusChange(e.target.value)}
          value={statusFilter}
        >
          <option value="all">All status</option>
          <option value="open">Open</option>
          <option value="overdue">Overdue</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>

        <select
          aria-label="Filter by priority"
          className="nb-select h-9 px-2.5 text-xs font-black"
          onChange={(e) => onPriorityChange(e.target.value)}
          value={priorityFilter}
        >
          <option value="all">All priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          aria-label="Filter by source"
          className="nb-select h-9 max-w-[180px] px-2.5 text-xs font-black"
          onChange={(e) => onSourceChange(e.target.value)}
          value={sourceFilter}
        >
          <option value="all">All sources</option>
          <option value="one-off">One-off tasks</option>
          <option value="repeating">Repeating tasks</option>
          <option value="calendar">Calendar only</option>
          {activePages.length > 0 && (
            <optgroup label="Pages">
              {activePages.map((page) => (
                <option key={page.id} value={`page:${page.id}`}>
                  {page.title || "Untitled page"}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        {hasActiveFilters && (
          <button
            className="nb-button !min-h-0 h-9 px-2.5 text-xs font-black"
            onClick={onResetFilters}
            title="Clear calendar filters"
            type="button"
          >
            <RotateCcw size={13} /> Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] font-black text-stone-600 dark:text-[#7a7670]">
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-sm border border-black bg-[#ff5a5f] dark:border-[#1e232a]" />
          High
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-sm border border-black bg-[#ffb84d] dark:border-[#1e232a]" />
          Medium
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-sm border border-black bg-[#2ef2a6] dark:border-[#1e232a]" />
          Low
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="flex h-3 w-3 items-center justify-center rounded-sm border border-black bg-emerald-500 text-white dark:border-[#1e232a] dark:bg-emerald-600">
            <Check size={8} strokeWidth={4} />
          </span>
          Done
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="flex h-3 w-3 items-center justify-center rounded-sm border border-black bg-red-500 text-white dark:border-[#1e232a] dark:bg-red-600">
            <X size={8} strokeWidth={4} />
          </span>
          Failed
        </span>
        <span className="hidden items-center gap-1.5 border-l-2 border-stone-300 pl-3 xl:inline-flex dark:border-[#1e232a]">
          <span className="kbd">←↑↓→</span>
          <span className="kbd">T</span>
          <span className="kbd">N</span>
        </span>
      </div>
    </section>
  );
}
