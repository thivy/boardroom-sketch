import type { OccurrenceCaption, RemovalPreview } from "@app/contracts";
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
import { Switch } from "@app/ui/components/switch";
import { toast } from "@app/ui/components/toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircleIcon } from "@app/ui/components/icons";
import { request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { plural } from "../../shared/client/format";

const removal = createStore({
  line: undefined as OccurrenceCaption | undefined,
  /** Prototypes may repeat what was said, so they go too unless somebody keeps them. */
  withPocs: true,
});

export const askToRemove = (line: OccurrenceCaption) => removal.set({ line, withPocs: true });

const urlOf = (line: OccurrenceCaption) =>
  `/api/meetings/line?session=${line.sessionId}&caption=${encodeURIComponent(line.id)}`;

function Removal({ line }: { line: OccurrenceCaption }) {
  const queryClient = useQueryClient();
  const withPocs = removal.useStore((state) => state.withPocs);
  const preview = useQuery({
    queryKey: ["meetings", "removal", line.sessionId, line.id],
    queryFn: () => request<RemovalPreview>(urlOf(line)),
    staleTime: 0,
    gcTime: 0,
  });
  const remove = useMutation({
    mutationFn: () =>
      request(`${urlOf(line)}${withPocs ? "" : "&pocs=keep"}`, { method: "DELETE" }),
    onSuccess: async () => {
      removal.reset();
      toast("Removed, with everything built from it");
      await queryClient.invalidateQueries();
    },
  });
  const { items = [], pocs = [], chat = false } = preview.data ?? {};

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Remove this line for good?</AlertDialogTitle>
        <AlertDialogDescription>“{line.text}”</AlertDialogDescription>
      </AlertDialogHeader>
      <div className="grid gap-2 text-sm">
        {preview.isPending && (
          <p className="flex items-center gap-2 text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" /> Finding what was built from it…
          </p>
        )}
        {preview.data && (
          <>
            <p>These go with it:</p>
            <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
              <li>the line, and any note of it in the app&apos;s logs</li>
              {items.length > 0 && (
                <li>
                  {plural(items.length, "item")}: {items.join(", ")}
                </li>
              )}
              {chat && <li>this meeting&apos;s chat, which may repeat it</li>}
            </ul>
            {pocs.length > 0 && (
              <label className="mt-1 flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                <span>
                  Also delete {pocs.map((poc) => poc.title).join(", ")}
                  <span className="block text-xs text-muted-foreground">
                    A prototype can repeat what was said.
                  </span>
                </span>
                <Switch
                  size="sm"
                  checked={withPocs}
                  onCheckedChange={(checked) => removal.set({ withPocs: checked })}
                />
              </label>
            )}
            <p className="text-xs text-muted-foreground">
              Words already sent to Copilot cannot be taken back.
            </p>
          </>
        )}
        {(preview.isError || remove.isError) && (
          <p role="alert" className="text-destructive">
            {(remove.error ?? preview.error)?.message}
          </p>
        )}
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={remove.isPending}>Keep it</AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          data-agent-confirm="Permanently removes this line and everything built from it."
          disabled={!preview.data || remove.isPending}
          action={() => remove.mutateAsync()}
        >
          Remove
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

/** Something that should not have been said: says exactly what goes before it does. */
export function RemoveLineDialog() {
  const line = removal.useStore((state) => state.line);
  return (
    <AlertDialog open={line !== undefined} onOpenChange={(open) => !open && removal.reset()}>
      <AlertDialogContent>{line && <Removal key={line.id} line={line} />}</AlertDialogContent>
    </AlertDialog>
  );
}
