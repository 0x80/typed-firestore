import {
  type DocumentData,
  type FirestoreError,
  type Query,
  type QuerySnapshot,
  type SnapshotOptions,
} from "firebase/firestore";
import { useCallback, useEffect, useMemo } from "react";
import { listenToCollection, readCollection } from "~/observer/operations";
import {
  isQueryEqual,
  useIsFirestoreQueryEqual,
  useLatestRead,
  useLoadingValue,
} from "./helpers";
import type {
  CollectionDataHook,
  CollectionDataOnceHook,
  CollectionHook,
  CollectionOnceHook,
  DataOptions,
  InitialValueOptions,
  OnceDataOptions,
  OnceOptions,
  Options,
} from "./types";

/**
 * A query does not expose its path, so every hook here takes the collection
 * path next to it. It is required whenever the query is defined.
 */
export function useCollection_fork<T extends DocumentData = DocumentData>(
  query?: Query<T> | null,
  collectionPath?: string,
  options?: Options,
): CollectionHook<T> {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    QuerySnapshot<T>,
    FirestoreError
  >();
  const ref = useIsFirestoreQueryEqual<Query<T>>(query, reset);

  useEffect(() => {
    const target = ref.current;
    if (!target) {
      setValue(undefined);
      return undefined;
    }
    /** The comparison effect can change the target before cleanup runs. */
    let active = true;
    const isCurrent = () => active && ref.current === target;
    try {
      const unsubscribe = listenToCollection(
        target,
        collectionPath!,
        options?.snapshotListenOptions,
        (snapshot) => {
          if (isCurrent()) setValue(snapshot);
        },
        (err) => {
          if (isCurrent()) setError(err);
        },
      );
      return () => {
        active = false;
        unsubscribe();
      };
    } catch (err) {
      setError(err as FirestoreError);
      return undefined;
    }
  }, [ref.current]);

  /** The comparison ref updates in an effect, one render after the prop. */
  if (!isQueryEqual(query, ref.current)) return [undefined, true, undefined];
  return [value!, loading, error];
}

export function useCollectionOnce_fork<T extends DocumentData = DocumentData>(
  query?: Query<T> | null,
  collectionPath?: string,
  options?: OnceOptions,
): CollectionOnceHook<T> {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    QuerySnapshot<T>,
    FirestoreError
  >();
  const ref = useIsFirestoreQueryEqual<Query<T>>(query, reset);

  const beginRead = useLatestRead(ref);
  const loadData = useCallback(
    async (query?: Query<T> | null, path?: string, options?: OnceOptions) => {
      if (!query) {
        setValue(undefined);
        return;
      }

      const isCurrent = beginRead();
      try {
        const result = await readCollection(
          query,
          path!,
          options?.getOptions?.source,
        );
        if (isCurrent()) {
          setValue(result);
        }
      } catch (error) {
        if (isCurrent()) {
          setError(error as FirestoreError);
        }
      }
    },
    [beginRead, setValue, setError],
  );

  const reloadData = useCallback(
    () => loadData(ref.current, collectionPath, options),
    [loadData, ref.current],
  );

  useEffect(() => {
    loadData(ref.current, collectionPath, options).catch(setError);
  }, [ref.current]);

  if (!isQueryEqual(query, ref.current)) {
    return [undefined, true, undefined, reloadData];
  }
  return [value!, loading, error, reloadData];
}

export function useCollectionData_fork<T extends DocumentData = DocumentData>(
  query?: Query<T> | null,
  collectionPath?: string,
  options?: DataOptions & InitialValueOptions<T[]>,
): CollectionDataHook<T> {
  const [snapshots, loading, error] = useCollection_fork<T>(
    query,
    collectionPath,
    options,
  );

  const values = getValuesFromSnapshots<T>(
    snapshots,
    options?.snapshotOptions,
    options?.initialValue,
  );

  return [values, loading, error, snapshots];
}

export function useCollectionDataOnce_fork<
  T extends DocumentData = DocumentData,
>(
  query?: Query<T> | null,
  collectionPath?: string,
  options?: OnceDataOptions & InitialValueOptions<T[]>,
): CollectionDataOnceHook<T> {
  const [snapshots, loading, error, reloadData] = useCollectionOnce_fork<T>(
    query,
    collectionPath,
    options,
  );

  const values = getValuesFromSnapshots<T>(
    snapshots,
    options?.snapshotOptions,
    options?.initialValue,
  );

  return [values, loading, error, snapshots, reloadData];
}

const getValuesFromSnapshots = <T>(
  snapshots: QuerySnapshot<T> | undefined,
  options?: SnapshotOptions,
  initialValue?: T[],
): T[] | undefined => {
  return useMemo(
    () => snapshots?.docs.map((doc) => doc.data(options)) ?? initialValue,
    [snapshots, options],
  );
};
