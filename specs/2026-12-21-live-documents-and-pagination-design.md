# Live documents by ID and live pagination

Design for two new hooks in `@typed-firestore/react` and `@typed-firestore/react-native`. It replaces the API proposed in #43 (`useCollectionQueries`, `usePaginatedCollectionResult`). That PR will be reworked to follow this document.

## Why

StaffTraveler has three home-grown helpers that belong in this library:

- `usePaginatedCollection`, used for tips, answered requests and the credits ledger. Each screen shows a live list with a "Load more" button.
- `useCollectionQueries`, which exists only as the building block of that pagination helper. No screen uses it directly.
- `useQueriesListener` with `createQueriesListener`, used by the loads screen. It listens live to the `derivedLoadsReports` of the flights on screen, by document ID, in batches of 10, and merges the results by ID into a store.

The third case looked like it needed a general "changing set of queries" hook. It doesn't. What the loads screen wants is a list of documents from one collection by ID, kept live. The query keys, batches and merge logic are workarounds for not having that.

## Goals

- A live hook that takes a collection and a list of document IDs and returns those documents, handling batching internally.
- A live paginated list hook where rows are never skipped or shown twice as documents are added, removed or reordered, and each row is read once per page listener rather than once per expansion.
- Both hooks in both client packages with the same API, tests and docs pages.
- Both hooks report every listener through `listenToCollection`, so they show up in `observeFirestore`.

## Non-goals

- A general multi-query hook. Nothing needs it yet. Adding one later doesn't break anyone, removing a shipped one does.
- A configurable batch size for `useDocuments`. It can be added later as an option without a breaking change.
- Adding the other `*Result` hooks (such as `useCollectionResult`) to the React package. This design adds React's first two `Result` hooks because these features need them, not as a step toward parity.
- Queries across more than one collection. Every hook in this library works on one collection with one document type, and these follow that rule.

## Anti-goals

- Exposing the strategy in the API or the docs. The page and batch mechanics must stay internal so they can change in a minor release. Document guarantees (no rows skipped or repeated, each document read once per listener) and costs in plain terms, never the exact limits or cursors used.
- Rows briefly disappearing when the ID list or the page set changes.

## Constraints

- Firestore allows up to 30 values in an `in` filter. React Native Firebase 26.1.0 still throws above 10 in the modular `where()` (`lib/FirestoreFilter.ts:206`). Security rules allow at most 10 `get()`/`exists()` calls per query request, and StaffTraveler's `derivedLoadsReports` rule does one per document (APP-1333). A batch size of 10 is the only size that works in all three situations.
- The existing hooks throw errors during render. `*Result` hooks return `{ value, isLoading, error }` instead. New hooks follow this naming: the unsuffixed name throws.
- Thrown errors use the same wrapping as `useCollection`: `Failed to execute query on <path>: <message>` with the Firestore error as `cause`.
- `src/observer/registry.ts` and its test stay identical across the two packages, as before.

## Approaches considered

### For the "changing set of queries" need

1. **`useDocuments(collection, ids)`** with batching inside the library. Picked. It matches the one real case, keeps the public API to a collection and a list of IDs, and lets StaffTraveler delete `queries-listener.ts` and `use-queries-listener.ts`.
2. A general multi-query hook keyed by name, returning a record of results. Flexible, but it hands every caller the batching, merging and flicker problems the loads screen already had to solve, and nothing needs it.
3. Leave it out and ship pagination only. Rejected because the loads screen is a real need today.

### For pagination

