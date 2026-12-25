import { useEffect, useMemo, useRef, useState } from "react";
import { Repeat, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store/useAppStore";
import { createId } from "../../store/storeHelpers";
import { todayIso, toDateInput } from "../../utils/date";
import { RecurringTaskDeleteDialog } from "./recurring/RecurringTaskDeleteDialog";
import { RecurringTaskForm } from "./recurring/RecurringTaskForm";
import { RecurringTaskList } from "./recurring/RecurringTaskList";

export function RecurringTasksModal({ onClose }) {
  const {
    blocks,
    addRepeatedTask,
    editRepeatedTaskInstance,
    deleteRepeatedTask,
    pauseRepeatedTask,
    resumeRepeatedTask,
    endRepeatedTask,
    editingRepeatedTaskId,
    setEditingRepeatedTaskId,
    setError
  } = useAppStore(
    useShallow((state) => ({
      blocks: state.blocks,
      addRepeatedTask: state.addRepeatedTask,
      editRepeatedTaskInstance: state.editRepeatedTaskInstance,
      deleteRepeatedTask: state.deleteRepeatedTask,
      pauseRepeatedTask: state.pauseRepeatedTask,
      resumeRepeatedTask: state.resumeRepeatedTask,
      endRepeatedTask: state.endRepeatedTask,
      editingRepeatedTaskId: state.editingRepeatedTaskId,
      setEditingRepeatedTaskId: state.setEditingRepeatedTaskId,
      setError: state.setError
    }))
  );

  const [activeTab, setActiveTab] = useState("active");

  const templates = useMemo(
    () =>
      blocks.filter(
        (b) =>
          b.type === "recurring_template" &&
          !b.deleted &&
          !b.metadata?.isArchived &&
          (b.metadata?.status || "active") === activeTab
      ),
    [blocks, activeTab]
  );

  // Form states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState("medium");
  const [recurrence, setRecurrence] = useState("daily");
  const [customInterval, setCustomInterval] = useState("1");
  const [customUnit, setCustomUnit] = useState("days");
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState("");
  const [deadlineTime, setDeadlineTime] = useState("");
  const [subtasks, setSubtasks] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});

  // Delete modal states
  const [deletingTemplateId, setDeletingTemplateId] = useState(null);
  const [deleteMode, setDeleteMode] = useState("future_only");

  // Track which template ID has already been hydrated into the form so background
  // blocks updates never overwrite in-progress user edits.
  const hydratedEditIdRef = useRef(null);

  const resetFormFields = () => {
    setTitle("");
    setNotes("");
    setPriority("medium");
    setRecurrence("daily");
    setCustomInterval("1");
    setCustomUnit("days");
    setStartDate(todayIso());
    setEndDate("");
    setDeadlineTime("");
    setSubtasks([]);
    setFieldErrors({});
  };

  useEffect(() => {
    return () => {
      setEditingRepeatedTaskId(null);
    };
  }, [setEditingRepeatedTaskId]);

  useEffect(() => {
    if (!editingRepeatedTaskId) {
      hydratedEditIdRef.current = null;
      return;
    }
    if (hydratedEditIdRef.current === editingRepeatedTaskId) {
      return;
    }

    const template = blocks.find(
      (t) => t.id === editingRepeatedTaskId && t.type === "recurring_template"
    );
    if (!template) return;

    hydratedEditIdRef.current = editingRepeatedTaskId;
    setTitle(template.content?.title || "");
    setNotes(template.content?.notes || "");
    setPriority(template.metadata?.priority || "medium");
    setRecurrence(template.metadata?.recurrence || "daily");
    setCustomInterval(String(Math.max(1, Number(template.metadata?.customInterval || 1))));
    setCustomUnit(template.metadata?.customUnit || "days");
    setStartDate(
      template.metadata?.startDate
        ? toDateInput(template.metadata.startDate) || todayIso()
        : todayIso()
    );
    setEndDate(template.metadata?.endDate ? toDateInput(template.metadata.endDate) : "");
    setDeadlineTime(template.metadata?.deadlineTime || "");
    setSubtasks((template.content?.subtasks || []).map((s) => ({ ...s })));
    setIsFormOpen(true);
  }, [editingRepeatedTaskId, blocks]);

  const handleOpenCreate = () => {
    hydratedEditIdRef.current = null;
    setEditingRepeatedTaskId(null);
    resetFormFields();
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    hydratedEditIdRef.current = null;
    setIsFormOpen(false);
    setEditingRepeatedTaskId(null);
    resetFormFields();
  };

  const handleAddSubtask = () => {
    setSubtasks((prev) => [...prev, { id: createId("subtask"), text: "", completed: false }]);
  };

  const handleUpdateSubtask = (id, text) => {
    setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)));
  };

  const handleDeleteSubtask = (id) => {
    setSubtasks((prev) => prev.filter((s) => s.id !== id));
  };

  const clampCustomInterval = () => {
    const parsed = parseInt(customInterval, 10);
    const safe = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
    setCustomInterval(String(safe));
    return safe;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!title.trim()) {
      nextErrors.title = "Please enter a task title.";
    }
    if (!startDate) {
      nextErrors.startDate = "Please select a start date.";
    }
    if (endDate && startDate && endDate < startDate) {
      nextErrors.endDate = "End date cannot be earlier than start date.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError(nextErrors.title || nextErrors.startDate || nextErrors.endDate);
      return;
    }
    setFieldErrors({});

    const cleanSubtasks = subtasks
      .map((s) => ({
        id: s.id || createId("subtask"),
        text: (s.text || "").trim(),
        completed: false
      }))
      .filter((s) => s.text.length > 0);

    const intervalValue = recurrence === "custom" ? clampCustomInterval() : undefined;

    const taskData = {
      title: title.trim(),
      notes: notes.trim(),
      priority,
      recurrence,
      customInterval: intervalValue,
      customUnit: recurrence === "custom" ? customUnit : undefined,
      startDate,
      endDate: endDate || null,
      deadlineTime: deadlineTime || null,
      subtasks: cleanSubtasks
    };

    if (editingRepeatedTaskId) {
      await editRepeatedTaskInstance(editingRepeatedTaskId, taskData);
    } else {
      await addRepeatedTask(taskData);
    }
    handleCloseForm();
  };

  const handleOpenDelete = (id) => {
    setDeleteMode("future_only");
    setDeletingTemplateId(id);
  };

  const handleConfirmDelete = async () => {
    if (!deletingTemplateId) return;
    const isAll = deleteMode === "all";
    await deleteRepeatedTask(deletingTemplateId, {
      completed: isAll,
      failed: isAll,
      due: isAll
    });
    setDeletingTemplateId(null);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card w-[min(90vw,720px)] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Repeat className="text-[#21caff] dark:text-[#00c0ff]" size={24} />
            <h2 className="text-2xl font-black">
              {isFormOpen
                ? editingRepeatedTaskId
                  ? "Edit Recurring Task"
                  : "New Recurring Task"
                : "Recurring Tasks"}
            </h2>
          </div>
          <button className="icon-button" onClick={onClose} title="Close" type="button">
            <X size={16} />
          </button>
        </div>

        {isFormOpen ? (
          <RecurringTaskForm
            isEditing={Boolean(editingRepeatedTaskId)}
            title={title}
            onTitleChange={(val) => {
              setTitle(val);
              if (fieldErrors.title) {
                setFieldErrors((prev) => ({ ...prev, title: undefined }));
              }
            }}
            notes={notes}
            onNotesChange={setNotes}
            priority={priority}
            onPriorityChange={setPriority}
            recurrence={recurrence}
            onRecurrenceChange={setRecurrence}
            customInterval={customInterval}
            onCustomIntervalChange={setCustomInterval}
            onCustomIntervalBlur={clampCustomInterval}
            customUnit={customUnit}
            onCustomUnitChange={setCustomUnit}
            startDate={startDate}
            onStartDateChange={(val) => {
              setStartDate(val);
              if (fieldErrors.startDate || fieldErrors.endDate) {
                setFieldErrors((prev) => ({ ...prev, startDate: undefined, endDate: undefined }));
              }
            }}
            endDate={endDate}
            onEndDateChange={(val) => {
              setEndDate(val);
              if (fieldErrors.endDate) {
                setFieldErrors((prev) => ({ ...prev, endDate: undefined }));
              }
            }}
            deadlineTime={deadlineTime}
            onDeadlineTimeChange={setDeadlineTime}
            subtasks={subtasks}
            onAddSubtask={handleAddSubtask}
            onUpdateSubtask={handleUpdateSubtask}
            onDeleteSubtask={handleDeleteSubtask}
            fieldErrors={fieldErrors}
            onCancel={handleCloseForm}
            onSubmit={handleSubmit}
          />
        ) : (
          <RecurringTaskList
            activeTab={activeTab}
            onTabChange={setActiveTab}
            templates={templates}
            onCreate={handleOpenCreate}
            onEdit={(id) => setEditingRepeatedTaskId(id)}
            onPause={(id) => void pauseRepeatedTask(id)}
            onResume={(id) => void resumeRepeatedTask(id)}
            onEnd={(id) => void endRepeatedTask(id)}
            onDelete={handleOpenDelete}
          />
        )}
      </div>

      {deletingTemplateId && (
        <RecurringTaskDeleteDialog
          deleteMode={deleteMode}
          onDeleteModeChange={setDeleteMode}
          onCancel={() => setDeletingTemplateId(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
