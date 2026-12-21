import { queryEqual } from "@react-native-firebase/firestore";
import type {
  DocumentData,
  FirestoreError,
  Query,
  QuerySnapshot,
  SnapshotListenOptions,
} from "~/firestore-types";
import { useEffect, useMemo, useRef, useState } from "react";
import { listenToCollection } from "~/observer/operations";

export type ListenerTarget<T extends DocumentData> = {
  key: string;
  query: Query<T>;
};

export type ListenerState<T extends DocumentData> = {
  /**
   * The last delivered snapshot. While isSettled is false it can come from an
   * earlier query under the same key.
   */
  snapshot: QuerySnapshot<T> | undefined;
  /** The current query delivered a snapshot or failed. */
  isSettled: boolean;
  error: FirestoreError | undefined;
  /**
   * Increases with every delivery across all keys of one hook, and is 0 before
   * the first delivery under a key.
   */
  sequence: number;
};

type Entry<T extends DocumentData> = {
  /** Owned by the hook. A new object means a new listener. */
  target: ListenerTarget<T>;
  state: ListenerState<T>;
};

type Entries<T extends DocumentData> = ReadonlyMap<string, Entry<T>>;

const initialState: ListenerState<never> = {
  snapshot: undefined,
  isSettled: false,
  error: undefined,
  sequence: 0,
};

function reconcile<T extends DocumentData>(
  stored: Entries<T>,
  targets: readonly ListenerTarget<T>[],
): Entries<T> {
  const next = new Map<string, Entry<T>>();
  for (const target of targets) {
    if (next.has(target.key)) {
      throw new Error(`Duplicate listener key ${target.key}`);
    }
    const existing = stored.get(target.key);
    if (existing && queryEqual(existing.target.query, target.query)) {
      next.set(target.key, existing);
    } else if (existing) {
      next.set(target.key, {
        target: { ...target },
        state: { ...existing.state, isSettled: false, error: undefined },
      });
    } else {
      next.set(target.key, { target: { ...target }, state: initialState });
    }
  }
  const isUnchanged =
    next.size === stored.size &&
    [...next].every(([key, entry]) => stored.get(key) === entry);
  return isUnchanged ? stored : next;
}

/**
 * Keeps one live listener per key. A key whose query changes gets a new
 * listener but keeps its last snapshot until the new listener delivers, so the
 * caller can keep showing it. The replaced listener also stays until then, so
 * the SDK keeps its documents in the cache for the new query. While online,
 * the SDK holds back a first snapshot from the cache that has no documents,
 * unless the query has cached results, so the new listener's first snapshot
 * still has the shown documents. New and changed keys are visible on the same
 * render that introduces them.
 */
export function useQueryListeners<T extends DocumentData>(
  collectionPath: string,
  targets: readonly ListenerTarget<T>[],
  /** Passed to every listener. Keep it the same object between renders. */
  options?: SnapshotListenOptions,
): {
  states: ReadonlyMap<string, ListenerState<T>>;
  retryFailed: () => void;
} {
  const [stored, setStored] = useState<Entries<T>>(() => new Map());
  const active = useRef(new Map<ListenerTarget<T>, () => void>());
  /** Replaced listeners, by key, that stay until their replacement delivers. */
  const retiring = useRef(new Map<string, () => void>());
  const sequence = useRef(0);

  const entries = reconcile(stored, targets);
  if (entries !== stored) setStored(entries);

  useEffect(() => {
    const running = active.current;
    const replaced = retiring.current;
    const current = new Set([...entries.values()].map((entry) => entry.target));
    for (const [target, stop] of running) {
      if (current.has(target)) continue;
      running.delete(target);
      /**
       * Keep a replaced listener only while its key still shows the snapshot it
       * delivered. A failed or never-delivered listener holds nothing worth
       * keeping. When the key already keeps one, the listener replaced now never
       * delivered, because a delivery stops the kept one.
       */
      if (
        !replaced.has(target.key) &&
        entries.get(target.key)?.state.snapshot
      ) {
        replaced.set(target.key, stop);
      } else {
        stop();
      }
    }
    for (const [key, stop] of replaced) {
      if (!entries.has(key)) {
        stop();
        replaced.delete(key);
      }
    }

    for (const target of current) {
      if (running.has(target)) continue;
      let isListening = true;
      function update(change: (state: ListenerState<T>) => ListenerState<T>) {
        if (!isListening) return;
        const stopReplaced = replaced.get(target.key);
        if (stopReplaced && running.has(target)) {
          stopReplaced();
          replaced.delete(target.key);
        }
        setStored((latest) => {
          const entry = latest.get(target.key);
          if (entry?.target !== target) return latest;
          return new Map(latest).set(target.key, {
            target,
            state: change(entry.state),
          });
        });
      }
      function onError(error: FirestoreError) {
        update((state) => ({
          ...state,
          snapshot: undefined,
          isSettled: true,
          error,
        }));
      }
      let unsubscribe: (() => void) | undefined;
      /**
       * Registered before subscribing, so a subscription that throws still
       * counts as this key's listener and stops the replaced one.
       */
      running.set(target, () => {
        isListening = false;
        unsubscribe?.();
      });
      try {
        unsubscribe = listenToCollection(
          target.query,
          collectionPath,
          options,
          (snapshot) => {
            if (!isListening) return;
            sequence.current += 1;
            const delivered = sequence.current;
            update(() => ({
              snapshot,
              isSettled: true,
              error: undefined,
              sequence: delivered,
            }));
          },
          onError,
        );
      } catch (error) {
        onError(error as FirestoreError);
      }
    }
  }, [entries, collectionPath, options]);

  useEffect(() => {
    const running = active.current;
    const replaced = retiring.current;
    return () => {
      for (const stop of running.values()) stop();
      running.clear();
      for (const stop of replaced.values()) stop();
      replaced.clear();
    };
  }, []);

  const states = useMemo(
    () =>
      new Map([...entries].map(([key, entry]) => [key, entry.state] as const)),
    [entries],
  );

  const retryFailed = useMemo(
    () => () =>
      setStored((latest) => {
        if (![...latest.values()].some((entry) => entry.state.error)) {
          return latest;
        }
        return new Map(
          [...latest].map(([key, entry]) => [
            key,
            entry.state.error
              ? { target: { ...entry.target }, state: initialState }
              : entry,
          ]),
        );
      }),
    [],
  );

  return { states, retryFailed };
}
