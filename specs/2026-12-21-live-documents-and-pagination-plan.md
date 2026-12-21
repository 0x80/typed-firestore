# Live documents and pagination implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Apply the `plan-task-sizing` skill before execution or batching. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `useDocuments`/`useDocumentsResult` and `usePaginatedCollection`/`usePaginatedCollectionResult` to `@typed-firestore/react` and `@typed-firestore/react-native`.

**Architecture:** One internal hook, `useQueryListeners`, owns a set of live listeners keyed by an internal string. It keeps a key's last snapshot while that key's query restarts. `useDocuments` maps IDs to stable batches of `in` queries on top of it, and `usePaginatedCollection` maps pages bounded by snapshot cursors on top of it. Each package gets its own copy; the packages share no code.

**Tech stack:** TypeScript, React hooks, `firebase/firestore` (web), `@react-native-firebase/firestore` 26, vitest with `react-test-renderer`.

**Spec:** `specs/2026-12-21-live-documents-and-pagination-design.md`

## Global constraints

- Branch: `1216-pagination-pr`, based on `origin/main` at `97223e2`. New commits only, never amend.
- Comments use `/** ... */`, also for single lines. Only same-line trailing comments use `//`.
- No abbreviated words except established ones (`err`, `ref`, `refs`).
- Named exports only. Use the `type` keyword, not `interface`.
- Every exported function and type has a short JSDoc comment.
- Every listener starts through `listenToCollection` from `~/observer/operations`, so `observeFirestore` sees it.
- Batch size is 10. Not configurable.
- Thrown errors: `new Error(`Failed to execute query on ${collection.path}: ${getErrorMessage(error)}`, { cause: error })`, as in `use-collection.ts`.
- Pagination rejects constraints whose `type` is `limit`, `limitToLast`, `startAt`, `startAfter`, `endAt` or `endBefore`, and a `pageSize` that is not a positive safe integer (`RangeError`).
- Tests assert on rows shown and listeners started or stopped. Only `page-query.test.ts` asserts cursor and limit arguments.
- Commit messages and the PR follow the `commit`, `make-pr` and `unslop` skills. No Claude attribution lines.
- After each task: `pnpm check-types && pnpm check-lint && pnpm check-format` pass, plus the package's `pnpm test`.

## Review focus

1. A `CollectionReference` that is a new object on every render with the same path must not restart listeners. Test in Tasks 2 and 3.
2. Constraints rebuilt on every render (`where(...)` creates a new object each time) must keep the listener when `queryEqual` holds. Test in Task 3.
3. Reordering `ids` or adding a duplicate must reorder `value` without restarting any listener. Test in Task 2.
4. Changing `ids` before the first load finishes must not show documents for removed IDs and must keep `value` undefined until all batches deliver. Test in Task 2.
5. A `loadMore` captured before a reset (filter change) and called afterwards must do nothing. Test in Task 3.

## Internal interfaces (React; React Native mirrors them)

```ts
/** src/live/use-query-listeners.ts */
export type ListenerTarget<T extends DocumentData> = {
  key: string;
  query: Query<T>;
};
export type ListenerState<T extends DocumentData> = {
  /** Last delivered snapshot. May come from an earlier query under this key while isSettled is false. */
  snapshot: QuerySnapshot<T> | undefined;
  /** The current query delivered a snapshot or failed. */
  isSettled: boolean;
  error: FirestoreError | undefined;
  /** Increases with every delivery across all keys of this hook. 0 before the first delivery. */
  sequence: number;
};
export function useQueryListeners<T extends DocumentData>(
  collectionPath: string,
  targets: readonly ListenerTarget<T>[],
): { states: ReadonlyMap<string, ListenerState<T>>; retryFailed: () => void };

/** src/live/batch-ids.ts */
export type IdBatch = { key: string; ids: readonly string[] };
export const BATCH_SIZE = 10;
export function batchIds(
  previous: readonly IdBatch[],
  ids: readonly string[],
  generation: number,
): readonly IdBatch[];

/** src/live/page-query.ts */
export type Page<T extends DocumentData> = {
  key: string;
  start: QueryDocumentSnapshot<T> | undefined;
  /** Undefined for the last page, which is limited instead. */
  end: QueryDocumentSnapshot<T> | undefined;
};
export function pageQuery<T extends DocumentData>(
  base: Query<T>,
  page: Page<T>,
  pageSize: number,
): Query<T>;
```

