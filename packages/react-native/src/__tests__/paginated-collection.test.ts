import { act } from "react";
import {
  endBefore,
  limit,
  onSnapshot,
  orderBy,
  startAt,
  where,
} from "@react-native-firebase/firestore";
import type { CollectionReference } from "~/firestore-types";
import { expect, it, onTestFinished, vi } from "vitest";
import {
  observeFirestore,
  usePaginatedCollection,
  usePaginatedCollectionResult,
} from "~/index";
import {
  deliver,
  deliverDocuments,
  fail,
  makeDocument,
  listeners,
  useMockListeners,
} from "~/__tests__/mock-listeners";
import { renderHook } from "~/__tests__/render-hook";

useMockListeners();

type Item = { name: string };
const items = { path: "items" } as CollectionReference<Item>;
const failure = new Error("denied");

function names(value: { data: Item }[]) {
  return value.map((document) => document.data.name);
}

/** Renders a list with a page size of 2 and loads two pages: a, b and c, d. */
async function renderTwoPages() {
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(items, { pageSize: 2 }, orderBy("name")),
  );
  await deliver(0, "a", "b", "c");
  await act(async () => hook.current.loadMore());
  await deliver(1, "a", "b");
  await deliver(2, "c", "d", "e");
  return hook;
}

it("shows nothing while the first page loads and one page with hasMore after it", async () => {
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(items, { pageSize: 2 }, orderBy("name")),
  );
  expect(hook.current).toMatchObject({
    value: [],
    isLoading: true,
    isLoadingMore: false,
    hasMore: false,
    error: undefined,
  });
  await deliver(0, "a", "b", "c");
  expect(names(hook.current.value)).toEqual(["a", "b"]);
  expect(hook.current).toMatchObject({ isLoading: false, hasMore: true });
});

it("adds one page when loadMore is called twice at once and keeps rows while it loads", async () => {
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(items, { pageSize: 2 }, orderBy("name")),
  );
  await deliver(0, "a", "b", "c");
  const loadMore = hook.current.loadMore;
  await act(async () => {
    loadMore();
    loadMore();
  });
  expect(listeners).toHaveLength(3);
  expect(listeners[0]!.stop).not.toHaveBeenCalled();
  expect(endBefore).toHaveBeenCalledWith(expect.objectContaining({ id: "c" }));
  expect(startAt).toHaveBeenCalledWith(expect.objectContaining({ id: "c" }));
  expect(hook.current).toMatchObject({
    isLoading: false,
    isLoadingMore: true,
    hasMore: true,
  });
  expect(names(hook.current.value)).toEqual(["a", "b"]);
  await deliver(1, "a", "b");
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  await deliver(2, "c", "d", "e");
  expect(names(hook.current.value)).toEqual(["a", "b", "c", "d"]);
  expect(hook.current).toMatchObject({ isLoadingMore: false, hasMore: true });
});

it("shows a row added to the first page without losing rows from the second", async () => {
  const hook = await renderTwoPages();
  await deliver(1, "a", "ab", "b");
  expect(names(hook.current.value)).toEqual(["a", "ab", "b", "c", "d"]);
});

it("shows a document that moves between pages once, where it was delivered last", async () => {
  const hook = await renderTwoPages();
  await deliver(2, "c", "b", "d");
  expect(names(hook.current.value)).toEqual(["a", "c", "b"]);
  await deliver(1, "a");
  expect(names(hook.current.value)).toEqual(["a", "c", "b"]);
});

it("keeps the listener for rebuilt equal constraints and resets on a changed filter or page size", async () => {
  let tag = "x";
  let pageSize = 2;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = usePaginatedCollectionResult(
      items,
      { pageSize },
      where("tag", "==", tag),
      undefined,
      orderBy("name"),
    );
    renders.push(result);
    return result;
  });
  await deliver(0, "a", "b", "c");
  await hook.rerender();
  expect(listeners).toHaveLength(1);

  renders.length = 0;
  tag = "y";
  await hook.rerender();
  expect(renders[0]).toMatchObject({
    value: [],
    isLoading: true,
    hasMore: false,
    error: undefined,
  });
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();

  await deliver(1, "x", "y", "z");
  renders.length = 0;
  pageSize = 3;
  await hook.rerender();
  expect(renders[0]).toMatchObject({ value: [], isLoading: true });
  expect(limit).toHaveBeenLastCalledWith(4);
});

it("keeps listeners for a new collection object with the same path", async () => {
  let collection = items;
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(collection, { pageSize: 2 }),
  );
  await deliver(0, "a");
  collection = { path: "items" } as CollectionReference<Item>;
  await hook.rerender();
  expect(listeners).toHaveLength(1);
  expect(names(hook.current.value)).toEqual(["a"]);
});

