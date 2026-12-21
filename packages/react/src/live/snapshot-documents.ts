import type { DocumentData, QuerySnapshot } from "firebase/firestore";
import { makeMutableDocument } from "~/make-mutable-document";
import type { FsMutableDocument } from "~/types";

/** Holds unknown[] because each snapshot has its own document type. */
const wrapped = new WeakMap<object, unknown[]>();

/**
 * The documents of a snapshot as mutable documents. Every call for the same
 * snapshot returns the same objects, so a list built from several snapshots
 * keeps the rows of the ones that did not change, and memoized rows skip a
 * render.
 */
export function snapshotDocuments<T extends DocumentData>(
  snapshot: QuerySnapshot<T>,
): FsMutableDocument<T>[] {
  const known = wrapped.get(snapshot);
  if (known) return known as FsMutableDocument<T>[];
  const documents = snapshot.docs.map((document) =>
    makeMutableDocument(document),
  );
  wrapped.set(snapshot, documents);
  return documents;
}
