import {
  Calendar,
  Clock,
  Copy,
  Flame,
  ListChecks,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  StopCircle,
  Trash2
} from "lucide-react";
import { formatShortDate } from "../../../utils/date";
import { getEffectivePauseDate, getRecurrenceLabel } from "../../../utils/recurrence";

export function RecurringTaskList({
  activeTab,
  onTabChange,
  tabCounts = {},
  templates,
  statsByTemplateId = {},
  onCreate,
  onEdit,
  onDuplicate,
  onPause,
  onResume,
  onEnd,
  onRestart,
  onDelete
}) {
  return (
    <div className="grid gap-4">
      <div className="flex gap-2 mb-2 shrink-0">
        {["active", "paused", "ended"].map((tab) => (
          <button
            key={tab}
            className={`nb-button px-4 py-2 flex-1 text-xs font-black capitalize transition-all ${
              activeTab === tab ? "action" : "bg-white dark:bg-[#12151a]"
            }`}
            onClick={() => onTabChange(tab)}
            type="button"
          >
            {tab} ({tabCounts[tab] ?? 0})
          </button>
        ))}
      </div>

      {activeTab === "active" && (
        <button
          className="nb-button action w-full py-3 flex items-center justify-center gap-2 font-black"
          onClick={onCreate}
          type="button"
        >
          <Plus size={18} /> Create New Repeating Task
        </button>
      )}

      <div className="grid gap-3">
        {templates.length > 0 ? (
          templates.map((template) => {
            const pauseDate =
              activeTab === "paused" ? getEffectivePauseDate(template.metadata) : null;
            const stats = statsByTemplateId[template.id] || {};
            const hasStatHistory =
              (stats.totalDue ?? 0) > 0 ||
              (stats.completedCount ?? 0) > 0 ||
              (stats.failedCount ?? 0) > 0;

            return (
              <div
                key={template.id}
                className="flex items-center justify-between gap-4 p-4 rounded-xl border-[3px] border-[#111111] bg-white shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]"
              >
                <div className="min-w-0 flex-1">
                  <h4 className="font-black text-base text-black dark:text-[#c8c3ba] truncate">
                    {template.content.title}
                  </h4>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-[#7a7670] font-bold">
                    <span className="flex items-center gap-1">
                      <Repeat size={12} />
                      {getRecurrenceLabel(template.metadata)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar size={12} />
                      Started {formatShortDate(template.metadata?.startDate)}
                    </span>
                    {pauseDate && (
                      <span className="flex items-center gap-1 text-[#ffb84d] font-black">
                        <Pause size={12} />
                        Paused {formatShortDate(pauseDate)}
                      </span>
                    )}
                    {template.metadata?.endDate && (
                      <span className="flex items-center gap-1 text-[#ff5a5f] font-black">
                        <Calendar size={12} />
                        {activeTab === "ended" ? "Ended" : "Ends"} {formatShortDate(template.metadata.endDate)}
                      </span>
                    )}
                    {template.metadata?.deadlineTime && (
                      <span className="flex items-center gap-1">
                        <Clock size={12} />
                        At {template.metadata.deadlineTime}
                      </span>
                    )}
                    {template.content?.subtasks && template.content.subtasks.length > 0 && (
                      <span className="flex items-center gap-1 text-[#ffb84d] font-black">
                        <ListChecks size={12} />
                        {template.content.subtasks.length} subtasks
                      </span>
                    )}
                    {(stats.currentStreak ?? 0) > 0 && (
                      <span className="flex items-center gap-1 text-amber-600 dark:text-[#ffdc4a] font-black">
                        <Flame size={12} />
                        {stats.currentStreak}d streak
                      </span>
                    )}
                    {hasStatHistory && (
                      <span>
                        {stats.completedCount ?? 0} done · {stats.completionRate ?? 0}%
                      </span>
                    )}
                    {activeTab === "active" && stats.nextOccurrence && (
                      <span>Next {formatShortDate(stats.nextOccurrence)}</span>
                    )}
                  </div>
                </div>

                <div className="flex gap-1.5 shrink-0">
                  {activeTab !== "ended" && (
                    <button
                      className="icon-button"
                      onClick={() => onEdit(template.id)}
                      title="Edit template"
                      type="button"
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                  {activeTab === "active" && (
                    <>
                      <button
                        className="icon-button"
                        onClick={() => onDuplicate?.(template.id)}
                        title="Duplicate schedule"
                        type="button"
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        className="icon-button"
                        onClick={() => onPause(template.id)}
                        title="Pause task"
                        type="button"
                      >
                        <Pause size={14} />
                      </button>
                    </>
                  )}
                  {activeTab === "paused" && (
                    <button
                      className="icon-button"
                      onClick={() => onResume(template.id)}
                      title="Resume task"
                      type="button"
                    >
                      <Play size={14} />
                    </button>
                  )}
                  {activeTab !== "ended" && (
                    <button
                      className="icon-button danger"
                      onClick={() => onEnd(template.id)}
                      title="End task"
                      type="button"
                    >
                      <StopCircle size={14} />
                    </button>
                  )}
                  {activeTab === "ended" && (
                    <button
                      className="icon-button"
                      onClick={() => onRestart?.(template.id)}
                      title="Restart schedule"
                      type="button"
                    >
                      <RotateCcw size={14} />
                    </button>
                  )}
                  {(activeTab === "paused" || activeTab === "ended") && (
                    <button
                      className="icon-button danger"
                      onClick={() => onDelete(template.id)}
                      title={activeTab === "ended" ? "Delete permanently" : "Delete schedule"}
                      type="button"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        ) : (
          <div className="rounded-lg border-[3px] border-dashed border-black dark:border-[#1e232a] px-4 py-12 text-center text-stone-600 dark:text-[#7a7670] font-black">
            No {activeTab} repeating task schedules configured yet.
          </div>
        )}
      </div>
    </div>
  );
}
