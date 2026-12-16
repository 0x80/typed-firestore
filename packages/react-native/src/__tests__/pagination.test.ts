import { act } from "react";
import {
  beforeEach,
  expect,
  expectTypeOf,
  it,
  onTestFinished,
  vi,
} from "vitest";
import {
  type CollectionReference,
  type QueryConstraint,
  limit,
  onSnapshot,
  query,
  queryEqual,
} from "@react-native-firebase/firestore";
import {
  type CollectionQuery,
  type FsMutableDocument,
  observeFirestore,
  useCollectionQueries,
  usePaginatedCollection,
  usePaginatedCollectionResult,
} from "~/index";
import { renderHook } from "~/__tests__/render-hook";

type Item = { price: number };
const items = { path: "items" } as CollectionReference<Item>;
const failure = new Error("denied");
const listeners: {
  next: (snapshot: unknown) => void;
  fail: (error: Error) => void;
  stop: ReturnType<typeof vi.fn>;
}[] = [];

beforeEach(() => {
  listeners.length = 0;
  vi.clearAllMocks();
  vi.mocked(limit).mockImplementation(
    (size) => ({ type: "limit", size }) as unknown as ReturnType<typeof limit>,
  );
  vi.mocked(query).mockImplementation((collection, ...constraints) =>
    Object.assign({}, collection, { constraints }),
  );
  vi.mocked(queryEqual).mockImplementation(
    (a, b) => JSON.stringify(a) === JSON.stringify(b),
  );
  vi.mocked(onSnapshot).mockImplementation((...args) => {
    const [next, fail] = args.slice(-2) as unknown as [
      (typeof listeners)[number]["next"],
      (typeof listeners)[number]["fail"],
    ];
    const stop = vi.fn();
    listeners.push({ next, fail, stop });
    return stop;
  });
});

async function deliver(index: number, ...prices: number[]) {
  await act(async () =>
    listeners[index]!.next({
      metadata: { fromCache: false, hasPendingWrites: false },
      docs: prices.map((price) => ({
        id: String(price),
        data: () => ({ price }),
      })),
    }),
  );
}

it("keeps unchanged listeners when reordering and adding queries, and removes dropped keys", async () => {
  const a = { queryKey: "a", constraints: [limit(1)] };
  const b = { queryKey: "b", constraints: [undefined, limit(2)] };
  let requests: CollectionQuery[] = [a];
  const hook = await renderHook(() => useCollectionQueries(items, requests));
  await deliver(0, 1);
  requests = [b, a];
  await hook.rerender();
  expect(hook.current[1]?.value?.[0]?.data.price).toBe(1);
  expect(hook.current[0]?.isLoading).toBe(true);
  await deliver(1, 2, 3);
  requests = [a, b];
  await hook.rerender();
  expect(listeners).toHaveLength(2);
  expect(hook.current.map((r) => r.queryKey)).toEqual(["a", "b"]);
  requests = [b];
  await hook.rerender();
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  await deliver(0, 9);
  expect(hook.current[0]?.value?.[0]?.data.price).toBe(2);
  requests = [];
  await hook.rerender();
  expect(hook.current).toEqual([]);
  expect(listeners[1]!.stop).toHaveBeenCalledOnce();
});

it("resets a changed query under the same key and isolates failures", async () => {
  let size = 1;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const results = useCollectionQueries(items, [
      { queryKey: "a", constraints: [limit(size)] },
      { queryKey: "b", constraints: [] },
    ]);
    renders.push(results[0]);
    return results;
  });
  await deliver(0, 1);
  await deliver(1, 2);
  await act(async () => listeners[0]!.fail(failure));
  expect(hook.current[0]?.error).toBe(failure);
  expect(hook.current[0]?.value?.[0]?.data.price).toBe(1);
  renders.length = 0;
  size = 3;
  await hook.rerender();
  expect(renders[0]).toEqual({
    queryKey: "a",
    value: undefined,
    isLoading: true,
    error: undefined,
  });
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  await act(async () => listeners[2]!.fail(failure));
  expect(hook.current[0]).toMatchObject({ isLoading: false, error: failure });
  expect(hook.current[1]?.value?.[0]?.data.price).toBe(2);
});

it("rejects duplicate keys before subscribing", async () => {
  const request = { queryKey: "same", constraints: [] };
  await expect(
    renderHook(() => useCollectionQueries(items, [request, request])),
  ).rejects.toThrow("unique");
  expect(listeners).toHaveLength(0);
});

it("grows one live window once per fetch and keeps rows visible until the next snapshot", async () => {
  const events: string[] = [];
  onTestFinished(observeFirestore((event) => events.push(event.type)));
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(items, { pageSize: 2 }, undefined),
  );
  expectTypeOf(hook.current.value).toEqualTypeOf<FsMutableDocument<Item>[]>();
  const rows = () => hook.current.value.map((doc) => doc.data.price);
  expect(hook.current.isLoading).toBe(true);
  expect(limit).toHaveBeenCalledWith(3);
  await deliver(0, 1, 2, 3);
  expect(rows()).toEqual([1, 2]);
  expect(hook.current.hasMore).toBe(true);
  const more = hook.current.fetchMore;
  await act(async () => {
    more();
    more();
  });
  expect(listeners).toHaveLength(2);
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(limit).toHaveBeenLastCalledWith(5);
  expect(hook.current.isLoading).toBe(true);
  expect(rows()).toEqual([1, 2]);
  await deliver(1, 1, 2, 3, 4, 5);
  await deliver(1, 0, 1, 2, 3, 4);
  expect(rows()).toEqual([0, 1, 2, 3]);
  await deliver(1, 0, 2, 3, 4);
  expect(rows()).toEqual([0, 2, 3, 4]);
  expect(hook.current.hasMore).toBe(false);
  await act(async () => {
    more();
    hook.current.fetchMore();
  });
  expect(listeners).toHaveLength(2);
  await hook.unmount();
  expect(events).toEqual([
    "listen-start",
    "listen-snapshot",
    "listen-end",
    "listen-start",
    "listen-snapshot",
    "listen-snapshot",
    "listen-snapshot",
    "listen-end",
  ]);
});

