import { useLayoutEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { X, LogOut, User, Moon, Sun, Trash2, Archive } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { useAuth } from "../../contexts/AuthContext";
import { useAppStore } from "../../store/useAppStore";
import { SyncStatusIndicator } from "../sync/SyncStatusIndicator";

const DENSITY_TABS = [
  { id: "comfortable", label: "Comfortable" },
  { id: "compact", label: "Compact" }
];

export function SettingsModal({ syncStatus }) {
  const {
    theme,
    setTheme,
    density,
    setDensity,
    setSettingsOpen,
    setRecycleBinOpen,
    setArchivedPagesOpen,
    archivedCount
  } = useAppStore(
    useShallow((state) => ({
      theme: state.theme,
      setTheme: state.setTheme,
      density: state.density,
      setDensity: state.setDensity,
      setSettingsOpen: state.setSettingsOpen,
      setRecycleBinOpen: state.setRecycleBinOpen,
      setArchivedPagesOpen: state.setArchivedPagesOpen,
      archivedCount: state.pages.filter((p) => p.archived).length
    }))
  );
  const { user, signOut } = useAuth();
  const tablistRef = useRef(null);
  const tabRefs = useRef([]);
  const activeDensityIdx = density === "compact" ? 1 : 0;
  const prevDensityIdxRef = useRef(activeDensityIdx);
  const [glider, setGlider] = useState({ ready: false, left: 0, right: 0, dir: "" });

  useLayoutEffect(() => {
    const syncGlider = (animate) => {
      const tablist = tablistRef.current;
      const activeTab = tabRefs.current[activeDensityIdx];
      if (!tablist || !activeTab || tablist.clientWidth <= 0) return;

      const left = activeTab.offsetLeft;
      const right = Math.max(0, tablist.clientWidth - (activeTab.offsetLeft + activeTab.offsetWidth));
      const prevIdx = prevDensityIdxRef.current;
      const dir =
        animate && activeDensityIdx !== prevIdx
          ? activeDensityIdx > prevIdx
            ? "dir-right"
            : "dir-left"
          : "";

      prevDensityIdxRef.current = activeDensityIdx;
      setGlider({ ready: true, left, right, dir });
    };

    syncGlider(true);
    const onResize = () => syncGlider(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeDensityIdx]);

  return (
    <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
      <div className="modal-card w-[min(90vw,600px)] max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-black">Settings</h2>
          <button
            className="icon-button"
            onClick={() => setSettingsOpen(false)}
            type="button"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {user && (
          <div className="mb-8">
            <p className="mb-4 text-sm font-black uppercase tracking-wide text-stone-700 dark:text-[#7a7670]">
              Account
            </p>
            <div className="settings-option-card flex flex-wrap items-center justify-between gap-4 rounded-xl border-[3px] border-[#111111] bg-white p-4 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-lg border-2 border-black bg-[#ffdc4a] dark:border-[#1e232a] dark:bg-[#3d2800]">
                  <User size={18} />
                </div>
                <div>
                  <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">Signed in as</p>
                  <p className="text-sm font-black">{user.email}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SyncStatusIndicator status={syncStatus} onSync={() => syncStatus?.syncNow?.()} />
                <button
                  className="nb-button danger"
                  onClick={() => void signOut()}
                  type="button"
                >
                  <LogOut size={16} /> Logout
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-8">
          <p className="mb-4 text-sm font-black uppercase tracking-wide text-stone-700 dark:text-[#7a7670]">
            Appearance
          </p>
          <div className="grid gap-3">
            <div className="settings-option-card flex flex-wrap items-center justify-between gap-3 rounded-xl border-[3px] border-[#111111] bg-white p-4 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
              <div>
                <p className="text-base font-black">Theme Mode</p>
                <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">Toggle light or dark interface</p>
              </div>
              <button
                className="nb-button settings-action-btn"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                type="button"
              >
                {theme === "dark" ? <Sun size={16} className="shrink-0" /> : <Moon size={16} className="shrink-0" />}
                {theme === "dark" ? "Light Mode" : "Dark Mode"}
              </button>
            </div>

            <div className="settings-option-card flex flex-wrap items-center justify-between gap-3 rounded-xl border-[3px] border-[#111111] bg-white p-4 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
              <div>
                <p className="text-base font-black">Layout Density</p>
                <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">Toggle comfortable or compact style</p>
              </div>
              <div className="st-tabs">
                <div
                  ref={tablistRef}
                  className={clsx("st-tablist", glider.ready && "has-glider", glider.dir)}
                  role="tablist"
                  aria-label="Layout density"
                  style={
                    glider.ready
                      ? {
                          "--glider-left": `${glider.left}px`,
                          "--glider-right": `${glider.right}px`
                        }
                      : undefined
                  }
                >
                  <span className="st-tab-glider" aria-hidden="true" />
                  {DENSITY_TABS.map((option, index) => {
                    const isSelected = activeDensityIdx === index;
                    return (
                      <button
                        key={option.id}
                        ref={(el) => {
                          tabRefs.current[index] = el;
                        }}
                        aria-selected={isSelected}
                        className="st-tab"
                        data-density-option={option.id}
                        onClick={() => void setDensity(option.id)}
                        onKeyDown={(event) => {
                          if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
                          event.preventDefault();
                          const delta = event.key === "ArrowRight" ? 1 : -1;
                          const nextIdx = (index + delta + DENSITY_TABS.length) % DENSITY_TABS.length;
                          void setDensity(DENSITY_TABS[nextIdx].id);
                          tabRefs.current[nextIdx]?.focus();
                        }}
                        role="tab"
                        tabIndex={isSelected ? 0 : -1}
                        type="button"
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8">
          <p className="mb-4 text-sm font-black uppercase tracking-wide text-stone-700 dark:text-[#7a7670]">
            Data & Storage
          </p>
          <div className="grid gap-3">
            <div className="settings-option-card flex flex-wrap items-center justify-between gap-3 rounded-xl border-[3px] border-[#111111] bg-white p-4 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-base font-black">Archived Pages</p>
                  {archivedCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full border border-black bg-[#ffdc4a] text-[10px] font-black dark:border-[#1e232a] dark:bg-[#3d2800] dark:text-[#ffdc4a]">
                      {archivedCount}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">View and restore archived pages</p>
              </div>
              <button
                className="nb-button settings-action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setArchivedPagesOpen(true);
                  setSettingsOpen(false);
                }}
                type="button"
              >
                <Archive size={16} className="shrink-0" /> Open Archive
              </button>
            </div>

            <div className="settings-option-card flex flex-wrap items-center justify-between gap-3 rounded-xl border-[3px] border-[#111111] bg-white p-4 shadow-[4px_4px_0_#111] dark:border-[#1e232a] dark:bg-[#12151a] dark:shadow-[3px_3px_0_#000]">
              <div>
                <p className="text-base font-black">Recycle Bin</p>
                <p className="text-xs font-bold text-stone-500 dark:text-[#7a7670]">View and restore recently deleted pages</p>
              </div>
              <button
                className="nb-button settings-action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setRecycleBinOpen(true);
                  setSettingsOpen(false);
                }}
                type="button"
              >
                <Trash2 size={16} className="shrink-0" /> Open Bin
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
