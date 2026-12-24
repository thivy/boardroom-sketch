import { jsonRequest, request } from "../../shared/client/api-request";
import { toast } from "@app/ui/components/toast";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useVisible } from "../../shared/client/use-visible";
import { hasNote, useAllPocs, type PocList } from "./use-pocs";
import { hearFrame, openPoc, tellFrame, viewerState } from "./viewer-store";

const LOAD_MS = 20_000;
const TRY_MS = 15_000;

type Report = { problems: string[]; dead: string[]; empty: boolean };

/** Tests one version: waits for it to load, has it press its own buttons, and says what happened. */
function runTest(
  frame: HTMLIFrameElement,
  poc: { id: number; title: string; versionId: number; version: number },
  queryClient: QueryClient,
) {
  let done = false;
  let unreachable = false;
  const problems: string[] = [];

  const report = async (result: Report) => {
    if (done) return;
    done = true;
    // Nothing can be said about a page whose libraries never arrived. It is tried again later.
    if (unreachable && !navigator.onLine) return;
    await request(
      "/api/pocs/test",
      jsonRequest("POST", { id: poc.id, versionId: poc.versionId, ...result }),
    );
    await queryClient.invalidateQueries({ queryKey: ["pocs"] });
    const list = await queryClient.fetchQuery<PocList>({
      queryKey: ["pocs", "all"],
      queryFn: () => request<PocList>("/api/pocs"),
      staleTime: 0,
    });
    const now = list.pocs.find((item) => item.id === poc.id);
    if (now?.state !== "ready" || now.versions[0]?.id !== poc.versionId || viewerState().pocId)
      return;
    toast(poc.version > 1 ? "The new version is ready" : "Hang on, it's already built", {
      description: hasNote(now) ? "Visual note prototype" : poc.title,
      action: { label: "Open", onAction: () => openPoc(poc.id) },
    });
  };

  let timer = setTimeout(
    () =>
      report({ problems: [...problems, "The page did not finish loading"], dead: [], empty: true }),
    LOAD_MS,
  );
  const stop = hearFrame(frame, (message) => {
    if (message.kind === "error" && message.message) {
      problems.push(message.message);
      if (message.message.startsWith("Could not load")) unreachable = true;
    }
    if (message.kind === "ready") {
      clearTimeout(timer);
      tellFrame(frame, "test");
      timer = setTimeout(
        () =>
          report({ problems: [...problems, "The page stopped answering"], dead: [], empty: false }),
        TRY_MS,
      );
    }
    if (message.kind === "tested") {
      clearTimeout(timer);
      void report({
        problems: message.problems ?? problems,
        dead: message.dead ?? [],
        empty: message.empty === true,
      });
    }
  });
  return () => {
    done = true;
    clearTimeout(timer);
    stop();
  };
}

/**
 * Opens each new version in a locked frame nobody sees, before it is announced. It is mounted once for
 * the whole app, and does nothing while the window is hidden: the browser would not draw the page.
 */
export function PocTester() {
  const queryClient = useQueryClient();
  const all = useAllPocs();
  const visible = useVisible();
  const waiting = all.data?.pocs
    .filter((poc) => poc.state === "testing")
    .flatMap((poc) => {
      const version = poc.versions.find((item) => item.state === "testing");
      return version
        ? [{ id: poc.id, title: poc.title, versionId: version.id, version: version.version }]
        : [];
    })
    .at(0);
  if (!waiting || !visible) return null;
  return (
    <iframe
      key={waiting.versionId}
      ref={(frame) => (frame ? runTest(frame, waiting, queryClient) : undefined)}
      title="Checking a prototype"
      aria-hidden="true"
      tabIndex={-1}
      sandbox="allow-scripts"
      src={`/api/pocs/view?version=${waiting.versionId}`}
      // In the window but unseen: a page outside it is never drawn, so it could not be tested.
      className="pointer-events-none fixed inset-0 -z-10 h-[800px] w-[1280px] opacity-0"
    />
  );
}
