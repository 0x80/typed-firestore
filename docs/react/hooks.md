---
description: "Typed React hooks for subscribing to Firestore documents and collections with the Firebase web SDK, including useDocument and useCollection."
---

# React - Hooks

Typed hooks for subscribing to Firestore documents and collections in React
applications.

When a live hook switches documents or queries, it ignores snapshots and
errors from the previous listener. An equivalent reference or query keeps
the existing subscription.

## useDocument

```ts
import { useDocument } from "@typed-firestore/react";

function UserProfile({ userId }: { userId: string }) {
  /** Returns user as FsMutableDocument<User> */
  const [user, isLoading] = useDocument(refs.users, userId);

  if (isLoading) return <Spinner />;

  /** TypeScript knows user.data is available because isLoading is false */
  return <div>{user.data.displayName}</div>;
}
```

Notice how you don't need to import the `User` type or manually type your data.
Everything flows from the collection refs.

## useCollection

```ts
import { useCollection } from "@typed-firestore/react";
import { where, limit } from "firebase/firestore";

function BookList() {
  const [books, isLoading] = useCollection(
    refs.books,
    where("is_published", "==", true),
    limit(20),
  );

  if (isLoading) return <Spinner />;

  return books.map((book) => <div key={book.id}>{book.data.title}</div>);
}
```

## useDocuments

Use a list of documents from one collection by their ids, and subscribe to
changes. The result has one entry per id, in the same order.

```ts
import { useDocuments } from "@typed-firestore/react";

function ReadingList({ bookIds }: { bookIds: string[] }) {
  const [books, isLoading] = useDocuments(refs.books, bookIds);

  if (isLoading) return <Spinner />;

  /** An id can repeat, so the index keeps keys unique. */
  return books.map((book, index) =>
    book ? <div key={index}>{book.data.title}</div> : null,
  );
}
```

An entry is `undefined` when its document does not exist, but only once
`isLoading` is false. While it is true, an entry can also be `undefined`
because its document has not loaded yet.

When the ids change, the documents you already have stay in place while the new
ones load, and `isLoading` is true until they arrive. Reordering the ids or
repeating one does not read anything again.

The hook reads the ids in groups with an `in` query, so a long list costs a few
listeners rather than one per document. Each document is read once per
listener, as with any query.

## usePaginatedCollection

Show a live list that grows a page at a time, for example behind a "Load more"
button.

```ts
import { usePaginatedCollection } from "@typed-firestore/react";
import { orderBy, where } from "firebase/firestore";

function BookList() {
  const { value, isLoading, isLoadingMore, hasMore, loadMore } =
    usePaginatedCollection(
      refs.books,
      { pageSize: 20 },
      where("is_published", "==", true),
      orderBy("published_at", "desc"),
    );

  if (isLoading) return <Spinner />;

  return (
    <>
      {value.map((book) => (
        <div key={book.id}>{book.data.title}</div>
      ))}
      {hasMore && (
        <button disabled={isLoadingMore} onClick={loadMore}>
          Load more
        </button>
      )}
    </>
  );
}
```

Every loaded page stays live. A document that is added, removed or reordered
shows up in the right place, and no row is shown twice. When a change moves a
document from one page to another, it can be missing from `value` until the
page it moved to delivers. Each page reads its documents once, and loading the
next page reads the last page once more. Rows already on screen stay visible while the next page loads.

`value` is an empty array until the first page arrives. `hasMore` comes from
the first snapshot of the last page, which can come from the local cache, so it
can change once the server answers.

Changing the collection, the constraints or `pageSize` starts again at the
first page. Pagination sets its own limit and cursors, so the hook throws when
you pass `limit`, `limitToLast`, `startAt`, `startAfter`, `endAt` or
`endBefore`. When you filter with `<`, `<=`, `>`, `>=`, `!=` or `not-in`,
add an `orderBy` on that field first, so every page uses the same order.

## API Reference

One-time document and collection hooks ignore results and errors
from earlier reads when the target changes or a newer read starts.
The original Firestore request still runs to completion.

| Hook                      | Description                                                                |
| ------------------------- | -------------------------------------------------------------------------- |
| `useDocument`             | Use a document and subscribe to changes                                    |
| `useDocumentData`         | Use only the data part of a document and subscribe to changes              |
| `useDocumentMaybe`        | Use a document that might not exist                                        |
| `useDocumentOnce`         | Use a document once and do not subscribe for changes                       |
| `useDocumentDataOnce`     | Use only the data part of a document once and do not subscribe for changes |
| `useSpecificDocument`     | Use a document by ref and subscribe to changes                             |
| `useSpecificDocumentData` | Use only the data part of a document by ref                                |
| `useDocuments`            | Use documents by id and subscribe to changes                               |
| `useCollection`           | Query a collection and subscribe for changes                               |
| `useCollectionOnce`       | Query a collection once and do not subscribe for changes                   |
| `usePaginatedCollection`  | Query a collection a page at a time and subscribe for changes              |

The hooks throw Firestore errors during render. See
[Error Handling](/react/error-handling) for the reason, and for what happens when
a document does not exist.

## Result Hooks

These hooks return `{ ..., error }` instead of throwing. Use them when a
component has to
[respond to a failure itself](/react/error-handling#result-variants).

| Hook                           | Description                                       |
| ------------------------------ | ------------------------------------------------- |
| `useDocumentsResult`           | Use documents by id and subscribe to changes      |
| `usePaginatedCollectionResult` | Query a collection a page at a time and subscribe |
