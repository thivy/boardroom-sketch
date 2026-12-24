import type { NoteChanges, NotePin, Poc, VisualNote } from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Checkbox } from "@app/ui/components/checkbox";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@app/ui/components/dialog";
import { Input } from "@app/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@app/ui/components/select";
import { Textarea } from "@app/ui/components/textarea";
import { useMemo } from "react";
import { createStore } from "../../shared/client/create-store";
import { useSafeView } from "../../shared/client/safe-view";
import { interactionQuestion, matchReason, proposedGoal } from "../note-idea";
import { CompareNote } from "./note-compare";
import { EvidenceLink } from "./note-evidence";
import { DOING } from "./poc-mark";
import { isWorking, readyVersions, useAllPocs, useNotePocs } from "./use-pocs";
import { openPoc } from "./viewer-store";

export type Inspector = {
  note: VisualNote;
  pin: NotePin | undefined;
  save: (changes: NoteChanges) => Promise<void>;
};

function editor(pinId?: string) {
  const store = createStore({
    page: undefined as "brief" | "compare" | undefined,
    ids: pinId ? [pinId] : [],
    target: undefined as number | undefined,
    audience: "Someone using this screen",
    goal: undefined as string | undefined,
    unchanged: "Keep the existing layout and other paths.",
    versionId: undefined as number | undefined,
  });
  return {
    ...store,
    toggle(id: string, checked: boolean) {
      store.set(({ ids }) => ({ ids: checked ? [...ids, id] : ids.filter((p) => p !== id) }));
    },
    revise(pin: NotePin, poc: Poc, request: string) {
      store.set({ page: "brief", target: poc.id, ids: [pin.id], goal: request });
    },
  };
}

export function NotePrototypes(props: Inspector) {
  const safe = useSafeView();
  if (safe) return null;
  return <NoteInspector key={`${props.note.id}:${props.pin?.id}`} {...props} />;
}

