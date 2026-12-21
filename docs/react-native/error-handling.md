---
description: "Why the Typed Firestore React Native hooks throw errors by default, what happens when a document is missing, and how to handle a failure in a component."
---

# React Native - Error Handling

The hooks throw Firestore errors during render instead of returning them. This
is not common practice, but it is a deliberate choice.

| Hooks                              | Missing document                         | Firestore error     |
| ---------------------------------- | ---------------------------------------- | ------------------- |
| Default, like `useDocument`        | Stays loading                            | Throws              |
| `Maybe`, like `useDocumentMaybe`   | Finishes loading, returns `undefined`    | Throws              |
| `Result`, like `useDocumentResult` | Finishes loading, `value` is `undefined` | Returned as `error` |

A query that matches nothing is not an error. `useCollection` returns an empty
array.

## Why Throw?

A read usually fails for one of two reasons:

1. An index is required but has not been created yet.
2. You do not have permission to read the data.

You normally find both during development, so most components do not need code
for them. Put an
[error boundary](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)
around the parts of your app that should keep working when a read does fail.

## Loading State Tied to Data

Because errors are thrown, the loading state depends only on whether there is
data. When `isLoading` is false, TypeScript knows that the document exists.

```tsx
const [user, isLoading] = useDocument(refs.users, userId);

if (isLoading) return <ActivityIndicator />;

/** TypeScript knows user.data is available here */
return <Text>{user.data.displayName}</Text>;
```

This also means that `useDocument` keeps loading while the document does not
exist. It returns the document as soon as something creates it. The `Once` hooks
read only one time, so they stay in the loading state.

## Maybe Variants

Use a `Maybe` hook when the document might not exist and your component has to
show that. It finishes loading and returns `undefined`.

```tsx
const [user, isLoading] = useDocumentMaybe(refs.users, userId);

if (isLoading) return <ActivityIndicator />;
if (!user) return <Text>This user does not exist</Text>;

return <Text>{user.data.displayName}</Text>;
```

A `Maybe` hook still throws if the read fails.

## Result Variants

Use a `Result` hook when the component itself has to respond to a failure. For
example, a user can lose access to a document while they are looking at it, and
you want to close that view instead of showing an error boundary.

```tsx
function Item({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const { value, isLoading, error } = useDocumentResult(refs.items, itemId);

  useEffect(() => {
    if (error) onClose();
  }, [error, onClose]);

  if (error) return null;
  if (isLoading) return <ActivityIndicator />;
  if (!value) return <Text>This item does not exist</Text>;

  return <Text>{value.data.title}</Text>;
}
```

Check `error` before `value`, because `value` is `undefined` for both a failure
and a missing document. `error` is the original error from the SDK. An error
from the server carries a `code`, but one the SDK throws while setting up a
query, such as for an invalid query, may not.

A `Result` hook does not log the error it returns. To report these errors in one
place, register a listener with
[`observeFirestore`](/react-native/observing), which also receives them.

`useDocumentsResult` and `usePaginatedCollectionResult` return their documents
as a list in `value`. A failed
read clears only the documents it covered and sets `error`, and the rest keep
updating. Both also return `retry`, which listens again to the reads that
failed.

The [hooks page](/react-native/hooks#result-hooks) lists all `Result` hooks.

## Functions

The fetch functions are different. `getDocument` throws when the document does not
exist, and `getDocumentMaybe` returns `undefined`. Both reject if the read fails.
