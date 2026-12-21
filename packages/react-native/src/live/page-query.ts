import {
  endBefore,
  limit,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  startAt,
} from "@react-native-firebase/firestore";
import type { DocumentData, Query } from "~/firestore-types";
import { query } from "~/typed-modular";

/**
 * One page of a paginated list. Pages are ranges between snapshot cursors, so
 * a document added to or moved within the list lands in exactly one page.
 */
export type Page<T extends DocumentData> = {
  key: string;
  /** The first document of the page, or undefined for the first page. */
  start: QueryDocumentSnapshot<T> | undefined;
  /** The first document of the next page. Undefined for the last page, which is limited instead. */
  end: QueryDocumentSnapshot<T> | undefined;
};

/**
 * The query for one page. The last page reads one document more than the page
 * size; that document tells whether there is more, and starts the next page.
 */
export function pageQuery<T extends DocumentData>(
  base: Query<T>,
  page: Page<T>,
  pageSize: number,
): Query<T> {
  const constraints: QueryConstraint[] = [];
  if (page.start) constraints.push(startAt(page.start));
  constraints.push(page.end ? endBefore(page.end) : limit(pageSize + 1));
  return query(base, ...constraints);
}
