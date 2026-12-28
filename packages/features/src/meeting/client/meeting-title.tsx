import type { Occurrence } from "@app/contracts";
import { Input } from "@app/ui/components/input";
import { useMeetingActions } from "@app/features/meeting/client/use-meeting-actions";

/** The meeting's name is its own field: select it, type, and it keeps the new one. */
export function MeetingTitle({ occurrence }: { occurrence: Occurrence }) {
  const { update } = useMeetingActions(occurrence);
  return (
    <h1 className="flex min-w-0 flex-1 items-center">
      <Input
        variant="bare"
        key={`${occurrence.id}:${occurrence.title}`}
        aria-label={occurrence.kind === "empty" ? "Name of the item" : "Name of the meeting"}
        defaultValue={occurrence.title}
        maxLength={200}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            event.currentTarget.value = occurrence.title;
            event.currentTarget.blur();
          }
        }}
        onBlur={(event) => {
          const title = event.currentTarget.value.trim();
          if (title && title !== occurrence.title) update.mutate({ title });
          else event.currentTarget.value = occurrence.title;
        }}
        className="field-sizing-content max-w-full min-w-0 truncate rounded-lg px-2 text-[15px] leading-8 font-semibold tracking-tight transition-colors hover:bg-muted focus-visible:bg-well focus-visible:ring-2 focus-visible:ring-ring"
      />
    </h1>
  );
}
