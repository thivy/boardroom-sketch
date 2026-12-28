import type { PocReference } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { useQuery } from "@tanstack/react-query";
import { EarIcon, LoaderCircleIcon, Minimize2Icon } from "@app/ui/components/icons";
import { ApiError, jsonRequest, request } from "@app/features/shared/client/api-request";
import { plural } from "@app/features/shared/client/format";
import { isWorking, usePocActions, type PocView } from "@app/features/pocs/client/use-pocs";
import {
  addWishes,
  chooseWish,
  forgetWishes,
  stopPresenting,
  toggleWishes,
  useViewer,
  viewerState,
  type Wish,
} from "@app/features/pocs/client/viewer-store";

const LISTEN_MS = 9_000;

/**
 * While a prototype is on screen, what people ask for collects here in pencil. Nothing changes until
 * somebody chooses from it, so a joke cannot rewrite what everyone is looking at.
 */
export function Wishes({ poc, listening }: { poc: PocView; listening: boolean }) {
  const wishes = useViewer((state) => state.wishes);
  const chosen = useViewer((state) => state.chosen);
  const listOpen = useViewer((state) => state.listOpen);
  const { act } = usePocActions();

  const heard = useQuery({
    queryKey: ["poc-listen", poc.id],
    queryFn: async () => {
      const { since, wishes } = viewerState();
      const found = await request<{
        suggestions: (PocReference & { text: string; speaker: string })[];
        heard: number;
      }>(
        "/api/pocs/listen",
        jsonRequest("POST", { id: poc.id, since, already: wishes.map((wish) => wish.text) }),
      );
      addWishes(found.suggestions, found.heard);
      return found.heard;
    },
    enabled: listening,
    refetchInterval: LISTEN_MS,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const needsConsent = heard.error instanceof ApiError && heard.error.code === "consent";
  const busy = isWorking(poc);

  function make() {
    const picked = wishes.filter((wish) => chosen.has(wish.key));
    act.mutate(
      {
        id: poc.id,
        action: "change",
        request: picked.map((wish) => wish.text).join("\n"),
        lines: picked.map(({ sessionId, captionId }: Wish) => ({ ref: "", sessionId, captionId })),
      },
      { onSuccess: () => forgetWishes(new Set(picked.map((wish) => wish.key))) },
    );
  }

  return (
    <div className="absolute right-5 bottom-5 z-20 grid w-80 justify-items-end gap-2 text-popover-foreground">
      {listOpen && wishes.length > 0 && (
        <section
          aria-label="What people asked for"
          className="grid w-full animate-rise gap-3 rounded-3xl border bg-popover p-4"
        >
          <ul className="grid gap-1.5">
            {wishes.map((wish) => (
              <li key={wish.key}>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl px-2 py-1 hover:bg-foreground/5">
                  <Checkbox
                    checked={chosen.has(wish.key)}
                    onCheckedChange={(checked) => chooseWish(wish.key, checked === true)}
                    className="mt-1.5"
                  />
                  <span>
                    <span className="font-pencil block text-[22px] leading-[1.1]">{wish.text}</span>
                    <span className="text-xs text-muted-foreground">
                      {wish.speaker || "Somebody"}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <Button disabled={chosen.size === 0 || busy || act.isPending} onClick={make}>
            {busy && <LoaderCircleIcon className="animate-spin" />}
            {busy ? "Working on the last ones" : "Make these changes"}
          </Button>
          {act.isError && (
            <p role="alert" className="text-[13px] text-red-pencil">
              {act.error.message}
            </p>
          )}
        </section>
      )}
      <div className="flex items-center gap-1 rounded-full border bg-popover p-1 pl-3.5 text-[13px] opacity-75 transition-opacity hover:opacity-100 focus-within:opacity-100">
        {listening ? (
          <button
            type="button"
            onClick={toggleWishes}
            aria-expanded={listOpen}
            className="flex items-center gap-2 pr-1"
          >
            <EarIcon
              className={
                needsConsent || heard.isError ? "size-4 opacity-40" : "size-4 animate-pulse-soft"
              }
            />
            <span role="status">
              {needsConsent
                ? "Turn on the live graph to listen"
                : wishes.length > 0
                  ? plural(wishes.length, "suggestion")
                  : "Listening"}
            </span>
          </button>
        ) : (
          <span className="pr-1 text-muted-foreground">
            {busy ? "New version on its way" : "Presenting"}
          </span>
        )}
        <Button variant="ghost" size="sm" onClick={stopPresenting}>
          <Minimize2Icon /> Exit
        </Button>
      </div>
    </div>
  );
}
