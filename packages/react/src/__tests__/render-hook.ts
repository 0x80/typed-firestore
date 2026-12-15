import { act, createElement, StrictMode } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { onTestFinished } from "vitest";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

export async function renderHook<T>(useValue: () => T, strict = false) {
  let current!: T;
  let root!: ReactTestRenderer;
  function Probe() {
    current = useValue();
    return null;
  }
  function element() {
    const child = createElement(Probe);
    return strict ? createElement(StrictMode, null, child) : child;
  }
  await act(async () => {
    root = create(element());
  });
  const unmount = async () => {
    await act(async () => root.unmount());
  };
  onTestFinished(unmount);
  return {
    get current() {
      return current;
    },
    rerender: async () => {
      await act(async () => root.update(element()));
    },
    unmount,
  };
}
