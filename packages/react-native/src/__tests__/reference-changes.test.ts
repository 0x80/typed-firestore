import { act } from "react";
import { expect, it, vi } from "vitest";
import { getDoc, onSnapshot } from "@react-native-firebase/firestore";
import type { DocumentReference, DocumentSnapshot } from "../firestore-types";
import { useDocument_fork, useDocumentOnce_fork } from "../fork";
import { renderHook } from "./render-hook";

const a = { path: "items/a" } as DocumentReference;
const b = { path: "others/a" } as DocumentReference;

/** Inspect the first render, before the effect resets the previous state. */
it("hides the previous listener error when switching collections", async () => {
  vi.mocked(onSnapshot).mockReturnValue(vi.fn());
  let ref = a;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useDocument_fork(ref);
    renders.push(result);
    return result;
  });
  const denied = new Error("denied");
  const fail = vi.mocked(onSnapshot).mock.calls[0]![2] as unknown as (
    error: Error,
  ) => void;
  await act(async () => fail(denied));
  expect(hook.current[2]).toBe(denied);

  renders.length = 0;
  ref = b;
  await hook.rerender();
  expect(renders[0]).toEqual([undefined, true, undefined]);
});

it("hides the previous once snapshot when clearing the reference", async () => {
  const snapshot = { ref: a } as DocumentSnapshot;
  vi.mocked(getDoc).mockResolvedValueOnce(snapshot);
  let ref: DocumentReference | undefined = a;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useDocumentOnce_fork(ref);
    renders.push(result);
    return result;
  });
  expect(hook.current[0]).toBe(snapshot);

  renders.length = 0;
  ref = undefined;
  await hook.rerender();
  expect(renders[0]).toEqual([
    undefined,
    true,
    undefined,
    expect.any(Function),
  ]);
});
