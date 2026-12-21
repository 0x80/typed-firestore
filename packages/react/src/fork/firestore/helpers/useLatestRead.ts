import { useCallback, useRef } from "react";
import type { RefHook } from "./refHooks";
import { useIsMounted } from "./useIsMounted";

/**
 * The comparison ref changes before the effect starts the next read.
 * Check it immediately, and distinguish overlapping reads of the same target
 * (reloads, effect replay, or switching away and back).
 */
export function useLatestRead(ref: RefHook<unknown>) {
  const isMounted = useIsMounted();
  const latest = useRef(0);

  return useCallback(() => {
    const target = ref.current;
    const id = ++latest.current;
    return () =>
      isMounted.current && ref.current === target && latest.current === id;
  }, [ref, isMounted]);
}
