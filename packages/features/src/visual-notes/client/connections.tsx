import {
  captionKey,
  type NoteLink,
  type NotePin,
  type OccurrenceTranscript,
  type OpenAction,
  type Poc,
  type SketchPage,
  type VisualNote,
} from "@app/contracts";
import { Button } from "@app/ui/components/button";
import { Input } from "@app/ui/components/input";
import { useQueries, useQuery } from "@tanstack/react-query";
import { cloneElement, type ReactElement } from "react";
import { request } from "../../shared/client/api-request";
import { createStore } from "../../shared/client/create-store";
import { elapsed, plural } from "../../shared/client/format";
import { requestDestination } from "../../shared/client/meeting-focus";
import { Choice } from "./fields";
import { imageUrl, type OpenNote, type SaveNote } from "./notes";

const scope = createStore({ all: false, meeting: 0, query: "" });
type Evidence = {
  target: NoteLink["target"];
  title: string;
  text: string;
  at: number;
  image?: string;
  region?: NotePin;
  offset?: string;
};
export type OpenMeeting = (id: number) => ReactElement<Record<string, unknown>>;
const targetKey = (target: NoteLink["target"]) =>
  "noteId" in target
    ? `${target.noteId}/${target.pinId}`
    : `${target.occurrenceId}/${target.sessionId}/${target.captionId}`;

const ignore = new Set(
  "that should have this there from when want what your could with into only will some would they their then about".split(
    " ",
  ),
);
const words = (s: string) =>
  new Set(
    (s.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
      (w) => w.length >= 3 && !ignore.has(w),
    ),
  );
export function reasonFor(pin: string, text: string) {
  const a = words(pin),
    b = words(text);
  const both = [...a].filter((word) => b.has(word));
  if (both.length < 2 || both.length / Math.min(a.size, b.size) < 0.45) return;
  const negative = (s: string) =>
    /\b(no|never|not|later|cancel|defer|stop|without|instead|wait)\b/i.test(s);
  const reason =
    negative(pin) !== negative(text)
      ? "Possible conflict"
      : pin.endsWith("?")
        ? "Possible answer"
        : "Related wording";
  return `${reason} · ${both.slice(0, 4).join(", ")}`;
}

function Source({
  item,
  openNote,
  openMeeting,
}: {
  item: Evidence;
  openNote: OpenNote;
  openMeeting: OpenMeeting;
}) {
  const { target, title, text, offset, region } = item;
  const link =
    "noteId" in target ? openNote(target.noteId, target.pinId) : openMeeting(target.occurrenceId);
  return cloneElement(
    link,
    {
      className: "grid gap-1 rounded-lg p-1 hover:bg-muted",
      onClick: () => {
        if ("occurrenceId" in target && target.sessionId && target.captionId)
          requestDestination(
            target.occurrenceId,
            undefined,
            captionKey(target.sessionId, target.captionId),
          );
      },
    },
    <>
      <span className="text-xs text-highlight">
        {new Date(item.at).toLocaleDateString()} · {title} {offset}
      </span>
      {item.image && region && (
        <svg
          viewBox={`${region.x} ${region.y} ${region.w} ${region.h}`}
          className="h-20 max-w-full"
        >
          <image
            href={imageUrl(item.image, true)}
            width="1"
            height="1"
            preserveAspectRatio="none"
          />
        </svg>
      )}
      <span className="line-clamp-4 text-sm">{text}</span>
    </>,
  );
}

