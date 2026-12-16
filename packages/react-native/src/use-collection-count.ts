import type { ReadResult } from "./types";
import { useCallback, useEffect } from "react";
import {
  isEqualQuery,
  useLoadingValue,
  useIsFirestoreQueryEqual,
  useLatestRead,
} from "./fork/helpers";
import { countCollection } from "./observer/operations";
import { query as firestoreQuery } from "./typed-modular";
import type {
  QueryConstraints,
  DocumentData,
  CollectionReference,
  FirestoreError,
  Query,
} from "./firestore-types";
import { getErrorMessage } from "./utils";

function useCollectionCount<T extends DocumentData>(
  collectionQuery: Query<T>,
  collectionPath: string,
): [number | undefined, boolean, FirestoreError | undefined, () => void] {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    number | undefined,
    FirestoreError
  >();
  const ref = useIsFirestoreQueryEqual<Query<T>>(collectionQuery, reset);

  const beginRead = useLatestRead(ref);
  const loadData = useCallback(
    async (q: Query<T> | undefined, path: string) => {
      if (!q) {
        setValue(undefined);
        return;
      }

      const isCurrent = beginRead();
      try {
        const count = await countCollection(q, path);
        if (isCurrent()) {
          setValue(count);
        }
      } catch (err) {
        if (isCurrent()) {
          setError(err as FirestoreError);
        }
      }
    },
    [beginRead, setValue, setError],
  );

  const reloadData = useCallback(
    () => loadData(ref.current, collectionPath),
    [loadData, ref.current],
  );

  useEffect(() => {
    loadData(ref.current, collectionPath).catch(setError);
  }, [ref.current]);

  /** The comparison ref updates in an effect, one render after the prop. */
  if (!isEqualQuery(collectionQuery, ref.current)) {
    return [undefined, true, undefined, reloadData];
  }
  return [value, loading, error, reloadData];
}

export function useCollectionCountOnceResult<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  ...queryConstraints: QueryConstraints
): ReadResult<number> {
  const [value, isLoading, error] = useCollectionCount(
    firestoreQuery(collectionRef, ...queryConstraints),
    collectionRef.path,
  );

  return { value, isLoading, error };
}

export function useCollectionCountOnce<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  ...queryConstraints: QueryConstraints
): [number, false] | [undefined, true] {
  const { value, error } = useCollectionCountOnceResult(
    collectionRef,
    ...queryConstraints,
  );
  if (error) {
    throw new Error(
      `Failed to execute query on ${collectionRef.path}: ${getErrorMessage(error)}`,
      { cause: error },
    );
  }

  return value !== undefined ? [value, false] : [undefined, true];
}
