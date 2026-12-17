import { useCallback, useEffect, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { syncManager } from "../sync/syncManager";

export function useSync(user) {
  const [status, setStatus] = useState(() => syncManager.getStatus());

  useEffect(() => syncManager.subscribe(setStatus), []);

  useEffect(() => {
    if (!user?.id) {
      syncManager.cancel();
      return undefined;
    }

    const runSync = async () => {
      await useAppStore.getState().flushPendingBlockWrites?.();
      await syncManager.syncNow(user.id);
    };
    const handleOnline = async () => {
      await useAppStore.getState().flushPendingBlockWrites?.();
      await syncManager.syncNow(user.id, { resetBackoff: true, fullPull: true });
    };
    const scheduleSync = () => syncManager.schedule(user.id, 400);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void useAppStore.getState().flushPendingBlockWrites?.();
      } else if (document.visibilityState === "visible") {
        scheduleSync();
      }
    };
    const handlePageHide = () => {
      void useAppStore.getState().flushPendingBlockWrites?.();
    };

    void runSync();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", runSync);
    window.addEventListener("stones-sync-requested", scheduleSync);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    const interval = window.setInterval(scheduleSync, 2 * 60 * 1000);

    return () => {
      syncManager.cancel();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", runSync);
      window.removeEventListener("stones-sync-requested", scheduleSync);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.clearInterval(interval);
    };
  }, [user?.id]);

  const syncNow = useCallback(async () => {
    await useAppStore.getState().flushPendingBlockWrites?.();
    return syncManager.syncNow(user?.id, { manual: true, fullPull: true });
  }, [user?.id]);

  return {
    ...status,
    syncNow
  };
}
