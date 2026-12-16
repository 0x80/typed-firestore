import {
  type CollectionReference,
  type DocumentData,
  limit,
  type Query,
  type QueryConstraint,
  queryEqual,
} from "@react-native-firebase/firestore";
import { useMemo, useState } from "react";
import type { FsMutableDocument } from "~/types";
import { buildQuery, useCollectionQueries } from "~/use-collection-queries";

type Page<T extends DocumentData> = {
  base: Query<T>;
  pageSize: number;
  size: number;
  previous: FsMutableDocument<T>[];
};

/** A single ordered window keeps live inserts and removals consistent across pages. */
export function usePaginatedCollectionResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  { pageSize = 50 }: { pageSize?: number } = {},
  ...constraints: (QueryConstraint | undefined)[]
) {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("pageSize must be a positive integer");
  }
  if (
    constraints.some((c) => c?.type === "limit" || c?.type === "limitToLast")
  ) {
    throw new Error("Pagination supplies its own limit");
  }
  const base = buildQuery(collection, constraints);
  const initial: Page<T> = { base, pageSize, size: pageSize, previous: [] };
  const [page, setPage] = useState(initial);
  const changed = pageSize !== page.pageSize || !queryEqual(page.base, base);
  if (changed) setPage(initial);
  const current = changed ? initial : page;
  const result = useCollectionQueries(collection, [
    {
      /** Reset even when the new first page has the same limit as the old expanded query. */
      queryKey: `page-${pageSize}`,
      constraints: [...constraints, limit(current.size + 1)],
    },
  ])[0]!;

  return useMemo(() => {
    const value = result.value?.slice(0, current.size) ?? current.previous;
    const hasMore =
      !result.error &&
      (result.isLoading
        ? current.previous.length > 0
        : (result.value?.length ?? 0) > current.size);
    /** Only the first call for this window can advance it. */
    function fetchMore() {
      if (!hasMore || result.isLoading || result.error) return;
      setPage((latest) =>
        latest === current
          ? { ...current, size: current.size + pageSize, previous: value }
          : latest,
      );
    }
    return {
      value,
      isLoading: result.isLoading,
      error: result.error,
      hasMore,
      fetchMore,
    };
  }, [current, result, pageSize]);
}

export function usePaginatedCollection<T extends DocumentData>(
  collection: CollectionReference<T>,
  options?: { pageSize?: number },
  ...constraints: (QueryConstraint | undefined)[]
) {
  const { error, ...page } = usePaginatedCollectionResult(
    collection,
    options,
    ...constraints,
  );
  if (error) throw error;
  return page;
}
