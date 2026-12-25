import { useState } from "react";
import { toDateInput, toTimeInput } from "../../utils/date";

export function TaskModal({ initialParams, onClose, onSubmit }) {
  const [title, setTitle] = useState(initialParams?.title ?? "");
  const [notes, setNotes] = useState(initialParams?.notes ?? "");
  const [priority, setPriority] = useState(initialParams?.priority ?? "medium");
  const [deadline, setDeadline] = useState(() => toDateInput(initialParams?.deadline ?? ""));
  const [time, setTime] = useState(() => initialParams?.time ?? toTimeInput(initialParams?.deadline ?? ""));
  const [fieldErrors, setFieldErrors] = useState({});

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!title.trim()) {
      nextErrors.title = "Please enter a task title.";
    }
    if (!deadline) {
      nextErrors.deadline = "Please choose a deadline date.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    onSubmit({
      title: title.trim(),
      notes: notes.trim(),
      priority,
      deadline: deadline ? (time ? `${deadline}T${time}` : deadline) : undefined,
      pageId: initialParams?.pageId,
      sourceBlockId: initialParams?.sourceBlockId
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="mb-4 text-3xl font-black">New Task</h3>
        <form noValidate onSubmit={handleSubmit} className="grid gap-4">
          <div className="grid gap-1">
            <label className="grid gap-1 text-sm font-black" htmlFor="task-modal-title">
              Title
              <input
                id="task-modal-title"
                aria-describedby={fieldErrors.title ? "task-modal-title-error" : undefined}
                aria-invalid={Boolean(fieldErrors.title)}
                autoFocus
                className="nb-input px-3 py-2 font-bold"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (fieldErrors.title) {
                    setFieldErrors((prev) => ({ ...prev, title: undefined }));
                  }
                }}
                required
              />
            </label>
            {fieldErrors.title ? (
              <p id="task-modal-title-error" className="st-field-error" role="alert">
                {fieldErrors.title}
              </p>
            ) : null}
          </div>
          <label className="grid gap-1 text-sm font-black">
            Description (optional)
            <textarea className="nb-textarea min-h-[90px] px-3 py-2 font-bold" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <label className="grid gap-1 text-sm font-black">
              Priority
              <select className="nb-select px-3 py-2 font-bold" value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <div className="grid gap-1">
              <label className="grid gap-1 text-sm font-black" htmlFor="task-modal-deadline">
                Deadline
                <input
                  id="task-modal-deadline"
                  aria-describedby={fieldErrors.deadline ? "task-modal-deadline-error" : undefined}
                  aria-invalid={Boolean(fieldErrors.deadline)}
                  type="date"
                  className="nb-input px-3 py-2 font-bold"
                  value={deadline}
                  onChange={(e) => {
                    setDeadline(e.target.value);
                    if (fieldErrors.deadline) {
                      setFieldErrors((prev) => ({ ...prev, deadline: undefined }));
                    }
                  }}
                  required
                />
              </label>
              {fieldErrors.deadline ? (
                <p id="task-modal-deadline-error" className="st-field-error" role="alert">
                  {fieldErrors.deadline}
                </p>
              ) : null}
            </div>
            <label className="col-span-2 grid gap-1 text-sm font-black max-sm:col-span-1">
              Time (optional)
              <input type="time" className="nb-input px-3 py-2 font-bold" value={time} onChange={(e) => setTime(e.target.value)} />
            </label>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" className="nb-button flex-1" onClick={onClose}>Cancel</button>
            <button type="submit" className="nb-button action flex-1">Create Task</button>
          </div>
        </form>
      </div>
    </div>
  );
}
