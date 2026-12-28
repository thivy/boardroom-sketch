import { expect, test, spyOn } from "bun:test";
import { act, Component } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { enterBrowser } from "@app/features/shared/client/test-browser";

test("retry recovers a thrown query error without resetting unrelated cached data", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { ErrorBoundary } = await import("@app/features/shared/client/error-boundary");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["other"], "kept");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box, { onCaughtError: () => {} });
  const log = spyOn(console, "error").mockImplementation(() => {});
  let calls = 0;
  function Content() {
    const result = useQuery({
      queryKey: ["test"],
      throwOnError: true,
      queryFn: async () => {
        if (++calls === 1) throw new Error("offline");
        return "Loaded";
      },
    });
    return result.data ?? "Loading";
  }
  async function settle() {
    await act(async () => {
      await Bun.sleep(20);
    });
  }
  try {
    await act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <ErrorBoundary label="Results">
            <Content />
          </ErrorBoundary>
        </QueryClientProvider>,
      ),
    );
    await settle();
    expect(box.textContent).toContain("Results unavailable");
    await act(() => box.querySelector("button")!.click());
    await settle();
    expect(box.textContent).toBe("Loaded");
    expect(calls).toBe(2);
    expect(client.getQueryData(["other"])).toBe("kept");
  } finally {
    await act(() => root.unmount());
    log.mockRestore();
    client.clear();
    leave();
  }
});

test("a failing region stays isolated across repeated retries and resets when its resource changes", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { ErrorBoundary } = await import("@app/features/shared/client/error-boundary");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box, { onCaughtError: () => {} });
  const log = spyOn(console, "error").mockImplementation(() => {});
  let broken = true;
  const show = (id: number) =>
    act(() =>
      root.render(
        <>
          <button>Other controls</button>
          <ErrorBoundary label="Photo" key={id}>
            {() => {
              if (broken) throw "private transcript";
              return <p>Photo {id}</p>;
            }}
          </ErrorBoundary>
        </>,
      ),
    );
  const retry = () => box.querySelector<HTMLButtonElement>('[aria-label="Retry Photo"]')!;
  try {
    await show(1);
    const sibling = box.firstChild;
    expect(box.querySelector('[role="alert"]')?.textContent).toContain("Photo unavailable");
    expect(box.textContent).not.toContain("private transcript");
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("private transcript");
    await act(() => retry().click());
    expect(retry()).not.toBeNull();
    broken = false;
    await act(() => retry().click());
    expect(box.textContent).toContain("Photo 1");
    broken = true;
    await show(1);
    broken = false;
    await show(1);
    expect(retry()).not.toBeNull();
    await show(2);
    expect(box.textContent).toContain("Photo 2");
    expect(box.firstChild).toBe(sibling);
  } finally {
    await act(() => root.unmount());
    log.mockRestore();
    leave();
  }
});

test("a mount failure is caught by the nearest boundary, not the application fallback", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { ErrorBoundary } = await import("@app/features/shared/client/error-boundary");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box, { onCaughtError: () => {} });
  const log = spyOn(console, "error").mockImplementation(() => {});
  class Broken extends Component {
    componentDidMount() {
      throw new Error("Mount failed");
    }
    render() {
      return null;
    }
  }
  try {
    await act(() =>
      root.render(
        <ErrorBoundary label="Application">
          <ErrorBoundary label="Map">
            <Broken />
          </ErrorBoundary>
          Transcript
        </ErrorBoundary>,
      ),
    );
    expect(box.textContent).toContain("Map unavailable");
    expect(box.textContent).toContain("Transcript");
  } finally {
    await act(() => root.unmount());
    log.mockRestore();
    leave();
  }
});

test("unhandled events show one dismissible notice without exposing payloads or hiding the page", async () => {
  const leave = enterBrowser();
  const { createRoot } = await import("react-dom/client");
  const { UnexpectedErrorNotice } = await import("@app/features/shared/client/error-boundary");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  try {
    await act(() =>
      root.render(
        <>
          <p>Workspace</p>
          <UnexpectedErrorNotice />
        </>,
      ),
    );
    await act(() => {
      window.dispatchEvent(
        new window.ErrorEvent("error", { error: new DOMException("Cancelled", "AbortError") }),
      );
    });
    expect(box.querySelector('[role="alert"]')).toBeNull();
    await act(() => {
      window.dispatchEvent(
        Object.assign(new window.Event("unhandledrejection"), { reason: "private" }),
      );
      window.dispatchEvent(new window.ErrorEvent("error", { error: new Error("private") }));
    });
    expect(box.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(box.textContent).not.toContain("private");
    await act(() => box.querySelector("button")!.click());
    expect(box.textContent).toBe("Workspace");
  } finally {
    await act(() => root.unmount());
    leave();
  }
});
