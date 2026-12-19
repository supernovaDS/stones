export function RecurringTaskDeleteDialog({
  deleteMode,
  onDeleteModeChange,
  onCancel,
  onConfirm
}) {
  return (
    <div
      className="modal-backdrop z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center"
      onClick={onCancel}
    >
      <div
        className="modal-card max-w-md p-6 border-[3px] border-black bg-[#fff7e8] dark:bg-[#0c0e11] dark:border-[#1e232a] shadow-[6px_6px_0_#111] dark:shadow-[4px_4px_0_#000]"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-xl font-black text-red-500 dark:text-red-400 mb-2">
          Delete Repeating Task?
        </h3>
        <p className="text-sm font-bold mb-4 text-stone-700 dark:text-[#7a7670]">
          Are you sure you want to delete this repeating task template?
        </p>
        <div className="rounded-lg border-2 border-black dark:border-[#1e232a] bg-stone-50 dark:bg-[#12151a] p-4 grid gap-3 mb-5">
          <label className="flex items-start gap-3 text-sm font-bold cursor-pointer">
            <input
              type="radio"
              name="deleteMode"
              className="mt-1"
              checked={deleteMode === "all"}
              onChange={() => onDeleteModeChange("all")}
            />
            <span className="flex-1">
              <span className="block text-black dark:text-[#c8c3ba]">Delete everything</span>
              <span className="block text-xs text-stone-500 dark:text-[#7a7670] mt-0.5">
                This will delete all tasks past, future and present.
              </span>
            </span>
          </label>

          <hr className="border-stone-300 dark:border-[#1e232a]" />

          <label className="flex items-start gap-3 text-sm font-bold cursor-pointer">
            <input
              type="radio"
              name="deleteMode"
              className="mt-1"
              checked={deleteMode === "future_only"}
              onChange={() => onDeleteModeChange("future_only")}
            />
            <span className="flex-1">
              <span className="block text-black dark:text-[#c8c3ba]">Delete only future tasks</span>
              <span className="block text-xs text-stone-500 dark:text-[#7a7670] mt-0.5">
                This will delete only future tasks and will not delete past and present.
              </span>
            </span>
          </label>
        </div>
        <div className="flex gap-2 font-black">
          <button
            type="button"
            className="nb-button flex-1"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="nb-button danger flex-1"
            onClick={onConfirm}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
