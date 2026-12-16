import type { DocumentSnapshot, QuerySnapshot } from "firebase/firestore";

/** Pairs each target with its snapshot type, so that checking one narrows the other. */
export type TargetSnapshot =
  | { target: "document"; snapshot: DocumentSnapshot }
  | { target: "collection"; snapshot: QuerySnapshot };
