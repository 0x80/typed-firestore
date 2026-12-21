import { act, useEffect } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import {
  getCountFromServer,
  getDocs,
  onSnapshot,
  query,
  queryEqual,
} from "@react-native-firebase/firestore";
import { useCollection_fork, useCollectionOnce_fork } from "../fork";
import { useCollectionCountOnceResult } from "../use-collection-count";
import { renderHook } from "./render-hook";

/** Inspect the first render, before the effect resets the previous state. */
type Q = Parameters<typeof useCollection_fork>[0];
const a = { key: "a" } as unknown as Q;
const b = { key: "b" } as unknown as Q;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(queryEqual).mockImplementation(
    (left, right) =>
      (left as { key?: string }).key === (right as { key?: string }).key,
  );
});

it("live: first render after a query change hides the previous error", async () => {
  vi.mocked(onSnapshot).mockReturnValue(vi.fn());
  let q = a;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useCollection_fork(q, "items");
    renders.push(result);
    return result;
  });
  const fail = vi.mocked(onSnapshot).mock.calls[0]!.at(-1) as (
    e: Error,
  ) => void;
  const denied = new Error("denied");
  await act(async () => fail(denied));
  expect(hook.current[2]).toBe(denied);
  renders.length = 0;
  q = b;
  await hook.rerender();
  expect(renders[0]).toEqual([undefined, true, undefined]);
});

it.each(["success", "error"])(
  "ignores a late collection %s while the next query is loading",
  async (outcome) => {
    const first = Promise.withResolvers<{ docs: unknown[] }>();
    const second = Promise.withResolvers<{ docs: unknown[] }>();
    vi.mocked(getDocs)
      .mockReturnValueOnce(first.promise as never)
      .mockReturnValueOnce(second.promise as never);
    let q = a;
    const hook = await renderHook(() => useCollectionOnce_fork(q, "items"));
    q = b;
    await hook.rerender();
    await act(async () => {
      if (outcome === "error") first.reject(new Error("denied"));
      else first.resolve({ docs: [] });
    });
    expect(hook.current.slice(0, 3)).toEqual([undefined, true, undefined]);
    const current = { docs: [] };
    await act(async () => second.resolve(current));
    expect(hook.current[0]).toBe(current);
  },
);

it.each(["success", "error"])(
  "ignores a late count %s after changing filters",
  async (outcome) => {
    vi.mocked(query).mockImplementation(((
      _c: unknown,
      ...filters: unknown[]
    ) => ({ key: String(filters.length) })) as never);
    const first = Promise.withResolvers<{ data: () => { count: number } }>();
    vi.mocked(getCountFromServer)
      .mockReturnValueOnce(first.promise as never)
      .mockResolvedValueOnce({ data: () => ({ count: 9 }) } as never);
    const items = { path: "items" } as never;
    let filters: never[] = [];
    const hook = await renderHook(() =>
      useCollectionCountOnceResult(items, ...filters),
    );
    filters = [{} as never];
    await hook.rerender();
    expect(hook.current.value).toBe(9);
    await act(async () => {
      if (outcome === "error") first.reject(new Error("denied"));
      else first.resolve({ data: () => ({ count: 21 }) });
    });
    expect(hook.current).toEqual({
      value: 9,
      isLoading: false,
      error: undefined,
    });
  },
);

it("once: first render after a query change hides the previous snapshot", async () => {
  const snapshot = { docs: [] };
  vi.mocked(getDocs).mockResolvedValueOnce(snapshot as never);
  vi.mocked(getDocs).mockReturnValueOnce(new Promise(() => {}) as never);
  let q = a;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useCollectionOnce_fork(q, "items");
    renders.push(result);
    return result;
  });
  expect(hook.current[0]).toBe(snapshot);
  renders.length = 0;
  q = b;
  await hook.rerender();
  expect((renders[0] as unknown[]).slice(0, 3)).toEqual([
    undefined,
    true,
    undefined,
  ]);
});

it("count: first render after a query change hides the previous count", async () => {
  vi.mocked(query).mockImplementation(((_c: unknown, ...cs: unknown[]) => ({
    key: String(cs.length),
  })) as never);
  vi.mocked(getCountFromServer).mockResolvedValueOnce({
    data: () => ({ count: 3 }),
  } as never);
  vi.mocked(getCountFromServer).mockReturnValueOnce(
    new Promise(() => {}) as never,
  );
  const items = { path: "items" } as never;
  let extra: unknown[] = [];
  const renders: { value: unknown; isLoading: boolean }[] = [];
  const hook = await renderHook(() => {
    const result = useCollectionCountOnceResult(items, ...(extra as never[]));
    renders.push(result);
    return result;
  });
  expect(hook.current.value).toBe(3);
  renders.length = 0;
  extra = [{}];
  await hook.rerender();
  expect(renders[0]).toMatchObject({ value: undefined, isLoading: true });
});

it("once: keeps the snapshot for an equivalent query", async () => {
  const snapshot = { docs: [] };
  vi.mocked(getDocs).mockResolvedValueOnce(snapshot as never);
  let q = a;
  const hook = await renderHook(() => useCollectionOnce_fork(q, "items"));
  q = { key: "a" } as unknown as Q;
  await hook.rerender();
  expect(hook.current[0]).toBe(snapshot);
  expect(hook.current[1]).toBe(false);
});

it.each(["snapshot", "error"])(
  "ignores a late %s while switching queries",
  async (event) => {
    const unsubscribe = vi.fn();
    vi.mocked(onSnapshot).mockReturnValue(unsubscribe);
    let target = a;
    const hook = await renderHook(() => {
      const result = useCollection_fork(target, "items");
      useEffect(() => {
        if (target !== b) return;
        /** The comparison effect reset the result, but A is still subscribed. */
        expect(unsubscribe).not.toHaveBeenCalled();
        const listener = vi.mocked(onSnapshot).mock.lastCall!;
        if (event === "snapshot") {
          (listener.at(-2) as (value: unknown) => void)({ query: a, docs: [] });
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

    const snapshot = { query: b, docs: [] };
    const next = vi.mocked(onSnapshot).mock.lastCall!.at(-2) as (
      value: unknown,
    ) => void;
    await act(async () => next(snapshot));
    expect(hook.current).toEqual([snapshot, false, undefined]);
  },
);
