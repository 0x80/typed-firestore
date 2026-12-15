import { getCountFromServer } from "@react-native-firebase/firestore";
import type { DocumentData, Query } from "~/firestore-types";
import { MiddlewareManager } from "~/firestore/middleware-manager";

const manager = new MiddlewareManager<
  { query: Query },
  ReturnType<typeof getCountFromServer>
>(({ query }) => getCountFromServer(query));

export function getCount<T extends DocumentData>(query: Query<T>) {
  return manager.run({ query });
}

export function registerGetCountMiddleware(
  middleware: Parameters<(typeof manager)["use"]>[0],
) {
  return manager.use(middleware);
}
