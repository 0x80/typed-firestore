import {
  onSnapshot,
  type FirestoreError,
} from "@react-native-firebase/firestore";
import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  SnapshotListenOptions,
} from "~/firestore-types";
import { MiddlewareManager } from "~/firestore/middleware-manager";

const manager = new MiddlewareManager<
  {
    reference: DocumentReference;
    options: SnapshotListenOptions | undefined;
    onNext: (snapshot: DocumentSnapshot) => void;
    onError?: (error: FirestoreError) => void;
    onCompletion?: () => void;
  },
  () => void
>(({ reference, options, onNext, onError, onCompletion }) =>
  options
    ? onSnapshot(reference, options, onNext, onError, onCompletion)
    : onSnapshot(reference, onNext, onError, onCompletion),
);

export function onDocSnapshot<T extends DocumentData>(
  reference: DocumentReference<T>,
  options: SnapshotListenOptions | undefined,
  onNext: (snapshot: DocumentSnapshot<T>) => void,
  onError?: (error: FirestoreError) => void,
  onCompletion?: () => void,
) {
  return manager.run({
    reference,
    options,
    onNext: onNext as (snapshot: DocumentSnapshot) => void,
    onError,
    onCompletion,
  });
}

export function registerOnDocSnapshotMiddleware(
  middleware: Parameters<(typeof manager)["use"]>[0],
) {
  return manager.use(middleware);
}
