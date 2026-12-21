import { documentId, where } from "@react-native-firebase/firestore";
import type {
  CollectionReference,
  DocumentData,
  FirestoreError,
} from "~/firestore-types";
import { useMemo, useState } from "react";
import { batchIds, type IdBatch } from "./live/batch-ids";
import { useQueryListeners } from "./live/use-query-listeners";
import { makeMutableDocument } from "./make-mutable-document";
import { query } from "./typed-modular";
import type { FsMutableDocument } from "./types";
import { getErrorMessage } from "./utils";

/** The result of `useDocumentsResult`. */
export type DocumentsResult<T extends DocumentData> = {
  /**
   * One entry per requested id, in the order of the ids. An entry is undefined
   * when the document does not exist, has not loaded yet, or its read failed.
   * Undefined as a whole until every requested document has loaded once.
   */
  value: (FsMutableDocument<T> | undefined)[] | undefined;
  isLoading: boolean;
  error: FirestoreError | undefined;
  /** Listens again to the documents whose read failed. */
  retry: () => void;
};

type Batching = {
  path: string;
  /** The same path in another database is another collection. */
  firestore: CollectionReference<DocumentData>["firestore"];
  /** Increases when the collection changes, so no state carries over. */
  generation: number;
  batches: readonly IdBatch[];
  hasSettled: boolean;
};

/**
 * Use the documents with the given ids from one collection and subscribe to
 * changes, returning a read failure instead of throwing it.
 */
export function useDocumentsResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  ids: readonly string[],
): DocumentsResult<T> {
  const [stored, setStored] = useState<Batching>(() => ({
    path: collection.path,
    firestore: collection.firestore,
    generation: 0,
    batches: [],
    hasSettled: false,
  }));

  let current =
    stored.path === collection.path && stored.firestore === collection.firestore
      ? stored
      : {
          path: collection.path,
          firestore: collection.firestore,
          generation: stored.generation + 1,
          batches: [],
          hasSettled: false,
        };
  const batches = batchIds(current.batches, ids, current.generation);
  if (batches !== current.batches) {
    current = { ...current, batches };
  }

  const { states, retryFailed } = useQueryListeners(
    collection.path,
    batches.map((batch) => ({
      key: batch.key,
      query: query(collection, where(documentId(), "in", batch.ids)),
    })),
  );

  const isLoading = batches.some((batch) => !states.get(batch.key)?.isSettled);
  if (!isLoading && !current.hasSettled) {
    current = { ...current, hasSettled: true };
  }
  if (current !== stored) setStored(current);

  const error = batches
    .map((batch) => states.get(batch.key)?.error)
    .find((batchError) => batchError !== undefined);

  const joinedIds = ids.join("/");
  const documents = useMemo(() => {
    const byId = new Map<string, FsMutableDocument<T>>();
    for (const batch of batches) {
      const snapshot = states.get(batch.key)?.snapshot;
      if (!snapshot) continue;
      const wanted = new Set(batch.ids);
      for (const document of snapshot.docs) {
        if (wanted.has(document.id)) {
          byId.set(document.id, makeMutableDocument(document));
        }
      }
    }
    return joinedIds === ""
      ? []
      : joinedIds.split("/").map((id) => byId.get(id));
  }, [batches, states, joinedIds]);

  return {
    value: isLoading && !current.hasSettled ? undefined : documents,
    isLoading,
    error,
    retry: retryFailed,
  };
}

/**
 * Use the documents with the given ids from one collection and subscribe to
 * changes. Entries are undefined for documents that do not exist. Throws when
 * a read fails.
 */
export function useDocuments<T extends DocumentData>(
  collection: CollectionReference<T>,
  ids: readonly string[],
):
  | [(FsMutableDocument<T> | undefined)[], false]
  | [(FsMutableDocument<T> | undefined)[] | undefined, true] {
  const { value, isLoading, error } = useDocumentsResult(collection, ids);
  if (error) {
    throw new Error(
      `Failed to execute query on ${collection.path}: ${getErrorMessage(error)}`,
      { cause: error },
    );
  }
  return isLoading ? [value, true] : [value!, false];
}
