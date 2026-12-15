# Typed Firestore - React Native

Elegant, typed abstractions for handling Firestore documents in React Native
applications.

**📖 [Read the documentation](https://typed-firestore.codecompose.dev)**

This library is based on the same concepts as
[@typed-firestore/server](https://github.com/0x80/typed-firestore-server),
allowing your project to be consistent in both server and client code.

For React web applications, see
[@typed-firestore/react](https://github.com/0x80/typed-firestore-react).

💡 Check out my
[in-depth article](https://dev.to/0x80/how-to-write-clean-typed-firestore-code-37j2)
about this library.

## Features

- Avoid having to import and apply types everywhere, by typing your collections
  once.
- Use the same convenient [document abstraction](#fsdocument) abstraction as
  found in
  [typed-firestore-server](https://github.com/0x80/typed-firestore-server).
- Simplify handling and loading states by throwing errors instead of returning
  them. See [throwing errors](#throwing-errors) for motivation.

## Installation

`pnpm add @typed-firestore/react-native`

## Usage

Create a file in which you define refs for all of your database collections, and
map each to the appropriate type, as shown below.

```ts
// db-refs.ts
import { collection } from "@react-native-firebase/firestore";
// Firestore types are re-exported from typed-firestore in a more convenient format.
import type { CollectionReference } from "@typed-firestore/react-native";
import { db } from "./firestore";
import { User, WishlistItem, Book } from "./types";

export const refs = {
  /** For top-level collections it's easy */
  users: collection(db, "users") as CollectionReference<User>,
  books: collection(db, "books") as CollectionReference<Book>,
  /** For sub-collections you could use a function that returns the reference. */
  userWishlist: (userId: string) =>
    collection(
      db,
      `users/${userId}/wishlist`,
    ) as CollectionReference<WishlistItem>,

  /** This object never needs to change */
} as const;
```

Below is an example of how to use the hooks in a component:

```ts
import { useDocument } from "@typed-firestore/react-native";
import { UpdateData } from "@react-native-firebase/firestore";

export function DisplayName({userId}: {userId: string}) {

  /** Returns user as FsMutableDocument<User> */
  const [user, isLoading] = useDocument(refs.users, userId);

  function handleUpdate() {
    /** Here update is typed to User, and FieldValues are allowed */
    user.update({modifiedAt: FieldValue.serverTimestamp()})
  }

  if (isLoading) {
    return <LoadingIndicator/>;
  }

  /**
   * Typescript knows that user.data is available, because isLoading is false.
   */
  return <div onClick={handleUpdate}>{user.data.displayName}</div>;
}
```

Notice how we did not need to import the User type, or manually type our update
data to satisfy the type constraints. Everything flows from the collection refs.
Re-using collection refs also avoids having to remember the names and write them
correctly.

Also, because errors are being thrown instead of returned, the Typescript
compiler is assured that if `isLoading` becomes false, the `user.data` property
should be available (because otherwise an error would have been thrown).

## API

### Hooks

| Hook                           | Description                                                                |
| ------------------------------ | -------------------------------------------------------------------------- |
| `useDocument`                  | Use a document and subscribe to changes                                    |
| `useDocumentData`              | Use only the data part of a document and subscribe to changes              |
| `useDocumentMaybe`             | Use a document that might not exist                                        |
| `useDocumentDataMaybe`         | Use only the data part of document that might not exist                    |
| `useDocumentOnce`              | Use a document once and do not subscribe for changes                       |
| `useDocumentDataOnce`          | Use only the data part of a document once and do not subscribe for changes |
| `useSpecificDocument`          | Use a document and subscribe to changes                                    |
| `useSpecificDocumentData`      | Use only the data part of a document and subscribe to changes              |
| `useSpecificDocumentMaybe`     | Use a document that might not exist                                        |
| `useSpecificDocumentDataMaybe` | Use only the data part of a document that might not exist                  |
| `useSpecificDocumentOnce`      | Use a document once and do not subscribe for changes                       |
| `useSpecificDocumentDataOnce`  | Use only the data part of a document once and do not subscribe for changes |
| `useCollection`                | Query a collection and subscribe for changes                               |
| `useCollectionOnce`            | Query a collection once and do not subscribe for changes                   |
| `useCollectionMaybe`           | Query a collection and subscribe for changes, but never throw              |
| `useCollectionCountOnce`       | Query the number of documents                                              |

### Functions

Besides hooks, this library also provides a set of functions that can be used
outside of a component. For example when you want to fetch data with ReactQuery.

```ts
const { data, isError } = useQuery({
  queryKey: [collectionRef.path, documentId],
  queryFn: () => getDocument(collectionRef, documentId),
});
```

| Function                  | Description                                                    |
| ------------------------- | -------------------------------------------------------------- |
| `getDocument`             | Fetch a document                                               |
| `getDocumentData`         | Fetch only the data part of a document                         |
| `getDocumentMaybe`        | Fetch a document that might not exist                          |
| `getDocumentDataMaybe`    | Fetch only the data part of a document that might not exist    |
| `getDocumentTx`           | Fetch a document as part of a transaction                      |
| `getDocumentMaybeTx`      | Fetch a document that might not exist as part of a transaction |
| `getSpecificDocument`     | Fetch a specific document                                      |
| `getSpecificDocumentData` | Fetch only the data part of a specific document                |
| `getSpecificDocumentTx`   | Fetch a specific document as part of a transaction             |
| `getDocuments`            | Fetch all documents in a collection query                      |
| `getDocumentsData`        | Fetch only the data of all documents in a collection query     |
| `getCollectionCount`      | Fetch the number of documents in a query                       |

### Write Functions

Standalone functions for creating, updating, and deleting documents without
fetching them first. Useful when you already know the document path and just want
to write.

| Function                 | Description                                     |
| ------------------------ | ----------------------------------------------- |
| `setDocument`            | Create or overwrite a document (supports merge) |
| `setSpecificDocument`    | Create or overwrite a specific document         |
| `updateDocument`         | Partially update an existing document           |
| `updateSpecificDocument` | Partially update an existing specific document  |
| `deleteDocument`         | Delete a document                               |
| `deleteSpecificDocument` | Delete a specific document                      |

The `set*` functions accept an optional `SetOptions` parameter for `{ merge: true }` or `{ mergeFields: [...] }` behavior. The `*Specific*` variants accept a `DocumentReference` directly instead of a collection ref + id.

The following names are deprecated but still exported for backwards compatibility:

| Deprecated name                      | Use instead             |
| ------------------------------------ | ----------------------- |
| `getDocumentInTransaction`           | `getDocumentTx`         |
| `getDocumentInTransactionMaybe`      | `getDocumentMaybeTx`    |
| `getSpecificDocumentFromTransaction` | `getSpecificDocumentTx` |
| `makeMutableDocumentInTransaction`   | `makeMutableDocumentTx` |
| `FsMutableDocumentInTransaction`     | `FsMutableDocumentTx`   |

## Working with Documents

The default immutable document type is `FsDocument<T>`. Use this type when you
write functions that take data without needing to change it.

```ts
export type FsDocument<T> = {
  id: string;
  data: T;
};
```

The hooks return mutable documents, but thanks to TS structural typing, you can
simply pass them along as if they were immutable `FsDocument` types.

Each document conveniently contains a typed `update` function, which only allows
you to pass in properties that exist on the type. Firestore FieldValue is
allowed to be used to set things like Timestamps.

With some more complex nested data, it can happend that the Firestore
`UpdateData<T>` type doesn't accept your data. For those situations
`updateWithPartial` is available as an alternative.

The original document `ref` is also available, in case you need functionality
that is not covered by this library.

```ts
export type FsMutableDocument<T> = {
  id: string;
  data: T;
  ref: DocumentReference<T>;
  update: (data: UpdateData<T>) => Promise<void>;
  updateWithPartial: (data: Partial<T>) => Promise<void>;
  delete: () => Promise<void>;
};
```

The `*Tx` functions return `FsMutableDocumentTx`, which performs mutations
through the transaction instead of directly:

```ts
export type FsMutableDocumentTx<T> = {
  id: string;
  data: T;
  ref: DocumentReference;
  update: (data: UpdateData<T>) => Transaction;
  updateWithPartial: (data: Partial<T>) => Transaction;
  delete: () => Transaction;
};
```

See the
[@typed-firestore/server docs](https://github.com/0x80/typed-firestore-server#document-types)
for more info.

## Client-Side Mutations

This library provides both document-level mutation methods (on `FsMutableDocument`) and standalone [write functions](#write-functions) (`setDocument`, `updateDocument`, `deleteDocument`, etc.) for performing client-side writes.

That said, in my projects I prefer to have all mutations happen on the server-side via an
API call. You might want to consider that, especially if older versions of your
app could be around for a while, like with mobile apps. A bug in client-side
code could have lasting effects on the consistency of your database, and
time-consuming to have to work around.

Facilitating client-side writes in a safe way also requires writing database
rules for your documents, which can get very complex, so mutating documents
server-side is not only easier to reason about but also more secure by default.

## Throwing Errors

The hooks in this library throw errors, instead of returning them, which is not
common practice, but this was a deliberate choice.

In my experience, runtime exceptions for Firestore documents and collection
queries are very rare. By throwing we can avoid having to handle errors, and
optimize for the happy-path.

The most common errors are:

1. An index is required but has not been created yet.
2. The document does not exist.
3. You do not have permission to read the document.

I think all of these are likely to be caught during development and testing and
should not occur in production code.

In some cases it is expected that the document might not exist, so for those
situations we have the `*Maybe` variants like `useDocumentMaybe()`. These
functions do not throw, and simply return undefined if the document does not
exist.

This approach also has a nice benefit, because now the loading state is directly
tied to the data availability. If you wait for the loading state from
`useDocument()` to become true, the Typescript compiler is also guaranteed that
the data exists.

In that sense, you do not even need the loading state at all. It would be
sufficient to simply wait for the data to become defined, but for code
readability I would still recommend using the loading state variable.

## Fork

This library is currently based on a fork of
[react-firebase-hooks](https://github.com/csfrequency/react-firebase-hooks),
which was stripped and cleaned up.

The hooks in this package are mostly a stronger-typed, more focussed abstraction
on top of the Firestore hooks from that library.

I plan to rewrite the code at some point because it can probably be simplified
and improved, but for now it allows us to rely on the functionality without
having to write tests.

## Sharing Types Between Server and Client

When you share your document types between your server and client code, you
might run into a problem with the `Timestamp` type, because the web and server
SDKs currently have slightly incompatible types. The web timestamp has a
`toJSON`method which doesn't exist on the server.

The way I work around this, is by using a type alias called `FsTimestamp` in all
of my document types. Then, in each of the client-side or server-side
applications, I declare this type globally in a `global.d.ts` file.

For react-native it looks like this:

```ts
import type { Timestamp } from "@react-native-firebase/firestore";

declare global {
  type FsTimestamp = Timestamp;
}
```

For my server code it looks like this:

```ts
import type { Timestamp } from "firebase-admin/firestore";

declare global {
  type FsTimestamp = Timestamp;
}
```

### Read middleware

Register middleware before rendering to observe reads made by hooks and
helpers. The five entry points are `registerGetDocMiddleware`,
`registerGetDocsMiddleware`, `registerGetCountMiddleware`,
`registerOnDocSnapshotMiddleware` and
`registerOnDocsSnapshotMiddleware`. Each returns a function
that removes that registration for future calls. Transaction reads stay on
the transaction. With no registrations, reads go directly to the SDK.

```ts
const remove = registerOnDocSnapshotMiddleware((context, next) => {
  const unsubscribe = next({
    ...context,
    onNext(snapshot) {
      recordRead(snapshot.metadata.fromCache);
      context.onNext(snapshot);
    },
  });
  return unsubscribe;
});
```

Middleware runs in registration order. Return the promise or unsubscribe
function from `next(context)` and forward errors to preserve caller behavior.
If listener middleware throws during setup, result hooks return the error.
Once `next(context)` has subscribed, return its unsubscribe function or call
it before throwing so the listener is cleaned up.

The underlying typed operations are also exported as `getDoc`, `getDocs`,
`getCount`, `onDocSnapshot` and `onDocsSnapshot`.

### Handling read failures in a component

Use the result hooks to handle Firestore errors without throwing during render.
They return `{ value, isLoading, error }`. Check the error before treating an
absent value as a missing document. The original error retains its SDK code.

```ts
const { value, isLoading, error } = useDocumentResult(items, id);
if (error) return showError(error.message);
if (isLoading) return showSpinner();
return value ? showItem(value.data) : showMissing();
```

Use `useDocumentOnceResult` for a single fetch. For a document reference use
`useSpecificDocumentResult` or `useSpecificDocumentOnceResult`. Collections
support `useCollectionResult`, `useCollectionOnceResult` and
`useCollectionCountOnceResult` with the same constraints as their tuple APIs.
The existing tuple hooks still throw on Firestore errors.
