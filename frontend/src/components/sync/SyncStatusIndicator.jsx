import { AlertTriangle, Cloud, CloudOff, Loader2, RefreshCw } from "lucide-react";
import { clsx } from "clsx";

export function SyncStatusIndicator({ status, onSync }) {
  const phase = status?.phase ?? "idle";
  const pending = status?.pendingCount ?? 0;
  const failedCount = status?.failedCount ?? 0;
  const offline = phase === "offline" || status?.isOnline === false;
  const syncing = phase === "syncing";
  const isError = phase === "error";

  const label = offline
    ? "Offline"
    : phase === "local"
      ? "Local"
      : syncing
        ? "Syncing"
        : isError
          ? failedCount > 0
            ? `Sync error (${failedCount})`
            : "Sync error"
          : pending
            ? `${pending} pending`
            : "Synced";

  const Icon = offline ? CloudOff : syncing ? Loader2 : isError ? AlertTriangle : Cloud;

  const tooltip =
    status?.error ||
    (failedCount > 0
      ? `${failedCount} item${failedCount === 1 ? "" : "s"} failed to sync — click to retry`
      : isError
        ? "Sync error — click to retry"
        : "Sync now");

  return (
    <button
      className={clsx(
        "nb-button sync-btn",
        isError && "danger",
        syncing && "pointer-events-none"
      )}
      onClick={onSync}
      title={tooltip}
      type="button"
    >
      <Icon className={syncing ? "animate-spin" : ""} size={16} />
      <span className="header-btn-label sync-status-label">{label}</span>
      {!syncing ? <RefreshCw className="sync-refresh-icon" size={14} /> : null}
    </button>
  );
}
