---
description: "Why the Typed Firestore React hooks throw errors by default, what happens when a document is missing, and how to handle failures with an error boundary."
---

# React - Error Handling

The hooks throw Firestore errors during render instead of returning them. This
is not common practice, but it is a deliberate choice.

| Hooks                            | Missing document                      | Firestore error |
| -------------------------------- | ------------------------------------- | --------------- |
| Default, like `useDocument`      | Stays loading                         | Throws          |
| `Maybe`, like `useDocumentMaybe` | Finishes loading, returns `undefined` | Throws          |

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

## Functions

The fetch functions are different. `getDocument` throws when the document does not
exist, and `getDocumentMaybe` returns `undefined`. Both reject if the read fails.
