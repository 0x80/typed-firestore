---
description: "Log every Firestore listener, read and write that the Typed Firestore React Native package performs, in the order they happen."
---

# React Native - Observing

The hooks call React Native Firebase for you, so your app cannot see when a hook
subscribes, which snapshot came from the cache, or when a write lands between
two snapshots. `observeFirestore` reports each of these as an event, in the
order they happen. Use it when data arrives in an order you did not expect.

## Registering a Listener

Register in your entry file, before the first render.

```ts
import { observeFirestore } from "@typed-firestore/react-native";

observeFirestore((event) => {
  console.log(event.type, event.path);
});
```

`observeFirestore` returns a function that removes the listener. Return it from
an effect if you only want to observe while a component is mounted.

```ts
useEffect(
  () => observeFirestore((event) => console.log(event.type, event.path)),
  [],
);
```

React runs the effects of child components first, so this misses the
subscriptions that children start in the same render.

Do not register at the top level of a component file. Fast Refresh runs that
file again after each edit and registers another listener, so every event is
logged twice, then three times.

## Reading outside hooks

Use `readDocument` and `readCollection` for one-time reads, or
`listenToDocument` and `listenToCollection` for subscriptions. These functions
return SDK snapshots or unsubscribe functions and report the same events as
the hooks. Pass the collection path alongside a query so the observer can
identify the collection.

```ts
import {
  listenToDocument,
  readCollection,
} from "@typed-firestore/react-native";

const unsubscribe = listenToDocument(
  userRef,
  { includeMetadataChanges: true },
  (snapshot) => console.log(snapshot.metadata.fromCache),
  (error) => console.error(error),
);

const snapshot = await readCollection(itemsQuery, refs.items.path, "server");
```

Pass `undefined` for the default listener options. Both read functions accept
`"default"`, `"cache"` or `"server"` as the last argument. A failed read emits
`read-error` with the same operation and source as `read-start`, then rejects.

If the SDK throws during subscription setup, the listener functions emit
`listen-error` and rethrow. No `listen-end` follows, because the subscription
never started. A subscription that fails later emits `listen-end` once it is
unsubscribed: the hooks do that when the component unmounts, and a direct caller
does it by calling the function the listener function returned. The document and collection result hooks return that error in their
`error` field.

## Event Fields

Every event has these fields.

| Field       | Description                                                               |
| ----------- | ------------------------------------------------------------------------- |
| `type`      | What happened, see [event types](#event-types)                            |
| `id`        | A number shared by all events of one subscription, read or write          |
| `timestamp` | `Date.now()` at the moment of the event                                   |
| `target`    | `"document"` or `"collection"`                                            |
| `path`      | The path of the document, or of the collection you passed to the function |

Two hooks on the same document have the same `path` and different ids.

## Event Types

| Type              | When                            | Extra fields                                                                             |
| ----------------- | ------------------------------- | ---------------------------------------------------------------------------------------- |
| `listen-start`    | A subscription starts           |                                                                                          |
| `listen-snapshot` | A snapshot arrives              | `snapshot`, `fromCache`, `hasPendingWrites`                                              |
| `listen-error`    | The subscription fails          | `error`                                                                                  |
| `listen-end`      | A subscription ends             |                                                                                          |
| `read-start`      | A one-time read or count begins | `operation`, `source`                                                                    |
| `read-success`    | The read or count resolves      | `operation`, `source`, then `snapshot` and `fromCache` for a get, or `count` for a count |
| `read-error`      | The read or count rejects       | `operation`, `source`, `error`                                                           |
| `write-start`     | A write is called               | `operation`, `data` for a set or update, `options` for a set called with options         |
| `write-success`   | The write resolves              |                                                                                          |
| `write-error`     | The write fails                 | `error`                                                                                  |

The `operation` of a read is `"get"` or `"count"`. The `operation` of a write is
`"set"`, `"update"` or `"delete"`. `snapshot` is the snapshot object from the SDK.

In development, Strict Mode makes React subscribe, unsubscribe and subscribe
again when a component mounts. You then see `listen-start`, `listen-end` and
`listen-start`, with two different ids.

A one-time read that resolves after its component unmounted still emits
`read-success`. The hook discards the value.

## Logging Example

`FirestoreEvent` is a union on `type`, so a `switch` gives you the extra fields.
Check `target` as well to get the type of `snapshot`, which is a document
snapshot or a query snapshot.

```ts
import {
  observeFirestore,
  type FirestoreEvent,
} from "@typed-firestore/react-native";

function details(event: FirestoreEvent) {
  switch (event.type) {
    case "listen-snapshot":
      return `fromCache=${event.fromCache} pending=${event.hasPendingWrites}`;
    case "read-success":
      return event.operation === "get"
        ? `fromCache=${event.fromCache}`
        : `count=${event.count}`;
    case "write-start":
      return event.operation;
    case "listen-error":
    case "read-error":
    case "write-error":
      return String(event.error);
    default:
      return "";
  }
}

observeFirestore((event) => {
  console.log(`#${event.id}`, event.type, event.path, details(event));
});
```

## Following a Write

This is the log of a component that uses `useDocument(refs.users, "alice")` and
calls `user.update({ displayName: "Alice" })` after the first snapshot.

```
#1 listen-start users/alice
#1 listen-snapshot users/alice fromCache=false pending=false
#2 write-start users/alice update
#1 listen-snapshot users/alice fromCache=false pending=true
#2 write-success users/alice
```

The second snapshot has `pending=true` because the SDK applies a write locally
before the server has it. `write-success` tells you that the server accepted the
write. If the server rejects it you get `write-error`, and another snapshot with
the old data.

## Listeners Cannot Change Operations

The package ignores what a listener returns. If a listener throws, the package
logs the error with `console.error` and carries on with the other listeners and
the operation. Events hold the same `data`, `options` and `snapshot` objects that
the operation uses, not copies, so do not modify them.

Do not call this package's read or write functions from a listener, and do not
unmount components there. Both emit events of their own, and the other listeners
receive those before the event in progress. A listener that writes on every
event, for example to store the log in Firestore, also calls itself again, so one
write turns into an endless series of writes.

## Limits

- Transactions emit nothing. Their reads and writes take effect at commit, so an
  event per call would show an order that never happened.
- Calls that your app makes on React Native Firebase directly are not reported.
- Hooks use default listener options, so a server confirmation that changes
  only metadata does not produce a second snapshot. Direct listeners can opt
  in with `includeMetadataChanges: true`.
- A write resolves when the server acknowledges it. While the device is offline
  you see `write-start` and nothing more until the connection returns.
- Counts have no source option. They always read from the server and report
  `"server"` as their source.
- The `path` of a collection event does not describe the query constraints. Two
  different queries on one collection have the same path.

## Stability

A minor release may add event types and fields, so give a `switch` on `type` a
`default` branch. Removing or renaming a field is a breaking change.
