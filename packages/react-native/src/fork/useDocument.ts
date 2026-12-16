import { useCallback, useEffect, useMemo } from "react";
import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
} from "~/firestore-types";
import { listenToDocument, readDocument } from "~/observer/operations";
import { snapshotExists } from "~/utils";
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
  OnceDataOptions,
  OnceOptions,
  Options,
} from "./types";

export const useDocument_fork = <T extends DocumentData>(
  docRef?: DocumentReference<T>,
  options?: Options,
): DocumentHook<T> => {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    DocumentSnapshot<T>,
    Error
  >();
  const ref = useIsFirestoreRefEqual(docRef, reset);

  useEffect(() => {
    if (!ref.current) {
      setValue(undefined);
      return;
    }
    try {
      return listenToDocument(
        ref.current,
        options?.snapshotListenOptions,
        setValue,
        (err) => {
          if (err instanceof Error) {
            setError(err);
          }
        },
      );
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
    }
  }, [ref.current]);

  /** The comparison ref updates in an effect, one render after the prop. */
  if (!isRefEqual(docRef, ref.current)) return [undefined, true, undefined];
  return [value!, loading, error];
};

export function useDocumentOnce_fork<T extends DocumentData>(
  docRef?: DocumentReference<T>,
  options?: OnceOptions,
): DocumentOnceHook<T> {
  const { error, loading, reset, setError, setValue, value } = useLoadingValue<
    DocumentSnapshot<T>,
    Error
  >();
  const ref = useIsFirestoreRefEqual(docRef, reset);

  const beginRead = useLatestRead(ref);
  const loadData = useCallback(
    async (reference?: DocumentReference<T> | null, opts?: OnceOptions) => {
      if (!reference) {
        setValue(undefined);
        return;
      }

      const isCurrent = beginRead();
      try {
        const result = await readDocument(reference, opts?.getOptions?.source);
        if (isCurrent()) {
          setValue(result);
        }
      } catch (err: unknown) {
        if (isCurrent()) {
          if (err instanceof Error) {
            setError(err);
          }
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

    loadData(ref.current, options).catch((err: unknown) => {
      if (err instanceof Error) {
        setError(err);
      }
    });
  }, [ref.current]);

  if (!isRefEqual(docRef, ref.current)) {
    return [undefined, true, undefined, reloadData];
  }
  return [value!, loading, error, reloadData];
}

export function useDocumentData_fork<T extends DocumentData>(
  docRef?: DocumentReference<T>,
  options?: DataOptions,
): DocumentDataHook<T> {
  const [snapshot, loading, error] = useDocument_fork<T>(docRef, options);

  const value = getValueFromSnapshot(snapshot);

  return [value, loading, error];
}

export function useDocumentDataOnce_fork<T extends DocumentData>(
  docRef?: DocumentReference<T>,
  options?: OnceDataOptions,
): DocumentDataOnceHook<T> {
  const [snapshot, loading, error, reloadData] = useDocumentOnce_fork<T>(
    docRef,
    options,
  );

  const value = getValueFromSnapshot<T>(snapshot);

  return [value, loading, error, reloadData];
}

const getValueFromSnapshot = <T extends DocumentData>(
  snapshot: DocumentSnapshot<T> | undefined,
  initialValue?: T,
): T | undefined => {
  return useMemo(
    () =>
      snapshot && snapshotExists(snapshot) ? snapshot.data() : initialValue,
    [snapshot, initialValue],
  );
};
