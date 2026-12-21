import { act } from "react";
import { beforeEach, type Mock, vi } from "vitest";
import {
  documentId,
  endBefore,
  limit,
  onSnapshot,
  orderBy,
  query,
  queryEqual,
  startAt,
  where,
} from "@react-native-firebase/firestore";

/**
 * Test helpers that stand in for the Firestore SDK's query building and
 * listeners. Queries and constraints become plain objects, so tests can compare
 * them, and every onSnapshot call is recorded as a listener the test drives.
 */

export type MockDocument = {
  id: string;
  metadata: { hasPendingWrites: boolean; fromCache: boolean };
  ref: { id: string; path: string };
  data: () => Record<string, unknown>;
};

export type MockListener = {
  query: unknown;
  next: (snapshot: unknown) => void;
  fail: (error: Error) => void;
  stop: Mock;
};

export const listeners: MockListener[] = [];

export function makeDocument(
  id: string,
  data: Record<string, unknown> = { name: id },
  hasPendingWrites = false,
): MockDocument {
  return {
    id,
    metadata: { hasPendingWrites, fromCache: false },
    ref: { id, path: `items/${id}` },
    data: () => data,
  };
}

export function makeSnapshot(documents: MockDocument[]) {
  return {
    metadata: { fromCache: false, hasPendingWrites: false },
    docs: documents,
  };
}

/** Delivers a snapshot with documents for the given ids to a listener. */
export async function deliver(index: number, ...ids: string[]) {
  await deliverDocuments(
    index,
    ids.map((id) => makeDocument(id)),
  );
}

export async function deliverDocuments(
  index: number,
  documents: MockDocument[],
) {
  const listener = listeners[index];
  if (!listener) throw new Error(`No listener at index ${index}`);
  await act(async () => listener.next(makeSnapshot(documents)));
}

export async function fail(index: number, error: Error) {
  const listener = listeners[index];
  if (!listener) throw new Error(`No listener at index ${index}`);
  await act(async () => listener.fail(error));
}

/** Listeners that have not been stopped. */
export function activeListeners() {
  return listeners.filter((listener) => listener.stop.mock.calls.length === 0);
}

/** Registers the mock implementations before every test in the calling file. */
export function useMockListeners() {
  beforeEach(() => {
    listeners.length = 0;
    vi.clearAllMocks();
    vi.mocked(query).mockImplementation(
      (collection, ...constraints) =>
        ({
          path: (collection as unknown as { path: string }).path,
          constraints,
        }) as never,
    );
    vi.mocked(queryEqual).mockImplementation(
      (a, b) => JSON.stringify(a) === JSON.stringify(b),
    );
    vi.mocked(documentId).mockImplementation(() => "__name__" as never);
    vi.mocked(where).mockImplementation(
      (field, operator, value) =>
        ({ type: "where", field, operator, value }) as never,
    );
    vi.mocked(orderBy).mockImplementation(
      (field, direction) => ({ type: "orderBy", field, direction }) as never,
    );
    vi.mocked(limit).mockImplementation(
      (value) => ({ type: "limit", value }) as never,
    );
    vi.mocked(startAt).mockImplementation(
      (...values) =>
        ({
          type: "startAt",
          id: (values[0] as { id: string }).id,
        }) as never,
    );
    vi.mocked(endBefore).mockImplementation(
      (...values) =>
        ({
          type: "endBefore",
          id: (values[0] as { id: string }).id,
        }) as never,
    );
    vi.mocked(onSnapshot).mockImplementation(((...args: unknown[]) => {
      const [next, onError] = args.slice(-2) as [
        MockListener["next"],
        MockListener["fail"],
      ];
      const stop = vi.fn();
      listeners.push({ query: args[0], next, fail: onError, stop });
      return stop;
    }) as never);
  });
}
