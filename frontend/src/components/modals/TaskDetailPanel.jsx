import { Check, RotateCcw, SkipForward, Trash2, Workflow, X, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/useAppStore";
import { formatShortDate, toInputDate } from "../../utils/date";
import { getArchivedPageIds } from "../../utils/helpers";
import { IconButton, Checkbox } from "../ui";
import { getVirtualTaskById } from "../../utils/recurrence";
import { parseVirtualTaskId } from "../../store/storeHelpers";

function createsDependencyCycle(taskId, candidateId, depsByTaskId) {
  if (!taskId || !candidateId) return false;
  if (candidateId === taskId) return true;

  const visited = new Set();
  const queue = [candidateId];
  while (queue.length > 0) {
    const currentId = queue.shift();
    if (currentId === taskId) return true;
    if (!currentId || visited.has(currentId)) continue;
    visited.add(currentId);
    const deps = depsByTaskId.get(currentId);
    if (Array.isArray(deps)) {
      for (const depId of deps) {
        if (depId === taskId) return true;
        if (!visited.has(depId)) queue.push(depId);
      }
    }
  }
  return false;
}

export function TaskDetailPanel() {
  const {
    addSubtask,
    blocks,
    deleteBlock,
    deleteSubtask,
    pages,
    selectedTaskId,
    setActivePage,
    setSelectedTask,
    setTaskDependencies,
    skipRepeatedTaskInstance,
    toggleTask,
    toggleFailTask,
    updateSubtask,
    updateTask,
    updateVirtualTaskInstance
  } = useAppStore(
    useShallow((state) => ({
      addSubtask: state.addSubtask,
      blocks: state.blocks,
      deleteBlock: state.deleteBlock,
      deleteSubtask: state.deleteSubtask,
      pages: state.pages,
      selectedTaskId: state.selectedTaskId,
      setActivePage: state.setActivePage,
      setSelectedTask: state.setSelectedTask,
      setTaskDependencies: state.setTaskDependencies,
      skipRepeatedTaskInstance: state.skipRepeatedTaskInstance,
      toggleTask: state.toggleTask,
      toggleFailTask: state.toggleFailTask,
      updateSubtask: state.updateSubtask,
      updateTask: state.updateTask,
      updateVirtualTaskInstance: state.updateVirtualTaskInstance
    }))
  );
  const panelRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (panelRef.current && panelRef.current.contains(event.target)) {
        return;
      }
      if (
        event.target.closest?.('[data-prevent-outside-close="true"]') ||
        event.target.closest?.(".prevent-outside-close") ||
        event.target.closest?.(".block-context-menu") ||
        event.target.closest?.(".modal-backdrop") ||
        event.target.closest?.("[data-sonner-toaster]")
      ) {
        return;
      }
      setSelectedTask(undefined);
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [setSelectedTask]);

  const { task, isVirtual } = useMemo(() => {
    if (!selectedTaskId) return { task: null, isVirtual: false };
    const parsed = parseVirtualTaskId(selectedTaskId);
    if (parsed.isVirtual && parsed.dateStr) {
      return {
        task: getVirtualTaskById(selectedTaskId, blocks),
        isVirtual: true
      };
    }
    return {
      task: blocks.find((block) => block.id === selectedTaskId) || null,
      isVirtual: false
    };
  }, [blocks, selectedTaskId]);

  const archivedPageIds = useMemo(() => getArchivedPageIds(pages), [pages]);

  const { otherTasks, cycleCandidateIds } = useMemo(() => {
    if (!task || task.type !== "task" || isVirtual) {
      return { otherTasks: [], cycleCandidateIds: new Set() };
    }
    const depsByTaskId = new Map();
    const candidates = [];
    for (const block of blocks) {
      if (block.type !== "task" || block.deleted) continue;
      depsByTaskId.set(block.id, block.content?.dependencyIds ?? []);
      if (
        block.id !== task.id &&
        !block.metadata?.archived &&
        !archivedPageIds.has(block.pageId)
      ) {
        candidates.push(block);
      }
    }
    const cycleIds = new Set();
    for (const candidate of candidates) {
      if (createsDependencyCycle(task.id, candidate.id, depsByTaskId)) {
        cycleIds.add(candidate.id);
      }
    }
    return { otherTasks: candidates, cycleCandidateIds: cycleIds };
  }, [task, isVirtual, blocks, archivedPageIds]);

  if (!task || task.type !== "task") return null;
  const page = pages.find((item) => item.id === task.pageId);
  const source = blocks.find((block) => block.id === task.sourceBlockId);
  const dependencies = task.content.dependencyIds ?? [];

  return (
    <aside ref={panelRef} className="task-detail-panel flex flex-col fixed inset-y-0 right-0 z-30 w-[430px] max-w-full border-l-[3px] border-black bg-[#fff7e8] shadow-[-4px_0_0_#111] dark:border-[#1e232a] dark:bg-[#0c0e11] dark:shadow-[-3px_0_0_#000]">
      <div className="flex shrink-0 items-center justify-between gap-3 p-5 pb-2">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-wide text-stone-600 dark:text-[#7a7670]">
            {isVirtual ? "Repeating Task Details" : "Task details"}
          </p>
          <h3 className="truncate text-xl font-black">
            {page?.title ?? (isVirtual ? "Repeating Schedule" : task.pageId === "system-calendar" ? "Calendar" : "Workspace")}
          </h3>
        </div>
        <IconButton icon={X} title="Close details" onClick={() => setSelectedTask(undefined)} />
      </div>
      <div className="grid content-start flex-1 gap-4 overflow-auto p-5 pt-2">
        <label className="grid gap-1 text-sm font-black">
          Title
          <input 
            disabled={isVirtual} 
            className="nb-input w-full px-3 py-2 font-bold disabled:opacity-85" 
            onChange={(event) => void updateTask(task.id, { title: event.target.value })} 
            value={task.content.title} 
          />
        </label>
        <label className="grid gap-1 text-sm font-black">
          Notes
          <textarea 
            className="nb-textarea w-full min-h-24 px-3 py-2 font-bold" 
            onChange={(event) => {
              if (isVirtual) {
                void updateVirtualTaskInstance(task.id, { notes: event.target.value });
              } else {
                void updateTask(task.id, { notes: event.target.value });
              }
            }} 
            value={task.content.notes ?? ""} 
          />
        </label>
        <label className="grid gap-1 text-sm font-black">
          Priority
          <select 
            disabled={isVirtual} 
            className="nb-select w-full px-3 py-2 font-bold disabled:opacity-85" 
            onChange={(event) => void updateTask(task.id, { priority: event.target.value })} 
            value={task.metadata.priority ?? "medium"}
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <div className="grid gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-black">
              {isVirtual ? "Occurrence Date / Time" : "Deadline"}
            </span>
            {isVirtual && task.metadata.isRescheduled && (
              <button
                className="inline-flex items-center gap-1 text-xs font-black text-amber-700 hover:underline dark:text-amber-400"
                onClick={() => void updateVirtualTaskInstance(task.id, { rescheduledTo: "" })}
                title="Reset to original scheduled date"
                type="button"
              >
                <RotateCcw size={12} /> Reset ({formatShortDate(task.metadata.rescheduledFrom)})
              </button>
            )}
          </div>
          <input 
            aria-label={isVirtual ? "Occurrence Date / Time" : "Deadline"}
            className="nb-input w-full px-3 py-2 font-bold" 
            onChange={(event) => {
              if (isVirtual) {
                void updateVirtualTaskInstance(task.id, { rescheduledTo: event.target.value });
              } else {
                void updateTask(task.id, { deadline: event.target.value });
              }
            }} 
            type="datetime-local" 
            value={toInputDate(task.metadata.deadline)} 
          />
        </div>

        {!isVirtual && (
          <label className="grid gap-1 text-sm font-black">
            Reminder
            <input 
              className="nb-input w-full px-3 py-2 font-bold" 
              onChange={(event) => void updateTask(task.id, { reminderAt: event.target.value })} 
              type="datetime-local" 
              value={toInputDate(task.metadata.reminderAt)} 
            />
          </label>
        )}

        {task.metadata.completed && task.metadata.completedAt && (
          <div className="grid gap-1 text-sm font-black bg-emerald-100/50 dark:bg-emerald-950/20 border-2 border-emerald-500 rounded-lg p-3">
            <span className="text-xs text-emerald-800 dark:text-[#6fd09a] uppercase">Completed On</span>
            <span className="text-sm font-bold text-stone-800 dark:text-[#c8c3ba]">
              {new Date(task.metadata.completedAt).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short"
              })}
            </span>
          </div>
        )}
        
        <section className="grid gap-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-black">Subtasks</h4>
            <button className="nb-button min-h-0 px-3 py-1 text-xs" onClick={() => void addSubtask(task.id)} type="button">Add</button>
          </div>
          {(task.content.subtasks ?? []).map((subtask) => (
            <div className="flex items-center gap-2" key={subtask.id}>
              <Checkbox checked={subtask.completed} onChange={(event) => void updateSubtask(task.id, subtask.id, { completed: event.target.checked })} />
              <input className="min-w-0 flex-1 bg-transparent text-sm font-bold outline-none" onChange={(event) => void updateSubtask(task.id, subtask.id, { text: event.target.value })} value={subtask.text} />
              <IconButton danger icon={X} title="Delete subtask" onClick={() => void deleteSubtask(task.id, subtask.id)} />
            </div>
          ))}
        </section>

        {!isVirtual && otherTasks.length > 0 && (
          <section className="grid gap-2">
            <h4 className="text-sm font-black">Dependencies</h4>
            <div className="max-h-36 overflow-auto rounded-lg border-[3px] border-black bg-white p-2 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
              {otherTasks.map((candidate) => {
                const isChecked = dependencies.includes(candidate.id);
                const wouldCycle = !isChecked && cycleCandidateIds.has(candidate.id);
                return (
                  <label
                    className={`flex items-center gap-2 py-1 text-sm ${wouldCycle ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                    key={candidate.id}
                    title={wouldCycle ? "Would create a circular dependency" : undefined}
                  >
                    <Checkbox
                      checked={isChecked}
                      disabled={wouldCycle}
                      onChange={(event) => {
                        if (wouldCycle) return;
                        const next = event.target.checked
                          ? [...dependencies, candidate.id]
                          : dependencies.filter((id) => id !== candidate.id);
                        void setTaskDependencies(task.id, next);
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate">{candidate.content.title || "Untitled task"}</span>
                    {wouldCycle && (
                      <span className="shrink-0 text-[10px] font-black uppercase text-red-600 dark:text-red-400">
                        Cycle
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </section>
        )}
        
        <div className="flex flex-wrap gap-2">
          <button className="nb-button action flex-1" onClick={() => void toggleTask(task.id)} type="button"><Check size={16} />{task.metadata.completed ? "Mark Open" : "Mark Complete"}</button>
          {(!task.metadata.completed || task.metadata.failed) && (
            <button className="nb-button flex-1" onClick={() => void toggleFailTask(task.id)} type="button"><XCircle size={16} />{task.metadata.failed ? "Unfail Task" : "Fail Task"}</button>
          )}
          {isVirtual && !task.metadata.completed && !task.metadata.failed && (
            <button
              className="nb-button flex-1"
              onClick={() => {
                const { templateId, dateStr } = parseVirtualTaskId(task.id);
                if (templateId && dateStr) {
                  void skipRepeatedTaskInstance(templateId, dateStr);
                }
              }}
              title="Skip this occurrence without failing"
              type="button"
            >
              <SkipForward size={16} /> Skip
            </button>
          )}
        </div>
        {!isVirtual && (
          <button
            className="nb-button danger w-full flex items-center justify-center gap-2"
            onClick={() => {
              void deleteBlock(task.id);
              setSelectedTask(undefined);
            }}
            type="button"
          >
            <Trash2 size={16} /> Delete Task
          </button>
        )}
        {source?.type === "note" ? <div className="rounded-lg border-[3px] border-black bg-[#fff1b8] p-3 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]"><p className="mb-1 text-xs font-black uppercase tracking-wide text-stone-600 dark:text-[#7a7670]">Source note</p><p className="line-clamp-4 text-sm font-bold text-stone-700 dark:text-[#7a7670]">{source.content.text}</p></div> : null}
        {!isVirtual && task.pageId !== "system-calendar" && page && !page.archived && (
          <button className="nb-button" onClick={() => { setActivePage(task.pageId); setSelectedTask(undefined); }} type="button"><Workflow size={16} />Open Page</button>
        )}
      </div>
    </aside>
  );
}
