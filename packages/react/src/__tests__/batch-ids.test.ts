import { expect, it } from "vitest";
import { batchIds } from "~/live/batch-ids";

function makeIds(count: number, prefix = "d") {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`);
}

it("splits new ids into batches of ten", () => {
  const batches = batchIds([], makeIds(11), 0);
  expect(batches.map((batch) => batch.key)).toEqual(["0:0", "0:1"]);
  expect(batches.map((batch) => batch.ids.length)).toEqual([10, 1]);
});

it("returns the previous batches for duplicates and a new order", () => {
  const previous = batchIds([], makeIds(11), 0);
  const reordered = makeIds(11).toReversed().concat("d0");
  expect(batchIds(previous, reordered, 0)).toBe(previous);
});

it("adds a new id to the first batch with room and leaves the others alone", () => {
  const previous = batchIds([], makeIds(11), 0);
  const next = batchIds(previous, [...makeIds(11), "new"], 0);
  expect(next[0]).toBe(previous[0]);
  expect(next[1]).toEqual({ key: "0:1", ids: ["d10", "new"] });
});

it("starts a new batch when every batch is full", () => {
  const previous = batchIds([], makeIds(10), 0);
  const next = batchIds(previous, [...makeIds(10), "new"], 0);
  expect(next[0]).toBe(previous[0]);
  expect(next[1]).toEqual({ key: "0:1", ids: ["new"] });
});

it("removes an id from its batch only", () => {
  const previous = batchIds([], makeIds(11), 0);
  const next = batchIds(previous, makeIds(11).slice(1), 0);
  expect(next[0]?.ids).toEqual(makeIds(10).slice(1));
  expect(next[1]).toBe(previous[1]);
});

it("drops a batch left empty and does not compact the rest", () => {
  const previous = batchIds([], makeIds(11), 0);
  const next = batchIds(previous, makeIds(10), 0);
  expect(next).toHaveLength(1);
  expect(next[0]).toBe(previous[0]);
});

it("uses the generation and numbers new batches after the highest key", () => {
  expect(batchIds([], ["a"], 2)[0]?.key).toBe("2:0");
  const next = batchIds(
    [{ key: "2:3", ids: makeIds(10) }],
    [...makeIds(10), "b"],
    2,
  );
  expect(next[1]?.key).toBe("2:4");
});
