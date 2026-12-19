import { Check, ChevronLeft, ChevronRight, Plus, X, XCircle } from "lucide-react";
import { clsx } from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/useAppStore";
import {
  formatShortDate,
  formatTime,
  toDateInput,
  todayIso,
  toLocalDateString,
  toTimeInput
} from "../../utils/date";
import { getArchivedPageIds, getCalendarDays, priorityDot, shiftMonth } from "../../utils/helpers";
import { Checkbox } from "../ui";
import { getVirtualTasksForDate, indexRecurringBlocks } from "../../utils/recurrence";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PAGE_SIZE = 4;
const PRIORITY_WEIGHTS = { high: 3, medium: 2, low: 1 };
const RECURRING_BLOCK_TYPES = new Set([
  "recurring_template",
  "completed_repeat",
  "failed_repeat",
  "recurring_instance"
]);

function sameArrayElements(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameSet(a, b) {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

function getTaskStatusRank(task) {
  if (task?.metadata?.failed) return 2;
  if (task?.metadata?.completed) return 1;
  return 0;
}

function sortCalendarDayTasks(tasks) {
  return [...tasks].sort((a, b) => {
    const statusDiff = getTaskStatusRank(a) - getTaskStatusRank(b);
    if (statusDiff !== 0) return statusDiff;

    const aWeight = PRIORITY_WEIGHTS[a?.metadata?.priority] ?? 2;
    const bWeight = PRIORITY_WEIGHTS[b?.metadata?.priority] ?? 2;
    if (aWeight !== bWeight) return bWeight - aWeight;

    const aTime = toTimeInput(a?.metadata?.deadline) || "\uffff";
    const bTime = toTimeInput(b?.metadata?.deadline) || "\uffff";
    if (aTime !== bTime) return aTime < bTime ? -1 : 1;

    return (a?.content?.title || "").localeCompare(b?.content?.title || "");
  });
}

export function CalendarView() {
  const {
    blocks,
    pages,
    openTaskModal,
    setSelectedTask,
    toggleTask,
    toggleFailTask
  } = useAppStore(
    useShallow((state) => ({
      blocks: state.blocks,
      pages: state.pages,
      openTaskModal: state.openTaskModal,
      setSelectedTask: state.setSelectedTask,
      toggleTask: state.toggleTask,
      toggleFailTask: state.toggleFailTask
    }))
  );
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(() => todayIso());
  const [taskPage, setTaskPage] = useState(0);

  const prevArchivedPageIdsRef = useRef(new Set());
  const archivedPageIds = useMemo(() => {
    const next = getArchivedPageIds(pages);
    if (sameSet(next, prevArchivedPageIdsRef.current)) {
      return prevArchivedPageIdsRef.current;
    }
    prevArchivedPageIdsRef.current = next;
    return next;
  }, [pages]);

  const prevTaskBlocksRef = useRef([]);
  const prevRecurringBlocksRef = useRef([]);
  const { taskBlocks, recurringBlocks } = useMemo(() => {
    const nextTasks = [];
    const nextRecurring = [];

    for (const block of blocks || []) {
      if (!block || block.deleted) continue;
      if (block.type === "task") {
        nextTasks.push(block);
      } else if (RECURRING_BLOCK_TYPES.has(block.type)) {
        nextRecurring.push(block);
      }
    }

    const stableTasks = sameArrayElements(nextTasks, prevTaskBlocksRef.current)
      ? prevTaskBlocksRef.current
      : (prevTaskBlocksRef.current = nextTasks);
    const stableRecurring = sameArrayElements(nextRecurring, prevRecurringBlocksRef.current)
      ? prevRecurringBlocksRef.current
      : (prevRecurringBlocksRef.current = nextRecurring);

    return { taskBlocks: stableTasks, recurringBlocks: stableRecurring };
  }, [blocks]);

  const { calendarCells, dayKeys } = useMemo(() => {
    const cursorYear = cursor.getFullYear();
    const cursorMonth = cursor.getMonth();
    const cells = getCalendarDays(cursor).map((date) => ({
      date,
      key: toLocalDateString(date),
      dayOfMonth: date.getDate(),
      inMonth: date.getFullYear() === cursorYear && date.getMonth() === cursorMonth
    }));
    return {
      calendarCells: cells,
      dayKeys: new Set(cells.map((cell) => cell.key))
    };
  }, [cursor]);

  const monthLabel = useMemo(
    () => cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" }),
    [cursor]
  );

  const preIndexed = useMemo(() => indexRecurringBlocks(recurringBlocks), [recurringBlocks]);

  // Group non-archived task blocks by deadline date independently of the viewed month
  const regularTasksByDay = useMemo(() => {
    const map = new Map();
    for (const block of taskBlocks) {
      if (block.metadata?.archived || archivedPageIds.has(block.pageId)) continue;
      const dateKey = toDateInput(block.metadata?.deadline);
      if (!dateKey) continue;
      if (!map.has(dateKey)) map.set(dateKey, []);
      map.get(dateKey).push(block);
    }
    return map;
  }, [taskBlocks, archivedPageIds]);

  const virtualTasksByDay = useMemo(() => {
    const map = new Map();
    for (const cell of calendarCells) {
      const virtualTasks = getVirtualTasksForDate(cell.key, null, preIndexed);
      if (virtualTasks.length > 0) {
        map.set(cell.key, virtualTasks);
      }
    }
    return map;
  }, [calendarCells, preIndexed]);

  const tasksByDay = useMemo(() => {
    const map = new Map();
    for (const cell of calendarCells) {
      const regular = regularTasksByDay.get(cell.key);
      const virtual = virtualTasksByDay.get(cell.key);
      if (!regular && !virtual) continue;
      map.set(cell.key, sortCalendarDayTasks([...(regular || []), ...(virtual || [])]));
    }
    return map;
  }, [calendarCells, regularTasksByDay, virtualTasksByDay]);

  const selectedTasks = useMemo(() => {
    const regular = regularTasksByDay.get(selectedDay) || [];
    const virtual = dayKeys.has(selectedDay)
      ? (virtualTasksByDay.get(selectedDay) || [])
      : getVirtualTasksForDate(selectedDay, null, preIndexed);
    return sortCalendarDayTasks([...regular, ...virtual]);
  }, [regularTasksByDay, virtualTasksByDay, dayKeys, selectedDay, preIndexed]);

  const totalPages = Math.ceil(selectedTasks.length / PAGE_SIZE);
  const safeTaskPage = totalPages > 0 ? Math.min(taskPage, totalPages - 1) : 0;

  useEffect(() => {
    if (taskPage !== safeTaskPage) {
      setTaskPage(safeTaskPage);
    }
  }, [taskPage, safeTaskPage]);

  const paginatedTasks = selectedTasks.slice(
    safeTaskPage * PAGE_SIZE,
    (safeTaskPage + 1) * PAGE_SIZE
  );
  const today = todayIso();

  return (
    <div className="bento-grid">
      <div className="calendar-header bento-card hover-static span-12 flex items-center justify-between gap-3 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba]">
        <button
          aria-label="Previous month"
          className="icon-button"
          onClick={() => setCursor((prev) => shiftMonth(prev, -1))}
          title="Previous month"
          type="button"
        >
          <ChevronLeft size={16} />
        </button>
        <h3 className="min-w-0 truncate text-center text-3xl font-black max-sm:text-xl">{monthLabel}</h3>
        <button
          aria-label="Next month"
          className="icon-button"
          onClick={() => setCursor((prev) => shiftMonth(prev, 1))}
          title="Next month"
          type="button"
        >
          <ChevronRight size={16} />
        </button>
      </div>
      <section className="bento-card hover-static span-8 flex flex-col gap-2 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba] max-sm:gap-1">
        <div className="grid grid-cols-7 gap-2 max-sm:gap-1">
          {WEEKDAY_LABELS.map((day) => (
            <div className="text-center text-xs font-black uppercase text-stone-700 dark:text-[#7a7670]" key={day}>
              {day}
            </div>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-7 auto-rows-fr gap-2 max-sm:gap-1">
          {calendarCells.map((cell) => {
            const dayTasks = tasksByDay.get(cell.key) || [];
            const isSelected = selectedDay === cell.key;
            const isToday = cell.key === today;
            const isPast = cell.key < today;
            return (
              <button
                aria-current={isToday ? "date" : undefined}
                aria-label={`${cell.date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}, ${dayTasks.length} ${dayTasks.length === 1 ? "task" : "tasks"}`}
                aria-pressed={isSelected}
                className={clsx(
                  "calendar-cell flex min-h-24 flex-col items-start justify-start rounded-lg border-[3px] border-black p-2 text-left font-black shadow-[3px_3px_0_#111] transition hover:-translate-y-1 hover:shadow-[5px_5px_0_#111] dark:border-[#1e232a] dark:shadow-[2px_2px_0_#000] dark:hover:shadow-[3px_3px_0_#000]",
                  isSelected
                    ? "bg-[#fff6cc] text-black ring-2 ring-black ring-offset-1 hover:bg-[#ffeb99] dark:bg-[#2b1c00] dark:text-[#c8c3ba] dark:ring-[#ffdc4a] dark:ring-offset-[#12151a] dark:hover:bg-[#3d2800]"
                    : isToday
                      ? "bg-[#fff3b0] text-black hover:bg-[#ffea85] dark:bg-[#3a2600] dark:text-[#c8c3ba] dark:hover:bg-[#4d3300]"
                      : isPast
                        ? "bg-stone-100 text-stone-500 hover:bg-stone-200 dark:bg-[#0a0c0f] dark:text-[#5a5650] dark:hover:bg-[#12151a]"
                        : "bg-white text-black hover:bg-[#fff1b8] dark:bg-[#12151a] dark:text-[#c8c3ba] dark:hover:bg-[#1a1f26]",
                  !cell.inMonth && "opacity-45"
                )}
                key={cell.key}
                onClick={() => {
                  setSelectedDay(cell.key);
                  setTaskPage(0);
                  if (!cell.inMonth) {
                    setCursor(new Date(cell.date.getFullYear(), cell.date.getMonth(), 1));
                  }
                }}
                type="button"
              >
                <span
                  className={clsx(
                    "text-sm",
                    isToday &&
                      "inline-flex h-6 min-w-6 items-center justify-center rounded-md border-2 border-black bg-[#ffdc4a] px-1 text-xs font-black text-black dark:border-[#ffdc4a] dark:bg-[#523600] dark:text-[#ffdc4a]"
                  )}
                >
                  {cell.dayOfMonth}
                </span>
                {dayTasks.length > 0 && (
                  <div className="calendar-dots mt-2 flex flex-wrap gap-1">
                    {dayTasks.slice(0, 4).map((task) => {
                      const taskTitle = task.content?.title || "Untitled task";
                      if (task.metadata.completed) {
                        return (
                          <span
                            className="relative flex h-3 w-3 items-center justify-center rounded-sm border border-black bg-emerald-500 text-white dark:border-[#1e232a] dark:bg-emerald-600"
                            key={task.id}
                            title={`${taskTitle} — Completed`}
                          >
                            <Check size={9} strokeWidth={4} className="max-sm:hidden" />
                          </span>
                        );
                      }
                      if (task.metadata.failed) {
                        return (
                          <span
                            className="relative flex h-3 w-3 items-center justify-center rounded-sm border border-black bg-red-500 text-white dark:border-[#1e232a] dark:bg-red-600"
                            key={task.id}
                            title={`${taskTitle} — Failed`}
                          >
                            <X size={9} strokeWidth={4} className="max-sm:hidden" />
                          </span>
                        );
                      }
                      return (
                        <span
                          className={clsx(
                            "h-3 w-3 rounded-sm border border-black dark:border-[#1e232a]",
                            priorityDot(task.metadata.priority)
                          )}
                          key={task.id}
                          title={`${taskTitle} (${task.metadata.priority || "medium"} priority)`}
                        />
                      );
                    })}
                  </div>
                )}
                {dayTasks.length > 4 ? (
                  <p className="mt-0.5 text-[11px] leading-none">+{dayTasks.length - 4}</p>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>
      <aside className="bento-card hover-static span-4 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba] flex flex-col min-h-0 md:h-full">
        <h3 className="mb-3 text-2xl font-black">
          {formatShortDate(selectedDay)}
          {selectedDay.slice(0, 4) !== today.slice(0, 4) ? `, ${selectedDay.slice(0, 4)}` : ""}
        </h3>
        <div className="flex flex-col gap-2 mb-4">
          <button
            className="nb-button action w-full"
            onClick={() => openTaskModal({ deadline: selectedDay, pageId: "system-calendar" })}
            type="button"
          >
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
                  const timeLabel = formatTime(task.metadata?.deadline);
                  return (
                    <div
                      className={clsx(
                        "bento-card hover-static flex items-center justify-between gap-3 p-3 transition-all",
                        isCompleted
                          ? "bg-emerald-50/50 hover:bg-emerald-50 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/30"
                          : isFailed
                            ? "bg-red-50/50 hover:bg-red-50 dark:bg-red-950/20 dark:hover:bg-red-950/30"
                            : "bg-white dark:bg-[#12151a]"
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
                            {task.isVirtual ? " (Repeating)" : ""}
                          </span>
                          <span className="text-xs text-stone-500 dark:text-[#7a7670] capitalize">
                            {task.metadata.priority ?? "medium"} Priority
                            {timeLabel ? ` • ${timeLabel}` : ""}
                          </span>
                        </button>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-1">
                        {(!isCompleted || isFailed) && (
                          <button
                            aria-label={isFailed ? "Unfail task" : "Fail task"}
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
                    aria-label="Previous page"
                    className="icon-button"
                    disabled={safeTaskPage === 0}
                    onClick={() => setTaskPage((prev) => Math.max(0, prev - 1))}
                    title="Previous page"
                    type="button"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <div className="flex flex-wrap gap-1.5 justify-center max-w-[200px]">
                    {Array.from({ length: totalPages }).map((_, i) => (
                      <button
                        aria-current={safeTaskPage === i ? "page" : undefined}
                        aria-label={`Page ${i + 1}`}
                        className="p-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-[#c8c3ba] rounded-full"
                        key={i}
                        onClick={() => setTaskPage(i)}
                        type="button"
                      >
                        <div
                          className={clsx(
                            "h-3 w-3 rounded-full border-2 border-black transition-all dark:border-[#c8c3ba]",
                            safeTaskPage === i
                              ? "bg-[#ffdc4a] dark:bg-[#21caff] scale-125"
                              : "bg-white dark:bg-[#12151a] hover:bg-stone-200 dark:hover:bg-stone-800"
                          )}
                        />
                      </button>
                    ))}
                  </div>
                  <button
                    aria-label="Next page"
                    className="icon-button"
                    disabled={safeTaskPage >= totalPages - 1}
                    onClick={() => setTaskPage((prev) => Math.min(totalPages - 1, prev + 1))}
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
              No tasks scheduled.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
