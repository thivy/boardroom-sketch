import type { KnownSpeaker, OpenAction } from "@app/contracts";
import { Avatar } from "@app/ui/components/avatar";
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
import { friendlyDay, initials, plural } from "../../shared/client/format";
import { requestDestination } from "../../shared/client/meeting-focus";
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
    <section className="panel-surface mx-auto mt-[5vh] grid w-full max-w-xl gap-4 p-6 sm:p-8">
      <h2 className="text-xl font-semibold tracking-tight">Which speaker are you?</h2>
      <p className="text-sm text-muted-foreground">
        Select your name to see your action items. You can change it later.
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {speakers.map((speaker) => (
          <li key={speaker.key}>
            <Button
              size="auto"
              className="h-14 w-full justify-start gap-3 px-3"
              variant={speaker.key === me ? "default" : "outline"}
              onClick={() => {
                actionsView.set({ choosing: false });
                onMe(speaker.key);
              }}
            >
              <Avatar
                initials={initials(speaker.name)}
                className="size-8 bg-well text-foreground"
              />
              <span className="truncate">{speaker.name}</span>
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
        <div className="workspace grid gap-5">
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
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-base font-medium tracking-tight">
                    {shown.length === 0
                      ? whose === "mine"
                        ? "Nothing is waiting for you"
                        : "Nothing is waiting"
                      : plural(shown.length, "open action")}
                  </p>
                  {whose === "mine" && you && (
                    <Button
                      variant="ghost"
                      className="text-muted-foreground"
                      onClick={() => actionsView.set({ choosing: true })}
                    >
                      <Avatar initials={initials(you.name)} className="size-6" />
                      {you.name} · Change
                    </Button>
                  )}
                </div>
              )}
              {meetings.map((group) => (
                <section key={group[0].occurrenceId} className="panel-surface overflow-hidden">
                  <h2 className="flex flex-wrap items-center justify-between gap-2 border-b bg-shelf px-5 py-3 text-[13px] font-semibold">
                    {group[0].occurrenceTitle}
                    <span className="text-xs font-normal text-muted-foreground">
                      {friendlyDay(group[0].startedAt)}
                    </span>
                  </h2>
                  <ul className="grid divide-y">
                    {group.map((action) => (
                      <li
                        key={action.nodeId}
                        className="flex items-center gap-3.5 px-5 py-3.5 transition-colors hover:bg-muted"
                      >
                        <Checkbox
                          aria-label={`Done: ${action.title}`}
                          checked={finish.isPending && finish.variables.nodeId === action.nodeId}
                          disabled={finish.isPending}
                          onCheckedChange={() => finish.mutate(action)}
                          className="size-4.5 rounded-full"
                        />
                        {cloneElement(
                          openMeeting(action.occurrenceId),
                          {
                            className: "min-w-0 flex-1",
                            onClick: (event: React.MouseEvent) => {
                              if (!event.ctrlKey && !event.metaKey && !event.shiftKey)
                                requestDestination(action.occurrenceId, action.nodeId);
                            },
                          },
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
