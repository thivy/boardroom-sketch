import type { Occurrence } from "@app/contracts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@app/ui/components/alert-dialog";
import { Button } from "@app/ui/components/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { Switch } from "@app/ui/components/switch";
import { EllipsisIcon, ShareIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { createStore } from "../../shared/client/create-store";
import { clockTime, friendlyDay, plural } from "../../shared/client/format";
import { LinkButton } from "../../shared/client/link-button";
import { useMeetingActions } from "./use-meeting-actions";

const menu = createStore({ deleting: false, more: false });

const FORMATS = [
  { id: "txt", label: "Plain text" },
  { id: "md", label: "Markdown" },
  { id: "json", label: "JSON" },
] as const;

const Download = ({ href, children }: { href: string; children: ReactNode }) => (
  <Button size="sm" variant="outline" render={<a href={href} download="" />}>
    {children}
  </Button>
);

/** For somebody who was not there: the picture and what it came to, or the bare words. */
function Share({ id }: { id: number }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size="sm" variant="ghost">
            <ShareIcon /> <span className="max-xl:sr-only">Share</span>
          </Button>
        }
      />
      <PopoverContent align="end" className="grid w-84 gap-4">
        <div className="grid gap-2">
          <PopoverTitle className="font-ink text-lg font-medium text-ink">
            For somebody who was not there
          </PopoverTitle>
          <p className="text-[13px] text-muted-foreground">
            One page with the drawing, what was decided, who is doing what and what is still open.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" render={<a href={`/api/library/export?id=${id}`} download="" />}>
              Save the page
            </Button>
            <Download href={`/api/library/export?id=${id}&transcript=1`}>With every word</Download>
            <Button
              size="sm"
              variant="ghost"
              render={
                <a
                  href={`/api/library/export?id=${id}&inline=1`}
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              Preview
            </Button>
          </div>
        </div>
        <div className="grid gap-2 border-t pt-3">
          <h3 className="text-[13px] font-semibold">Only the words</h3>
          <div className="flex gap-2">
            {FORMATS.map(({ id: format, label }) => (
              <Download key={format} href={`/api/meetings/transcript?id=${id}&format=${format}`}>
                {label}
              </Download>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DeleteDialog({
  occurrence,
  onMoved,
}: {
  occurrence: Occurrence;
  onMoved: (occurrenceId: number | undefined) => void;
}) {
  const open = menu.useStore((state) => state.deleting);
  const { remove } = useMeetingActions(occurrence);
  return (
    <AlertDialog open={open} onOpenChange={(next) => menu.set({ deleting: next })}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{occurrence.title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            These go: {plural(occurrence.captionCount, "line")} of transcript, the drawing and all
            its versions, its chats and its prototypes. Echoes of it in other meetings disappear
            too. You can bring it back for an hour; after that it is gone for good.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            data-agent-confirm="Deletes this meeting and everything built from it. It can be undone for an hour."
            action={() =>
              remove.mutateAsync(undefined, {
                onSuccess: () => {
                  menu.set({ deleting: false });
                  onMoved(undefined);
                },
              })
            }
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function MeetingMenu({
  occurrence,
  series,
  live,
  organise,
  openMeeting,
  onMoved,
}: {
  occurrence: Occurrence;
  series: readonly { id: number; title: string; startedAt: number }[];
  live: boolean;
  organise?: ReactNode;
  openMeeting: (occurrenceId: number) => ReactElement<Record<string, unknown>>;
  onMoved: (occurrenceId: number | undefined) => void;
}) {
  const open = menu.useStore((state) => state.more);
  const { update, arrange } = useMeetingActions(occurrence);
  const others = series.filter((item) => item.id !== occurrence.id);
  const earlier = series.some((item) => item.startedAt < occurrence.startedAt);
  const failed = update.error ?? arrange.error;

  return (
    <>
      {!live && occurrence.captionCount > 0 && <Share id={occurrence.id} />}
      <Popover open={open} onOpenChange={(next) => menu.set({ more: next })}>
        <PopoverTrigger
          render={
            <Button size="icon-sm" variant="ghost" aria-label="More about this meeting">
              <EllipsisIcon />
            </Button>
          }
        />
        <PopoverContent align="end" className="grid w-84 gap-4">
          <PopoverTitle className="sr-only">More about this meeting</PopoverTitle>
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-medium">Confidential</span>
              <span className="block text-xs text-muted-foreground">
                Nothing is built from it unless you ask.
              </span>
            </span>
            <Switch
              size="sm"
              checked={occurrence.confidential}
              onCheckedChange={(confidential) => update.mutate({ confidential })}
            />
          </label>

          {organise && (
            <div data-private="" className="grid gap-2 border-t pt-3">
              {organise}
            </div>
          )}

          {others.length > 0 && (
            <div data-private="" className="grid gap-1.5 border-t pt-3">
              <h3 className="text-[13px] font-semibold">Other times you met</h3>
              <div className="grid max-h-44 gap-0.5 overflow-y-auto">
                {others.map((item) => (
                  <LinkButton
                    key={item.id}
                    link={openMeeting(item.id)}
                    variant="ghost"
                    size="sm"
                    className="justify-start"
                  >
                    {friendlyDay(item.startedAt)}, {clockTime(item.startedAt)}
                  </LinkButton>
                ))}
              </div>
            </div>
          )}

          {!live && (occurrence.sessions.length > 1 || earlier) && (
            <div className="grid gap-2 border-t pt-3">
              <h3 className="text-[13px] font-semibold">
                {plural(occurrence.sessions.length, "recording")} on this page
              </h3>
              {occurrence.sessions.slice(1).map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-2 text-[13px]"
                >
                  <span>
                    From {clockTime(session.startedAt)}, {plural(session.captionCount, "line")}
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={arrange.isPending}
                    title="Start a page of its own at this recording"
                    onClick={() =>
                      arrange.mutate(
                        { action: "split", sessionId: session.id },
                        { onSuccess: ({ id }) => onMoved(id) },
                      )
                    }
                  >
                    Give it its own page
                  </Button>
                </div>
              ))}
              {earlier && (
                <Button
                  size="sm"
                  variant="outline"
                  className="w-fit"
                  disabled={arrange.isPending}
                  onClick={() =>
                    arrange.mutate({ action: "join" }, { onSuccess: ({ id }) => onMoved(id) })
                  }
                >
                  Join it to the time before
                </Button>
              )}
              <p className="text-xs text-muted-foreground">
                The drawing keeps to the page it was read from. Read it again afterwards to cover
                everything.
              </p>
            </div>
          )}
          {failed && (
            <p role="alert" className="text-[13px] text-red-pencil">
              {failed.message}
            </p>
          )}

          {!live && (
            <Button
              variant="ghost"
              size="sm"
              className="w-fit text-red-pencil"
              onClick={() => menu.set({ more: false, deleting: true })}
            >
              Delete this meeting…
            </Button>
          )}
        </PopoverContent>
      </Popover>
      <DeleteDialog occurrence={occurrence} onMoved={onMoved} />
    </>
  );
}
