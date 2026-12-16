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
  type SetOptions,
} from "@react-native-firebase/firestore";
import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  FirestoreError,
  Query,
  QuerySnapshot,
  SnapshotListenOptions,
} from "~/firestore-types";
import type { ReadStartEvent } from "./events";
import { emit, hasListeners, nextOperationId } from "./registry";
import type { TargetSnapshot } from "./target-snapshot";

type ReadSource = ReadStartEvent["source"];

type Operation = {
  id: number;
  target: "document" | "collection";
  path: string;
};

function startOperation(target: Operation["target"], path: string): Operation {
  return { id: nextOperationId(), target, path };
}

/**
 * The type system cannot relate an operation's target to its snapshot. The
 * exported functions below pair them.
 */
function withSnapshot(
  operation: Operation,
  snapshot: DocumentSnapshot | QuerySnapshot,
) {
  return { ...operation, snapshot } as Operation & TargetSnapshot;
}

/**
 * Wraps the caller's callbacks so that an event is emitted before the caller
 * receives the value, and returns the function that ends the subscription.
 */
function listen<S extends DocumentSnapshot | QuerySnapshot>(
  operation: Operation,
  subscribe: (
    onNext: (snapshot: S) => void,
    onError: (error: FirestoreError) => void,
  ) => () => void,
  onNext: (snapshot: S) => void,
  onError: (error: FirestoreError) => void,
): () => void {
  emit({ ...operation, type: "listen-start" });

  let unsubscribe: () => void;
  try {
    unsubscribe = subscribe(
      (snapshot) => {
        if (hasListeners()) {
          const { fromCache, hasPendingWrites } = snapshot.metadata;
          emit({
            ...withSnapshot(operation, snapshot),
            type: "listen-snapshot",
            fromCache,
            hasPendingWrites,
          });
        }
        onNext(snapshot);
      },
      (error) => {
        emit({ ...operation, type: "listen-error", error });
        onError(error);
      },
    );
  } catch (error) {
    /** The SDK validates some queries only when subscribing. */
    emit({ ...operation, type: "listen-error", error });
    throw error;
  }

  let hasEnded = false;

  return () => {
    if (hasEnded) return;
    hasEnded = true;
    unsubscribe();
    emit({ ...operation, type: "listen-end" });
  };
}

export function listenToDocument<T extends DocumentData>(
  reference: DocumentReference<T>,
  options: SnapshotListenOptions | undefined,
  onNext: (snapshot: DocumentSnapshot<T>) => void,
  onError: (error: FirestoreError) => void,
): () => void {
  return listen<DocumentSnapshot<T>>(
    startOperation("document", reference.path),
    (next, error) =>
      options
        ? onSnapshot(reference, options, next, error)
        : onSnapshot(reference, next, error),
    onNext,
    onError,
  );
}

export function listenToCollection<T extends DocumentData>(
  query: Query<T>,
  collectionPath: string,
  options: SnapshotListenOptions | undefined,
  onNext: (snapshot: QuerySnapshot<T>) => void,
  onError: (error: FirestoreError) => void,
): () => void {
  return listen<QuerySnapshot<T>>(
    startOperation("collection", collectionPath),
    (next, error) =>
      options
        ? onSnapshot(query, options, next, error)
        : onSnapshot(query, next, error),
    onNext,
    onError,
  );
}

async function read<S extends DocumentSnapshot | QuerySnapshot>(
  operation: Operation,
  source: ReadSource,
  get: () => Promise<S>,
): Promise<S> {
  emit({ ...operation, type: "read-start", operation: "get", source });

  let snapshot: S;
  try {
    snapshot = await get();
  } catch (error) {
    emit({ ...operation, type: "read-error", operation: "get", source, error });
    throw error;
  }

  if (hasListeners()) {
    emit({
      ...withSnapshot(operation, snapshot),
      type: "read-success",
      operation: "get",
      source,
      fromCache: snapshot.metadata.fromCache,
    });
  }
  return snapshot;
}

export function readDocument<T extends DocumentData>(
  reference: DocumentReference<T>,
  source: ReadSource = "default",
): Promise<DocumentSnapshot<T>> {
  const get = {
    default: getDoc,
    cache: getDocFromCache,
    server: getDocFromServer,
  }[source];

  return read<DocumentSnapshot<T>>(
    startOperation("document", reference.path),
    source,
    () => get(reference),
  );
}

export function readCollection<T extends DocumentData>(
  query: Query<T>,
  collectionPath: string,
  source: ReadSource = "default",
): Promise<QuerySnapshot<T>> {
  const get = {
    default: getDocs,
    cache: getDocsFromCache,
    server: getDocsFromServer,
  }[source];

  return read<QuerySnapshot<T>>(
    startOperation("collection", collectionPath),
    source,
    () => get(query),
  );
}

export async function countCollection<T extends DocumentData>(
  query: Query<T>,
  collectionPath: string,
): Promise<number> {
  const operation = startOperation("collection", collectionPath);
  emit({
    ...operation,
    type: "read-start",
    operation: "count",
    source: "server",
  });

  let count: number;
  try {
    const snapshot = await getCountFromServer(query);
    count = snapshot.data().count;
  } catch (error) {
    emit({
      ...operation,
      type: "read-error",
      operation: "count",
      source: "server",
      error,
    });
    throw error;
  }

  emit({
    ...operation,
    type: "read-success",
    operation: "count",
    source: "server",
    count,
  });
  return count;
}

export type DocumentWrite =
  | { operation: "set"; data: unknown; options?: SetOptions }
  | { operation: "update"; data: unknown }
  | { operation: "delete" };

function performWrite(
  reference: DocumentReference,
  write: DocumentWrite,
): Promise<void> {
  if (write.operation === "delete") return deleteDoc(reference);

  const data = write.data as DocumentData;
  if (write.operation === "update") return updateDoc(reference, data);

  return write.options
    ? setDoc(reference, data, write.options)
    : setDoc(reference, data);
}

/**
 * Not an async function, because the SDK throws synchronously on invalid data
 * and the caller has to see that same throw.
 */
export function writeDocument(
  reference: DocumentReference,
  write: DocumentWrite,
): Promise<void> {
  const operation = startOperation("document", reference.path);
  emit({ ...operation, type: "write-start", ...write });

  function fail(error: unknown): never {
    emit({ ...operation, type: "write-error", error });
    throw error;
  }

  let result: Promise<void>;
  try {
    result = performWrite(reference, write);
  } catch (error) {
    return fail(error);
  }

  return result.then(() => emit({ ...operation, type: "write-success" }), fail);
}
