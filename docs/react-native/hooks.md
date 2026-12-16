---
description: "Typed React Native hooks for subscribing to Firestore documents and collections, backed by React Native Firebase."
---

# React Native - Hooks

Typed hooks for subscribing to Firestore documents and collections in React
Native applications, backed by
[React Native Firebase](https://rnfirebase.io/).

## Usage

All [React hooks](/react/hooks) are available with the same API, but use
`@react-native-firebase/firestore` under the hood. This package also has some
hooks that the React package does not have yet.

```ts
import { useDocument } from "@typed-firestore/react-native";

function UserProfile({ userId }: { userId: string }) {
  const [user, isLoading] = useDocument(refs.users, userId);

  if (isLoading) return <ActivityIndicator />;

  return <Text>{user.data.displayName}</Text>;
}
```

::: tip
Firestore types from `@react-native-firebase/firestore` can be awkward to work
with. This library re-exports commonly needed types like `CollectionReference`,
`DocumentReference`, and `DocumentData` in a more convenient format.

```ts
import type {
  CollectionReference,
  DocumentReference,
} from "@typed-firestore/react-native";
```

:::

## Multiple live queries

Use `useCollectionQueries` when the set of queries can change between renders.
Give each query a unique key. You can add, remove or reorder queries without
restarting unchanged listeners.

```ts
import { useCollectionQueries } from "@typed-firestore/react-native";
import { limit, where } from "@react-native-firebase/firestore";

const results = useCollectionQueries(refs.books, [
  { queryKey: "recent", constraints: [limit(10)] },
  { queryKey: "drafts", constraints: [where("published", "==", false)] },
]);
```

Results follow the input order. Each has `queryKey`, `value`, `isLoading` and
`error`. A failed listener keeps its last value, finishes loading and returns
its error independently. Changing a query clears its previous result. An empty
constraints array listens to the entire collection. An empty query list
removes all listeners.

## Live pagination

```ts
import { usePaginatedCollectionResult } from "@typed-firestore/react-native";
import { orderBy, where } from "@react-native-firebase/firestore";

const { value, isLoading, error, hasMore, fetchMore } =
  usePaginatedCollectionResult(
    refs.books,
    { pageSize: 20 },
    where("published", "==", true),
    orderBy("createdAt", "desc"),
  );
```

`value` starts as an empty array of typed documents. Call `fetchMore()` when
`hasMore && !isLoading`. Repeated calls while loading do nothing. Previously
loaded rows stay visible while the next listener starts. A listener failure
leaves those rows available and sets `error`. Use `usePaginatedCollection`
for the same API with failures thrown during render and no `error` field.

The default page size is 50. Changing the collection, filters, ordering or
page size resets the list to the first page. Both hooks skip `undefined`
constraints. Pagination supplies its own limit, so omit `limit` and
`limitToLast`.

Each expansion replaces one live query with a larger one. For a page size of
20, the first query requests 21 documents and the next requests 41. The extra
document determines `hasMore` without a count query. A single snapshot keeps
the order consistent when documents cross page boundaries. Expanding can
reread earlier documents, so consider cursor-based one-time reads for long
lists that do not need live updates. All subscriptions report events to
[`observeFirestore`](./observing).

## API Reference

| Hook                           | Description                                                                |
| ------------------------------ | -------------------------------------------------------------------------- |
| `useDocument`                  | Use a document and subscribe to changes                                    |
| `useDocumentData`              | Use only the data part of a document and subscribe to changes              |
| `useDocumentMaybe`             | Use a document that might not exist                                        |
| `useDocumentDataMaybe`         | Use only the data part of document that might not exist                    |
| `useDocumentOnce`              | Use a document once and do not subscribe for changes                       |
| `useDocumentDataOnce`          | Use only the data part of a document once and do not subscribe for changes |
| `useSpecificDocument`          | Use a document by ref and subscribe to changes                             |
| `useSpecificDocumentData`      | Use only the data part of a document by ref                                |
| `useSpecificDocumentMaybe`     | Use a document by ref that might not exist                                 |
| `useSpecificDocumentDataMaybe` | Use only the data part of a document by ref that might not exist           |
| `useSpecificDocumentOnce`      | Use a document by ref once                                                 |
| `useSpecificDocumentDataOnce`  | Use only the data part of a document by ref once                           |
| `usePaginatedCollection`       | Load more live documents while preserving their order                      |
| `useCollection`                | Query a collection and subscribe for changes                               |
| `useCollectionOnce`            | Query a collection once                                                    |
| `useCollectionMaybe`           | Deprecated, use `useCollection`                                            |
| `useCollectionCountOnce`       | Query the number of documents                                              |

These hooks throw Firestore errors during render. See
[Error Handling](/react-native/error-handling) for the reason, and for what
happens when a document does not exist.

## Result Hooks

These hooks return `{ value, isLoading, error }` instead of throwing. Use them
when a component has to
[respond to a failure itself](/react-native/error-handling#result-variants).

| Hook                            | Description                             |
| ------------------------------- | --------------------------------------- |
| `useDocumentResult`             | Use a document and subscribe to changes |
| `useDocumentOnceResult`         | Use a document once                     |
| `useSpecificDocumentResult`     | Use a document by ref and subscribe     |
| `useSpecificDocumentOnceResult` | Use a document by ref once              |
| `useCollectionResult`           | Query a collection and subscribe        |
| `useCollectionOnceResult`       | Query a collection once                 |
| `useCollectionCountOnceResult`  | Query the number of documents           |

### Hooks that return errors

| Hook                           | Description                                                      |
| ------------------------------ | ---------------------------------------------------------------- |
| `useCollectionQueries`         | Subscribe to a changing list of queries with independent results |
| `usePaginatedCollectionResult` | Load more live documents and handle failures in the component    |
