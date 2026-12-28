import type { NoteLink, OccurrenceTranscript } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { useQuery } from "@tanstack/react-query";
import { request } from "@app/features/shared/client/api-request";
import { clockTime } from "@app/features/shared/client/format";
import { notePath } from "@app/features/pocs/note-idea";

function Passage({ target }: { target: Extract<NoteLink["target"], { occurrenceId: number }> }) {
  const transcript = useQuery({
    queryKey: ["meetings", "item", target.occurrenceId],
    queryFn: () => request<OccurrenceTranscript>(`/api/meetings/item?id=${target.occurrenceId}`),
    staleTime: 0,
  });
  const line = transcript.data?.captions.find(
    (caption) => caption.id === target.captionId && caption.sessionId === target.sessionId,
  );
  return (
    <div className="grid gap-2">
      <PopoverTitle className="font-semibold">
        {transcript.data?.occurrence.title ?? "Discussion"}
      </PopoverTitle>
      {transcript.isFetching ? (
        <p>Looking up the passage…</p>
      ) : !transcript.isError && line ? (
        <blockquote>
          {clockTime(line.startedAt)} · {line.speaker}: {line.text}
        </blockquote>
      ) : (
        <p>This passage is no longer available.</p>
      )}
      <a className="text-highlight underline" href={`/meetings/${target.occurrenceId}`}>
        Open meeting
      </a>
    </div>
  );
}

export function EvidenceLink({ target }: { target: NoteLink["target"] }) {
  if ("noteId" in target)
    return (
      <a className="text-highlight underline" href={notePath(target.noteId, target.pinId)}>
        Linked pin
      </a>
    );
  if (!target.captionId)
    return (
      <a className="text-highlight underline" href={`/meetings/${target.occurrenceId}`}>
        Meeting {target.occurrenceId}
      </a>
    );
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size="auto" variant="link" className="justify-start">
            Read discussion · {target.occurrenceId}:{target.sessionId}:{target.captionId}
          </Button>
        }
      />
      <PopoverContent>
        <Passage target={target} />
      </PopoverContent>
    </Popover>
  );
}
