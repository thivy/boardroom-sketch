import { Button } from "@app/ui/components/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@app/ui/components/popover";
import { PlusIcon } from "lucide-react";
import { friendlyDay } from "../../shared/client/format";
import { useLibrary } from "./sketchbook";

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
            <PlusIcon /> Add sessions
          </Button>
        }
      />
      <PopoverContent align="end" className="grid gap-2">
        <PopoverTitle className="text-[13px] font-semibold">Add meetings and thoughts</PopoverTitle>
        {library.isError && <p role="alert">{library.error.message}</p>}
        {library.isPending && <p>Loading sessions...</p>}
        {library.data && pages.length === 0 && (
          <p className="text-[13px] text-muted-foreground">
            {library.data?.length === 0
              ? "Record a meeting or capture a thought in your workspace first."
              : "Every session is already in this folder."}
          </p>
        )}
        <ul className="grid max-h-80 gap-0.5 overflow-y-auto">
          {pages.map(({ occurrence }) => (
            <li key={occurrence.id} className="min-w-0">
              <Button
                variant="ghost"
                size="auto"
                onClick={() => onAdd(occurrence.id)}
                className="grid w-full grid-cols-[minmax(0,1fr)] rounded-xl px-2.5 py-1.5 text-left"
              >
                <span className="block truncate font-medium">{occurrence.title}</span>
                <span className="text-[13px] text-muted-foreground">
                  {occurrence.kind === "thought" ? "Thought" : "Meeting"} ·{" "}
                  {friendlyDay(occurrence.startedAt)}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
