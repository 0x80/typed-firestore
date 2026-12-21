---
description: "Typed React Native hooks for subscribing to Firestore documents and collections, backed by React Native Firebase."
---

# React Native - Hooks

Typed hooks for subscribing to Firestore documents and collections in React
Native applications, backed by
[React Native Firebase](https://rnfirebase.io/).

When a live hook switches documents or queries, it ignores snapshots and
errors from the previous listener. An equivalent reference or query keeps
the existing subscription.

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

## API Reference

One-time document, collection and count hooks ignore results and errors
from earlier reads when the target changes or a newer read starts.
The original Firestore request still runs to completion.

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
