import type {
  FirestoreError,
  UpdateData,
} from "@react-native-firebase/firestore";
import type {
  DocumentData,
  DocumentReference,
  Transaction,
} from "./firestore-types";

/** A missing document and a failed read both finish loading. Only failures carry an error. */
export type ReadResult<T> = {
  value: T | undefined;
  isLoading: boolean;
  error: FirestoreError | undefined;
};

/**
 * A simple serialize-able document type. Use this when defining functions that
 * take a document but do not need to mutate it.
 */
export type FsDocument<T> = Readonly<{
  id: string;
  data: T;
}>;

export type FsMutableDocument<T extends DocumentData> = Readonly<{
  ref: DocumentReference<T>;
  update: (data: UpdateData<T>) => Promise<void>;
  /**
   * The Firestore `UpdateData` type which allows the use of FieldValue
   * sometimes does not accept perfectly valid data. This is an alternative
   * without FieldValue.
   */
  updateWithPartial: (data: Partial<T>) => Promise<void>;
  delete: () => Promise<void>;
}> &
  FsDocument<T>;

export type FsMutableDocumentTx<T> = Readonly<{
  ref: DocumentReference;
  update: (data: UpdateData<T>) => Transaction;
  /**
   * The Firestore `UpdateData` type which allows the use of FieldValue
   * sometimes does not accept perfectly valid data. This is an alternative
   * without FieldValue.
   */
  updateWithPartial: (data: Partial<T>) => Transaction;
  delete: () => Transaction;
}> &
  FsDocument<T>;

/** @deprecated Use `FsMutableDocumentTx` instead. */
export type FsMutableDocumentInTransaction<T> = FsMutableDocumentTx<T>;
