import type { Occurrence } from "@app/contracts";
import { Button, buttonVariants } from "@app/ui/components/button";
import { useEntrance } from "@app/ui/components/motion";
import { ScrollArea } from "@app/ui/components/scroll-area";
import { createDialogController } from "@app/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@app/ui/components/dropdown-menu";
import {
  ImportTranscriptIcon,
  LoaderCircleIcon,
  MeetingIcon,
  MicIcon,
  NewItemIcon,
  PlayIcon,
  PlusIcon,
} from "@app/ui/components/icons";
import { toast } from "@app/ui/components/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, type ReactElement } from "react";
import { jsonRequest, request } from "@app/features/shared/client/api-request";
import { LinkButton } from "@app/features/shared/client/link-button";
import { useSay } from "@app/features/captions/client/thought-composer";
import { ImportTranscript } from "@app/features/captions/client/import-transcript";

export function WorkspaceCapture({
  open,
  record,
  sample,
}: {
  open: (id: number) => void;
  record: ReactElement<Record<string, unknown>>;
  sample: ReactElement<Record<string, unknown>>;
}) {
  const client = useQueryClient();
  const transcript = useMemo(() => createDialogController(), []);
  const say = useSay();
  const create = useMutation({
    mutationFn: () => request<Occurrence>("/api/meetings/item", jsonRequest("POST", {})),
    onSuccess: ({ id }) => {
      void client.invalidateQueries({ queryKey: ["library"] });
      void client.invalidateQueries({ queryKey: ["meetings"] });
      open(id);
    },
    onError: (error) => toast("Could not create item", { description: error.message }),
  });
  const think = () =>
    say.mutate(
      {},
      {
        onSuccess: ({ session }) => open(session.occurrenceId),
        onError: (error) => toast("Could not start Think aloud", { description: error.message }),
      },
    );
  const busy = create.isPending || say.isPending;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Add to workspace"
          title="Add to workspace"
          disabled={busy}
          className={buttonVariants({ size: "icon" })}
        >
          {busy ? <LoaderCircleIcon className="animate-spin" /> : <PlusIcon />}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-56 [&_svg]:size-4 [&_svg]:text-muted-foreground"
        >
          <DropdownMenuItem onSelect={() => create.mutate()}>
            <NewItemIcon /> New item
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => transcript.open()}>
            <ImportTranscriptIcon /> Import transcript
          </DropdownMenuItem>
          <DropdownMenuItem render={record}>
            <MeetingIcon /> Record a meeting
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={think}>
            <MicIcon /> Think aloud
          </DropdownMenuItem>
          <DropdownMenuItem render={sample}>
            <PlayIcon /> Watch a sample
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ImportTranscript controller={transcript} open={open} />
    </>
  );
}

export function EmptyItem({
  id,
  record,
}: {
  id: number;
  record: ReactElement<Record<string, unknown>>;
}) {
  const say = useSay();
  const enter = useEntrance("page");
  return (
    <ScrollArea
      ref={enter}
      className="h-full"
      contentClassName="grid min-h-full content-center-safe justify-items-center gap-3 p-6 text-center"
      aria-label="Start a workspace item"
    >
      <h2 className="font-serif text-xl font-semibold tracking-tight">
        Start now or come back later
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        This item is saved in your workspace. Give it a name above, then choose how to begin.
      </p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <LinkButton variant="default" link={record}>
          <MeetingIcon /> Record a meeting
        </LinkButton>
        <Button
          variant="outline"
          disabled={say.isPending}
          onClick={() => say.mutate({ emptyId: id })}
        >
          <MicIcon /> Think aloud
        </Button>
        <ImportTranscript emptyId={id} />
      </div>
      {say.error && (
        <p role="alert" className="text-sm text-destructive">
          {say.error.message}
        </p>
      )}
    </ScrollArea>
  );
}
