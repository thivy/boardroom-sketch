import type { ReactElement } from "react";
import { cn } from "@app/ui/lib/utils";
import { RecordingMark, Elapsed } from "@app/features/captions/client/recording-bar";
import { useRecordings } from "@app/features/captions/client/use-transcript";

/** Every recording that is running, on every page. Selecting one goes back to it. */
export function LiveRecordings({
  link,
  except,
}: {
  link: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
  /** The one that is already on screen. */
  except?: number;
}) {
  const recordings = useRecordings();
  const running = recordings.data?.filter((item) => item.session.occurrenceId !== except) ?? [];
  if (running.length === 0) return null;
  return (
    <ul
      className={cn(
        "grid min-w-0 grid-cols-1 gap-1",
        except === undefined ? "px-3 pt-1" : "max-w-56 max-sm:max-w-32",
      )}
      aria-label={except === undefined ? "Recording now" : "Also recording now"}
    >
      {running.map((recording) => {
        const { type: Link, props } = link(recording.session.occurrenceId) as {
          type: React.ElementType;
          props: Record<string, unknown>;
        };
        return (
          <li key={recording.meetingId}>
            <Link
              {...props}
              className={cn(
                "flex items-center gap-2.5 rounded-control bg-card px-3 py-2.5 text-[13px] transition-colors hover:bg-control-hover",
                recording.state === "recording" && "bg-red-pencil/10",
              )}
            >
              <RecordingMark state={recording.state} />
              <span className="min-w-0 flex-1 truncate font-medium">{recording.title}</span>
              <span className="text-muted-foreground">
                <Elapsed since={recording.session.startedAt} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