it("ignores a loadMore captured before a reset", async () => {
  let tag = "x";
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(
      items,
      { pageSize: 2 },
      where("tag", "==", tag),
    ),
  );
  await deliver(0, "a", "b", "c");
  const stale = hook.current.loadMore;
  tag = "y";
  await hook.rerender();
  await deliver(1, "x", "y", "z");
  await act(async () => stale());
  expect(listeners).toHaveLength(2);
  expect(names(hook.current.value)).toEqual(["x", "y"]);
});

it("drops the rows of a failed page and retries it with retry", async () => {
  const hook = await renderTwoPages();
  await fail(2, failure);
  expect(hook.current.error).toBe(failure);
  expect(names(hook.current.value)).toEqual(["a", "b"]);
  await act(async () => hook.current.loadMore());
  expect(listeners).toHaveLength(3);
  await act(async () => hook.current.retry());
  expect(listeners).toHaveLength(4);
  expect(listeners[1]!.stop).not.toHaveBeenCalled();
  await deliver(3, "c", "d", "e");
  expect(hook.current.error).toBeUndefined();
  expect(names(hook.current.value)).toEqual(["a", "b", "c", "d"]);
});

it("keeps every row of a settled page when its end document moves into it", async () => {
  const hook = await renderTwoPages();
  await deliver(1, "a", "c", "b");
  expect(names(hook.current.value)).toEqual(["a", "c", "b", "d"]);
});

it("listens to metadata changes so an acknowledged write unblocks loadMore", async () => {
  await renderTwoPages();
  for (const call of vi.mocked(onSnapshot).mock.calls) {
    expect(call[1]).toEqual({ includeMetadataChanges: true });
  }
});

it("waits to load more while the next document has a pending write", async () => {
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(items, { pageSize: 2 }, orderBy("name")),
  );
  await deliverDocuments(0, [
    makeDocument("a"),
    makeDocument("b"),
    makeDocument("c", { name: "c" }, true),
  ]);
  expect(hook.current.hasMore).toBe(true);
  await act(async () => hook.current.loadMore());
  expect(listeners).toHaveLength(1);
  await deliver(0, "a", "b", "c");
  await act(async () => hook.current.loadMore());
  expect(listeners).toHaveLength(3);
});

it("rejects a page size or constraint it cannot use before listening", async () => {
  await expect(
    renderHook(() => usePaginatedCollectionResult(items, { pageSize: 0 })),
  ).rejects.toThrow(RangeError);
  await expect(
    renderHook(() =>
      usePaginatedCollectionResult(items, { pageSize: 2 }, limit(1)),
    ),
  ).rejects.toThrow("limit");
  expect(listeners).toHaveLength(0);
});

it("throws the wrapped error from usePaginatedCollection", async () => {
  await renderHook(() => usePaginatedCollection(items, { pageSize: 2 }));
  await expect(fail(0, failure)).rejects.toMatchObject({
    message: "Failed to execute query on items: denied",
    cause: failure,
  });
});

it("stops every page listener once in Strict Mode", async () => {
  const hook = await renderHook(
    () => usePaginatedCollection(items, { pageSize: 2 }),
    true,
  );
  await deliver(1, "a", "b", "c");
  await act(async () => hook.current.loadMore());
  await hook.unmount();
  expect(listeners.length).toBeGreaterThan(2);
  for (const listener of listeners) {
    expect(listener.stop).toHaveBeenCalledOnce();
  }
});

it("reports every page listener to observeFirestore", async () => {
  const events: string[] = [];
  onTestFinished(observeFirestore((event) => events.push(event.type)));
  const hook = await renderTwoPages();
  await hook.unmount();
  expect(events.filter((type) => type === "listen-start")).toHaveLength(3);
  expect(events.filter((type) => type === "listen-end")).toHaveLength(3);
});

it("keeps the row objects of pages that did not get a new snapshot", async () => {
  const hook = await renderHook(() =>
    usePaginatedCollectionResult(items, { pageSize: 2 }, orderBy("name")),
  );
  await deliver(0, "a", "b", "c");
  const first = hook.current.value[0];
  await act(async () => hook.current.loadMore());
  expect(hook.current.value[0]).toBe(first);
  await deliver(2, "c", "d", "e");
  expect(hook.current.value[0]).toBe(first);
  const third = hook.current.value[2];
  await deliver(1, "a", "b");
  expect(hook.current.value[2]).toBe(third);
});
