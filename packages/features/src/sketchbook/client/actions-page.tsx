import type { KnownSpeaker, OpenAction } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { toast } from "@app/ui/components/toast";
import { cn } from "@app/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cloneElement } from "react";
import { AppHeader } from "../../app-header";
import { jsonRequest, request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { friendlyDay, plural } from "../../shared/client/format";
import { focusNode } from "../../shared/client/meeting-focus";
import type { OpenMeeting } from "./sketchbook";

const actionsView = createStore({ whose: "mine" as "mine" | "everyone", choosing: false });

const ownerKey = (owner: { speakerId: string; speaker: string }) =>
  owner.speakerId || `name:${owner.speaker}`;

function WhoAreYou({
  speakers,
  me,
  onMe,
}: {
  speakers: readonly KnownSpeaker[];
  me: string | null;
  onMe: (key: string) => void;
}) {
  return (
    <section className="grid max-w-2xl gap-5">
      <h2 className="text-2xl font-semibold tracking-tight">Which of these is you?</h2>
      <p className="text-sm text-muted-foreground">
        It is asked once, so your own actions can be told from everybody else&apos;s.
      </p>
      <ul className="flex flex-wrap gap-2">
        {speakers.map((speaker) => (
          <li key={speaker.key}>
            <Button
              size="lg"
              variant={speaker.key === me ? "default" : "outline"}
              onClick={() => {
                actionsView.set({ choosing: false });
                onMe(speaker.key);
              }}
            >
              {speaker.name}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every action that is still open, across every meeting. */
export function ActionsPage({
  me,
  onMe,
  openMeeting,
}: {
  /** Which speaker the person is; undefined while it is not known yet whether they said. */
  me: string | null | undefined;
  onMe: (key: string) => void;
  openMeeting: OpenMeeting;
}) {
  const queryClient = useQueryClient();
  const whose = actionsView.useStore((state) => state.whose);
  const choosing = actionsView.useStore((state) => state.choosing);
  const list = useQuery({
    queryKey: ["library", "actions"],
    queryFn: () =>
      request<{ actions: OpenAction[]; speakers: KnownSpeaker[] }>("/api/library/actions"),
    refetchOnMount: "always",
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["library"] }),
      queryClient.invalidateQueries({ queryKey: ["graph"] }),
    ]);
  const finish = useMutation({
    mutationFn: (action: OpenAction) =>
      request<{ opIds: number[] }>(
        "/api/graph/edit",
        jsonRequest("POST", { action: "correct", nodeId: action.nodeId, status: "done" }),
      ),
    onSuccess: async ({ opIds }, action) => {
      await refresh();
      toast("Done", {
        description: action.title,
        action: {
          label: "Undo",
          onAction: async () => {
            await request("/api/graph/edit", jsonRequest("POST", { action: "undo", opIds }));
            await refresh();
          },
        },
      });
    },
  });

  const speakers = list.data?.speakers ?? [];
  const you = speakers.find((speaker) => speaker.key === me);
  const asking = me !== undefined && speakers.length > 0 && (choosing || me === null);
  const all = list.data?.actions ?? [];
  const shown =
    whose === "everyone"
      ? all
      : all.filter((action) => action.owners.some((owner) => ownerKey(owner) === me));
  const meetings = [...Map.groupBy(shown, (action) => action.occurrenceId).values()];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AppHeader title="My actions">
        {!asking && (
          <SegmentedControl
            aria-label="Whose actions"
            value={whose}
            onValueChange={(next) => actionsView.set({ whose: next as "mine" | "everyone" })}
          >
            <SegmentedControlItem value="mine">Mine</SegmentedControlItem>
            <SegmentedControlItem value="everyone">Everyone&apos;s</SegmentedControlItem>
          </SegmentedControl>
        )}
      </AppHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-3xl gap-10 px-8 pt-10 pb-20">
          {list.isError && (
            <p role="alert" className="text-sm text-red-pencil">
              {list.error.message}
            </p>
          )}
          {asking ? (
            <WhoAreYou speakers={speakers} me={me} onMe={onMe} />
          ) : (
            <>
              {list.data && (
                <div>
                  <p className="text-2xl font-semibold tracking-tight">
                    {shown.length === 0
                      ? whose === "mine"
                        ? "Nothing is waiting for you"
                        : "Nothing is waiting"
                      : `${plural(shown.length, "thing")} to do`}
                  </p>
                  {whose === "mine" && you && (
                    <button
                      type="button"
                      className="pt-2 text-[13px] text-muted-foreground hover:underline"
                      onClick={() => actionsView.set({ choosing: true })}
                    >
                      As {you.name}. Not you?
                    </button>
                  )}
                </div>
              )}
              {meetings.map((group) => (
                <section key={group[0].occurrenceId} className="panel-surface grid gap-3 p-5">
                  <h2 className="text-[13px] font-semibold">
                    {group[0].occurrenceTitle}
                    <span className="font-normal text-muted-foreground">
                      , {friendlyDay(group[0].startedAt)}
                    </span>
                  </h2>
                  <ul className="grid gap-1">
                    {group.map((action) => (
                      <li
                        key={action.nodeId}
                        className="flex items-start gap-3 rounded-2xl px-2 py-1.5 -mx-2 hover:bg-secondary/60"
                      >
                        <Checkbox
                          aria-label={`Done: ${action.title}`}
                          checked={finish.isPending && finish.variables.nodeId === action.nodeId}
                          disabled={finish.isPending}
                          onCheckedChange={() => finish.mutate(action)}
                          className="mt-2 size-4.5"
                        />
                        {cloneElement(
                          openMeeting(action.occurrenceId),
                          { className: "min-w-0 flex-1", onClick: () => focusNode(action.nodeId) },
                          <>
                            <span
                              className={cn(
                                "block",
                                action.owners.length > 0
                                  ? "text-[15px] leading-snug font-medium text-ink"
                                  : "text-[15px] leading-snug",
                              )}
                            >
                              {action.title}
                            </span>
                            <span className="text-[13px] text-muted-foreground">
                              {[
                                action.due && `Due ${action.due}`,
                                whose === "everyone" &&
                                  (action.owners.map((owner) => owner.speaker).join(", ") ||
                                    "Nobody has it yet"),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </>,
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
