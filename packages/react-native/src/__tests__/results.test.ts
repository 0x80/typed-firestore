import {
  getDoc,
  getDocs,
  getCountFromServer,
  onSnapshot,
  query,
  queryEqual,
} from "@react-native-firebase/firestore";
import { beforeEach, expect, expectTypeOf, it, vi } from "vitest";
import {
  useDocumentResult,
  useDocumentOnceResult,
  useSpecificDocumentResult,
  useSpecificDocumentOnceResult,
  useCollectionResult,
  useCollectionOnceResult,
  useCollectionCountOnceResult,
  useDocumentMaybe,
  useCollectionOnce,
  useCollectionCountOnce,
  type CollectionReference,
  type DocumentReference,
  type FsMutableDocument,
  type ReadResult,
} from "../index";
import { renderHook } from "./render-hook";

type Item = { price: number };
const items = { path: "items" } as CollectionReference<Item>;
const ref = { path: "items/a" } as DocumentReference<Item>;
const denied = Object.assign(new Error("denied"), {
  code: "firestore/permission-denied",
});

beforeEach(() => {
  vi.mocked(getDoc).mockRejectedValue(denied);
  vi.mocked(getDocs).mockRejectedValue(denied);
  vi.mocked(getCountFromServer).mockRejectedValue(denied);
  vi.mocked(query).mockReturnValue(items);
  vi.mocked(queryEqual).mockReturnValue(true);
  vi.mocked(onSnapshot).mockImplementation((...args) => {
    const fail = args.findLast((arg) => typeof arg === "function") as (
      error: Error,
    ) => void;
    fail(denied);
    return vi.fn();
  });
});

it("returns the original failure from each result hook", async () => {
  const hook = await renderHook(
    () =>
      [
        useDocumentResult(items, "a"),
        useDocumentOnceResult(items, "a"),
        useSpecificDocumentResult(ref),
        useSpecificDocumentOnceResult(ref),
        useCollectionResult(items),
        useCollectionOnceResult(items),
        useCollectionCountOnceResult(items),
      ] as const,
  );
  expectTypeOf(hook.current[0]).toExtend<ReadResult<FsMutableDocument<Item>>>();
  expectTypeOf(hook.current[4]).toExtend<
    ReadResult<FsMutableDocument<Item>[]>
  >();
  expectTypeOf(hook.current[6]).toEqualTypeOf<ReadResult<number>>();
  for (const result of hook.current) {
    expect(result.error).toBe(denied);
    expect(result.value).toBeUndefined();
    expect(result.isLoading).toBe(false);
  }
});

it("keeps the existing throwing API", async () => {
  await expect(renderHook(() => useDocumentMaybe(items, "a"))).rejects.toBe(
    denied,
  );
  await expect(renderHook(() => useCollectionOnce(items))).rejects.toThrow(
    "Failed to execute query on items: denied",
  );
  await expect(renderHook(() => useCollectionCountOnce(items))).rejects.toThrow(
    "Failed to execute query on items: denied",
  );
});
