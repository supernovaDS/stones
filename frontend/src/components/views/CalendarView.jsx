import { clsx } from "clsx";
import { Check, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/useAppStore";
import {
  formatShortDate,
  isOverdue,
  toDateInput,
  todayIso,
  toLocalDateString,
  toTimeInput
} from "../../utils/date";
import {
  addDaysIso,
  getArchivedPageIds,
  getCalendarDays,
  getWeekDays,
  parseLocalIsoDate,
  priorityDot,
  shiftMonth
} from "../../utils/helpers";
import {
  getVirtualTaskById,
  getVirtualTasksForDate,
  indexRecurringBlocks
} from "../../utils/recurrence";
import { CalendarDaySidebar } from "./calendar/CalendarDaySidebar";
import { CalendarFilterBar } from "./calendar/CalendarFilterBar";
import { CalendarHeader } from "./calendar/CalendarHeader";
import { CalendarWeekGrid } from "./calendar/CalendarWeekGrid";
import { UnscheduledTasksDrawer } from "./calendar/UnscheduledTasksDrawer";

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PAGE_SIZE = 4;
const PRIORITY_WEIGHTS = { high: 3, medium: 2, low: 1 };
const CALENDAR_VIEW_STORAGE_KEY = "stones-calendar-view";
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

function formatWeekRangeLabel(startDate, endDate) {
  if (!startDate || !endDate) return "";
  const sameYear = startDate.getFullYear() === endDate.getFullYear();
  const sameMonth = sameYear && startDate.getMonth() === endDate.getMonth();
  const startMonth = startDate.toLocaleDateString(undefined, { month: "short" });
  const endMonth = endDate.toLocaleDateString(undefined, { month: "short" });

  if (sameMonth) {
    return `${startMonth} ${startDate.getDate()} – ${endDate.getDate()}, ${startDate.getFullYear()}`;
  }
  if (sameYear) {
    return `${startMonth} ${startDate.getDate()} – ${endMonth} ${endDate.getDate()}, ${endDate.getFullYear()}`;
  }
  return `${startMonth} ${startDate.getDate()}, ${startDate.getFullYear()} – ${endMonth} ${endDate.getDate()}, ${endDate.getFullYear()}`;
}

export function CalendarView() {
  const {
    blocks,
    pages,
    addTaskBlock,
    deleteBlock,
    openTaskModal,
    openRecurringTaskCreator,
    setNotification,
    setSelectedTask,
    skipRepeatedTaskInstance,
    toggleTask,
    toggleFailTask,
    updateTask,
    updateVirtualTaskInstance,
    selectedTaskId,
    taskModalParams,
    recurringTasksOpen,
    settingsOpen,
    recycleBinOpen,
    recoveryOpen,
    archivedPagesOpen,
    unarchiveModalPage
  } = useAppStore(
    useShallow((state) => ({
      blocks: state.blocks,
      pages: state.pages,
      addTaskBlock: state.addTaskBlock,
      deleteBlock: state.deleteBlock,
      openTaskModal: state.openTaskModal,
      openRecurringTaskCreator: state.openRecurringTaskCreator,
      setNotification: state.setNotification,
      setSelectedTask: state.setSelectedTask,
      skipRepeatedTaskInstance: state.skipRepeatedTaskInstance,
      toggleTask: state.toggleTask,
      toggleFailTask: state.toggleFailTask,
      updateTask: state.updateTask,
      updateVirtualTaskInstance: state.updateVirtualTaskInstance,
      selectedTaskId: state.selectedTaskId,
      taskModalParams: state.taskModalParams,
      recurringTasksOpen: state.recurringTasksOpen,
      settingsOpen: state.settingsOpen,
      recycleBinOpen: state.recycleBinOpen,
      recoveryOpen: state.recoveryOpen,
      archivedPagesOpen: state.archivedPagesOpen,
      unarchiveModalPage: state.unarchiveModalPage
    }))
  );

  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem(CALENDAR_VIEW_STORAGE_KEY) === "week" ? "week" : "month";
    } catch {
      return "month";
    }
  });
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(() => todayIso());
  const [taskPage, setTaskPage] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");

  const [draggingTaskId, setDraggingTaskId] = useState(null);
  const [dragOverDay, setDragOverDay] = useState(null);
  const draggedTaskRef = useRef(null);

  const prevArchivedPageIdsRef = useRef(new Set());
  const archivedPageIds = useMemo(() => {
    const next = getArchivedPageIds(pages);
    if (sameSet(next, prevArchivedPageIdsRef.current)) {
      return prevArchivedPageIdsRef.current;
    }
    prevArchivedPageIdsRef.current = next;
    return next;
  }, [pages]);

  const activePages = useMemo(
    () => (pages || []).filter((page) => page && !page.archived),
    [pages]
  );

  const pagesById = useMemo(
    () => new Map((pages || []).map((page) => [page.id, page])),
    [pages]
  );

  useEffect(() => {
    if (sourceFilter.startsWith("page:")) {
      const targetPageId = sourceFilter.slice("page:".length);
      if (!activePages.some((p) => p.id === targetPageId)) {
        setSourceFilter("all");
      }
    }
  }, [sourceFilter, activePages]);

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

  const { visibleCells, dayKeys } = useMemo(() => {
    const cursorYear = cursor.getFullYear();
    const cursorMonth = cursor.getMonth();
    const rawDates = viewMode === "week" ? getWeekDays(selectedDay) : getCalendarDays(cursor);
    const cells = rawDates.map((date) => ({
      date,
      key: toLocalDateString(date),
      dayOfMonth: date.getDate(),
      inMonth:
        viewMode === "week" ||
        (date.getFullYear() === cursorYear && date.getMonth() === cursorMonth)
    }));
    return {
      visibleCells: cells,
      dayKeys: new Set(cells.map((cell) => cell.key))
    };
  }, [viewMode, cursor, selectedDay]);

  const headerLabel = useMemo(() => {
    if (viewMode === "week" && visibleCells.length === 7) {
      return formatWeekRangeLabel(visibleCells[0].date, visibleCells[6].date);
    }
    return cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }, [viewMode, visibleCells, cursor]);

  const preIndexed = useMemo(() => indexRecurringBlocks(recurringBlocks), [recurringBlocks]);

  const hasActiveFilters =
    statusFilter !== "all" || priorityFilter !== "all" || sourceFilter !== "all";

  const matchesFilters = useCallback(
    (task) => {
      if (!task) return false;
      const isCompleted = Boolean(task.metadata?.completed);
      const isFailed = Boolean(task.metadata?.failed);

      if (statusFilter === "open" && (isCompleted || isFailed)) return false;
      if (statusFilter === "completed" && !isCompleted) return false;
      if (statusFilter === "failed" && !isFailed) return false;
      if (
        statusFilter === "overdue" &&
        (isCompleted || isFailed || !isOverdue(task.metadata?.deadline))
      ) {
        return false;
      }

      if (priorityFilter !== "all") {
        const priority = task.metadata?.priority || "medium";
        if (priority !== priorityFilter) return false;
      }

      if (sourceFilter === "one-off" && task.isVirtual) return false;
      if (sourceFilter === "repeating" && !task.isVirtual) return false;
      if (sourceFilter === "calendar" && (task.isVirtual || task.pageId !== "system-calendar")) {
        return false;
      }
      if (sourceFilter.startsWith("page:")) {
        const targetPageId = sourceFilter.slice("page:".length);
        if (task.isVirtual || task.pageId !== targetPageId) return false;
      }

      return true;
    },
    [statusFilter, priorityFilter, sourceFilter]
  );

  // Group non-archived task blocks by deadline date independently of the viewed month/week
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
    for (const cell of visibleCells) {
      const virtualTasks = getVirtualTasksForDate(cell.key, null, preIndexed);
      if (virtualTasks.length > 0) {
        map.set(cell.key, virtualTasks);
      }
    }
    return map;
  }, [visibleCells, preIndexed]);

  const tasksByDay = useMemo(() => {
    const map = new Map();
    for (const cell of visibleCells) {
      const regular = regularTasksByDay.get(cell.key) || [];
      const virtual = virtualTasksByDay.get(cell.key) || [];
      if (regular.length === 0 && virtual.length === 0) continue;
      const combined = [...regular, ...virtual];
      const filtered = hasActiveFilters ? combined.filter(matchesFilters) : combined;
      if (filtered.length > 0) {
        map.set(cell.key, sortCalendarDayTasks(filtered));
      }
    }
    return map;
  }, [visibleCells, regularTasksByDay, virtualTasksByDay, hasActiveFilters, matchesFilters]);

  const { selectedTasks, rawSelectedDayCount } = useMemo(() => {
    const regular = regularTasksByDay.get(selectedDay) || [];
    const virtual = dayKeys.has(selectedDay)
      ? (virtualTasksByDay.get(selectedDay) || [])
      : getVirtualTasksForDate(selectedDay, null, preIndexed);
    const combined = [...regular, ...virtual];
    const filtered = hasActiveFilters ? combined.filter(matchesFilters) : combined;
    return {
      rawSelectedDayCount: combined.length,
      selectedTasks: sortCalendarDayTasks(filtered)
    };
  }, [
    regularTasksByDay,
    virtualTasksByDay,
    dayKeys,
    selectedDay,
    preIndexed,
    hasActiveFilters,
    matchesFilters
  ]);

  const allUnscheduledTasks = useMemo(() => {
    const list = [];
    for (const block of taskBlocks) {
      if (block.metadata?.archived || archivedPageIds.has(block.pageId)) continue;
      if (block.metadata?.completed || block.metadata?.failed) continue;
      if (toDateInput(block.metadata?.deadline)) continue;
      list.push(block);
    }
    return sortCalendarDayTasks(list);
  }, [taskBlocks, archivedPageIds]);

  const filteredUnscheduledTasks = useMemo(() => {
    if (!hasActiveFilters) return allUnscheduledTasks;
    if (statusFilter === "completed" || statusFilter === "failed" || statusFilter === "overdue") {
      return [];
    }
    if (sourceFilter === "repeating") {
      return [];
    }
    return allUnscheduledTasks.filter((task) => {
      if (priorityFilter !== "all" && (task.metadata?.priority || "medium") !== priorityFilter) {
        return false;
      }
      if (sourceFilter === "calendar" && task.pageId !== "system-calendar") {
        return false;
      }
      if (sourceFilter.startsWith("page:")) {
        const targetPageId = sourceFilter.slice("page:".length);
        if (task.pageId !== targetPageId) return false;
      }
      return true;
    });
  }, [allUnscheduledTasks, hasActiveFilters, statusFilter, priorityFilter, sourceFilter]);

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
  const todayDateObj = parseLocalIsoDate(today) || new Date();
  const isViewingToday =
    selectedDay === today &&
    (viewMode === "week" ||
      (cursor.getFullYear() === todayDateObj.getFullYear() &&
        cursor.getMonth() === todayDateObj.getMonth()));

  const handleChangeViewMode = useCallback(
    (nextMode) => {
      if (nextMode !== "month" && nextMode !== "week") return;
      setViewMode(nextMode);
      setPickerOpen(false);
      try {
        localStorage.setItem(CALENDAR_VIEW_STORAGE_KEY, nextMode);
      } catch {
        // ignore storage restrictions
      }
      const parsedSelected = parseLocalIsoDate(selectedDay);
      if (parsedSelected) {
        setCursor(new Date(parsedSelected.getFullYear(), parsedSelected.getMonth(), 1));
      }
    },
    [selectedDay]
  );

  const handlePrev = useCallback(() => {
    setPickerOpen(false);
    if (viewMode === "week") {
      setSelectedDay((prevDay) => {
        const nextDay = addDaysIso(prevDay, -7);
        const nextDate = parseLocalIsoDate(nextDay);
        if (nextDate) {
          setCursor(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
        }
        return nextDay;
      });
      setTaskPage(0);
    } else {
      setCursor((prev) => shiftMonth(prev, -1));
    }
  }, [viewMode]);

  const handleNext = useCallback(() => {
    setPickerOpen(false);
    if (viewMode === "week") {
      setSelectedDay((prevDay) => {
        const nextDay = addDaysIso(prevDay, 7);
        const nextDate = parseLocalIsoDate(nextDay);
        if (nextDate) {
          setCursor(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
        }
        return nextDay;
      });
      setTaskPage(0);
    } else {
      setCursor((prev) => shiftMonth(prev, 1));
    }
  }, [viewMode]);

  const handleJumpToday = useCallback(() => {
    const currentToday = todayIso();
    const parsed = parseLocalIsoDate(currentToday) || new Date();
    setSelectedDay(currentToday);
    setCursor(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    setTaskPage(0);
    setPickerOpen(false);
  }, []);

  const handleSelectMonthYear = useCallback(
    (year, monthIndex) => {
      const nextMonthStart = new Date(year, monthIndex, 1);
      setCursor(nextMonthStart);
      if (viewMode === "week") {
        setSelectedDay(toLocalDateString(nextMonthStart));
        setTaskPage(0);
      }
      setPickerOpen(false);
    },
    [viewMode]
  );

  const handleResetFilters = useCallback(() => {
    setStatusFilter("all");
    setPriorityFilter("all");
    setSourceFilter("all");
  }, []);

  const rescheduleTaskToDate = useCallback(
    async (task, targetDateKey) => {
      if (!task || !targetDateKey) return;
      const currentDate = toDateInput(task.metadata?.deadline);
      if (currentDate === targetDateKey) return;

      const explicitTime = toTimeInput(task.metadata?.deadline);
      const nextDeadline = explicitTime ? `${targetDateKey}T${explicitTime}` : targetDateKey;

      if (task.isVirtual) {
        await updateVirtualTaskInstance(task.id, { rescheduledTo: nextDeadline });
        return;
      }

      await updateTask(task.id, { deadline: nextDeadline });
      setNotification?.(`Scheduled for ${formatShortDate(targetDateKey)}`);
    },
    [updateVirtualTaskInstance, updateTask, setNotification]
  );

  const handleMoveToTomorrow = useCallback(
    (task) => {
      const baseDate = toDateInput(task?.metadata?.deadline) || selectedDay;
      const targetDateKey = addDaysIso(baseDate, 1);
      void rescheduleTaskToDate(task, targetDateKey);
    },
    [selectedDay, rescheduleTaskToDate]
  );

  const handleQuickAdd = useCallback(
    async (title) => {
      const clean = (title || "").trim();
      if (!clean) return;
      const targetPageId = sourceFilter.startsWith("page:")
        ? sourceFilter.slice("page:".length)
        : "system-calendar";
      const targetPriority = priorityFilter !== "all" ? priorityFilter : "medium";
      await addTaskBlock({
        title: clean,
        notes: "",
        priority: targetPriority,
        deadline: selectedDay,
        pageId: targetPageId
      });
      setTaskPage(0);
    },
    [addTaskBlock, priorityFilter, selectedDay, sourceFilter]
  );

  const handleOpenTaskModalForDay = useCallback(
    (dateKey) => {
      openTaskModal({ deadline: dateKey, pageId: "system-calendar" });
    },
    [openTaskModal]
  );

  const handleOpenRecurringCreatorForDay = useCallback(
    (dateKey) => {
      openRecurringTaskCreator({ startDate: dateKey });
    },
    [openRecurringTaskCreator]
  );

  const handleTaskDragStart = useCallback((event, task) => {
    draggedTaskRef.current = task;
    setDraggingTaskId(task.id);
    if (event?.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      try {
        event.dataTransfer.setData("application/x-stones-task", task.id);
        event.dataTransfer.setData("text/plain", task.id);
      } catch {
        // ignore synthetic dataTransfer restrictions
      }
    }
  }, []);

  const handleTaskDragEnd = useCallback(() => {
    draggedTaskRef.current = null;
    setDraggingTaskId(null);
    setDragOverDay(null);
  }, []);

  const handleDayDragOver = useCallback((event, dayKey) => {
    event.preventDefault();
    if (event?.dataTransfer) {
      event.dataTransfer.dropEffect = "move";
    }
    setDragOverDay((prev) => (prev === dayKey ? prev : dayKey));
  }, []);

  const handleDayDragLeave = useCallback((event, dayKey) => {
    const nextTarget = event?.relatedTarget;
    if (nextTarget && event?.currentTarget?.contains?.(nextTarget)) {
      return;
    }
    setDragOverDay((prev) => (prev === dayKey ? null : prev));
  }, []);

  const handleDayDrop = useCallback(
    (event, targetDateKey) => {
      event.preventDefault();
      setDragOverDay(null);

      let droppedTask = draggedTaskRef.current;
      if (!droppedTask && event?.dataTransfer) {
        const droppedId =
          event.dataTransfer.getData("application/x-stones-task") ||
          event.dataTransfer.getData("text/plain");
        if (droppedId) {
          droppedTask =
            taskBlocks.find((b) => b.id === droppedId) ||
            getVirtualTaskById(droppedId, recurringBlocks, preIndexed);
        }
      }

      draggedTaskRef.current = null;
      setDraggingTaskId(null);

      if (droppedTask) {
        void rescheduleTaskToDate(droppedTask, targetDateKey);
      }
    },
    [taskBlocks, recurringBlocks, preIndexed, rescheduleTaskToDate]
  );

  const hasOpenModal = Boolean(
    selectedTaskId ||
      taskModalParams ||
      recurringTasksOpen ||
      settingsOpen ||
      recycleBinOpen ||
      recoveryOpen ||
      archivedPagesOpen ||
      unarchiveModalPage
  );

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable ||
        target?.closest?.("[contenteditable]")
      ) {
        return;
      }

      if (pickerOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          setPickerOpen(false);
        }
        return;
      }

      if (hasOpenModal || document.querySelector(".modal-backdrop")) {
        return;
      }

      let dayDelta = 0;
      if (event.key === "ArrowLeft") dayDelta = -1;
      else if (event.key === "ArrowRight") dayDelta = 1;
      else if (event.key === "ArrowUp") dayDelta = -7;
      else if (event.key === "ArrowDown") dayDelta = 7;

      if (dayDelta !== 0) {
        event.preventDefault();
        const nextDay = addDaysIso(selectedDay, dayDelta);
        const nextDate = parseLocalIsoDate(nextDay);
        setSelectedDay(nextDay);
        setTaskPage(0);
        if (nextDate) {
          setCursor(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
        }
        return;
      }

      if (event.key === "PageUp") {
        event.preventDefault();
        handlePrev();
        return;
      }

      if (event.key === "PageDown") {
        event.preventDefault();
        handleNext();
        return;
      }

      const lower = event.key.toLowerCase();
      if (lower === "t") {
        event.preventDefault();
        handleJumpToday();
        return;
      }

      if (lower === "n") {
        event.preventDefault();
        openTaskModal({ deadline: selectedDay, pageId: "system-calendar" });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    pickerOpen,
    hasOpenModal,
    selectedDay,
    handlePrev,
    handleNext,
    handleJumpToday,
    openTaskModal
  ]);

  return (
    <div className="bento-grid">
      <CalendarHeader
        cursor={cursor}
        headerLabel={headerLabel}
        isViewingToday={isViewingToday}
        onChangeViewMode={handleChangeViewMode}
        onClosePicker={() => setPickerOpen(false)}
        onJumpToday={handleJumpToday}
        onNext={handleNext}
        onPrev={handlePrev}
        onSelectMonthYear={handleSelectMonthYear}
        onTogglePicker={() => setPickerOpen((prev) => !prev)}
        pickerOpen={pickerOpen}
        viewMode={viewMode}
      />

      <CalendarFilterBar
        activePages={activePages}
        hasActiveFilters={hasActiveFilters}
        onPriorityChange={(val) => {
          setPriorityFilter(val);
          setTaskPage(0);
        }}
        onResetFilters={handleResetFilters}
        onSourceChange={(val) => {
          setSourceFilter(val);
          setTaskPage(0);
        }}
        onStatusChange={(val) => {
          setStatusFilter(val);
          setTaskPage(0);
        }}
        priorityFilter={priorityFilter}
        sourceFilter={sourceFilter}
        statusFilter={statusFilter}
      />

      {viewMode === "week" ? (
        <CalendarWeekGrid
          cells={visibleCells}
          dragOverDay={dragOverDay}
          draggingTaskId={draggingTaskId}
          hasActiveFilters={hasActiveFilters}
          onDayDragLeave={handleDayDragLeave}
          onDayDragOver={handleDayDragOver}
          onDayDrop={handleDayDrop}
          onDeleteTask={(id) => void deleteBlock(id)}
          onMoveToTomorrow={handleMoveToTomorrow}
          onOpenTaskModal={handleOpenTaskModalForDay}
          onSelectDay={(dayKey) => {
            setSelectedDay(dayKey);
            setTaskPage(0);
          }}
          onSelectTask={setSelectedTask}
          onSkipInstance={(templateId, dateStr) =>
            void skipRepeatedTaskInstance(templateId, dateStr)
          }
          onTaskDragEnd={handleTaskDragEnd}
          onTaskDragStart={handleTaskDragStart}
          onToggleFailTask={(id) => void toggleFailTask(id)}
          onToggleTask={(id) => void toggleTask(id)}
          selectedDay={selectedDay}
          tasksByDay={tasksByDay}
          today={today}
        />
      ) : (
        <>
          <section className="bento-card hover-static span-8 flex flex-col gap-2 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba] max-sm:gap-1">
            <div className="grid grid-cols-7 gap-2 max-sm:gap-1">
              {WEEKDAY_LABELS.map((day) => (
                <div
                  className="text-center text-xs font-black uppercase text-stone-700 dark:text-[#7a7670]"
                  key={day}
                >
                  {day}
                </div>
              ))}
            </div>
            <div className="grid flex-1 grid-cols-7 auto-rows-fr gap-2 max-sm:gap-1">
              {visibleCells.map((cell) => {
                const dayTasks = tasksByDay.get(cell.key) || [];
                const isSelected = selectedDay === cell.key;
                const isToday = cell.key === today;
                const isPast = cell.key < today;
                const isDropTarget = dragOverDay === cell.key;
                return (
                  <button
                    aria-current={isToday ? "date" : undefined}
                    aria-label={`${cell.date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}, ${dayTasks.length} ${dayTasks.length === 1 ? "task" : "tasks"}`}
                    aria-pressed={isSelected}
                    className={clsx(
                      "calendar-cell flex min-h-24 flex-col items-start justify-start rounded-lg border-[3px] border-black p-2 text-left font-black shadow-[3px_3px_0_#111] transition hover:-translate-y-1 hover:shadow-[5px_5px_0_#111] dark:border-[#1e232a] dark:shadow-[2px_2px_0_#000] dark:hover:shadow-[3px_3px_0_#000]",
                      isDropTarget
                        ? "!border-dashed !border-[#ffdc4a] bg-[#fff6cc] text-black dark:!border-[#21caff] dark:bg-[#002535] dark:text-[#c8c3ba]"
                        : isSelected
                          ? "bg-[#fff6cc] text-black ring-2 ring-black ring-offset-1 hover:bg-[#ffeb99] dark:bg-[#2b1c00] dark:text-[#c8c3ba] dark:ring-[#ffdc4a] dark:ring-offset-[#12151a] dark:hover:bg-[#3d2800]"
                          : isToday
                            ? "bg-[#fff3b0] text-black hover:bg-[#ffea85] dark:bg-[#3a2600] dark:text-[#c8c3ba] dark:hover:bg-[#4d3300]"
                            : isPast
                              ? "bg-stone-100 text-stone-500 hover:bg-stone-200 dark:bg-[#0a0c0f] dark:text-[#5a5650] dark:hover:bg-[#12151a]"
                              : "bg-white text-black hover:bg-[#fff1b8] dark:bg-[#12151a] dark:text-[#c8c3ba] dark:hover:bg-[#1a1f26]",
                      !cell.inMonth && !isDropTarget && "opacity-45"
                    )}
                    data-date={cell.key}
                    key={cell.key}
                    onClick={() => {
                      setSelectedDay(cell.key);
                      setTaskPage(0);
                      if (!cell.inMonth) {
                        setCursor(new Date(cell.date.getFullYear(), cell.date.getMonth(), 1));
                      }
                    }}
                    onDragLeave={(e) => handleDayDragLeave(e, cell.key)}
                    onDragOver={(e) => handleDayDragOver(e, cell.key)}
                    onDrop={(e) => handleDayDrop(e, cell.key)}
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

          <CalendarDaySidebar
            draggingTaskId={draggingTaskId}
            hasActiveFilters={hasActiveFilters}
            onDeleteTask={(id) => void deleteBlock(id)}
            onMoveToTomorrow={handleMoveToTomorrow}
            onOpenRecurringCreator={handleOpenRecurringCreatorForDay}
            onOpenTaskModal={handleOpenTaskModalForDay}
            onPageChange={setTaskPage}
            onQuickAdd={handleQuickAdd}
            onSelectTask={setSelectedTask}
            onSkipInstance={(templateId, dateStr) =>
              void skipRepeatedTaskInstance(templateId, dateStr)
            }
            onTaskDragEnd={handleTaskDragEnd}
            onTaskDragStart={handleTaskDragStart}
            onToggleFailTask={(id) => void toggleFailTask(id)}
            onToggleTask={(id) => void toggleTask(id)}
            paginatedTasks={paginatedTasks}
            rawSelectedDayCount={rawSelectedDayCount}
            safeTaskPage={safeTaskPage}
            selectedDay={selectedDay}
            selectedTasks={selectedTasks}
            today={today}
            totalPages={totalPages}
          />
        </>
      )}

      <UnscheduledTasksDrawer
        draggingTaskId={draggingTaskId}
        hasActiveFilters={hasActiveFilters}
        onScheduleForSelectedDay={(task) => void rescheduleTaskToDate(task, selectedDay)}
        onSelectTask={setSelectedTask}
        onTaskDragEnd={handleTaskDragEnd}
        onTaskDragStart={handleTaskDragStart}
        pagesById={pagesById}
        selectedDay={selectedDay}
        tasks={filteredUnscheduledTasks}
        totalCount={allUnscheduledTasks.length}
      />
    </div>
  );
}
