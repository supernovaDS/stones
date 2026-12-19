import { clsx } from "clsx";
import { Plus } from "lucide-react";
import { formatTime } from "../../../utils/date";
import { priorityDot } from "../../../utils/helpers";
import { Checkbox } from "../../ui";
import { CalendarTaskActions, getTaskDisplayTitle } from "./CalendarTaskActions";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarWeekGrid({
  cells,
  tasksByDay,
  selectedDay,
  today,
  dragOverDay,
  draggingTaskId,
  hasActiveFilters,
  onSelectDay,
  onOpenTaskModal,
  onSelectTask,
  onToggleTask,
  onToggleFailTask,
  onSkipInstance,
  onDeleteTask,
  onMoveToTomorrow,
  onTaskDragStart,
  onTaskDragEnd,
  onDayDragOver,
  onDayDragLeave,
  onDayDrop
}) {
  return (
    <section
      aria-label="Week view"
      className="bento-card hover-static span-12 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba]"
    >
      <div className="grid grid-cols-7 gap-2.5 max-xl:grid-cols-4 max-md:grid-cols-2 max-sm:grid-cols-1">
        {cells.map((cell, index) => {
          const dayTasks = tasksByDay.get(cell.key) || [];
          const isSelected = selectedDay === cell.key;
          const isToday = cell.key === today;
          const isPast = cell.key < today;
          const isDropTarget = dragOverDay === cell.key;
          const showMonthLabel = index === 0 || cell.dayOfMonth === 1;
          const monthShort = showMonthLabel
            ? cell.date.toLocaleDateString(undefined, { month: "short" })
            : "";

          return (
            <div
              aria-current={isToday ? "date" : undefined}
              className={clsx(
                "flex min-h-[260px] flex-col gap-2 rounded-lg border-[3px] border-black p-2.5 shadow-[3px_3px_0_#111] transition dark:border-[#1e232a] dark:shadow-[2px_2px_0_#000]",
                isDropTarget
                  ? "!border-dashed !border-[#ffdc4a] bg-[#fff6cc] dark:!border-[#21caff] dark:bg-[#002535]"
                  : isSelected
                    ? "bg-[#fff6cc] text-black ring-2 ring-black ring-offset-1 dark:bg-[#2b1c00] dark:text-[#c8c3ba] dark:ring-[#ffdc4a] dark:ring-offset-[#12151a]"
                    : isToday
                      ? "bg-[#fff3b0] text-black dark:bg-[#3a2600] dark:text-[#c8c3ba]"
                      : isPast
                        ? "bg-stone-100 text-stone-600 dark:bg-[#0a0c0f] dark:text-[#7a7670]"
                        : "bg-white text-black dark:bg-[#12151a] dark:text-[#c8c3ba]"
              )}
              data-date={cell.key}
              key={cell.key}
              onDragLeave={(e) => onDayDragLeave(e, cell.key)}
              onDragOver={(e) => onDayDragOver(e, cell.key)}
              onDrop={(e) => onDayDrop(e, cell.key)}
            >
              <div className="flex items-center justify-between gap-1 border-b-2 border-black/15 pb-2 dark:border-[#1e232a]">
                <button
                  aria-pressed={isSelected}
                  className="flex min-w-0 items-center gap-1.5 text-left font-black"
                  onClick={() => onSelectDay(cell.key)}
                  type="button"
                >
                  <span className="text-xs uppercase text-stone-600 dark:text-[#7a7670]">
                    {WEEKDAY_LABELS[cell.date.getDay()]}
                  </span>
                  <span
                    className={clsx(
                      "text-sm font-black",
                      isToday &&
                        "inline-flex h-6 min-w-6 items-center justify-center rounded-md border-2 border-black bg-[#ffdc4a] px-1 text-xs text-black dark:border-[#ffdc4a] dark:bg-[#523600] dark:text-[#ffdc4a]"
                    )}
                  >
                    {cell.dayOfMonth}
                  </span>
                  {monthShort && (
                    <span className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">
                      {monthShort}
                    </span>
                  )}
                </button>
                <button
                  aria-label={`Add task for ${cell.key}`}
                  className="icon-button !h-7 !w-7 shrink-0"
                  onClick={() => onOpenTaskModal(cell.key)}
                  title="Add task for day"
                  type="button"
                >
                  <Plus size={13} />
                </button>
              </div>

              <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5 max-h-[420px]">
                {dayTasks.length > 0 ? (
                  dayTasks.map((task) => {
                    const isCompleted = Boolean(task.metadata?.completed);
                    const isFailed = Boolean(task.metadata?.failed);
                    const timeLabel = formatTime(task.metadata?.deadline);
                    return (
                      <div
                        className={clsx(
                          "flex cursor-grab flex-col gap-1.5 rounded-md border-2 border-black p-2 shadow-[2px_2px_0_#111] transition active:cursor-grabbing dark:border-[#1e232a] dark:shadow-[2px_2px_0_#000]",
                          isCompleted
                            ? "bg-emerald-50/70 dark:bg-emerald-950/20"
                            : isFailed
                              ? "bg-red-50/70 dark:bg-red-950/20"
                              : "bg-white dark:bg-[#181c22]",
                          draggingTaskId === task.id && "opacity-55"
                        )}
                        draggable
                        key={task.id}
                        onDragEnd={onTaskDragEnd}
                        onDragStart={(e) => onTaskDragStart(e, task)}
                      >
                        <div className="flex items-start gap-2">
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
                                "line-clamp-2 text-xs font-black text-black dark:text-[#c8c3ba]",
                                isCompleted && "text-stone-400 line-through dark:text-[#5a5650]",
                                isFailed && "text-red-500 line-through dark:text-red-400"
                              )}
                            >
                              {getTaskDisplayTitle(task)}
                            </span>
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-1 pl-1">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-stone-500 dark:text-[#7a7670]">
                            <span
                              className={clsx(
                                "h-2.5 w-2.5 rounded-sm border border-black dark:border-[#1e232a]",
                                priorityDot(task.metadata?.priority)
                              )}
                            />
                            {timeLabel || (task.metadata?.priority ?? "medium")}
                          </span>
                          <CalendarTaskActions
                            compact
                            onDeleteTask={onDeleteTask}
                            onMoveToTomorrow={onMoveToTomorrow}
                            onSkipInstance={onSkipInstance}
                            onToggleFailTask={onToggleFailTask}
                            task={task}
                          />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="py-4 text-center text-xs font-bold text-stone-400 dark:text-[#5a5650]">
                    {hasActiveFilters ? "No matching tasks" : "No tasks"}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
