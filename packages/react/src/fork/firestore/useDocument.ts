import {
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type FirestoreError,
  type SnapshotOptions,
} from "firebase/firestore";
import { useCallback, useEffect, useMemo } from "react";
import { listenToDocument, readDocument } from "~/observer/operations";
import {
  isRefEqual,
  useIsFirestoreRefEqual,
  useLatestRead,
  useLoadingValue,
} from "./helpers";
import type {
  DataOptions,
  DocumentDataHook,
  DocumentDataOnceHook,
  DocumentHook,
  DocumentOnceHook,
  InitialValueOptions,
  OnceDataOptions,
  OnceOptions,
  Options,
} from "./types";

export const useDocument_fork = <T extends DocumentData = DocumentData>(
  docRef?: DocumentReference<T> | null,
  options?: Options,
): DocumentHook<T> => {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    DocumentSnapshot<T>,
    FirestoreError
  >();
  const ref = useIsFirestoreRefEqual<DocumentReference<T>>(docRef, reset);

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
      const unsubscribe = listenToDocument(
        target,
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
  if (!isRefEqual(docRef, ref.current)) return [undefined, true, undefined];
  return [value!, loading, error];
};

export function useDocumentOnce_fork<T extends DocumentData = DocumentData>(
  docRef?: DocumentReference<T> | null,
  options?: OnceOptions,
): DocumentOnceHook<T> {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    DocumentSnapshot<T>,
    FirestoreError
  >();
  const ref = useIsFirestoreRefEqual<DocumentReference<T>>(docRef, reset);

  const beginRead = useLatestRead(ref);
  const loadData = useCallback(
    async (reference?: DocumentReference<T> | null, options?: OnceOptions) => {
      if (!reference) {
        setValue(undefined);
        return;
      }

      const isCurrent = beginRead();
      try {
        const result = await readDocument(
          reference,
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
    () => loadData(ref.current, options),
    [loadData, ref.current],
  );

  useEffect(() => {
    if (!ref.current) {
      setValue(undefined);
      return;
    }

    loadData(ref.current, options).catch(setError);
  }, [ref.current]);

  if (!isRefEqual(docRef, ref.current)) {
    return [undefined, true, undefined, reloadData];
  }
  return [value!, loading, error, reloadData];
}

export function useDocumentData_fork<T extends DocumentData = DocumentData>(
  docRef?: DocumentReference<T> | null,
  options?: DataOptions & InitialValueOptions<T>,
): DocumentDataHook<T> {
  const [snapshot, loading, error] = useDocument_fork<T>(docRef, options);

  const value = getValueFromSnapshot(
    snapshot,
    options?.snapshotOptions,
    options?.initialValue,
  );

  return [value, loading, error, snapshot];
}

export function useDocumentDataOnce_fork<T extends DocumentData = DocumentData>(
  docRef?: DocumentReference<T> | null,
  options?: OnceDataOptions & InitialValueOptions<T>,
): DocumentDataOnceHook<T> {
  const [snapshot, loading, error, reloadData] = useDocumentOnce_fork<T>(
    docRef,
    options,
  );

  const value = getValueFromSnapshot(
    snapshot,
    options?.snapshotOptions,
    options?.initialValue,
  );

  return [value, loading, error, snapshot, reloadData];
}

const getValueFromSnapshot = <T>(
  snapshot: DocumentSnapshot<T> | undefined,
  options?: SnapshotOptions,
  initialValue?: T,
): T | undefined => {
  return useMemo(
    () => snapshot?.data(options) ?? initialValue,
    [snapshot, options, initialValue],
  );
};
