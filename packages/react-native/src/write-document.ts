import {
  doc,
  type UpdateData,
  type WithFieldValue,
  type PartialWithFieldValue,
  type SetOptions,
} from "@react-native-firebase/firestore";
import type {
  CollectionReference,
  DocumentData,
  DocumentReference,
} from "./firestore-types";
import { writeDocument } from "./observer/operations";

export function setDocument<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId: string,
  data: WithFieldValue<T>,
): Promise<void>;
export function setDocument<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId: string,
  data: PartialWithFieldValue<T>,
  options: SetOptions,
): Promise<void>;
export function setDocument<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId: string,
  data: WithFieldValue<T> | PartialWithFieldValue<T>,
  options?: SetOptions,
): Promise<void> {
  return writeDocument(doc(collectionRef, documentId), {
    operation: "set",
    data,
    ...(options && { options }),
  });
}

export function setSpecificDocument<T extends DocumentData>(
  documentRef: DocumentReference<T>,
  data: WithFieldValue<T>,
): Promise<void>;
export function setSpecificDocument<T extends DocumentData>(
  documentRef: DocumentReference<T>,
  data: PartialWithFieldValue<T>,
  options: SetOptions,
): Promise<void>;
export function setSpecificDocument<T extends DocumentData>(
  documentRef: DocumentReference<T>,
  data: WithFieldValue<T> | PartialWithFieldValue<T>,
  options?: SetOptions,
): Promise<void> {
  return writeDocument(documentRef, {
    operation: "set",
    data,
    ...(options && { options }),
  });
}

export function updateDocument<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId: string,
  data: UpdateData<T>,
): Promise<void> {
  return writeDocument(doc(collectionRef, documentId), {
    operation: "update",
    data,
  });
}

export function updateSpecificDocument<T extends DocumentData>(
  documentRef: DocumentReference<T>,
  data: UpdateData<T>,
): Promise<void> {
  return writeDocument(documentRef, { operation: "update", data });
}

export function deleteDocument<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  documentId: string,
): Promise<void> {
  return writeDocument(doc(collectionRef, documentId), {
    operation: "delete",
  });
}

export function deleteSpecificDocument<T extends DocumentData>(
  documentRef: DocumentReference<T>,
): Promise<void> {
  return writeDocument(documentRef, { operation: "delete" });
}
