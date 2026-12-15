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

it.each([
  ["getDocument", () => getDocument(items, "a"), "mock/a"],
  ["getDocumentMaybe", () => getDocumentMaybe(items, "a"), "mock/a"],
  ["getDocumentData", () => getDocumentData(items, "a"), "mock/a"],
  ["getDocumentDataMaybe", () => getDocumentDataMaybe(items, "a"), "mock/a"],
  ["getSpecificDocument", () => getSpecificDocument(ref), "items/a"],
  ["getSpecificDocumentData", () => getSpecificDocumentData(ref), "items/a"],
] as const)("%s reports a document read", async (_name, get, path) => {
  vi.mocked(getDoc).mockResolvedValue(snapshot);

  expect(await get()).toBeDefined();

  expect(events).toMatchObject([
    { type: "read-start", operation: "get", target: "document", path },
    { type: "read-success", operation: "get", target: "document", path },
  ]);
});

it.each([
  ["getDocuments", () => getDocuments(items)],
  ["getDocumentsData", () => getDocumentsData(items)],
] as const)("%s reports a collection read", async (_name, get) => {
  vi.mocked(query).mockReturnValue({} as Query);
  vi.mocked(getDocs).mockResolvedValue({
    metadata,
    docs: [snapshot],
  } as unknown as QuerySnapshot);

  expect(await get()).toHaveLength(1);

  expect(events).toMatchObject([
    { type: "read-start", target: "collection", path: "items" },
    { type: "read-success", target: "collection", path: "items" },
  ]);
});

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
