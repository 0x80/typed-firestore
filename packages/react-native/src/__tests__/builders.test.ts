import { expect, expectTypeOf, it } from "vitest";
import {
  limit,
  query as sdkQuery,
  type FirestoreError as SDKError,
} from "@react-native-firebase/firestore";
import {
  doc,
  query,
  type CollectionReference,
  type DocumentReference,
  type FirestoreError,
  type Query,
} from "../index";

it("keeps the input model and drops only undefined constraints", () => {
  type Item = { price: number };
  const items = { path: "items" } as CollectionReference<Item>;
  const constraint = limit(1);
  expectTypeOf(doc(items, "a")).toEqualTypeOf<DocumentReference<Item>>();
  expectTypeOf(query(items, undefined, constraint)).toEqualTypeOf<
    Query<Item>
  >();
  expectTypeOf<FirestoreError>().toEqualTypeOf<SDKError>();
  expect(sdkQuery).toHaveBeenCalledWith(items, constraint);
});
