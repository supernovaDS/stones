import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CloudOff } from "lucide-react";
import { clsx } from "clsx";

const MIN_LOADING_MS = 550;
const DONE_HOLD_MS = 1500;

export function SyncStatusIndicator({ status, onSync }) {
  const phase = status?.phase ?? "idle";
  const pending = status?.pendingCount ?? 0;
  const failedCount = status?.failedCount ?? 0;
  const offline = phase === "offline" || status?.isOnline === false;
  const isLocal = phase === "local";
  const isSyncing = phase === "syncing";
  const isError = phase === "error";

  const [visualState, setVisualState] = useState("idle");
  const manualRunningRef = useRef(false);
  const prevPhaseRef = useRef(phase);
  const latestStatusRef = useRef(status);
  const mountedRef = useRef(true);
  const timersRef = useRef([]);

  latestStatusRef.current = status;

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, []);

  // Mirror background sync completion (syncing -> synced) into the done -> idle morph
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = phase;

    if (manualRunningRef.current) return;

    if (phase === "syncing") {
      clearTimers();
      setVisualState("loading");
      return;
    }

    if (prevPhase === "syncing" && phase === "synced") {
      clearTimers();
      setVisualState("done");
      const resetId = window.setTimeout(() => {
        if (mountedRef.current) setVisualState("idle");
      }, DONE_HOLD_MS);
      timersRef.current.push(resetId);
      return;
    }

    if (phase === "error" || phase === "offline" || phase === "local") {
      clearTimers();
      setVisualState("idle");
    }
  }, [phase]);

  const effectiveState =
    visualState === "loading" || isSyncing
      ? "loading"
      : visualState === "done" && !isError && !offline && !isLocal
        ? "done"
        : isError
          ? "error"
          : offline
            ? "offline"
            : isLocal
              ? "local"
              : "idle";

  const handleClick = async () => {
    if (effectiveState === "loading" || effectiveState === "done") return;

    clearTimers();
    manualRunningRef.current = true;
    setVisualState("loading");
    const startedAt = Date.now();
    let threw = false;

    try {
      await onSync?.();
    } catch {
      threw = true;
    }

    const elapsed = Date.now() - startedAt;
    const remaining = Math.max(0, MIN_LOADING_MS - elapsed);

    const finish = () => {
      manualRunningRef.current = false;
      if (!mountedRef.current) return;

      const latest = latestStatusRef.current;
      const latestPhase = latest?.phase ?? "idle";
      const latestOffline = latestPhase === "offline" || latest?.isOnline === false;
      const failed = threw || latestPhase === "error" || latestOffline || latestPhase === "local";

      if (failed) {
        setVisualState("idle");
        return;
      }

      setVisualState("done");
      const resetId = window.setTimeout(() => {
        if (mountedRef.current) setVisualState("idle");
      }, DONE_HOLD_MS);
      timersRef.current.push(resetId);
    };

    if (remaining > 0) {
      const waitId = window.setTimeout(finish, remaining);
      timersRef.current.push(waitId);
    } else {
      finish();
    }
  };

  const idleLabel = pending > 0 ? `Sync (${pending} pending)` : "Sync workspace";
  const errorLabel = failedCount > 0 ? `Sync error (${failedCount})` : "Sync error";

  const tooltip =
    status?.error ||
    (failedCount > 0
      ? `${failedCount} item${failedCount === 1 ? "" : "s"} failed to sync — click to retry`
      : isError
        ? "Sync error — click to retry"
        : offline
          ? "Offline — changes are saved locally"
          : isLocal
            ? "Local mode — sign in to sync across devices"
            : status?.lastSyncedAt
              ? `Last synced ${new Date(status.lastSyncedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit"
                })} — click to sync workspace`
              : "Sync workspace");

  return (
    <button
      aria-busy={effectiveState === "loading"}
      className={clsx(
        "nb-button sync-btn st-state-btn",
        effectiveState === "error"
          ? "danger"
          : effectiveState === "offline" || effectiveState === "local"
            ? ""
            : "primary"
      )}
      data-state={effectiveState}
      onClick={() => void handleClick()}
      title={tooltip}
      type="button"
    >
      {effectiveState === "loading" ? (
        <>
          <span className="st-spinner" aria-hidden="true" />
          <span className="header-btn-label sync-status-label">Syncing...</span>
        </>
      ) : effectiveState === "done" ? (
        <>
          <svg className="st-check-svg" viewBox="0 0 24 24" aria-hidden="true">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span className="header-btn-label sync-status-label">Synced</span>
        </>
      ) : effectiveState === "error" ? (
        <>
          <AlertTriangle size={15} className="shrink-0" aria-hidden="true" />
          <span className="header-btn-label sync-status-label">{errorLabel}</span>
        </>
      ) : effectiveState === "offline" ? (
        <>
          <CloudOff size={15} className="shrink-0" aria-hidden="true" />
          <span className="header-btn-label sync-status-label">Offline</span>
        </>
      ) : effectiveState === "local" ? (
        <span className="header-btn-label sync-status-label">Local</span>
      ) : (
        <span className="header-btn-label sync-status-label">{idleLabel}</span>
      )}
    </button>
  );
}