---

### Task 1: React listener set

**Files:**

- Create: `packages/react/src/live/use-query-listeners.ts`
- Create: `packages/react/src/__tests__/mock-listeners.ts` (test helper: records `onSnapshot` calls, exposes `listeners[i].next/fail/stop` and `deliver(index, ...docs)`; adapt `beforeEach` and `deliver` from `git show pr-43:packages/react/src/__tests__/pagination.test.ts`, with docs as `{ id, data, ref }` objects so tests can use them as cursors)
- Modify: `packages/react/src/__tests__/setup.ts` (add `where`, `orderBy`, `documentId`, `startAt`, `endBefore` mocks)
- Test: `packages/react/src/__tests__/query-listeners.test.ts`

**Interfaces:**

- Consumes: `listenToCollection(query, collectionPath, undefined, onNext, onError)` from `~/observer/operations`.
- Produces: `useQueryListeners`, `ListenerTarget`, `ListenerState` as above; the mock helper for Tasks 2 and 3.

**Expected reach:**

- Read: `packages/react/src/observer/operations.ts` (239), `pr-43:packages/react/src/use-collection-queries.ts` (135), `pr-43:packages/react/src/__tests__/pagination.test.ts` (326), `packages/react/src/__tests__/render-hook.ts` (40), `setup.ts` (22), spec (~250)
- Write: the four files above
- Size: read 6 files, ~1,000 lines; changed 4 files, 300 to 400 lines
- Generated: none
- Dependencies: none
- Shared writes: `setup.ts` and `mock-listeners.ts` are reused by Tasks 2 and 3, which run after this one
- Confidence: high; Hein's `useCollectionQueries` already implements the diff-by-key part
- Size review: pass

- [ ] **Step 1: Write the failing tests** in `query-listeners.test.ts`:
  - `it("starts one listener per key and reports each snapshot")`: two targets; after `deliver` to both, each state has `isSettled: true` and `sequence` 1 and 2 in delivery order.
  - `it("keeps a listener when the query under a key is equal")`: rerender with a new but `queryEqual` query; `listeners` length stays 1.
  - `it("restarts a changed key and keeps its last snapshot until the new one delivers")`: on the first render after the change the state has the old `snapshot`, `isSettled: false`; the old listener's `stop` was called once; after delivery the new snapshot replaces it.
  - `it("starts a new key unsettled without a snapshot on its first render")`.
  - `it("stops removed keys and ignores their late snapshots")`.
  - `it("records an error, clears the snapshot and retries on retryFailed")`: after `fail` the state is `{ snapshot: undefined, isSettled: true, error }`; `retryFailed()` starts a new listener for that key only and the state is unsettled.
  - `it("treats a synchronous throw from onSnapshot as an error")`.
  - `it("cleans up every listener in Strict Mode and on unmount")`: `renderHook(..., true)`; every `stop` called exactly once after unmount; the live listener count during the test is one per key.
  - `it("returns the same states map while nothing changed")`: rerender without changes keeps `states` referentially equal.
- [ ] **Step 2:** Run `pnpm --filter @typed-firestore/react test query-listeners`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `useQueryListeners`.** Derive the state for the current targets during render, and store it with `setState` during render when it changed, as Hein's `useCollectionQueries` does, so a new or changed key never renders stale. Start and stop listeners in an effect that diffs a ref-held `Map<key, { query, stop }>` against the targets. Callbacks from a stopped listener must be ignored.
- [ ] **Step 4:** Run the test command. Expected: PASS. Then the global check commands.
- [ ] **Step 5: Commit** `Add an internal hook that keeps a keyed set of collection listeners`.

