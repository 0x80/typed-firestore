import {
  getDocs as getDocsFirestore,
  getDocsFromCache,
  getDocsFromServer,
} from "@react-native-firebase/firestore";
import type { DocumentData, Query, QuerySnapshot } from "~/firestore-types";
import type { GetSource } from "~/firestore/get-doc";
import { MiddlewareManager } from "~/firestore/middleware-manager";

const manager = new MiddlewareManager<
  { query: Query; source: GetSource },
  Promise<QuerySnapshot>
>(({ query, source }) => {
  switch (source) {
    case "cache":
      return getDocsFromCache(query);
    case "server":
      return getDocsFromServer(query);
    default:
      return getDocsFirestore(query);
  }
});

export function getDocs<T extends DocumentData>(
  query: Query<T>,
  source: GetSource = "default",
) {
  return manager.run({ query, source }) as Promise<QuerySnapshot<T>>;
}

export function registerGetDocsMiddleware(
  middleware: Parameters<(typeof manager)["use"]>[0],
) {
  return manager.use(middleware);
}
