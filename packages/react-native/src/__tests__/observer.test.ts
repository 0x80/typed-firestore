import { afterEach, expect, it, vi } from "vitest";
import { emit, nextOperationId, observeFirestore } from "../observer/registry";

/** Not every tsconfig in this monorepo includes a lib that declares it. */
declare const console: { error: (...data: unknown[]) => void };

const removals: (() => void)[] = [];

function observe(listener: Parameters<typeof observeFirestore>[0]) {
  const remove = observeFirestore(listener);
  removals.push(remove);
  return remove;
}

function sample() {
  return {
    type: "listen-start",
    id: 1,
    target: "document",
    path: "items/a",
  } as const;
}

afterEach(() => {
  for (const remove of removals.splice(0)) remove();
  vi.restoreAllMocks();
});

it("delivers events to listeners in registration order with a timestamp", () => {
  const calls: string[] = [];
  const first = vi.fn(() => calls.push("first"));
  const second = vi.fn(() => calls.push("second"));
  observe(first);
  observe(second);

  emit(sample());

  expect(calls).toEqual(["first", "second"]);
  expect(first).toHaveBeenCalledWith({
    ...sample(),
    timestamp: expect.any(Number),
  });
});

it("removes only its own registration, and removing twice is harmless", () => {
  const listener = vi.fn();
  const remove = observe(listener);
  observe(listener);
  remove();
  remove();

  emit(sample());

  expect(listener).toHaveBeenCalledTimes(1);
});

it("keeps going when a listener throws", () => {
  const consoleError = vi.spyOn(console, "error").mockReturnValue(undefined);
  const failure = new Error("broken listener");
  const second = vi.fn();
  observe(() => {
    throw failure;
  });
  observe(second);

  expect(() => emit(sample())).not.toThrow();

  expect(second).toHaveBeenCalledTimes(1);
  expect(consoleError).toHaveBeenCalledTimes(1);
  expect(consoleError.mock.calls[0]).toContain(failure);
});

it("keeps going when a listener and console.error both throw", () => {
  vi.spyOn(console, "error").mockImplementation(() => {
    throw new Error("console.error is not allowed");
  });
  const second = vi.fn();
  observe(() => {
    throw new Error("broken listener");
  });
  observe(second);

  expect(() => emit(sample())).not.toThrow();

  expect(second).toHaveBeenCalledTimes(1);
});

it("finishes an event with the listeners it started with", () => {
  const late = vi.fn();
  const other = vi.fn();
  const removeFirst = observe(() => {
    removeFirst();
    observe(late);
  });
  observe(other);

  emit(sample());
  expect(other).toHaveBeenCalledTimes(1);
  expect(late).not.toHaveBeenCalled();

  emit(sample());
  expect(other).toHaveBeenCalledTimes(2);
  expect(late).toHaveBeenCalledTimes(1);
});

it("hands out increasing ids", () => {
  const first = nextOperationId();
  expect(nextOperationId()).toBeGreaterThan(first);
});
