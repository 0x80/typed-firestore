import { expect, it, vi } from "vitest";
import { getDoc } from "@react-native-firebase/firestore";
import type { DocumentReference, DocumentSnapshot } from "../firestore-types";
import { useIsMounted } from "../fork/helpers";
import { useDocumentOnce_fork } from "../fork";
import { renderHook } from "./render-hook";

it("restores the mounted flag on effect replay and clears it on unmount", async () => {
  const hook = await renderHook(useIsMounted, true);
  expect(hook.current.current).toBe(true);
  await hook.unmount();
  expect(hook.current.current).toBe(false);
});

it("delivers a once read after Strict Mode replays effects", async () => {
  const ref = { path: "items/a" } as DocumentReference;
  const snapshot = { ref } as DocumentSnapshot;
  vi.mocked(getDoc).mockResolvedValue(snapshot);
  const hook = await renderHook(() => useDocumentOnce_fork(ref), true);
  expect(getDoc).toHaveBeenCalledTimes(2);
  expect(hook.current.slice(0, 3)).toEqual([snapshot, false, undefined]);
});