type Props = {
  note: VisualNote;
  notes: VisualNote[];
  pin?: NotePin;
  pages: SketchPage[];
  openNote: OpenNote;
  openMeeting: OpenMeeting;
  openPoc: (id: number, version: number) => void;
  save: SaveNote;
};
export function Connections({
  note,
  notes,
  pin,
  pages,
  openNote,
  openMeeting,
  openPoc,
  save,
}: Props) {
  const all = scope.useStore((s) => s.all);
  const meeting = scope.useStore((s) => s.meeting);
  const query = scope.useStore((s) => s.query);
  const meetingIds = new Set(
    note.links.flatMap((l) =>
      !l.dismissed && "occurrenceId" in l.target ? [l.target.occurrenceId] : [],
    ),
  );
  const selected = pages.filter(
    ({ occurrence: o }) => meetingIds.has(o.id) || o.id === meeting || all,
  );
  const selectedIds = new Set(selected.map((p) => p.occurrence.id));
  const actions = useQuery({
    queryKey: ["library", "actions"],
    queryFn: () => request<{ actions: OpenAction[] }>("/api/library/actions"),
    enabled: !!pin?.votes && selected.length > 0,
  });
  const demos = useQuery({
    queryKey: ["pocs", "all"],
    queryFn: () => request<{ pocs: Poc[] }>("/api/pocs"),
  });
  const versions = (demos.data?.pocs ?? [])
    .flatMap((poc) =>
      poc.versions
        .filter(
          (v) =>
            v.state === "ready" &&
            v.pins.some((ref) => ref.noteId === note.id && (!pin || ref.pinId === pin.id)),
        )
        .map((v) => ({ poc, v })),
    )
    .sort((a, b) => a.v.createdAt - b.v.createdAt);
  const outcomes = [
    ...selected.flatMap((p) =>
      p.decisions.map((text) => ({ text, kind: "Decision", id: p.occurrence.id })),
    ),
    ...(actions.data?.actions ?? [])
      .filter((a) => selectedIds.has(a.occurrenceId))
      .map((a) => ({ text: a.title, kind: "Action", id: a.occurrenceId })),
    ...(demos.data?.pocs ?? []).flatMap((p) =>
      p.occurrenceId && selectedIds.has(p.occurrenceId)
        ? [{ text: p.title, kind: "Prototype", id: p.occurrenceId }]
        : [],
    ),
  ].filter((item) => pin && reasonFor(pin.text, item.text));
  const sources = useQueries({
    queries: selected.map(({ occurrence: o }) => ({
      queryKey: ["meetings", "item", o.id],
      queryFn: () => request<OccurrenceTranscript>(`/api/meetings/item?id=${o.id}`),
      staleTime: 0,
    })),
  });
  const lines: Evidence[] = sources.flatMap(({ data }) =>
    data
      ? data.captions.map((line) => ({
          target: {
            occurrenceId: data.occurrence.id,
            sessionId: line.sessionId,
            captionId: line.id,
          },
          at: line.startedAt,
          title: data.occurrence.title,
          text: line.text,
          offset: elapsed(line.startedAt - data.occurrence.startedAt),
        }))
      : [],
  );
  const related = notes.filter(
    (n) => n.id !== note.id && (all || n.folderIds.some((id) => note.folderIds.includes(id))),
  );
  const others: Evidence[] = notes.flatMap((n) =>
    n.id === note.id
      ? []
      : n.pins.map((p) => ({
          target: { noteId: n.id, pinId: p.id },
          title: n.title,
          text: p.text,
          at: Date.parse(n.date),
          image: p.photoId,
          region: p,
        })),
  );
  const meetings: Evidence[] = pages.map(({ occurrence: o }) => ({
    target: { occurrenceId: o.id },
    at: o.startedAt,
    title: o.title,
    text: "Whole session",
  }));
  const pool = [...lines, ...others, ...meetings];
  const inScope = note.links.filter((l) => l.pinId === (pin?.id ?? null));
  const known = new Set(inScope.map((l) => targetKey(l.target)));
  const connected = note.links.filter((l) => !l.dismissed && (!l.pinId || l.pinId === pin?.id));
  const linked = connected
    .flatMap((link) => {
      const item = pool.find((e) => targetKey(e.target) === targetKey(link.target));
      return item ? [{ item, link }] : [];
    })
    .sort((a, b) => a.item.at - b.item.at);
  const available = pool.filter((e) => !known.has(targetKey(e.target)));
  const suggested = pin
    ? available
        .flatMap((item) => {
          const target = item.target;
          if ("noteId" in target ? !related.some((n) => n.id === target.noteId) : !target.sessionId)
            return [];
          const reason = reasonFor(pin.text, item.text);
          return reason ? [{ item, reason }] : [];
        })
        .slice(0, 5)
    : [];
  const link = (item: Evidence, dismissed = false) =>
    save({ links: [...note.links, { target: item.target, pinId: pin?.id ?? null, dismissed }] });
  const matches = pool.filter(
    ({ target, title, text }) =>
      ("noteId" in target ? !meeting : target.occurrenceId === meeting) &&
      `${title} ${text}`.toLowerCase().includes(query.toLowerCase()) &&
      !inScope.some((l) => !l.dismissed && targetKey(l.target) === targetKey(target)),
  );
  const error = sources.find((s) => s.error)?.error ?? actions.error ?? demos.error;
  const incoming = notes.flatMap((n) =>
    n.links.flatMap((l) => {
      if (
        l.dismissed ||
        !("noteId" in l.target) ||
        l.target.noteId !== note.id ||
        l.target.pinId !== pin?.id
      )
        return [];
      return [
        cloneElement(
          openNote(n.id, l.pinId ?? undefined),
          { key: `${n.id}:${l.pinId}`, className: "text-sm text-highlight" },
          "Referenced by " + n.title,
        ),
      ];
    }),
  );
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <p className="rounded-lg bg-muted p-3 font-medium wrap-anywhere">
        {pin?.text ?? "Whole capture"}
      </p>
      <h3 className="font-semibold">Idea history</h3>
      {incoming}
      {!linked.length && !incoming.length && !versions.length && (
        <p className="text-xs text-muted-foreground">
          Link a moment in a conversation or a pin on another board.
        </p>
      )}
      {linked.map(({ item, link }) => (
        <div
          className="border-s-2 border-highlight ps-2"
          key={`${link.pinId}:${targetKey(item.target)}`}
        >
          <Source item={item} openNote={openNote} openMeeting={openMeeting} />
          <Button
            variant="ghost"
            size="xs"
            onClick={() => save({ links: note.links.filter((l) => l !== link) })}
          >
            Unlink {link.pinId ? "pin" : "capture"}
          </Button>
        </div>
      ))}
      {versions.map(({ poc, v }) => (
        <Button
          key={v.id}
          variant="link"
          size="auto"
          className="justify-start text-start whitespace-normal"
          onClick={() => openPoc(poc.id, v.id)}
        >
          {new Date(v.createdAt).toLocaleDateString()} · {poc.title} · v{v.version}
        </Button>
      ))}
      <div className="grid min-w-0 gap-2 border-t pt-4">
        <h3 className="font-semibold">Link evidence</h3>
        <Choice
          label="Evidence source"
          value={String(meeting)}
          change={(v) => scope.set({ meeting: Number(v), query: "" })}
          options={[
            { value: "0", label: "Other visual notes" },
            ...pages.map(({ occurrence: o }) => ({
              value: String(o.id),
              label: `${o.title} · ${new Date(o.startedAt).toLocaleString()}`,
            })),
          ]}
        />
        <Input
          aria-label="Find evidence"
          placeholder={meeting ? "Find transcript words…" : "Find another pin…"}
          value={query}
          onValueChange={(query) => scope.set({ query })}
        />
        {error && (
          <p role="alert" className="text-destructive">
            {error.message}
          </p>
        )}
        <div className="grid max-h-52 gap-1 overflow-y-auto">
          {matches.slice(0, 50).map((item) => (
            <Button
              key={targetKey(item.target)}
              variant="ghost"
              size="auto"
              className="grid justify-items-start gap-1 p-2 text-start whitespace-normal"
              onClick={() =>
                save({
                  links: [
                    ...note.links.filter(
                      (l) => !inScope.includes(l) || targetKey(l.target) !== targetKey(item.target),
                    ),
                    { target: item.target, dismissed: false, pinId: pin?.id ?? null },
                  ],
                })
              }
            >
              <span className="text-xs text-highlight">Link · {item.offset ?? item.title}</span>
              <span className="line-clamp-2">{item.text}</span>
            </Button>
          ))}
          {matches.length > 50 && (
            <p className="text-xs">Showing 50 matches. Type to narrow the list.</p>
          )}
        </div>
      </div>
      {pin && (
        <>
          <h3 className="border-t pt-3 font-semibold">Possible connections</h3>
          <Button variant="secondary" size="sm" onClick={() => scope.set({ all: !all })}>
            {all ? "Limit to folder and chosen meetings" : "Look across Workspace"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Local wording matches only · {plural(related.length, "board")} and{" "}
            {plural(selected.length, "session")}
          </p>
          {outcomes.slice(0, 5).map(({ id, text, kind }) =>
            cloneElement(
              openMeeting(id),
              {
                key: `${id}:${kind}:${text}`,
                className: "text-sm text-highlight hover:underline",
              },
              `${kind} · ${text}`,
            ),
          )}
          {suggested.map(({ item, reason }) => (
            <div className="grid gap-2 rounded-xl border p-2" key={targetKey(item.target)}>
              <span className="text-xs text-amber">{reason}</span>
              <Source item={item} openNote={openNote} openMeeting={openMeeting} />
              <div className="flex gap-1">
                <Button size="xs" onClick={() => link(item)}>
                  Confirm
                </Button>
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    scope.set({
                      meeting: "occurrenceId" in item.target ? item.target.occurrenceId : 0,
                      query: "",
                    });
                    document
                      .querySelector<HTMLInputElement>('[aria-label="Find evidence"]')
                      ?.focus();
                  }}
                >
                  Change
                </Button>
                <Button size="xs" variant="ghost" onClick={() => link(item, true)}>
                  Dismiss
                </Button>
              </div>
            </div>
          ))}
          {pin.votes > 0 &&
            !error &&
            !actions.isFetching &&
            !demos.isFetching &&
            !versions.length &&
            !outcomes.length &&
            !sources.some((s) => s.isFetching) &&
            !!selected.length &&
            !linked.some((l) => l.link.pinId) &&
            !suggested.length && (
              <div className="grid gap-2 rounded-xl bg-muted p-3">
                <strong>{plural(pin.votes, "vote")} · Check follow-up</strong>
                <span className="text-xs">
                  No linked follow-up or close wording in transcripts, decisions, open actions or
                  prototype titles for{" "}
                  {selected
                    .map(
                      (p) =>
                        `${p.occurrence.title} (${new Date(p.occurrence.startedAt).toLocaleDateString()})`,
                    )
                    .join(", ")}
                  . Votes show interest, not agreement.
                </span>
                <Button
                  size="sm"
                  onClick={() =>
                    save({
                      agenda: [...new Set([...note.agenda, pin.id])],
                      pins: note.pins.map((p) => (p.id === pin.id ? { ...p, state: "open" } : p)),
                    })
                  }
                >
                  {note.agenda.includes(pin.id) ? "On agenda" : "Add to review"}
                </Button>
              </div>
            )}
        </>
      )}
    </div>
  );
}
