import {
  deleteDoc,
  getCountFromServer,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  onSnapshot,
  setDoc,
  updateDoc,
} from "@react-native-firebase/firestore";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import type {
  DocumentReference,
  DocumentSnapshot,
  Query,
  QuerySnapshot,
} from "../firestore-types";
import {
  type FirestoreEvent,
  observeFirestore,
  listenToCollection,
  listenToDocument,
  readCollection,
  readDocument,
} from "~/index";
import { countCollection, writeDocument } from "~/observer/operations";

/** Not every tsconfig in this monorepo includes a lib that declares it. */
declare const console: { error: (...data: unknown[]) => void };

const reference = { path: "items/a" } as DocumentReference;
/** A query has no path, so the wrappers have to take it from the caller. */
const query = {} as Query;
const metadata = { fromCache: true, hasPendingWrites: false };
const documentSnapshot = { metadata } as DocumentSnapshot;
const querySnapshot = { metadata } as QuerySnapshot;
const failure = new Error("denied");

let events: FirestoreEvent[] = [];
let removeListener: () => void;

beforeEach(() => {
  vi.clearAllMocks();
  events = [];
  removeListener = observeFirestore((event) => events.push(event));
});

afterEach(() => removeListener());

/** Asserts what all events of one operation share, and returns their types. */
function types(target: "document" | "collection", path: string) {
  for (const event of events) {
    expect(event).toMatchObject({ id: events[0]?.id, target, path });
  }
  return events.map((event) => event.type);
}

/** The callbacks are the last two arguments, with or without options. */
function subscribedCallbacks() {
  return vi.mocked(onSnapshot).mock.calls[0]!.slice(-2) as unknown as [
    (snapshot: unknown) => void,
    (error: Error) => void,
  ];
}

