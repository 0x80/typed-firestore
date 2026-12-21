import {
  endBefore,
  limit,
  type QueryDocumentSnapshot,
  startAt,
} from "@react-native-firebase/firestore";
import type { Query } from "~/firestore-types";
import { expect, it } from "vitest";
import { pageQuery } from "~/live/page-query";
import { makeDocument, useMockListeners } from "~/__tests__/mock-listeners";

useMockListeners();

type Item = { name: string };
const base = { path: "items", constraints: [] } as unknown as Query<Item>;

function cursor(id: string) {
  return makeDocument(id) as unknown as QueryDocumentSnapshot<Item>;
}

it("limits a first page without cursors to one more than the page size", () => {
  const result = pageQuery(
    base,
    { key: "0:0", start: undefined, end: undefined },
    20,
  );
  expect(result).toEqual({
    path: "items",
    constraints: [{ type: "limit", value: 21 }],
  });
  expect(startAt).not.toHaveBeenCalled();
  expect(endBefore).not.toHaveBeenCalled();
});

it("starts a last page at its cursor and limits it", () => {
  const result = pageQuery(
    base,
    { key: "0:1", start: cursor("a"), end: undefined },
    20,
  );
  expect(result).toEqual({
    path: "items",
    constraints: [
      { type: "startAt", id: "a" },
      { type: "limit", value: 21 },
    ],
  });
});

it("bounds a middle page at both ends without a limit", () => {
  const result = pageQuery(
    base,
    { key: "0:1", start: cursor("a"), end: cursor("b") },
    20,
  );
  expect(result).toEqual({
    path: "items",
    constraints: [
      { type: "startAt", id: "a" },
      { type: "endBefore", id: "b" },
    ],
  });
  expect(limit).not.toHaveBeenCalled();
});

it("bounds a first page only at its end", () => {
  const result = pageQuery(
    base,
    { key: "0:0", start: undefined, end: cursor("b") },
    20,
  );
  expect(result).toEqual({
    path: "items",
    constraints: [{ type: "endBefore", id: "b" }],
  });
});
