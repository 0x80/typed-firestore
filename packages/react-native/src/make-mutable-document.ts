import type { UpdateData } from "@react-native-firebase/firestore";
import type { FsMutableDocument, FsMutableDocumentTx } from "~/types";
import type {
  DocumentData,
  DocumentSnapshot,
  Transaction,
} from "./firestore-types";
import { writeDocument } from "./observer/operations";

export function makeMutableDocument<T extends DocumentData>(
  doc: DocumentSnapshot<T>,
): FsMutableDocument<T> {
  const data = doc.data();

  if (data === undefined) {
    throw new Error(
      `makeMutableDocument called with a snapshot that has no data (id: ${doc.id}). Ensure the document exists before calling this function.`,
    );
  }

  return {
    id: doc.id,
    data,
    ref: doc.ref,
    update: (updateData: UpdateData<T>) =>
      writeDocument(doc.ref, { operation: "update", data: updateData }),
    updateWithPartial: (updateData: Partial<T>) =>
      writeDocument(doc.ref, { operation: "update", data: updateData }),
    delete: () => writeDocument(doc.ref, { operation: "delete" }),
  };
}

export function makeMutableDocumentTx<T extends DocumentData>(
  doc: DocumentSnapshot<T>,
  tx: Transaction,
): FsMutableDocumentTx<T> {
  const data = doc.data();

  if (data === undefined) {
    throw new Error(
      `makeMutableDocumentTx called with a snapshot that has no data (id: ${doc.id}). Ensure the document exists before calling this function.`,
    );
  }

  return {
    id: doc.id,
    data,
    ref: doc.ref,
    update: (updateData: UpdateData<T>) => tx.update(doc.ref, updateData),
    updateWithPartial: (updateData: Partial<T>) =>
      tx.update(doc.ref, updateData as UpdateData<T>),
    delete: () => tx.delete(doc.ref),
  };
}

/** @deprecated Use `makeMutableDocumentTx` instead. */
export const makeMutableDocumentInTransaction = makeMutableDocumentTx;
