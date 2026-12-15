import {
  getDoc as getDocFirestore,
  getDocFromCache,
  getDocFromServer,
} from "@react-native-firebase/firestore";
import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
} from "~/firestore-types";
import { MiddlewareManager } from "~/firestore/middleware-manager";

export type GetSource = "default" | "cache" | "server";

const manager = new MiddlewareManager<
  { reference: DocumentReference; source: GetSource },
  Promise<DocumentSnapshot>
>(({ reference, source }) => {
  switch (source) {
    case "cache":
      return getDocFromCache(reference);
    case "server":
      return getDocFromServer(reference);
    default:
      return getDocFirestore(reference);
  }
});

export function getDoc<T extends DocumentData>(
  reference: DocumentReference<T>,
  source: GetSource = "default",
) {
  return manager.run({
    reference,
    source,
  }) as Promise<DocumentSnapshot<T>>;
}

export function registerGetDocMiddleware(
  middleware: Parameters<(typeof manager)["use"]>[0],
) {
  return manager.use(middleware);
}
