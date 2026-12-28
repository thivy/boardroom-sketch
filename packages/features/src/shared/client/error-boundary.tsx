"use client";

import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { createStore } from "@app/features/shared/client/create-store";

type Props = {
  label: string;
  children: ReactNode | (() => ReactNode);
  onClose?: () => void;
  /** For data owned above the boundary. Use only with structurally shared query results. */
  data?: unknown;
  refresh?: () => void;
  home?: boolean;
};

// Invoke render props below the boundary, not in the parent that owns the layout.
function Content({ children }: Pick<Props, "children">) {
  return typeof children === "function" ? children() : children;
}

class RenderBoundary extends Component<Props & { resetQueries: () => void }> {
  state = { failed: false, data: this.props.data };

  static getDerivedStateFromProps(props: Props, state: { data: unknown }) {
    return Object.is(props.data, state.data) ? null : { data: props.data, failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(_error: unknown, info: ErrorInfo) {
    // Thrown values can contain meeting text. Only log the component location.
    console.error(`Could not render ${this.props.label}`, info.componentStack);
  }

  retry = () => {
    this.props.resetQueries();
    this.props.refresh?.();
    this.setState({ failed: false });
  };

  render() {
    const { label, children, onClose } = this.props;
    if (!this.state.failed) return <Content>{children}</Content>;
    return (
      <div
        role="alert"
        className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border bg-background p-2 text-xs text-foreground [-webkit-app-region:no-drag]"
      >
        <span className="wrap-anywhere">{label} unavailable.</span>
        <button
          type="button"
          className="rounded px-1 font-medium underline underline-offset-2"
          aria-label={`Retry ${label}`}
          onClick={this.retry}
        >
          Try again
        </button>
        {onClose && (
          <button
            type="button"
            className="rounded px-1 font-medium underline underline-offset-2"
            onClick={onClose}
          >
            Close
          </button>
        )}
        {this.props.home && (
          <a className="underline" href="/">
            Back to Workspace
          </a>
        )}
      </div>
    );
  }
}

/** Key by stable resource identity when switching items without unmounting the parent. */
export function ErrorBoundary(props: Props) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => <RenderBoundary {...props} resetQueries={reset} />}
    </QueryErrorResetBoundary>
  );
}

// Event handlers, timers and detached promises run outside React's render boundaries.
const incident = createStore(
  { visible: false },
  {
    whileUsed: ({ set }) => {
      const show = (event: ErrorEvent | PromiseRejectionEvent) => {
        if (event.defaultPrevented) return;
        const reason: unknown = "reason" in event ? event.reason : event.error;
        if (reason instanceof Error && reason.name === "AbortError") return;
        set({ visible: true });
      };
      window.addEventListener("error", show);
      window.addEventListener("unhandledrejection", show);
      return () => {
        window.removeEventListener("error", show);
        window.removeEventListener("unhandledrejection", show);
      };
    },
  },
);

export function UnexpectedErrorNotice() {
  const visible = incident.useStore((s) => s.visible);
  if (!visible) return null;
  return (
    <div
      role="alert"
      className="fixed bottom-4 start-4 z-[70] flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-lg border bg-background p-3 text-sm shadow-lg"
    >
      Something went wrong. Check your last change before trying again.
      <button type="button" className="font-medium underline" onClick={incident.reset}>
        Dismiss
      </button>
    </div>
  );
}
