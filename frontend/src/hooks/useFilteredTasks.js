import { useMemo, useRef } from "react";
import { useAppStore } from "../store/useAppStore";
import { getArchivedPageIds, taskMatchesFilter } from "../utils/helpers";
import { getVirtualTasksForFilter, indexRecurringBlocks } from "../utils/recurrence";

const priorityWeights = { high: 3, medium: 2, low: 1 };
const RECURRING_BLOCK_TYPES = new Set([
  "recurring_template",
  "completed_repeat",
  "failed_repeat",
  "recurring_instance"
]);

function sameArrayElements(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameSet(a, b) {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export function useFilteredTasks(blocks, filter, sortBy, sortOrder) {
  const pages = useAppStore((state) => state.pages);

  const prevArchivedPageIdsRef = useRef(new Set());
  const archivedPageIds = useMemo(() => {
    const next = getArchivedPageIds(pages);
    if (sameSet(next, prevArchivedPageIdsRef.current)) {
      return prevArchivedPageIdsRef.current;
    }
    prevArchivedPageIdsRef.current = next;
    return next;
  }, [pages]);

  const prevTaskBlocksRef = useRef([]);
  const prevRecurringBlocksRef = useRef([]);

  const { taskBlocks, recurringBlocks } = useMemo(() => {
    const nextTasks = [];
    const nextRecurring = [];

    for (const b of blocks || []) {
      if (!b || b.deleted) continue;
      if (b.type === "task") {
        nextTasks.push(b);
      } else if (RECURRING_BLOCK_TYPES.has(b.type)) {
        nextRecurring.push(b);
      }
    }

    const stableTasks = sameArrayElements(nextTasks, prevTaskBlocksRef.current)
      ? prevTaskBlocksRef.current
      : (prevTaskBlocksRef.current = nextTasks);
    const stableRecurring = sameArrayElements(nextRecurring, prevRecurringBlocksRef.current)
      ? prevRecurringBlocksRef.current
      : (prevRecurringBlocksRef.current = nextRecurring);

    return { taskBlocks: stableTasks, recurringBlocks: stableRecurring };
  }, [blocks]);

  const allTasks = useMemo(
    () =>
      taskBlocks.filter(
        (b) => !b.metadata?.archived && !archivedPageIds.has(b.pageId)
      ),
    [taskBlocks, archivedPageIds]
  );

  const indexedRecurring = useMemo(
    () => indexRecurringBlocks(recurringBlocks),
    [recurringBlocks]
  );

  const virtualTasks = useMemo(
    () => getVirtualTasksForFilter(filter, recurringBlocks, indexedRecurring),
    [filter, recurringBlocks, indexedRecurring]
  );

  return useMemo(() => {
    const list = [
      ...allTasks.filter((t) => taskMatchesFilter(t, filter)),
      ...virtualTasks
    ];

    const dir = sortOrder === "asc" ? 1 : -1;

    return list.sort((a, b) => {
      if (sortBy === "date_scheduled" || sortBy === "date") {
        const aDate = a.metadata.deadline;
        const bDate = b.metadata.deadline;
        if (!aDate && !bDate) {
          const aWeight = priorityWeights[a.metadata.priority] ?? 2;
          const bWeight = priorityWeights[b.metadata.priority] ?? 2;
          return bWeight - aWeight;
        }
        if (!aDate) return 1;
        if (!bDate) return -1;

        const cmp = aDate.localeCompare(bDate) * dir;
        if (cmp !== 0) return cmp;

        const aWeight = priorityWeights[a.metadata.priority] ?? 2;
        const bWeight = priorityWeights[b.metadata.priority] ?? 2;
        return bWeight - aWeight;
      }

      if (sortBy === "date_completed") {
        const aDate = a.metadata.completedAt;
        const bDate = b.metadata.completedAt;
        if (!aDate && !bDate) return 0;
        if (!aDate) return 1;
        if (!bDate) return -1;
        return aDate.localeCompare(bDate) * dir;
      }

      if (sortBy === "priority") {
        const aWeight = priorityWeights[a.metadata.priority] ?? 2;
        const bWeight = priorityWeights[b.metadata.priority] ?? 2;
        const cmp = (aWeight - bWeight) * dir;
        if (cmp !== 0) return cmp;

        const aDate = a.metadata.deadline;
        const bDate = b.metadata.deadline;
        if (!aDate && !bDate) return 0;
        if (!aDate) return 1;
        if (!bDate) return -1;
        return aDate.localeCompare(bDate);
      }

      return 0;
    });
  }, [allTasks, virtualTasks, filter, sortBy, sortOrder]);
}
