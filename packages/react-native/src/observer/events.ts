import type { SetOptions } from "@react-native-firebase/firestore";
import type { DocumentSnapshot, QuerySnapshot } from "~/firestore-types";

type EventBase = {
  /** Shared by all events of one subscription, read or write. */
  id: number;
  /** Milliseconds since the epoch. */
  timestamp: number;
  target: "document" | "collection";
  /**
   * The document path, or the path of the collection a query was built on.
   * Query constraints are not described.
   */
  path: string;
};

export type ReadSource = "default" | "cache" | "server";

export type ListenStartEvent = EventBase & { type: "listen-start" };

export type ListenSnapshotEvent = EventBase & {
  type: "listen-snapshot";
  snapshot: DocumentSnapshot | QuerySnapshot;
  fromCache: boolean;
  hasPendingWrites: boolean;
};

export type ListenErrorEvent = EventBase & {
  type: "listen-error";
  error: unknown;
};

export type ListenEndEvent = EventBase & { type: "listen-end" };

export type ReadStartEvent = EventBase & {
  type: "read-start";
  operation: "get" | "count";
  source: ReadSource;
};

export type ReadSuccessEvent = EventBase &
  (
    | {
        type: "read-success";
        operation: "get";
        snapshot: DocumentSnapshot | QuerySnapshot;
        fromCache: boolean;
      }
    | { type: "read-success"; operation: "count"; count: number }
  );

export type ReadErrorEvent = EventBase & { type: "read-error"; error: unknown };

export type WriteStartEvent = EventBase &
  (
    | {
        type: "write-start";
        operation: "set";
        data: unknown;
        options?: SetOptions;
      }
    | { type: "write-start"; operation: "update"; data: unknown }
    | { type: "write-start"; operation: "delete" }
  );

/** Follows the SDK promise, which resolves once the server acknowledges. */
export type WriteSuccessEvent = EventBase & { type: "write-success" };

export type WriteErrorEvent = EventBase & {
  type: "write-error";
  error: unknown;
};

export type FirestoreEvent =
  | ListenStartEvent
  | ListenSnapshotEvent
  | ListenErrorEvent
  | ListenEndEvent
  | ReadStartEvent
  | ReadSuccessEvent
  | ReadErrorEvent
  | WriteStartEvent
  | WriteSuccessEvent
  | WriteErrorEvent;

export type FirestoreEventListener = (event: FirestoreEvent) => void;
