import type { ReadResult } from "./types";
import { useCallback, useEffect } from "react";
import {
  useLoadingValue,
  useIsFirestoreQueryEqual,
  useIsMounted,
} from "./fork/helpers";
import { getCount } from "./firestore";
import { type FirestoreError } from "@react-native-firebase/firestore";
import { query as firestoreQuery } from "./typed-modular";
import type {
  QueryConstraints,
  DocumentData,
  CollectionReference,
  Query,
} from "./firestore-types";
import { getErrorMessage } from "./utils";

function useCollectionCount<T extends DocumentData>(
  collectionQuery?: Query<T>,
): [number | undefined, boolean, FirestoreError | undefined, () => void] {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    number | undefined,
    FirestoreError
  >();
  const isMounted = useIsMounted();
  const ref = useIsFirestoreQueryEqual<Query<T>>(collectionQuery, reset);

  const loadData = useCallback(async (q?: Query<T> | null) => {
    if (!q) {
      setValue(undefined);
      return;
    }

    try {
      const result = await getCount(q);
      if (isMounted.current) {
        setValue(result.data().count);
      }
    } catch (err) {
      if (isMounted.current) {
        setError(err as FirestoreError);
      }
    }
  }, []);

  const reloadData = useCallback(
    () => loadData(ref.current),
    [loadData, ref.current],
  );

  useEffect(() => {
    loadData(ref.current).catch(setError);
  }, [ref.current]);

  return [value, loading, error, reloadData];
}

export function useCollectionCountOnceResult<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  ...queryConstraints: QueryConstraints
): ReadResult<number> {
  const [value, isLoading, error] = useCollectionCount(
    firestoreQuery(collectionRef, ...queryConstraints),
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
    );
  }

  return value !== undefined ? [value, false] : [undefined, true];
}