### Task 2: React `useDocuments`

**Files:**

- Create: `packages/react/src/live/batch-ids.ts`, `packages/react/src/use-documents.ts`
- Modify: `packages/react/src/index.ts` (add `export * from "./use-documents";`)
- Test: `packages/react/src/__tests__/batch-ids.test.ts`, `packages/react/src/__tests__/documents.test.ts`

**Interfaces:**

- Consumes: `useQueryListeners`, the mock helper (Task 1); `makeMutableDocument`; `getErrorMessage` from `~/utils`.
- Produces (public):
  ```ts
  export type DocumentsResult<T extends DocumentData> = {
    value: (FsMutableDocument<T> | undefined)[] | undefined;
    isLoading: boolean;
    error: FirestoreError | undefined;
    /** Listens again to the documents whose read failed. */
    retry: () => void;
  };
  export function useDocumentsResult<T extends DocumentData>(
    collection: CollectionReference<T>,
    ids: readonly string[],
  ): DocumentsResult<T>;
  export function useDocuments<T extends DocumentData>(
    collection: CollectionReference<T>,
    ids: readonly string[],
  ):
    | [(FsMutableDocument<T> | undefined)[], false]
    | [(FsMutableDocument<T> | undefined)[] | undefined, true];
  ```

**Expected reach:**

- Read: Task 1's hook and mock helper (~250), `use-document.ts` (136) for tuple style, `use-collection.ts` (81), `make-mutable-document.ts` (49), spec `useDocuments` section (~60)
- Write: the five files above
- Size: read 6 files, ~600 lines; changed 5 files, 400 to 500 lines
- Generated: none
- Dependencies: Task 1
- Shared writes: `index.ts` also written by Task 3, after this task
- Confidence: medium; the first-load rule needs a per-generation "has settled" flag
- Size review: pass

- [ ] **Step 1: Write the failing `batch-ids.test.ts` tests:**
  - 11 new IDs from `[]` give two batches of 10 and 1, keys `"0:0"` and `"0:1"` (format `${generation}:${index}`, index one higher than the highest in `previous`).
  - Duplicates and order changes return `previous` itself (`toBe`).
  - Adding one ID changes exactly one batch: the first batch with room gets it, other batch objects stay `toBe` equal.
  - Removing one ID changes exactly one batch; a batch left empty is dropped. No compaction (your call, recorded here: under-filled batches stay as they are).
- [ ] **Step 2: Write the failing `documents.test.ts` tests:**
  - `value` follows `ids` order with `undefined` for a missing document; a duplicate ID yields the same document in both positions.
  - First load: `[undefined, true]` until every batch delivered, also when one of two batches has delivered (12 IDs).
  - Empty `ids`: `[[], false]` and no listener.
  - Adding an ID after load: the first render after the change has the known documents, `undefined` for the new ID, `isLoading: true`; exactly one listener restarted.
  - Review focus 3: reordering and duplicating `ids` restarts nothing and reorders `value`.
  - Review focus 4: changing `ids` before the first load ends keeps `value` undefined and never shows a removed ID's document.
  - Review focus 1: a new collection object with the same path restarts nothing; a different path resets to `[undefined, true]` on the first render.
  - `useDocumentsResult`: a failed batch sets `error`, its positions become `undefined`, the other batch keeps updating.
  - `useDocuments` throws the wrapped error with the Firestore error as `cause`.
  - Each batch query is `where(documentId(), "in", batchIds)` (assert `where` mock calls), and `observeFirestore` sees `listen-start` per batch.
