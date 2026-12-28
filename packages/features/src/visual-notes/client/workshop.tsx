"use client";

import type { NoteChanges, NotePhoto, NotePin, VisualNote } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import {
  ChevronLeftIcon,
  Columns2Icon,
  PanelsTopLeftIcon,
  RouteIcon,
} from "@app/ui/components/icons";
import { Compare } from "@app/features/visual-notes/client/workshop-compare";
import { WorkingBoard } from "@app/features/visual-notes/client/workshop-board";
import { Rehearse } from "@app/features/visual-notes/client/workshop-rehearse";
import { updateWorkshop, useWorkshop } from "@app/features/visual-notes/client/workshop-store";

export interface WorkshopProps {
  note: VisualNote;
  photo: NotePhoto;
  pin: NotePin | undefined;
  save: (changes: NoteChanges) => Promise<void>;
  select: (pinId: string) => void;
  close: () => void;
}

export function Workshop(props: WorkshopProps) {
  const mode = useWorkshop((s) => s.mode) ?? (props.note.photos.length > 1 ? "compare" : "board");
  const busy = useWorkshop((s) => !!s.pending);
  const status = useWorkshop((s) => s.status);
  return (
    <section
      aria-label="Workshop"
      className="@container flex size-full min-h-0 min-w-0 flex-col overflow-auto bg-background text-sm"
    >
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2">
        <Button variant="ghost" onClick={props.close}>
          <ChevronLeftIcon />
          Back to capture
        </Button>
        <SegmentedControl
          aria-label="Workshop view"
          value={mode}
          disabled={busy}
          onValueChange={(value) => {
            if (value === "compare" || value === "board" || value === "rehearse")
              updateWorkshop({ mode: value, status: "" });
          }}
        >
          <SegmentedControlItem className="px-2" value="compare">
            <Columns2Icon className="hidden @xl:block" />
            Compare
          </SegmentedControlItem>
          <SegmentedControlItem className="px-2" value="board">
            <PanelsTopLeftIcon className="hidden @xl:block" />
            Working board
          </SegmentedControlItem>
          <SegmentedControlItem className="px-2" value="rehearse">
            <RouteIcon className="hidden @xl:block" />
            Rehearse
          </SegmentedControlItem>
        </SegmentedControl>
        <span role="status" className="text-xs text-muted-foreground">
          {busy ? "Saving…" : status}
        </span>
      </div>
      <div className="grid min-h-[26rem] flex-none grid-cols-1 grid-rows-[18rem_auto] @3xl:flex-1 @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:grid-rows-[minmax(0,1fr)]">
        {mode === "compare" ? (
          <Compare {...props} />
        ) : mode === "board" ? (
          <WorkingBoard {...props} />
        ) : (
          <Rehearse {...props} />
        )}
      </div>
    </section>
  );
}
