import type { FirestoreEvent, FirestoreEventListener } from "./events";

/** Not every tsconfig in this monorepo includes a lib that declares it. */
declare const console: { error: (...data: unknown[]) => void };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

type Registration = { listener: FirestoreEventListener };

/**
 * Replaced on every change and never mutated, so an event in progress finishes
 * with the registrations it started with.
 */
let registrations: readonly Registration[] = [];

let lastOperationId = 0;

/**
 * Calls the listener for every listener subscription, one-time read and write
 * this package performs, in the order they happen. Transactions are not
 * reported. Returns a function that removes this registration.
 */
export function observeFirestore(listener: FirestoreEventListener): () => void {
  const registration = { listener };
  registrations = [...registrations, registration];

  return () => {
    registrations = registrations.filter((item) => item !== registration);
  };
}

export function hasListeners(): boolean {
  return registrations.length > 0;
}

export function nextOperationId(): number {
  lastOperationId += 1;
  return lastOperationId;
}

export function emit(
  eventWithoutTimestamp: DistributiveOmit<FirestoreEvent, "timestamp">,
): void {
  if (!hasListeners()) return;

  const event: FirestoreEvent = {
    ...eventWithoutTimestamp,
    timestamp: Date.now(),
  };

  for (const { listener } of registrations) {
    try {
      listener(event);
    } catch (err) {
      reportListenerError(err);
    }
  }
}

/** Swallowing the error would hide bugs in the app's debugging code. */
function reportListenerError(error: unknown): void {
  try {
    // oxlint-disable-next-line no-console
    console.error("A Firestore observer listener threw an error", error);
  } catch {
    /**
     * Some test setups make console.error throw. Letting that escape would make
     * a write that succeeded look like it failed.
     */
  }
}
