import {
  type CollectionReference,
  type DocumentData,
  type FirestoreError,
  type Query,
  query,
  type QueryConstraint,
  queryEqual,
} from "@react-native-firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeMutableDocument } from "~/make-mutable-document";
import { listenToCollection } from "~/observer/operations";
import type { FsMutableDocument } from "~/types";

export type CollectionQuery = {
  queryKey: string;
  constraints: readonly (QueryConstraint | undefined)[];
};

export type CollectionQueryResult<T extends DocumentData> = {
  queryKey: string;
  value: FsMutableDocument<T>[] | undefined;
  isLoading: boolean;
  error: FirestoreError | undefined;
};

type Target<T extends DocumentData> = { queryKey: string; query: Query<T> };
type Entry<T extends DocumentData> = {
  target: Target<T>;
  result: CollectionQueryResult<T>;
};

export function buildQuery<T extends DocumentData>(
  collection: CollectionReference<T>,
  constraints: CollectionQuery["constraints"],
) {
  const filters = constraints.filter(
    (item): item is QueryConstraint => item !== undefined,
  );
  return filters.length ? query(collection, ...filters) : collection;
}

/** Preserve unchanged subscriptions across additions, removals and reordering. */
export function useCollectionQueries<T extends DocumentData>(
  collection: CollectionReference<T>,
  queries: readonly CollectionQuery[],
): CollectionQueryResult<T>[] {
  const [stored, setEntries] = useState<Entry<T>[]>([]);
  const subscriptions = useRef(new Map<Target<T>, () => void>());
  const previous = new Map(
    stored.map((entry) => [entry.target.queryKey, entry]),
  );
  const keys = new Set<string>();
  const next = queries.map(({ queryKey, constraints }): Entry<T> => {
    if (keys.has(queryKey)) {
      throw new Error("useCollectionQueries requires unique query keys");
    }
    keys.add(queryKey);
    const requested = buildQuery(collection, constraints);
    const existing = previous.get(queryKey);
    if (existing && queryEqual(existing.target.query, requested)) {
      return existing;
    }
    return {
      target: { queryKey, query: requested },
      result: { queryKey, value: undefined, isLoading: true, error: undefined },
    };
  });

  /** Drop stale values before rendering a new query under an existing key. */
  const changed =
    next.length !== stored.length ||
    next.some((entry, i) => entry !== stored[i]);
  const entries = changed ? next : stored;
  if (changed) setEntries(next);

  useEffect(() => {
    const active = subscriptions.current;
    const targets = new Set(entries.map((entry) => entry.target));
    for (const [target, stop] of active) {
      if (!targets.has(target)) {
        stop();
        active.delete(target);
      }
    }

    for (const target of targets) {
      if (active.has(target)) continue;
      let listening = true;
      function publish(update: Partial<CollectionQueryResult<T>>) {
        if (!listening) return;
        setEntries((current) =>
          current.map((entry) =>
            entry.target === target
              ? {
                  target,
                  result: { ...entry.result, ...update, isLoading: false },
                }
              : entry,
          ),
        );
      }
      let unsubscribe: (() => void) | undefined;
      try {
        unsubscribe = listenToCollection(
          target.query,
          collection.path,
          undefined,
          (snapshot) =>
            publish({
              value: snapshot.docs.map((doc) => makeMutableDocument(doc)),
              error: undefined,
            }),
          (error) => publish({ error }),
        );
      } catch (error) {
        publish({ error: error as FirestoreError });
      }
      active.set(target, () => {
        listening = false;
        unsubscribe?.();
      });
    }
  }, [entries, collection.path]);

  useEffect(() => {
    const active = subscriptions.current;
    return () => {
      for (const stop of active.values()) stop();
      active.clear();
    };
  }, []);

  return useMemo(() => entries.map((entry) => entry.result), [entries]);
}
