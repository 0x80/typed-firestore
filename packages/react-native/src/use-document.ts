import type { CollectionReference, DocumentData } from "./firestore-types";
import { doc } from "./typed-modular";
import type { FsMutableDocument } from "./types";
import {
  useSpecificDocumentResult,
  useSpecificDocumentOnceResult,
} from "./use-specific-document";

export function useDocumentResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  id?: string,
) {
  return useSpecificDocumentResult(id ? doc(collection, id) : undefined);
}

export function useDocumentOnceResult<T extends DocumentData>(
  collection: CollectionReference<T>,
  id?: string,
) {
  return useSpecificDocumentOnceResult(id ? doc(collection, id) : undefined);
}

export function useDocument<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId?: string,
): [FsMutableDocument<T>, false] | [undefined, true] {
  const { value: document, error } = useDocumentResult(
    collectionRef,
    documentId,
  );
  if (error) {
    throw error;
  }
  return document ? [document, false] : [undefined, true];
}

/** A version of useDocument that finishes loading when the document doesn't exist. */
export function useDocumentMaybe<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId?: string,
): [FsMutableDocument<T> | undefined, boolean] {
  const {
    value: document,
    error,
    isLoading,
  } = useDocumentResult(collectionRef, documentId);
  if (error) {
    throw error;
  }
  return [document, isLoading];
}

export function useDocumentData<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId?: string,
): [T, false] | [undefined, true] {
  const [document, isLoading] = useDocument(collectionRef, documentId);

  return isLoading ? [undefined, true] : [document.data, false];
}

export function useDocumentDataMaybe<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId?: string,
): [T | undefined, boolean] {
  const [document, isLoading] = useDocumentMaybe(collectionRef, documentId);
  return [document?.data, isLoading];
}

export function useDocumentOnce<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId?: string,
): [FsMutableDocument<T>, false] | [undefined, true] {
  const { value: document, error } = useDocumentOnceResult(
    collectionRef,
    documentId,
  );
  if (error) {
    throw error;
  }
  return document ? [document, false] : [undefined, true];
}

export function useDocumentDataOnce<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId?: string,
): [T, false] | [undefined, true] {
  const [document, isLoading] = useDocumentOnce(collectionRef, documentId);

  return isLoading ? [undefined, true] : [document.data, false];
}