1. **One query with a growing limit** (#43). Consistent order and no skipped rows, but every expansion re-reads all earlier rows: 10 pages of 20 cost about 1,110 reads. Bounded pages (approach 3) cost about 390, because each page is read once and the previous last page once more when the next one loads.
2. **One listener per page, each starting after the last document of the previous page** (StaffTraveler today). Every row is read once, but each page has a fixed size. A new document near the top pushes a row out of page 1, and page 2 doesn't pick it up, so the row disappears until the list resets.
3. **One listener per page, each page bounded by cursors at both ends.** Picked. Page ranges are disjoint and cover the whole list, so a new or moved document lands in exactly one page. Every row is read once per listener. It is the most complex to build, and a page can grow beyond `pageSize` when many documents land in its range.

## API

### `useDocuments`

```ts
function useDocuments<T extends DocumentData>(
  collection: CollectionReference<T>,
  ids: readonly string[],
):
  | [(FsMutableDocument<T> | undefined)[], false]
  | [(FsMutableDocument<T> | undefined)[] | undefined, true];

function useDocumentsResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  ids: readonly string[],
): DocumentsResult<T>;

type DocumentsResult<T extends DocumentData> = {
  value: (FsMutableDocument<T> | undefined)[] | undefined;
  isLoading: boolean;
  error: FirestoreError | undefined;
  /** Listens again to the documents whose read failed. */
  retry: () => void;
};
```

The exact tuple type is left to the builder, within these rules:

- `value` is an array in the order of `ids`, one entry per ID. An entry is `undefined` when the document doesn't exist, hasn't loaded yet, or belongs to a failed batch. A duplicate ID gets the same document in each of its positions.
- On the first load `value` is `undefined` and `isLoading` is true, until every batch has delivered a snapshot. After that `value` is always an array.
- An empty `ids` array returns an empty array with `isLoading` false and starts no listener.
- When `ids` changes, entries for IDs that are still requested keep their documents. New IDs read `undefined` and `isLoading` is true again until the batches that hold them have delivered. A caller can therefore tell "not loaded yet" (`isLoading`) from "does not exist".
- Missing documents finish loading as `undefined`. This differs from `useDocument`, which keeps loading until the document appears, because a list of IDs where some don't exist is normal.
- A failed batch sets `error` and clears its own entries to `undefined`. Other batches keep updating. This follows the existing `Result` hooks, which clear `value` on error, and matters for APP-1402 where a member loses read access to a report. The throwing variant throws on any batch error.
- `useDocuments` and `useDocumentsResult` return the same `value` reference while nothing changed, so it can be a dependency of `useMemo`.

Batching, internal:

- Batches of at most 10 IDs, each one query `where(documentId(), "in", batch)` through `listenToCollection`.
- Duplicates are dropped before batching and the order of `ids` doesn't matter for batching.
- Adding or removing one ID restarts at most one listener. Existing batches keep their IDs; a new ID goes into a batch with room, or a new batch. A batch that loses its last ID stops. Whether and when to compact under-filled batches is left to the builder, within the one-listener rule for single changes.
- Restarting a batch with a changed ID set keeps the last known documents for the IDs it still holds until the new listener delivers.

### `usePaginatedCollection`

```ts
function usePaginatedCollection<T extends DocumentData>(
  collection: CollectionReference<T>,
  options: { pageSize: number },
  ...constraints: (QueryConstraint | undefined)[]
): PaginatedCollection<T>;

function usePaginatedCollectionResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  options: { pageSize: number },
  ...constraints: (QueryConstraint | undefined)[]
): PaginatedCollectionResult<T>;

type PaginatedCollection<T extends DocumentData> = {
  /** Rows of all loaded pages in query order. Empty until the first page arrives. */
  value: FsMutableDocument<T>[];
  /** True until the first page has delivered. */
  isLoading: boolean;
  /** True while a requested next page has not delivered yet. */
  isLoadingMore: boolean;
  hasMore: boolean;
  /** Loads the next page. */
  loadMore: () => void;
};

type PaginatedCollectionResult<T extends DocumentData> =
  PaginatedCollection<T> & {
    error: FirestoreError | undefined;
    /** Listens again to the pages whose read failed. */
    retry: () => void;
  };
```

Rules:

- `pageSize` is required and must be a positive integer, otherwise the hook throws a `RangeError`.
- The hook throws when the constraints include `limit`, `limitToLast`, `startAt`, `startAfter`, `endAt` or `endBefore`. Pagination supplies its own.
- `undefined` constraints are skipped, as in `useCollection`.
- Changing the collection, the constraints (compared with `queryEqual` on the built query) or `pageSize` resets to the first page. The first render after the change already returns `value: []` and `isLoading: true`, following the stale-result rule from #34.
- `loadMore` does nothing when `hasMore` is false, while `isLoading` or `isLoadingMore` is true, when called twice for the same page, or while the document that would start the next page has a pending write (a cursor can't be built from a pending server timestamp). Page listeners include metadata changes, so the acknowledgement of that write reaches the hook even when no field changes.
- The `Result` variants return `retry`, which listens again to the failed pages or batches. It replaced an earlier design where `loadMore` retried, because a failed last page sets `hasMore` to false and hides the button that would call it.
- A failed page sets `error` and drops its rows from `value`, as `useDocumentsResult` does for a failed batch. Other pages keep updating. The throwing variant throws on any page error.
- `hasMore` comes from the last page holding more than `pageSize` documents. It uses the first snapshot even when that snapshot comes from the local cache, and corrects itself when the server snapshot arrives. Waiting for the server would keep an offline list loading forever.

Paging, internal:

- Every page except the last is bounded by document-snapshot cursors at both ends: page k uses `startAt(start of page k)` and `endBefore(start of page k+1)`, without a limit. The first page has no start cursor.
- The last page uses `startAt(its start)` and `limit(pageSize + 1)`. The extra document decides `hasMore` and becomes the start of the next page.
- `loadMore` turns the last page into a bounded page ending before that extra document, and adds a new last page starting at it. The new listener for the old last page reads that page again once; the old listener stays until the new one delivers, so rows don't flicker and the SDK's memory cache keeps the documents for the new query. Until the new listener delivers, the old snapshot runs past the page's end, so its rows are cut at the end document. A settled bounded snapshot is shown whole, because the end cursor is a fixed position and the end document itself can move into the page.
- Cursors are snapshots, so they are fixed positions in the order. A cursor document that is later deleted or changed still marks the same position. Firestore orders ties by document ID, so cursors are unambiguous even when the sort field has equal values.
- A page can grow beyond `pageSize` when documents are added in its range, and can become empty. Neither changes the page boundaries.
- When a document moves from one page to another, the two listeners can deliver in separate renders, which happens on React Native where each snapshot crosses the bridge on its own. `value` drops duplicates by document ID, and the copy from the most recent snapshot wins. A row that briefly disappears between the two snapshots is accepted. (Builder check, settled by the designer.)
- React Native Firebase builds snapshot cursors only from explicit `orderBy` clauses, while the web SDK also includes the implicit order on an inequality field. A query with an inequality filter (`<`, `<=`, `>`, `>=`, `!=`, `not-in`) and no `orderBy` on that field would page in a different order after page 1 on React Native. The docs for both packages tell callers to add `orderBy` on the inequality field first. The hooks don't check this, because the filter's field and operator are private in both SDKs. (Builder check, settled by the designer.)

### Exports and names

- Both packages export `useDocuments`, `useDocumentsResult`, `usePaginatedCollection`, `usePaginatedCollectionResult`, and the types `DocumentsResult`, `PaginatedCollection` and `PaginatedCollectionResult`.
- Exports in `src/index.ts` use the `./` form like the existing lines.
- Each exported function and type has a short JSDoc comment.

## Docs

- `docs/react/hooks.md` and `docs/react-native/hooks.md`: a section per hook with one example, the guarantees above in plain terms, and the read cost per page. No cursor or limit numbers.
- React has no "Result hooks" section yet. Add one to `docs/react/hooks.md` and a "Result variants" section to `docs/react/error-handling.md` matching the React Native pages, listing only the two new `Result` hooks.
- `packages/react/CLAUDE.md`: add the new hooks to the main exports list.

## Tests

Both packages get the same cases with mocked SDKs, in the style of #43's tests:

- `useDocuments`: order and duplicates, missing documents, empty `ids`, batching at 11 IDs, adding and removing one ID restarts at most one listener, values kept across a batch restart, a failed batch clears only its entries, the throwing variant throws, Strict Mode cleanup, observer events.
- `usePaginatedCollection`: first page and `hasMore`, `loadMore` twice in one tick adds one page, an insert in the middle of page 1 shows up without losing a row from page 2, a delete leaves the page boundaries alone, a document moving between pages appears once, reset on a changed filter or `pageSize` with no stale render, rejected constraints, a failed page and retry via `retry`, the throwing variant's wrapped error, Strict Mode cleanup, observer events.

Tests should assert on behavior (rows shown, listeners started and stopped) rather than on the exact cursor or limit arguments, so the strategy can change without rewriting them.

## Left to the builder

- The exact tuple type of `useDocuments`.
- Internal state structure, and whether the two hooks share a "set of listeners keyed by query" helper. Such a helper stays internal.
- Batch compaction, within the rule above.
- How to get `documentId()` in each SDK.
- Test names and file layout.

## StaffTraveler migration

Not part of this repository, listed so the API can be checked against it:

- `DerivedLoadsReportsStoreListener` becomes `useDocumentsResult(refs.derivedLoadsReports, ids)`, and the store either goes away or is filled from the result. `queries-listener.ts`, `use-queries-listener.ts` and `use-collection-queries.ts` are deleted.
- The three `usePaginatedCollection` callers switch to the library hook: `data` becomes `value`, `fetchMore` becomes `loadMore`, and `loading` becomes `isLoading` or `isLoadingMore`.
