import { clsx } from "clsx";
import { ChevronDown, ChevronLeft, ChevronRight, Columns3, LayoutGrid } from "lucide-react";
import { useEffect, useState } from "react";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];

export function CalendarHeader({
  cursor,
  viewMode,
  headerLabel,
  isViewingToday,
  pickerOpen,
  onTogglePicker,
  onClosePicker,
  onPrev,
  onNext,
  onSelectMonthYear,
  onJumpToday,
  onChangeViewMode
}) {
  const [pickerYear, setPickerYear] = useState(() => cursor.getFullYear());

  useEffect(() => {
    if (pickerOpen) {
      setPickerYear(cursor.getFullYear());
    }
  }, [pickerOpen, cursor]);

  const activeYear = cursor.getFullYear();
  const activeMonth = cursor.getMonth();

  return (
    <div className="calendar-header bento-card hover-static span-12 flex flex-wrap items-center justify-between gap-3 bg-white p-4 text-black dark:bg-[#12151a] dark:text-[#c8c3ba]">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <button
          aria-label={viewMode === "week" ? "Previous week" : "Previous month"}
          className="icon-button shrink-0"
          onClick={onPrev}
          title={viewMode === "week" ? "Previous week" : "Previous month"}
          type="button"
        >
          <ChevronLeft size={16} />
        </button>

        <div className="relative min-w-0 flex-1 flex justify-center">
          <button
            aria-expanded={pickerOpen}
            aria-haspopup="dialog"
            className="inline-flex max-w-full items-center gap-2 rounded-lg border-2 border-transparent px-3 py-1 transition hover:border-black hover:bg-[#fff6cc] dark:hover:border-[#1e232a] dark:hover:bg-[#1a1f26]"
            onClick={onTogglePicker}
            title="Jump to month and year"
            type="button"
          >
            <h3 className="min-w-0 truncate text-center text-2xl font-black sm:text-3xl">
              {headerLabel}
            </h3>
            <ChevronDown
              size={18}
              className={clsx("shrink-0 transition-transform", pickerOpen && "rotate-180")}
            />
          </button>

          {pickerOpen ? (
            <>
              <div className="fixed inset-0 z-40" onClick={onClosePicker} />
              <div
                aria-label="Choose month and year"
                className="absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 rounded-lg border-[3px] border-black bg-[#fffdf6] p-3 shadow-[5px_5px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[4px_4px_0_#000]"
                role="dialog"
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <button
                    aria-label="Previous year"
                    className="icon-button !h-8 !w-8"
                    onClick={() => setPickerYear((y) => y - 1)}
                    title="Previous year"
                    type="button"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="text-base font-black">{pickerYear}</span>
                  <button
                    aria-label="Next year"
                    className="icon-button !h-8 !w-8"
                    onClick={() => setPickerYear((y) => y + 1)}
                    title="Next year"
                    type="button"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {MONTH_NAMES.map((label, monthIdx) => {
                    const isCurrent = pickerYear === activeYear && monthIdx === activeMonth;
                    return (
                      <button
                        aria-pressed={isCurrent}
                        className={clsx(
                          "rounded-md border-2 border-black py-1.5 text-xs font-black transition dark:border-[#1e232a]",
                          isCurrent
                            ? "bg-[#ffdc4a] text-black shadow-[2px_2px_0_#111] dark:bg-[#523600] dark:text-[#ffdc4a] dark:shadow-[1px_1px_0_#000]"
                            : "bg-white text-black hover:bg-[#fff1b8] dark:bg-[#181c22] dark:text-[#c8c3ba] dark:hover:bg-[#1a1f26]"
                        )}
                        key={label}
                        onClick={() => onSelectMonthYear(pickerYear, monthIdx)}
                        type="button"
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <span aria-hidden="true" className="hidden" />
          )}
        </div>

        <button
          aria-label={viewMode === "week" ? "Next week" : "Next month"}
          className="icon-button shrink-0"
          onClick={onNext}
          title={viewMode === "week" ? "Next week" : "Next month"}
          type="button"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
        <button
          className="nb-button primary !min-h-0 h-9 px-3 text-xs font-black"
          disabled={isViewingToday}
          onClick={onJumpToday}
          title="Jump to today (T)"
          type="button"
        >
          Today
        </button>

        <div
          aria-label="Calendar view mode"
          className="inline-flex rounded-lg border-[3px] border-black bg-stone-100 p-0.5 shadow-[3px_3px_0_#111] dark:border-[#1e232a] dark:bg-[#0c0e11] dark:shadow-[2px_2px_0_#000]"
          role="group"
        >
          <button
            aria-pressed={viewMode === "month"}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-black transition",
              viewMode === "month"
                ? "bg-[#ffdc4a] text-black dark:bg-[#523600] dark:text-[#ffdc4a]"
                : "text-stone-700 hover:text-black dark:text-[#7a7670] dark:hover:text-[#c8c3ba]"
            )}
            onClick={() => onChangeViewMode("month")}
            type="button"
          >
            <LayoutGrid size={14} />
            Month
          </button>
          <button
            aria-pressed={viewMode === "week"}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-black transition",
              viewMode === "week"
                ? "bg-[#ffdc4a] text-black dark:bg-[#523600] dark:text-[#ffdc4a]"
                : "text-stone-700 hover:text-black dark:text-[#7a7670] dark:hover:text-[#c8c3ba]"
            )}
            onClick={() => onChangeViewMode("week")}
            type="button"
          >
            <Columns3 size={14} />
            Week
          </button>
          <span aria-hidden="true" className="hidden" />
        </div>
      </div>
    </div>
  );
}
