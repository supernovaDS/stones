import { clsx } from "clsx";
import { CalendarPlus, ChevronLeft, ChevronRight, GripVertical, Plus, Repeat } from "lucide-react";
import { useState } from "react";
import { formatShortDate, formatTime } from "../../../utils/date";
import { Checkbox } from "../../ui";
import { CalendarTaskActions, getTaskDisplayTitle } from "./CalendarTaskActions";

export function CalendarDaySidebar({
  selectedDay,
  today,
  selectedTasks,
  rawSelectedDayCount,
  hasActiveFilters,
  paginatedTasks,
  safeTaskPage,
  totalPages,
  draggingTaskId,
  onPageChange,
  onQuickAdd,
  onOpenTaskModal,
  onOpenRecurringCreator,
  onSelectTask,
  onToggleTask,
  onToggleFailTask,
  onSkipInstance,
  onDeleteTask,
  onMoveToTomorrow,
  onTaskDragStart,
  onTaskDragEnd
}) {
  const [quickTitle, setQuickTitle] = useState("");

  const handleQuickSubmit = (event) => {
    event.preventDefault();
    const clean = quickTitle.trim();
    if (!clean) return;
    void onQuickAdd(clean);
    setQuickTitle("");
  };

  return (
    <aside className="bento-card hover-static span-4 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba] flex flex-col min-h-0 md:h-full">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-2xl font-black">
          {formatShortDate(selectedDay)}
          {selectedDay.slice(0, 4) !== today.slice(0, 4) ? `, ${selectedDay.slice(0, 4)}` : ""}
        </h3>
        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border-2 border-black bg-[#ffdc4a] px-2 text-xs font-black text-black dark:border-[#1e232a] dark:bg-[#523600] dark:text-[#ffdc4a]">
          {selectedTasks.length}
        </span>
      </div>

      <form className="mb-2 flex items-center gap-2" onSubmit={handleQuickSubmit}>
        <input
          aria-label="Quick add task"
          className="nb-input min-w-0 flex-1 px-3 py-2 text-sm font-bold"
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="Quick add task..."
          value={quickTitle}
        />
        <button
          aria-label="Add quick task"
          className="nb-button action !min-h-0 h-10 shrink-0 px-3"
          disabled={!quickTitle.trim()}
          title="Quick add for this day"
          type="submit"
        >
          <Plus size={16} />
        </button>
      </form>

      <div className="mb-4 grid grid-cols-2 gap-2">
        <button
          className="nb-button !min-h-0 py-2 text-xs font-black"
          onClick={() => onOpenTaskModal(selectedDay)}
          type="button"
        >
          <CalendarPlus size={14} /> Full task
        </button>
        <button
          className="nb-button primary !min-h-0 py-2 text-xs font-black"
          onClick={() => onOpenRecurringCreator(selectedDay)}
          type="button"
        >
          <Repeat size={14} /> Repeating
        </button>
      </div>

      <div className="flex-1 flex flex-col justify-between pr-1 min-h-0">
        {selectedTasks.length ? (
          <>
            <div className="grid gap-2">
              {paginatedTasks.map((task) => {
                const isCompleted = Boolean(task.metadata?.completed);
                const isFailed = Boolean(task.metadata?.failed);
                const timeLabel = formatTime(task.metadata?.deadline);
                return (
                  <div
                    className={clsx(
                      "bento-card hover-static flex cursor-grab items-center justify-between gap-2 p-3 transition-all active:cursor-grabbing",
                      isCompleted
                        ? "bg-emerald-50/50 hover:bg-emerald-50 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/30"
                        : isFailed
                          ? "bg-red-50/50 hover:bg-red-50 dark:bg-red-950/20 dark:hover:bg-red-950/30"
                          : "bg-white dark:bg-[#12151a]",
                      draggingTaskId === task.id && "opacity-55"
                    )}
                    draggable
                    key={task.id}
                    onDragEnd={onTaskDragEnd}
                    onDragStart={(e) => onTaskDragStart(e, task)}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <GripVertical
                        size={14}
                        className="shrink-0 text-stone-400 dark:text-[#5a5650]"
                      />
                      <Checkbox
                        checked={isCompleted}
                        onChange={() => onToggleTask(task.id)}
                      />
                      <button
                        className="min-w-0 flex-1 text-left"
                        data-prevent-outside-close="true"
                        onClick={() => onSelectTask(task.id)}
                        type="button"
                      >
                        <span
                          className={clsx(
                            "block truncate text-sm font-black text-black dark:text-[#c8c3ba]",
                            isCompleted && "text-stone-400 line-through dark:text-[#5a5650]",
                            isFailed && "text-red-500 line-through dark:text-red-400"
                          )}
                        >
                          {getTaskDisplayTitle(task)}
                        </span>
                        <span className="text-xs capitalize text-stone-500 dark:text-[#7a7670]">
                          {task.metadata?.priority ?? "medium"} Priority
                          {timeLabel ? ` • ${timeLabel}` : ""}
                        </span>
                      </button>
                    </div>
                    <CalendarTaskActions
                      onDeleteTask={onDeleteTask}
                      onMoveToTomorrow={onMoveToTomorrow}
                      onSkipInstance={onSkipInstance}
                      onToggleFailTask={onToggleFailTask}
                      task={task}
                    />
                  </div>
                );
              })}
            </div>
            {totalPages > 1 && (
              <div className="mt-4 flex shrink-0 items-center justify-between border-t-2 border-black pt-3 dark:border-[#1e232a]">
                <button
                  aria-label="Previous page"
                  className="icon-button"
                  disabled={safeTaskPage === 0}
                  onClick={() => onPageChange(Math.max(0, safeTaskPage - 1))}
                  title="Previous page"
                  type="button"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className="flex max-w-[200px] flex-wrap justify-center gap-1.5">
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <button
                      aria-current={safeTaskPage === i ? "page" : undefined}
                      aria-label={`Page ${i + 1}`}
                      className="rounded-full p-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-[#c8c3ba]"
                      key={i}
                      onClick={() => onPageChange(i)}
                      type="button"
                    >
                      <div
                        className={clsx(
                          "h-3 w-3 rounded-full border-2 border-black transition-all dark:border-[#c8c3ba]",
                          safeTaskPage === i
                            ? "scale-125 bg-[#ffdc4a] dark:bg-[#21caff]"
                            : "bg-white hover:bg-stone-200 dark:bg-[#12151a] dark:hover:bg-stone-800"
                        )}
                      />
                    </button>
                  ))}
                </div>
                <button
                  aria-label="Next page"
                  className="icon-button"
                  disabled={safeTaskPage >= totalPages - 1}
                  onClick={() => onPageChange(Math.min(totalPages - 1, safeTaskPage + 1))}
                  title="Next page"
                  type="button"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="rounded-lg border-[3px] border-black bg-white p-4 text-sm font-black shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[2px_2px_0_#000]">
            {hasActiveFilters && rawSelectedDayCount > 0
              ? "No tasks match the active filters."
              : "No tasks scheduled."}
          </p>
        )}
      </div>
    </aside>
  );
}
