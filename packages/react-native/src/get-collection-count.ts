import type {
  CollectionReference,
  DocumentData,
  QueryConstraints,
} from "./firestore-types";
import { countCollection } from "./observer/operations";
import { query } from "./typed-modular";

export async function getCollectionCount<T extends DocumentData>(
  collectionRef: CollectionReference<T>,
  ...queryConstraints: QueryConstraints
) {
  return countCollection(
    query(collectionRef, ...queryConstraints),
    collectionRef.path,
  );
}
