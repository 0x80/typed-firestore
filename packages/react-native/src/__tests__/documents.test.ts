import { documentId, where } from "@react-native-firebase/firestore";
import type { CollectionReference } from "~/firestore-types";
import { act } from "react";
import { expect, it, onTestFinished } from "vitest";
import { observeFirestore, useDocuments, useDocumentsResult } from "~/index";
import {
  activeListeners,
  deliver,
  deliverDocuments,
  fail,
  listeners,
  makeDocument,
  useMockListeners,
} from "~/__tests__/mock-listeners";
import { renderHook } from "~/__tests__/render-hook";

useMockListeners();

type Item = { name: string };
const items = { path: "items" } as CollectionReference<Item>;
const failure = new Error("denied");

function makeIds(count: number, prefix = "d") {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`);
}

function names(value: ({ data: Item } | undefined)[] | undefined) {
  return value?.map((document) => document?.data.name);
}

it("returns documents in the order of ids with undefined for a missing one", async () => {
  const hook = await renderHook(() =>
    useDocuments(items, ["b", "a", "missing", "a"]),
  );
  await deliver(0, "a", "b");
  const [value, isLoading] = hook.current;
  expect(isLoading).toBe(false);
  expect(names(value)).toEqual(["b", "a", undefined, "a"]);
  expect(value?.[1]).toBe(value?.[3]);
});

it("has no value until every batch has delivered", async () => {
  const hook = await renderHook(() => useDocuments(items, makeIds(12)));
  expect(listeners).toHaveLength(2);
  await deliver(0, ...makeIds(10));
  expect(hook.current).toEqual([undefined, true]);
  await deliver(1, "d10", "d11");
  expect(hook.current[1]).toBe(false);
  expect(names(hook.current[0])).toEqual(makeIds(12));
});

it("returns an empty array without listeners for no ids", async () => {
  const hook = await renderHook(() => useDocuments(items, []));
  expect(hook.current).toEqual([[], false]);
  expect(listeners).toHaveLength(0);
});

it("keeps known documents and restarts one listener when an id is added", async () => {
  let ids = ["a"];
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useDocuments(items, ids);
    renders.push(result);
    return result;
  });
  await deliver(0, "a");
  renders.length = 0;
  ids = ["a", "b"];
  await hook.rerender();
  const [value, isLoading] = renders[0] as typeof hook.current;
  expect(isLoading).toBe(true);
  expect(names(value)).toEqual(["a", undefined]);
  expect(listeners).toHaveLength(2);
  await deliver(1, "a", "b");
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(hook.current[1]).toBe(false);
  expect(names(hook.current[0])).toEqual(["a", "b"]);
});

it("reorders and duplicates ids without restarting a listener", async () => {
  let ids = ["a", "b"];
  const hook = await renderHook(() => useDocuments(items, ids));
  await deliver(0, "a", "b");
  ids = ["b", "a", "b"];
  await hook.rerender();
  expect(listeners).toHaveLength(1);
  expect(names(hook.current[0])).toEqual(["b", "a", "b"]);
});

it("never shows a removed document while the first load is pending", async () => {
  let ids = makeIds(11);
  const hook = await renderHook(() => useDocuments(items, ids));
  await deliver(0, ...makeIds(10));
  ids = makeIds(11).slice(1);
  await hook.rerender();
  expect(hook.current).toEqual([undefined, true]);
  await deliver(1, "d10");
  expect(hook.current).toEqual([undefined, true]);
  await deliver(2, ...makeIds(10).slice(1));
  expect(hook.current[1]).toBe(false);
  expect(names(hook.current[0])).toEqual(makeIds(11).slice(1));
});

it("keeps listeners for a new collection object with the same path and resets on a new path", async () => {
  let collection = items;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useDocuments(collection, ["a"]);
    renders.push(result);
    return result;
  });
  await deliver(0, "a");
  collection = { path: "items" } as CollectionReference<Item>;
  await hook.rerender();
  expect(listeners).toHaveLength(1);
  renders.length = 0;
  collection = { path: "other" } as CollectionReference<Item>;
  await hook.rerender();
  expect(renders[0]).toEqual([undefined, true]);
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(activeListeners()).toHaveLength(1);
});

it("resets when the collection moves to another database with the same path", async () => {
  let collection = {
    path: "items",
    firestore: { name: "first" },
  } as unknown as CollectionReference<Item>;
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useDocuments(collection, ["a"]);
    renders.push(result);
    return result;
  });
  await deliver(0, "a");
  renders.length = 0;
  collection = {
    path: "items",
    firestore: { name: "second" },
  } as unknown as CollectionReference<Item>;
  await hook.rerender();
  expect(renders[0]).toEqual([undefined, true]);
});

it("clears the entries of a failed batch while other batches keep updating", async () => {
  const hook = await renderHook(() => useDocumentsResult(items, makeIds(11)));
  await deliver(0, ...makeIds(10));
  await deliver(1, "d10");
  await fail(0, failure);
  expect(hook.current.error).toBe(failure);
  expect(hook.current.isLoading).toBe(false);
  expect(names(hook.current.value)).toEqual([
    ...Array.from({ length: 10 }, () => undefined),
    "d10",
  ]);
  await deliverDocuments(1, [makeDocument("d10", { name: "changed" })]);
  expect(hook.current.value?.[10]?.data.name).toBe("changed");
});

it("retries a failed batch with retry", async () => {
  const hook = await renderHook(() => useDocumentsResult(items, ["a"]));
  await fail(0, failure);
  expect(hook.current.error).toBe(failure);
  await act(async () => hook.current.retry());
  expect(listeners).toHaveLength(2);
  await deliver(1, "a");
  expect(hook.current.error).toBeUndefined();
  expect(names(hook.current.value)).toEqual(["a"]);
});

it("throws the wrapped error from useDocuments", async () => {
  await renderHook(() => useDocuments(items, ["a"]));
  await expect(fail(0, failure)).rejects.toMatchObject({
    message: "Failed to execute query on items: denied",
    cause: failure,
  });
});

it("queries each batch by document id and reports it to observeFirestore", async () => {
  const events: string[] = [];
  onTestFinished(observeFirestore((event) => events.push(event.type)));
  await renderHook(() => useDocuments(items, makeIds(11)));
  expect(documentId).toHaveBeenCalled();
  expect(where).toHaveBeenCalledWith("__name__", "in", makeIds(10));
  expect(where).toHaveBeenCalledWith("__name__", "in", ["d10"]);
  expect(events.filter((type) => type === "listen-start")).toHaveLength(2);
});

it("keeps the document objects of batches that did not get a new snapshot", async () => {
  const hook = await renderHook(() => useDocuments(items, makeIds(12)));
  await deliver(0, ...makeIds(10));
  await deliver(1, "d10", "d11");
  const first = hook.current[0]?.[0];
  await deliver(1, "d10", "d11");
  expect(hook.current[0]?.[0]).toBe(first);
});