- [ ] **Step 3:** Run `pnpm --filter @typed-firestore/react test batch-ids documents`. Expected: FAIL.
- [ ] **Step 4: Implement `batchIds` and the hooks.** Keep the batches and the generation in state keyed by `collection.path`; a new path increments the generation and starts from `[]`. Build one `Map<id, QueryDocumentSnapshot>` per snapshot, memoized. `value` is `undefined` while loading until the hook has been fully settled once in the current generation; memoize it on `states` and the joined `ids`.
- [ ] **Step 5:** Run the test command. Expected: PASS. Then the global check commands.
- [ ] **Step 6: Commit** `Add useDocuments to React for live documents by ID`.

### Task 3: React `usePaginatedCollection`

**Files:**

- Create: `packages/react/src/live/page-query.ts`, `packages/react/src/use-paginated-collection.ts`
- Modify: `packages/react/src/index.ts` (add `export * from "./use-paginated-collection";`)
- Test: `packages/react/src/__tests__/page-query.test.ts`, `packages/react/src/__tests__/paginated-collection.test.ts`

**Interfaces:**

- Consumes: `useQueryListeners`, the mock helper (Task 1).
- Produces (public):
  ```ts
  export type PaginatedCollection<T extends DocumentData> = {
    value: FsMutableDocument<T>[];
    isLoading: boolean;
    isLoadingMore: boolean;
    hasMore: boolean;
    loadMore: () => void;
  };
  export type PaginatedCollectionResult<T extends DocumentData> =
    PaginatedCollection<T> & {
      error: FirestoreError | undefined;
      /** Listens again to the pages whose read failed. */
      retry: () => void;
    };
  export function usePaginatedCollectionResult<T extends DocumentData>(
    collection: CollectionReference<T>,
    options: { pageSize: number },
    ...constraints: (QueryConstraint | undefined)[]
  ): PaginatedCollectionResult<T>;
  export function usePaginatedCollection<T extends DocumentData>(
    collection: CollectionReference<T>,
    options: { pageSize: number },
    ...constraints: (QueryConstraint | undefined)[]
  ): PaginatedCollection<T>;
  ```

**Expected reach:**

- Read: Task 1's hook and mock helper (~250), `pr-43:packages/react/src/use-paginated-collection.ts` (86), `use-collection.ts` (81), spec pagination section (~70)
- Write: the five files above
- Size: read 5 files, ~500 lines; changed 5 files, 450 to 550 lines
- Generated: none
- Dependencies: Task 1; Task 2 for `index.ts` ordering
- Shared writes: `index.ts` after Task 2
- Confidence: medium; the merge and `loadMore` guards are the risky part, the queries are simple
- Size review: pass, at the upper edge of added lines

- [ ] **Step 1: Write the failing `page-query.test.ts` tests:** first page without cursors gets `limit(pageSize + 1)` only; a last page gets `startAt(start)` and `limit(pageSize + 1)`; a middle page gets `startAt(start)` and `endBefore(end)` and no limit; a bounded first page gets only `endBefore(end)`.
- [ ] **Step 2: Write the failing `paginated-collection.test.ts` tests:**
  - First page: `value` is `[]` and `isLoading: true`; after delivering `pageSize + 1` documents, `value` has `pageSize` rows and `hasMore: true`.
  - `loadMore` called twice in one `act` adds one page; while the new page loads `isLoadingMore` and `hasMore` are true and earlier rows stay visible.
  - A row added to page 1's snapshot shows up and page 2's rows stay.
  - A document in both page snapshots appears once, at the position of the newer delivery.
  - Review focus 2: constraints rebuilt each render keep the listener; a changed filter or `pageSize` resets, and the first render after it has `value: []`, `isLoading: true`, `error: undefined`.
  - Review focus 1: a new collection object with the same path restarts nothing.
  - Review focus 5: a `loadMore` captured before a filter change does nothing afterwards.
  - A failed page drops its rows and sets `error`; `retry` restarts only that page.
  - Rejected constraints and `pageSize: 0` throw before any listener starts.
  - `usePaginatedCollection` throws the wrapped error.
  - Strict Mode: each page's listener is stopped exactly once on unmount.
  - `observeFirestore` sees `listen-start` and `listen-end` for each page listener, and the old last page's restart as a bounded page.
