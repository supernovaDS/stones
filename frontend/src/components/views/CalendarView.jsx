import { ChevronLeft, ChevronRight, Plus, SkipForward, XCircle } from "lucide-react";
import { clsx } from "clsx";
import { useState, useMemo, useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { parseVirtualTaskId } from "../../store/storeHelpers";
import { useAppStore } from "../../store/useAppStore";
import { formatShortDate, todayIso, toDateInput, toLocalDateString } from "../../utils/date";
import { getArchivedPageIds, shiftMonth, getCalendarDays, priorityDot } from "../../utils/helpers";
import { Checkbox } from "../ui";
import { getVirtualTasksForDate, indexRecurringBlocks } from "../../utils/recurrence";

export function CalendarView() {
  const {
    blocks,
    pages,
    openTaskModal,
    setSelectedTask,
    skipRepeatedTaskInstance,
    toggleTask,
    toggleFailTask
  } = useAppStore(
    useShallow((state) => ({
      blocks: state.blocks,
      pages: state.pages,
      openTaskModal: state.openTaskModal,
      setSelectedTask: state.setSelectedTask,
      skipRepeatedTaskInstance: state.skipRepeatedTaskInstance,
      toggleTask: state.toggleTask,
      toggleFailTask: state.toggleFailTask
    }))
  );
  const [cursor, setCursor] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(todayIso());
  const [taskPage, setTaskPage] = useState(0);

  const days = useMemo(() => getCalendarDays(cursor), [cursor]);
  const dayKeys = useMemo(() => new Set(days.map((d) => toLocalDateString(d))), [days]);
  const monthLabel = useMemo(
    () => cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
    [cursor]
  );

  const preIndexed = useMemo(() => indexRecurringBlocks(blocks), [blocks]);

  // Compute and group tasks by day (excluding archived tasks and archived pages)
  const tasksByDay = useMemo(() => {
    const archivedPageIds = getArchivedPageIds(pages);
    const tasks = blocks.filter(
      (block) =>
        block.type === "task" &&
        !block.metadata?.archived &&
        !archivedPageIds.has(block.pageId)
    );
    const virtualTasks = days.flatMap((day) => {
      const key = toLocalDateString(day);
      return getVirtualTasksForDate(key, blocks, preIndexed);
    });
    const all = [...tasks, ...virtualTasks];
    const map = new Map();
    for (const t of all) {
      const dateKey = toDateInput(t.metadata.deadline);
      if (dateKey) {
        if (!map.has(dateKey)) map.set(dateKey, []);
        map.get(dateKey).push(t);
      }
    }
    return map;
  }, [blocks, pages, days, preIndexed]);

  const selectedTasks = useMemo(() => {
    const fromMonth = tasksByDay.get(selectedDay) || [];
    if (dayKeys.has(selectedDay)) {
      return fromMonth;
    }
    const virtualForDay = getVirtualTasksForDate(selectedDay, blocks, preIndexed);
    return [...fromMonth, ...virtualForDay];
  }, [tasksByDay, dayKeys, selectedDay, blocks, preIndexed]);

  const PAGE_SIZE = 4;
  const totalPages = Math.ceil(selectedTasks.length / PAGE_SIZE);

  useEffect(() => {
    if (taskPage >= totalPages && totalPages > 0) {
      setTaskPage(totalPages - 1);
    }
  }, [taskPage, totalPages]);

  const paginatedTasks = selectedTasks.slice(taskPage * PAGE_SIZE, (taskPage + 1) * PAGE_SIZE);
  const today = todayIso();

  return (
    <div className="bento-grid">
      <div className="calendar-header bento-card hover-static span-12 flex items-center justify-between gap-3 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba]">
        <button className="icon-button" onClick={() => setCursor(shiftMonth(cursor, -1))} type="button"><ChevronLeft size={16} /></button>
        <h3 className="min-w-0 truncate text-center text-3xl font-black max-sm:text-xl">{monthLabel}</h3>
        <button className="icon-button" onClick={() => setCursor(shiftMonth(cursor, 1))} type="button"><ChevronRight size={16} /></button>
      </div>
      <section className="bento-card hover-static span-8 grid grid-cols-7 gap-2 p-4 max-sm:gap-1">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <div className="text-center text-xs font-black uppercase text-stone-700 dark:text-[#7a7670]" key={day}>{day}</div>)}
        {days.map((day) => {
          const key = toLocalDateString(day);
          const dayTasks = tasksByDay.get(key) || [];
          const inMonth = day.getMonth() === cursor.getMonth();
          const isToday = key === today;
          const isPast = key < today;
          return (
            <button className={clsx(
              "calendar-cell min-h-24 rounded-lg border-[3px] border-black p-2 text-left font-black shadow-[3px_3px_0_#111] transition hover:-translate-y-1 hover:shadow-[5px_5px_0_#111] dark:border-[#1e232a] dark:shadow-[2px_2px_0_#000] dark:hover:shadow-[3px_3px_0_#000] max-sm:min-h-16",
              selectedDay === key 
                ? "calendar-day-selected bg-[#fff6cc] text-black hover:bg-[#ffeb99] dark:bg-[#2b1c00] dark:text-[#c8c3ba] dark:hover:bg-[#3d2800]" 
                : isToday
                  ? "calendar-day-today bg-[#ffdc4a] text-black hover:bg-[#ffcf11] dark:bg-[#523600] dark:text-[#c8c3ba] dark:hover:bg-[#664300]"
                  : isPast
                    ? "calendar-day-past bg-stone-100 hover:bg-stone-200 text-stone-400 dark:bg-[#0a0c0f] dark:hover:bg-[#12151a] dark:text-[#5a5650]"
                    : "calendar-day-default bg-white hover:bg-[#fff1b8] dark:bg-[#12151a] dark:hover:bg-[#1a1f26]",
              !inMonth && "opacity-45"
            )} key={key} onClick={() => { setSelectedDay(key); setTaskPage(0); }} type="button">
              <span className="text-sm">{day.getDate()}</span>
              <div className="calendar-dots mt-2 flex flex-wrap gap-1">
                {dayTasks.slice(0, 4).map((task) => {
                  if (task.metadata.completed) {
                    return (
                      <span className="relative flex h-3 w-3 items-center justify-center rounded-sm border border-black bg-emerald-500 text-white dark:border-[#1e232a] dark:bg-emerald-600" key={task.id} title="Completed">
                        <svg className="h-full w-full p-[1px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      </span>
                    );
                  }
                  if (task.metadata.failed) {
                    return (
                      <span className="relative flex h-3 w-3 items-center justify-center rounded-sm border border-black bg-red-500 text-white dark:border-[#1e232a] dark:bg-red-600" key={task.id} title="Failed">
                        <svg className="h-full w-full p-[2px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </span>
                    );
                  }
                  return (
                    <span 
                      className={clsx("h-3 w-3 rounded-sm border border-black dark:border-[#1e232a]", priorityDot(task.metadata.priority))} 
                      key={task.id} 
                      title={`${task.metadata.priority || "medium"} priority`}
                    />
                  );
                })}
              </div>
              {dayTasks.length > 4 ? <p className="mt-1 text-xs">+{dayTasks.length - 4}</p> : null}
            </button>
          );
        })}
      </section>
      <aside className="bento-card hover-static span-4 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba] flex flex-col min-h-0 md:h-full">
        <h3 className="mb-3 text-2xl font-black">{formatShortDate(selectedDay)}</h3>
        <div className="flex flex-col gap-2 mb-4">
          <button className="nb-button action w-full" onClick={() => void openTaskModal({ deadline: selectedDay, pageId: "system-calendar" })} type="button">
            <Plus size={16} /> Add task for day
          </button>
        </div>
        <div className="flex-1 flex flex-col justify-between pr-1 min-h-0">
          {selectedTasks.length ? (
            <>
              <div className="grid gap-2">
                {paginatedTasks.map((task) => {
                  const isCompleted = task.metadata.completed;
                  const isFailed = task.metadata.failed;
                  return (
                    <div 
                      className={clsx(
                        "bento-card hover-static flex items-center justify-between gap-3 p-3 transition-all",
                        isCompleted
                          ? "bg-emerald-50/50 hover:bg-emerald-50 dark:bg-emerald-950/10 dark:hover:bg-emerald-950/20"
                          : isFailed
                            ? "bg-red-50/50 hover:bg-red-50 dark:bg-red-950/10 dark:hover:bg-red-950/20"
                            : "",
                        "bg-white dark:bg-[#12151a]"
                      )} 
                      key={task.id}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <Checkbox 
                          checked={isCompleted} 
                          onChange={() => void toggleTask(task.id)} 
                        />
                        <button 
                          className="min-w-0 flex-1 text-left" 
                          onClick={() => setSelectedTask(task.id)} 
                          data-prevent-outside-close="true"
                          type="button"
                        >
                          <span 
                            className={clsx(
                              "block truncate font-black text-sm text-black dark:text-[#c8c3ba]",
                              isCompleted && "text-stone-400 line-through dark:text-[#5a5650]",
                              isFailed && "text-red-500 line-through dark:text-red-400"
                            )}
                          >
                            {task.content.title || "Untitled task"}
                            {task.isVirtual
                              ? task.metadata.isRescheduled
                                ? " (Repeating • Rescheduled)"
                                : " (Repeating)"
                              : ""}
                          </span>
                          <span className="text-xs text-stone-500 dark:text-[#7a7670] capitalize">
                            {task.metadata.priority ?? "medium"} Priority
                          </span>
                        </button>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-1">
                        {task.isVirtual && !isCompleted && !isFailed && (
                          <button
                            className="icon-button !h-8 !w-8 bg-white text-stone-600 dark:bg-[#12151a] dark:text-[#7a7670]"
                            onClick={() => {
                              const { templateId, dateStr } = parseVirtualTaskId(task.id);
                              if (templateId && dateStr) {
                                void skipRepeatedTaskInstance(templateId, dateStr);
                              }
                            }}
                            title="Skip occurrence"
                            type="button"
                          >
                            <SkipForward size={14} />
                          </button>
                        )}
                        {(!isCompleted || isFailed) && (
                          <button 
                            className={clsx(
                              "icon-button !h-8 !w-8", 
                              isFailed 
                                ? "!bg-[#ff5a5f] !text-black border-black dark:!bg-[#5c1a1d] dark:!text-[#e8a0a2] dark:border-[#1e232a]" 
                                : "bg-white text-stone-600 dark:bg-[#12151a] dark:text-[#7a7670]"
                            )} 
                            onClick={() => void toggleFailTask(task.id)} 
                            title={isFailed ? "Unfail task" : "Fail task"} 
                            type="button"
                          >
                            <XCircle size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4 border-t-2 border-black pt-3 dark:border-[#1e232a] shrink-0">
                  <button
                    className="icon-button"
                    disabled={taskPage === 0}
                    onClick={() => setTaskPage(taskPage - 1)}
                    type="button"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <div className="flex flex-wrap gap-1.5 justify-center max-w-[200px]">
                      {Array.from({ length: totalPages }).map((_, i) => (
                        <button
                          key={i}
                          className="p-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-[#c8c3ba] rounded-full"
                          onClick={() => setTaskPage(i)}
                          type="button"
                          aria-label={`Page ${i + 1}`}
                        >
                          <div
                            className={clsx(
                              "h-3 w-3 rounded-full border-2 border-black transition-all dark:border-[#c8c3ba]",
                              taskPage === i
                                ? "bg-[#ffdc4a] dark:bg-[#21caff] scale-125"
                                : "bg-white dark:bg-[#12151a] hover:bg-stone-200 dark:hover:bg-stone-800"
                            )}
                          />
                        </button>
                      ))}
                  </div>
                  <button
                    className="icon-button"
                    disabled={taskPage === totalPages - 1}
                    onClick={() => setTaskPage(taskPage + 1)}
                    type="button"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="rounded-lg border-[3px] border-black bg-white p-4 text-sm font-black shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[2px_2px_0_#000]">
              No tasks scheduled.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
