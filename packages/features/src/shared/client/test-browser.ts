import { JSDOM } from "jsdom";

/** Gives a test a page to work in. Returns what takes it away again, as other tests run without one. */
export function enterBrowser(): () => void {
  const { window } = new JSDOM("<!doctype html><body></body>", {
    url: "http://localhost",
    pretendToBeVisual: true,
  });
  // jsdom has no layout engine to deliver ResizeObserver notifications.
  Object.defineProperty(window, "ResizeObserver", {
    value: class implements ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  const page = window as unknown as Record<string, unknown>;
  const before = new Map<string, PropertyDescriptor | undefined>();
  const set = (name: string, value: unknown) => {
    before.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  };

  for (const name of Object.getOwnPropertyNames(window)) {
    if (!(name in globalThis)) set(name, page[name]);
  }
  for (const name of ["Event", "KeyboardEvent", "MouseEvent", "CustomEvent", "EventTarget"]) {
    set(name, page[name]);
  }
  set("IS_REACT_ACT_ENVIRONMENT", true);
  Element.prototype.getAnimations = () => [];

  return () => {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    window.close();
  };
}
