import { useMemo } from "react";
import { useAppStore } from "../store/useAppStore";

const blockMapCache = new WeakMap();

function getBlockMap(blocks) {
  if (!Array.isArray(blocks)) return new Map();
  let map = blockMapCache.get(blocks);
  if (!map) {
    map = new Map();
    for (const block of blocks) {
      if (block?.id) {
        map.set(block.id, block);
      }
    }
    blockMapCache.set(blocks, map);
  }
  return map;
}

export function useIsBlocked(task) {
  const blocks = useAppStore((state) => state.blocks);
  const depIds = task?.content?.dependencyIds;

  return useMemo(() => {
    if (!depIds || depIds.length === 0) return false;
    const blockMap = getBlockMap(blocks);
    return depIds.some((id) => {
      const dependency = blockMap.get(id);
      return dependency?.type === "task" && !dependency.metadata?.completed;
    });
  }, [blocks, depIds]);
}