it("resets pagination on a new collection or page size and ignores late snapshots", async () => {
  let collection = items;
  let pageSize = 1;
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(collection, { pageSize }),
  );
  await deliver(0, 1, 2);
  await act(async () => hook.current.fetchMore());
  collection = { path: "other" } as CollectionReference<Item>;
  await hook.rerender();
  await deliver(1, 3, 4);
  expect(hook.current.value).toEqual([]);
  expect(limit).toHaveBeenLastCalledWith(2);
  await deliver(2, 7, 8);
  pageSize = 2;
  await hook.rerender();
  expect(hook.current.value).toEqual([]);
  expect(limit).toHaveBeenLastCalledWith(3);
  await deliver(3);
  expect(hook.current).toMatchObject({
    value: [],
    isLoading: false,
    hasMore: false,
  });
});

it("retains loaded rows on a failed expansion and stops loading", async () => {
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(items, { pageSize: 1 }),
  );
  await deliver(0, 1, 2);
  await act(async () => hook.current.fetchMore());
  await act(async () => listeners[1]!.fail(failure));
  expect(hook.current.value[0]?.data.price).toBe(1);
  expect(hook.current.error).toBe(failure);
  expect(hook.current.isLoading).toBe(false);
});

it("returns a setup error and throws it only in the throwing variant", async () => {
  vi.mocked(onSnapshot).mockImplementation(() => {
    throw failure;
  });
  const result = await renderHook(() => usePaginatedCollectionResult(items));
  expect(result.current.error).toBe(failure);
  expect(result.current.isLoading).toBe(false);
  expect(limit).toHaveBeenCalledWith(51);
  await expect(renderHook(() => usePaginatedCollection(items))).rejects.toBe(
    failure,
  );
});

it("cleans up both Strict Mode subscriptions", async () => {
  const hook = await renderHook(() => usePaginatedCollection(items), true);
  expect(listeners).toHaveLength(2);
  await deliver(0, 1);
  expect(hook.current.value).toEqual([]);
  await deliver(1, 2);
  expect(hook.current.value[0]?.data.price).toBe(2);
  await hook.unmount();
  for (const listener of listeners)
    expect(listener.stop).toHaveBeenCalledOnce();
});

it("resets on a changed filter and preserves the listener for an equivalent filter", async () => {
  let category = "fiction";
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = usePaginatedCollectionResult(
      items,
      { pageSize: 1 },
      undefined,
      {
        type: "where",
        category,
      } as unknown as QueryConstraint,
    );
    renders.push(result);
    return result;
  });
  await deliver(0, 1, 2);
  renders.length = 0;
  await hook.rerender();
  expect(renders[0]).toMatchObject({
    value: [{ data: { price: 1 } }],
    isLoading: false,
    hasMore: true,
  });
  expect(listeners).toHaveLength(1);
  await act(async () => hook.current.fetchMore());
  await deliver(1, 1, 2, 3);
  await act(async () => listeners[1]!.fail(failure));
  expect(hook.current.error).toBe(failure);
  renders.length = 0;
  category = "history";
  await hook.rerender();
  expect(renders[0]).toMatchObject({
    value: [],
    isLoading: true,
    hasMore: false,
    error: undefined,
  });
  expect(limit).toHaveBeenLastCalledWith(2);
  expect(hook.current.value).toEqual([]);
  expect(hook.current.isLoading).toBe(true);
  await deliver(2, 4);
  expect(hook.current.value.map((doc) => doc.data.price)).toEqual([4]);
});

it("rejects invalid page sizes and conflicting limits before subscribing", async () => {
  await expect(
    renderHook(() => usePaginatedCollectionResult(items, { pageSize: 0 })),
  ).rejects.toThrow("pageSize");
  await expect(
    renderHook(() => usePaginatedCollectionResult(items, {}, limit(1))),
  ).rejects.toThrow("limit");
  expect(listeners).toHaveLength(0);
});

it("clears an expansion error when the new page size matches the expanded limit", async () => {
  let pageSize = 1;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = usePaginatedCollectionResult(items, { pageSize });
    renders.push(result);
    return result;
  });
  await deliver(0, 1, 2);
  await act(async () => hook.current.fetchMore());
  await act(async () => listeners[1]!.fail(failure));
  expect(hook.current.error).toBe(failure);

  renders.length = 0;
  pageSize = 2;
  await hook.rerender();
  expect(renders[0]).toMatchObject({
    value: [],
    isLoading: true,
    error: undefined,
    hasMore: false,
  });
  await deliver(2, 3, 4);
  expect(hook.current.value.map((doc) => doc.data.price)).toEqual([3, 4]);
});
