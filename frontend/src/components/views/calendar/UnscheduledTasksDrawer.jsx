import { clsx } from "clsx";
import { CalendarPlus, ChevronDown, ChevronUp, GripVertical, Inbox } from "lucide-react";
import { useState } from "react";
import { formatShortDate } from "../../../utils/date";
import { priorityDot } from "../../../utils/helpers";

export function UnscheduledTasksDrawer({
  tasks,
  totalCount,
  selectedDay,
  pagesById,
  hasActiveFilters,
  draggingTaskId,
  onScheduleForSelectedDay,
  onSelectTask,
  onTaskDragStart,
  onTaskDragEnd
}) {
  const [isOpen, setIsOpen] = useState(false);
  const selectedLabel = formatShortDate(selectedDay);

  return (
    <section
      aria-label="Unscheduled tasks"
      className="bento-card hover-static span-12 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba]"
    >
      <button
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 text-left"
        onClick={() => setIsOpen((prev) => !prev)}
        type="button"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Inbox size={18} className="shrink-0" />
          <h4 className="truncate text-base font-black">Unscheduled Tasks</h4>
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border-2 border-black bg-[#ffdc4a] px-2 text-xs font-black text-black dark:border-[#1e232a] dark:bg-[#523600] dark:text-[#ffdc4a]">
            {hasActiveFilters ? `${tasks.length}/${totalCount}` : tasks.length}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs font-bold text-stone-500 max-sm:hidden dark:text-[#7a7670]">
            Drag onto a date or schedule for {selectedLabel}
          </span>
          {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </div>
      </button>

      {isOpen && (
        <div className="mt-3">
          {tasks.length > 0 ? (
            <div className="grid gap-2 md:grid-cols-2">
              {tasks.map((task) => {
                const page = pagesById.get(task.pageId);
                const sourceLabel =
                  page?.title || (task.pageId === "system-calendar" ? "Calendar" : "Workspace");
                return (
                  <div
                    className={clsx(
                      "flex cursor-grab items-center justify-between gap-2 rounded-lg border-[3px] border-black bg-[#fffdf6] p-3 shadow-[3px_3px_0_#111] transition active:cursor-grabbing dark:border-[#1e232a] dark:bg-[#181c22] dark:shadow-[2px_2px_0_#000]",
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
                      <span
                        className={clsx(
                          "h-3 w-3 shrink-0 rounded-sm border border-black dark:border-[#1e232a]",
                          priorityDot(task.metadata?.priority)
                        )}
                      />
                      <button
                        className="min-w-0 flex-1 text-left"
                        data-prevent-outside-close="true"
                        onClick={() => onSelectTask(task.id)}
                        type="button"
                      >
                        <span className="block truncate text-sm font-black text-black dark:text-[#c8c3ba]">
                          {task.content?.title || "Untitled task"}
                        </span>
                        <span className="block truncate text-xs font-bold text-stone-500 dark:text-[#7a7670]">
                          {sourceLabel} • {task.metadata?.priority ?? "medium"} priority
                        </span>
                      </button>
                    </div>
                    <button
                      className="nb-button action !min-h-0 shrink-0 px-3 py-1.5 text-xs font-black"
                      onClick={() => onScheduleForSelectedDay(task)}
                      title={`Schedule for ${selectedLabel}`}
                      type="button"
                    >
                      <CalendarPlus size={13} />
                      Schedule for {selectedLabel}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="rounded-lg border-[3px] border-dashed border-black px-3 py-5 text-center text-sm font-black text-stone-600 dark:border-[#1e232a] dark:text-[#7a7670]">
              {hasActiveFilters && totalCount > 0
                ? "No unscheduled tasks match the active filters."
                : "All open tasks have dates scheduled."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