- [ ] **Step 3:** Run `pnpm --filter @typed-firestore/react test page-query paginated-collection`. Expected: FAIL.
- [ ] **Step 4: Implement.** State `{ generation, path, base, pageSize, pages }`; reset during render when the path, `pageSize` or `queryEqual(base)` changes, with keys `${generation}:${index}`. `loadMore` takes `docs[pageSize]` of the settled last page, sets it as that page's `end` and appends `{ start: it, end: undefined }`, inside a functional update that checks generation and last key. The `Result` hook returns `retry: retryFailed`. `hasMore` is `isLoadingMore` or the settled last page holding more than `pageSize` documents. `isLoading` means page 0 has neither a snapshot nor an error.
- [ ] **Step 5:** Run the test command. Expected: PASS. Then the global check commands.
- [ ] **Step 6: Commit** `Add usePaginatedCollection to React for live paginated lists`.

### Task 4: React docs

**Files:**

- Modify: `docs/react/hooks.md`, `docs/react/error-handling.md`, `packages/react/CLAUDE.md`

**Interfaces:** Consumes the public API from Tasks 2 and 3.

**Expected reach:**

- Read: those three files (~195), `docs/react-native/hooks.md` and `docs/react-native/error-handling.md` as models (~185), spec (~250)
- Write: three files
- Size: read 6 files, ~630 lines; changed 3 files, 100 to 160 lines
- Generated: none
- Dependencies: Tasks 2 and 3
- Shared writes: none
- Confidence: high
- Size review: pass

- [ ] **Step 1:** Load the `unslop` and `writing-product-docs` skills.
- [ ] **Step 2:** In `hooks.md` add "Live documents by ID" and "Live pagination" sections with one example each. State the guarantees and costs from the spec in plain words (each document read once per listener, rows not skipped or repeated, a page reads again once when the next page loads). Tell callers to add `orderBy` on any inequality filter field. Say that `hasMore` can change once the server answers when the first snapshot came from the cache. Mention no batch size, limit or cursor. Add `useDocuments` and `usePaginatedCollection` to the API table and a "Result hooks" table with the two `Result` hooks.
- [ ] **Step 3:** In `error-handling.md` add a "Result variants" section modeled on React Native's, listing only the two new hooks. Update the table at the top.
- [ ] **Step 4:** Add the four hooks to the main exports list in `packages/react/CLAUDE.md`.
- [ ] **Step 5:** Run `pnpm check-format` and `pnpm docs:build`. Expected: both pass.
- [ ] **Step 6: Commit** `Document useDocuments and usePaginatedCollection for React`.

### Task 5: React Native listener set

Mirror Task 1 in `packages/react-native`. Copy each file and change the imports to `@react-native-firebase/firestore` and `~/firestore-types`; nothing else should differ. The setup adds `documentId`, `startAt`, `endBefore` mocks (`where`, `orderBy`, `limit` exist).

**Expected reach:**

- Read: Task 1's four files (~550), `packages/react-native/src/observer/operations.ts` (listener section), `firestore-types.ts` (39), RN `setup.ts` (38)
- Write: `packages/react-native/src/live/use-query-listeners.ts`, `src/__tests__/mock-listeners.ts`, `src/__tests__/setup.ts`, `src/__tests__/query-listeners.test.ts`
- Size: read 7 files, ~750 lines; changed 4 files, 300 to 400 lines
- Dependencies: Task 1
- Shared writes: RN `setup.ts` and `mock-listeners.ts` reused by Tasks 6 and 7
- Confidence: high
- Size review: pass

- [ ] **Step 1:** Copy the test and helper; run `pnpm --filter @typed-firestore/react-native test query-listeners`. Expected: FAIL.
- [ ] **Step 2:** Copy the hook with React Native imports; run again. Expected: PASS. Global checks.
- [ ] **Step 3: Commit** `Add the keyed listener hook to React Native`.

### Task 6: React Native `useDocuments`