describe("listenToDocument", () => {
  it("reports the subscription, its snapshots and one end", () => {
    const unsubscribe = vi.fn();
    vi.mocked(onSnapshot).mockReturnValue(unsubscribe);
    const onNext = vi.fn(() => {
      expect(events.at(-1)?.type).toBe("listen-snapshot");
    });

    const stop = listenToDocument(reference, undefined, onNext, vi.fn());
    subscribedCallbacks()[0](documentSnapshot);
    stop();
    stop();

    expect(types("document", "items/a")).toEqual([
      "listen-start",
      "listen-snapshot",
      "listen-end",
    ]);
    expect(events[1]).toMatchObject({
      fromCache: true,
      hasPendingWrites: false,
    });
    expect(events[1]).toHaveProperty("snapshot", documentSnapshot);
    expect(onNext).toHaveBeenCalledExactlyOnceWith(documentSnapshot);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("reports an error before handing it to the caller", () => {
    vi.mocked(onSnapshot).mockReturnValue(vi.fn());
    const onError = vi.fn(() => {
      expect(events.at(-1)?.type).toBe("listen-error");
    });

    listenToDocument(reference, undefined, vi.fn(), onError);
    subscribedCallbacks()[1](failure);

    expect(types("document", "items/a")).toEqual([
      "listen-start",
      "listen-error",
    ]);
    expect((events[1] as { error: unknown }).error).toBe(failure);
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it("passes options to the SDK only when given", () => {
    vi.mocked(onSnapshot).mockReturnValue(vi.fn());
    const options = { includeMetadataChanges: true };

    listenToDocument(reference, undefined, vi.fn(), vi.fn());
    listenToDocument(reference, options, vi.fn(), vi.fn());

    expect(vi.mocked(onSnapshot).mock.calls).toEqual([
      [reference, expect.any(Function), expect.any(Function)],
      [reference, options, expect.any(Function), expect.any(Function)],
    ]);
  });

  it("reports and rethrows a synchronous throw", () => {
    vi.mocked(onSnapshot).mockImplementationOnce(() => {
      throw failure;
    });
    const onError = vi.fn();

    expect(() =>
      listenToDocument(reference, undefined, vi.fn(), onError),
    ).toThrow(failure);

    expect(types("document", "items/a")).toEqual([
      "listen-start",
      "listen-error",
    ]);
    expect((events[1] as { error: unknown }).error).toBe(failure);
    expect(onError).not.toHaveBeenCalled();
  });

  it("hands the snapshot to the caller when an observer throws", () => {
    vi.mocked(onSnapshot).mockReturnValue(vi.fn());
    const consoleError = vi.spyOn(console, "error").mockReturnValue(undefined);
    const removeBroken = observeFirestore(() => {
      throw failure;
    });
    const onNext = vi.fn();

    listenToDocument(reference, undefined, onNext, vi.fn());
    subscribedCallbacks()[0](documentSnapshot);
    removeBroken();
    consoleError.mockRestore();

    expect(onNext).toHaveBeenCalledExactlyOnceWith(documentSnapshot);
  });

  it("reports the end after the SDK has unsubscribed", () => {
    const unsubscribe = vi.fn(() => {
      expect(events.at(-1)?.type).toBe("listen-start");
    });
    vi.mocked(onSnapshot).mockReturnValue(unsubscribe);

    listenToDocument(reference, undefined, vi.fn(), vi.fn())();

    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(events.at(-1)?.type).toBe("listen-end");
  });

  it("uses a new id for each subscription", () => {
    vi.mocked(onSnapshot).mockReturnValue(vi.fn());

    listenToDocument(reference, undefined, vi.fn(), vi.fn());
    listenToDocument(reference, undefined, vi.fn(), vi.fn());

    expect(events[0]?.id).not.toBe(events[1]?.id);
  });
});

describe("listenToCollection", () => {
  it("reports the subscription, its snapshots and one end", () => {
    const unsubscribe = vi.fn();
    vi.mocked(onSnapshot).mockReturnValue(unsubscribe);
    const onNext = vi.fn();

    const stop = listenToCollection(query, "items", undefined, onNext, vi.fn());
    subscribedCallbacks()[0](querySnapshot);
    stop();
    stop();

    expect(types("collection", "items")).toEqual([
      "listen-start",
      "listen-snapshot",
      "listen-end",
    ]);
    expect(events[1]).toMatchObject({
      fromCache: true,
      hasPendingWrites: false,
    });
    expect(onNext).toHaveBeenCalledExactlyOnceWith(querySnapshot);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(vi.mocked(onSnapshot).mock.calls[0]).toEqual([
      query,
      expect.any(Function),
      expect.any(Function),
    ]);
  });

  it("reports an error before handing it to the caller", () => {
    vi.mocked(onSnapshot).mockReturnValue(vi.fn());
    const onError = vi.fn();

    listenToCollection(query, "items", undefined, vi.fn(), onError);
    subscribedCallbacks()[1](failure);

    expect(types("collection", "items")).toEqual([
      "listen-start",
      "listen-error",
    ]);
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
  });
});

describe("readDocument", () => {
  it.each([
    [undefined, "default", getDoc],
    ["cache", "cache", getDocFromCache],
    ["server", "server", getDocFromServer],
  ] as const)("reads from source %s", async (source, reported, read) => {
    vi.mocked(read).mockResolvedValue(documentSnapshot);

    expect(await readDocument(reference, source)).toBe(documentSnapshot);

    expect(vi.mocked(read).mock.calls).toEqual([[reference]]);
    expect(types("document", "items/a")).toEqual([
      "read-start",
      "read-success",
    ]);
    expect(events[0]).toMatchObject({ operation: "get", source: reported });
    expect(events[1]).toMatchObject({
      operation: "get",
      source: reported,
      fromCache: true,
    });
    expect(events[1]).toHaveProperty("snapshot", documentSnapshot);
  });

  it("reports and rethrows a failure", async () => {
    vi.mocked(getDocFromServer).mockRejectedValue(failure);

    await expect(readDocument(reference, "server")).rejects.toBe(failure);

    expect(types("document", "items/a")).toEqual(["read-start", "read-error"]);
    expect(events[1]).toMatchObject({
      operation: "get",
      source: "server",
      error: failure,
    });
    expect((events[1] as { error: unknown }).error).toBe(failure);
  });
});

describe("readCollection", () => {
  it.each([
    [undefined, "default", getDocs],
    ["cache", "cache", getDocsFromCache],
    ["server", "server", getDocsFromServer],
  ] as const)("reads from source %s", async (source, reported, read) => {
    vi.mocked(read).mockResolvedValue(querySnapshot);

    expect(await readCollection(query, "items", source)).toBe(querySnapshot);

    expect(vi.mocked(read).mock.calls).toEqual([[query]]);
    expect(types("collection", "items")).toEqual([
      "read-start",
      "read-success",
    ]);
    expect(events[0]).toMatchObject({ operation: "get", source: reported });
    expect(events[1]).toMatchObject({
      operation: "get",
      source: reported,
      fromCache: true,
    });
  });

  it("reports and rethrows a failure", async () => {
    vi.mocked(getDocsFromCache).mockRejectedValue(failure);

    await expect(readCollection(query, "items", "cache")).rejects.toBe(failure);

    expect(types("collection", "items")).toEqual(["read-start", "read-error"]);
    expect(events[1]).toMatchObject({
      operation: "get",
      source: "cache",
      error: failure,
    });
  });
});

describe("countCollection", () => {
  it("reports the count", async () => {
    vi.mocked(getCountFromServer).mockResolvedValue({
      data: () => ({ count: 3 }),
    } as Awaited<ReturnType<typeof getCountFromServer>>);

    expect(await countCollection(query, "items")).toBe(3);

    expect(vi.mocked(getCountFromServer).mock.calls).toEqual([[query]]);
    expect(types("collection", "items")).toEqual([
      "read-start",
      "read-success",
    ]);
    expect(events[0]).toMatchObject({ operation: "count", source: "server" });
    expect(events[1]).toMatchObject({
      operation: "count",
      source: "server",
      count: 3,
    });
  });

  it("reports and rethrows a failure", async () => {
    vi.mocked(getCountFromServer).mockRejectedValue(failure);

    await expect(countCollection(query, "items")).rejects.toBe(failure);

    expect(types("collection", "items")).toEqual(["read-start", "read-error"]);
    expect(events[1]).toMatchObject({
      operation: "count",
      source: "server",
      error: failure,
    });
  });
});

describe("writeDocument", () => {
  const data = { price: 1 };
  const options = { merge: true };

  it.each([
    [{ operation: "set", data }, setDoc, [reference, data]],
    [{ operation: "set", data, options }, setDoc, [reference, data, options]],
    [{ operation: "update", data }, updateDoc, [reference, data]],
    [{ operation: "delete" }, deleteDoc, [reference]],
  ] as const)("performs and reports %o", async (write, perform, args) => {
    await writeDocument(reference, write);

    expect(vi.mocked(perform).mock.calls).toEqual([args]);
    expect(types("document", "items/a")).toEqual([
      "write-start",
      "write-success",
    ]);
    expect(events[0]).toMatchObject(write);
    expect("options" in events[0]!).toBe("options" in write);
  });

  it("reports and rethrows a rejection", async () => {
    vi.mocked(updateDoc).mockRejectedValueOnce(failure);

    await expect(
      writeDocument(reference, { operation: "update", data }),
    ).rejects.toBe(failure);

    expect(types("document", "items/a")).toEqual([
      "write-start",
      "write-error",
    ]);
    expect((events[1] as { error: unknown }).error).toBe(failure);
  });

  it("reports and rethrows a synchronous throw", () => {
    vi.mocked(setDoc).mockImplementationOnce(() => {
      throw failure;
    });

    expect(() => writeDocument(reference, { operation: "set", data })).toThrow(
      failure,
    );

    expect(types("document", "items/a")).toEqual([
      "write-start",
      "write-error",
    ]);
  });
});

it("narrows the snapshot type by target", () => {
  type SnapshotEvent = Extract<FirestoreEvent, { snapshot: unknown }>;

  expectTypeOf<
    Extract<SnapshotEvent, { target: "document" }>["snapshot"]
  >().toEqualTypeOf<DocumentSnapshot>();
  expectTypeOf<
    Extract<SnapshotEvent, { target: "collection" }>["snapshot"]
  >().toEqualTypeOf<QuerySnapshot>();
});

describe("with no listener registered", () => {
  it("does not inspect the snapshot", async () => {
    removeListener();
    const bare = {} as DocumentSnapshot;
    const onNext = vi.fn();
    vi.mocked(getDoc).mockResolvedValue(bare);
    vi.mocked(onSnapshot).mockReturnValue(vi.fn());

    expect(await readDocument(reference)).toBe(bare);
    listenToDocument(reference, undefined, onNext, vi.fn());
    subscribedCallbacks()[0](bare);

    expect(onNext).toHaveBeenCalledExactlyOnceWith(bare);
    expect(events).toEqual([]);
  });
});
