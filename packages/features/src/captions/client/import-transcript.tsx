import { Button } from "@app/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@app/ui/components/dialog";
import { ImportTranscriptIcon } from "@app/ui/components/icons";
import { Input } from "@app/ui/components/input";
import { toast } from "@app/ui/components/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useRef } from "react";
import { jsonRequest, request } from "@app/features/shared/client/api-request";

export function ImportTranscript({
  emptyId,
  open,
  controller,
}: {
  emptyId?: number;
  open?: (id: number) => void;
  controller?: ComponentProps<typeof Dialog>["controller"];
}) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const save = useMutation({
    mutationFn: async (analyse: boolean) => {
      const file = input.current?.files?.[0];
      if (!file) throw new Error("Choose a transcript first.");
      const { parseTeamsFile } = await import("@app/features/captions/client/teams-transcript");
      const data = await parseTeamsFile(file);
      const { id } = await request<{ id: number }>(
        "/api/meetings/import",
        jsonRequest("POST", { ...data, emptyId }),
      );
      if (analyse) {
        await request("/api/graph/build", jsonRequest("POST", { occurrenceId: id })).catch(
          (error: Error) => {
            toast("Transcript saved. Analysis could not start.", {
              description: error.message + " Use Understand it to try again.",
            });
          },
        );
      }
      return id;
    },
    onSuccess: (id) => {
      for (const key of ["meetings", "library", "graph", "agent-board", "series"])
        void client.invalidateQueries({ queryKey: [key] });
      open?.(id);
    },
  });
  return (
    <Dialog
      controller={controller}
      onOpenChange={(_, details) => {
        if (save.isPending) details.cancel();
        else save.reset();
      }}
    >
      {!controller && (
        <DialogTrigger
          render={
            <Button variant="outline">
              <ImportTranscriptIcon />
              Import transcript
            </Button>
          }
        />
      )}
      <DialogContent>
        <DialogTitle>Import a Teams transcript</DialogTitle>
        <DialogDescription>
          Choose a .vtt or .docx file downloaded from Microsoft Teams (up to 8 MB).{" "}
          {emptyId ? "It will be added to this item." : "It will open as a new workspace item."}
        </DialogDescription>
        <Input
          ref={input}
          type="file"
          accept=".vtt,.docx"
          aria-label="Teams transcript"
          disabled={save.isPending}
          onChange={() => save.reset()}
        />
        <p className="text-sm text-muted-foreground">
          Import only saves the transcript locally. Import and analyse also sends the transcript to
          GitHub Copilot in batches.
        </p>
        {save.error && (
          <p role="alert" className="text-sm text-destructive">
            {save.error.message}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose
            render={
              <Button variant="ghost" disabled={save.isPending}>
                Cancel
              </Button>
            }
          />
          <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate(false)}>
            Import only
          </Button>
          <Button
            disabled={save.isPending}
            data-agent-confirm="Saves the transcript and sends its words to GitHub Copilot."
            onClick={() => save.mutate(true)}
          >
            Import and analyse
          </Button>
        </div>
        {save.isPending && <p role="status">Importing transcript…</p>}
      </DialogContent>
    </Dialog>
  );
}
