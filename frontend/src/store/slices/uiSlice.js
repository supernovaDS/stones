import { toast } from "sonner";
import { db } from "../../db/schema";
import {
  defaultSidebarHidden,
  defaultTheme
} from "../storeHelpers";

let _errorTimer = null;

export const createUiSlice = (set, get) => ({
  theme: defaultTheme(),
  sidebarHidden: defaultSidebarHidden(),
  settingsOpen: false,
  recurringTasksOpen: false,
  recycleBinOpen: false,
  recoveryOpen: false,
  archivedPagesOpen: false,
  unarchiveModalPage: null,
  contextMenu: { visible: false, x: 0, y: 0, blockId: null },
  error: undefined,
  editingRepeatedTaskId: null,
  recurringTaskDraft: null,

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setRecurringTasksOpen: (recurringTasksOpen) =>
    set((state) => ({
      recurringTasksOpen,
      recurringTaskDraft: recurringTasksOpen ? state.recurringTaskDraft : null
    })),
  setRecycleBinOpen: (recycleBinOpen) => set({ recycleBinOpen }),
  setRecoveryOpen: (recoveryOpen) => set({ recoveryOpen }),
  setArchivedPagesOpen: (archivedPagesOpen) => set({ archivedPagesOpen }),
  setUnarchiveModalPage: (unarchiveModalPage) => set({ unarchiveModalPage }),
  showContextMenu: (x, y, blockId) => set({ contextMenu: { visible: true, x, y, blockId } }),
  hideContextMenu: () => set({ contextMenu: { visible: false, x: 0, y: 0, blockId: null } }),

  setSidebarHidden: async (sidebarHidden) => {
    localStorage.setItem("stones-sidebar-hidden", String(sidebarHidden));
    await db.settings.put({ key: "sidebarHidden", value: sidebarHidden });
    set({ sidebarHidden });
  },

  setEditingRepeatedTaskId: (editingRepeatedTaskId) => set({ editingRepeatedTaskId }),
  openRecurringTaskCreator: (draft = {}) =>
    set({
      recurringTasksOpen: true,
      editingRepeatedTaskId: null,
      recurringTaskDraft: draft
    }),
  clearRecurringTaskDraft: () => set({ recurringTaskDraft: null }),

  setTheme: async (theme) => {
    localStorage.setItem("stones-theme", theme);
    await db.settings.put({ key: "theme", value: theme });
    set({ theme });
  },

  setNotification: (msg) => {
    if (!msg) return;
    toast.success(msg);
  },

  setError: (msg) => {
    if (_errorTimer) {
      clearTimeout(_errorTimer);
      _errorTimer = null;
    }
    if (!msg) {
      set({ error: undefined });
      return;
    }
    set({ error: msg });
    _errorTimer = setTimeout(() => {
      _errorTimer = null;
      if (get().error === msg) {
        set({ error: undefined });
      }
    }, 3000);
  }
});
