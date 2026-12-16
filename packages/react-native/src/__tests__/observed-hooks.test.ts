import {
  getCountFromServer,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  queryEqual,
} from "@react-native-firebase/firestore";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  observeFirestore,
  useCollection,
  useCollectionCountOnceResult,
  useCollectionOnceResult,
  useCollectionResult,
  useSpecificDocumentOnceResult,
  useSpecificDocumentResult,
  type CollectionReference,
  type DocumentReference,
  type DocumentSnapshot,
  type FirestoreEvent,
  type Query,
  type QuerySnapshot,
} from "../index";
import { renderHook } from "./render-hook";

type Item = { price: number };
const items = { path: "items" } as CollectionReference<Item>;
const ref = { path: "items/a" } as DocumentReference<Item>;
const metadata = { fromCache: false, hasPendingWrites: false };

let events: FirestoreEvent[] = [];
let removeListener: () => void;

beforeEach(() => {
  events = [];
  removeListener = observeFirestore((event) => events.push(event));
  /** Like the SDK, return a query without a path. */
  vi.mocked(query).mockReturnValue({} as Query);
  vi.mocked(queryEqual).mockReturnValue(true);
  vi.mocked(onSnapshot).mockReturnValue(vi.fn());
});

afterEach(() => removeListener());

function types() {
  return events.map((event) => event.type);
}

it("a listening hook under Strict Mode emits start, end, start with two ids", async () => {
  await renderHook(() => useSpecificDocumentResult(ref), true);

  expect(types()).toEqual(["listen-start", "listen-end", "listen-start"]);
  expect(events[1]?.id).toBe(events[0]?.id);
  expect(events[2]?.id).not.toBe(events[0]?.id);
  expect(events[0]).toMatchObject({ target: "document", path: "items/a" });
});

it("a collection hook reports the collection path", async () => {
  await renderHook(() => useCollectionResult(items));

  expect(events).toMatchObject([
    { type: "listen-start", target: "collection", path: "items" },
  ]);
});

it.each(["document", "collection"] as const)(
  "returns a synchronous %s subscription failure and reports it once",
  async (target) => {
    const failure = new Error("invalid subscription");
    vi.mocked(onSnapshot).mockImplementationOnce(() => {
      throw failure;
    });
    const useResult =
      target === "document"
        ? () => useSpecificDocumentResult(ref)
        : () => useCollectionResult(items);
    const hook = await renderHook(() => {
      const { error, isLoading } = useResult();
      return { error, isLoading };
    });
    expect(hook.current.error).toBe(failure);
    expect(hook.current.isLoading).toBe(false);
    await hook.unmount();
    expect(types()).toEqual(["listen-start", "listen-error"]);
    expect(events[1]).toMatchObject({ target, error: failure });
  },
);

it("a once read that resolves after unmount still reports success", async () => {
  let resolve!: (snapshot: DocumentSnapshot) => void;
  vi.mocked(getDoc).mockReturnValue(
    new Promise((resolvePromise) => {
      resolve = resolvePromise;
    }),
  );
  const hook = await renderHook(() => useSpecificDocumentOnceResult(ref));
  await hook.unmount();
  expect(types()).toEqual(["read-start"]);

  resolve({ metadata } as DocumentSnapshot);

  await vi.waitFor(() =>
    expect(types()).toEqual(["read-start", "read-success"]),
  );
});

it("a once collection hook reports the collection path", async () => {
  vi.mocked(getDocs).mockResolvedValue({
    metadata,
    docs: [],
  } as unknown as QuerySnapshot);

  const hook = await renderHook(() => useCollectionOnceResult(items));

  expect(hook.current.value).toEqual([]);
  expect(events).toMatchObject([
    { type: "read-start", target: "collection", path: "items" },
    { type: "read-success", target: "collection", path: "items" },
  ]);
});

it("the count hook reports a count read", async () => {
  vi.mocked(getCountFromServer).mockResolvedValue({
    data: () => ({ count: 2 }),
  } as Awaited<ReturnType<typeof getCountFromServer>>);

  const hook = await renderHook(() => useCollectionCountOnceResult(items));

  expect(hook.current.value).toBe(2);
  expect(events).toMatchObject([
    { type: "read-start", operation: "count", path: "items" },
    { type: "read-success", operation: "count", count: 2, path: "items" },
  ]);
});

it("a collection hook keeps the SDK message and the original error", async () => {
  const failure = Object.assign(new Error("invalid query"), {
    code: "invalid-argument",
  });
  vi.mocked(onSnapshot).mockImplementationOnce(() => {
    throw failure;
  });

  const rendering = renderHook(() => useCollection(items));

  await expect(rendering).rejects.toThrow(
    "Failed to execute query on items: invalid query",
  );
  await expect(rendering).rejects.toHaveProperty("cause", failure);
});