function NoteInspector({ note, pin, save }: Inspector) {
  const start = pin?.id;
  const state = useMemo(() => editor(start), [start]);
  const page = state.useStore((s) => s.page);
  const versionId = state.useStore((s) => s.versionId);
  const all = useAllPocs();
  const { options, submit } = useNotePocs(note);
  const pocs = all.data?.pocs ?? [];
  const ready = pocs.filter((poc) => readyVersions(poc).length);
  const checks = options.data?.comparisons ?? [];
  const linked = pocs.filter(
    (poc) =>
      [poc.draft, ...poc.versions].some((v) =>
        v?.pins.some((source) => source.noteId === note.id && (!pin || source.pinId === pin.id)),
      ) ||
      checks.some(
        (result) =>
          (!pin || result.pinId === pin.id) && poc.versions.some((v) => v.id === result.versionId),
      ),
  );
  const compareId =
    versionId ??
    checks.find((result) => result.pinId === start)?.versionId ??
    (linked[0] && readyVersions(linked[0])[0]?.id);
  return (
    <section
      aria-label="Visual note prototypes"
      data-private=""
      className="grid min-w-0 gap-2 border-t pt-3 text-sm"
    >
      <h3 className="font-semibold">Prototypes</h3>
      {linked.map((poc) => {
        const version = readyVersions(poc)[0];
        return (
          <div className="grid min-w-0 gap-1" key={poc.id}>
            {version ? (
              <Button
                variant="link"
                size="auto"
                className="justify-start text-left whitespace-normal wrap-anywhere"
                onClick={() => openPoc(poc.id, version.id)}
              >
                Open {poc.title} · v{version.version}
              </Button>
            ) : (
              <p>{poc.title}</p>
            )}
            {isWorking(poc) && <p role="status">{poc.progress?.doing ?? DOING[poc.state]}</p>}
            {poc.error && <p role="alert">{poc.error}</p>}
          </div>
        );
      })}
      {note.pins.length ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => state.set({ page: "brief" })}>
            Try in prototype
          </Button>
          {ready.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => state.set({ page: "compare" })}>
              Compare with sketch
            </Button>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">Pin a control or idea to try it in a prototype.</p>
      )}
      <label className="flex items-center gap-2 text-[13px]">
        <Checkbox
          checked={options.data?.automatic ?? false}
          disabled={!options.data || submit.isPending}
          data-agent-confirm="Allow Copilot to build drafts from future visual notes"
          onCheckedChange={(on) => submit.mutate({ action: "automatic", on: on === true })}
        />
        Auto-build from visual notes
      </label>
      <p className="text-xs text-muted-foreground">
        Send clear interactions from future imports to Copilot as text only. At most one new draft
        per note. Never private sources or automatic revisions.
      </p>
      {!page && (options.error || submit.error) && (
        <p role="alert">{(options.error ?? submit.error)?.message}</p>
      )}
      <Dialog
        open={!!page}
        onOpenChange={(open) => {
          if (!open) state.set({ page: undefined });
        }}
      >
        <DialogContent data-private="" className={page === "compare" ? "max-w-[96vw]" : "max-w-xl"}>
          <div className="flex items-center justify-between">
            <DialogTitle className="font-semibold">
              {page === "brief" ? "Try in prototype" : "Compare with sketch"}
            </DialogTitle>
            <DialogClose
              render={
                <Button variant="ghost" size="sm">
                  Close
                </Button>
              }
            />
          </div>
          {page === "brief" && <Brief note={note} state={state} ready={ready} />}
          {page === "compare" && (
            <CompareNote
              note={note}
              pin={pin}
              save={save}
              pocs={ready}
              checks={checks}
              versionId={compareId}
              choose={(versionId) => state.set({ versionId })}
              revise={state.revise}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Brief({
  note,
  state,
  ready,
}: {
  note: VisualNote;
  state: ReturnType<typeof editor>;
  ready: Poc[];
}) {
  const { options, submit } = useNotePocs(note);
  const ids = state.useStore((s) => s.ids);
  const audience = state.useStore((s) => s.audience);
  const unchanged = state.useStore((s) => s.unchanged);
  const selection = state.useStore((s) => s.target);
  const pins = note.pins.filter((pin) => ids.includes(pin.id));
  const goal = state.useStore((s) => s.goal) ?? proposedGoal(pins);
  const question = interactionQuestion(goal);
  const match = pins.length
    ? ready.find(
        (poc) =>
          matchReason(note, pins, poc) &&
          !options.data?.dismissed.some((d) => d.pocId === poc.id && ids.includes(d.pinId)),
      )
    : undefined;
  const target = ready.find((poc) => poc.id === (selection ?? match?.id));
  const choices = [
    { value: "0", label: "New prototype" },
    ...ready.map((poc) => ({ value: String(poc.id), label: `${poc.title} · #${poc.id}` })),
  ];
  const links = note.links.filter(
    (link) => !link.dismissed && (!link.pinId || ids.includes(link.pinId)),
  );
  return (
    <div className="grid gap-4 text-sm">
      <fieldset className="grid max-h-40 gap-2 overflow-y-auto p-1">
        <legend className="mb-1 font-medium">Sources · select one or more pins</legend>
        {note.pins.map((pin) => (
          <label className="flex items-center gap-2 wrap-anywhere" key={pin.id}>
            <Checkbox
              checked={ids.includes(pin.id)}
              onCheckedChange={(on) => state.toggle(pin.id, on === true)}
            />
            {pin.text}
          </label>
        ))}
      </fieldset>
      {links.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {links.map(({ target, pinId }) => (
            <EvidenceLink key={`${pinId}:${JSON.stringify(target)}`} target={target} />
          ))}
        </div>
      )}
      <Select
        items={choices}
        value={String(target?.id ?? 0)}
        onValueChange={(id) => state.set({ target: Number(id) })}
      >
        <SelectTrigger aria-label="Prototype to change" />
        <SelectContent>
          {choices.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {target && (
        <div className="flex flex-wrap items-center gap-2">
          <p>
            {matchReason(note, pins, target) ?? "You chose this prototype."} Its working version
            stays available.
          </p>
          {pins[0] && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() =>
                submit.mutate(
                  { action: "dismiss", pocId: target.id, pinId: pins[0].id },
                  { onSuccess: () => state.set({ target: 0 }) },
                )
              }
            >
              Dismiss match
            </Button>
          )}
        </div>
      )}
      <label className="grid gap-1">
        Who is it for?
        <Input
          value={audience}
          maxLength={200}
          onValueChange={(audience) => state.set({ audience })}
        />
      </label>
      <label className="grid gap-1">
        {target ? "Proposed change" : "What should they be able to do?"}
        <Textarea
          rows={3}
          value={goal}
          maxLength={1000}
          onValueChange={(goal) => state.set({ goal })}
        />
      </label>
      {question && (
        <p role="status" className="text-highlight">
          {question}
        </p>
      )}
      <label className="grid gap-1">
        What should stay unchanged?
        <Input
          value={unchanged}
          maxLength={500}
          onValueChange={(unchanged) => state.set({ unchanged })}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        {note.confidential
          ? "Confidential visual notes stay local. Building is unavailable."
          : "Copilot gets this brief, the selected positions and flow, and any demo being revised. No photos or linked discussions. Remove names and quotes before building."}
      </p>
      {submit.error && <p role="alert">{submit.error.message}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={state.reset}>
          Keep as note
        </Button>
        <Button
          data-agent-confirm="Send this brief to Copilot"
          disabled={
            note.confidential ||
            !!question ||
            !pins.length ||
            !audience.trim() ||
            submit.isPending ||
            (!!target && isWorking(target))
          }
          onClick={() =>
            submit.mutate(
              {
                action: "build",
                pinIds: ids,
                audience,
                goal,
                unchanged,
                pocId: target?.id,
                baseId: target && readyVersions(target)[0].id,
              },
              { onSuccess: state.reset },
            )
          }
        >
          {target ? "Queue next version" : "Build a prototype"}
        </Button>
      </div>
    </div>
  );
}
