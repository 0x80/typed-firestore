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
| `useCollection`           | Query a collection and subscribe for changes                               |
| `useCollectionOnce`       | Query a collection once and do not subscribe for changes                   |

The hooks throw Firestore errors during render. See
[Error Handling](/react/error-handling) for the reason, and for what happens when
a document does not exist.
