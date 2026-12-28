import { Button } from "@app/ui/components/button";
import { DownloadIcon, LoaderCircleIcon } from "@app/ui/components/icons";
import { installUpdate, useUpdateStore } from "@app/features/updates/client/update-store";

/**
 * A card in the corner that appears when a newer version of the desktop app has been released. The
 * store checks on start and every few hours; inside a normal browser there is no updater, so nothing shows.
 */
export function UpdateBanner({
  hold,
}: {
  /** A meeting is being recorded: restarting the app can wait until it is over. */
  hold: boolean;
}) {
  const state = useUpdateStore((store) => store.state);

  if (state.status === "none" || (hold && state.status !== "installing")) return null;

  return (
    <div
      role="status"
      className="floating-surface fixed right-4 bottom-4 z-50 grid w-72 max-w-[calc(100vw-2rem)] gap-3 p-4 text-sm"
    >
      <div className="font-medium">Version {state.version} is available</div>

      {state.status === "available" && (
        <>
          <p className="text-muted-foreground">Download the update and restart to use it.</p>
          <Button size="sm" onClick={() => void installUpdate()}>
            <DownloadIcon />
            Update and restart
          </Button>
        </>
      )}

      {state.status === "installing" && (
        <p className="flex items-center gap-2 text-muted-foreground">
          <LoaderCircleIcon className="size-4 animate-spin" />
          {state.percent === undefined ? "Downloading…" : `Downloading… ${state.percent}%`}
        </p>
      )}

      {state.status === "error" && (
        <>
          <p role="alert" className="text-destructive">
            The update failed: {state.message}
          </p>
          <Button size="sm" variant="outline" onClick={() => void installUpdate()}>
            Try again
          </Button>
        </>
      )}
    </div>
  );
}
