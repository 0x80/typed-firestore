import { act, useEffect } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  type DocumentReference,
  type DocumentSnapshot,
  getDoc,
  onSnapshot,
  refEqual,
} from "firebase/firestore";
import { useDocument_fork, useDocumentOnce_fork } from "../fork/firestore";
import { renderHook } from "./render-hook";

/** The shared mock in setup.ts covers every SDK function the read path uses. */
beforeEach(() => {
  vi.mocked(refEqual).mockImplementation(
    (left, right) => left.path === right.path,
  );
});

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

it.each(["success", "error"])(
  "ignores a late document %s after switching references",
  async (outcome) => {
    const first = Promise.withResolvers<DocumentSnapshot>();
    const current = { ref: b } as DocumentSnapshot;
    vi.mocked(getDoc)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(current);
    let ref = a;
    const hook = await renderHook(() => useDocumentOnce_fork(ref));
    ref = b;
    await hook.rerender();
    expect(hook.current[0]).toBe(current);

    await act(async () => {
      if (outcome === "error") first.reject(new Error("denied"));
      else first.resolve({ ref: a } as DocumentSnapshot);
    });
    expect(hook.current.slice(0, 3)).toEqual([current, false, undefined]);
  },
);

it("keeps a reload of the same document when the initial read finishes last", async () => {
  const first = Promise.withResolvers<DocumentSnapshot>();
  const current = { ref: a } as DocumentSnapshot;
  vi.mocked(getDoc)
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(current);
  const hook = await renderHook(() => useDocumentOnce_fork(a));
  await act(async () => {
    await hook.current[3]();
  });
  await act(async () => first.resolve({ ref: a } as DocumentSnapshot));
  expect(hook.current[0]).toBe(current);
});

it("ignores an in-flight read after clearing the document reference", async () => {
  const first = Promise.withResolvers<DocumentSnapshot>();
  vi.mocked(getDoc).mockReturnValueOnce(first.promise);
  let ref: DocumentReference | undefined = a;
  const hook = await renderHook(() => useDocumentOnce_fork(ref));
  ref = undefined;
  await hook.rerender();
  await act(async () => first.resolve({ ref: a } as DocumentSnapshot));
  expect(hook.current.slice(0, 3)).toEqual([undefined, false, undefined]);
});

it("hides the previous once snapshot when clearing the reference", async () => {
  const snapshot = { ref: a } as DocumentSnapshot;
  vi.mocked(getDoc).mockResolvedValueOnce(snapshot);
  let ref: DocumentReference | null = a;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useDocumentOnce_fork(ref);
    renders.push(result);
    return result;
  });
  expect(hook.current[0]).toBe(snapshot);

  renders.length = 0;
  ref = null;
  await hook.rerender();
  expect(renders[0]).toEqual([
    undefined,
    true,
    undefined,
    expect.any(Function),
  ]);
});

it("keeps the snapshot when Firebase considers a new reference equivalent", async () => {
  const snapshot = { ref: a } as DocumentSnapshot;
  vi.mocked(getDoc).mockResolvedValueOnce(snapshot);
  let ref = a;
  const hook = await renderHook(() => useDocumentOnce_fork(ref));
  ref = { path: a.path } as DocumentReference;
  await hook.rerender();
  expect(hook.current[0]).toBe(snapshot);
  expect(hook.current[1]).toBe(false);
});

it.each(["snapshot", "error"])(
  "ignores a late %s while switching documents",
  async (event) => {
    const unsubscribe = vi.fn();
    vi.mocked(onSnapshot).mockReturnValue(unsubscribe);
    let target = a;
    const hook = await renderHook(() => {
      const result = useDocument_fork(target);
      useEffect(() => {
        if (target !== b) return;
        /** The comparison effect reset the result, but A is still subscribed. */
        expect(unsubscribe).not.toHaveBeenCalled();
        const listener = vi.mocked(onSnapshot).mock.lastCall!;
        if (event === "snapshot") {
          (listener.at(-2) as (value: unknown) => void)({ ref: a });
        } else {
          (listener.at(-1) as (error: Error) => void)(new Error("denied"));
        }
      }, [target]);
      return result;
    });

    target = b;
    await hook.rerender();
    expect(hook.current).toEqual([undefined, true, undefined]);
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    const snapshot = { ref: b };
    const next = vi.mocked(onSnapshot).mock.lastCall!.at(-2) as (
      value: unknown,
    ) => void;
    await act(async () => next(snapshot));
    expect(hook.current).toEqual([snapshot, false, undefined]);
  },
);
