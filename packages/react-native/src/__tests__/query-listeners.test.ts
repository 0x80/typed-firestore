import { act } from "react";
import { onSnapshot } from "@react-native-firebase/firestore";
import type { Query } from "~/firestore-types";
import { expect, it, vi } from "vitest";
import {
  type ListenerTarget,
  useQueryListeners,
} from "~/live/use-query-listeners";
import {
  activeListeners,
  deliver,
  fail,
  listeners,
  useMockListeners,
} from "~/__tests__/mock-listeners";
import { renderHook } from "~/__tests__/render-hook";

useMockListeners();

type Item = { name: string };
const failure = new Error("denied");

function target(key: string, name = key): ListenerTarget<Item> {
  return { key, query: { path: "items", name } as unknown as Query<Item> };
}

it("starts one listener per key and reports each snapshot in delivery order", async () => {
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a"), target("b")]),
  );
  expect(listeners).toHaveLength(2);
  expect(hook.current.states.get("a")).toEqual({
    snapshot: undefined,
    isSettled: false,
    error: undefined,
    sequence: 0,
  });
  await deliver(1, "x");
  await deliver(0, "y");
  expect(hook.current.states.get("b")).toMatchObject({
    isSettled: true,
    sequence: 1,
  });
  expect(hook.current.states.get("a")).toMatchObject({
    isSettled: true,
    sequence: 2,
  });
  expect(hook.current.states.get("a")?.snapshot?.docs[0]?.id).toBe("y");
});

it("keeps a listener when the query under a key is equal", async () => {
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a")]),
  );
  await hook.rerender();
  expect(listeners).toHaveLength(1);
});

it("restarts a changed key and keeps its last snapshot until the new one delivers", async () => {
  let name = "first";
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useQueryListeners("items", [target("a", name)]);
    renders.push(result.states.get("a"));
    return result;
  });
  await deliver(0, "old");
  renders.length = 0;
  name = "second";
  await hook.rerender();
  expect(renders[0]).toMatchObject({ isSettled: false });
  expect(
    (renders[0] as { snapshot: { docs: { id: string }[] } }).snapshot.docs[0]
      ?.id,
  ).toBe("old");
  expect(listeners).toHaveLength(2);
  expect(listeners[0]!.stop).not.toHaveBeenCalled();
  await deliver(1, "new");
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(hook.current.states.get("a")).toMatchObject({ isSettled: true });
  expect(hook.current.states.get("a")?.snapshot?.docs[0]?.id).toBe("new");
});

it("keeps the listener that delivered the shown snapshot through a second replacement", async () => {
  let name = "first";
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a", name)]),
  );
  await deliver(0, "old");
  name = "second";
  await hook.rerender();
  name = "third";
  await hook.rerender();
  expect(listeners).toHaveLength(3);
  expect(listeners[0]!.stop).not.toHaveBeenCalled();
  expect(listeners[1]!.stop).toHaveBeenCalledOnce();
  await deliver(2, "new");
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(hook.current.states.get("a")?.snapshot?.docs[0]?.id).toBe("new");
});

it("stops a replaced listener on unmount when its replacement never delivered", async () => {
  let name = "first";
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a", name)]),
  );
  await deliver(0, "old");
  name = "second";
  await hook.rerender();
  await hook.unmount();
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(listeners[1]!.stop).toHaveBeenCalledOnce();
});

it("starts a new key unsettled without a snapshot on its first render", async () => {
  let targets = [target("a")];
  const renders: unknown[] = [];
  const hook = await renderHook(() => {
    const result = useQueryListeners("items", targets);
    renders.push(result.states.get("b"));
    return result;
  });
  await deliver(0, "x");
  renders.length = 0;
  targets = [target("a"), target("b")];
  await hook.rerender();
  expect(renders[0]).toEqual({
    snapshot: undefined,
    isSettled: false,
    error: undefined,
    sequence: 0,
  });
});

it("stops removed keys and ignores their late snapshots", async () => {
  let targets = [target("a"), target("b")];
  const hook = await renderHook(() => useQueryListeners("items", targets));
  targets = [target("b")];
  await hook.rerender();
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(hook.current.states.has("a")).toBe(false);
  await deliver(0, "late");
  expect(hook.current.states.has("a")).toBe(false);
  expect([...hook.current.states.keys()]).toEqual(["b"]);
});

it("records an error, clears the snapshot and retries only failed keys", async () => {
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a"), target("b")]),
  );
  await deliver(0, "x");
  await deliver(1, "y");
  await fail(0, failure);
  expect(hook.current.states.get("a")).toMatchObject({
    snapshot: undefined,
    isSettled: true,
    error: failure,
  });
  await act(async () => hook.current.retryFailed());
  expect(listeners).toHaveLength(3);
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(listeners[1]!.stop).not.toHaveBeenCalled();
  expect(hook.current.states.get("a")).toMatchObject({
    isSettled: false,
    error: undefined,
  });
  await deliver(2, "z");
  expect(hook.current.states.get("a")?.snapshot?.docs[0]?.id).toBe("z");
});

it("treats a synchronous throw from onSnapshot as an error", async () => {
  vi.mocked(onSnapshot).mockImplementationOnce(() => {
    throw failure;
  });
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a")]),
  );
  expect(hook.current.states.get("a")).toMatchObject({
    isSettled: true,
    error: failure,
  });
});

it("cleans up every listener in Strict Mode and on unmount", async () => {
  const hook = await renderHook(
    () => useQueryListeners("items", [target("a"), target("b")]),
    true,
  );
  expect(activeListeners()).toHaveLength(2);
  await hook.unmount();
  for (const listener of listeners) {
    expect(listener.stop).toHaveBeenCalledOnce();
  }
});

it("returns the same states map while nothing changed", async () => {
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a")]),
  );
  await deliver(0, "x");
  const states = hook.current.states;
  await hook.rerender();
  expect(hook.current.states).toBe(states);
});

it("stops the kept listener when its replacement fails to subscribe", async () => {
  let name = "first";
  const hook = await renderHook(() =>
    useQueryListeners("items", [target("a", name)]),
  );
  await deliver(0, "old");
  vi.mocked(onSnapshot).mockImplementationOnce(() => {
    throw failure;
  });
  name = "second";
  await hook.rerender();
  expect(listeners[0]!.stop).toHaveBeenCalledOnce();
  expect(hook.current.states.get("a")).toMatchObject({ error: failure });
});
