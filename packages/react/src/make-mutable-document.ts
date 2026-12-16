import type {
  DocumentData,
  DocumentSnapshot,
  Transaction,
  UpdateData,
} from "firebase/firestore";
import type { FsMutableDocument, FsMutableDocumentTx } from "~/types";
import { writeDocument } from "./observer/operations";

export function makeMutableDocument<T extends DocumentData>(
  doc: DocumentSnapshot<T>,
): FsMutableDocument<T> {
  const data = doc.data();
  if (!data) {
    throw new Error(`Document ${doc.ref.path} exists but has no data`);
  }
  return {
    id: doc.id,
    data,
    ref: doc.ref,
    update: (data: UpdateData<T>) =>
      writeDocument(doc.ref, { operation: "update", data }),
    updateWithPartial: (data: Partial<T>) =>
      writeDocument(doc.ref, { operation: "update", data }),
    delete: () => writeDocument(doc.ref, { operation: "delete" }),
  };
}

export function makeMutableDocumentTx<T extends DocumentData>(
  doc: DocumentSnapshot<T>,
  tx: Transaction,
): FsMutableDocumentTx<T> {
  const data = doc.data();
  if (!data) {
    throw new Error(`Document ${doc.ref.path} exists but has no data`);
  }
  return {
    id: doc.id,
    data,
    ref: doc.ref,
    update: (data: UpdateData<T>) => tx.update(doc.ref, data),
    updateWithPartial: (data: Partial<T>) =>
      tx.update(doc.ref, data as UpdateData<T>),
    delete: () => tx.delete(doc.ref),
  };
}

/** @deprecated Use `makeMutableDocumentTx` instead */
export const makeMutableDocumentInTransaction = makeMutableDocumentTx;
