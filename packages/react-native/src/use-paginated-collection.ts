import {
  type QueryConstraint,
  type QueryDocumentSnapshot,
  queryEqual,
} from "@react-native-firebase/firestore";
import type {
  CollectionReference,
  DocumentData,
  FirestoreError,
  Query,
} from "~/firestore-types";
import { useMemo, useState } from "react";
import { type Page, pageQuery } from "./live/page-query";
import { snapshotDocuments } from "./live/snapshot-documents";
import { useQueryListeners } from "./live/use-query-listeners";
import { query } from "./typed-modular";
import type { FsMutableDocument } from "./types";
import { getErrorMessage, isDefined } from "./utils";

/** The result of `usePaginatedCollection`. */
export type PaginatedCollection<T extends DocumentData> = {
  /** The documents of all loaded pages, in query order. Empty until the first page arrives. */
  value: FsMutableDocument<T>[];
  /** True until the first page has arrived. */
  isLoading: boolean;
  /** True while a page requested with `loadMore` has not arrived yet. */
  isLoadingMore: boolean;
  hasMore: boolean;
  /** Loads the next page. Does nothing while a page loads or when there is no more. */
  loadMore: () => void;
};

/** The result of `usePaginatedCollectionResult`. */
export type PaginatedCollectionResult<T extends DocumentData> =
  PaginatedCollection<T> & {
    error: FirestoreError | undefined;
    /** Listens again to the pages whose read failed. */
    retry: () => void;
  };

type Pagination<T extends DocumentData> = {
  /** Increases on every reset, so no page carries over. */
  generation: number;
  path: string;
  base: Query<T>;
  pageSize: number;
  pages: readonly Page<T>[];
};

/**
 * Metadata changes deliver the acknowledgement of a pending write, which
 * loadMore waits for before it uses a document as a cursor.
 */
const listenOptions = { includeMetadataChanges: true };

const ownConstraintTypes = new Set([
  "limit",
  "limitToLast",
  "startAt",
  "startAfter",
  "endAt",
  "endBefore",
]);

function firstPage<T extends DocumentData>(
  generation: number,
  path: string,
  base: Query<T>,
  pageSize: number,
): Pagination<T> {
  return {
    generation,
    path,
    base,
    pageSize,
    pages: [{ key: `${generation}:0`, start: undefined, end: undefined }],
  };
}

/**
 * Use a live list that grows a page at a time, returning a read failure
 * instead of throwing it. Changing the collection, the constraints or the page
 * size starts again at the first page.
 */
export function usePaginatedCollectionResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  { pageSize }: { pageSize: number },
  ...constraints: (QueryConstraint | undefined)[]
): PaginatedCollectionResult<T> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("pageSize must be a positive integer");
  }
  const filters = constraints.filter(isDefined);
  const rejected = filters.find((constraint) =>
    ownConstraintTypes.has(constraint.type),
  );
  if (rejected) {
    throw new Error(
      `Pagination sets its own limit and cursors. Remove the ${rejected.type} constraint.`,
    );
  }
  const base = filters.length > 0 ? query(collection, ...filters) : collection;

  const [stored, setStored] = useState(() =>
    firstPage(0, collection.path, base, pageSize),
  );
  const isReset =
    stored.path !== collection.path ||
    stored.pageSize !== pageSize ||
    !queryEqual(stored.base, base);
  const current = isReset
    ? firstPage(stored.generation + 1, collection.path, base, pageSize)
    : stored;
  if (current !== stored) setStored(current);

  const { states, retryFailed } = useQueryListeners(
    collection.path,
    current.pages.map((page) => ({
      key: page.key,
      query: pageQuery(current.base, page, pageSize),
    })),
    listenOptions,
  );

  return useMemo(() => {
    const { pages } = current;
    const lastPage = pages.at(-1)!;
    const lastState = states.get(lastPage.key);
    const firstState = states.get(pages[0]!.key);

    const isLoading = !firstState?.snapshot && !firstState?.error;
    const isLoadingMore = pages.length > 1 && !lastState?.isSettled;
    const error = pages
      .map((page) => states.get(page.key)?.error)
      .find((pageError) => pageError !== undefined);
    const marker: QueryDocumentSnapshot<T> | undefined = lastState?.isSettled
      ? lastState.snapshot?.docs[pageSize]
      : undefined;
    const hasMore = isLoadingMore || marker !== undefined;

    /**
     * Until a page that just got an end delivers, it shows the snapshot of its
     * limited query, which runs past the end. A document can also show up in
     * two pages for a moment while it moves. The copy from the most recent
     * snapshot wins.
     */
    const rows = pages.flatMap((page) => {
      const state = states.get(page.key);
      let docs = state?.snapshot ? snapshotDocuments(state.snapshot) : [];
      if (page.end) {
        if (!state?.isSettled) {
          const endIndex = docs.findIndex((doc) => doc.id === page.end!.id);
          if (endIndex !== -1) docs = docs.slice(0, endIndex);
        }
      } else {
        docs = docs.slice(0, pageSize);
      }
      return docs.map((doc) => ({ doc, sequence: state!.sequence }));
    });
    const newest = new Map<string, number>();
    for (const { doc, sequence } of rows) {
      newest.set(doc.id, Math.max(newest.get(doc.id) ?? 0, sequence));
    }
    const seen = new Set<string>();
    const value: FsMutableDocument<T>[] = [];
    for (const { doc, sequence } of rows) {
      if (seen.has(doc.id) || sequence !== newest.get(doc.id)) continue;
      seen.add(doc.id);
      value.push(doc);
    }

    function loadMore() {
      /**
       * A document with a pending server timestamp cannot be a cursor yet; the
       * web SDK throws and React Native Firebase reads it as null.
       */
      if (!marker || marker.metadata.hasPendingWrites) return;
      if (isLoading || isLoadingMore) return;
      setStored((latest) => {
        if (
          latest.generation !== current.generation ||
          latest.pages.at(-1)?.key !== lastPage.key
        ) {
          return latest;
        }
        return {
          ...latest,
          pages: [
            ...latest.pages.slice(0, -1),
            { ...lastPage, end: marker },
            {
              key: `${latest.generation}:${latest.pages.length}`,
              start: marker,
              end: undefined,
            },
          ],
        };
      });
    }

    return {
      value,
      isLoading,
      isLoadingMore,
      hasMore,
      loadMore,
      error,
      retry: retryFailed,
    };
  }, [current, states, pageSize, retryFailed]);
}

/**
 * Use a live list that grows a page at a time. Changing the collection, the
 * constraints or the page size starts again at the first page. Throws when a
 * read fails.
 */
export function usePaginatedCollection<T extends DocumentData>(
  collection: CollectionReference<T>,
  options: { pageSize: number },
  ...constraints: (QueryConstraint | undefined)[]
): PaginatedCollection<T> {
  const {
    error,
    retry: _retry,
    ...result
  } = usePaginatedCollectionResult(collection, options, ...constraints);
  if (error) {
    throw new Error(
      `Failed to execute query on ${collection.path}: ${getErrorMessage(error)}`,
      { cause: error },
    );
  }
  return result;
}
