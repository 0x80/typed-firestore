import {
  getDoc,
  getDocs,
  query,
  type CollectionReference,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QuerySnapshot,
  type Transaction,
} from "firebase/firestore";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  deleteDocument,
  deleteSpecificDocument,
  getDocument,
  getDocumentData,
  getDocumentDataMaybe,
  getDocumentMaybe,
  getDocuments,
  getDocumentsData,
  getDocumentTx,
  getSpecificDocument,
  getSpecificDocumentData,
  makeMutableDocument,
  makeMutableDocumentTx,
  observeFirestore,
  setDocument,
  setSpecificDocument,
  updateDocument,
  updateSpecificDocument,
  type FirestoreEvent,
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
  data: () => ({ price: 0 }),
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

it("a transaction read emits nothing", async () => {
  const transaction = {
    get: vi.fn().mockResolvedValue(snapshot),
  } as unknown as Transaction;

  expect((await getDocumentTx(transaction, items, "a")).id).toBe("a");

  expect(events).toEqual([]);
});

const data = { price: 1 };

it.each([
  ["setDocument", () => setDocument(items, "a", data), "mock/a"],
  ["setSpecificDocument", () => setSpecificDocument(ref, data), "items/a"],
] as const)("%s reports a set without options", async (_name, write, path) => {
  await write();

  expect(events).toMatchObject([
    { type: "write-start", operation: "set", data, path },
    { type: "write-success", path },
  ]);
  expect(events[0]).not.toHaveProperty("options");
});

it.each([
  ["setDocument", () => setDocument(items, "a", data, { merge: true })],
  [
    "setSpecificDocument",
    () => setSpecificDocument(ref, data, { merge: true }),
  ],
] as const)("%s reports its options", async (_name, write) => {
  await write();

  expect(events[0]).toMatchObject({
    type: "write-start",
    operation: "set",
    data,
    options: { merge: true },
  });
});

it.each([
  ["updateDocument", () => updateDocument(items, "a", data), "mock/a"],
  [
    "updateSpecificDocument",
    () => updateSpecificDocument(ref, data),
    "items/a",
  ],
  ["update", () => makeMutableDocument(snapshot).update(data), "items/a"],
  [
    "updateWithPartial",
    () => makeMutableDocument(snapshot).updateWithPartial(data),
    "items/a",
  ],
] as const)("%s reports an update", async (_name, write, path) => {
  await write();

  expect(events).toMatchObject([
    { type: "write-start", operation: "update", data, path },
    { type: "write-success", path },
  ]);
});

it.each([
  ["deleteDocument", () => deleteDocument(items, "a"), "mock/a"],
  ["deleteSpecificDocument", () => deleteSpecificDocument(ref), "items/a"],
  ["delete", () => makeMutableDocument(snapshot).delete(), "items/a"],
] as const)("%s reports a delete", async (_name, write, path) => {
  await write();

  expect(events).toMatchObject([
    { type: "write-start", operation: "delete", path },
    { type: "write-success", path },
  ]);
});

it("a transaction write emits nothing", () => {
  const update = vi.fn();
  const transaction = { update } as unknown as Transaction;

  makeMutableDocumentTx(snapshot, transaction).update(data);

  expect(update).toHaveBeenCalledExactlyOnceWith(ref, data);
  expect(events).toEqual([]);
});
