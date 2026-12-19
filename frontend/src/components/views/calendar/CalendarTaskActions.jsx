import { clsx } from "clsx";
import { ArrowRight, SkipForward, Trash2, XCircle } from "lucide-react";
import { parseVirtualTaskId } from "../../../store/storeHelpers";

export function getTaskDisplayTitle(task) {
  const baseTitle = task.content?.title || "Untitled task";
  if (!task.isVirtual) return baseTitle;
  return task.metadata?.isRescheduled
    ? `${baseTitle} (Repeating • Rescheduled)`
    : `${baseTitle} (Repeating)`;
}

export function CalendarTaskActions({
  task,
  compact = false,
  onMoveToTomorrow,
  onSkipInstance,
  onToggleFailTask,
  onDeleteTask
}) {
  const isCompleted = Boolean(task.metadata?.completed);
  const isFailed = Boolean(task.metadata?.failed);
  const btnSize = compact ? "!h-7 !w-7" : "!h-8 !w-8";
  const iconSize = compact ? 12 : 14;

  return (
    <div className="flex flex-shrink-0 items-center gap-1">
      {!isCompleted && !isFailed && (
        <button
          aria-label="Move to tomorrow"
          className={clsx(
            "icon-button bg-white text-stone-600 dark:bg-[#12151a] dark:text-[#7a7670]",
            btnSize
          )}
          onClick={() => onMoveToTomorrow(task)}
          title="Move to next day"
          type="button"
        >
          <ArrowRight size={iconSize} />
        </button>
      )}
      {task.isVirtual && !isCompleted && !isFailed && (
        <button
          aria-label="Skip occurrence"
          className={clsx(
            "icon-button bg-white text-stone-600 dark:bg-[#12151a] dark:text-[#7a7670]",
            btnSize
          )}
          onClick={() => {
            const { templateId, dateStr } = parseVirtualTaskId(task.id);
            if (templateId && dateStr) {
              onSkipInstance(templateId, dateStr);
            }
          }}
          title="Skip occurrence"
          type="button"
        >
          <SkipForward size={iconSize} />
        </button>
      )}
      {(!isCompleted || isFailed) && (
        <button
          aria-label={isFailed ? "Unfail task" : "Fail task"}
          className={clsx(
            "icon-button",
            btnSize,
            isFailed
              ? "!bg-[#ff5a5f] !text-black border-black dark:!bg-[#5c1a1d] dark:!text-[#e8a0a2] dark:border-[#1e232a]"
              : "bg-white text-stone-600 dark:bg-[#12151a] dark:text-[#7a7670]"
          )}
          onClick={() => onToggleFailTask(task.id)}
          title={isFailed ? "Unfail task" : "Fail task"}
          type="button"
        >
          <XCircle size={iconSize} />
        </button>
      )}
      {!task.isVirtual && (
        <button
          aria-label="Delete task"
          className={clsx("icon-button danger", btnSize)}
          onClick={() => onDeleteTask(task.id)}
          title="Delete task"
          type="button"
        >
          <Trash2 size={iconSize} />
        </button>
      )}
    </div>
  );
}
