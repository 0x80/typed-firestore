import { getDoc, onSnapshot } from "@react-native-firebase/firestore";
import type { CollectionReference, DocumentSnapshot } from "~/firestore-types";
import { beforeEach, expect, it, vi } from "vitest";
import {
  useDocument,
  useDocumentMaybe,
  useDocumentOnce,
  useDocumentResult,
} from "~/index";
import { renderHook } from "./render-hook";

const items = { path: "items" } as CollectionReference;
const missing = {
  exists: () => false,
  metadata: { fromCache: false, hasPendingWrites: false },
} as unknown as DocumentSnapshot;

beforeEach(() => {
  vi.mocked(getDoc).mockResolvedValue(missing);
  vi.mocked(onSnapshot).mockImplementation((...args: unknown[]) => {
    const next = args.find((arg) => typeof arg === "function") as (
      snapshot: DocumentSnapshot,
    ) => void;
    next(missing);
    return vi.fn();
  });
});

it("the default hooks stay loading while the document does not exist", async () => {
  const live = await renderHook(() => useDocument(items, "a"));
  const once = await renderHook(() => useDocumentOnce(items, "a"));

  expect(onSnapshot).toHaveBeenCalled();
  expect(getDoc).toHaveBeenCalled();
  expect(live.current).toEqual([undefined, true]);
  expect(once.current).toEqual([undefined, true]);
});

it("a Maybe hook finishes loading when the document does not exist", async () => {
  const hook = await renderHook(() => useDocumentMaybe(items, "a"));

  expect(hook.current).toEqual([undefined, false]);
});

it("a Result hook finishes loading without an error when the document does not exist", async () => {
  const hook = await renderHook(() => useDocumentResult(items, "a"));

  expect(hook.current).toEqual({
    value: undefined,
    isLoading: false,
    error: undefined,
  });
});
