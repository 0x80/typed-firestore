---
description: "Why the Typed Firestore React hooks throw errors by default, what happens when a document is missing, and how to handle failures with an error boundary."
---

# React - Error Handling

The hooks throw Firestore errors during render instead of returning them. This
is not common practice, but it is a deliberate choice.

| Hooks                               | Missing document                       | Firestore error     |
| ----------------------------------- | -------------------------------------- | ------------------- |
| Default, like `useDocument`         | Stays loading                          | Throws              |
| `Maybe`, like `useDocumentMaybe`    | Finishes loading, returns `undefined`  | Throws              |
| `Result`, like `useDocumentsResult` | Finishes loading, entry is `undefined` | Returned as `error` |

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

if (isLoading) return <Spinner />;

/** TypeScript knows user.data is available here */
return <div>{user.data.displayName}</div>;
```

This also means that `useDocument` keeps loading while the document does not
exist. It returns the document as soon as something creates it. The `Once` hooks
read only one time, so they stay in the loading state.

## Maybe Variants

Use a `Maybe` hook when the document might not exist and your component has to
show that. It finishes loading and returns `undefined`.

```tsx
const [user, isLoading] = useDocumentMaybe(refs.users, userId);

if (isLoading) return <Spinner />;
if (!user) return <div>This user does not exist</div>;

return <div>{user.data.displayName}</div>;
```

A `Maybe` hook still throws if the read fails.

## Result Variants

Use a `Result` hook when the component itself has to respond to a failure. For
example, a user can lose access to some of the documents in a list while they
are looking at it, and you want to show the rest instead of an error boundary.

```tsx
function Reports({ reportIds }: { reportIds: string[] }) {
  const { value, error } = useDocumentsResult(refs.reports, reportIds);

  if (!value) return <Spinner />;

  return (
    <>
      {error && <Notice>Some reports could not be loaded</Notice>}
      {value.map((report, index) =>
        report ? <Report key={index} report={report} /> : null,
      )}
    </>
  );
}
```

A failed read clears only the documents it covered and sets `error`. The rest
keep updating. `usePaginatedCollectionResult` works the same way per page. Both
hooks also return `retry`, which listens again to the reads that failed.

`error` is the original error from the SDK. A `Result` hook does not log it.
To report these errors in one place, register a listener with
[`observeFirestore`](/react/observing), which also receives them.

The [hooks page](/react/hooks#result-hooks) lists all `Result` hooks.

## Functions

The fetch functions are different. `getDocument` throws when the document does not
exist, and `getDocumentMaybe` returns `undefined`. Both reject if the read fails.
