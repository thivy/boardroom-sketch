import { Button } from "@app/ui/components/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { PlusIcon, XIcon } from "lucide-react";
import { friendlyDay } from "../../shared/client/format";
import { PageCard, useLibrary, type OpenMeeting } from "./sketchbook";

/** Some of the pages of the sketchbook, for a workspace. */
export function PageGrid({
  ids,
  openMeeting,
  onRemove,
}: {
  ids: readonly number[];
  openMeeting: OpenMeeting;
  onRemove: (occurrenceId: number) => void;
}) {
  const library = useLibrary();
  const wanted = new Set(ids);
  const pages = library.data?.filter((page) => wanted.has(page.occurrence.id)) ?? [];
  return (
    <ul className="grid gap-x-5 gap-y-8 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]">
      {pages.map((page) => (
        <li key={page.occurrence.id} className="group/page relative">
          <PageCard page={page} openMeeting={openMeeting} />
          <Button
            size="icon-xs"
            variant="secondary"
            aria-label={`Take ${page.occurrence.title} out of this workspace`}
            className="absolute top-2.5 right-2.5 opacity-0 group-hover/page:opacity-100 focus-visible:opacity-100"
            onClick={() => onRemove(page.occurrence.id)}
          >
            <XIcon />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Chooses pages that are not in there yet. */
export function PagePicker({
  ids,
  onAdd,
}: {
  ids: readonly number[];
  onAdd: (occurrenceId: number) => void;
}) {
  const library = useLibrary();
  const known = new Set(ids);
  const pages = library.data?.filter((page) => !known.has(page.occurrence.id)) ?? [];
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button size="sm">
            <PlusIcon /> Add meetings
          </Button>
        }
      />
      <PopoverContent align="end" className="grid gap-2">
        <PopoverTitle className="text-[13px] font-semibold">Add meetings</PopoverTitle>
        {pages.length === 0 && (
          <p className="text-[13px] text-muted-foreground">
            {library.data?.length === 0
              ? "There are no meetings yet. Record one first."
              : "Every meeting is in here already."}
          </p>
        )}
        <ul className="grid max-h-80 gap-0.5 overflow-y-auto">
          {pages.map(({ occurrence }) => (
            <li key={occurrence.id}>
              <button
                type="button"
                onClick={() => onAdd(occurrence.id)}
                className="w-full rounded-xl px-2.5 py-1.5 text-left hover:bg-secondary"
              >
                <span className="block truncate font-medium">{occurrence.title}</span>
                <span className="text-[13px] text-muted-foreground">
                  {friendlyDay(occurrence.startedAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
