import {
  getCountFromServer,
  getDoc,
  getDocs,
  query,
} from "@react-native-firebase/firestore";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  getCollectionCount,
  getDocument,
  getDocumentData,
  getDocumentDataMaybe,
  getDocumentMaybe,
  getDocuments,
  getDocumentsData,
  getDocumentTx,
  getSpecificDocument,
  getSpecificDocumentData,
  observeFirestore,
  type CollectionReference,
  type DocumentReference,
  type DocumentSnapshot,
  type FirestoreEvent,
  type Query,
  type QuerySnapshot,
  type Transaction,
} from "../index";

type Item = { price: number };
const items = { path: "items" } as CollectionReference<Item>;
const ref = { path: "items/a" } as DocumentReference<Item>;
const metadata = { fromCache: false, hasPendingWrites: false };
const snapshot = {
  id: "a",
  ref,
  metadata,
  exists: () => true,
  data: () => ({ price: 1 }),
} as unknown as DocumentSnapshot<Item>;

let events: FirestoreEvent[] = [];
let removeListener: () => void;

beforeEach(() => {
  vi.clearAllMocks();
  events = [];
  removeListener = observeFirestore((event) => events.push(event));
});

afterEach(() => removeListener());

function named<F extends (...args: never[]) => unknown>(...functions: F[]) {
  return functions.map((item) => [item.name, item] as const);
}

function expectRead(target: "document" | "collection", path: string) {
  expect(events).toMatchObject([
    { type: "read-start", operation: "get", target, path },
    { type: "read-success", operation: "get", target, path },
  ]);
}

it.each(
  named(getDocument, getDocumentMaybe, getDocumentData, getDocumentDataMaybe),
)("%s reports a document read", async (_name, get) => {
  vi.mocked(getDoc).mockResolvedValue(snapshot);

  expect(await get(items, "a")).toBeDefined();

  expectRead("document", "mock/a");
});

it.each(named(getSpecificDocument, getSpecificDocumentData))(
  "%s reports a document read",
  async (_name, get) => {
    vi.mocked(getDoc).mockResolvedValue(snapshot);

    expect(await get(ref)).toBeDefined();

    expectRead("document", "items/a");
  },
);

it.each(named(getDocuments, getDocumentsData))(
  "%s reports a collection read",
  async (_name, get) => {
    vi.mocked(query).mockReturnValue({} as Query);
    vi.mocked(getDocs).mockResolvedValue({
      metadata,
      docs: [snapshot],
    } as unknown as QuerySnapshot);

    expect(await get(items)).toHaveLength(1);

    expectRead("collection", "items");
  },
);

it("getCollectionCount reports a count read", async () => {
  vi.mocked(query).mockReturnValue({} as Query);
  vi.mocked(getCountFromServer).mockResolvedValue({
    data: () => ({ count: 4 }),
  } as Awaited<ReturnType<typeof getCountFromServer>>);

  expect(await getCollectionCount(items)).toBe(4);

  expect(events).toMatchObject([
    { type: "read-start", operation: "count", path: "items" },
    { type: "read-success", operation: "count", count: 4, path: "items" },
  ]);
});

it("a transaction read emits nothing", async () => {
  const transaction = {
    get: vi.fn().mockResolvedValue(snapshot),
  } as unknown as Transaction;

  expect((await getDocumentTx(transaction, items, "a")).id).toBe("a");

  expect(events).toEqual([]);
});
