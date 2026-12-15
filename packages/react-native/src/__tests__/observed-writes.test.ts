import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  deleteDocument,
  deleteSpecificDocument,
  makeMutableDocument,
  makeMutableDocumentTx,
  observeFirestore,
  setDocument,
  setSpecificDocument,
  updateDocument,
  updateSpecificDocument,
  type CollectionReference,
  type DocumentReference,
  type DocumentSnapshot,
  type FirestoreEvent,
  type Transaction,
} from "../index";

type Item = { price: number };
const items = { path: "items" } as CollectionReference<Item>;
const ref = { path: "items/a" } as DocumentReference<Item>;
const snapshot = {
  id: "a",
  ref,
  data: () => ({ price: 0 }),
} as DocumentSnapshot<Item>;
const data = { price: 1 };

let events: FirestoreEvent[] = [];
let removeListener: () => void;

beforeEach(() => {
  vi.clearAllMocks();
  events = [];
  removeListener = observeFirestore((event) => events.push(event));
});

afterEach(() => removeListener());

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
