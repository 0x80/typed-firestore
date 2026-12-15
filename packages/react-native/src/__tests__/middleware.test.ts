import { expect, it, onTestFinished, vi } from "vitest";
import * as sdk from "@react-native-firebase/firestore";
import {
  type CollectionReference,
  type DocumentReference,
  getDoc,
  getDocs,
  registerGetDocMiddleware,
  registerGetDocsMiddleware,
  registerGetCountMiddleware,
  registerOnDocSnapshotMiddleware,
  registerOnDocsSnapshotMiddleware,
  useDocument,
  useDocumentResult,
  useDocumentOnce,
  useCollection,
  useCollectionResult,
  useCollectionOnce,
  useCollectionCountOnce,
  getCollectionCount,
  getDocumentMaybe,
  getDocuments,
} from "~/index";
import { renderHook } from "~/__tests__/render-hook";

const ref = { path: "items/a" } as DocumentReference;
const items = { path: "items" } as CollectionReference;

it.each([
  ["default", sdk.getDoc, sdk.getDocs],
  ["cache", sdk.getDocFromCache, sdk.getDocsFromCache],
  ["server", sdk.getDocFromServer, sdk.getDocsFromServer],
] as const)(
  "preserves %s sources without middleware",
  async (source, one, many) => {
    await getDoc(ref, source);
    await getDocs(items, source);
    expect(one).toHaveBeenCalledWith(ref);
    expect(many).toHaveBeenCalledWith(items);
  },
);

it("propagates rejections through the chain and removes registrations independently", async () => {
  const error = new Error("offline");
  vi.mocked(sdk.getDoc).mockRejectedValue(error);
  const seen: string[] = [];
  const remove = registerGetDocMiddleware((context, next) => {
    seen.push("first");
    return next(context);
  });
  const stop = registerGetDocMiddleware((context, next) => {
    seen.push("second");
    return next(context);
  });
  await expect(getDoc(ref)).rejects.toBe(error);
  remove();
  remove();
  await expect(getDoc(ref)).rejects.toBe(error);
  stop();
  expect(seen).toEqual(["first", "second", "second"]);
});

it("observes each hook and helper read once and preserves listener cleanup", async () => {
  vi.mocked(sdk.query).mockReturnValue(items);
  vi.mocked(sdk.queryEqual).mockReturnValue(true);
  vi.mocked(sdk.getDoc).mockResolvedValue({
    exists: () => false,
  } as sdk.DocumentSnapshot);
  vi.mocked(sdk.getDocs).mockResolvedValue({
    docs: [],
  } as unknown as sdk.QuerySnapshot);
  vi.mocked(sdk.getCountFromServer).mockResolvedValue({
    data: () => ({ count: 0 }),
  } as Awaited<ReturnType<typeof sdk.getCountFromServer>>);
  const unsubscribe = vi.fn();
  vi.mocked(sdk.onSnapshot).mockReturnValue(unsubscribe);
  const reads: string[] = [];
  const stops = [
    registerGetDocMiddleware((ctx, next) => {
      reads.push("doc");
      return next(ctx);
    }),
    registerGetDocsMiddleware((ctx, next) => {
      reads.push("docs");
      return next(ctx);
    }),
    registerGetCountMiddleware((ctx, next) => {
      reads.push("count");
      return next(ctx);
    }),
    registerOnDocSnapshotMiddleware((ctx, next) => {
      reads.push("listen");
      return next(ctx);
    }),
    registerOnDocsSnapshotMiddleware((ctx, next) => {
      reads.push("listenMany");
      return next(ctx);
    }),
  ];
  const hook = await renderHook(() => [
    useDocument(items, "a"),
    useDocumentOnce(items, "a"),
    useCollection(items),
    useCollectionOnce(items),
    useCollectionCountOnce(items),
  ]);
  expect(hook.current[4]).toEqual([0, false]);
  await hook.unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
  await getDocumentMaybe(items, "a");
  await getDocuments(items);
  await getCollectionCount(items);
  expect(reads).toEqual([
    "listen",
    "doc",
    "listenMany",
    "docs",
    "count",
    "doc",
    "docs",
    "count",
  ]);
  for (const stop of stops) stop();
});

it("returns a synchronous document listener setup error", async () => {
  const error = new Error("document setup failed");
  const remove = registerOnDocSnapshotMiddleware(() => {
    throw error;
  });
  onTestFinished(remove);

  const hook = await renderHook(() => useDocumentResult(items, "a"));
  expect(hook.current.error).toBe(error);
  expect(hook.current.isLoading).toBe(false);
  expect(hook.current.value).toBeUndefined();
});

it("returns a synchronous collection listener setup error", async () => {
  vi.mocked(sdk.query).mockReturnValue(items);
  vi.mocked(sdk.queryEqual).mockReturnValue(true);
  const error = new Error("collection setup failed");
  const remove = registerOnDocsSnapshotMiddleware(() => {
    throw error;
  });
  onTestFinished(remove);

  const hook = await renderHook(() => useCollectionResult(items));
  expect(hook.current.error).toBe(error);
  expect(hook.current.isLoading).toBe(false);
  expect(hook.current.value).toBeUndefined();
});