Mirror Task 2. `documentId` comes from `@react-native-firebase/firestore` (defined in `lib/modular/FieldPath.ts`); build queries with the package's `query` from `~/typed-modular`. Export from `src/index.ts` with `./`.

**Expected reach:**

- Read: Task 2's five files (~550), RN `use-collection.ts` (118), `typed-modular.ts` (41)
- Write: `packages/react-native/src/live/batch-ids.ts`, `src/use-documents.ts`, `src/index.ts`, `src/__tests__/batch-ids.test.ts`, `src/__tests__/documents.test.ts`
- Size: read 7 files, ~710 lines; changed 5 files, 400 to 500 lines
- Dependencies: Tasks 2 and 5
- Shared writes: RN `index.ts` before Task 7
- Confidence: high, apart from the mocked `documentId` export, which the test confirms
- Size review: pass

- [ ] **Step 1:** Copy the tests; run `pnpm --filter @typed-firestore/react-native test batch-ids documents`. Expected: FAIL.
- [ ] **Step 2:** Copy the implementation with React Native imports; run again. Expected: PASS. Global checks.
- [ ] **Step 3: Commit** `Add useDocuments to React Native`.

### Task 7: React Native `usePaginatedCollection`

Mirror Task 3, with `startAt`, `endBefore`, `limit` from `@react-native-firebase/firestore` and `QueryDocumentSnapshot` from the same package.

**Expected reach:**

- Read: Task 3's five files (~600), `typed-modular.ts` (41)
- Write: `packages/react-native/src/live/page-query.ts`, `src/use-paginated-collection.ts`, `src/index.ts`, `src/__tests__/page-query.test.ts`, `src/__tests__/paginated-collection.test.ts`
- Size: read 6 files, ~640 lines; changed 5 files, 450 to 550 lines
- Dependencies: Tasks 3 and 6
- Shared writes: RN `index.ts` after Task 6
- Confidence: high
- Size review: pass

- [ ] **Step 1:** Copy the tests; run `pnpm --filter @typed-firestore/react-native test page-query paginated-collection`. Expected: FAIL.
- [ ] **Step 2:** Copy the implementation; run again. Expected: PASS. Global checks.
- [ ] **Step 3:** Diff each React Native file against its React twin; only import lines may differ.
- [ ] **Step 4: Commit** `Add usePaginatedCollection to React Native`.

### Task 8: React Native docs and final verification

**Files:**

- Modify: `docs/react-native/hooks.md`, `docs/react-native/error-handling.md`

**Expected reach:**

- Read: the React pages from Task 4 (~250), these two files (~185)
- Write: two files
- Size: read 4 files, ~435 lines; changed 2 files, 80 to 140 lines
- Dependencies: Tasks 4 and 7
- Shared writes: none
- Confidence: high
- Size review: pass

- [ ] **Step 1:** Add the same sections as Task 4 with React Native imports. Add the two `Result` hooks to the existing "Result Hooks" table.
- [ ] **Step 2:** Run `pnpm check-types && pnpm check-lint && pnpm check-format && pnpm test && pnpm build` and `pnpm docs:build`. Expected: all pass, no new lint warnings in the new files.
- [ ] **Step 3: Commit** `Document useDocuments and usePaginatedCollection for React Native`.

## After the plan

Open the PR with the `make-pr` skill. The body has a short section on why this replaces #43:

- `useCollectionQueries` is dropped. StaffTraveler only used it to build pagination; its one real multi-query case (the loads screen) needs documents by ID, which `useDocuments` covers.
- Pagination bounds each page by cursors at both ends instead of growing one query, so earlier rows aren't re-read on every expansion (about 200 reads instead of 1,110 for 10 pages of 20).
- The API follows the library's conventions: unsuffixed hooks throw and `Result` hooks return errors, `pageSize` is required, the first page and later pages have separate loading flags, and the `Result` hooks return `retry`, which listens again to failed pages or batches.

After the PR exists, close #43 with a comment linking to it.
