import { limit } from "@react-native-firebase/firestore";
import { useMemo } from "react";
import type {
  CollectionReference,
  DocumentData,
  QueryConstraints,
} from "./firestore-types";
import {
  type CollectionHook,
  type CollectionOnceHook,
  useCollection_fork,
  useCollectionOnce_fork,
} from "./fork";
import { makeMutableDocument } from "./make-mutable-document";
import { query } from "./typed-modular";
import type { FsMutableDocument } from "./types";
import { getErrorMessage } from "./utils";

function collectionQuery<T extends DocumentData>(
  collection: CollectionReference<T>,
  constraints: QueryConstraints,
) {
  return constraints.length
    ? query(collection, ...constraints)
    : query(collection, limit(500));
}

function useCollectionValue<T extends DocumentData>([
  snapshot,
  isLoading,
  error,
]: CollectionHook<T> | CollectionOnceHook<T>) {
  const value = useMemo(
    () => snapshot?.docs.map((item) => makeMutableDocument(item)),
    [snapshot],
  );
  return { value, isLoading, error };
}

export function useCollectionResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  ...constraints: QueryConstraints
) {
  return useCollectionValue(
    useCollection_fork(
      collectionQuery(collection, constraints),
      collection.path,
    ),
  );
}

export function useCollectionOnceResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  ...constraints: QueryConstraints
) {
  return useCollectionValue(
    useCollectionOnce_fork(
      collectionQuery(collection, constraints),
      collection.path,
    ),
  );
}

export function useCollection<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  ...queryConstraints: QueryConstraints
): [FsMutableDocument<T>[], false] | [undefined, true] {
  const { value: docs, error } = useCollectionResult(
    collectionRef,
    ...queryConstraints,
  );
  if (error) {
    throw new Error(
      `Failed to execute query on ${collectionRef.path}: ${getErrorMessage(error)}`,
      { cause: error },
    );
  }
  return docs ? [docs, false] : [undefined, true];
}

export function useCollectionOnce<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  ...queryConstraints: QueryConstraints
): [FsMutableDocument<T>[], false] | [undefined, true] {
  const { value: docs, error } = useCollectionOnceResult(
    collectionRef,
    ...queryConstraints,
  );
  if (error) {
    throw new Error(
      `Failed to execute query on ${collectionRef.path}: ${getErrorMessage(error)}`,
      { cause: error },
    );
  }
  return docs ? [docs, false] : [undefined, true];
}

/**
 * @deprecated Use `useCollection`, which does the same, or
 * `useCollectionResult` to handle errors in the component.
 */
export function useCollectionMaybe<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  ...queryConstraints: QueryConstraints
): [FsMutableDocument<T>[] | undefined, boolean] {
  const {
    value: docs,
    error,
    isLoading,
  } = useCollectionResult(collectionRef, ...queryConstraints);
  if (error) {
    throw new Error(
      `Failed to execute query on ${collectionRef.path}: ${getErrorMessage(error)}`,
      { cause: error },
    );
  }
  return [docs, isLoading];
}
